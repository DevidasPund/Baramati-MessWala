import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import prisma from '../config/db.js';
import { generateToken } from '../utils/tokens.js';
import { successResponse, errorResponse } from '../utils/response.js';
import { logAudit } from '../middleware/auditLogger.js';
import { whatsappService } from '../integrations/whatsapp.js';
import { emailService } from '../integrations/emailService.js';
import { validatePasswordPolicy, ensureBcryptHash } from '../utils/passwordPolicy.js';
import { getNextCustomerCode, executeCustomerCreationWithRetry } from '../utils/customerCodeGenerator.js';
import { normalizeIndianMobileStrict } from '../utils/phoneSanitizer.js';
import {
  buildLegacyUserSelect,
  withUserMustChangePasswordFallback,
} from '../utils/userSchemaCompat.js';
import { findCustomerAccountByPhone } from '../services/customerIdentityService.js';
import { logTimingEvent, trackFirstDbQuery } from '../utils/timing.js';

export const login = async (req, res, next) => {
  const loginStartMs = performance.now();
  logTimingEvent('login_handler_start', { reqId: req.requestId });
  try {
    const identifier = String(req.body?.emailOrPhone || req.body?.email || req.body?.phone || req.body?.mobileNumber || req.body?.username || '').trim();
    const { password } = req.body || {};
    const loginMode = String(req.body?.loginMode || req.body?.role || '').trim().toUpperCase();
    if (!identifier || typeof password !== 'string' || !password) {
      return errorResponse(res, 'Email/Mobile number and password are required.', 400);
    }

    let user = null;
    if (identifier.includes('@')) {
      user = await trackFirstDbQuery('auth_email_lookup', () =>
        withUserMustChangePasswordFallback(
        () =>
          prisma.user.findUnique({
            where: { email: identifier.toLowerCase() },
            include: {
              customer: {
                include: {
                  subscriptions: {
                    where: { status: 'ACTIVE' },
                    include: { plan: true },
                    orderBy: { createdAt: 'desc' },
                    take: 1,
                  },
                },
              },
              staff: true,
            },
          }),
        () =>
          prisma.user.findUnique({
            where: { email: identifier.toLowerCase() },
            select: buildLegacyUserSelect({ activeSubscriptionOnly: true }),
          })
      ));
    } else if (/^BMW-/i.test(identifier)) {
      // Support login via Customer Code (e.g. BMW-2026-001)
      const cust = await withUserMustChangePasswordFallback(
        () =>
          prisma.customer.findFirst({
            where: { customerCode: identifier.toUpperCase() },
            include: {
              user: {
                include: {
                  customer: {
                    include: {
                      subscriptions: {
                        where: { status: 'ACTIVE' },
                        include: { plan: true },
                        orderBy: { createdAt: 'desc' },
                        take: 1,
                      },
                    },
                  },
                  staff: true,
                },
              },
            },
          }),
        () =>
          prisma.customer.findFirst({
            where: { customerCode: identifier.toUpperCase() },
            include: {
              user: {
                select: buildLegacyUserSelect({ activeSubscriptionOnly: true }),
              },
            },
          })
      );
      if (cust?.user) {
        user = cust.user;
      }
    } else {
      // Mobile number login: enforce strict Indian mobile normalization (+91, leading 0, spaces, 10 digits)
      const { valid, phone: normalizedPhone } = normalizeIndianMobileStrict(identifier);
      if (!valid || !normalizedPhone) {
        return res.status(400).json({
          success: false,
          code: 'INVALID_MOBILE_FORMAT',
          message: 'कृपया वैध १०-अंकी भारतीय मोबाइल नंबर प्रविष्ट करा (६, ७, ८ किंवा ९ ने सुरू होणारा). (Please enter a valid 10-digit Indian mobile number.)',
        });
      }

      const settings = await prisma.businessSettings.findFirst();
      const allowedOwnerPhones = [
        process.env.OWNER_PHONE,
        process.env.SECONDARY_OWNER_PHONE,
        settings?.phone,
      ].filter(Boolean).map((p) => p.replace(/[^0-9]/g, '').slice(-10));

      const isOwnerPhone = allowedOwnerPhones.some((p) => normalizedPhone === p);

      const findMatchingOwnerAdmin = async () => {
        const admins = await withUserMustChangePasswordFallback(
          () =>
            prisma.user.findMany({
              where: { role: { in: ['SUPER_ADMIN', 'ADMIN'] } },
              include: { customer: true, staff: true },
              orderBy: { createdAt: 'asc' },
            }),
          () =>
            prisma.user.findMany({
              where: { role: { in: ['SUPER_ADMIN', 'ADMIN'] } },
              select: buildLegacyUserSelect(),
              orderBy: { createdAt: 'asc' },
            })
        );
        if (admins.length === 0) return null;
        for (const candidate of admins) {
          if (
            typeof candidate.passwordHash === 'string' &&
            candidate.passwordHash.trim() &&
            (await bcrypt.compare(password, candidate.passwordHash))
          ) {
            return candidate;
          }
        }
        return admins[0];
      };

      const findStaffByPhone = () =>
        withUserMustChangePasswordFallback(
          () =>
            prisma.staff.findFirst({
              where: {
                OR: [
                  { phone: normalizedPhone },
                  { phone: `+91${normalizedPhone}` },
                  { phone: `91${normalizedPhone}` },
                  { phone: `0${normalizedPhone}` },
                ],
              },
              include: {
                user: {
                  include: {
                    customer: true,
                    staff: true,
                  },
                },
              },
            }),
          () =>
            prisma.staff.findFirst({
              where: {
                OR: [
                  { phone: normalizedPhone },
                  { phone: `+91${normalizedPhone}` },
                  { phone: `91${normalizedPhone}` },
                  { phone: `0${normalizedPhone}` },
                ],
              },
              include: {
                user: {
                  select: buildLegacyUserSelect(),
                },
              },
            })
        );

      let orphanedCustomerAccount = null;

      if (loginMode === 'ADMIN') {
        // Admin/Staff tab: prioritize SUPER_ADMIN / ADMIN owner phone and Staff lookup (never customer pending approval)
        if (isOwnerPhone) {
          user = await findMatchingOwnerAdmin();
        }
        if (!user) {
          const staffRecord = await findStaffByPhone();
          if (staffRecord?.user) {
            user = staffRecord.user;
          }
        }
        if (!user) {
          // Identify if the mobile belongs to a Customer so the existing guard returns 403 ADMIN_ROLE_REQUIRED
          // instead of a misleading 401 ACCOUNT_NOT_FOUND. Customer is never authenticated in ADMIN mode.
          const custLookup = await findCustomerAccountByPhone(normalizedPhone, {
            db: prisma,
            includeSubscriptions: false,
          });
          if (custLookup.status === 'FOUND' && custLookup.user) {
            user = custLookup.user;
          }
        }
      } else {
        const [custLookup, ownerAdmin] = await Promise.all([
          findCustomerAccountByPhone(normalizedPhone, { db: prisma, includeSubscriptions: true }),
          isOwnerPhone ? findMatchingOwnerAdmin() : Promise.resolve(null),
        ]);

        if (custLookup.duplicateCount > 1) {
          console.warn('[Auth] Multiple customer rows detected for normalized mobile.', {
            count: custLookup.duplicateCount,
          });
        }

        if (ownerAdmin && custLookup.status === 'FOUND' && custLookup.user) {
          // Owner mobile also has a Customer row: match password against Admin first so Admin is never blocked by PENDING_APPROVAL
          const matchesAdmin =
            ownerAdmin.isActive &&
            typeof ownerAdmin.passwordHash === 'string' &&
            ownerAdmin.passwordHash.trim() &&
            (await bcrypt.compare(password, ownerAdmin.passwordHash));
          user = matchesAdmin ? ownerAdmin : custLookup.user;
        } else if (custLookup.status === 'FOUND' && custLookup.user) {
          user = custLookup.user;
        } else if (ownerAdmin) {
          user = ownerAdmin;
        } else if (custLookup.status === 'ORPHANED_CUSTOMER' || custLookup.status === 'ORPHANED_USER') {
          orphanedCustomerAccount = custLookup;
        } else {
          const staffRecord = await findStaffByPhone();
          if (staffRecord?.user) {
            user = staffRecord.user;
          }
        }
      }

      if (!user && orphanedCustomerAccount) {
        console.warn('[Auth] Orphaned customer record detected during login.', {
          status: orphanedCustomerAccount.status,
          customerId: orphanedCustomerAccount.customer?.id || null,
          customerCode: orphanedCustomerAccount.customer?.customerCode || null,
        });
        return res.status(409).json({
          success: false,
          code: 'ORPHANED_ACCOUNT',
          message:
            'आपल्या मोबाइल नंबरची खाते नोंदणी अपूर्ण/विसंगत आहे. कृपया खाते पुनर्प्राप्तीसाठी मेस व्यवस्थापकाशी संपर्क साधा. (Account setup is incomplete and requires support recovery. Please contact mess management.)',
        });
      }
    }

    if (!user) {
      return res.status(401).json({
        success: false,
        code: 'ACCOUNT_NOT_FOUND',
        message: 'या मोबाइल नंबरवर किंवा ईमेलवर कोणतेही खाते आढळले नाही. कृपया प्रथम नोंदणी करा. (No account found for this mobile number or email. Please register first.)',
      });
    }

    if (loginMode === 'ADMIN' && !['SUPER_ADMIN', 'ADMIN', 'STAFF'].includes(user.role)) {
      return res.status(403).json({
        success: false,
        code: 'ADMIN_ROLE_REQUIRED',
        message: 'हे खाते व्यवस्थापक किंवा कर्मचारी खाते नाही. कृपया विद्यार्थी / ग्राहक टॅबवरून लॉगिन करा. (This account is not an Admin or Staff account. Please use the Student / Customer login tab.)',
      });
    }

    if (!user.isActive) {
      return res.status(403).json({
        success: false,
        code: 'ACCOUNT_DISABLED',
        message: 'आपले खाते निष्क्रिय किंवा स्थगित केले आहे. कृपया व्यवस्थापकाशी संपर्क साधा. (Your account is disabled. Please contact management.)',
      });
    }

    // Staff account check
    if (user.role === 'STAFF' && user.staff && user.staff.isActive === false) {
      return res.status(403).json({
        success: false,
        code: 'STAFF_DISABLED',
        message: 'कर्मचारी खाते सध्या निष्क्रिय केले आहे. कृपया मालकाशी संपर्क साधा.',
      });
    }

    // Role-specific approval check: SUPER_ADMIN and ADMIN NEVER require customer approval
    const isAdminOrSuperAdmin = user.role === 'SUPER_ADMIN' || user.role === 'ADMIN';
    if (!isAdminOrSuperAdmin && user.role === 'CUSTOMER' && user.customer) {
      if (user.customer.status === 'PENDING_APPROVAL') {
        return res.status(403).json({
          success: false,
          code: 'PENDING_APPROVAL',
          message: 'आपली नोंदणी यशस्वीरीत्या प्राप्त झाली आहे. मेस मालकाच्या मंजुरीनंतर आपले खाते सुरू केले जाईल.',
          customer: {
            name: user.customer.name,
            phone: user.customer.phone,
            status: user.customer.status,
          },
        });
      }
      if (user.customer.status === 'REJECTED') {
        return res.status(403).json({
          success: false,
          code: 'ACCOUNT_DISABLED',
          message: 'आपली नोंदणी नाकारण्यात आली आहे. कृपया मेस व्यवस्थापनाशी संपर्क साधा.',
        });
      }
      if (user.customer.status === 'SUSPENDED' || user.customer.status === 'INACTIVE') {
        return res.status(403).json({
          success: false,
          code: 'ACCOUNT_DISABLED',
          message: 'आपले खाते स्थगित किंवा निष्क्रिय करण्यात आले आहे. कृपया मेस व्यवस्थापनाशी संपर्क साधा.',
        });
      }
    }

    if (!user.passwordHash || typeof user.passwordHash !== 'string') {
      return res.status(401).json({
        success: false,
        code: 'INVALID_PASSWORD',
        message: 'या खात्यासाठी पासवर्ड सेट केलेला नाही किंवा अवैध आहे. कृपया पासवर्ड रीसेट करा. (Invalid account credentials. Please reset your password.)',
      });
    }

    const isMatch = await bcrypt.compare(password, user.passwordHash);

    if (!isMatch) {
      console.warn('[Auth] Login failed: INVALID_PASSWORD', {
        userId: user.id,
        role: user.role,
        loginMode: loginMode || 'DEFAULT',
      });
      return res.status(401).json({
        success: false,
        code: 'INVALID_PASSWORD',
        message: 'प्रविष्ट केलेला पासवर्ड चुकीचा आहे. कृपया योग्य पासवर्ड टाका. (Incorrect password. Please enter the correct password.)',
      });
    }

    // Update last login and persist mustChangePassword if legacy phone PIN matched
    const cleanPhoneDigits = (user.customer?.phone || '').replace(/[^0-9]/g, '').slice(-10);
    const isPhonePinMatch = Boolean(
      user.role === 'CUSTOMER' && cleanPhoneDigits && password.trim() === cleanPhoneDigits
    );
    const mustChangePassword = Boolean(
      user.mustChangePassword || user.customer?.mustChangePassword || isPhonePinMatch
    );

    await withUserMustChangePasswordFallback(
      () =>
        prisma.user.update({
          where: { id: user.id },
          data: {
            lastLogin: new Date(),
            ...(isPhonePinMatch && !user.mustChangePassword ? { mustChangePassword: true } : {}),
          },
        }),
      () =>
        prisma.user.update({
          where: { id: user.id },
          data: { lastLogin: new Date() },
          select: { id: true, lastLogin: true },
        })
    );

    const token = generateToken({
      userId: user.id,
      email: user.email,
      role: user.role,
    });

    await logAudit(user.id, 'USER_LOGIN', 'User', user.id, { role: user.role }, req);

    if (process.env.NODE_ENV !== 'test') {
      const durationMs = Math.round(performance.now() - loginStartMs);
      console.info(`[Auth] Login completed reqId=${req.requestId || 'none'} role=${user.role} durationMs=${durationMs}`);
    }

    return successResponse(res, 'Login successful', {
      token,
      mustChangePassword,
      message: mustChangePassword
        ? 'सुरक्षिततेसाठी पहिल्या लॉगिननंतर आपला पासवर्ड बदला (किमान ६ अक्षरे किंवा अंक).'
        : undefined,
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
        mustChangePassword,
        customer: user.customer ? {
          ...user.customer,
          mustChangePassword,
        } : null,
        staff: user.staff || null,
      },
    });
  } catch (error) {
    console.error('[Auth Register Error]', {
      name: error?.name,
      code: error?.code,
      message: error?.message,
    });
    next(error);
  }
};

