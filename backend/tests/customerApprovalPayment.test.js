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
    await prisma.payment.deleteMany({ where: { customerId: { in: createdCustomerIds } } });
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

test('Customer Approval Requires Admin-Verified Registration Payment', async (t) => {
  const suffix = Date.now();
  const pwHash = await bcrypt.hash('TestPass@123', 10);

  const adminUser = await prisma.user.create({
    data: {
      email: `cap_admin_${suffix}@test.local`,
      passwordHash: pwHash,
      role: 'ADMIN',
      isActive: true,
    },
  });
  createdUserIds.push(adminUser.id);
  const adminToken = generateToken({ userId: adminUser.id, role: 'ADMIN' });

  const staffUser = await prisma.user.create({
    data: {
      email: `cap_staff_${suffix}@test.local`,
      passwordHash: pwHash,
      role: 'STAFF',
      isActive: true,
      staff: {
        create: {
          staffCode: `CAP-STAFF-${suffix}`,
          name: 'Cap Staff',
          phone: `9444${String(suffix).slice(-6)}`,
          role: 'STAFF',
        },
      },
    },
  });
  createdUserIds.push(staffUser.id);
  const staffToken = generateToken({ userId: staffUser.id, role: 'STAFF' });

  const plan = await prisma.subscriptionPlan.create({
    data: {
      name: `Test Plan ${suffix}`,
      code: `TEST-PLAN-${suffix}`,
      price: 3500,
      durationDays: 30,
      includedMeals: ['LUNCH', 'DINNER'],
      isActive: true,
    },
  });
  createdPlanIds.push(plan.id);

  const createPendingCustomer = async (tag) => {
    const phone = `95${String(suffix).slice(-5)}${tag}`;
    const user = await prisma.user.create({
      data: {
        email: `cap_cust_${tag}_${suffix}@test.local`,
        passwordHash: pwHash,
        role: 'CUSTOMER',
        isActive: true,
        customer: {
          create: {
            customerCode: `CAP-${tag}-${suffix}`,
            name: `Customer ${tag}`,
            phone,
            address: 'Baramati',
            status: 'PENDING_APPROVAL',
            qrToken: `QR-CAP-${tag}-${suffix}`,
          },
        },
      },
      include: { customer: true },
    });
    createdUserIds.push(user.id);
    createdCustomerIds.push(user.customer.id);

    await prisma.subscription.create({
      data: {
        customerId: user.customer.id,
        planId: plan.id,
        startDate: new Date(),
        endDate: new Date(Date.now() + 30 * 86400000),
        amount: 3500,
        status: 'PENDING',
      },
    });

    return { user, customer: user.customer, phone };
  };

  const c1 = await createPendingCustomer('101');
  const c2 = await createPendingCustomer('102');

  await t.test('1. Approval without a payment is rejected (400)', async () => {
    const res = await fetch(`${baseUrl}/api/customers/${c1.customer.id}/verify-status`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ status: 'APPROVED' }),
    });
    assert.equal(res.status, 400);
  });

  await t.test('2. Approval with PENDING payment is rejected (400)', async () => {
    await prisma.payment.create({
      data: {
        paymentNumber: `PAY-CAP-P-${suffix}`,
        customerId: c1.customer.id,
        amount: 3500,
        paymentMethod: 'UPI',
        status: 'PENDING',
      },
    });
    const res = await fetch(`${baseUrl}/api/customers/${c1.customer.id}/verify-status`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ status: 'APPROVED' }),
    });
    assert.equal(res.status, 400);
  });

  await t.test('3. Approval with REJECTED payment is rejected (400)', async () => {
    await prisma.payment.create({
      data: {
        paymentNumber: `PAY-CAP-R-${suffix}`,
        customerId: c1.customer.id,
        amount: 3500,
        paymentMethod: 'UPI',
        status: 'REJECTED',
      },
    });
    const res = await fetch(`${baseUrl}/api/customers/${c1.customer.id}/verify-status`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ status: 'APPROVED' }),
    });
    assert.equal(res.status, 400);
  });

  await t.test('4. Approval with another customer verified payment is rejected (400)', async () => {
    await prisma.payment.create({
      data: {
        paymentNumber: `PAY-CAP-OTHER-${suffix}`,
        customerId: c2.customer.id,
        amount: 3500,
        paymentMethod: 'UPI',
        status: 'VERIFIED',
        verifiedById: adminUser.id,
        verifiedAt: new Date(),
      },
    });
    const res = await fetch(`${baseUrl}/api/customers/${c1.customer.id}/verify-status`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ status: 'APPROVED' }),
    });
    assert.equal(res.status, 400);
  });

  await t.test('5. Approval with insufficient verified payment is rejected (400)', async () => {
    await prisma.payment.create({
      data: {
        paymentNumber: `PAY-CAP-LOW-${suffix}`,
        customerId: c1.customer.id,
        amount: 1000,
        paymentMethod: 'UPI',
        status: 'VERIFIED',
        verifiedById: adminUser.id,
        verifiedAt: new Date(),
      },
    });
    const res = await fetch(`${baseUrl}/api/customers/${c1.customer.id}/verify-status`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ status: 'APPROVED' }),
    });
    assert.equal(res.status, 400);
  });

  await t.test('8. Unauthorized role (STAFF) approval is rejected (403)', async () => {
    const res = await fetch(`${baseUrl}/api/customers/${c1.customer.id}/verify-status`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${staffToken}` },
      body: JSON.stringify({ status: 'APPROVED' }),
    });
    assert.equal(res.status, 403);
  });

  await t.test('9. Customer login before approval is rejected (403)', async () => {
    const res = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ emailOrPhone: c1.phone, password: 'TestPass@123' }),
    });
    assert.equal(res.status, 403);
  });

  await t.test('6. Approval with verified registration payment succeeds (200) and activates subscription', async () => {
    await prisma.payment.create({
      data: {
        paymentNumber: `PAY-CAP-OK-${suffix}`,
        customerId: c1.customer.id,
        amount: 2500, // 1000 + 2500 = 3500
        paymentMethod: 'UPI',
        status: 'VERIFIED',
        verifiedById: adminUser.id,
        verifiedAt: new Date(),
      },
    });
    const res = await fetch(`${baseUrl}/api/customers/${c1.customer.id}/verify-status`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ status: 'APPROVED' }),
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.data.customer.status, 'APPROVED');
    assert.equal(body.data.subscription.status, 'ACTIVE');
  });

  await t.test('7. Duplicate approval is safely handled (409)', async () => {
    const res = await fetch(`${baseUrl}/api/customers/${c1.customer.id}/verify-status`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ status: 'APPROVED' }),
    });
    assert.equal(res.status, 409);
  });

  await t.test('10. Customer login after successful approval succeeds (200)', async () => {
    const res = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ emailOrPhone: c1.phone, password: 'TestPass@123' }),
    });
    assert.equal(res.status, 200);
  });
});
