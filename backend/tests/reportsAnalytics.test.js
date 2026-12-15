import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildAnalyticsReportData,
  enumerateISTDates,
  enumerateISTMonths,
} from '../src/services/reportAnalyticsService.js';
import { resolveDateRange, getAnalyticsReport } from '../src/controllers/report.controller.js';
import { getStartOfDayIST, getEndOfDayIST } from '../src/utils/timezone.js';
import { authorize } from '../src/middleware/auth.js';

function createAnalyticsMockDb({
  attendances = [],
  mealRequests = [],
  payments = [],
  invoices = [],
  extraMeals = [],
  customers = [],
} = {}) {
  const db = {
    attendance: {
      __useFindManyForSkipExclusion: true,
      findMany: async () => attendances.map((a) => ({ ...a })),
    },
    mealRequest: {
      findMany: async ({ where } = {}) =>
        mealRequests.filter(
          (m) =>
            (!where?.requestType || m.requestType === where.requestType) &&
            (!where?.status || m.status === where.status)
        ),
    },
    payment: {
      findMany: async ({ where } = {}) =>
        payments.filter((p) => {
          if (where?.status && p.status !== where.status) return false;
          const dt = new Date(p.createdAt);
          if (where?.createdAt?.gte && dt < new Date(where.createdAt.gte)) return false;
          if (where?.createdAt?.lte && dt > new Date(where.createdAt.lte)) return false;
          return true;
        }),
    },
    invoice: {
      findMany: async () => [...invoices],
    },
    extraMeal: {
      count: async ({ where } = {}) =>
        extraMeals.filter(
          (em) =>
            (!where?.status || em.status === where.status) &&
            (!where?.date?.gte || em.date >= where.date.gte) &&
            (!where?.date?.lte || em.date <= where.date.lte)
        ).length,
    },
    customer: {
      count: async ({ where } = {}) =>
        customers.filter((c) => {
          const dt = new Date(c.createdAt);
          if (where?.createdAt?.gte && dt < new Date(where.createdAt.gte)) return false;
          if (where?.createdAt?.lte && dt > new Date(where.createdAt.lte)) return false;
          return true;
        }).length,
    },
  };
  return db;
}

test('1-4. Daily meal aggregation, Lunch/Dinner separation, skipped/unverified/duplicate exclusion, and zero-attendance days', async () => {
  const db = createAnalyticsMockDb({
    attendances: [
      { id: 'a1', customerId: 'c1', date: '2026-12-01', mealType: 'LUNCH', isVerified: true },
      { id: 'a2', customerId: 'c2', date: '2026-12-01', mealType: 'LUNCH', isVerified: true },
      { id: 'a3', customerId: 'c1', date: '2026-12-01', mealType: 'DINNER', isVerified: true },
      // Duplicate same customer+meal+date must only count once
      { id: 'a4-dup', customerId: 'c1', date: '2026-12-01', mealType: 'LUNCH', isVerified: true },
      // Unverified/rejected attendance row must be excluded
      { id: 'a5-unverified', customerId: 'c3', date: '2026-12-01', mealType: 'DINNER', isVerified: false },
      // Matching an APPROVED MEAL_SKIP must be excluded
      { id: 'a6-skipped', customerId: 'c4', date: '2026-12-03', mealType: 'LUNCH', isVerified: true },
      // Valid Dec 03 Dinner
      { id: 'a7', customerId: 'c1', date: '2026-12-03', mealType: 'DINNER', isVerified: true },
    ],
    mealRequests: [
      {
        id: 'mr-skip-c4',
        customerId: 'c4',
        requestType: 'MEAL_SKIP',
        status: 'APPROVED',
        mealType: 'LUNCH',
        startDate: new Date('2026-12-03T00:00:00+05:30'),
        endDate: new Date('2026-12-03T23:59:59+05:30'),
      },
    ],
  });

  const data = await buildAnalyticsReportData({
    db,
    startStr: '2026-12-01',
    endStr: '2026-12-03',
    start: getStartOfDayIST('2026-12-01'),
    end: getEndOfDayIST('2026-12-03'),
  });

  // 3 days continuously populated (including Dec 02 with 0 served meals)
  assert.equal(data.dailyMeals.length, 3);
  assert.deepEqual(
    data.dailyMeals.map((d) => ({ date: d.date, lunch: d.lunch, dinner: d.dinner, total: d.total })),
    [
      { date: '2026-12-01', lunch: 2, dinner: 1, total: 3 },
      { date: '2026-12-02', lunch: 0, dinner: 0, total: 0 },
      { date: '2026-12-03', lunch: 0, dinner: 1, total: 1 },
    ]
  );

  // Lunch vs Dinner: 2 Lunch, 2 Dinner -> 50% / 50%
  assert.equal(data.lunchVsDinner.lunchCount, 2);
  assert.equal(data.lunchVsDinner.dinnerCount, 2);
  assert.equal(data.lunchVsDinner.totalCount, 4);
  assert.equal(data.lunchVsDinner.lunchPercentage, 50);
  assert.equal(data.lunchVsDinner.dinnerPercentage, 50);
});

