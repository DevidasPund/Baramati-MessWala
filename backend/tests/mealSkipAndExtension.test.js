import test from 'node:test';
import assert from 'node:assert/strict';

import {
  MONTHLY_EXTENSION_LIMIT,
  submitMealSkipRequest,
  reviewMealSkipRequest,
  getCustomerMealSkipOverview,
  isRebateEligibleMealSkip,
  MealSkipError,
} from '../src/services/mealSkipService.js';
import { calculateCustomerBalance } from '../src/services/billingCalculator.js';
import { buildMonthCalendarDays } from '../src/utils/attendanceCalendar.js';
import { authorize } from '../src/middleware/auth.js';

const LUNCH_ONLY_PLAN = {
  id: 'plan-1',
  code: 'M-LUNCH-ONLY',
  name: '1 Time Meal Plan',
  includedMeals: ['LUNCH'],
  durationDays: 30,
  price: 1800,
};

const TWO_MEAL_PLAN = {
  id: 'plan-2',
  code: 'M-FULL-2MEAL',
  name: '2 Time Meal Plan',
  includedMeals: ['LUNCH', 'DINNER'],
  durationDays: 30,
  price: 3500,
};

function createMealSkipMockDb({
  customerOverrides = {},
  subscriptionOverrides = {},
  plan = TWO_MEAL_PLAN,
  attendances = [],
  dabbas = [],
  mealRequests = [],
  extraMeals = [],
  payments = [],
  invoices = [],
} = {}) {
  const defaultCustomer = {
    id: 'cust-1',
    userId: 'user-1',
    customerCode: 'BMW-2026-001',
    name: 'राहुल पाटील',
    phone: '9876543210',
    status: 'ACTIVE',
    advanceBalance: 0,
    user: { id: 'user-1', isActive: true, role: 'CUSTOMER' },
    ...customerOverrides,
  };

  const defaultSub = {
    id: 'sub-1',
    customerId: defaultCustomer.id,
    planId: plan.id,
    plan,
    startDate: new Date('2026-12-01T00:00:00.000+05:30'),
    endDate: new Date('2026-12-30T23:59:59.000+05:30'),
    amount: plan.price,
    status: 'ACTIVE',
    notes: '',
    createdAt: new Date('2026-12-01T00:00:00.000+05:30'),
    ...subscriptionOverrides,
  };

  const state = {
    customers: [defaultCustomer],
    subscriptions: subscriptionOverrides === null ? [] : [defaultSub],
    attendances: attendances.map((a) => ({ ...a })),
    dabbas: dabbas.map((d) => ({ ...d })),
    mealRequests: mealRequests.map((m) => ({ ...m })),
    extraMeals: extraMeals.map((e) => ({ ...e })),
    payments: payments.map((p) => ({ ...p })),
    invoices: invoices.map((i) => ({ ...i })),
    auditLogs: [],
    seq: 1,
    advisoryLocksCalled: 0,
  };

  const db = {
    $transaction: async (fn) => fn(db),
    $queryRaw: async (strings) => {
      const sql = Array.isArray(strings) ? strings.join(' ') : String(strings);
      if (sql.includes('pg_advisory_xact_lock')) {
        state.advisoryLocksCalled++;
      }
      return [];
    },
    customer: {
      findUnique: async ({ where }) => {
        const cust = state.customers.find((c) => c.id === where.id);
        if (!cust) return null;
        return {
          ...cust,
          subscriptions: state.subscriptions
            .filter((s) => s.customerId === cust.id)
            .map((s) => ({ ...s })),
        };
      },
    },
    subscription: {
      findFirst: async ({ where } = {}) => {
        return (
          state.subscriptions.find(
            (s) =>
              (!where?.customerId || s.customerId === where.customerId) &&
              (!where?.status || s.status === where.status)
          ) || null
        );
      },
      update: async ({ where, data }) => {
        const idx = state.subscriptions.findIndex((s) => s.id === where.id);
        if (idx === -1) return null;
        state.subscriptions[idx] = { ...state.subscriptions[idx], ...data };
        return { ...state.subscriptions[idx] };
      },
    },
    attendance: {
      findFirst: async ({ where }) =>
        state.attendances.find(
          (a) =>
            a.customerId === where.customerId &&
            a.date === where.date &&
            a.mealType === where.mealType
        ) || null,
      findMany: async ({ where } = {}) =>
        state.attendances.filter(
          (a) =>
            (!where?.customerId || a.customerId === where.customerId) &&
            (!where?.date || a.date === where.date)
        ),
    },
    dailyDabba: {
      findFirst: async ({ where }) =>
        state.dabbas.find(
          (d) =>
            d.customerId === where.customerId &&
            d.date === where.date &&
            d.mealType === where.mealType &&
            (!where.status || d.status === where.status)
        ) || null,
      findMany: async ({ where } = {}) =>
        state.dabbas.filter(
          (d) =>
            (!where?.customerId || d.customerId === where.customerId) &&
            (!where?.date || d.date === where.date) &&
            (!where?.status || d.status === where.status)
        ),
    },
    mealRequest: {
      findUnique: async ({ where }) => {
        const found = state.mealRequests.find((m) => m.id === where.id);
        if (!found) return null;
        const cust = state.customers.find((c) => c.id === found.customerId) || null;
        return { ...found, customer: cust };
      },
      findMany: async ({ where } = {}) => {
        return state.mealRequests
          .filter((m) => {
            if (where?.customerId && m.customerId !== where.customerId) return false;
            if (where?.requestType && m.requestType !== where.requestType) return false;
            if (typeof where?.status === 'string' && m.status !== where.status) return false;
            if (where?.status?.in && !where.status.in.includes(m.status)) return false;
            if (where?.startDate?.lte && new Date(m.startDate) > new Date(where.startDate.lte)) {
              return false;
            }
            if (where?.endDate?.gte && new Date(m.endDate || m.startDate) < new Date(where.endDate.gte)) {
              return false;
            }
            return true;
          })
          .map((m) => ({ ...m }));
      },
      create: async ({ data }) => {
        const cust = state.customers.find((c) => c.id === data.customerId) || null;
        const row = {
          id: `mr-${state.seq++}`,
          createdAt: new Date(),
          updatedAt: new Date(),
          ...data,
        };
        state.mealRequests.push(row);
        return { ...row, customer: cust };
      },
      update: async ({ where, data }) => {
        const idx = state.mealRequests.findIndex((m) => m.id === where.id);
        if (idx === -1) return null;
        state.mealRequests[idx] = {
          ...state.mealRequests[idx],
          ...data,
          updatedAt: new Date(),
        };
        const cust = state.customers.find((c) => c.id === state.mealRequests[idx].customerId) || null;
        return { ...state.mealRequests[idx], customer: cust };
      },
    },
    extraMeal: {
      findMany: async () => [...state.extraMeals],
    },
    payment: {
      findMany: async () => [...state.payments],
    },
    invoice: {
      findMany: async () => [...state.invoices],
    },
    businessSettings: {
      findFirst: async () => null,
    },
    auditLog: {
      create: async ({ data }) => {
        const log = { id: `audit-${state.seq++}`, createdAt: new Date(), ...data };
        state.auditLogs.push(log);
        return log;
      },
    },
  };

  return { db, state };
}

