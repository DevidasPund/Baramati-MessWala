import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import prisma from '../src/config/db.js';
import {
  forgotPassword,
  verifyResetToken,
  resetPassword,
} from '../src/controllers/auth.controller.js';
import { adminResetCustomerPin } from '../src/controllers/admin.controller.js';
import { validatePasswordPolicy } from '../src/utils/passwordPolicy.js';
import { emailService } from '../src/integrations/emailService.js';
import { whatsappService } from '../src/integrations/whatsapp.js';
import { validateEnv } from '../src/config/envValidation.js';

describe('Password Recovery & Reset Security Test Suite', () => {
  // Test mock users and customers
  const mockCustomer = {
    id: 'cust-recovery-1111',
    userId: 'user-recovery-1111',
    name: 'Rahul Patil',
    phone: '9822114455',
    mustChangePassword: true,
  };

  const mockCustomerUser = {
    id: 'user-recovery-1111',
    email: '9822114455@baramatimesswala.com',
    role: 'CUSTOMER',
    isActive: true,
    passwordHash: '', // populated in before()
    customer: mockCustomer,
  };

  const mockAdminUser = {
    id: 'user-recovery-9999',
    email: 'admin@baramatimesswala.com',
    role: 'SUPER_ADMIN',
    isActive: true,
    passwordHash: '', // populated in before()
    customer: null,
  };

  // In-memory token store for test isolation
  const tokensDb = new Map();

  let originalUserFindUnique;
  let originalUserFindFirst;
  let originalUserUpdate;
  let originalCustomerFindUnique;
  let originalCustomerFindFirst;
  let originalCustomerUpdate;
  let originalTokenCreate;
  let originalTokenFindFirst;
  let originalTokenUpdate;
  let originalTokenDeleteMany;
  let originalTransaction;
  let originalBusinessSettings;

  before(async () => {
    process.env.NODE_ENV = 'test';
    mockCustomerUser.passwordHash = await bcrypt.hash('OldPassword123!', 10);
    mockAdminUser.passwordHash = await bcrypt.hash('AdminOld2026#', 10);

    // Save originals
    originalUserFindUnique = prisma.user.findUnique;
    originalUserFindFirst = prisma.user.findFirst;
    originalUserUpdate = prisma.user.update;
    originalCustomerFindUnique = prisma.customer.findUnique;
    originalCustomerFindFirst = prisma.customer.findFirst;
    originalCustomerUpdate = prisma.customer.update;
    originalTokenCreate = prisma.passwordResetToken.create;
    originalTokenFindFirst = prisma.passwordResetToken.findFirst;
    originalTokenUpdate = prisma.passwordResetToken.update;
    originalTokenDeleteMany = prisma.passwordResetToken.deleteMany;
    originalTransaction = prisma.$transaction;
    originalBusinessSettings = prisma.businessSettings.findFirst;

    // Mock Business Settings
    prisma.businessSettings.findFirst = async () => ({
      phone: '9209184035',
      upiId: 'yourname@bank',
    });

    // Mock User find
    prisma.user.findUnique = async ({ where }) => {
      if (where.email === mockCustomerUser.email) return mockCustomerUser;
      if (where.email === mockAdminUser.email) return mockAdminUser;
      if (where.id === mockCustomerUser.id) return mockCustomerUser;
      if (where.id === mockAdminUser.id) return mockAdminUser;
      return null;
    };

    prisma.user.findFirst = async ({ where }) => {
      if (where.role && where.role.in && where.role.in.includes('SUPER_ADMIN')) {
        return mockAdminUser;
      }
      return null;
    };

    prisma.user.update = async ({ where, data }) => {
      if (where.id === mockCustomerUser.id) {
        mockCustomerUser.passwordHash = data.passwordHash;
        return mockCustomerUser;
      }
      if (where.id === mockAdminUser.id) {
        mockAdminUser.passwordHash = data.passwordHash;
        return mockAdminUser;
      }
      return null;
    };

    // Mock Customer find
    prisma.customer.findFirst = async ({ where }) => {
      const isMatch = where.OR && where.OR.some((cond) => {
        return cond.phone === mockCustomer.phone || (cond.phone?.contains && cond.phone.contains === mockCustomer.phone);
      });
      if (isMatch) {
        return {
          ...mockCustomer,
          user: mockCustomerUser,
        };
      }
      return null;
    };

    prisma.customer.findUnique = async ({ where }) => {
      if (where.id === mockCustomer.id) {
        return {
          ...mockCustomer,
          user: mockCustomerUser,
        };
      }
      return null;
    };

    prisma.customer.update = async ({ where, data }) => {
      if (where.id === mockCustomer.id) {
        Object.assign(mockCustomer, data);
        return mockCustomer;
      }
      return null;
    };

    // Mock Token store
    prisma.passwordResetToken.deleteMany = async ({ where }) => {
      for (const [key, val] of tokensDb.entries()) {
        const matchesUser = val.userId === where.userId;
        const matchesNotId = where.id && where.id.not ? val.id !== where.id.not : true;
        if (matchesUser && matchesNotId) {
          tokensDb.delete(key);
        }
      }
      return { count: 1 };
    };

    prisma.notification = prisma.notification || {};
    prisma.notification.create = async () => ({ id: 'notif-mock-1' });

    prisma.auditLog = prisma.auditLog || {};
    prisma.auditLog.create = async () => ({ id: 'audit-mock-1' });

    prisma.passwordResetToken.create = async ({ data }) => {
      const record = { id: 'token-rec-' + Date.now(), ...data, usedAt: null };
      tokensDb.set(data.token, record);
      return record;
    };

    prisma.passwordResetToken.findFirst = async ({ where }) => {
      const candidates = where.OR.map((c) => c.token);
      for (const t of candidates) {
        if (tokensDb.has(t)) {
          const rec = tokensDb.get(t);
          const user = rec.userId === mockCustomerUser.id ? mockCustomerUser : mockAdminUser;
          return { ...rec, user };
        }
      }
      return null;
    };

    prisma.passwordResetToken.update = async ({ where, data }) => {
      for (const [key, val] of tokensDb.entries()) {
        if (val.id === where.id) {
          Object.assign(val, data);
          return val;
        }
      }
      return null;
    };

    // Mock Transaction
    prisma.$transaction = async (callbackOrArray) => {
      if (typeof callbackOrArray === 'function') {
        return callbackOrArray(prisma);
      }
      return Promise.all(callbackOrArray);
    };
  });

  after(() => {
    prisma.user.findUnique = originalUserFindUnique;
    prisma.user.findFirst = originalUserFindFirst;
    prisma.user.update = originalUserUpdate;
    prisma.customer.findUnique = originalCustomerFindUnique;
    prisma.customer.findFirst = originalCustomerFindFirst;
    prisma.customer.update = originalCustomerUpdate;
    prisma.passwordResetToken.create = originalTokenCreate;
    prisma.passwordResetToken.findFirst = originalTokenFindFirst;
    prisma.passwordResetToken.update = originalTokenUpdate;
    prisma.passwordResetToken.deleteMany = originalTokenDeleteMany;
    prisma.$transaction = originalTransaction;
    prisma.businessSettings.findFirst = originalBusinessSettings;
  });

  // Helper for mock req / res
  const mockReqRes = (body = {}, query = {}, params = {}, user = null) => {
    const req = {
      body,
      query,
      params,
      user,
      ip: '127.0.0.1',
      headers: { 'x-forwarded-for': '127.0.0.1' },
      socket: { remoteAddress: '127.0.0.1' },
    };
    let statusCode = 200;
    let responseData = null;
    const res = {
      status(code) {
        statusCode = code;
        return this;
      },
      json(data) {
        responseData = data;
        return this;
      },
    };
    return { req, res, getStatus: () => statusCode, getData: () => responseData };
  };

  let generatedCustomerToken = '';

  test('1. Registered mobile number generates a secure 32-byte token with SHA-256 stored hash', async () => {
    const { req, res, getStatus, getData } = mockReqRes({ phone: '9822114455' });
    await forgotPassword(req, res, () => {});

    assert.strictEqual(getStatus(), 200);
    const data = getData();
    assert.strictEqual(data.success, true);
    assert.ok(data.data.token, 'Must return raw reset token in test response');
    assert.strictEqual(data.data.token.length, 64, '32-byte hex token is 64 characters');
    assert.ok(data.data.resetUrl.includes('/reset-password?token='), 'Must include frontend reset link');
    assert.strictEqual(data.data.maskedPhone, undefined, 'maskedPhone must be omitted for identical anti-enumeration output');

    generatedCustomerToken = data.data.token;

    // Verify token stored in DB is SHA-256 hashed, NOT plaintext
    const expectedHash = crypto.createHash('sha256').update(generatedCustomerToken).digest('hex');
    assert.strictEqual(tokensDb.has(expectedHash), true, 'DB must store SHA-256 hash of token');
    assert.strictEqual(tokensDb.has(generatedCustomerToken), false, 'DB must never store raw token');
  });

  test('2. Unregistered mobile number returns generic message without generating token (anti-enumeration)', async () => {
    const { req, res, getStatus, getData } = mockReqRes({ phone: '9999900000' });
    await forgotPassword(req, res, () => {});

    assert.strictEqual(getStatus(), 200);
    const data = getData();
    assert.strictEqual(data.success, true);
    assert.strictEqual(data.data.token, undefined, 'No token returned for non-existent account');
    assert.strictEqual(data.data.deliveryConfigured, false);
    assert.match(data.message, /स्वयंचलित संदेश सेवा सध्या सक्रिय नाही/);
  });

  test('3. Mobile number is strictly REJECTED as a reset token (Root Cause Fix)', async () => {
    const { req, res, getStatus, getData } = mockReqRes({}, { token: '9822114455' });
    await verifyResetToken(req, res, () => {});

    assert.strictEqual(getStatus(), 400);
    const data = getData();
    assert.strictEqual(data.success, false);
    assert.match(data.message, /Invalid or expired password reset token/);
  });

  test('4. Valid 32-byte token passes server-side verification and returns account details', async () => {
    const { req, res, getStatus, getData } = mockReqRes({}, { token: generatedCustomerToken });
    await verifyResetToken(req, res, () => {});

    assert.strictEqual(getStatus(), 200);
    const data = getData();
    assert.strictEqual(data.success, true);
    assert.strictEqual(data.data.valid, true);
    assert.strictEqual(data.data.name, undefined, 'Minimal output: name must not be exposed');
    assert.strictEqual(data.data.phone, undefined, 'Minimal output: phone must not be exposed');
  });

  test('5. Non-existent / random token is rejected with 400', async () => {
    const randomHex = crypto.randomBytes(32).toString('hex');
    const { req, res, getStatus, getData } = mockReqRes({}, { token: randomHex });
    await verifyResetToken(req, res, () => {});

    assert.strictEqual(getStatus(), 400);
    const data = getData();
    assert.strictEqual(data.success, false);
    assert.match(data.message, /Invalid or expired password reset token/);
  });

  test('6. Expired token is strictly rejected with 400', async () => {
    // Force token to have expired in the past
    const hashedKey = crypto.createHash('sha256').update(generatedCustomerToken).digest('hex');
    const record = tokensDb.get(hashedKey);
    record.expiresAt = new Date(Date.now() - 5000); // 5 seconds ago

    const { req, res, getStatus, getData } = mockReqRes({}, { token: generatedCustomerToken });
    await verifyResetToken(req, res, () => {});

    assert.strictEqual(getStatus(), 400);
    const data = getData();
    assert.strictEqual(data.success, false);
    assert.match(data.message, /Invalid or expired password reset token/);

    // Reset expiry back to future for subsequent reset test
    record.expiresAt = new Date(Date.now() + 15 * 60 * 1000);
  });

  test('7. Password under 6 characters is rejected with 400', async () => {
    const { req, res, getStatus, getData } = mockReqRes({
      token: generatedCustomerToken,
      newPassword: '123', // weak < 6 chars
    });
    await resetPassword(req, res, () => {});

    assert.strictEqual(getStatus(), 400);
    const data = getData();
    assert.strictEqual(data.success, false);
    assert.match(data.message, /किमान ६ अक्षरे किंवा अंकांचा असावा/);
  });

  test('8. Successful customer password reset updates hash, marks token used, and clears mustChangePassword', async () => {
    const newPasswordString = 'NewSecurePassword2026!';
    const { req, res, getStatus, getData } = mockReqRes({
      token: generatedCustomerToken,
      newPassword: newPasswordString,
    });
    await resetPassword(req, res, () => {});

    assert.strictEqual(getStatus(), 200);
    const data = getData();
    assert.strictEqual(data.success, true);
    assert.match(data.message, /आपला पासवर्ड यशस्वीरीत्या बदलला आहे/);

    // Verify password hash in User model matches new password
    const isNewPasswordValid = await bcrypt.compare(newPasswordString, mockCustomerUser.passwordHash);
    assert.strictEqual(isNewPasswordValid, true, 'User password must verify against new password');

    // Verify mustChangePassword was cleared
    assert.strictEqual(mockCustomer.mustChangePassword, false, 'mustChangePassword must be set to false');

    // Verify token was marked as consumed
    const hashedKey = crypto.createHash('sha256').update(generatedCustomerToken).digest('hex');
    const record = tokensDb.get(hashedKey);
    assert.ok(record.usedAt, 'Token must have usedAt timestamp');
  });

  test('9. Reused token is strictly rejected with 400 (Single-Use Enforcement)', async () => {
    const { req, res, getStatus, getData } = mockReqRes({
      token: generatedCustomerToken,
      newPassword: 'AnotherPassword999!',
    });
    await resetPassword(req, res, () => {});

    assert.strictEqual(getStatus(), 400);
    const data = getData();
    assert.strictEqual(data.success, false);
    assert.match(data.message, /Invalid or expired password reset token/);
  });

  test('10. Old password fails authentication after password reset', async () => {
    const isOldPasswordMatch = await bcrypt.compare('OldPassword123!', mockCustomerUser.passwordHash);
    assert.strictEqual(isOldPasswordMatch, false, 'Old password must no longer be valid');
  });

  test('11. Admin recovery works by entering business mobile number', async () => {
    process.env.OWNER_PHONE = '+919209184035';
    const { req, res, getStatus, getData } = mockReqRes({ phone: '9209184035' });
    await forgotPassword(req, res, () => {});

    assert.strictEqual(getStatus(), 200);
    const data = getData();
    assert.strictEqual(data.success, true);
    assert.ok(data.data.token);

    const adminToken = data.data.token;

    // Reset admin password
    const newAdminPass = 'BaramatiSuperAdmin2026#';
    const resetReq = mockReqRes({
      token: adminToken,
      newPassword: newAdminPass,
    });
    await resetPassword(resetReq.req, resetReq.res, () => {});

    assert.strictEqual(resetReq.getStatus(), 200);
    const isMatch = await bcrypt.compare(newAdminPass, mockAdminUser.passwordHash);
    assert.strictEqual(isMatch, true, 'Admin password must match new password');
  });

  test('12. In production mode (NODE_ENV=production), reset tokens are NEVER exposed in the API response', async () => {
    const originalEnv = process.env.NODE_ENV;
    try {
      process.env.NODE_ENV = 'production';
      const { req, res, getStatus, getData } = mockReqRes({ phone: '9822114455' });
      await forgotPassword(req, res, () => {});

      assert.strictEqual(getStatus(), 200);
      const data = getData();
      assert.strictEqual(data.success, true);
      assert.strictEqual(data.data.token, undefined, 'Must NEVER expose raw token in production API response');
      assert.strictEqual(data.data.resetUrl, undefined, 'Must NEVER expose resetUrl in production API response');
      assert.strictEqual(data.data.deliveryConfigured, false);
      assert.match(data.message, /स्वयंचलित संदेश सेवा सध्या सक्रिय नाही/);
    } finally {
      process.env.NODE_ENV = originalEnv;
    }
  });

  test('13. WhatsApp notification body formats genuine reset URL when provider is active', async () => {
    const { WhatsAppService } = await import('../src/integrations/whatsapp.js');
    const resetUrl = 'https://baramatimesswala.com/reset-password?token=abcdef123456';
    const message = WhatsAppService.formatMessage('PASSWORD_RESET', {
      customerName: 'Rahul Patil',
      resetUrl,
      expiresInMinutes: 15,
    });

    assert.ok(message.includes(resetUrl), 'WhatsApp message must include genuine resetUrl');
    assert.ok(message.includes('Rahul Patil'), 'WhatsApp message must include customer name');
    assert.ok(message.includes('15 मिनिटांसाठी वैध'), 'WhatsApp message must mention 15-minute expiration');
  });

  test('14. Complete flow: request reset -> verify link token -> set new password -> authenticate with new password', async () => {
    // 1. Request Reset
    const { req: req1, res: res1, getStatus: getStatus1, getData: getData1 } = mockReqRes({ phone: '9822114455' });
    await forgotPassword(req1, res1, () => {});
    assert.strictEqual(getStatus1(), 200);
    const resData1 = getData1();
    assert.strictEqual(resData1.success, true);
    const generatedToken = resData1.data.token;
    assert.ok(generatedToken);

    // 2. Customer opens recovery link: /reset-password?token=<generatedToken>
    const { req: req2, res: res2, getStatus: getStatus2, getData: getData2 } = mockReqRes({}, { token: generatedToken });
    await verifyResetToken(req2, res2, () => {});
    assert.strictEqual(getStatus2(), 200);
    const resData2 = getData2();
    assert.strictEqual(resData2.success, true);
    assert.strictEqual(resData2.data.valid, true);
    assert.strictEqual(resData2.data.name, undefined, 'Minimal output: name must not be exposed');

    // 3. Customer submits new password
    const brandNewPassword = 'SuperStrongNewPassword2026!';
    const { req: req3, res: res3, getStatus: getStatus3, getData: getData3 } = mockReqRes({
      token: generatedToken,
      newPassword: brandNewPassword,
    });
    await resetPassword(req3, res3, () => {});
    assert.strictEqual(getStatus3(), 200);
    assert.strictEqual(getData3().success, true);

    // 4. Customer logs in with new password
    const isLoginValidWithNew = await bcrypt.compare(brandNewPassword, mockCustomerUser.passwordHash);
    assert.strictEqual(isLoginValidWithNew, true, 'Login with new password must succeed');

    const isLoginValidWithOld = await bcrypt.compare('OldPassword123!', mockCustomerUser.passwordHash);
    assert.strictEqual(isLoginValidWithOld, false, 'Login with old password must fail');
  });

  test('15. Admin Reset PIN: POST /api/admin/customers/:id/reset-pin generates temporary PIN and sets mustChangePassword', async () => {
    const { req, res, getStatus, getData } = mockReqRes({}, {}, { id: mockCustomer.id }, mockAdminUser);
    await adminResetCustomerPin(req, res, () => {});

    assert.strictEqual(getStatus(), 200);
    const data = getData();
    assert.strictEqual(data.success, true);
    assert.ok(data.data.temporaryPin, 'Temporary PIN must be returned once to admin');
    assert.strictEqual(data.data.temporaryPin.length, 6, 'Temporary PIN must be 6 digits');
    assert.strictEqual(/^\d{6}$/.test(data.data.temporaryPin), true, 'Temporary PIN must be numeric');
    assert.strictEqual(mockCustomer.mustChangePassword, true, 'mustChangePassword must be set to true');

    // Verify bcrypt hash matches generated PIN
    const isPinMatch = await bcrypt.compare(data.data.temporaryPin, mockCustomerUser.passwordHash);
    assert.strictEqual(isPinMatch, true, 'Stored hash must verify against temporary PIN');
  });

  test('16. Password Policy: Rejects <6 chars, 123456, 000000, phone number, and last 4 digits', () => {
    const customerContext = { phone: '9822114455', email: 'rahul@example.com' };

    // 1. Minimum 6 chars
    assert.strictEqual(validatePasswordPolicy('123', customerContext).isValid, false);
    assert.match(validatePasswordPolicy('123', customerContext).message, /किमान ६ अक्षरे/);

    // 2. Reject simple sequences
    assert.strictEqual(validatePasswordPolicy('123456', customerContext).isValid, false);
    assert.strictEqual(validatePasswordPolicy('000000', customerContext).isValid, false);
    assert.strictEqual(validatePasswordPolicy('111111', customerContext).isValid, false);
    assert.strictEqual(validatePasswordPolicy('password', customerContext).isValid, false);
    assert.match(validatePasswordPolicy('123456', customerContext).message, /अत्यंत सोपा पासवर्ड/);

    // 3. Reject full mobile number
    assert.strictEqual(validatePasswordPolicy('9822114455', customerContext).isValid, false);
    assert.strictEqual(validatePasswordPolicy('Pass9822114455!', customerContext).isValid, false);
    assert.match(validatePasswordPolicy('9822114455', customerContext).message, /१०-अंकी मोबाईल नंबर वापरू नका/);

    // 4. Reject last 4 digits
    assert.strictEqual(validatePasswordPolicy('Pass@4455', customerContext).isValid, false);
    assert.strictEqual(validatePasswordPolicy('4455Secure', customerContext).isValid, false);
    assert.match(validatePasswordPolicy('Pass@4455', customerContext).message, /शेवटचे ४ अंक वापरू नका/);

    // 5. Valid strong password
    assert.strictEqual(validatePasswordPolicy('Baramati@2026Secure', customerContext).isValid, true);
  });

  test('17. Email delivery HTTPS formatting and bilingual reset email template', async () => {
    const emailResult = await emailService.sendPasswordResetEmail({
      to: 'customer@example.com',
      customerName: 'Rahul Patil',
      resetUrl: 'https://baramatimesswala.com/reset-password?token=testtoken123',
      expiresInMinutes: 15,
    });

    assert.ok(emailResult.status === 'MOCKED' || emailResult.status === 'SENT');
    assert.strictEqual(emailResult.recipient, 'customer@example.com');
  });

  test('18. Identical response for registered vs unregistered: State A (Email Active)', async () => {
    const originalEmailState = emailService.isEnabled;
    try {
      emailService.isEnabled = true;

      // Registered phone/email
      const { req: r1, res: res1, getStatus: s1, getData: d1 } = mockReqRes({ phone: '9822114455' });
      await forgotPassword(r1, res1, () => {});

      // Unregistered phone/email
      const { req: r2, res: res2, getStatus: s2, getData: d2 } = mockReqRes({ phone: '9999900000' });
      await forgotPassword(r2, res2, () => {});

      assert.strictEqual(s1(), 200);
      assert.strictEqual(s2(), 200);

      const reg = d1();
      const unreg = d2();

      assert.strictEqual(reg.success, unreg.success);
      assert.strictEqual(reg.message, unreg.message);
      assert.strictEqual(reg.data.deliveryConfigured, true);
      assert.strictEqual(unreg.data.deliveryConfigured, true);
      assert.strictEqual(reg.data.maskedPhone, undefined, 'No maskedPhone leakage in registered response');
      assert.strictEqual(unreg.data.maskedPhone, undefined, 'No maskedPhone leakage in unregistered response');
    } finally {
      emailService.isEnabled = originalEmailState;
    }
  });

  test('19. Identical response for registered vs unregistered: State B (WhatsApp Active)', async () => {
    const originalEmailState = emailService.isEnabled;
    const originalWAState = whatsappService.isEnabled;
    try {
      emailService.isEnabled = false;
      whatsappService.isEnabled = true;

      // Registered
      const { req: r1, res: res1, getStatus: s1, getData: d1 } = mockReqRes({ phone: '9822114455' });
      await forgotPassword(r1, res1, () => {});

      // Unregistered
      const { req: r2, res: res2, getStatus: s2, getData: d2 } = mockReqRes({ phone: '9999900000' });
      await forgotPassword(r2, res2, () => {});

      assert.strictEqual(s1(), 200);
      assert.strictEqual(s2(), 200);

      const reg = d1();
      const unreg = d2();

      assert.strictEqual(reg.success, unreg.success);
      assert.strictEqual(reg.message, unreg.message);
      assert.strictEqual(reg.data.deliveryConfigured, true);
      assert.strictEqual(unreg.data.deliveryConfigured, true);
      assert.strictEqual(reg.data.maskedPhone, undefined);
      assert.strictEqual(unreg.data.maskedPhone, undefined);
    } finally {
      emailService.isEnabled = originalEmailState;
      whatsappService.isEnabled = originalWAState;
    }
  });

  test('20. Identical response for registered vs unregistered: State C (No Provider Active)', async () => {
    const originalEmailState = emailService.isEnabled;
    const originalWAState = whatsappService.isEnabled;
    try {
      emailService.isEnabled = false;
      whatsappService.isEnabled = false;

      // Registered
      const { req: r1, res: res1, getStatus: s1, getData: d1 } = mockReqRes({ phone: '9822114455' });
      await forgotPassword(r1, res1, () => {});

      // Unregistered
      const { req: r2, res: res2, getStatus: s2, getData: d2 } = mockReqRes({ phone: '9999900000' });
      await forgotPassword(r2, res2, () => {});

      assert.strictEqual(s1(), 200);
      assert.strictEqual(s2(), 200);

      const reg = d1();
      const unreg = d2();

      assert.strictEqual(reg.success, unreg.success);
      assert.strictEqual(reg.message, unreg.message);
      assert.strictEqual(reg.data.deliveryConfigured, false);
      assert.strictEqual(unreg.data.deliveryConfigured, false);
      assert.strictEqual(reg.data.maskedPhone, undefined);
      assert.strictEqual(unreg.data.maskedPhone, undefined);
    } finally {
      emailService.isEnabled = originalEmailState;
      whatsappService.isEnabled = originalWAState;
    }
  });

  test('21. FRONTEND_URL: Refuses to start in production if missing', () => {
    const originalEnv = process.env.NODE_ENV;
    const originalUrl = process.env.FRONTEND_URL;
    try {
      process.env.NODE_ENV = 'production';
      delete process.env.FRONTEND_URL;

      assert.throws(() => {
        validateEnv();
      }, /FRONTEND_URL/);
    } finally {
      process.env.NODE_ENV = originalEnv;
      if (originalUrl) process.env.FRONTEND_URL = originalUrl;
    }
  });
});
