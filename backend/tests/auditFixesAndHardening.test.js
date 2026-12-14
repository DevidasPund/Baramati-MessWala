import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import { isBcryptHash, ensureBcryptHash, validatePasswordPolicy } from '../src/utils/passwordPolicy.js';
import { validateTransactionRef } from '../src/utils/utrValidator.js';
import { buildMonthCalendarDays, getDaysInMonthUTC } from '../src/utils/attendanceCalendar.js';
import { extractCustomerNumber, generateNextPaymentNumber } from '../src/utils/paymentIdGenerator.js';
import { buildCleanupSqlPreview, findFakeDataCandidates } from '../scripts/cleanupFakeData.js';
import app, { isOriginAllowed, getAllowedOrigins } from '../src/app.js';
import prisma from '../src/config/db.js';

describe('1. Password Hygiene & Bcrypt Integrity', () => {
  test('ensureBcryptHash hashes plaintext once and never double-hashes existing bcrypt hashes', async () => {
    const hash1 = await ensureBcryptHash('StrongPass@2026', 10);
    assert.ok(isBcryptHash(hash1));
    assert.strictEqual(await bcrypt.compare('StrongPass@2026', hash1), true);

    const hash2 = await ensureBcryptHash(hash1, 10);
    assert.strictEqual(hash2, hash1, 'Existing bcrypt hash must pass through unchanged');
  });

  test('validatePasswordPolicy blocks mobile numbers, last 4 digits, short or weak sequences', () => {
    assert.strictEqual(validatePasswordPolicy('12345').isValid, false);
    assert.strictEqual(validatePasswordPolicy('123456').isValid, false);
    assert.strictEqual(
      validatePasswordPolicy('9822334455', { phone: '9822334455' }).isValid,
      false
    );
    assert.strictEqual(
      validatePasswordPolicy('mess4455', { phone: '9822334455' }).isValid,
      false
    );
    assert.strictEqual(
      validatePasswordPolicy('MessMate#99', { phone: '9822334455' }).isValid,
      true
    );
  });
});

describe('2. UTR / Transaction Reference Validation', () => {
  test('Rejects empty required UTR, fake placeholders, repeated digits, and sequential numbers', () => {
    assert.strictEqual(validateTransactionRef('', { required: true }).valid, false);
    assert.strictEqual(validateTransactionRef('FAKE_UTR_99999999').valid, false);
    assert.strictEqual(validateTransactionRef('FAKE123456').valid, false);
    assert.strictEqual(validateTransactionRef('DUMMY9988').valid, false);
    assert.strictEqual(validateTransactionRef('999999999999').valid, false);
    assert.strictEqual(validateTransactionRef('000000000000').valid, false);
    assert.strictEqual(validateTransactionRef('123456789012').valid, false);
    assert.strictEqual(validateTransactionRef('12345').valid, false);
    assert.strictEqual(validateTransactionRef('invalid utr with spaces!').valid, false);
  });

  test('Accepts valid 12-digit UPI UTRs and standard alphanumeric bank references', () => {
    const upi = validateTransactionRef(' 412389012345 ', { required: true });
    assert.strictEqual(upi.valid, true);
    assert.strictEqual(upi.normalized, '412389012345');

    const bank = validateTransactionRef('NEFT-QE-781234');
    assert.strictEqual(bank.valid, true);
    assert.strictEqual(bank.normalized, 'NEFT-QE-781234');
  });
});

