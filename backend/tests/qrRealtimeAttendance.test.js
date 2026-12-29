import test from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import app from '../src/app.js';
import prisma from '../src/config/db.js';
import { generateToken } from '../src/utils/tokens.js';
import { issueSignedCustomerQrToken } from '../src/utils/qrToken.js';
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

test('Real-Time Signed QR Attendance: Security, Subscriptions, Concurrency & Role-Scoped SSE', async (t) => {
  const suffix = Date.now();
  const pwHash = await bcrypt.hash('TestPass@123', 10);

  const adminUser = await prisma.user.create({
    data: {
      email: `rt_admin_${suffix}@test.local`,
      passwordHash: pwHash,
      role: 'ADMIN',
      isActive: true,
    },
  });
  createdUserIds.push(adminUser.id);

  const staffUser = await prisma.user.create({
    data: {
      email: `rt_staff_${suffix}@test.local`,
      passwordHash: pwHash,
      role: 'STAFF',
      isActive: true,
      staff: {
        create: {
          staffCode: `RT-STAFF-${suffix}`,
          name: 'Realtime Counter Staff',
          phone: `9555${String(suffix).slice(-6)}`,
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
      name: `Lunch Only RT ${suffix}`,
      code: `RT-LUNCH-${suffix}`,
      durationDays: 30,
      price: 1800,
      includedMeals: ['LUNCH'],
    },
  });
  const dinnerPlan = await prisma.subscriptionPlan.create({
    data: {
      name: `Dinner Only RT ${suffix}`,
      code: `RT-DINNER-${suffix}`,
      durationDays: 30,
      price: 1800,
      includedMeals: ['DINNER'],
    },
  });
  createdPlanIds.push(lunchPlan.id, dinnerPlan.id);

  const makeCustomer = async (label, phoneTail) => {
    const user = await prisma.user.create({
      data: {
        email: `rt_${label}_${suffix}@test.local`,
        passwordHash: pwHash,
        role: 'CUSTOMER',
        isActive: true,
      },
    });
    createdUserIds.push(user.id);
    const cust = await prisma.customer.create({
      data: {
        userId: user.id,
        customerCode: `BMW-RT-${label.toUpperCase()}-${String(suffix).slice(-4)}`,
        name: `RT Customer ${label}`,
        phone: `944${phoneTail}${String(suffix).slice(-5)}`,
        qrToken: `bmw_qr_rt_${label}_${suffix}`,
        status: 'ACTIVE',
      },
    });
    createdCustomerIds.push(cust.id);
    return { user, cust, token: generateToken({ userId: user.id, role: 'CUSTOMER' }) };
  };

  const custA = await makeCustomer('A', '10');
  const custB = await makeCustomer('B', '20');
  const custPaused = await makeCustomer('P', '30');
  const custPending = await makeCustomer('W', '40');
  const custCancelled = await makeCustomer('C', '50');
  const custNone = await makeCustomer('N', '60');

  const now = new Date();
  const nextMonth = new Date(now.getTime() + 30 * 86400000);
  const yesterday = new Date(now.getTime() - 2 * 86400000);

  // Cust A: Two active subscriptions (Lunch + Dinner) -> proves multi-subscription handling!
  await prisma.subscription.createMany({
    data: [
      {
        customerId: custA.cust.id,
        planId: lunchPlan.id,
        startDate: yesterday,
        endDate: nextMonth,
        amount: 1800,
        status: 'ACTIVE',
      },
      {
        customerId: custA.cust.id,
        planId: dinnerPlan.id,
        startDate: yesterday,
        endDate: nextMonth,
        amount: 1800,
        status: 'ACTIVE',
      },
      {
        customerId: custB.cust.id,
        planId: lunchPlan.id,
        startDate: yesterday,
        endDate: nextMonth,
        amount: 1800,
        status: 'ACTIVE',
      },
      {
        customerId: custPaused.cust.id,
        planId: lunchPlan.id,
        startDate: yesterday,
        endDate: nextMonth,
        amount: 1800,
        status: 'PAUSED',
      },
      {
        customerId: custPending.cust.id,
        planId: lunchPlan.id,
        startDate: yesterday,
        endDate: nextMonth,
        amount: 1800,
        status: 'PENDING',
      },
      {
        customerId: custCancelled.cust.id,
        planId: lunchPlan.id,
        startDate: yesterday,
        endDate: nextMonth,
        amount: 1800,
        status: 'CANCELLED',
      },
    ],
  });

  await t.test('1. Signed dynamic QR pass endpoint emits PII-free token & validates HMAC/expiry/revocation', async () => {
    const passRes = await fetch(`${baseUrl}/api/customers/qr-pass`, {
      headers: { Authorization: `Bearer ${custA.token}` },
    });
    assert.equal(passRes.status, 200);
    const passJson = await passRes.json();
    const signedToken = passJson.data.signedQrToken;
    assert.ok(signedToken.startsWith('bmw_sqr_'));

    const payloadJson = JSON.parse(
      Buffer.from(signedToken.slice('bmw_sqr_'.length).split('.')[0], 'base64url').toString('utf8')
    );
    assert.equal(payloadJson.cid, custA.cust.id);
    assert.equal(payloadJson.phone, undefined);
    assert.equal(payloadJson.password, undefined);

    // Tampered token must reject
    const tampered = `${signedToken.slice(0, -1)}${signedToken.endsWith('a') ? 'b' : 'a'}`;
    const tamperedRes = await fetch(`${baseUrl}/api/attendance/scan-customer-qr`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${staffToken}` },
      body: JSON.stringify({ qrToken: tampered, mealType: 'LUNCH' }),
    });
    assert.equal(tamperedRes.status, 400);
    const tamperedBody = await tamperedRes.json();
    assert.equal(tamperedBody.code, 'TAMPERED_QR');

    // Expired signed token must reject
    const expiredObj = issueSignedCustomerQrToken(custA.cust, 60, {
      nowSec: Math.floor(Date.now() / 1000) - 300,
      expSec: Math.floor(Date.now() / 1000) - 120,
    });
    const expiredRes = await fetch(`${baseUrl}/api/attendance/scan-customer-qr`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${staffToken}` },
      body: JSON.stringify({ qrToken: expiredObj.token, mealType: 'LUNCH' }),
    });
    assert.equal(expiredRes.status, 400);
    const expiredBody = await expiredRes.json();
    assert.equal(expiredBody.code, 'EXPIRED_QR');

    // Regenerate QR -> old signed token immediately revoked
    const regenRes = await fetch(`${baseUrl}/api/customers/${custA.cust.id}/regenerate-qr`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(regenRes.status, 200);
    const revokedRes = await fetch(`${baseUrl}/api/attendance/scan-customer-qr`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${staffToken}` },
      body: JSON.stringify({ qrToken: signedToken, mealType: 'LUNCH' }),
    });
    assert.equal(revokedRes.status, 400);
    const revokedBody = await revokedRes.json();
    assert.equal(revokedBody.code, 'REVOKED_QR');
  });

  await t.test('2. QR scan marks attendance for active customers regardless of subscription status (Pay Per Meal fallback)', async () => {
    const scanWith = async (token, mealType) => {
      const r = await fetch(`${baseUrl}/api/attendance/scan-customer-qr`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${staffToken}` },
        body: JSON.stringify({ qrToken: token, mealType }),
      });
      return { status: r.status, body: await r.json() };
    };

    const paused = await scanWith(custPaused.cust.qrToken, 'LUNCH');
    assert.equal(paused.status, 200);
    assert.equal(paused.body.data?.planName, 'Pay Per Meal');

    const pending = await scanWith(custPending.cust.qrToken, 'LUNCH');
    assert.equal(pending.status, 200);
    assert.equal(pending.body.data?.planName, 'Pay Per Meal');

    const cancelled = await scanWith(custCancelled.cust.qrToken, 'LUNCH');
    assert.equal(cancelled.status, 200);
    assert.equal(cancelled.body.data?.planName, 'Pay Per Meal');

    const none = await scanWith(custNone.cust.qrToken, 'LUNCH');
    assert.equal(none.status, 200);
    assert.equal(none.body.data?.planName, 'Pay Per Meal');

    const wrongMeal = await scanWith(custB.cust.qrToken, 'DINNER');
    assert.equal(wrongMeal.status, 200);
    assert.equal(wrongMeal.body.data?.planName, 'Pay Per Meal');
  });

  await t.test('3. Multi-session SSE delivery (Admin + Owner-scoped Customer) & DB persistence + Simultaneous dedupe', async () => {
    const unauthStream = await fetch(`${baseUrl}/api/attendance/stream`);
    assert.equal(unauthStream.status, 401);

    const adminSse = await openSseCollector(`${baseUrl}/api/attendance/stream`, adminToken);
    const custASse = await openSseCollector(`${baseUrl}/api/attendance/stream`, custA.token);
    const custBSse = await openSseCollector(`${baseUrl}/api/attendance/stream`, custB.token);

    try {
      assert.ok(await adminSse.waitForEvent((e) => e.event === 'connected'));
      assert.ok(await custASse.waitForEvent((e) => e.event === 'connected'));
      assert.ok(await custBSse.waitForEvent((e) => e.event === 'connected'));

      // Fetch fresh signed QR pass for Customer A after regeneration
      const freshPassRes = await fetch(`${baseUrl}/api/customers/qr-pass`, {
        headers: { Authorization: `Bearer ${custA.token}` },
      });
      const freshSignedQr = (await freshPassRes.json()).data.signedQrToken;

      // Scan Customer A for LUNCH via signed QR
      const scanRes = await fetch(`${baseUrl}/api/attendance/scan-customer-qr`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${staffToken}` },
        body: JSON.stringify({ qrToken: freshSignedQr, mealType: 'LUNCH' }),
      });
      assert.equal(scanRes.status, 200);

      // Both Admin and Customer A receive ATTENDANCE_RECORDED within 2s
      const adminEvt = await adminSse.waitForEvent(
        (e) => e.event === 'ATTENDANCE_RECORDED' && e.data.customerId === custA.cust.id && e.data.mealType === 'LUNCH'
      );
      const custAEvt = await custASse.waitForEvent(
        (e) => e.event === 'ATTENDANCE_RECORDED' && e.data.customerId === custA.cust.id && e.data.mealType === 'LUNCH'
      );
      assert.ok(adminEvt, 'Admin SSE stream should receive live ATTENDANCE_RECORDED');
      assert.ok(custAEvt, 'Customer A SSE stream should receive own ATTENDANCE_RECORDED');

      // Customer B must NEVER receive Customer A's attendance event
      await new Promise((r) => setTimeout(r, 150));
      const leakedToB = custBSse.events.find((e) => e.data?.customerId === custA.cust.id);
      assert.equal(leakedToB, undefined, 'Customer B must not receive Customer A SSE events');

      // Manual fallback lookup mark for Cust B via { customerId, mealType: 'LUNCH' }
      const manualLookupRes = await fetch(`${baseUrl}/api/attendance/scan-customer-qr`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${staffToken}` },
        body: JSON.stringify({ customerId: custB.cust.id, mealType: 'LUNCH' }),
      });
      assert.equal(manualLookupRes.status, 200);

      // Simultaneous DINNER scans for Cust A (uses Cust A's second active subscription): only ONE succeeds!
      const [sim1, sim2] = await Promise.all([
        fetch(`${baseUrl}/api/attendance/scan-customer-qr`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${staffToken}` },
          body: JSON.stringify({ qrToken: freshSignedQr, mealType: 'DINNER' }),
        }),
        fetch(`${baseUrl}/api/attendance/scan-customer-qr`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${staffToken}` },
          body: JSON.stringify({ qrToken: freshSignedQr, mealType: 'DINNER' }),
        }),
      ]);

      const codes = [sim1.status, sim2.status].sort();
      assert.deepEqual(codes, [200, 400]);

      const failedBody = sim1.status === 400 ? await sim1.json() : await sim2.json();
      assert.equal(failedBody.code, 'ALREADY_MARKED');

      // Confirm committed persistence in PostgreSQL
      const todayKey = getTodayIST();
      const dbRows = await prisma.attendance.findMany({
        where: { customerId: custA.cust.id, date: todayKey },
      });
      assert.equal(dbRows.length, 2); // Exactly 1 LUNCH + 1 DINNER
    } finally {
      await Promise.all([adminSse.close(), custASse.close(), custBSse.close()]);
    }
  });
});
