import test from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../src/config/db.js';
import {
  MAX_FUTURE_START_DAYS,
  toISTDateKey,
  addDaysToISTDateKey,
  normalizeSubscriptionDateRangeIST,
  isSubscriptionValidToday,
  isSubscriptionUpcoming,
  classifySubscriptionState,
  selectCurrentValidSubscription,
  selectUpcomingSubscription,
  doDateRangesOverlapIST,
} from '../src/utils/subscriptionValidity.js';
import { generateNextPaymentNumber } from '../src/utils/paymentIdGenerator.js';
import { buildPaymentNumber } from '../src/controllers/payment.controller.js';
import { renewSubscription } from '../src/controllers/subscription.controller.js';

test('Step 2E-1: subscription starting today in IST is valid today and ACTIVE', () => {
  const todayIST = '2026-12-15';
  const sub = {
    id: 'sub-today',
    status: 'ACTIVE',
    startDate: new Date('2026-12-15T00:00:00.000+05:30'),
    endDate: new Date('2027-01-14T23:59:59.999+05:30'),
  };

  assert.equal(isSubscriptionValidToday(sub, todayIST), true);
  assert.equal(isSubscriptionUpcoming(sub, todayIST), false);
  assert.equal(classifySubscriptionState(sub, todayIST), 'ACTIVE');
});

test('Step 2E-2: subscription starting tomorrow in IST is NOT valid today and is UPCOMING', () => {
  const todayIST = '2026-12-15';
  const sub = {
    id: 'sub-tomorrow',
    status: 'ACTIVE',
    startDate: new Date('2026-12-16T00:00:00.000+05:30'),
    endDate: new Date('2027-01-15T23:59:59.999+05:30'),
  };

  assert.equal(isSubscriptionValidToday(sub, todayIST), false);
  assert.equal(isSubscriptionUpcoming(sub, todayIST), true);
  assert.equal(classifySubscriptionState(sub, todayIST), 'UPCOMING');
});

test('Step 2E-3: subscription ending today in IST is still valid today', () => {
  const todayIST = '2026-12-15';
  const sub = {
    id: 'sub-end-today',
    status: 'ACTIVE',
    startDate: new Date('2026-11-15T00:00:00.000+05:30'),
    endDate: new Date('2026-12-15T23:59:59.999+05:30'),
  };

  assert.equal(isSubscriptionValidToday(sub, todayIST), true);
  assert.equal(classifySubscriptionState(sub, todayIST), 'ACTIVE');
});

test('Step 2E-4: subscription expired yesterday in IST is invalid and classified EXPIRED', () => {
  const todayIST = '2026-12-15';
  const sub = {
    id: 'sub-expired-yesterday',
    status: 'ACTIVE',
    startDate: new Date('2026-11-14T00:00:00.000+05:30'),
    endDate: new Date('2026-12-14T23:59:59.999+05:30'),
  };

  assert.equal(isSubscriptionValidToday(sub, todayIST), false);
  assert.equal(isSubscriptionUpcoming(sub, todayIST), false);
  assert.equal(classifySubscriptionState(sub, todayIST), 'EXPIRED');
});

test('Step 2E-5: upcoming subscription selection & >60 days future start date rejection', () => {
  const todayIST = '2026-12-15';
  const validRange = normalizeSubscriptionDateRangeIST('2026-12-20', 30, todayIST);
  assert.equal(validRange.valid, true);
  assert.equal(validRange.isFutureStart, true);
  assert.equal(validRange.startKey, '2026-12-20');
  assert.equal(validRange.endKey, '2027-01-19');

  const tooFarDate = addDaysToISTDateKey(todayIST, MAX_FUTURE_START_DAYS + 1);
  const rejected = normalizeSubscriptionDateRangeIST(tooFarDate, 30, todayIST);
  assert.equal(rejected.valid, false);
  assert.match(rejected.error, /60 days/i);

  const subs = [
    {
      id: 'sub-future-2',
      status: 'ACTIVE',
      startDate: new Date('2027-01-20T00:00:00.000+05:30'),
      endDate: new Date('2027-02-19T23:59:59.999+05:30'),
    },
    {
      id: 'sub-future-1',
      status: 'ACTIVE',
      startDate: new Date('2026-12-20T00:00:00.000+05:30'),
      endDate: new Date('2027-01-19T23:59:59.999+05:30'),
    },
  ];
  assert.equal(selectCurrentValidSubscription(subs, todayIST), null);
  assert.equal(selectUpcomingSubscription(subs, todayIST)?.id, 'sub-future-1');
});