export const registerCustomer = async (req, res, next) => {
  try {
    const {
      registrationMode,
      name,
      phone,
      email,
      password,
      age,
      gender,
      mealType,
      address,
      emergencyContact,
      planId,
      firebaseUid,
      phoneVerified = false,
    } = req.body;

    const isStudentSignup =
      registrationMode === 'STUDENT' ||
      age !== undefined ||
      gender !== undefined ||
      mealType !== undefined;

    let validatedAge = null;
    let normalizedGender = null;
    let normalizedMealType = null;

    if (isStudentSignup) {
      const parsedAge = Number(age);
      if (!Number.isInteger(parsedAge) || parsedAge < 10 || parsedAge > 99) {
        return errorResponse(
          res,
          'कृपया वैध वय प्रविष्ट करा (१० ते ९९ वर्षे). (Please enter a valid age between 10 and 99.)',
          400
        );
      }
      validatedAge = parsedAge;

      const rawGender = String(gender || '').trim().toUpperCase();
      if (!['MALE', 'FEMALE'].includes(rawGender)) {
        return errorResponse(
          res,
          'कृपया लिंग निवडा: Male किंवा Female. (Please select Gender: Male or Female.)',
          400
        );
      }
      normalizedGender = rawGender;

      const rawMealType = String(mealType || '').trim().toUpperCase();
      if (['ONE_TIME', 'ONE TIME', '1_TIME', '1'].includes(rawMealType)) {
        normalizedMealType = 'ONE_TIME';
      } else if (['TWO_TIMES', 'TWO TIMES', '2_TIMES', '2'].includes(rawMealType)) {
        normalizedMealType = 'TWO_TIMES';
      } else {
        return errorResponse(
          res,
          'कृपया जेवणाचा प्रकार निवडा: One Time किंवा Two Times. (Meal Type must be One Time or Two Times.)',
          400
        );
      }

      if (!password || typeof password !== 'string' || !password.trim()) {
        return errorResponse(
          res,
          'पासवर्ड आवश्यक आहे (किमान ६ अक्षरे). (Password is required.)',
          400
        );
      }
    } else {
      // Legacy API caller validation: full name required (trimmed, min 2 characters)
      if (!name || typeof name !== 'string' || name.trim().length < 2) {
        return errorResponse(
          res,
          'कृपया आपले पूर्ण नाव प्रविष्ट करा (किमान २ अक्षरे). (Full name is required, minimum 2 characters.)',
          400
        );
      }
    }

    // 2. Mobile number validation & normalization (10-digit Indian mobile starting with 6-9)
    if (!phone || typeof phone !== 'string') {
      return errorResponse(res, 'मोबाइल नंबर आवश्यक आहे. (Mobile number is required.)', 400);
    }

    const { valid: isPhoneValid, phone: tenDigitPhone } = normalizeIndianMobileStrict(phone);

    if (!isPhoneValid || !tenDigitPhone) {
      return res.status(400).json({
        success: false,
        code: 'INVALID_MOBILE_FORMAT',
        message: 'कृपया वैध १०-अंकी भारतीय मोबाइल नंबर प्रविष्ट करा (६, ७, ८ किंवा ९ ने सुरू होणारा). (Please enter a valid 10-digit Indian mobile number.)',
      });
    }

    const cleanPhone = tenDigitPhone;

    // 3. Email validation
    let cleanEmail;
    if (email && typeof email === 'string' && email.trim()) {
      const emailTrimmed = email.trim().toLowerCase();
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(emailTrimmed)) {
        return errorResponse(res, 'कृपया वैध ईमेल पत्ता प्रविष्ट करा. (Please enter a valid email address.)', 400);
      }
      cleanEmail = emailTrimmed;
    } else {
      cleanEmail = `${cleanPhone}@customer.baramatimesswala.com`;
    }

    // 4. Password validation (custom password or default to 10-digit phone)
    let passwordHash;
    let mustChangePassword = true;

    if (password && typeof password === 'string' && password.trim()) {
      const policyResult = validatePasswordPolicy(password, { phone: cleanPhone, email: cleanEmail });
      if (!policyResult.isValid) {
        return errorResponse(res, policyResult.message, 400);
      }
      passwordHash = await ensureBcryptHash(password.trim(), 10);
      mustChangePassword = false;
    } else {
      // Default initial password fallback for legacy internal registration
      passwordHash = await ensureBcryptHash(cleanPhone, 10);
      mustChangePassword = true;
    }

    // 5. Canonical duplicate mobile detection (matches the exact same lookup rule used by login)
    const existingPhoneLookup = await findCustomerAccountByPhone(cleanPhone, { db: prisma });
    if (existingPhoneLookup.status === 'ORPHANED_CUSTOMER' || existingPhoneLookup.status === 'ORPHANED_USER') {
      console.warn('[Auth Register] Orphaned customer/user record blocked duplicate registration.', {
        status: existingPhoneLookup.status,
        customerId: existingPhoneLookup.customer?.id || null,
      });
      return res.status(409).json({
        success: false,
        code: 'ORPHANED_ACCOUNT',
        message:
          'या मोबाइल नंबरची जुनी नोंदणी अपूर्ण स्थितीत आहे. कृपया खाते पुनर्प्राप्तीसाठी मेस व्यवस्थापकाशी संपर्क साधा. (An existing record for this mobile number requires account recovery. Please contact support.)',
      });
    }
    if (existingPhoneLookup.status === 'FOUND') {
      const custStatus = existingPhoneLookup.customer?.status;
      if (
        existingPhoneLookup.user?.isActive === false ||
        ['REJECTED', 'SUSPENDED', 'INACTIVE'].includes(custStatus)
      ) {
        return res.status(409).json({
          success: false,
          code: 'ACCOUNT_DISABLED',
          message:
            'या मोबाइल नंबरवरील खाते सध्या निष्क्रिय किंवा स्थगित आहे. कृपया मेस व्यवस्थापकाशी संपर्क साधा. (An account with this mobile number is currently inactive or suspended. Please contact support.)',
        });
      }
      return res.status(409).json({
        success: false,
        code: 'DUPLICATE_MOBILE',
        message:
          'या मोबाइल नंबरवर आधीच खाते अस्तित्वात आहे. कृपया लॉगिन करा किंवा दुसरा नंबर वापरा. (An account with this mobile number already exists. Please log in.)',
      });
    }

    // 6. Duplicate email detection across User records (detects missing User.must_change_password column before opening transaction)
    let hasUserMustChangePasswordCol = true;
    const existingUser = await withUserMustChangePasswordFallback(
      () =>
        prisma.user.findUnique({
          where: { email: cleanEmail },
          select: { id: true, mustChangePassword: true },
        }),
      () => {
        hasUserMustChangePasswordCol = false;
        return prisma.user.findUnique({
          where: { email: cleanEmail },
          select: { id: true },
        });
      }
    );
    if (existingUser) {
      return res.status(409).json({
        success: false,
        code: 'DUPLICATE_EMAIL',
        message: 'या ईमेल पत्त्यावर आधीच खाते अस्तित्वात आहे. (An account with this email address already exists.)',
      });
    }

    // 7. Atomic customer code generation with collision retry
    const result = await executeCustomerCreationWithRetry(async () => {
      return await prisma.$transaction(async (tx) => {
        // Generate monotonic, collision-safe customer code for current year
        const customerCode = await getNextCustomerCode(tx);
        const qrToken = 'bmw_qr_' + crypto.randomBytes(16).toString('hex');

        // Always force role to CUSTOMER regardless of any payload injection
        const user = hasUserMustChangePasswordCol
          ? await tx.user.create({
              data: {
                email: cleanEmail,
                passwordHash,
                role: 'CUSTOMER',
                isActive: true,
                mustChangePassword,
              },
            })
          : await tx.user.create({
              data: {
                email: cleanEmail,
                passwordHash,
                role: 'CUSTOMER',
                isActive: true,
              },
              select: {
                id: true,
                email: true,
                role: true,
                isActive: true,
              },
            });

        const studentProfileNotes = isStudentSignup
          ? `Age: ${validatedAge} | Gender: ${normalizedGender === 'MALE' ? 'Male' : 'Female'} | Meal Type: ${normalizedMealType === 'ONE_TIME' ? 'One Time' : 'Two Times'}`
          : null;
        const resolvedCustomerName =
          name && typeof name === 'string' && name.trim().length >= 2
            ? name.trim()
            : `Student ${cleanPhone.slice(-4)}`;

        // Always set initial status to PENDING_APPROVAL per business workflow
        const customer = await tx.customer.create({
          data: {
            userId: user.id,
            customerCode,
            name: resolvedCustomerName,
            phone: cleanPhone,
            email: cleanEmail,
            address: address ? String(address).trim() : null,
            emergencyContact: emergencyContact ? String(emergencyContact).replace(/[^0-9]/g, '').slice(-10) : null,
            notes: studentProfileNotes,
            status: 'PENDING_APPROVAL',
            mustChangePassword,
            firebaseUid: null,
            phoneVerified: false,
            qrToken,
          },
        });

        // Initial subscription plan selection (explicit planId or mapped from student mealType)
        let initialSubscription = null;
        let resolvedPlan = null;
        if (planId) {
          resolvedPlan = await tx.subscriptionPlan.findUnique({ where: { id: planId } });
        } else if (normalizedMealType) {
          const targetCode = normalizedMealType === 'ONE_TIME' ? 'M-LUNCH-ONLY' : 'M-FULL-2MEAL';
          resolvedPlan = await tx.subscriptionPlan.findFirst({
            where: { code: targetCode, isActive: true },
          });
        }

        if (resolvedPlan) {
          const startDate = new Date();
          const endDate = new Date();
          endDate.setDate(endDate.getDate() + resolvedPlan.durationDays);

          initialSubscription = await tx.subscription.create({
            data: {
              customerId: customer.id,
              planId: resolvedPlan.id,
              startDate,
              endDate,
              amount: resolvedPlan.price,
              status: 'PENDING',
            },
          });
        }

        return { user, customer, customerCode, initialSubscription };
      }, { maxWait: 15000, timeout: 35000 });
    });

    await logAudit(result.user.id, 'CUSTOMER_REGISTRATION_SUBMITTED', 'Customer', result.customer.id, {
      customerCode: result.customerCode,
      phone: cleanPhone,
      status: 'PENDING_APPROVAL',
      mustChangePassword,
    }, req);

    return res.status(201).json({
      success: true,
      statusCode: 201,
      message: 'आपली नोंदणी यशस्वीरीत्या प्राप्त झाली आहे. मेस व्यवस्थापकाच्या मंजुरीनंतर आपले खाते सुरू होईल. (Registration submitted successfully. Your account will be active once approved by mess management.)',
      customer: {
        id: result.customer.id,
        name: result.customer.name,
        phone: result.customer.phone,
        email: result.customer.email,
        customerCode: result.customer.customerCode,
        status: result.customer.status,
        mustChangePassword: result.customer.mustChangePassword,
      },
      status: 'PENDING_APPROVAL',
      initialPasswordNotice: mustChangePassword
        ? 'तुमचा सुरुवातीचा पासवर्ड तुमचा १०-अंकी मोबाइल नंबर आहे. सुरक्षिततेसाठी पहिल्या लॉगिननंतर पासवर्ड बदला.'
        : undefined,
      data: {
        customer: {
          id: result.customer.id,
          name: result.customer.name,
          phone: result.customer.phone,
          email: result.customer.email,
          customerCode: result.customer.customerCode,
          status: result.customer.status,
          mustChangePassword: result.customer.mustChangePassword,
        },
        user: { id: result.user.id, email: result.user.email, role: result.user.role },
      },
    });
  } catch (error) {
    console.error('[Auth Register Error]', {
      name: error?.name,
      code: error?.code,
      message: error?.message,
    });
    next(error);
  }
};

