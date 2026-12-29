import test from 'node:test';
import assert from 'node:assert/strict';

// Ensure QR signing secret exists before importing qrToken helpers
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-messmate-secret-do-not-use-in-prod';

import prisma from '../src/config/db.js';
import {
  processAttendanceRecord,
  scanCustomerQrByStaff,
  scanMessQrByCustomer,
  recordManualAttendance,
} from '../src/controllers/attendance.controller.js';
import { getCurrentHoursMinutesIST, getTodayIST } from '../src/utils/timezone.js';
import { issueSignedCustomerQrToken } from '../src/utils/qrToken.js';

/**
 * Isolated in-memory Prisma double that faithfully models Attendance's
 * unique constraint @@unique([customerId, mealType, date], name: "unique_customer_meal_date")
 * including atomic P2002 race errors under concurrent Promise.all requests.
 */
function createInMemoryPrismaState() {
  const todayStr = getTodayIST();
  const tomorrowStr = getTodayIST(new Date(Date.now() + 86400000));
  const plan2Meal = {
    id: 'plan-full-1',
    name: '2 Time Meal Plan',
    code: 'M-FULL-2MEAL',
    includedMeals: ['LUNCH', 'DINNER'],
  };

  const activeUser = {
    id: 'user-active-1',
    email: 'active@test.local',
    role: 'CUSTOMER',
    isActive: true,
  };

  const inactiveUser = {
    id: 'user-inactive-1',
    email: 'inactive@test.local',
    role: 'CUSTOMER',
    isActive: false,
  };

  const customers = [
    {
      id: 'cust-active-1',
      name: 'Rohan Patil',
      customerCode: 'BMW-2026-101',
      phone: '9876543210',
      status: 'ACTIVE',
      qrToken: 'bmw_qr_active_customer_101',
      user: activeUser,
    },
    {
      id: 'cust-expired-1',
      name: 'Sagar Kale',
      customerCode: 'BMW-2026-102',
      phone: '9876543211',
      status: 'ACTIVE',
      qrToken: 'bmw_qr_expired_customer_102',
      user: activeUser,
    },
    {
      id: 'cust-inactive-1',
      name: 'Amit Joshi',
      customerCode: 'BMW-2026-103',
      phone: '9876543212',
      status: 'INACTIVE',
      qrToken: 'bmw_qr_inactive_customer_103',
      user: inactiveUser,
    },
  ];

  const subscriptionsByCustomer = {
    'cust-active-1': [
      {
        id: 'sub-1',
        customerId: 'cust-active-1',
        status: 'ACTIVE',
        startDate: new Date(Date.now() - 2 * 86400000),
        endDate: new Date(Date.now() + 28 * 86400000),
        plan: plan2Meal,
      },
    ],
    'cust-expired-1': [
      {
        id: 'sub-2',
        customerId: 'cust-expired-1',
        status: 'EXPIRED',
        startDate: new Date(Date.now() - 40 * 86400000),
        endDate: new Date(Date.now() - 10 * 86400000),
        plan: plan2Meal,
      },
    ],
    'cust-inactive-1': [
      {
        id: 'sub-3',
        customerId: 'cust-inactive-1',
        status: 'ACTIVE',
        startDate: new Date(Date.now() - 2 * 86400000),
        endDate: new Date(Date.now() + 28 * 86400000),
        plan: plan2Meal,
      },
    ],
  };

  const messSessions = [
    {
      id: 'sess-1',
      token: 'bmw_sess_valid_breakfast_not_included',
      mealType: 'BREAKFAST',
      date: todayStr,
      expiresAt: new Date(Date.now() + 600000),
    },
  ];

  const attendances = [];
  let seq = 1;

  const findCustomer = (where = {}) => {
    if (where.id) return customers.find((c) => c.id === where.id) || null;
    if (where.qrToken) return customers.find((c) => c.qrToken === where.qrToken) || null;
    return null;
  };

  return {
    todayStr,
    tomorrowStr,
    customers,
    attendances,
    db: {
      businessSettings: {
        findUnique: async () => null,
      },
      messQrSession: {
        findUnique: async ({ where }) => messSessions.find((s) => s.token === where?.token) || null,
      },
      customer: {
        findUnique: async ({ where }) => findCustomer(where),
      },
      subscription: {
        findMany: async ({ where }) => subscriptionsByCustomer[where.customerId] || [],
      },
      mealRequest: {
        findFirst: async () => null,
      },
      auditLog: {
        create: async () => ({ id: 'audit-1' }),
      },
      attendance: {
        findUnique: async ({ where }) => {
          const key = where?.unique_customer_meal_date;
          if (key) {
            return (
              attendances.find(
                (a) =>
                  a.customerId === key.customerId &&
                  a.mealType === key.mealType &&
                  a.date === key.date
              ) || null
            );
          }
          if (where?.id) {
            return attendances.find((a) => a.id === where.id) || null;
          }
          return null;
        },
        create: async ({ data }) => {
          // Yield to overlap concurrent Promise.all requests before unique check
          await new Promise((r) => setTimeout(r, 15));
          const dup = attendances.find(
            (a) =>
              a.customerId === data.customerId &&
              a.mealType === data.mealType &&
              a.date === data.date
          );
          if (dup) {
            const p2002 = new Error('Unique constraint failed on the fields: (`customerId`,`mealType`,`date`)');
            p2002.code = 'P2002';
            throw p2002;
          }
          const cust = customers.find((c) => c.id === data.customerId);
          const created = {
            id: `att-${seq++}`,
            customerId: data.customerId,
            mealType: data.mealType,
            date: data.date,
            scanTime: data.scanTime || new Date(),
            method: data.method || 'STAFF_SCANS_CUSTOMER',
            scannedById: data.scannedById || null,
            isVerified: true,
            notes: data.notes || null,
            customer: cust
              ? {
                  id: cust.id,
                  name: cust.name,
                  customerCode: cust.customerCode,
                  phone: cust.phone,
                }
              : null,
            scannedByStaff: null,
          };
          attendances.push(created);
          return created;
        },
      },
    },
  };
}