const DEFAULT_CONFIG = {
  lunchCutoffTime: '10:00',
  dinnerCutoffTime: '17:00',
  lunchStartTime: '12:00',
  dinnerStartTime: '19:30',
  defaultPerMealRate: 70,
};

test('Case 1: Lunch-only plan extends Subscription.endDate by 1 day on eligible Lunch skip and rejects Dinner', async () => {
  const { db, state } = createMealSkipMockDb({ plan: LUNCH_ONLY_PLAN });
  const morningIST = new Date('2026-12-15T09:00:00+05:30');

  const res = await submitMealSkipRequest({
    db,
    customerId: 'cust-1',
    actorUserId: 'user-1',
    mealType: 'LUNCH',
    targetDate: '2026-12-15',
    referenceNow: morningIST,
    configOverride: DEFAULT_CONFIG,
  });

  assert.equal(res.statusCode, 200);
  assert.equal(res.request.status, 'APPROVED');
  assert.equal(res.extension.daysExtended, 1);
  assert.equal(res.extension.subscriptionEndDate, '2026-12-31');
  assert.equal(res.extension.extensionsUsedThisMonth, 1);
  assert.ok(state.advisoryLocksCalled >= 1);
  assert.ok(state.auditLogs.some((a) => a.action === 'EXTEND_SUBSCRIPTION_BY_MEAL_SKIP'));

  await assert.rejects(
    () =>
      submitMealSkipRequest({
        db,
        customerId: 'cust-1',
        actorUserId: 'user-1',
        mealType: 'DINNER',
        targetDate: '2026-12-15',
        referenceNow: morningIST,
        configOverride: DEFAULT_CONFIG,
      }),
    (err) => err instanceof MealSkipError && err.extra.code === 'MEAL_NOT_INCLUDED'
  );
});