describe('3. Honest Attendance Calendar (No Synthetic ABSENT)', () => {
  test('Supports leap year Feb 2028 (29 days) and non-leap Feb 2026 (28 days)', () => {
    assert.strictEqual(getDaysInMonthUTC(2028, 2), 29);
    assert.strictEqual(getDaysInMonthUTC(2026, 2), 28);
  });

  test('Never marks missing days, future dates, pre-subscription, or post-subscription days as ABSENT', () => {
    const days = buildMonthCalendarDays({
      targetYear: 2026,
      targetMonth: 12,
      todayStr: '2026-12-14',
      activeSub: {
        startDate: new Date('2026-12-05T00:00:00+05:30'),
        endDate: new Date('2026-12-25T23:59:59+05:30'),
      },
      monthlyAttendances: [
        { date: '2026-12-06', mealType: 'LUNCH' },
        { date: '2026-12-10', mealType: 'DINNER' },
      ],
      monthSkips: [
        { startDate: new Date('2026-12-11T00:00:00+05:30'), endDate: new Date('2026-12-11T00:00:00+05:30') },
      ],
      perMealRate: 65,
    });

    assert.strictEqual(days.length, 31);
    assert.strictEqual(days.some((d) => d.status === 'ABSENT'), false, 'Missing attendance must remain neutral');
    assert.strictEqual(days.find((d) => d.date === '2026-12-06').status, 'ATE');
    assert.strictEqual(days.find((d) => d.date === '2026-12-11').status, 'SKIPPED');
    // Dec 13 2026 is Sunday within sub and <= todayStr => HOLIDAY
    assert.strictEqual(days.find((d) => d.date === '2026-12-13').status, 'HOLIDAY');
    // Dec 20 2026 is future Sunday => remains neutral EMPTY
    assert.strictEqual(days.find((d) => d.date === '2026-12-20').status, 'EMPTY');
    // Pre-subscription days (Dec 1-4) => remain neutral EMPTY
    assert.strictEqual(days.find((d) => d.date === '2026-12-02').status, 'EMPTY');
  });

  test('Future month never marks past day-of-month numbers as ABSENT or HOLIDAY', () => {
    const jan2027 = buildMonthCalendarDays({
      targetYear: 2027,
      targetMonth: 1,
      todayStr: '2026-12-14',
      activeSub: {
        startDate: new Date('2026-12-01T00:00:00+05:30'),
        endDate: new Date('2027-02-01T23:59:59+05:30'),
      },
      monthlyAttendances: [],
      monthSkips: [],
      perMealRate: 65,
    });
    assert.ok(jan2027.every((d) => d.status === 'EMPTY'), 'Future month days must all be neutral EMPTY');
  });
});

describe('4. Canonical Payment ID Format PAY-<YYYY>-<customerNo>-<000001>', () => {
  test('Extracts customer number cleanly without duplicating year', () => {
    assert.strictEqual(extractCustomerNumber('BMW-2026-001'), '001');
    assert.strictEqual(extractCustomerNumber('BMW-2026-42'), '042');
    assert.strictEqual(extractCustomerNumber('BMW-2026-125'), '125');
  });

  test('Generates monotonic 6-digit zero-padded sequence with single year and retry offset safety', async () => {
    const fakeTx = {
      payment: {
        findMany: async () => [
          { paymentNumber: 'PAY-2026-007-000001' },
          { paymentNumber: 'PAY-2026-007-000004' },
        ],
      },
    };
    const next1 = await generateNextPaymentNumber(fakeTx, {
      customerCode: 'BMW-2026-007',
      year: 2026,
      retryOffset: 0,
    });
    const next2 = await generateNextPaymentNumber(fakeTx, {
      customerCode: 'BMW-2026-007',
      year: 2026,
      retryOffset: 1,
    });
    assert.strictEqual(next1, 'PAY-2026-007-000005');
    assert.strictEqual(next2, 'PAY-2026-007-000006');
  });
});

describe('5. Fake Data Cleanup Preview Builder', () => {
  test('Produces targeted SQL delete statements only for identified synthetic candidates', async () => {
    const mockDb = {
      payment: {
        findMany: async () => [
          {
            id: 'pay-fake-1',
            paymentNumber: 'PAY-2026-001-000001',
            customerId: 'real-cust-1',
            invoiceId: null,
            amount: 100,
            transactionRef: 'FAKE_UTR_99999999',
            status: 'REJECTED',
            createdAt: new Date(),
          },
        ],
      },
      customer: {
        findMany: async () => [],
      },
    };

    const found = await findFakeDataCandidates(mockDb);
    assert.strictEqual(found.standaloneFakePayments.length, 1);
    const sql = buildCleanupSqlPreview(found);
    assert.ok(sql.some((s) => s.includes("DELETE FROM \"Payment\" WHERE \"id\" IN ('pay-fake-1');")));
  });
});