test('Step 2E-6: renewSubscription keeps currently valid subscription ACTIVE while queuing next period', async () => {
  const todayIST = toISTDateKey(new Date());
  const oldEndKey = addDaysToISTDateKey(todayIST, 5);
  const oldSub = {
    id: 'sub-current',
    customerId: 'cust-047',
    planId: 'plan-2meal',
    status: 'ACTIVE',
    startDate: new Date(`${addDaysToISTDateKey(todayIST, -25)}T00:00:00.000+05:30`),
    endDate: new Date(`${oldEndKey}T23:59:59.999+05:30`),
    plan: {
      id: 'plan-2meal',
      code: 'M-FULL-2MEAL',
      name: '2 Time Meal Plan',
      durationDays: 30,
      price: 3500,
      includedMeals: ['LUNCH', 'DINNER'],
      isActive: true,
    },
    customer: { id: 'cust-047', name: 'Deva pund', phone: '9876543210', customerCode: 'BMW-2026-047' },
  };

  let expiredUpdates = 0;
  let createdSubPayload = null;

  const origFindUnique = prisma.subscription.findUnique;
  const origTransaction = prisma.$transaction;
  const origAuditCreate = prisma.auditLog.create;

  prisma.subscription.findUnique = async () => oldSub;
  prisma.auditLog.create = async () => ({ id: 'audit-1' });
  prisma.$transaction = async (fn) => {
    const tx = {
      subscription: {
        findMany: async () => [oldSub],
        update: async () => {
          expiredUpdates += 1;
          return oldSub;
        },
        create: async ({ data }) => {
          createdSubPayload = data;
          return { id: 'sub-renewed', ...data, plan: oldSub.plan };
        },
      },
      customer: {
        findUnique: async () => ({ customerCode: 'BMW-2026-047' }),
        update: async () => ({ id: 'cust-047', status: 'ACTIVE' }),
      },
      invoice: {
        findUnique: async () => null,
        create: async ({ data }) => ({ id: 'inv-1', ...data }),
      },
      payment: {
        findMany: async () => [],
        create: async ({ data }) => ({ id: 'pay-1', ...data }),
      },
    };
    return fn(tx);
  };

  let statusCode = 200;
  let jsonBody = null;
  const res = {
    status(code) {
      statusCode = code;
      return this;
    },
    json(body) {
      jsonBody = body;
      return this;
    },
  };

  try {
    await renewSubscription(
      {
        params: { id: 'sub-current' },
        body: { paymentMethod: 'CASH' },
        user: { id: 'admin-1' },
        ip: '127.0.0.1',
        headers: {},
      },
      res,
      (err) => {
        throw err;
      }
    );
  } finally {
    prisma.subscription.findUnique = origFindUnique;
    prisma.$transaction = origTransaction;
    prisma.auditLog.create = origAuditCreate;
  }

  assert.equal(statusCode, 200);
  assert.equal(expiredUpdates, 0, 'Current still-valid subscription must NOT be expired prematurely');
  assert.ok(createdSubPayload, 'New renewed subscription must be created');
  assert.equal(toISTDateKey(createdSubPayload.startDate), addDaysToISTDateKey(oldEndKey, 1));
  assert.equal(
    doDateRangesOverlapIST(oldSub.startDate, oldSub.endDate, createdSubPayload.startDate, createdSubPayload.endDate),
    false
  );
  assert.ok(jsonBody?.success);
});

test('Step 2E-7: IST midnight boundary (23:30 IST vs 00:30 IST) maps to exact IST calendar day', () => {
  // 2026-12-15 23:30 IST == 2026-12-15T18:00:00.000Z
  const beforeMidnightIST = new Date('2026-12-15T18:00:00.000Z');
  // 2026-12-16 00:30 IST == 2026-12-15T19:00:00.000Z
  const afterMidnightIST = new Date('2026-12-15T19:00:00.000Z');

  assert.equal(toISTDateKey(beforeMidnightIST), '2026-12-15');
  assert.equal(toISTDateKey(afterMidnightIST), '2026-12-16');

  const sub = {
    id: 'sub-midnight',
    status: 'ACTIVE',
    startDate: new Date('2026-11-16T00:00:00.000+05:30'),
    endDate: new Date('2026-12-15T23:59:59.999+05:30'),
  };
  assert.equal(isSubscriptionValidToday(sub, toISTDateKey(beforeMidnightIST)), true);
  assert.equal(isSubscriptionValidToday(sub, toISTDateKey(afterMidnightIST)), false);
});

test('Step 2E-8: canonical payment ID format PAY-<YYYY>-<customerNo>-<000001>', async () => {
  const mockTx = {
    customer: {
      findUnique: async () => ({ customerCode: 'BMW-2026-047' }),
    },
    payment: {
      findMany: async () => [],
    },
  };

  const paymentNumber = await buildPaymentNumber(mockTx, 0, {
    customerId: 'cust-047',
    year: 2026,
  });
  assert.equal(paymentNumber, 'PAY-2026-047-000001');
  assert.match(paymentNumber, /^PAY-\d{4}-\d{3,5}-\d{6}$/);
});

test('Step 2E-9: duplicate payment ID prevention increments sequence cleanly on collision retry', async () => {
  const mockTx = {
    customer: {
      findUnique: async () => ({ customerCode: 'BMW-2026-047' }),
    },
    payment: {
      findMany: async () => [
        { paymentNumber: 'PAY-2026-047-000001' },
        { paymentNumber: 'PAY-2026-047-000002' },
      ],
    },
  };

  const firstAttempt = await generateNextPaymentNumber(mockTx, {
    customerId: 'cust-047',
    year: 2026,
    retryOffset: 0,
  });
  const retryAttempt = await generateNextPaymentNumber(mockTx, {
    customerId: 'cust-047',
    year: 2026,
    retryOffset: 1,
  });

  assert.equal(firstAttempt, 'PAY-2026-047-000003');
  assert.equal(retryAttempt, 'PAY-2026-047-000004');
  assert.notEqual(firstAttempt, retryAttempt);
});