test('5-8. Monthly revenue counts VERIFIED payments only, excludes PENDING/REJECTED/PARTIAL, avoids invoice double-counting & respects IST boundaries', async () => {
  const db = createAnalyticsMockDb({
    payments: [
      // Nov 2026 IST (2026-11-15 10:00 IST) -> VERIFIED ₹1,800
      {
        id: 'p1',
        status: 'VERIFIED',
        amount: 1800,
        createdAt: new Date('2026-11-15T10:00:00+05:30'),
      },
      // Exact IST month boundary: 2026-11-30T19:00:00.000Z = 2026-12-01T00:30:00+05:30 -> MUST count in Dec 2026!
      {
        id: 'p2-ist-boundary',
        status: 'VERIFIED',
        amount: 3500,
        createdAt: new Date('2026-11-30T19:00:00.000Z'),
      },
      // PENDING payment -> MUST NOT count
      {
        id: 'p3-pending',
        status: 'PENDING',
        amount: 9999,
        createdAt: new Date('2026-12-10T10:00:00+05:30'),
      },
      // REJECTED payment -> MUST NOT count
      {
        id: 'p4-rejected',
        status: 'REJECTED',
        amount: 5000,
        createdAt: new Date('2026-12-10T11:00:00+05:30'),
      },
      // PARTIAL pending submission -> MUST NOT count
      {
        id: 'p5-partial',
        status: 'PARTIAL',
        amount: 700,
        createdAt: new Date('2026-12-10T12:00:00+05:30'),
      },
    ],
    // Associated ₹3,500 invoice MUST NOT be added on top of VERIFIED payment ₹3,500
    invoices: [
      {
        id: 'inv-1',
        totalAmount: 3500,
        paidAmount: 3500,
        balanceDue: 0,
        status: 'PAID',
        createdAt: new Date('2026-12-01T00:30:00+05:30'),
      },
    ],
  });

  const data = await buildAnalyticsReportData({
    db,
    startStr: '2026-11-01',
    endStr: '2026-12-31',
    start: getStartOfDayIST('2026-11-01'),
    end: getEndOfDayIST('2026-12-31'),
  });

  assert.equal(data.monthlyRevenue.length, 2);
  assert.equal(data.monthlyRevenue[0].monthKey, '2026-11');
  assert.equal(data.monthlyRevenue[0].revenue, 1800);
  assert.equal(data.monthlyRevenue[1].monthKey, '2026-12');
  assert.equal(data.monthlyRevenue[1].revenue, 3500);
  assert.equal(data.summary.totalRevenue, 5300);
  assert.equal(data.summary.verifiedPaymentCount, 2);

  // Zero customer PII leaked
  const serialized = JSON.stringify(data);
  assert.ok(!serialized.includes('customerName'));
  assert.ok(!serialized.includes('phone'));
});