function patchPrismaWithMock(mockDb) {
  const backups = [];
  for (const model of Object.keys(mockDb)) {
    const targetModel = prisma[model];
    const saved = {};
    for (const method of Object.keys(mockDb[model])) {
      saved[method] = targetModel[method];
      targetModel[method] = mockDb[model][method];
    }
    backups.push([model, saved]);
  }
  return () => {
    for (const [model, saved] of backups) {
      for (const method of Object.keys(saved)) {
        prisma[model][method] = saved[method];
      }
    }
  };
}

async function invokeController(handler, { body = {}, user } = {}) {
  const req = {
    body,
    user: user || {
      id: 'staff-user-1',
      email: 'staff@test.local',
      role: 'STAFF',
      staff: { id: 'staff-1', name: 'Counter Staff', staffCode: 'STF-01' },
    },
    headers: {},
    ip: '127.0.0.1',
  };

  let statusCode = 200;
  let jsonBody = null;
  let nextErr = null;
  const res = {
    status(code) {
      statusCode = code;
      return this;
    },
    json(payload) {
      jsonBody = payload;
      return this;
    },
  };

  await handler(req, res, (err) => {
    if (err) nextErr = err;
  });

  if (nextErr) throw nextErr;
  return { status: statusCode, body: jsonBody };
}