test('Cases 2-5: Two-meal plan gives 0d for single meal, +1d for both meals same date, and 0d across different dates', async () => {
  const { db, state } = createMealSkipMockDb({ plan: TWO_MEAL_PLAN });

  // Case 2: Lunch only on 2026-12-15 -> 0 days
  const lunchDay1 = await submitMealSkipRequest({
    db,
    customerId: 'cust-1',
    actorUserId: 'user-1',
    mealType: 'LUNCH',
    targetDate: '2026-12-15',
    referenceNow: new Date('2026-12-15T09:00:00+05:30'),
    configOverride: DEFAULT_CONFIG,
  });
  assert.equal(lunchDay1.extension.daysExtended, 0);
  assert.equal(lunchDay1.extension.subscriptionEndDate, '2026-12-30');

  // Case 5: Dinner only on a DIFFERENT date (2026-12-16) -> must NOT combine -> still 0 days
  const dinnerDay2 = await submitMealSkipRequest({
    db,
    customerId: 'cust-1',
    actorUserId: 'user-1',
    mealType: 'DINNER',
    targetDate: '2026-12-16',
    referenceNow: new Date('2026-12-16T15:00:00+05:30'),
    configOverride: DEFAULT_CONFIG,
  });
  assert.equal(dinnerDay2.extension.daysExtended, 0);
  assert.equal(dinnerDay2.extension.subscriptionEndDate, '2026-12-30');

  // Case 3 & 4: Now skip Dinner on 2026-12-15 (completes both meals on 2026-12-15) -> +1 day
  const dinnerDay1 = await submitMealSkipRequest({
    db,
    customerId: 'cust-1',
    actorUserId: 'user-1',
    mealType: 'DINNER',
    targetDate: '2026-12-15',
    referenceNow: new Date('2026-12-15T15:00:00+05:30'),
    configOverride: DEFAULT_CONFIG,
  });
  assert.equal(dinnerDay1.extension.daysExtended, 1);
  assert.equal(dinnerDay1.extension.subscriptionEndDate, '2026-12-31');
  assert.equal(state.subscriptions[0].endDate.toISOString(), new Date('2026-12-31T23:59:59.000+05:30').toISOString());
});

