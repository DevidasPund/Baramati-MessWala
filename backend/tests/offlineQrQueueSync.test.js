import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'http';
import net from 'net';

import app from '../src/app.js';
import prisma from '../src/config/db.js';
import { generateToken } from '../src/utils/tokens.js';
import { issueSignedCustomerQrToken, getQrTokenDigest } from '../src/utils/qrToken.js';
import { syncOfflineAttendanceBatch } from '../src/services/offlineAttendanceSyncService.js';

function dispatchRequest(appInstance, { method = 'POST', url = '/', headers = {}, body = null }) {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    const req = new http.IncomingMessage(socket);
    req.method = method;
    req.url = url;
    req.headers = {};
    for (const [k, v] of Object.entries(headers)) {
      req.headers[k.toLowerCase()] = v;
    }

    const payload = body ? (typeof body === 'object' ? JSON.stringify(body) : String(body)) : null;
    if (payload) {
      req.headers['content-type'] = req.headers['content-type'] || 'application/json';
      req.headers['content-length'] = String(Buffer.byteLength(payload));
    }

    req.ip = '127.0.0.1';
    req.connection = socket;

    const res = new http.ServerResponse(req);
    res.assignSocket(socket);

    let resBody = '';
    res.write = (chunk) => {
      if (chunk) resBody += chunk.toString();
      return true;
    };
    res.end = (chunk) => {
      if (chunk) resBody += chunk.toString();
      let parsed = {};
      try {
        parsed = JSON.parse(resBody);
      } catch {
        parsed = resBody;
      }
      resolve({
        status: res.statusCode,
        headers: res.getHeaders(),
        json: async () => parsed,
        text: async () => resBody,
      });
    };

    appInstance(req, res);
    if (payload) req.push(Buffer.from(payload));
    req.push(null);
  });
}