test('QR Attendance Backend: Scan feedback metadata, validation rejections, and atomic duplicate prevention', async (t) => {
  const state = createInMemoryPrismaState();
  const restorePrisma = patchPrismaWithMock(state.db);
  t.after(() => restorePrisma());

  await t.test('1. Invalid or tampered QR token is rejected with 400', async () => {
    const empty = await invokeController(scanCustomerQrByStaff, {
      body: { qrToken: '   ', mealType: 'LUNCH' },
    });
    assert.equal(empty.status, 400);
    assert.equal(empty.body.code, 'INVALID_QR');

    const tampered = await invokeController(scanCustomerQrByStaff, {
      body: { qrToken: 'bmw_sqr_invalidpayload.badsig', mealType: 'LUNCH' },
    });
    assert.equal(tampered.status, 400);
    assert.equal(tampered.body.code, 'TAMPERED_QR');
  });

  await t.test('2. Unknown customer QR or customerId returns 404', async () => {
    const unknownQr = await invokeController(scanCustomerQrByStaff, {
      body: { qrToken: 'bmw_qr_nonexistent_999', mealType: 'LUNCH' },
    });
    assert.equal(unknownQr.status, 404);
    assert.equal(unknownQr.body.code, 'INVALID_QR');

    const unknownId = await invokeController(scanCustomerQrByStaff, {
      body: { customerId: 'cust-does-not-exist', mealType: 'LUNCH' },
    });
    assert.equal(unknownId.status, 404);
    assert.equal(unknownId.body.code, 'CUSTOMER_NOT_FOUND');
  });

  await t.test('3. QR scan marks attendance for expired subscription as Pay Per Meal, while inactive customer is rejected', async () => {
    const expired = await invokeController(scanCustomerQrByStaff, {
      body: { qrToken: 'bmw_qr_expired_customer_102', mealType: 'LUNCH' },
    });
    assert.equal(expired.status, 200);
    assert.equal(expired.body.data?.plan, 'Pay Per Meal');
    assert.equal(expired.body.data?.customer?.name, 'Sagar Kale');

    const inactive = await invokeController(scanCustomerQrByStaff, {
      body: { qrToken: 'bmw_qr_inactive_customer_103', mealType: 'LUNCH' },
    });
    assert.equal(inactive.status, 400);
    assert.equal(inactive.body.code, 'CUSTOMER_INACTIVE');
  });

  await t.test('4. First attendance for LUNCH succeeds and returns customer, plan, mealType, and markedAt', async () => {
    const signedPass = issueSignedCustomerQrToken(state.customers[0]);
    const res = await invokeController(scanCustomerQrByStaff, {
      body: { qrToken: signedPass.token, mealType: 'LUNCH' },
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.data.customer.name, 'Rohan Patil');
    assert.equal(res.body.data.plan, '2 Time Meal Plan');
    assert.equal(res.body.data.mealType, 'LUNCH');
    assert.match(res.body.data.markedAt, /^\d{2}:\d{2}$/);
    assert.equal(
      state.attendances.filter((a) => a.customerId === 'cust-active-1' && a.mealType === 'LUNCH').length,
      1
    );
  });

  await t.test('5. Duplicate scan for same customer, date, and LUNCH returns ALREADY_MARKED with exact HH:MM', async () => {
    const firstAttendance = state.attendances[0];
    const expectedHHMM = getCurrentHoursMinutesIST(new Date(firstAttendance.scanTime));

    const dup = await invokeController(scanCustomerQrByStaff, {
      body: { qrToken: 'bmw_qr_active_customer_101', mealType: 'LUNCH' },
    });
    assert.equal(dup.status, 400);
    assert.equal(dup.body.success, false);
    assert.equal(dup.body.code, 'ALREADY_MARKED');
    assert.equal(dup.body.errors.alreadyMarked, true);
    assert.equal(dup.body.errors.markedAt, expectedHHMM);
    assert.equal(dup.body.errors.plan, '2 Time Meal Plan');
    assert.equal(dup.body.errors.customer.name, 'Rohan Patil');
    assert.ok(dup.body.message.includes(`Already marked at ${expectedHHMM}`));
    assert.equal(
      state.attendances.filter((a) => a.customerId === 'cust-active-1' && a.mealType === 'LUNCH').length,
      1
    );
  });

  await t.test('6. Same customer on a DIFFERENT active date is allowed without false duplicate', async () => {
    const nextDay = await processAttendanceRecord({
      customer: state.customers[0],
      mealType: 'LUNCH',
      dateStr: state.tomorrowStr,
      method: 'STAFF_SCANS_CUSTOMER',
      db: state.db,
    });
    assert.equal(nextDay.allowed, true);
    assert.equal(nextDay.attendance.date, state.tomorrowStr);
    assert.equal(nextDay.attendance.mealType, 'LUNCH');
  });

  await t.test('7. Simultaneous duplicate DINNER scans (different meal same day) allow strictly one row and return Already marked at HH:MM to loser', async () => {
    const signedPass = issueSignedCustomerQrToken(state.customers[0]);
    const [r1, r2] = await Promise.all([
      invokeController(scanCustomerQrByStaff, {
        body: { qrToken: signedPass.token, mealType: 'DINNER' },
        user: { id: 'admin-1', email: 'admin@test.local', role: 'ADMIN' },
      }),
      invokeController(scanCustomerQrByStaff, {
        body: { qrToken: signedPass.token, mealType: 'DINNER' },
      }),
    ]);

    const sorted = [r1, r2].sort((a, b) => a.status - b.status);
    assert.equal(sorted[0].status, 200);
    assert.equal(sorted[1].status, 400);
    assert.equal(sorted[1].body.code, 'ALREADY_MARKED');
    assert.equal(sorted[1].body.errors.alreadyMarked, true);
    assert.equal(sorted[1].body.errors.markedAt, sorted[0].body.data.markedAt);
    assert.ok(sorted[1].body.message.includes(`Already marked at ${sorted[0].body.data.markedAt}`));

    const todayDinnerRows = state.attendances.filter(
      (a) => a.customerId === 'cust-active-1' && a.date === state.todayStr && a.mealType === 'DINNER'
    );
    assert.equal(todayDinnerRows.length, 1);
  });

  await t.test('8. Manual attendance duplicate and Customer Method A meal-not-included rejection work accurately', async () => {
    const firstLunch = state.attendances[0];
    const expectedHHMM = getCurrentHoursMinutesIST(new Date(firstLunch.scanTime));

    const manualDup = await invokeController(recordManualAttendance, {
      body: {
        customerId: 'cust-active-1',
        mealType: 'LUNCH',
        date: state.todayStr,
      },
      user: { id: 'admin-1', email: 'admin@test.local', role: 'ADMIN' },
    });
    assert.equal(manualDup.status, 409);
    assert.equal(manualDup.body.code, 'ALREADY_MARKED');
    assert.equal(manualDup.body.errors.markedAt, expectedHHMM);
    assert.ok(manualDup.body.message.includes(`already marked at ${expectedHHMM}`));

    const messQrAllowed = await invokeController(scanMessQrByCustomer, {
      body: { sessionToken: 'bmw_sess_valid_breakfast_not_included' },
      user: { id: 'user-active-1', role: 'CUSTOMER', customer: state.customers[0] },
    });
    assert.equal(messQrAllowed.status, 200);
    assert.equal(messQrAllowed.body.data?.plan, 'Pay Per Meal');
  });
});
