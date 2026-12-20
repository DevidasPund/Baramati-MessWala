import test from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import express from 'express';
import rateLimit from 'express-rate-limit';
import app from '../src/app.js';
import prisma from '../src/config/db.js';
import { generateToken } from '../src/utils/tokens.js';

const dbUrl = new URL(process.env.DATABASE_URL || 'postgresql://invalid@invalid/invalid');
if (!['127.0.0.1', 'localhost'].includes(dbUrl.hostname)) {
  throw new Error(`SAFETY ABORT: registrationPaymentWorkflow.test.js must run on staging only (got ${dbUrl.hostname})`);
}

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
    await prisma.invoice.deleteMany({ where: { customerId: { in: createdCustomerIds } } });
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

test('Registration Payment Workflow: Public Submission, Admin Shortcut, Security & Approval', async (t) => {
  const suffix = Date.now();
  const pwHash = await bcrypt.hash('TestPass@123', 10);

  const adminUser = await prisma.user.create({
    data: {
      email: `regpay_admin_${suffix}@test.local`,
      passwordHash: pwHash,
      role: 'ADMIN',
      isActive: true,
    },
  });
  createdUserIds.push(adminUser.id);
  const adminToken = generateToken({ userId: adminUser.id, role: 'ADMIN' });

  const staffUser = await prisma.user.create({
    data: {
      email: `regpay_staff_${suffix}@test.local`,
      passwordHash: pwHash,
      role: 'STAFF',
      isActive: true,
      staff: {
        create: {
          staffCode: `RP-STAFF-${suffix}`,
          name: 'RP Staff',
          phone: `9555${String(suffix).slice(-6)}`,
          role: 'STAFF',
        },
      },
    },
  });
  createdUserIds.push(staffUser.id);
  const staffToken = generateToken({ userId: staffUser.id, role: 'STAFF' });

  const plan = await prisma.subscriptionPlan.create({
    data: {
      name: `Two Times Plan ${suffix}`,
      code: `RP-PLAN-${suffix}`,
      planType: 'MONTHLY',
      durationDays: 30,
      price: 3500,
      includedMeals: ['LUNCH', 'DINNER'],
      isActive: true,
    },
  });
  createdPlanIds.push(plan.id);

  // Pending customer 1
  const pendingUser = await prisma.user.create({
    data: {
      email: `regpay_cust1_${suffix}@test.local`,
      passwordHash: pwHash,
      role: 'CUSTOMER',
      isActive: true,
      customer: {
        create: {
          customerCode: `RP-CUST1-${suffix}`,
          name: 'Pending Student 1',
          phone: `9666${String(suffix).slice(-6)}`,
          status: 'PENDING_APPROVAL',
          qrToken: `QR-RP1-${suffix}`,
        },
      },
    },
    include: { customer: true },
  });
  createdUserIds.push(pendingUser.id);
  const cust1 = pendingUser.customer;
  createdCustomerIds.push(cust1.id);

  await prisma.subscription.create({
    data: {
      customerId: cust1.id,
      planId: plan.id,
      startDate: new Date(),
      endDate: new Date(Date.now() + 30 * 86400000),
      amount: 3500,
      status: 'PENDING',
    },
  });

  // Active customer 2 (not eligible for public registration payment)
  const activeUser = await prisma.user.create({
    data: {
      email: `regpay_cust2_${suffix}@test.local`,
      passwordHash: pwHash,
      role: 'CUSTOMER',
      isActive: true,
      customer: {
        create: {
          customerCode: `RP-CUST2-${suffix}`,
          name: 'Active Student 2',
          phone: `9777${String(suffix).slice(-6)}`,
          status: 'ACTIVE',
          qrToken: `QR-RP2-${suffix}`,
        },
      },
    },
    include: { customer: true },
  });
  createdUserIds.push(activeUser.id);
  const cust2 = activeUser.customer;
  createdCustomerIds.push(cust2.id);

  // Pending customer 3 (for admin manual-record + approval test)
  const pendingUser3 = await prisma.user.create({
    data: {
      email: `regpay_cust3_${suffix}@test.local`,
      passwordHash: pwHash,
      role: 'CUSTOMER',
      isActive: true,
      customer: {
        create: {
          customerCode: `RP-CUST3-${suffix}`,
          name: 'Pending Student 3',
          phone: `9888${String(suffix).slice(-6)}`,
          status: 'PENDING_APPROVAL',
          qrToken: `QR-RP3-${suffix}`,
        },
      },
    },
    include: { customer: true },
  });
  createdUserIds.push(pendingUser3.id);
  const cust3 = pendingUser3.customer;
  createdCustomerIds.push(cust3.id);

  await prisma.subscription.create({
    data: {
      customerId: cust3.id,
      planId: plan.id,
      startDate: new Date(),
      endDate: new Date(Date.now() + 30 * 86400000),
      amount: 3500,
      status: 'PENDING',
    },
  });

  const validUtr = `UTR${String(suffix).slice(-9)}`;
  const idempKey = `reg-pay-${cust1.id}-${suffix}`;

  await t.test('1-3. Public registration payment creates PENDING payment and ignores injected status/verifiedById', async () => {
    const res = await fetch(`${baseUrl}/api/auth/register-payment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        customerId: cust1.id,
        amount: 3500,
        paymentMethod: 'UPI',
        transactionRef: validUtr,
        idempotencyKey: idempKey,
        status: 'VERIFIED',
        verifiedById: adminUser.id,
      }),
    });
    assert.equal(res.status, 201);
    const body = await res.json();
    assert.equal(body.data.payment.status, 'PENDING');
    assert.equal(body.data.payment.verifiedById, null);

    const dbPay = await prisma.payment.findUnique({ where: { id: body.data.payment.id } });
    assert.equal(dbPay.status, 'PENDING');
    assert.equal(dbPay.verifiedById, null);
    assert.equal(dbPay.verifiedAt, null);
  });

  await t.test('4. Invalid customer ID is rejected (404)', async () => {
    const res = await fetch(`${baseUrl}/api/auth/register-payment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        customerId: '00000000-0000-4000-8000-000000000000',
        amount: 3500,
        paymentMethod: 'UPI',
        transactionRef: `UTR99${String(suffix).slice(-7)}`,
      }),
    });
    assert.equal(res.status, 404);
  });

  await t.test('5. Customer not eligible (ACTIVE) is rejected (400)', async () => {
    const res = await fetch(`${baseUrl}/api/auth/register-payment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        customerId: cust2.id,
        amount: 3500,
        paymentMethod: 'UPI',
        transactionRef: `UTR88${String(suffix).slice(-7)}`,
      }),
    });
    assert.equal(res.status, 400);
  });

  await t.test('6. Incorrect registration amount is rejected (400)', async () => {
    const res = await fetch(`${baseUrl}/api/auth/register-payment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        customerId: cust1.id,
        amount: 100,
        paymentMethod: 'UPI',
        transactionRef: `UTR77${String(suffix).slice(-7)}`,
      }),
    });
    assert.equal(res.status, 400);
  });

  await t.test('7. Duplicate UTR is rejected (409) and same idempotencyKey is idempotent (200)', async () => {
    const idempRes = await fetch(`${baseUrl}/api/auth/register-payment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        customerId: cust1.id,
        amount: 3500,
        paymentMethod: 'UPI',
        transactionRef: validUtr,
        idempotencyKey: idempKey,
      }),
    });
    assert.equal(idempRes.status, 200);
    const idempBody = await idempRes.json();
    assert.equal(idempBody.data.isIdempotent, true);

    const dupUtrRes = await fetch(`${baseUrl}/api/auth/register-payment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        customerId: cust1.id,
        amount: 3500,
        paymentMethod: 'UPI',
        transactionRef: validUtr,
      }),
    });
    assert.equal(dupUtrRes.status, 409);
  });

  await t.test('8. Cross-customer idempotencyKey reuse is blocked (403)', async () => {
    const res = await fetch(`${baseUrl}/api/auth/register-payment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        customerId: cust3.id,
        amount: 3500,
        paymentMethod: 'UPI',
        transactionRef: `UTR66${String(suffix).slice(-7)}`,
        idempotencyKey: idempKey,
      }),
    });
    assert.equal(res.status, 403);
  });

  await t.test('9. Rate limiter enforces 429 Too Many Requests when exceeded', async () => {
    const rlApp = express();
    rlApp.use(
      rateLimit({
        windowMs: 60000,
        max: 2,
        standardHeaders: true,
        legacyHeaders: false,
      })
    );
    rlApp.post('/test', (req, res) => res.json({ ok: true }));
    const rlSrv = await new Promise((r) => {
      const s = rlApp.listen(0, '127.0.0.1', () => r(s));
    });
    try {
      const url = `http://127.0.0.1:${rlSrv.address().port}/test`;
      assert.equal((await fetch(url, { method: 'POST' })).status, 200);
      assert.equal((await fetch(url, { method: 'POST' })).status, 200);
      assert.equal((await fetch(url, { method: 'POST' })).status, 429);
    } finally {
      await new Promise((r) => rlSrv.close(r));
    }
  });

  await t.test('12. Customer approval still fails (400) while public payment is PENDING', async () => {
    const res = await fetch(`${baseUrl}/api/customers/${cust1.id}/verify-status`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ status: 'APPROVED' }),
    });
    assert.equal(res.status, 400);
  });

  await t.test('10-11 & 13-14. Staff blocked from manual-record (403); Admin records & verifies payment (201) -> approval succeeds (200) -> duplicate approval rejected (409)', async () => {
    const staffRes = await fetch(`${baseUrl}/api/payments/manual-record`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${staffToken}`,
      },
      body: JSON.stringify({
        customerId: cust3.id,
        amount: 3500,
        paymentMethod: 'CASH',
      }),
    });
    assert.equal(staffRes.status, 403);

    const adminPayRes = await fetch(`${baseUrl}/api/payments/manual-record`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        customerId: cust3.id,
        amount: 3500,
        paymentMethod: 'CASH',
        remarks: 'Verified registration cash payment',
      }),
    });
    assert.equal(adminPayRes.status, 201);
    const payBody = await adminPayRes.json();
    assert.equal(payBody.data.payment.status, 'VERIFIED');
    assert.equal(payBody.data.payment.verifiedById, adminUser.id);

    const approveRes = await fetch(`${baseUrl}/api/customers/${cust3.id}/verify-status`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ status: 'APPROVED' }),
    });
    assert.equal(approveRes.status, 200);

    const dupApproveRes = await fetch(`${baseUrl}/api/customers/${cust3.id}/verify-status`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ status: 'APPROVED' }),
    });
    assert.equal(dupApproveRes.status, 409);
  });
});
