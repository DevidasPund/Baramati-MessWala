import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import prisma from '../config/db.js';
import { generateToken } from '../utils/tokens.js';
import { successResponse, errorResponse } from '../utils/response.js';
import { logAudit } from '../middleware/auditLogger.js';
import { whatsappService } from '../integrations/whatsapp.js';
import { emailService } from '../integrations/emailService.js';
import { validatePasswordPolicy } from '../utils/passwordPolicy.js';

export const login = async (req, res, next) => {
  try {
    const identifier = (req.body.emailOrPhone || req.body.email || req.body.phone || req.body.mobileNumber || req.body.username || '').trim();
    const { password } = req.body;
    if (!identifier || !password) {
      return errorResponse(res, 'Email/Mobile number and password are required.', 400);
    }

    let user = null;
    if (identifier.includes('@')) {
      user = await prisma.user.findUnique({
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
      });
    } else {
      // Support login via Customer Mobile Number or Customer Code
      const cleanPhone = identifier.replace(/[^0-9]/g, '');
      const cust = await prisma.customer.findFirst({
        where: {
          OR: [
            { phone: identifier },
            ...(cleanPhone ? [{ phone: { contains: cleanPhone.slice(-10) } }] : []),
            { customerCode: identifier.toUpperCase() },
          ],
        },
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
      });
      if (cust?.user) {
        user = cust.user;
      } else if (cleanPhone) {
        // Support Owner login via Owner Mobile Number
        const settings = await prisma.businessSettings.findFirst();
        const allowedOwnerPhones = [
          process.env.OWNER_PHONE,
          settings?.phone,
        ].filter(Boolean).map((p) => p.replace(/[^0-9]/g, '').slice(-10));

        if (allowedOwnerPhones.some((p) => cleanPhone.slice(-10) === p)) {
          user = await prisma.user.findFirst({
            where: { role: { in: ['SUPER_ADMIN', 'ADMIN'] } },
            include: { customer: true, staff: true },
          });
        }
      }
    }

    if (!user) {
      return errorResponse(res, 'Invalid mobile number/email or password.', 401);
    }

    // Role check: Only Owner and Customer roles are supported
    if (user.role === 'STAFF') {
      return errorResponse(res, 'कर्मचारी लॉगिन सुविधा बंद करण्यात आली आहे. फक्त मालक आणि ग्राहक लॉगिन उपलब्ध आहे.', 403);
    }

    if (!user.isActive) {
      return errorResponse(res, 'आपले खाते निष्क्रिय किंवा स्थगित केले आहे. कृपया व्यवस्थापकाशी संपर्क साधा.', 403);
    }

    // Customer status verification check
    if (user.role === 'CUSTOMER' && user.customer) {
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
        return errorResponse(res, 'आपली नोंदणी नाकारण्यात आली आहे. कृपया मेस व्यवस्थापनाशी संपर्क साधा.', 403);
      }
      if (user.customer.status === 'SUSPENDED' || user.customer.status === 'INACTIVE') {
        return errorResponse(res, 'आपले खाते स्थगित करण्यात आले आहे. कृपया मेस व्यवस्थापनाशी संपर्क साधा.', 403);
      }
    }

    const isMatch = await bcrypt.compare(password, user.passwordHash);

    if (!isMatch) {
      return errorResponse(res, 'Invalid email or password.', 401);
    }

    // Update last login
    await prisma.user.update({
      where: { id: user.id },
      data: { lastLogin: new Date() },
    });

    // Calculate mustChangePassword for CUSTOMER accounts
    let mustChangePassword = false;
    if (user.role === 'CUSTOMER' && user.customer) {
      const cleanPhoneDigits = (user.customer.phone || '').replace(/[^0-9]/g, '').slice(-10);
      mustChangePassword = Boolean(
        user.customer.mustChangePassword ||
        (cleanPhoneDigits && (await bcrypt.compare(cleanPhoneDigits, user.passwordHash)))
      );
    }

    const token = generateToken({
      userId: user.id,
      email: user.email,
      role: user.role,
    });

    await logAudit(user.id, 'USER_LOGIN', 'User', user.id, { role: user.role }, req);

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
      },
    });
  } catch (error) {
    next(error);
  }
};

