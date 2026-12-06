import test from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import app from '../src/app.js';
import prisma from '../src/config/db.js';
import { generateToken } from '../src/utils/tokens.js';
import { ensureCanonicalTwoPlans } from '../src/controllers/subscription.controller.js';

let server;
let baseUrl;
const createdUserIds = [];
const createdCustomerIds = [];
const createdPlanCodes = [];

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
    await prisma.invoiceItem.deleteMany({ where: { invoice: { customerId: { in: createdCustomerIds } } } });
    await prisma.invoice.deleteMany({ where: { customerId: { in: createdCustomerIds } } });
    await prisma.subscription.deleteMany({ where: { customerId: { in: createdCustomerIds } } });
    await prisma.customer.deleteMany({ where: { id: { in: createdCustomerIds } } });
  }
  if (createdPlanCodes.length > 0) {
    await prisma.subscriptionPlan.deleteMany({ where: { code: { in: createdPlanCodes } } });
  }
  if (createdUserIds.length > 0) {
    await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
  }
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  await prisma.$disconnect();
});

test('Subscription Plans: Exactly 2 Active Plans (₹1,800 & ₹3,500), Safe Activation & Renewal', async (t) => {
  const suffix = Date.now();
  const pwHash = await bcrypt.hash('TestPass@123', 10);

  const adminUser = await prisma.user.create({
    data: {
      email: `plan_admin_${suffix}@test.local`,
      passwordHash: pwHash,
      role: 'ADMIN',
      isActive: true,
    },
  });
  createdUserIds.push(adminUser.id);
  const adminToken = generateToken({ userId: adminUser.id, role: 'ADMIN' });

  // Insert an obsolete active plan to verify sync deactivates it without deleting historical data
  const legacyCode = `LEGACY-3000-${suffix}`;
  createdPlanCodes.push(legacyCode);
  const legacyPlan = await prisma.subscriptionPlan.create({
    data: {
      name: 'Legacy ₹3,000 Plan',
      code: legacyCode,
      planType: 'MONTHLY',
      durationDays: 30,
      price: 3000,
      includedMeals: ['LUNCH', 'DINNER'],
      isActive: true,
    },
  });

  await ensureCanonicalTwoPlans({ forceUpdate: true });

  const custUser = await prisma.user.create({
    data: {
      email: `plan_cust_${suffix}@test.local`,
      passwordHash: pwHash,
      role: 'CUSTOMER',
      isActive: true,
      customer: {
        create: {
          customerCode: `PLAN-${suffix}`,
          name: 'Plan Test Customer',
          phone: `9129${String(suffix).slice(-6)}`,
          address: 'Baramati',
          status: 'ACTIVE',
          qrToken: `QR-PLAN-${suffix}`,
        },
      },
    },
    include: { customer: true },
  });
  createdUserIds.push(custUser.id);
  createdCustomerIds.push(custUser.customer.id);

  let planOne;
  let planTwo;

  await t.test('1. GET /api/subscriptions/plans returns exactly 2 active plans (₹1,800 & ₹3,500, 30 days)', async () => {
    const res = await fetch(`${baseUrl}/api/subscriptions/plans`);
    assert.equal(res.status, 200);
    const body = await res.json();
    const plans = body.data.plans;
    assert.equal(plans.length, 2);

    [planOne, planTwo] = plans;
    assert.equal(Number(planOne.price), 1800);
    assert.equal(planOne.includedMeals.length, 1);
    assert.equal(planOne.durationDays, 30);

    assert.equal(Number(planTwo.price), 3500);
    assert.equal(planTwo.includedMeals.length, 2);
    assert.equal(planTwo.durationDays, 30);

    // Confirm legacy plan was preserved in DB but marked inactive
    const refreshedLegacy = await prisma.subscriptionPlan.findUnique({ where: { id: legacyPlan.id } });
    assert.ok(refreshedLegacy);
    assert.equal(refreshedLegacy.isActive, false);
  });

  await t.test('2. Duplicate or extra plan creation is rejected (409)', async () => {
    const res = await fetch(`${baseUrl}/api/subscriptions/plans`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        name: 'Extra Third Plan',
        code: `EXTRA-${suffix}`,
        price: 2500,
        durationDays: 30,
        includedMeals: ['LUNCH'],
      }),
    });
    assert.equal(res.status, 409);
  });

  await t.test('3. Canonical plans cannot be deleted (400)', async () => {
    const res = await fetch(`${baseUrl}/api/subscriptions/plans/${planOne.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(res.status, 400);
  });

  await t.test('4. Assigning inactive legacy plan is rejected (404)', async () => {
    const res = await fetch(`${baseUrl}/api/subscriptions/assign`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        customerId: custUser.customer.id,
        planId: legacyPlan.id,
      }),
    });
    assert.equal(res.status, 404);
  });

  await t.test('5. Assigning 1 Time Meal Plan creates ₹1,800 subscription & invoice', async () => {
    const res = await fetch(`${baseUrl}/api/subscriptions/assign`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        customerId: custUser.customer.id,
        planId: planOne.id,
      }),
    });
    assert.equal(res.status, 201);
    const body = await res.json();
    assert.equal(Number(body.data.subscription.amount), 1800);
    assert.equal(Number(body.data.invoice.totalAmount), 1800);
  });

  await t.test('6. Assigning 2 Time Meal Plan creates ₹3,500 subscription & invoice and renewing updates cleanly', async () => {
    const custUser2 = await prisma.user.create({
      data: {
        email: `plan_cust2_${suffix}@test.local`,
        passwordHash: pwHash,
        role: 'CUSTOMER',
        isActive: true,
        customer: {
          create: {
            customerCode: `PLAN2-${suffix}`,
            name: 'Plan Test Customer 2',
            phone: `9139${String(suffix).slice(-6)}`,
            address: 'Baramati',
            status: 'ACTIVE',
            qrToken: `QR-PLAN2-${suffix}`,
          },
        },
      },
      include: { customer: true },
    });
    createdUserIds.push(custUser2.id);
    createdCustomerIds.push(custUser2.customer.id);

    const assignRes = await fetch(`${baseUrl}/api/subscriptions/assign`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        customerId: custUser2.customer.id,
        planId: planTwo.id,
      }),
    });
    assert.equal(assignRes.status, 201);
    const assignBody = await assignRes.json();
    assert.equal(Number(assignBody.data.subscription.amount), 3500);
    assert.equal(Number(assignBody.data.invoice.totalAmount), 3500);

    const renewRes = await fetch(`${baseUrl}/api/subscriptions/${assignBody.data.subscription.id}/renew`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ planId: planOne.id }),
    });
    assert.equal(renewRes.status, 200);
    const renewBody = await renewRes.json();
    assert.equal(Number(renewBody.data.subscription.amount), 1800);
    assert.equal(Number(renewBody.data.invoice.totalAmount), 1800);
  });
});
