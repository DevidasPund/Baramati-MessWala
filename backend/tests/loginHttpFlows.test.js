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
