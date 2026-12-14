import test from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import app from '../src/app.js';
import prisma from '../src/config/db.js';
import { generateToken } from '../src/utils/tokens.js';
import { getTodayIST } from '../src/utils/timezone.js';

let server;
let baseUrl;
const createdUserIds = [];
const createdCustomerIds = [];
const createdPlanIds = [];

const openSseCollector = async (url, token) => {
  const controller = new AbortController();
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
    signal: controller.signal,
  });
  assert.equal(res.status, 200);

  const events = [];
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  const pump = (async () => {
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const frames = buffer.split('\n\n');
        buffer = frames.pop() || '';
        for (const frame of frames) {
          if (!frame.trim() || frame.startsWith(':')) continue;
          const lines = frame.split('\n');
          let eventName = 'message';
          let dataStr = '';
          for (const line of lines) {
            if (line.startsWith('event:')) eventName = line.slice(6).trim();
            if (line.startsWith('data:')) dataStr += line.slice(5).trim();
          }
          if (dataStr) {
            events.push({ event: eventName, data: JSON.parse(dataStr) });
          }
        }
      }
    } catch {
      // Closed by AbortController
    }
  })();

  const waitForEvent = async (predicate, timeoutMs = 4000) => {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      const found = events.find(predicate);
      if (found) return found;
      await new Promise((r) => setTimeout(r, 35));
    }
    return null;
  };

  return {
    events,
    waitForEvent,
    close: () => {
      controller.abort();
      return pump.catch(() => {});
    },
  };
};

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
    await prisma.mealRequest.deleteMany({ where: { customerId: { in: createdCustomerIds } } });
    await prisma.attendance.deleteMany({ where: { customerId: { in: createdCustomerIds } } });
    await prisma.subscription.deleteMany({ where: { customerId: { in: createdCustomerIds } } });
    await prisma.customer.deleteMany({ where: { id: { in: createdCustomerIds } } });
  }
  if (createdPlanIds.length > 0) {
    await prisma.subscriptionPlan.deleteMany({ where: { id: { in: createdPlanIds } } });
  }
  if (createdUserIds.length > 0) {
    await prisma.auditLog.deleteMany({ where: { userId: { in: createdUserIds } } });
    await prisma.staff.deleteMany({ where: { userId: { in: createdUserIds } } });
    await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
  }
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  await prisma.$disconnect();
});