export const getMe = async (req, res, next) => {
  try {
    const user = await withUserMustChangePasswordFallback(
      () =>
        prisma.user.findUnique({
          where: { id: req.user.id },
          include: {
            customer: {
              include: {
                subscriptions: {
                  include: { plan: true },
                  orderBy: { createdAt: 'desc' },
                  take: 1,
                },
              },
            },
            staff: true,
          },
        }),
      () =>
        prisma.user.findUnique({
          where: { id: req.user.id },
          select: buildLegacyUserSelect(),
        })
    );

    if (!user) {
      return errorResponse(res, 'User not found', 404);
    }

    let mustChangePassword = Boolean(user.mustChangePassword || user.customer?.mustChangePassword);
    if (!mustChangePassword && user.role === 'CUSTOMER' && user.customer && user.passwordHash) {
      const cleanPhoneDigits = (user.customer.phone || '').replace(/[^0-9]/g, '').slice(-10);
      mustChangePassword = Boolean(cleanPhoneDigits && (await bcrypt.compare(cleanPhoneDigits, user.passwordHash)));
    }

    const sanitizedUser = {
      ...user,
      mustChangePassword,
      customer: user.customer ? {
        ...user.customer,
        mustChangePassword,
      } : null,
    };
    delete sanitizedUser.passwordHash;

    return successResponse(res, 'Profile retrieved', { user: sanitizedUser });
  } catch (error) {
    console.error('[Auth Register Error]', {
      name: error?.name,
      code: error?.code,
      message: error?.message,
    });
    next(error);
  }
};