test('Case 3 explicit: Dinner-only skip on Two-Meal Plan does not extend subscription', async () => {
  const { db } = createMealSkipMockDb({ plan: TWO_MEAL_PLAN });
  const dinnerOnly = await submitMealSkipRequest({
    db,
    customerId: 'cust-1',
    actorUserId: 'user-1',
    mealType: 'DINNER',
    targetDate: '2026-12-15',
    referenceNow: new Date('2026-12-15T15:00:00+05:30'),
    configOverride: DEFAULT_CONFIG,
  });
  assert.equal(dinnerOnly.extension.daysExtended, 0);
  assert.equal(dinnerOnly.extension.subscriptionEndDate, '2026-12-30');
});

test('Cases 6-7: Duplicate request rejected (409) & concurrent Lunch+Dinner serialize to exactly 1 extension day', async () => {
  const { db } = createMealSkipMockDb({ plan: TWO_MEAL_PLAN });
  const morning = new Date('2026-12-15T08:30:00+05:30');

  // Concurrent Lunch + Dinner submission for same date
  const [rLunch, rDinner] = await Promise.all([
    submitMealSkipRequest({
      db,
      customerId: 'cust-1',
      actorUserId: 'user-1',
      mealType: 'LUNCH',
      targetDate: '2026-12-15',
      referenceNow: morning,
      configOverride: DEFAULT_CONFIG,
    }),
    submitMealSkipRequest({
      db,
      customerId: 'cust-1',
      actorUserId: 'user-1',
      mealType: 'DINNER',
      targetDate: '2026-12-15',
      referenceNow: morning,
      configOverride: DEFAULT_CONFIG,
    }),
  ]);

  const totalDaysExtended = rLunch.extension.daysExtended + rDinner.extension.daysExtended;
  assert.equal(totalDaysExtended, 1, 'Concurrent Lunch & Dinner must yield exactly 1 extension day total');
  assert.equal(rDinner.extension.subscriptionEndDate, '2026-12-31');

  // Duplicate Lunch request rejected cleanly with 409
  await assert.rejects(
    () =>
      submitMealSkipRequest({
        db,
        customerId: 'cust-1',
        actorUserId: 'user-1',
        mealType: 'LUNCH',
        targetDate: '2026-12-15',
        referenceNow: morning,
        configOverride: DEFAULT_CONFIG,
      }),
    (err) => err instanceof MealSkipError && err.statusCode === 409 && err.extra.code === 'DUPLICATE_MEAL_SKIP'
  );
});

test('Cases 8-9: Monthly cap permits first 4 extension days; 5th day records skip with 0 extension & 0 rebate', async () => {
  const { db, state } = createMealSkipMockDb({ plan: LUNCH_ONLY_PLAN });

  for (let i = 1; i <= 4; i++) {
    const dayStr = `2026-12-1${i}`;
    const res = await submitMealSkipRequest({
      db,
      customerId: 'cust-1',
      actorUserId: 'user-1',
      mealType: 'LUNCH',
      targetDate: dayStr,
      referenceNow: new Date(`${dayStr}T09:00:00+05:30`),
      configOverride: DEFAULT_CONFIG,
    });
    assert.equal(res.extension.daysExtended, 1);
    assert.equal(res.extension.extensionsUsedThisMonth, i);
    assert.equal(res.extension.monthlyLimitReached, false);
  }

  // End date extended 30 Dec -> 03 Jan (4 days total)
  assert.equal(
    state.subscriptions[0].endDate.toISOString(),
    new Date('2027-01-03T23:59:59.000+05:30').toISOString()
  );

  // 5th eligible day in December -> allowed as skip, 0 extension days, monthlyLimitReached: true, NO rebate
  const fifth = await submitMealSkipRequest({
    db,
    customerId: 'cust-1',
    actorUserId: 'user-1',
    mealType: 'LUNCH',
    targetDate: '2026-12-15',
    referenceNow: new Date('2026-12-15T09:00:00+05:30'),
    configOverride: DEFAULT_CONFIG,
  });
  assert.equal(fifth.request.status, 'APPROVED');
  assert.equal(fifth.extension.daysExtended, 0);
  assert.equal(fifth.extension.monthlyLimitReached, true);
  assert.equal(fifth.extension.extensionsUsedThisMonth, MONTHLY_EXTENSION_LIMIT);
  assert.equal(fifth.extension.subscriptionEndDate, '2027-01-03');
  assert.equal(isRebateEligibleMealSkip(fifth.request), false);
});