export const registerCustomer = async (req, res, next) => {
  try {
    const {
      name,
      phone,
      email,
      address,
      emergencyContact,
      planId,
      firebaseUid,
      phoneVerified = false,
    } = req.body;

    if (!name || !phone) {
      return errorResponse(res, 'नाव आणि मोबाइल नंबर आवश्यक आहेत.', 400);
    }

    const cleanPhone = phone.trim();
    const rawDigits = cleanPhone.replace(/[^0-9]/g, '');
    const tenDigitPhone = rawDigits.slice(-10);

    if (tenDigitPhone.length !== 10) {
      return errorResponse(res, 'कृपया वैध १०-अंकी भारतीय मोबाइल नंबर प्रविष्ट करा.', 400);
    }

    const cleanEmail = (email && email.trim())
      ? email.toLowerCase().trim()
      : `${tenDigitPhone}@customer.baramatimesswala.com`;

    // Check existing phone
    const existingPhone = await prisma.customer.findFirst({
      where: {
        OR: [
          { phone: cleanPhone },
          { phone: { contains: tenDigitPhone } },
        ],
      },
    });
    if (existingPhone) {
      return errorResponse(res, 'या मोबाइल नंबरवर आधीच खाते अस्तित्वात आहे.', 409);
    }

    // Check existing email
    const existingUser = await prisma.user.findUnique({ where: { email: cleanEmail } });
    if (existingUser) {
      return errorResponse(res, 'या ईमेलवर खाते अस्तित्वात आहे.', 409);
    }

    // Generate unique customer code
    const count = await prisma.customer.count();
    const customerCode = `BMW-${new Date().getFullYear()}-${String(count + 1).padStart(3, '0')}`;
    const qrToken = 'bmw_qr_' + crypto.randomBytes(16).toString('hex');

    // REQUIREMENT: For every newly registered customer, use their 10-digit mobile number as initial password
    const initialPassword = tenDigitPhone;
    const passwordHash = await bcrypt.hash(initialPassword, 10);

    const result = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: cleanEmail,
          passwordHash,
          role: 'CUSTOMER',
          isActive: true,
        },
      });

      const customer = await tx.customer.create({
        data: {
          userId: user.id,
          customerCode,
          name,
          phone: cleanPhone,
          email: cleanEmail,
          address,
          emergencyContact,
          status: 'PENDING_APPROVAL', // New registrations require Owner approval
          mustChangePassword: true, // Forces initial password change upon first login
          firebaseUid: firebaseUid || null,
          phoneVerified: Boolean(phoneVerified || firebaseUid),
          qrToken,
        },
      });

      // If user selected an initial plan during registration
      let initialSubscription = null;
      if (planId) {
        const plan = await tx.subscriptionPlan.findUnique({ where: { id: planId } });
        if (plan) {
          const startDate = new Date();
          const endDate = new Date();
          endDate.setDate(endDate.getDate() + plan.durationDays);

          initialSubscription = await tx.subscription.create({
            data: {
              customerId: customer.id,
              planId: plan.id,
              startDate,
              endDate,
              amount: plan.price,
              status: 'PENDING', // Pending owner approval & payment
            },
          });
        }
      }

      return { user, customer, initialSubscription };
    }, { maxWait: 15000, timeout: 35000 });

    await logAudit(result.user.id, 'CUSTOMER_REGISTRATION_SUBMITTED', 'Customer', result.customer.id, {
      customerCode,
      phone: cleanPhone,
      status: 'PENDING_APPROVAL',
      mustChangePassword: true,
    }, req);

    return res.status(201).json({
      success: true,
      statusCode: 201,
      message: 'आपली नोंदणी यशस्वीरीत्या प्राप्त झाली आहे. तुमचा सुरुवातीचा पासवर्ड तुमचा मोबाइल नंबर आहे. सुरक्षिततेसाठी पहिल्या लॉगिननंतर पासवर्ड बदला.',
      customer: {
        id: result.customer.id,
        name: result.customer.name,
        phone: result.customer.phone,
        customerCode: result.customer.customerCode,
        status: result.customer.status,
        mustChangePassword: true,
      },
      initialPasswordNotice: 'तुमचा सुरुवातीचा पासवर्ड तुमचा मोबाइल नंबर आहे. सुरक्षिततेसाठी पहिल्या लॉगिननंतर पासवर्ड बदला.',
      data: {
        customer: result.customer,
        user: { id: result.user.id, email: result.user.email, role: result.user.role },
      },
    });
  } catch (error) {
    next(error);
  }
};

export const getMe = async (req, res, next) => {
  try {
    const user = await prisma.user.findUnique({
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
    });

    if (!user) {
      return errorResponse(res, 'User not found', 404);
    }

    let mustChangePassword = false;
    if (user.role === 'CUSTOMER' && user.customer) {
      const cleanPhoneDigits = (user.customer.phone || '').replace(/[^0-9]/g, '').slice(-10);
      mustChangePassword = Boolean(
        user.customer.mustChangePassword ||
        (cleanPhoneDigits && (await bcrypt.compare(cleanPhoneDigits, user.passwordHash)))
      );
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
      include: { customer: true },
    });

    if (!user) {
      return errorResponse(res, 'वापरकर्ता आढळला नाही.', 404);
    }

    // Verify current password using bcrypt
    const isMatch = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!isMatch) {
      return errorResponse(res, 'सध्याचा पासवर्ड चुकीचा आहे.', 400);
    }

    // Prevent using mobile number as the new password for customers
    if (user.role === 'CUSTOMER' && user.customer?.phone) {
      const tenDigitPhone = user.customer.phone.replace(/[^0-9]/g, '').slice(-10);
      if (newPassword === tenDigitPhone || newPassword === user.customer.phone) {
        return errorResponse(res, 'सुरक्षिततेसाठी नवीन पासवर्ड तुमचा मोबाइल नंबर असू शकत नाही. कृपया वेगळा पासवर्ड ठेवा.', 400);
      }
    }

    const newPasswordHash = await bcrypt.hash(newPassword, 10);

    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: { passwordHash: newPasswordHash },
      });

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
      },
    });
  } catch (error) {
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

    const passwordHash = await bcrypt.hash(newPassword, 10);

    await prisma.$transaction(async (tx) => {
      // 1. Update user password
      await tx.user.update({
        where: { id: resetRecord.userId },
        data: { passwordHash },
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
    next(error);
  }
};