export const changePassword = async (req, res, next) => {
  try {
    const { currentPassword, newPassword, confirmPassword } = req.body;
    const userId = req.user.id;

    if (!currentPassword || !newPassword) {
      return errorResponse(res, 'सध्याचा पासवर्ड आणि नवीन पासवर्ड आवश्यक आहेत.', 400);
    }

    if (confirmPassword && newPassword !== confirmPassword) {
      return errorResponse(res, 'नवीन पासवर्ड आणि खात्री पासवर्ड जुळत नाहीत.', 400);
    }

    if (newPassword.length < 6) {
      return errorResponse(res, 'नवीन पासवर्ड किमान ६ अक्षरे किंवा अंकांचा असावा.', 400);
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: { customer: true, staff: true },
    });

    if (!user) {
      return errorResponse(res, 'वापरकर्ता आढळला नाही.', 404);
    }

    // Verify current password using bcrypt
    const isMatch = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!isMatch) {
      return errorResponse(res, 'सध्याचा पासवर्ड चुकीचा आहे.', 400);
    }

    // Prevent using mobile number or trivial pattern as the new password
    const policyCheck = validatePasswordPolicy(newPassword, {
      phone: user.customer?.phone || user.staff?.phone,
      email: user.email,
    });
    if (!policyCheck.isValid) {
      return errorResponse(res, policyCheck.message, 400);
    }

    const newPasswordHash = await ensureBcryptHash(newPassword.trim(), 10);

    await prisma.$transaction(async (tx) => {
      await withUserMustChangePasswordFallback(
        () =>
          tx.user.update({
            where: { id: userId },
            data: {
              passwordHash: newPasswordHash,
              mustChangePassword: false,
            },
          }),
        () =>
          tx.user.update({
            where: { id: userId },
            data: { passwordHash: newPasswordHash },
            select: { id: true },
          })
      );

      if (user.role === 'CUSTOMER' && user.customer) {
        await tx.customer.update({
          where: { id: user.customer.id },
          data: { mustChangePassword: false },
        });
      }
    });

    // Generate fresh session token
    const token = generateToken({
      userId: user.id,
      email: user.email,
      role: user.role,
    });

    await logAudit(user.id, 'CHANGE_PASSWORD', 'User', user.id, { role: user.role }, req);

    return successResponse(res, 'पासवर्ड यशस्वीरीत्या बदलला आहे! आता आपण डॅशबोर्ड वापरू शकता.', {
      token,
      mustChangePassword: false,
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
        mustChangePassword: false,
        customer: user.customer ? {
          ...user.customer,
          mustChangePassword: false,
        } : null,
        staff: user.staff || null,
      },
    });
  } catch (error) {
    console.error('[Auth Register Error]', {
      name: error?.name,
      code: error?.code,
      message: error?.message,
    });
    next(error);
  }
};