test('Cases 10-12: Cutoff enforcement (10:00 AM Lunch, 05:00 PM Dinner IST) and future 24h notice validation', async () => {
  const { db } = createMealSkipMockDb({ plan: TWO_MEAL_PLAN });

  // Case 10: Lunch at 10:00 AM IST exact -> rejected
  await assert.rejects(
    () =>
      submitMealSkipRequest({
        db,
        customerId: 'cust-1',
        actorUserId: 'user-1',
        mealType: 'LUNCH',
        targetDate: '2026-12-15',
        referenceNow: new Date('2026-12-15T10:00:00+05:30'),
        configOverride: DEFAULT_CONFIG,
      }),
    (err) => err instanceof MealSkipError && err.extra.code === 'CUTOFF_PASSED'
  );

  // Case 11: Dinner at 17:00 IST exact -> rejected
  await assert.rejects(
    () =>
      submitMealSkipRequest({
        db,
        customerId: 'cust-1',
        actorUserId: 'user-1',
        mealType: 'DINNER',
        targetDate: '2026-12-15',
        referenceNow: new Date('2026-12-15T17:00:00+05:30'),
        configOverride: DEFAULT_CONFIG,
      }),
    (err) => err instanceof MealSkipError && err.extra.code === 'CUTOFF_PASSED'
  );

  // Case 12: Future Lunch tomorrow (2026-12-16 12:00 IST) requested at 2026-12-15 13:00 IST -> 23h (< 24h) -> rejected
  await assert.rejects(
    () =>
      submitMealSkipRequest({
        db,
        customerId: 'cust-1',
        actorUserId: 'user-1',
        mealType: 'LUNCH',
        targetDate: '2026-12-16',
        referenceNow: new Date('2026-12-15T13:00:00+05:30'),
        configOverride: DEFAULT_CONFIG,
      }),
    (err) => err instanceof MealSkipError && err.extra.code === 'NOTICE_PERIOD_INSUFFICIENT'
  );
});

test('Cases 13, 14 & 20: Future PENDING request, rejection leaves endDate untouched, repeated admin approval is idempotent', async () => {
  const { db, state } = createMealSkipMockDb({ plan: LUNCH_ONLY_PLAN });

  // Case 13: Future Lunch >= 24h ahead stays PENDING, endDate untouched
  const pendingRes = await submitMealSkipRequest({
    db,
    customerId: 'cust-1',
    actorUserId: 'user-1',
    mealType: 'LUNCH',
    targetDate: '2026-12-20',
    referenceNow: new Date('2026-12-15T11:00:00+05:30'),
    configOverride: DEFAULT_CONFIG,
  });
  assert.equal(pendingRes.statusCode, 201);
  assert.equal(pendingRes.request.status, 'PENDING');
  assert.equal(pendingRes.extension.daysExtended, 0);
  assert.equal(pendingRes.extension.subscriptionEndDate, '2026-12-30');

  // Admin approves -> extends +1 day to 2026-12-31
  const firstApprove = await reviewMealSkipRequest({
    db,
    requestId: pendingRes.request.id,
    status: 'APPROVED',
    adminUserId: 'admin-1',
    adminNotes: 'Approved by owner',
    referenceNow: new Date('2026-12-18T10:00:00+05:30'),
  });
  assert.equal(firstApprove.alreadyProcessed, false);
  assert.equal(firstApprove.extension.daysExtended, 1);
  assert.equal(firstApprove.extension.subscriptionEndDate, '2026-12-31');

  // Case 20: Repeated admin approval is idempotent and does NOT extend again
  const repeatApprove = await reviewMealSkipRequest({
    db,
    requestId: pendingRes.request.id,
    status: 'APPROVED',
    adminUserId: 'admin-1',
    referenceNow: new Date('2026-12-18T10:05:00+05:30'),
  });
  assert.equal(repeatApprove.alreadyProcessed, true);
  assert.equal(repeatApprove.extension.daysExtended, 0);
  assert.equal(
    state.subscriptions[0].endDate.toISOString(),
    new Date('2026-12-31T23:59:59.000+05:30').toISOString()
  );

  // Case 14: Rejected future request does not extend subscription
  const secondFuture = await submitMealSkipRequest({
    db,
    customerId: 'cust-1',
    actorUserId: 'user-1',
    mealType: 'LUNCH',
    targetDate: '2026-12-22',
    referenceNow: new Date('2026-12-15T11:00:00+05:30'),
    configOverride: DEFAULT_CONFIG,
  });
  const rejectRes = await reviewMealSkipRequest({
    db,
    requestId: secondFuture.request.id,
    status: 'REJECTED',
    adminUserId: 'admin-1',
    adminNotes: 'Mess special day',
  });
  assert.equal(rejectRes.request.status, 'REJECTED');
  assert.equal(rejectRes.extension.daysExtended, 0);
  assert.equal(
    state.subscriptions[0].endDate.toISOString(),
    new Date('2026-12-31T23:59:59.000+05:30').toISOString()
  );
});