describe('6. Login Brute-Force Rate Limiting (HTTP 429)', () => {
  test('Returns HTTP 429 after 5 failed login attempts for the same IP + phone', async () => {
    let server;
    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', resolve);
    });
    const baseUrl = `http://127.0.0.1:${server.address().port}`;
    const targetPhone = `9876${String(Date.now()).slice(-6)}`;

    try {
      const statuses = [];
      for (let i = 0; i < 6; i++) {
        const res = await fetch(`${baseUrl}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            emailOrPhone: targetPhone,
            password: 'WrongPassword@1',
            loginMode: 'CUSTOMER',
          }),
        });
        statuses.push(res.status);
      }

      assert.strictEqual(statuses.slice(0, 5).every((s) => s === 401), true, `First 5 should be 401, got ${statuses}`);
      assert.strictEqual(statuses[5], 429, `6th attempt must trigger 429 rate limit, got ${statuses[5]}`);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });
});

describe('7. Server-Side mustChangePassword API Bypass Enforcement (Customer, Staff, Admin)', () => {
  test('Blocks protected API routes with 403 PASSWORD_CHANGE_REQUIRED while allowing /auth/me & /auth/change-password', async () => {
    const suffix = Date.now();
    const custPhone = `9655${String(suffix).slice(-6)}`;
    const staffPhone = `9644${String(suffix).slice(-6)}`;
    const adminEmail = `enf_admin_${suffix}@test.local`;
    const cleanAdminEmail = `enf_clean_admin_${suffix}@test.local`;
    const tempHash = await ensureBcryptHash('TempPass@123', 10);

    const createdUserIds = [];

    let server;
    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', resolve);
    });
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    const apiReq = async (path, { method = 'GET', token = null, body = null } = {}) => {
      const headers = {};
      if (token) headers.Authorization = `Bearer ${token}`;
      if (body !== null) headers['Content-Type'] = 'application/json';
      const res = await fetch(`${baseUrl}${path}`, {
        method,
        headers,
        body: body !== null ? JSON.stringify(body) : undefined,
      });
      const json = await res.json();
      return { status: res.status, json };
    };

    try {
      // Seed Customer (customer-level + user-level flag), Staff (user-level flag), Flagged Admin, Clean Admin
      const custUser = await prisma.user.create({
        data: {
          email: `enf_cust_${suffix}@test.local`,
          passwordHash: tempHash,
          role: 'CUSTOMER',
          isActive: true,
          mustChangePassword: false, // deliberately only set on customer to verify both flags work
          customer: {
            create: {
              customerCode: `BMW-ENF-${String(suffix).slice(-4)}`,
              name: 'Enf Test Student',
              phone: custPhone,
              qrToken: `bmw_qr_enf_${suffix}`,
              status: 'ACTIVE',
              mustChangePassword: true,
            },
          },
        },
      });
      createdUserIds.push(custUser.id);

      const staffUser = await prisma.user.create({
        data: {
          email: `enf_staff_${suffix}@test.local`,
          passwordHash: tempHash,
          role: 'STAFF',
          isActive: true,
          mustChangePassword: true,
          staff: {
            create: {
              staffCode: `STF-ENF-${String(suffix).slice(-4)}`,
              name: 'Enf Staff',
              phone: staffPhone,
              email: `enf_staff_${suffix}@test.local`,
              role: 'STAFF',
              isActive: true,
            },
          },
        },
      });
      createdUserIds.push(staffUser.id);

      const flaggedAdmin = await prisma.user.create({
        data: {
          email: adminEmail,
          passwordHash: tempHash,
          role: 'ADMIN',
          isActive: true,
          mustChangePassword: true,
        },
      });
      createdUserIds.push(flaggedAdmin.id);

      const cleanAdmin = await prisma.user.create({
        data: {
          email: cleanAdminEmail,
          passwordHash: tempHash,
          role: 'ADMIN',
          isActive: true,
          mustChangePassword: false,
        },
      });
      createdUserIds.push(cleanAdmin.id);

      // 1. Unauthenticated /auth/change-password must still fail with 401
      const unauthChange = await apiReq('/api/auth/change-password', {
        method: 'POST',
        body: { currentPassword: 'TempPass@123', newPassword: 'NewStrong@999', confirmPassword: 'NewStrong@999' },
      });
      assert.strictEqual(unauthChange.status, 401);

      // 2. Customer flow
      const custLogin = await apiReq('/api/auth/login', {
        method: 'POST',
        body: { emailOrPhone: custPhone, password: 'TempPass@123', loginMode: 'CUSTOMER' },
      });
      assert.strictEqual(custLogin.status, 200);
      assert.strictEqual(custLogin.json.data.mustChangePassword, true);
      const custToken = custLogin.json.data.token;

      const custMe = await apiReq('/api/auth/me', { token: custToken });
      assert.strictEqual(custMe.status, 200);
      assert.strictEqual(custMe.json.data.user.mustChangePassword, true);

      // Direct API bypass attempts must fail with 403 PASSWORD_CHANGE_REQUIRED
      const blockedDash = await apiReq('/api/customer/dashboard', { token: custToken });
      assert.strictEqual(blockedDash.status, 403);
      assert.strictEqual(blockedDash.json.code, 'PASSWORD_CHANGE_REQUIRED');

      const blockedProfileUpdate = await apiReq('/api/auth/update-profile', {
        method: 'PUT',
        token: custToken,
        body: { name: 'Bypass' },
      });
      assert.strictEqual(blockedProfileUpdate.status, 403);
      assert.strictEqual(blockedProfileUpdate.json.code, 'PASSWORD_CHANGE_REQUIRED');

      const blockedStorage = await apiReq('/api/storage/secure-url?bucket=payment-screenshots&path=test.png', {
        token: custToken,
      });
      assert.strictEqual(blockedStorage.status, 403);
      assert.strictEqual(blockedStorage.json.code, 'PASSWORD_CHANGE_REQUIRED');

      // Change password clears flags & unlocks protected endpoints
      const custChanged = await apiReq('/api/auth/change-password', {
        method: 'POST',
        token: custToken,
        body: { currentPassword: 'TempPass@123', newPassword: 'NewStrong@999', confirmPassword: 'NewStrong@999' },
      });
      assert.strictEqual(custChanged.status, 200);
      assert.strictEqual(custChanged.json.data.mustChangePassword, false);

      const unblockedDash = await apiReq('/api/customer/dashboard', { token: custChanged.json.data.token });
      assert.strictEqual(unblockedDash.status, 200);

      // 3. Staff flow
      const staffLogin = await apiReq('/api/auth/login', {
        method: 'POST',
        body: { emailOrPhone: staffPhone, password: 'TempPass@123', loginMode: 'ADMIN' },
      });
      assert.strictEqual(staffLogin.status, 200);
      assert.strictEqual(staffLogin.json.data.mustChangePassword, true);
      const staffToken = staffLogin.json.data.token;

      const blockedStaffDash = await apiReq('/api/staff/dashboard', { token: staffToken });
      assert.strictEqual(blockedStaffDash.status, 403);
      assert.strictEqual(blockedStaffDash.json.code, 'PASSWORD_CHANGE_REQUIRED');

      const staffChanged = await apiReq('/api/auth/change-password', {
        method: 'POST',
        token: staffToken,
        body: { currentPassword: 'TempPass@123', newPassword: 'StaffPass@777', confirmPassword: 'StaffPass@777' },
      });
      assert.strictEqual(staffChanged.status, 200);
      assert.strictEqual(staffChanged.json.data.user.staff?.staffCode, `STF-ENF-${String(suffix).slice(-4)}`);

      const unblockedStaffDash = await apiReq('/api/staff/dashboard', { token: staffChanged.json.data.token });
      assert.strictEqual(unblockedStaffDash.status, 200);

      // 4. Flagged Admin vs Clean Admin
      const adminLogin = await apiReq('/api/auth/login', {
        method: 'POST',
        body: { emailOrPhone: adminEmail, password: 'TempPass@123', loginMode: 'ADMIN' },
      });
      assert.strictEqual(adminLogin.status, 200);
      assert.strictEqual(adminLogin.json.data.mustChangePassword, true);

      const blockedAdminStats = await apiReq('/api/admin/dashboard-stats', { token: adminLogin.json.data.token });
      assert.strictEqual(blockedAdminStats.status, 403);
      assert.strictEqual(blockedAdminStats.json.code, 'PASSWORD_CHANGE_REQUIRED');

      const adminChanged = await apiReq('/api/auth/change-password', {
        method: 'POST',
        token: adminLogin.json.data.token,
        body: { currentPassword: 'TempPass@123', newPassword: 'AdminPass@888', confirmPassword: 'AdminPass@888' },
      });
      assert.strictEqual(adminChanged.status, 200);

      const unblockedAdminStats = await apiReq('/api/admin/dashboard-stats', { token: adminChanged.json.data.token });
      assert.strictEqual(unblockedAdminStats.status, 200);

      // Clean Admin (existing mustChangePassword=false) logs in & accesses stats directly
      const cleanLogin = await apiReq('/api/auth/login', {
        method: 'POST',
        body: { emailOrPhone: cleanAdminEmail, password: 'TempPass@123', loginMode: 'ADMIN' },
      });
      assert.strictEqual(cleanLogin.status, 200);
      assert.strictEqual(cleanLogin.json.data.mustChangePassword, false);

      const cleanStats = await apiReq('/api/admin/dashboard-stats', { token: cleanLogin.json.data.token });
      assert.strictEqual(cleanStats.status, 200);
    } finally {
      if (createdUserIds.length > 0) {
        await prisma.auditLog.deleteMany({ where: { userId: { in: createdUserIds } } });
        await prisma.staff.deleteMany({ where: { userId: { in: createdUserIds } } });
        await prisma.customer.deleteMany({ where: { userId: { in: createdUserIds } } });
        await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
      }
      await new Promise((resolve) => server.close(resolve));
    }
  });
});

describe('8. CORS Configuration & Production Origin Locking', () => {
  test('Allows confirmed production origin & parses env lists cleanly while blocking localhost in production and wildcards', async () => {
    const prevNodeEnv = process.env.NODE_ENV;
    const prevFrontend = process.env.FRONTEND_URL;
    const prevExtra = process.env.CORS_ALLOWED_ORIGINS;
    const prevPreviews = process.env.ALLOW_VERCEL_PREVIEWS;

    try {
      process.env.NODE_ENV = 'production';
      process.env.FRONTEND_URL = 'https://baramati-messwala-1.onrender.com/';
      process.env.CORS_ALLOWED_ORIGINS = 'https://baramati-messwala-1.onrender.com';
      process.env.ALLOW_VERCEL_PREVIEWS = 'false';

      const allowed = getAllowedOrigins();
      assert.strictEqual(allowed.includes('https://baramati-messwala-1.onrender.com'), true);
      assert.strictEqual(allowed.includes('http://localhost:5173'), false, 'Localhost must be excluded in production');
      assert.strictEqual(isOriginAllowed('https://baramati-messwala-1.onrender.com'), true);
      assert.strictEqual(isOriginAllowed('http://localhost:5173'), false);
      assert.strictEqual(isOriginAllowed('*'), false);
      assert.strictEqual(isOriginAllowed('https://random-preview.vercel.app'), false);
      assert.strictEqual(isOriginAllowed('https://baramatimesswala.com'), false);

      // Development preserves http://localhost:5173
      process.env.NODE_ENV = 'development';
      assert.strictEqual(isOriginAllowed('http://localhost:5173'), true);
    } finally {
      process.env.NODE_ENV = prevNodeEnv;
      if (prevFrontend === undefined) delete process.env.FRONTEND_URL;
      else process.env.FRONTEND_URL = prevFrontend;
      if (prevExtra === undefined) delete process.env.CORS_ALLOWED_ORIGINS;
      else process.env.CORS_ALLOWED_ORIGINS = prevExtra;
      if (prevPreviews === undefined) delete process.env.ALLOW_VERCEL_PREVIEWS;
      else process.env.ALLOW_VERCEL_PREVIEWS = prevPreviews;
    }

    // HTTP preflight & response header verification
    let server;
    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', resolve);
    });
    const baseUrl = `http://127.0.0.1:${server.address().port}`;
    try {
      const okPreflight = await fetch(`${baseUrl}/api/subscriptions/plans`, {
        method: 'OPTIONS',
        headers: {
          Origin: 'https://baramati-messwala-1.onrender.com',
          'Access-Control-Request-Method': 'POST',
          'Access-Control-Request-Headers': 'Authorization, Content-Type, Idempotency-Key',
        },
      });
      assert.strictEqual(okPreflight.status, 204);
      assert.strictEqual(
        okPreflight.headers.get('access-control-allow-origin'),
        'https://baramati-messwala-1.onrender.com'
      );
      assert.strictEqual(okPreflight.headers.get('access-control-allow-credentials'), 'true');

      const blockedRes = await fetch(`${baseUrl}/api/subscriptions/plans`, {
        method: 'GET',
        headers: { Origin: 'https://unconfirmed-site.vercel.app' },
      });
      assert.strictEqual(blockedRes.status, 403);
      assert.strictEqual(blockedRes.headers.get('access-control-allow-origin'), null);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });
});
