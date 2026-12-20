import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import prisma from '../src/config/db.js';
import app from '../src/app.js';
import { errorHandler } from '../src/middleware/errorHandler.js';

let server;
let baseUrl;
const createdUserIds = [];
const runTag = Date.now().toString().slice(-6);
const custPhone = `9876${runTag}`;
const staffPhone = `9765${runTag}`;
const custEmail = `cust.login.${runTag}@synthetic.messmate.local`;
const staffEmail = `staff.login.${runTag}@synthetic.messmate.local`;
const adminEmail = `admin.login.${runTag}@synthetic.messmate.local`;
const custPassword = `CustPass_${runTag}!`;
const staffPassword = `StaffPass_${runTag}!`;
const adminPassword = `AdminPass_${runTag}!`;

before(async () => {
  const custHash = await bcrypt.hash(custPassword, 10);
  const staffHash = await bcrypt.hash(staffPassword, 10);
  const adminHash = await bcrypt.hash(adminPassword, 10);

  const custUser = await prisma.user.create({
    data: {
      email: custEmail,
      passwordHash: custHash,
      role: 'CUSTOMER',
      isActive: true,
      customer: {
        create: {
          customerCode: `BMW-TEST-${runTag}`,
          name: 'Synthetic Login Customer',
          phone: custPhone,
          email: custEmail,
          status: 'ACTIVE',
          mustChangePassword: false,
          qrToken: `qr_${crypto.randomBytes(8).toString('hex')}`,
        },
      },
    },
  });
  createdUserIds.push(custUser.id);

  const staffUser = await prisma.user.create({
    data: {
      email: staffEmail,
      passwordHash: staffHash,
      role: 'STAFF',
      isActive: true,
      staff: {
        create: {
          staffCode: `STF-TEST-${runTag}`,
          name: 'Synthetic Login Staff',
          phone: staffPhone,
          email: staffEmail,
          isActive: true,
        },
      },
    },
  });
  createdUserIds.push(staffUser.id);

  const adminUser = await prisma.user.create({
    data: {
      email: adminEmail,
      passwordHash: adminHash,
      role: 'ADMIN',
      isActive: true,
    },
  });
  createdUserIds.push(adminUser.id);

  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  baseUrl = `http://127.0.0.1:${port}`;
});

after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  if (createdUserIds.length > 0) {
    await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
  }
  await prisma.$disconnect();
});

const postJson = async (path, body, headers = {}) => {
  const res = await fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
  return { status: res.status, json: await res.json() };
};

test('1. Valid customer mobile number (10-digit and +91) logs in & retrieves /auth/me session', async () => {
  const login10 = await postJson('/api/auth/login', {
    emailOrPhone: custPhone,
    phone: custPhone,
    password: custPassword,
  });
  assert.equal(login10.status, 200);
  assert.equal(login10.json.data.user.role, 'CUSTOMER');
  assert.ok(login10.json.data.user.customer?.id);
  assert.ok(login10.json.data.token);

  const loginPlus91 = await postJson('/api/auth/login', {
    emailOrPhone: `+91${custPhone}`,
    password: custPassword,
  });
  assert.equal(loginPlus91.status, 200);

  const meRes = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { Authorization: `Bearer ${login10.json.data.token}` },
  });
  assert.equal(meRes.status, 200);
  const meJson = await meRes.json();
  assert.equal(meJson.data.user.role, 'CUSTOMER');
  assert.equal(meJson.data.user.passwordHash, undefined);
});

test('2. Incorrect password, unregistered mobile, empty & non-string passwords return 4xx (never 500)', async () => {
  const badPass = await postJson('/api/auth/login', { emailOrPhone: custPhone, password: 'WrongPassword1!' });
  assert.equal(badPass.status, 401);
  assert.equal(badPass.json.code, 'INVALID_PASSWORD');

  const unknown = await postJson('/api/auth/login', { emailOrPhone: '9000000001', password: 'SomePassword1!' });
  assert.equal(unknown.status, 401);
  assert.equal(unknown.json.code, 'ACCOUNT_NOT_FOUND');

  const empty = await postJson('/api/auth/login', { emailOrPhone: '', password: '' });
  assert.equal(empty.status, 400);

  const nonStringPass = await postJson('/api/auth/login', { emailOrPhone: custPhone, password: 12345678 });
  assert.equal(nonStringPass.status, 400);
});