test('Cases 15-17: Already attended, inactive subscription, and unauthorized customer/role protections', async () => {
  // Case 15: Already attended meal rejected
  const attendedMock = createMealSkipMockDb({
    plan: TWO_MEAL_PLAN,
    attendances: [{ id: 'att-1', customerId: 'cust-1', date: '2026-12-15', mealType: 'LUNCH' }],
  });
  await assert.rejects(
    () =>
      submitMealSkipRequest({
        db: attendedMock.db,
        customerId: 'cust-1',
        actorUserId: 'user-1',
        mealType: 'LUNCH',
        targetDate: '2026-12-15',
        referenceNow: new Date('2026-12-15T09:00:00+05:30'),
        configOverride: DEFAULT_CONFIG,
      }),
    (err) => err instanceof MealSkipError && err.extra.code === 'ALREADY_ATTENDED'
  );

  // Case 16: Inactive subscription rejected
  const inactiveMock = createMealSkipMockDb({
    plan: LUNCH_ONLY_PLAN,
    subscriptionOverrides: { status: 'EXPIRED' },
  });
  await assert.rejects(
    () =>
      submitMealSkipRequest({
        db: inactiveMock.db,
        customerId: 'cust-1',
        actorUserId: 'user-1',
        mealType: 'LUNCH',
        targetDate: '2026-12-15',
        referenceNow: new Date('2026-12-15T09:00:00+05:30'),
        configOverride: DEFAULT_CONFIG,
      }),
    (err) => err instanceof MealSkipError && err.extra.code === 'INACTIVE_SUBSCRIPTION'
  );

  // Case 17a: Customer A cannot pass requestedCustomerId for Customer B
  await assert.rejects(
    () =>
      submitMealSkipRequest({
        db: inactiveMock.db,
        customerId: 'cust-A',
        actorUserId: 'user-A',
        actorRole: 'CUSTOMER',
        requestedCustomerId: 'cust-B',
        mealType: 'LUNCH',
        targetDate: '2026-12-15',
        referenceNow: new Date('2026-12-15T09:00:00+05:30'),
        configOverride: DEFAULT_CONFIG,
      }),
    (err) => err instanceof MealSkipError && err.statusCode === 403 && err.extra.code === 'UNAUTHORIZED_CUSTOMER'
  );

  // Case 17b: Only ADMIN/SUPER_ADMIN can approve/reject skip requests (STAFF & CUSTOMER get 403)
  const adminGuard = authorize(['SUPER_ADMIN', 'ADMIN']);
  for (const role of ['CUSTOMER', 'STAFF']) {
    let statusCode = 200;
    await new Promise((resolve) => {
      adminGuard(
        { user: { id: 'u-x', role } },
        {
          status(code) {
            statusCode = code;
            return this;
          },
          json() {
            resolve();
          },
        },
        () => resolve()
      );
    });
    assert.equal(statusCode, 403);
  }
});

