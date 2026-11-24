import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import prisma from '../config/db.js';
import { generateToken } from '../utils/tokens.js';
import { successResponse, errorResponse } from '../utils/response.js';
import { logAudit } from '../middleware/auditLogger.js';
import { whatsappService } from '../integrations/whatsapp.js';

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
          '9209184035',
          '9822334455',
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

    let isMatch = await bcrypt.compare(password, user.passwordHash);
    if (!isMatch) {
      // Fallback: Check if matches customer's initialPin while mustChangePassword is true
      if (user.customer?.initialPin && user.customer.mustChangePassword && String(password).trim() === user.customer.initialPin) {
        isMatch = true;
      }
    }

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
        (user.customer.initialPin && (await bcrypt.compare(user.customer.initialPin, user.passwordHash))) ||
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

export const forgotPassword = async (req, res, next) => {
  try {
    const { email } = req.body;
    if (!email) {
      return errorResponse(res, 'Email is required', 400);
    }

    const user = await prisma.user.findUnique({ where: { email: email.toLowerCase().trim() } });
    if (!user) {
      // Return success anyway for security timing
      return successResponse(res, 'If an account exists with this email, a reset link will be sent.');
    }

    const token = crypto.randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour

    await prisma.passwordResetToken.create({
      data: {
        userId: user.id,
        token,
        expiresAt,
      },
    });

    return successResponse(res, 'Password reset instructions have been generated.');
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

    const resetRecord = await prisma.passwordResetToken.findUnique({
      where: { token },
      include: { user: true },
    });

    if (!resetRecord || resetRecord.usedAt || resetRecord.expiresAt < new Date()) {
      return errorResponse(res, 'Invalid or expired password reset token.', 400);
    }

    const passwordHash = await bcrypt.hash(newPassword, 10);

    await prisma.$transaction([
      prisma.user.update({
        where: { id: resetRecord.userId },
        data: { passwordHash },
      }),
      prisma.passwordResetToken.update({
        where: { id: resetRecord.id },
        data: { usedAt: new Date() },
      }),
    ]);

    return successResponse(res, 'Password has been reset successfully. You can now login.');
  } catch (error) {
    next(error);
  }
};