test('Improvement 11 Backend: Offline QR Attendance Sync Service, Idempotency, Eligibility & RBAC (Mocked Prisma)', async (t) => {
  const todayIST = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());

  const custActive = {
    id: 'cust-active-1',
    userId: 'usr-cust-1',
    customerCode: 'BMW-2026-101',
    name: 'Active Customer',
    phone: '9822000101',
    status: 'ACTIVE',
    qrToken: 'bmw_qr_static_active_101',
    user: { id: 'usr-cust-1', email: 'c1@test.local', role: 'CUSTOMER', isActive: true },
  };

  const custSuspended = {
    id: 'cust-suspended-2',
    userId: 'usr-cust-2',
    customerCode: 'BMW-2026-102',
    name: 'Suspended Customer',
    phone: '9822000102',
    status: 'SUSPENDED',
    qrToken: 'bmw_qr_static_susp_102',
    user: { id: 'usr-cust-2', email: 'c2@test.local', role: 'CUSTOMER', isActive: true },
  };

  const activeSessionToken = 'bmw_sess_validcountertoken123456';
  const expiredSessionToken = 'bmw_sess_expiredcountertoken999';

  const users = [
    {
      id: 'usr-admin-1',
      email: 'admin@test.local',
      role: 'ADMIN',
      isActive: true,
      mustChangePassword: false,
      customer: null,
      staff: null,
    },
    {
      id: 'usr-staff-1',
      email: 'staff@test.local',
      role: 'STAFF',
      isActive: true,
      mustChangePassword: false,
      customer: null,
      staff: { id: 'staff-1', name: 'Counter Staff', staffCode: 'STF-10' },
    },
    {
      id: 'usr-cust-1',
      email: 'c1@test.local',
      role: 'CUSTOMER',
      isActive: true,
      mustChangePassword: false,
      customer: custActive,
      staff: null,
    },
  ];

  const customers = [custActive, custSuspended];
  const subscriptions = [
    {
      id: 'sub-1',
      customerId: custActive.id,
      status: 'ACTIVE',
      startDate: new Date(Date.now() - 5 * 86400000),
      endDate: new Date(Date.now() + 25 * 86400000),
      createdAt: new Date(Date.now() - 5 * 86400000),
      plan: { id: 'plan-2', name: '2 Time Meal Plan', includedMeals: ['LUNCH', 'DINNER'] },
    },
  ];

  const messSessions = [
    {
      id: 'msess-1',
      token: activeSessionToken,
      mealType: 'LUNCH',
      date: todayIST,
      expiresAt: new Date(Date.now() + 10 * 60 * 1000),
      createdAt: new Date(Date.now() - 60 * 1000),
    },
    {
      id: 'msess-2',
      token: expiredSessionToken,
      mealType: 'LUNCH',
      date: todayIST,
      expiresAt: new Date(Date.now() - 20 * 60 * 1000),
      createdAt: new Date(Date.now() - 30 * 60 * 1000),
    },
  ];

  const attendanceRows = [];
  const auditRows = [];
  let forceTemporaryDbError = false;

  const origUserFindUnique = prisma.user.findUnique;
  const origCustomerFindUnique = prisma.customer.findUnique;
  const origSubFindMany = prisma.subscription.findMany;
  const origMealReqFindFirst = prisma.mealRequest.findFirst;
  const origAttendanceCreate = prisma.attendance.create;
  const origAttendanceFindUnique = prisma.attendance.findUnique;
  const origMessSessionFindUnique = prisma.messQrSession.findUnique;
  const origAuditFindFirst = prisma.auditLog.findFirst;
  const origAuditCreate = prisma.auditLog.create;
  const origQueryRaw = prisma.$queryRaw;

  prisma.user.findUnique = async ({ where }) => users.find((u) => u.id === where?.id) || null;
  prisma.customer.findUnique = async ({ where }) => {
    if (where?.id) return customers.find((c) => c.id === where.id) || null;
    if (where?.qrToken) return customers.find((c) => c.qrToken === where.qrToken) || null;
    return null;
  };
  prisma.subscription.findMany = async ({ where }) =>
    subscriptions.filter((s) => s.customerId === where?.customerId);
  prisma.mealRequest.findFirst = async () => null;

  prisma.attendance.create = async ({ data }) => {
    if (forceTemporaryDbError) {
      throw new Error('ECONNRESET simulated temporary PostgreSQL glitch');
    }
    const duplicate = attendanceRows.find(
      (r) =>
        r.customerId === data.customerId &&
        r.mealType === data.mealType &&
        r.date === data.date
    );
    if (duplicate) {
      const err = new Error('Unique constraint failed');
      err.code = 'P2002';
      throw err;
    }
    const created = {
      id: `att-${attendanceRows.length + 1}`,
      ...data,
      customer: customers.find((c) => c.id === data.customerId),
      scannedByStaff: null,
    };
    attendanceRows.push(created);
    return created;
  };

  prisma.attendance.findUnique = async ({ where }) => {
    const key = where?.unique_customer_meal_date;
    if (!key) return null;
    return (
      attendanceRows.find(
        (r) =>
          r.customerId === key.customerId &&
          r.mealType === key.mealType &&
          r.date === key.date
      ) || null
    );
  };

  prisma.messQrSession.findUnique = async ({ where }) =>
    messSessions.find((s) => s.token === where?.token) || null;

  prisma.auditLog.findFirst = async ({ where }) => {
    const reqKey = where?.details?.equals;
    return (
      auditRows.find(
        (a) =>
          a.action === where?.action &&
          a.userId === where?.userId &&
          a.details?.idempotencyKey === reqKey
      ) || null
    );
  };

  prisma.auditLog.create = async ({ data }) => {
    const entry = { id: `audit-${auditRows.length + 1}`, createdAt: new Date(), ...data };
    auditRows.push(entry);
    return entry;
  };

  prisma.$queryRaw = async (sqlObj) => {
    const sqlText = sqlObj?.strings ? sqlObj.strings.join(' ') : String(sqlObj);
    const values = sqlObj?.values || [];
    const hash = String(values[0] || '').toLowerCase();

    if (sqlText.includes('"Customer"')) {
      const match = customers.find(
        (c) => crypto.createHash('sha256').update(c.qrToken).digest('hex') === hash
      );
      return match ? [{ id: match.id }] : [];
    }
    if (sqlText.includes('"MessQrSession"')) {
      const match = messSessions.find(
        (s) => crypto.createHash('sha256').update(s.token).digest('hex') === hash
      );
      return match ? [match] : [];
    }
    return [];
  };

  const staffToken = generateToken({ userId: 'usr-staff-1', role: 'STAFF' });
  const custToken = generateToken({ userId: 'usr-cust-1', role: 'CUSTOMER' });

  try {
    await t.test('1. Unauthenticated /api/attendance/bulk-sync blocked with 401', async () => {
      const res = await dispatchRequest(app, {
        url: '/api/attendance/bulk-sync',
        body: { scans: [] },
      });
      assert.equal(res.status, 401);
    });

    await t.test('2. Customer role blocked (403) from syncing staff-side customer scans', async () => {
      const res = await dispatchRequest(app, {
        url: '/api/attendance/bulk-sync',
        headers: { Authorization: `Bearer ${custToken}` },
        body: {
          scans: [
            {
              idempotencyKey: 'att_off_cust_spoof_001',
              scanMethod: 'STAFF_SCANS_CUSTOMER',
              subjectType: 'CUSTOMER_ID',
              customerId: custSuspended.id,
              mealType: 'LUNCH',
              scannedAt: new Date().toISOString(),
            },
          ],
        },
      });
      assert.equal(res.status, 403);
    });

    await t.test('3. Successful offline sync with SIGNED_PASS preserves original scanTime even after 120s expiry window', async () => {
      const nowSec = Math.floor(Date.now() / 1000);
      // Issued 10 minutes ago, expired 8 minutes ago, scanned 9 minutes ago (valid at scan time!)
      const signed = issueSignedCustomerQrToken(custActive, 120, {
        nowSec: nowSec - 600,
        expSec: nowSec - 480,
      });
      const bodyParts = signed.token.slice('bmw_sqr_'.length).split('.');
      const scannedAt = new Date((nowSec - 540) * 1000);

      const res = await dispatchRequest(app, {
        url: '/api/attendance/bulk-sync',
        headers: { Authorization: `Bearer ${staffToken}` },
        body: {
          scans: [
            {
              idempotencyKey: 'att_off_signed_sync_001',
              scanMethod: 'STAFF_SCANS_CUSTOMER',
              subjectType: 'SIGNED_PASS',
              passPayload: bodyParts[0],
              passSig: bodyParts[1],
              mealType: 'LUNCH',
              scannedAt: scannedAt.toISOString(),
            },
          ],
        },
      });

      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.data.syncedCount, 1);
      assert.equal(body.data.results[0].outcome, 'SYNCED');
      assert.equal(attendanceRows.length, 1);
      assert.equal(
        new Date(attendanceRows[0].scanTime).getTime(),
        scannedAt.getTime(),
        'Original offline scan timestamp must be preserved in DB record'
      );
      assert.equal(body.data.results[0].qrToken, undefined);
    });

    await t.test('4. Duplicate / already-recorded resolution + idempotency key replay never create duplicate attendance', async () => {
      const staticHash = crypto.createHash('sha256').update(custActive.qrToken).digest('hex');

      // Same customer + same meal (LUNCH) on same IST date via STATIC_QR_HASH
      const resDup = await dispatchRequest(app, {
        url: '/api/attendance/bulk-sync',
        headers: { Authorization: `Bearer ${staffToken}` },
        body: {
          scans: [
            {
              idempotencyKey: 'att_off_dup_static_002',
              scanMethod: 'STAFF_SCANS_CUSTOMER',
              subjectType: 'STATIC_QR_HASH',
              scanReference: staticHash,
              mealType: 'LUNCH',
              scannedAt: new Date().toISOString(),
            },
          ],
        },
      });

      assert.equal(resDup.status, 200);
      const dupBody = await resDup.json();
      assert.equal(dupBody.data.syncedCount, 0);
      assert.equal(dupBody.data.alreadyRecordedCount, 1);
      assert.equal(dupBody.data.results[0].outcome, 'ALREADY_RECORDED');
      assert.equal(attendanceRows.length, 1);

      // Replay exact same idempotencyKey from step 3 -> short-circuits safely
      const replayRes = await dispatchRequest(app, {
        url: '/api/attendance/bulk-sync',
        headers: { Authorization: `Bearer ${staffToken}` },
        body: {
          scans: [
            {
              idempotencyKey: 'att_off_signed_sync_001',
              scanMethod: 'STAFF_SCANS_CUSTOMER',
              subjectType: 'CUSTOMER_ID',
              customerId: custActive.id,
              mealType: 'LUNCH',
              scannedAt: new Date().toISOString(),
            },
          ],
        },
      });
      assert.equal(replayRes.status, 200);
      const replayBody = await replayRes.json();
      assert.equal(replayBody.data.alreadyRecordedCount, 1);
      assert.equal(replayBody.data.results[0].outcome, 'ALREADY_RECORDED');
      assert.equal(attendanceRows.length, 1);
    });

    await t.test('5. Invalid/tampered/expired QR and ineligible customer return permanent distinct outcomes', async () => {
      const res = await dispatchRequest(app, {
        url: '/api/attendance/bulk-sync',
        headers: { Authorization: `Bearer ${staffToken}` },
        body: {
          scans: [
            {
              idempotencyKey: 'att_off_tampered_003',
              scanMethod: 'STAFF_SCANS_CUSTOMER',
              subjectType: 'SIGNED_PASS',
              passPayload: 'eyJjaWQiOiJjdXN0LWFjdGl2ZS0xIn0',
              passSig: 'invalid-signature-value',
              mealType: 'DINNER',
              scannedAt: new Date().toISOString(),
            },
            {
              idempotencyKey: 'att_off_ineligible_004',
              scanMethod: 'STAFF_SCANS_CUSTOMER',
              subjectType: 'CUSTOMER_ID',
              customerId: custSuspended.id,
              mealType: 'DINNER',
              scannedAt: new Date().toISOString(),
            },
            {
              idempotencyKey: 'att_off_not_included_005',
              scanMethod: 'STAFF_SCANS_CUSTOMER',
              subjectType: 'CUSTOMER_ID',
              customerId: custActive.id,
              mealType: 'BREAKFAST',
              scannedAt: new Date().toISOString(),
            },
          ],
        },
      });

      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.data.syncedCount, 0);
      assert.equal(body.data.failedCount, 3);
      assert.equal(body.data.results[0].outcome, 'INVALID_QR');
      assert.equal(body.data.results[0].retryable, false);
      assert.equal(body.data.results[1].outcome, 'NOT_ELIGIBLE');
      assert.equal(body.data.results[1].code, 'CUSTOMER_SUSPENDED');
      assert.equal(body.data.results[2].outcome, 'NOT_ELIGIBLE');
      assert.equal(body.data.results[2].code, 'MEAL_NOT_INCLUDED');
    });

    await t.test('6. Customer self-sync via MESS_SESSION_HASH enforces own identity & checks session expiry at scan time', async () => {
      const validHash = crypto.createHash('sha256').update(activeSessionToken).digest('hex');
      const expiredHash = crypto.createHash('sha256').update(expiredSessionToken).digest('hex');

      // Active customer already ate LUNCH above -> valid session yields ALREADY_RECORDED, expired yields INVALID_QR (EXPIRED_QR)
      const res = await dispatchRequest(app, {
        url: '/api/attendance/bulk-sync',
        headers: { Authorization: `Bearer ${custToken}` },
        body: {
          scans: [
            {
              idempotencyKey: 'att_off_cust_mess_006',
              scanMethod: 'CUSTOMER_SCANS_MESS',
              subjectType: 'MESS_SESSION_HASH',
              scanReference: validHash,
              customerId: 'malicious-other-customer-id', // must be ignored in favor of req.user.customer
              mealType: 'LUNCH',
              scannedAt: new Date().toISOString(),
            },
            {
              idempotencyKey: 'att_off_cust_mess_007',
              scanMethod: 'CUSTOMER_SCANS_MESS',
              subjectType: 'MESS_SESSION_HASH',
              scanReference: expiredHash,
              mealType: 'LUNCH',
              scannedAt: new Date().toISOString(),
            },
          ],
        },
      });

      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.data.results[0].outcome, 'ALREADY_RECORDED');
      assert.equal(body.data.results[1].outcome, 'INVALID_QR');
      assert.equal(body.data.results[1].code, 'EXPIRED_QR');
    });

    await t.test('7. Temporary server/DB error returns retryable TEMPORARY_ERROR without exposing SQL details', async () => {
      forceTemporaryDbError = true;
      const staticHash = crypto.createHash('sha256').update(custActive.qrToken).digest('hex');
      const res = await dispatchRequest(app, {
        url: '/api/attendance/bulk-sync',
        headers: { Authorization: `Bearer ${staffToken}` },
        body: {
          scans: [
            {
              idempotencyKey: 'att_off_temp_err_008',
              scanMethod: 'STAFF_SCANS_CUSTOMER',
              subjectType: 'STATIC_QR_HASH',
              scanReference: staticHash,
              mealType: 'DINNER',
              scannedAt: new Date().toISOString(),
            },
          ],
        },
      });
      forceTemporaryDbError = false;

      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.data.results[0].outcome, 'TEMPORARY_ERROR');
      assert.equal(body.data.results[0].retryable, true);
      assert.doesNotMatch(body.data.results[0].reason, /ECONNRESET|PostgreSQL|prisma/i);
    });
  } finally {
    prisma.user.findUnique = origUserFindUnique;
    prisma.customer.findUnique = origCustomerFindUnique;
    prisma.subscription.findMany = origSubFindMany;
    prisma.mealRequest.findFirst = origMealReqFindFirst;
    prisma.attendance.create = origAttendanceCreate;
    prisma.attendance.findUnique = origAttendanceFindUnique;
    prisma.messQrSession.findUnique = origMessSessionFindUnique;
    prisma.auditLog.findFirst = origAuditFindFirst;
    prisma.auditLog.create = origAuditCreate;
    prisma.$queryRaw = origQueryRaw;
  }
});