test('9. Empty dataset & empty date range returns zeroes cleanly without errors', async () => {
  const db = createAnalyticsMockDb();
  const data = await buildAnalyticsReportData({
    db,
    startStr: '2026-02-01',
    endStr: '2026-02-05',
    start: getStartOfDayIST('2026-02-01'),
    end: getEndOfDayIST('2026-02-05'),
  });

  assert.equal(data.dailyMeals.length, 5);
  assert.ok(data.dailyMeals.every((d) => d.total === 0 && d.lunch === 0 && d.dinner === 0));
  assert.equal(data.monthlyRevenue.length, 1);
  assert.equal(data.monthlyRevenue[0].revenue, 0);
  assert.equal(data.lunchVsDinner.totalCount, 0);
  assert.equal(data.lunchVsDinner.lunchPercentage, 0);
  assert.equal(data.lunchVsDinner.dinnerPercentage, 0);
});

test('10. Invalid date range validation rejects malformed dates and startDate > endDate with 400', async () => {
  assert.throws(
    () => resolveDateRange({ preset: 'custom', startDate: '2026-02-30', endDate: '2026-03-01' }),
    (err) => err.statusCode === 400
  );
  assert.throws(
    () => resolveDateRange({ preset: 'custom', startDate: '2026-12-20', endDate: '2026-12-10' }),
    (err) => err.statusCode === 400
  );

  let statusCode = 200;
  let body = null;
  await getAnalyticsReport(
    { query: { preset: 'custom', startDate: '2026-12-20', endDate: '2026-12-10' } },
    {
      status(code) {
        statusCode = code;
        return this;
      },
      json(payload) {
        body = payload;
        return this;
      },
    },
    (err) => {
      throw err;
    }
  );
  assert.equal(statusCode, 400);
  assert.equal(body.success, false);

  const sixMo = resolveDateRange({ preset: 'last_6_months' });
  assert.ok(sixMo.startStr < sixMo.endStr);
  assert.equal(enumerateISTDates('2026-12-01', '2026-12-03').length, 3);
  assert.equal(enumerateISTMonths('2026-10', '2026-12').length, 3);
});

test('11-12. Unauthorized access blocked (403) and Lunch vs Dinner percentages sum accurately', async () => {
  const adminOnly = authorize(['SUPER_ADMIN', 'ADMIN']);
  for (const role of ['CUSTOMER', 'STAFF']) {
    let statusCode = 200;
    await new Promise((resolve) => {
      adminOnly(
        { user: { id: 'u1', role } },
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

  // 1 Lunch, 2 Dinner -> 33.3% / 66.7%; Breakfast excluded from Lunch vs Dinner denominator
  const db = createAnalyticsMockDb({
    attendances: [
      { id: 'l1', customerId: 'c1', date: '2026-12-05', mealType: 'LUNCH', isVerified: true },
      { id: 'd1', customerId: 'c1', date: '2026-12-05', mealType: 'DINNER', isVerified: true },
      { id: 'd2', customerId: 'c2', date: '2026-12-05', mealType: 'DINNER', isVerified: true },
      { id: 'b1', customerId: 'c3', date: '2026-12-05', mealType: 'BREAKFAST', isVerified: true },
    ],
  });

  const data = await buildAnalyticsReportData({
    db,
    startStr: '2026-12-05',
    endStr: '2026-12-05',
    start: getStartOfDayIST('2026-12-05'),
    end: getEndOfDayIST('2026-12-05'),
  });

  assert.equal(data.lunchVsDinner.lunchCount, 1);
  assert.equal(data.lunchVsDinner.dinnerCount, 2);
  assert.equal(data.lunchVsDinner.totalCount, 3);
  assert.equal(data.lunchVsDinner.lunchPercentage, 33.3);
  assert.equal(data.lunchVsDinner.dinnerPercentage, 66.7);
  assert.equal(data.summary.totalAttendance, 4);
  assert.equal(data.summary.breakfastCount, 1);
});