test('3. Admin login (email) & invalid admin credentials', async () => {
  const ok = await postJson('/api/auth/login', { emailOrPhone: adminEmail, password: adminPassword });
  assert.equal(ok.status, 200);
  assert.equal(ok.json.data.user.role, 'ADMIN');

  const bad = await postJson('/api/auth/login', { emailOrPhone: adminEmail, password: 'WrongAdminPass!' });
  assert.equal(bad.status, 401);
  assert.equal(bad.json.code, 'INVALID_PASSWORD');
});

test('4. Staff login via email AND registered mobile number, plus invalid staff password', async () => {
  const okEmail = await postJson('/api/auth/login', { emailOrPhone: staffEmail, password: staffPassword });
  assert.equal(okEmail.status, 200);
  assert.equal(okEmail.json.data.user.role, 'STAFF');
  assert.ok(okEmail.json.data.user.staff?.id);

  const okPhone = await postJson('/api/auth/login', { emailOrPhone: staffPhone, password: staffPassword });
  assert.equal(okPhone.status, 200);
  assert.equal(okPhone.json.data.user.role, 'STAFF');
  assert.ok(okPhone.json.data.user.staff?.id);

  const badStaff = await postJson('/api/auth/login', { emailOrPhone: staffPhone, password: 'WrongStaffPassword!' });
  assert.equal(badStaff.status, 401);
  assert.equal(badStaff.json.code, 'INVALID_PASSWORD');
});

test('5. Forgot password -> verify-reset-token -> reset-password -> login with new password', async () => {
  const prevEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = 'test';
  try {
    const reqReset = await postJson('/api/auth/forgot-password', { phone: custPhone, mobileNumber: custPhone });
    assert.equal(reqReset.status, 200);
    const resetToken = reqReset.json.data.token;
    assert.ok(resetToken);

    const verifyRes = await fetch(`${baseUrl}/api/auth/verify-reset-token?token=${encodeURIComponent(resetToken)}`);
    assert.equal(verifyRes.status, 200);
    const verifyJson = await verifyRes.json();
    assert.equal(verifyJson.data.valid, true);

    const updatedPassword = 'FreshResetPass#2026!';
    const resetRes = await postJson('/api/auth/reset-password', { token: resetToken, newPassword: updatedPassword });
    assert.equal(resetRes.status, 200);

    const newLogin = await postJson('/api/auth/login', { emailOrPhone: custPhone, password: updatedPassword });
    assert.equal(newLogin.status, 200);
  } finally {
    process.env.NODE_ENV = prevEnv;
  }
});

test('6. errorHandler maps Prisma initialization failure to HTTP 503 DATABASE_UNAVAILABLE (not 500)', () => {
  const err = new Error('Authentication failed against database server');
  err.name = 'PrismaClientInitializationError';
  let capturedStatus = null;
  let capturedBody = null;
  const mockRes = {
    status: (code) => {
      capturedStatus = code;
      return {
        json: (payload) => {
          capturedBody = payload;
          return payload;
        },
      };
    },
  };
  errorHandler(err, {}, mockRes, () => {});
  assert.equal(capturedStatus, 503);
  assert.equal(capturedBody.code, 'DATABASE_UNAVAILABLE');
});