test('Quick Entry: RBAC, Search, Validated Attendance, Transactional Payments, Idempotency & SSE', async (t) => {
  const suffix = Date.now();
  const pwHash = await bcrypt.hash('QuickPass@123', 10);

  const adminUser = await prisma.user.create({
    data: {
      email: `qe_admin_${suffix}@test.local`,
      passwordHash: pwHash,
      role: 'ADMIN',
      isActive: true,
    },
  });
  createdUserIds.push(adminUser.id);

  const staffUser = await prisma.user.create({
    data: {
      email: `qe_staff_${suffix}@test.local`,
      passwordHash: pwHash,
      role: 'STAFF',
      isActive: true,
      staff: {
        create: {
          staffCode: `QE-STAFF-${suffix}`,
          name: 'Quick Entry Counter Staff',
          phone: `9777${String(suffix).slice(-6)}`,
          role: 'STAFF',
        },
      },
    },
  });
  createdUserIds.push(staffUser.id);

  const adminToken = generateToken({ userId: adminUser.id, role: 'ADMIN' });
  const staffToken = generateToken({ userId: staffUser.id, role: 'STAFF' });

  const lunchPlan = await prisma.subscriptionPlan.create({
    data: {
      name: `QE Lunch Plan ${suffix}`,
      code: `QE-LUNCH-${suffix}`,
      durationDays: 30,
      price: 1800,
      includedMeals: ['LUNCH'],
    },
  });
  const twoMealPlan = await prisma.subscriptionPlan.create({
    data: {
      name: `QE Two Meal Plan ${suffix}`,
      code: `QE-2MEAL-${suffix}`,
      durationDays: 30,
      price: 3500,
      includedMeals: ['LUNCH', 'DINNER'],
    },
  });
  createdPlanIds.push(lunchPlan.id, twoMealPlan.id);

  const createCustomer = async (label, phoneTail, name) => {
    const user = await prisma.user.create({
      data: {
        email: `qe_${label}_${suffix}@test.local`,
        passwordHash: pwHash,
        role: 'CUSTOMER',
        isActive: true,
      },
    });
    createdUserIds.push(user.id);
    const cust = await prisma.customer.create({
      data: {
        userId: user.id,
        customerCode: `BMW-QE-${label.toUpperCase()}-${String(suffix).slice(-4)}`,
        name,
        phone: `988${phoneTail}${String(suffix).slice(-5)}`,
        qrToken: `bmw_qr_qe_${label}_${suffix}`,
        status: 'ACTIVE',
      },
    });
    createdCustomerIds.push(cust.id);
    return { user, cust, token: generateToken({ userId: user.id, role: 'CUSTOMER' }) };
  };

  const cActive = await createCustomer('act', '11', `Sanket QE Active ${suffix}`);
  const cExpired = await createCustomer('exp', '22', `Prasad QE Expired ${suffix}`);
  const cPaused = await createCustomer('pau', '33', `Rohan QE Paused ${suffix}`);
  const cSkipped = await createCustomer('skp', '44', `Amol QE Skipped ${suffix}`);

  const now = new Date();
  const yesterday = new Date(now.getTime() - 2 * 86400000);
  const nextMonth = new Date(now.getTime() + 28 * 86400000);
  const oldStart = new Date(now.getTime() - 40 * 86400000);
  const oldEnd = new Date(now.getTime() - 10 * 86400000);

  const activeSub = await prisma.subscription.create({
    data: {
      customerId: cActive.cust.id,
      planId: lunchPlan.id,
      startDate: yesterday,
      endDate: nextMonth,
      amount: 1800,
      status: 'ACTIVE',
    },
  });

  await prisma.subscription.createMany({
    data: [
      {
        customerId: cExpired.cust.id,
        planId: twoMealPlan.id,
        startDate: oldStart,
        endDate: oldEnd,
        amount: 3500,
        status: 'EXPIRED',
      },
      {
        customerId: cPaused.cust.id,
        planId: twoMealPlan.id,
        startDate: yesterday,
        endDate: nextMonth,
        amount: 3500,
        status: 'PAUSED',
      },
      {
        customerId: cSkipped.cust.id,
        planId: twoMealPlan.id,
        startDate: yesterday,
        endDate: nextMonth,
        amount: 3500,
        status: 'ACTIVE',
      },
    ],
  });

  await prisma.mealRequest.create({
    data: {
      customerId: cSkipped.cust.id,
      requestType: 'MEAL_SKIP',
      mealType: 'LUNCH',
      startDate: new Date(now.getTime() - 3600000),
      endDate: new Date(now.getTime() + 3600000),
      status: 'APPROVED',
      reason: 'Out of station',
    },
  });

  // Create unpaid invoice ₹1800 for cActive
  const todayStr = getTodayIST();
  const [yr, mo] = todayStr.split('-').map(Number);
  const inv = await prisma.invoice.create({
    data: {
      invoiceNumber: `INV-QE-${suffix}`,
      customerId: cActive.cust.id,
      subscriptionId: activeSub.id,
      billingMonth: mo,
      billingYear: yr,
      periodStart: yesterday,
      periodEnd: nextMonth,
      subscriptionAmount: 1800,
      totalAmount: 1800,
      paidAmount: 0,
      balanceDue: 1800,
      status: 'PENDING',
      dueDate: nextMonth,
    },
  });

  await t.test('1. RBAC & Customer Search (name, mobile, code, masked phone, empty/404)', async () => {
    const unauth = await fetch(`${baseUrl}/api/quick-entry/search?q=Sanket`);
    assert.equal(unauth.status, 401);

    const custBlocked = await fetch(`${baseUrl}/api/quick-entry/search?q=Sanket`, {
      headers: { Authorization: `Bearer ${cActive.token}` },
    });
    assert.equal(custBlocked.status, 403);

    // Search by name
    const byName = await fetch(`${baseUrl}/api/quick-entry/search?q=${encodeURIComponent(`Sanket QE Active ${suffix}`)}`, {
      headers: { Authorization: `Bearer ${staffToken}` },
    });
    assert.equal(byName.status, 200);
    const byNameJson = await byName.json();
    assert.equal(byNameJson.data.customers.length, 1);
    assert.equal(byNameJson.data.customers[0].customerCode, cActive.cust.customerCode);
    assert.ok(byNameJson.data.customers[0].phone.includes('****'), 'Staff sees masked phone');

    // Search by mobile
    const byPhone = await fetch(`${baseUrl}/api/quick-entry/search?q=${cActive.cust.phone}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(byPhone.status, 200);
    assert.equal((await byPhone.json()).data.customers[0].id, cActive.cust.id);

    // Search by customer code
    const byCode = await fetch(`${baseUrl}/api/quick-entry/search?q=${cPaused.cust.customerCode}`, {
      headers: { Authorization: `Bearer ${staffToken}` },
    });
    assert.equal(byCode.status, 200);
    assert.equal((await byCode.json()).data.customers[0].id, cPaused.cust.id);

    // Not found -> empty list / summary 404
    const notFoundSearch = await fetch(`${baseUrl}/api/quick-entry/search?q=NO_SUCH_MEMBER_XYZ_${suffix}`, {
      headers: { Authorization: `Bearer ${staffToken}` },
    });
    assert.equal(notFoundSearch.status, 200);
    assert.equal((await notFoundSearch.json()).data.customers.length, 0);

    const missingSummary = await fetch(`${baseUrl}/api/quick-entry/customers/00000000-0000-4000-8000-000000000000`, {
      headers: { Authorization: `Bearer ${staffToken}` },
    });
    assert.equal(missingSummary.status, 404);
  });

  await t.test('2. Quick Entry Attendance: validations, skips, concurrency & real-time SSE', async () => {
    const adminSse = await openSseCollector(`${baseUrl}/api/attendance/stream`, adminToken);
    try {
      assert.ok(await adminSse.waitForEvent((e) => e.event === 'connected'));

      const markAtt = async (token, customerId, mealType) => {
        const res = await fetch(`${baseUrl}/api/quick-entry/attendance`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ customerId, mealType, date: todayStr }),
        });
        return { status: res.status, body: await res.json() };
      };

      // Invalid meal for LUNCH-only subscription
      const invalidMeal = await markAtt(staffToken, cActive.cust.id, 'DINNER');
      assert.equal(invalidMeal.status, 400);
      assert.equal(invalidMeal.body.code, 'MEAL_NOT_INCLUDED');

      // Expired subscription
      const expiredRes = await markAtt(staffToken, cExpired.cust.id, 'LUNCH');
      assert.equal(expiredRes.status, 400);
      assert.equal(expiredRes.body.code, 'SUBSCRIPTION_EXPIRED');

      // Paused subscription
      const pausedRes = await markAtt(staffToken, cPaused.cust.id, 'LUNCH');
      assert.equal(pausedRes.status, 400);
      assert.equal(pausedRes.body.code, 'SUBSCRIPTION_PAUSED');

      // Approved meal skip
      const skippedRes = await markAtt(staffToken, cSkipped.cust.id, 'LUNCH');
      assert.equal(skippedRes.status, 400);
      assert.equal(skippedRes.body.code, 'MEAL_SKIPPED');

      // Concurrent submissions for cActive LUNCH -> only one succeeds!
      const [r1, r2] = await Promise.all([
        markAtt(staffToken, cActive.cust.id, 'LUNCH'),
        markAtt(staffToken, cActive.cust.id, 'LUNCH'),
      ]);
      assert.deepEqual([r1.status, r2.status].sort(), [201, 400]);
      const failBody = r1.status === 400 ? r1.body : r2.body;
      assert.equal(failBody.code, 'ALREADY_MARKED');

      const sseEvt = await adminSse.waitForEvent(
        (e) => e.event === 'ATTENDANCE_RECORDED' && e.data.customerId === cActive.cust.id
      );
      assert.ok(sseEvt, 'Admin SSE should receive live ATTENDANCE_RECORDED from Quick Entry');

      // Summary reflects 1 LUNCH today
      const summaryRes = await fetch(`${baseUrl}/api/quick-entry/customers/${cActive.cust.id}`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const summaryJson = await summaryRes.json();
      assert.equal(summaryJson.data.todayAttendance.meals.LUNCH, true);
    } finally {
      await adminSse.close();
    }
  });

  await t.test('3. Quick Entry Payment: Cash, UPI, Bank Transfer, Staff PENDING rule, Idempotency & SSE', async () => {
    const adminSse = await openSseCollector(`${baseUrl}/api/attendance/stream`, adminToken);
    try {
      assert.ok(await adminSse.waitForEvent((e) => e.event === 'connected'));

      const postPay = async (token, payload, idempKey) => {
        const res = await fetch(`${baseUrl}/api/quick-entry/payments`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
            ...(idempKey ? { 'Idempotency-Key': idempKey } : {}),
          },
          body: JSON.stringify(payload),
        });
        return { status: res.status, body: await res.json() };
      };

      // Customer role denied
      const custPay = await postPay(cActive.token, {
        customerId: cActive.cust.id,
        amount: 500,
        paymentMethod: 'CASH',
      });
      assert.equal(custPay.status, 403);

      // Invalid amount rejected
      const badAmt = await postPay(adminToken, {
        customerId: cActive.cust.id,
        amount: -50,
        paymentMethod: 'CASH',
      });
      assert.equal(badAmt.status, 400);
      assert.equal(badAmt.body.code, 'INVALID_AMOUNT');

      // 1) Admin records ₹1000 CASH (auto-verified, reduces ₹1800 invoice balanceDue -> ₹800)
      const cashKey = `qe-cash-${suffix}`;
      const cashRes = await postPay(
        adminToken,
        {
          customerId: cActive.cust.id,
          amount: 1000,
          paymentMethod: 'CASH',
          paymentDate: todayStr,
          remarks: 'Counter cash partial',
        },
        cashKey
      );
      assert.equal(cashRes.status, 201);
      assert.equal(cashRes.body.data.payment.status, 'VERIFIED');
      assert.equal(cashRes.body.data.summary.balance.outstandingAmount, 800);
      assert.equal(cashRes.body.data.summary.balance.advanceBalance, 0);

      // Duplicate submission using same Idempotency-Key must NOT charge twice
      const dupCash = await postPay(
        adminToken,
        {
          customerId: cActive.cust.id,
          amount: 1000,
          paymentMethod: 'CASH',
          paymentDate: todayStr,
        },
        cashKey
      );
      assert.equal(dupCash.status, 200);
      assert.equal(dupCash.body.data.isIdempotent, true);
      assert.equal(dupCash.body.data.summary.balance.outstandingAmount, 800);

      // Verify SSE broadcast on payment commit
      const paySse = await adminSse.waitForEvent(
        (e) => e.event === 'PAYMENT_RECORDED' && e.data.customerId === cActive.cust.id && e.data.amount === 1000
      );
      assert.ok(paySse, 'Admin SSE should receive live PAYMENT_RECORDED');

      // 2) Admin records ₹1000 UPI -> clears remaining ₹800 invoice + credits ₹200 to advanceBalance!
      const upiRes = await postPay(adminToken, {
        customerId: cActive.cust.id,
        amount: 1000,
        paymentMethod: 'UPI',
        transactionRef: `UTR-QE-${suffix}`,
        paymentDate: todayStr,
      });
      assert.equal(upiRes.status, 201);
      assert.equal(upiRes.body.data.summary.balance.outstandingAmount, 0);
      assert.equal(upiRes.body.data.summary.balance.advanceBalance, 200);

      // 3) Admin records ₹300 BANK_TRANSFER -> credits advanceBalance -> ₹500, notes contain [Bank Transfer]
      const bankRes = await postPay(adminToken, {
        customerId: cActive.cust.id,
        amount: 300,
        paymentMethod: 'BANK_TRANSFER',
        transactionRef: `NEFT-QE-${suffix}`,
        paymentDate: todayStr,
      });
      assert.equal(bankRes.status, 201);
      assert.equal(bankRes.body.data.payment.displayMethod, 'BANK_TRANSFER');
      assert.equal(bankRes.body.data.summary.balance.advanceBalance, 500);

      // 4) Staff records ₹250 CASH -> stays PENDING (respects authorization rules, does NOT inflate balance before admin verify!)
      const staffPay = await postPay(staffToken, {
        customerId: cActive.cust.id,
        amount: 250,
        paymentMethod: 'CASH',
        remarks: 'Collected at night shift',
      });
      assert.equal(staffPay.status, 201);
      assert.equal(staffPay.body.data.payment.status, 'PENDING');
      assert.equal(staffPay.body.data.summary.balance.advanceBalance, 500);
      assert.equal(staffPay.body.data.summary.recentPayments[0].status, 'PENDING');
      assert.ok(staffPay.body.data.summary.recentPayments[0].notes.includes('Staff: Quick Entry Counter Staff'));

      // Verify Invoice status in DB is PAID
      const updatedInv = await prisma.invoice.findUnique({ where: { id: inv.id } });
      assert.equal(updatedInv.status, 'PAID');
      assert.equal(Number(updatedInv.balanceDue), 0);
    } finally {
      await adminSse.close();
    }
  });
});