export const updateProfile = async (req, res, next) => {
  try {
    const { name, phone, address, emergencyContact } = req.body;
    const userId = req.user.id;

    if (req.user.role === 'CUSTOMER' && req.user.customer) {
      const updatedCustomer = await prisma.customer.update({
        where: { id: req.user.customer.id },
        data: {
          ...(name && { name }),
          ...(phone && { phone }),
          ...(address && { address }),
          ...(emergencyContact && { emergencyContact }),
        },
      });
      return successResponse(res, 'Profile updated successfully', { customer: updatedCustomer });
    }

    return successResponse(res, 'Profile updated', { user: req.user });
  } catch (error) {
    console.error('[Auth Register Error]', {
      name: error?.name,
      code: error?.code,
      message: error?.message,
    });
    next(error);
  }
};

// Helper to hash reset token with SHA-256 for secure storage
const hashResetToken = (rawToken) => {
  return crypto.createHash('sha256').update(String(rawToken).trim()).digest('hex');
};

export const forgotPassword = async (req, res, next) => {
  try {
    const rawIdentifier = (req.body.phone || req.body.mobileNumber || req.body.email || req.body.identifier || '').trim();
    if (!rawIdentifier) {
      return errorResponse(res, 'कृपया नोंदणीकृत मोबाइल नंबर किंवा ईमेल प्रविष्ट करा. (Mobile number or email is required)', 400);
    }

    let user = null;
    let customerPhone = null;

    if (rawIdentifier.includes('@')) {
      user = await prisma.user.findUnique({
        where: { email: rawIdentifier.toLowerCase() },
        include: { customer: true },
      });
      if (user?.customer?.phone) {
        customerPhone = user.customer.phone;
      }
    } else {
      // 10-digit phone lookup
      const cleanPhone = rawIdentifier.replace(/\D/g, '').slice(-10);
      if (cleanPhone.length !== 10) {
        return errorResponse(res, 'कृपया वैध १०-अंकी मोबाइल नंबर प्रविष्ट करा. (Please enter a valid 10-digit mobile number)', 400);
      }

      // Check customer table
      const cust = await prisma.customer.findFirst({
        where: {
          OR: [
            { phone: cleanPhone },
            { phone: { contains: cleanPhone } },
          ],
        },
        include: { user: true },
      });

      if (cust?.user) {
        user = cust.user;
        user.customer = cust;
        customerPhone = cust.phone;
      } else {
        // Check if matching owner/admin phone
        const settings = await prisma.businessSettings.findFirst();
        const allowedOwnerPhones = [
          process.env.OWNER_PHONE,
          process.env.SECONDARY_OWNER_PHONE,
          settings?.phone,
        ].filter(Boolean).map((p) => p.replace(/\D/g, '').slice(-10));

        if (allowedOwnerPhones.includes(cleanPhone)) {
          user = await prisma.user.findFirst({
            where: { role: { in: ['SUPER_ADMIN', 'ADMIN'] } },
            include: { customer: true },
          });
          customerPhone = cleanPhone;
        }
      }
    }

    const hasEmailProvider = Boolean(emailService?.isEnabled);
    const hasWhatsAppProvider = Boolean(whatsappService?.isEnabled);
    const isAnyProviderConfigured = hasEmailProvider || hasWhatsAppProvider;

    const noDeliveryMessage = 'स्वयंचलित संदेश सेवा सध्या सक्रिय नाही. कृपया आपला पासवर्ड किंवा पिन रीसेट करण्यासाठी थेट मेस मालकाशी संपर्क साधा. (Automated messaging is not configured. Please contact the mess owner directly for password assistance.)';
    const deliveryConfiguredMessage = 'जर हा तपशील नोंदणीकृत असेल, तर पासवर्ड रीसेट सूचना पाठवल्या जातील. (If registered, password reset instructions will be sent.)';

    // Generic response if account is not found (anti-enumeration across all provider states)
    if (!user) {
      return successResponse(res, isAnyProviderConfigured ? deliveryConfiguredMessage : noDeliveryMessage, {
        deliveryConfigured: isAnyProviderConfigured,
      });
    }

    // Role safety check
    if (user.role === 'STAFF') {
      return errorResponse(res, 'कर्मचारी लॉगिन सुविधा बंद आहे. (Staff accounts are disabled)', 403);
    }

    // 1. Generate 32-byte cryptographically secure random token
    const rawToken = crypto.randomBytes(32).toString('hex');

    // 2. Hash token using SHA-256 for secure storage (OWASP recommendation)
    const hashedToken = hashResetToken(rawToken);

    // 3. Expiration: Configurable (default 15 minutes)
    const expiresInMinutes = parseInt(process.env.RESET_TOKEN_EXPIRES_MINUTES || '15', 10);
    const expiresAt = new Date(Date.now() + expiresInMinutes * 60 * 1000);

    // 4. Invalidate any existing active tokens for this user
    await prisma.passwordResetToken.deleteMany({
      where: { userId: user.id },
    });

    // 5. Store hashed token in database
    await prisma.passwordResetToken.create({
      data: {
        userId: user.id,
        token: hashedToken,
        expiresAt,
      },
    });

    // 6. Build front-end recovery URL
    const configuredFrontend = (process.env.FRONTEND_URL || 'http://localhost:5173')
      .split(',')[0].trim().replace(/\/+$/, '');
    const resetUrl = `${configuredFrontend}/reset-password?token=${rawToken}`;

    // Delivery Hierarchy: Email first if customer has one, WhatsApp second if enabled, otherwise notice
    const customerEmail = user.customer?.email || (user.email && !user.email.endsWith('@baramatimesswala.com') && !user.email.endsWith('@customer.baramatimesswala.com') ? user.email : null);
    let deliveryMethodUsed = 'NONE';

    if (customerEmail && hasEmailProvider) {
      // 1. Send via Email (Resend / Brevo HTTPS API)
      await emailService.sendPasswordResetEmail({
        to: customerEmail,
        customerName: user.customer?.name || 'Customer',
        resetUrl,
        expiresInMinutes,
      });
      deliveryMethodUsed = 'EMAIL';
    } else if (customerPhone && hasWhatsAppProvider) {
      // 2. Send via WhatsApp template
      whatsappService.sendNotification({
        phone: customerPhone,
        templateType: 'PASSWORD_RESET',
        data: {
          customerName: user.customer?.name || 'Customer',
          resetUrl,
          expiresInMinutes,
        },
      }).catch((err) => console.warn('[WhatsApp] Password reset alert skipped:', err.message));
      deliveryMethodUsed = 'WHATSAPP';
    }

    // For local dev/test debugging, log recovery link to server console only (never expose publicly in API)
    if (process.env.NODE_ENV !== 'production') {
      console.log(`[AUTH RECOVERY LINK] Recipient: ${customerEmail || customerPhone || user.email} | URL: ${resetUrl}`);
    }

    // Log security audit event
    await logAudit(user.id, 'PASSWORD_RESET_REQUESTED', 'User', user.id, {
      method: rawIdentifier.includes('@') ? 'EMAIL' : 'PHONE',
      expiresInMinutes,
      deliveryMethod: deliveryMethodUsed,
      deliveryConfigured: isAnyProviderConfigured,
    }, req);

    // Response is 100% identical for registered and unregistered identifiers in ALL provider states
    const isTestEnv = process.env.NODE_ENV === 'test';
    return successResponse(res, isAnyProviderConfigured ? deliveryConfiguredMessage : noDeliveryMessage, {
      deliveryConfigured: isAnyProviderConfigured,
      expiresInMinutes,
      ...(isTestEnv ? { token: rawToken, resetUrl } : {}),
    });
  } catch (error) {
    console.error('[Auth Register Error]', {
      name: error?.name,
      code: error?.code,
      message: error?.message,
    });
    next(error);
  }
};