test('7. SUPER_ADMIN & ADMIN log in directly via mobile & email even if a PENDING_APPROVAL customer shares owner phone', async () => {
  const saEmail = `sa.login.${runTag}@synthetic.messmate.local`;
  const saPass = 'SuperAdmin#2026!';
  const ownerMobile = `9654${runTag}`;
  const inactiveAdminEmail = `inactive.admin.${runTag}@synthetic.messmate.local`;
  const pendingCustEmail = `pending.cust.${runTag}@synthetic.messmate.local`;
  const rejectedCustEmail = `rejected.cust.${runTag}@synthetic.messmate.local`;
  const rejectedPhone = `9543${runTag}`;

  const [saHash, custHash] = await Promise.all([
    bcrypt.hash(saPass, 10),
    bcrypt.hash('CustStatus#2026!', 10),
  ]);

  // 1) SUPER_ADMIN account created earliest among test accounts
  const saUser = await prisma.user.create({
    data: {
      email: saEmail,
      passwordHash: saHash,
      role: 'SUPER_ADMIN',
      isActive: true,
    },
  });
  createdUserIds.push(saUser.id);

  // 2) Duplicate PENDING_APPROVAL Customer row sharing the exact same ownerMobile
  const dupPendingCust = await prisma.user.create({
    data: {
      email: pendingCustEmail,
      passwordHash: custHash,
      role: 'CUSTOMER',
      isActive: true,
      customer: {
        create: {
          customerCode: `BMW-PEND-${runTag}`,
          name: 'Pending Customer Sharing Phone',
          phone: ownerMobile,
          status: 'PENDING_APPROVAL',
          qrToken: `qr_${crypto.randomBytes(8).toString('hex')}`,
        },
      },
    },
  });
  createdUserIds.push(dupPendingCust.id);

  // 3) REJECTED customer account
  const rejCust = await prisma.user.create({
    data: {
      email: rejectedCustEmail,
      passwordHash: custHash,
      role: 'CUSTOMER',
      isActive: true,
      customer: {
        create: {
          customerCode: `BMW-REJ-${runTag}`,
          name: 'Rejected Customer',
          phone: rejectedPhone,
          status: 'REJECTED',
          qrToken: `qr_${crypto.randomBytes(8).toString('hex')}`,
        },
      },
    },
  });
  createdUserIds.push(rejCust.id);

  // 4) Inactive ADMIN account
  const inactiveAdmin = await prisma.user.create({
    data: {
      email: inactiveAdminEmail,
      passwordHash: saHash,
      role: 'ADMIN',
      isActive: false,
    },
  });
  createdUserIds.push(inactiveAdmin.id);

  const prevSecondaryOwner = process.env.SECONDARY_OWNER_PHONE;
  process.env.SECONDARY_OWNER_PHONE = ownerMobile;

  try {
    // A. SUPER_ADMIN login via email without customer approval
    const saEmailLogin = await postJson('/api/auth/login', {
      emailOrPhone: saEmail,
      password: saPass,
      loginMode: 'ADMIN',
    });
    assert.equal(saEmailLogin.status, 200);
    assert.equal(saEmailLogin.json.data.user.role, 'SUPER_ADMIN');
    assert.ok(saEmailLogin.json.data.token);

    // B. SUPER_ADMIN login via owner mobile with loginMode=ADMIN despite PENDING_APPROVAL Customer on same mobile
    const saMobileAdminMode = await postJson('/api/auth/login', {
      emailOrPhone: ownerMobile,
      password: saPass,
      loginMode: 'ADMIN',
    });
    assert.equal(saMobileAdminMode.status, 200);
    assert.equal(saMobileAdminMode.json.data.user.role, 'SUPER_ADMIN');

    // C. SUPER_ADMIN login via owner mobile even WITHOUT loginMode='ADMIN' (default CUSTOMER tab)
    const saMobileDefaultMode = await postJson('/api/auth/login', {
      emailOrPhone: ownerMobile,
      password: saPass,
    });
    assert.equal(saMobileDefaultMode.status, 200);
    assert.equal(saMobileDefaultMode.json.data.user.role, 'SUPER_ADMIN');

    // D. PENDING_APPROVAL customer login on CUSTOMER tab still returns 403 PENDING_APPROVAL & Marathi message
    const pendingRes = await postJson('/api/auth/login', {
      emailOrPhone: ownerMobile,
      password: 'CustStatus#2026!',
      loginMode: 'CUSTOMER',
    });
    assert.equal(pendingRes.status, 403);
    assert.equal(pendingRes.json.code, 'PENDING_APPROVAL');
    assert.match(pendingRes.json.message, /मंजुरीनंतर/);

    // E. Pending customer on ADMIN tab never triggers PENDING_APPROVAL modal
    const pendingOnAdminTab = await postJson('/api/auth/login', {
      emailOrPhone: pendingCustEmail,
      password: 'CustStatus#2026!',
      loginMode: 'ADMIN',
    });
    assert.equal(pendingOnAdminTab.status, 403);
    assert.notEqual(pendingOnAdminTab.json.code, 'PENDING_APPROVAL');

    // F. REJECTED customer login returns 403 ACCOUNT_DISABLED
    const rejRes = await postJson('/api/auth/login', {
      emailOrPhone: rejectedPhone,
      password: 'CustStatus#2026!',
    });
    assert.equal(rejRes.status, 403);
    assert.equal(rejRes.json.code, 'ACCOUNT_DISABLED');

    // G. Inactive ADMIN login is blocked with 403 ACCOUNT_DISABLED
    const inactRes = await postJson('/api/auth/login', {
      emailOrPhone: inactiveAdminEmail,
      password: saPass,
      loginMode: 'ADMIN',
    });
    assert.equal(inactRes.status, 403);
    assert.equal(inactRes.json.code, 'ACCOUNT_DISABLED');

    // H. Unauthorized roles (CUSTOMER, STAFF, unauthenticated) blocked from Admin Dashboard; ADMIN/SUPER_ADMIN allowed
    const unauthDash = await fetch(`${baseUrl}/api/admin/dashboard-stats`);
    assert.equal(unauthDash.status, 401);

    const custLogin = await postJson('/api/auth/login', { emailOrPhone: custPhone, password: 'FreshResetPass#2026!' });
    const staffLogin = await postJson('/api/auth/login', { emailOrPhone: staffPhone, password: staffPassword });
    const adminLogin = await postJson('/api/auth/login', { emailOrPhone: adminEmail, password: adminPassword });

    const custDash = await fetch(`${baseUrl}/api/admin/dashboard-stats`, {
      headers: { Authorization: `Bearer ${custLogin.json.data.token}` },
    });
    assert.equal(custDash.status, 403);

    const staffDash = await fetch(`${baseUrl}/api/admin/dashboard-stats`, {
      headers: { Authorization: `Bearer ${staffLogin.json.data.token}` },
    });
    assert.equal(staffDash.status, 403);

    const saDash = await fetch(`${baseUrl}/api/admin/dashboard-stats`, {
      headers: { Authorization: `Bearer ${saEmailLogin.json.data.token}` },
    });
    assert.equal(saDash.status, 200);

    const adminDash = await fetch(`${baseUrl}/api/admin/dashboard-stats`, {
      headers: { Authorization: `Bearer ${adminLogin.json.data.token}` },
    });
    assert.equal(adminDash.status, 200);
  } finally {
    if (prevSecondaryOwner === undefined) delete process.env.SECONDARY_OWNER_PHONE;
    else process.env.SECONDARY_OWNER_PHONE = prevSecondaryOwner;
  }
});

