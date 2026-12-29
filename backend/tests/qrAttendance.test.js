import test from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import app from '../src/app.js';
import prisma from '../src/config/db.js';
import { generateToken } from '../src/utils/tokens.js';

let server;
let baseUrl;
const createdUserIds = [];
const createdCustomerIds = [];
const createdPlanIds = [];

test.before(async () => {
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

test.after(async () => {
  if (createdCustomerIds.length > 0) {
    await prisma.attendance.deleteMany({ where: { customerId: { in: createdCustomerIds } } });
    await prisma.subscription.deleteMany({ where: { customerId: { in: createdCustomerIds } } });
    await prisma.customer.deleteMany({ where: { id: { in: createdCustomerIds } } });
  }
  if (createdPlanIds.length > 0) {
    await prisma.subscriptionPlan.deleteMany({ where: { id: { in: createdPlanIds } } });
  }
  if (createdUserIds.length > 0) {
    await prisma.staff.deleteMany({ where: { userId: { in: createdUserIds } } });
    await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
  }
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  await prisma.$disconnect();
});

test('QR Attendance: Validation, Subscription Checks, Duplicate & Simultaneous Scan Prevention', async (t) => {
  const suffix = Date.now();
  const pwHash = await bcrypt.hash('TestPass@123', 10);

  const staffUser = await prisma.user.create({
    data: {
      email: `qr_staff_${suffix}@test.local`,
      passwordHash: pwHash,
      role: 'STAFF',
      isActive: true,
      staff: {
        create: {
          staffCode: `QR-STAFF-${suffix}`,
          name: 'QR Staff',
          phone: `9666${String(suffix).slice(-6)}`,
          role: 'STAFF',
        },
      },
    },
  });
  createdUserIds.push(staffUser.id);
  const staffToken = generateToken({ userId: staffUser.id, role: 'STAFF' });

  const plan = await prisma.subscriptionPlan.create({
    data: {
      name: `QR Full Plan ${suffix}`,
      code: `QR-PLAN-${suffix}`,
      price: 3500,
      durationDays: 30,
      includedMeals: ['BREAKFAST', 'LUNCH', 'DINNER'],
      isActive: true,
    },
  });
  createdPlanIds.push(plan.id);

  // Active customer with active subscription
  const activeUser = await prisma.user.create({
    data: {
      email: `qr_active_${suffix}@test.local`,
      passwordHash: pwHash,
      role: 'CUSTOMER',
      isActive: true,
      customer: {
        create: {
          customerCode: `QR-ACT-${suffix}`,
          name: 'Active QR Customer',
          phone: `9777${String(suffix).slice(-6)}`,
          address: 'Baramati',
          status: 'ACTIVE',
          qrToken: `QR-TOKEN-ACTIVE-${suffix}`,
        },
      },
    },
    include: { customer: true },
  });
  createdUserIds.push(activeUser.id);
  createdCustomerIds.push(activeUser.customer.id);
  const custToken = generateToken({ userId: activeUser.id, role: 'CUSTOMER' });

  await prisma.subscription.create({
    data: {
      customerId: activeUser.customer.id,
      planId: plan.id,
      startDate: new Date(Date.now() - 86400000),
      endDate: new Date(Date.now() + 29 * 86400000),
      amount: 3500,
      status: 'ACTIVE',
    },
  });

  // Expired subscription customer
  const expiredUser = await prisma.user.create({
    data: {
      email: `qr_exp_${suffix}@test.local`,
      passwordHash: pwHash,
      role: 'CUSTOMER',
      isActive: true,
      customer: {
        create: {
          customerCode: `QR-EXP-${suffix}`,
          name: 'Expired QR Customer',
          phone: `9888${String(suffix).slice(-6)}`,
          address: 'Baramati',
          status: 'ACTIVE',
          qrToken: `QR-TOKEN-EXP-${suffix}`,
        },
      },
    },
    include: { customer: true },
  });
  createdUserIds.push(expiredUser.id);
  createdCustomerIds.push(expiredUser.customer.id);

  await prisma.subscription.create({
    data: {
      customerId: expiredUser.customer.id,
      planId: plan.id,
      startDate: new Date(Date.now() - 35 * 86400000),
      endDate: new Date(Date.now() - 5 * 86400000),
      amount: 3500,
      status: 'ACTIVE',
    },
  });

  await t.test('1. Unauthenticated scan is rejected (401)', async () => {
    const res = await fetch(`${baseUrl}/api/attendance/scan-customer-qr`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ qrToken: activeUser.customer.qrToken, mealType: 'LUNCH' }),
    });
    assert.equal(res.status, 401);
  });

  await t.test('2. Customer role cannot call staff scanner endpoint (403)', async () => {
    const res = await fetch(`${baseUrl}/api/attendance/scan-customer-qr`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${custToken}` },
      body: JSON.stringify({ qrToken: activeUser.customer.qrToken, mealType: 'LUNCH' }),
    });
    assert.equal(res.status, 403);
  });

  await t.test('3. Invalid QR token returns 404', async () => {
    const res = await fetch(`${baseUrl}/api/attendance/scan-customer-qr`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${staffToken}` },
      body: JSON.stringify({ qrToken: 'NONEXISTENT-TOKEN', mealType: 'LUNCH' }),
    });
    assert.equal(res.status, 404);
  });

  await t.test('4. Invalid mealType returns 400', async () => {
    const res = await fetch(`${baseUrl}/api/attendance/scan-customer-qr`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${staffToken}` },
      body: JSON.stringify({ qrToken: activeUser.customer.qrToken, mealType: 'MIDNIGHT_SNACK' }),
    });
    assert.equal(res.status, 400);
  });

  await t.test('5. Expired subscription QR scan still marks attendance as Pay Per Meal', async () => {
    const res = await fetch(`${baseUrl}/api/attendance/scan-customer-qr`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${staffToken}` },
      body: JSON.stringify({ qrToken: expiredUser.customer.qrToken, mealType: 'LUNCH' }),
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.data?.plan, 'Pay Per Meal');
  });

  await t.test('6. Valid active customer records LUNCH attendance (200) and blocks duplicate (400)', async () => {
    const res1 = await fetch(`${baseUrl}/api/attendance/scan-customer-qr`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${staffToken}` },
      body: JSON.stringify({ qrToken: activeUser.customer.qrToken, mealType: 'LUNCH' }),
    });
    assert.equal(res1.status, 200);

    const res2 = await fetch(`${baseUrl}/api/attendance/scan-customer-qr`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${staffToken}` },
      body: JSON.stringify({ qrToken: activeUser.customer.qrToken, mealType: 'LUNCH' }),
    });
    assert.equal(res2.status, 400);
  });

  await t.test('7. Simultaneous duplicate DINNER scans create only 1 attendance record', async () => {
    const [r1, r2] = await Promise.all([
      fetch(`${baseUrl}/api/attendance/scan-customer-qr`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${staffToken}` },
        body: JSON.stringify({ qrToken: activeUser.customer.qrToken, mealType: 'DINNER' }),
      }),
      fetch(`${baseUrl}/api/attendance/scan-customer-qr`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${staffToken}` },
        body: JSON.stringify({ qrToken: activeUser.customer.qrToken, mealType: 'DINNER' }),
      }),
    ]);

    const statuses = [r1.status, r2.status].sort();
    assert.deepEqual(statuses, [200, 400]);
  });
});