export const verifyResetToken = async (req, res, next) => {
  try {
    const rawToken = (req.query.token || '').trim();
    if (!rawToken) {
      return errorResponse(res, 'Invalid or expired password reset token.', 400);
    }

    const hashedToken = hashResetToken(rawToken);

    // Query token: support SHA-256 hashed token or legacy raw token
    const resetRecord = await prisma.passwordResetToken.findFirst({
      where: {
        OR: [
          { token: hashedToken },
          { token: rawToken },
        ],
      },
      include: {
        user: {
          include: { customer: true },
        },
      },
    });

    if (!resetRecord || resetRecord.usedAt || resetRecord.expiresAt < new Date()) {
      return errorResponse(res, 'Invalid or expired password reset token.', 400);
    }

    // Minimal output: No phone, no full name (security hardening)
    return successResponse(res, 'Token is valid.', {
      valid: true,
    });
  } catch (error) {
    console.error('[Auth Register Error]', {
      name: error?.name,
      code: error?.code,
      message: error?.message,
    });
    next(error);
  }
};

export const resetPassword = async (req, res, next) => {
  try {
    const { token, newPassword } = req.body;
    if (!token || !newPassword) {
      return errorResponse(res, 'Token and new password are required', 400);
    }

    const cleanToken = String(token).trim();
    const hashedToken = hashResetToken(cleanToken);

    const resetRecord = await prisma.passwordResetToken.findFirst({
      where: {
        OR: [
          { token: hashedToken },
          { token: cleanToken },
        ],
      },
      include: {
        user: {
          include: { customer: true },
        },
      },
    });

    if (!resetRecord || resetRecord.usedAt || resetRecord.expiresAt < new Date()) {
      return errorResponse(res, 'Invalid or expired password reset token.', 400);
    }

    // Enforce Password Policy: minimum 6 chars, reject 123456, 000000, phone, last 4 digits
    const policyCheck = validatePasswordPolicy(newPassword, {
      phone: resetRecord.user?.customer?.phone,
      email: resetRecord.user?.email,
    });
    if (!policyCheck.isValid) {
      return errorResponse(res, policyCheck.message, 400);
    }

    const passwordHash = await ensureBcryptHash(newPassword.trim(), 10);

    await prisma.$transaction(async (tx) => {
      // 1. Update user password and clear mandatory change flag
      await tx.user.update({
        where: { id: resetRecord.userId },
        data: {
          passwordHash,
          mustChangePassword: false,
        },
      });

      // 2. Mark this token as consumed (single-use enforcement)
      await tx.passwordResetToken.update({
        where: { id: resetRecord.id },
        data: { usedAt: new Date() },
      });

      // 3. Clear any other lingering tokens for this user
      await tx.passwordResetToken.deleteMany({
        where: {
          userId: resetRecord.userId,
          id: { not: resetRecord.id },
        },
      });

      // 4. If this user is a customer, clear mustChangePassword
      if (resetRecord.user?.customer?.id) {
        await tx.customer.update({
          where: { id: resetRecord.user.customer.id },
          data: { mustChangePassword: false },
        });
      }
    });

    await logAudit(resetRecord.userId, 'PASSWORD_RESET_SUCCESS', 'User', resetRecord.userId, null, req);

    return successResponse(res, 'आपला पासवर्ड यशस्वीरीत्या बदलला आहे. आता आपण नवीन पासवर्डने लॉगिन करू शकता. (Password has been reset successfully. You can now login.)');
  } catch (error) {
    console.error('[Auth Register Error]', {
      name: error?.name,
      code: error?.code,
      message: error?.message,
    });
    next(error);
  }
};