test('8. Customer mobile on ADMIN tab returns 403 ADMIN_ROLE_REQUIRED without authenticating or leaking customer data', async () => {
  // 1. Customer mobile (10-digit and +91) on ADMIN tab -> 403 ADMIN_ROLE_REQUIRED, no token/user returned
  const custAdmin10 = await postJson('/api/auth/login', {
    emailOrPhone: custPhone,
    phone: custPhone,
    password: 'FreshResetPass#2026!',
    loginMode: 'ADMIN',
  });
  assert.equal(custAdmin10.status, 403);
  assert.equal(custAdmin10.json.success, false);
  assert.equal(custAdmin10.json.code, 'ADMIN_ROLE_REQUIRED');
  assert.equal(custAdmin10.json.token, undefined);
  assert.equal(custAdmin10.json.data, undefined);
  assert.equal(custAdmin10.json.customer, undefined);

  const custAdmin91 = await postJson('/api/auth/login', {
    emailOrPhone: `+91${custPhone}`,
    password: 'FreshResetPass#2026!',
    loginMode: 'ADMIN',
  });
  assert.equal(custAdmin91.status, 403);
  assert.equal(custAdmin91.json.code, 'ADMIN_ROLE_REQUIRED');
  assert.equal(custAdmin91.json.token, undefined);

  // 2. Same customer mobile on CUSTOMER tab -> 200 with valid session
  const custOk = await postJson('/api/auth/login', {
    emailOrPhone: custPhone,
    phone: custPhone,
    password: 'FreshResetPass#2026!',
    loginMode: 'CUSTOMER',
  });
  assert.equal(custOk.status, 200);
  assert.equal(custOk.json.data.user.role, 'CUSTOMER');
  assert.ok(custOk.json.data.token);

  // 3. Unregistered mobile on both ADMIN and CUSTOMER tabs -> 401 ACCOUNT_NOT_FOUND
  const unknownAdmin = await postJson('/api/auth/login', {
    emailOrPhone: '9000000002',
    password: 'SomePassword1!',
    loginMode: 'ADMIN',
  });
  assert.equal(unknownAdmin.status, 401);
  assert.equal(unknownAdmin.json.code, 'ACCOUNT_NOT_FOUND');

  const unknownCustomer = await postJson('/api/auth/login', {
    emailOrPhone: '9000000002',
    password: 'SomePassword1!',
    loginMode: 'CUSTOMER',
  });
  assert.equal(unknownCustomer.status, 401);
  assert.equal(unknownCustomer.json.code, 'ACCOUNT_NOT_FOUND');

  // 4. Staff phone on ADMIN tab -> 200
  const staffAdminMode = await postJson('/api/auth/login', {
    emailOrPhone: staffPhone,
    password: staffPassword,
    loginMode: 'ADMIN',
  });
  assert.equal(staffAdminMode.status, 200);
  assert.equal(staffAdminMode.json.data.user.role, 'STAFF');
  assert.ok(staffAdminMode.json.data.token);
});