test('Cases 18-19: Extension skips produce 0 billing credit while legacy rebate skips & historical invoices/payments remain untouched', async () => {
  const { db, state } = createMealSkipMockDb({
    plan: LUNCH_ONLY_PLAN,
    payments: [{ id: 'pay-1', customerId: 'cust-1', status: 'VERIFIED', amount: 800, createdAt: new Date('2026-12-05T10:00:00+05:30') }],
    invoices: [{ id: 'inv-1', customerId: 'cust-1', status: 'PARTIALLY_PAID', totalAmount: 1800, paidAmount: 800, balanceDue: 1000 }],
  });

  // Submit extension-only skip on Lunch-Only plan (extends subscription by 1 day)
  const extSkip = await submitMealSkipRequest({
    db,
    customerId: 'cust-1',
    actorUserId: 'user-1',
    mealType: 'LUNCH',
    targetDate: '2026-12-15',
    referenceNow: new Date('2026-12-15T09:00:00+05:30'),
    configOverride: DEFAULT_CONFIG,
  });
  assert.equal(extSkip.extension.daysExtended, 1);

  // Extension-only skip MUST NOT reduce pending balance (1800 plan - 800 payment = 1000, skipCredits = 0)
  const balanceWithExtensionOnly = await calculateCustomerBalance('cust-1', 12, 2026, db);
  assert.equal(balanceWithExtensionOnly.breakdown.skipCredits, 0);
  assert.equal(balanceWithExtensionOnly.pendingBalance, 1000);
  assert.equal(state.invoices[0].balanceDue, 1000);
  assert.equal(state.payments[0].amount, 800);

  // Calendar marks EXTENSION_ONLY skip with charge = 0 (not negative rebate)
  const calWithExt = buildMonthCalendarDays({
    targetYear: 2026,
    targetMonth: 12,
    todayStr: '2026-12-15',
    activeSub: state.subscriptions[0],
    monthSkips: state.mealRequests,
    perMealRate: 60,
  });
  const dec15 = calWithExt.find((d) => d.date === '2026-12-15');
  assert.equal(dec15.status, 'SKIPPED');
  assert.equal(dec15.charge, 0);

  // Case 19: Historical LEGACY_REBATE skip continues to compute existing skip credit cleanly
  state.mealRequests.push({
    id: 'legacy-1',
    customerId: 'cust-1',
    requestType: 'MEAL_SKIP',
    mealType: 'LUNCH',
    startDate: new Date('2026-12-03T00:00:00+05:30'),
    endDate: new Date('2026-12-03T23:59:59+05:30'),
    status: 'APPROVED',
    adminNotes: null, // Legacy skip without EXTENSION_ONLY marker
  });

  const balanceWithLegacy = await calculateCustomerBalance('cust-1', 12, 2026, db);
  assert.equal(balanceWithLegacy.breakdown.skipCredits, 70); // Only legacy skip credited (not the extension skip!)
  assert.equal(balanceWithLegacy.pendingBalance, 930);

  // Verify customer overview reports server-derived usage accurately
  const overview = await getCustomerMealSkipOverview({
    db,
    customerId: 'cust-1',
    referenceNow: new Date('2026-12-15T09:15:00+05:30'),
    configOverride: DEFAULT_CONFIG,
  });
  assert.equal(overview.monthlyExtension.usedDays, 1);
  assert.equal(overview.monthlyExtension.limit, 4);
  assert.equal(overview.todayMeals.LUNCH.status, 'SKIPPED_APPROVED');
});
