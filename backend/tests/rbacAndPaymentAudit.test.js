import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'http';
import net from 'net';

import app from '../src/app.js';
import prisma from '../src/config/db.js';
import { generateToken } from '../src/utils/tokens.js';
import { whatsappService } from '../src/integrations/whatsapp.js';

function dispatchRequest(appInstance, { method = 'GET', url = '/', headers = {}, body = null }) {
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

test('RBAC & Transactional Payment Audit Security Suite (14 Scenarios)', async (t) => {
  const users = [
    {
      id: 'usr-admin-1',
      email: 'owner@test.local',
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
      staff: { id: 'staff-1', name: 'Ramesh Staff', staffCode: 'STF-01' },
    },
    {
      id: 'usr-cust-a',
      email: 'custa@test.local',
      role: 'CUSTOMER',
      isActive: true,
      mustChangePassword: false,
      customer: {
        id: 'cust-a',
        name: 'Customer A',
        customerCode: 'BMW-A',
        phone: '9876500001',
        status: 'ACTIVE',
        advanceBalance: 0,
      },
      staff: null,
    },
    {
      id: 'usr-cust-b',
      email: 'custb@test.local',
      role: 'CUSTOMER',
      isActive: true,
      mustChangePassword: false,
      customer: {
        id: 'cust-b',
        name: 'Customer B',
        customerCode: 'BMW-B',
        phone: '9876500002',
        status: 'ACTIVE',
        advanceBalance: 0,
      },
      staff: null,
    },
  ];

  const state = {
    failNextAuditInsert: false,
    auditSeq: 1,
    payments: [
      {
        id: 'pay-pending-approve',
        paymentNumber: 'PAY-2026-0001',
        customerId: 'cust-a',
        invoiceId: 'inv-a',
        amount: 1800,
        paymentMethod: 'UPI',
        transactionRef: 'UTR111111',
        screenshotUrl: 'storage://payment-screenshots/cust-a/secret.png',
        status: 'PENDING',
        verifiedById: null,
        verifiedAt: null,
        notes: 'Customer UPI payment',
        createdAt: new Date(),
      },
      {
        id: 'pay-pending-reject',
        paymentNumber: 'PAY-2026-0002',
        customerId: 'cust-a',
        invoiceId: 'inv-a',
        amount: 1800,
        paymentMethod: 'UPI',
        transactionRef: 'UTR222222',
        screenshotUrl: 'storage://payment-screenshots/cust-a/secret2.png',
        status: 'PENDING',
        verifiedById: null,
        verifiedAt: null,
        notes: 'Duplicate screenshot check',
        createdAt: new Date(),
      },
      {
        id: 'pay-pending-rollback',
        paymentNumber: 'PAY-2026-0003',
        customerId: 'cust-b',
        invoiceId: null,
        amount: 3500,
        paymentMethod: 'UPI',
        transactionRef: 'UTR333333',
        screenshotUrl: 'storage://payment-screenshots/cust-b/secret3.png',
        status: 'PENDING',
        verifiedById: null,
        verifiedAt: null,
        notes: 'Rollback test payment',
        createdAt: new Date(),
      },
      {
        id: 'pay-verified-b',
        paymentNumber: 'PAY-2026-0004',
        customerId: 'cust-b',
        invoiceId: null,
        amount: 3500,
        paymentMethod: 'UPI',
        status: 'VERIFIED',
        verifiedById: 'usr-admin-1',
        verifiedAt: new Date(),
        screenshotUrl: 'storage://payment-screenshots/cust-b/priv.png',
        createdAt: new Date(),
      },
    ],
    invoices: [
      {
        id: 'inv-a',
        invoiceNumber: 'INV-2026-0001',
        customerId: 'cust-a',
        totalAmount: 1800,
        paidAmount: 0,
        balanceDue: 1800,
        status: 'PENDING',
      },
    ],
    subscriptions: [
      {
        id: 'sub-a',
        customerId: 'cust-a',
        status: 'ACTIVE',
        startDate: new Date(Date.now() - 86400000),
        endDate: new Date(Date.now() + 20 * 86400000),
        plan: { name: '1 Time Meal Plan', includedMeals: ['LUNCH'] },
      },
    ],
    attendances: [],
    auditLogs: [],
  };

  const originals = {
    userFindUnique: prisma.user.findUnique,
    paymentFindUnique: prisma.payment.findUnique,
    paymentFindMany: prisma.payment.findMany,
    paymentCount: prisma.payment.count,
    paymentUpdateMany: prisma.payment.updateMany,
    invoiceFindUnique: prisma.invoice.findUnique,
    invoiceUpdate: prisma.invoice.update,
    customerFindUnique: prisma.customer.findUnique,
    customerUpdate: prisma.customer.update,
    subscriptionFindMany: prisma.subscription.findMany,
    mealRequestFindFirst: prisma.mealRequest.findFirst,
    attendanceFindFirst: prisma.attendance.findFirst,
    attendanceFindMany: prisma.attendance.findMany,
    attendanceCount: prisma.attendance.count,
    attendanceCreate: prisma.attendance.create,
    auditLogCreate: prisma.auditLog.create,
    auditLogFindMany: prisma.auditLog.findMany,
    auditLogCount: prisma.auditLog.count,
    businessSettingsFindUnique: prisma.businessSettings.findUnique,
    messQrDeleteMany: prisma.messQrSession.deleteMany,
    messQrFindFirst: prisma.messQrSession.findFirst,
    messQrCreate: prisma.messQrSession.create,
    transaction: prisma.$transaction,
    sendWhatsapp: whatsappService.sendNotification,
  };

  whatsappService.sendNotification = async () => ({ status: 'MOCKED' });

  const buildTxProxy = (snapshot) => ({
    payment: {
      updateMany: async ({ where, data }) => {
        let count = 0;
        for (const p of snapshot.payments) {
          if (p.id === where.id && (!where.status || p.status === where.status)) {
            Object.assign(p, data);
            count++;
          }
        }
        return { count };
      },
      findUnique: async ({ where }) => {
        const p = snapshot.payments.find((row) => row.id === where.id);
        if (!p) return null;
        return {
          ...p,
          customer: users.find((u) => u.customer?.id === p.customerId)?.customer || null,
          invoice: snapshot.invoices.find((inv) => inv.id === p.invoiceId) || null,
        };
      },
    },
    invoice: {
      findUnique: async ({ where }) => snapshot.invoices.find((inv) => inv.id === where.id) || null,
      update: async ({ where, data }) => {
        const inv = snapshot.invoices.find((row) => row.id === where.id);
        if (!inv) return null;
        Object.assign(inv, data);
        return { ...inv };
      },
    },
    customer: {
      update: async ({ where, data }) => {
        const cust = users.find((u) => u.customer?.id === where.id)?.customer;
        if (!cust) return null;
        if (data.advanceBalance?.increment) {
          cust.advanceBalance += Number(data.advanceBalance.increment);
        }
        return { ...cust };
      },
    },
    auditLog: {
      create: async ({ data }) => {
        if (state.failNextAuditInsert) {
          state.failNextAuditInsert = false;
          throw new Error('SIMULATED_AUDIT_LOG_FAILURE');
        }
        const entry = { id: `audit-${state.auditSeq++}`, createdAt: new Date(), ...data };
        snapshot.auditLogs.push(entry);
        return entry;
      },
    },
  });

  prisma.user.findUnique = async ({ where }) => users.find((u) => u.id === where.id) || null;
  prisma.payment.findUnique = async ({ where }) => {
    const p = state.payments.find((row) => row.id === where.id);
    if (!p) return null;
    return {
      ...p,
      customer: users.find((u) => u.customer?.id === p.customerId)?.customer || null,
      invoice: state.invoices.find((inv) => inv.id === p.invoiceId) || null,
    };
  };
  prisma.payment.findMany = async ({ where = {} } = {}) =>
    state.payments.filter((p) => !where.customerId || p.customerId === where.customerId);
  prisma.payment.count = async ({ where = {} } = {}) =>
    state.payments.filter((p) => !where.customerId || p.customerId === where.customerId).length;
  prisma.customer.findUnique = async ({ where }) => {
    const cust = users.find((u) => u.customer?.id === where.id || u.customer?.qrToken === where.qrToken)?.customer;
    return cust ? { ...cust, user: { id: 'usr-cust-a', role: 'CUSTOMER', isActive: true } } : null;
  };
  prisma.subscription.findMany = async ({ where }) =>
    state.subscriptions.filter((s) => s.customerId === where.customerId && s.status === where.status);
  prisma.mealRequest.findFirst = async () => null;
  prisma.attendance.findFirst = async ({ where }) =>
    state.attendances.find(
      (a) => a.customerId === where.customerId && a.date === where.date && a.mealType === where.mealType
    ) || null;
  prisma.attendance.findMany = async () => state.attendances;
  prisma.attendance.count = async () => state.attendances.length;
  prisma.attendance.create = async ({ data }) => {
    const row = { id: `att-${state.attendances.length + 1}`, ...data, customer: users[2].customer };
    state.attendances.push(row);
    return row;
  };
  prisma.auditLog.create = async ({ data }) => {
    const row = { id: `audit-${state.auditSeq++}`, createdAt: new Date(), ...data };
    state.auditLogs.push(row);
    return row;
  };
  prisma.auditLog.findMany = async ({ where = {} } = {}) =>
    state.auditLogs.filter(
      (a) => (!where.entity || a.entity === where.entity) && (!where.entityId || a.entityId === where.entityId)
    );
  prisma.auditLog.count = async () => state.auditLogs.length;
  prisma.businessSettings.findUnique = async () => null;
  prisma.messQrSession.deleteMany = async () => ({ count: 0 });
  prisma.messQrSession.findFirst = async () => ({
    id: 'qr-sess-1',
    token: 'bmw_sess_test_123',
    mealType: 'LUNCH',
    date: '2026-12-15',
    expiresAt: new Date(Date.now() + 600000),
  });
  prisma.messQrSession.create = async ({ data }) => ({ id: 'qr-sess-1', ...data });
  prisma.$transaction = async (fn) => {
    const snapshot = {
      payments: state.payments.map((p) => ({ ...p })),
      invoices: state.invoices.map((i) => ({ ...i })),
      auditLogs: state.auditLogs.map((a) => ({ ...a })),
    };
    const res = await fn(buildTxProxy(snapshot));
    state.payments = snapshot.payments;
    state.invoices = snapshot.invoices;
    state.auditLogs = snapshot.auditLogs;
    return res;
  };

  t.after(() => {
    prisma.user.findUnique = originals.userFindUnique;
    prisma.payment.findUnique = originals.paymentFindUnique;
    prisma.payment.findMany = originals.paymentFindMany;
    prisma.payment.count = originals.paymentCount;
    prisma.payment.updateMany = originals.paymentUpdateMany;
    prisma.invoice.findUnique = originals.invoiceFindUnique;
    prisma.invoice.update = originals.invoiceUpdate;
    prisma.customer.findUnique = originals.customerFindUnique;
    prisma.customer.update = originals.customerUpdate;
    prisma.subscription.findMany = originals.subscriptionFindMany;
    prisma.mealRequest.findFirst = originals.mealRequestFindFirst;
    prisma.attendance.findFirst = originals.attendanceFindFirst;
    prisma.attendance.findMany = originals.attendanceFindMany;
    prisma.attendance.count = originals.attendanceCount;
    prisma.attendance.create = originals.attendanceCreate;
    prisma.auditLog.create = originals.auditLogCreate;
    prisma.auditLog.findMany = originals.auditLogFindMany;
    prisma.auditLog.count = originals.auditLogCount;
    prisma.businessSettings.findUnique = originals.businessSettingsFindUnique;
    prisma.messQrSession.deleteMany = originals.messQrDeleteMany;
    prisma.messQrSession.findFirst = originals.messQrFindFirst;
    prisma.messQrSession.create = originals.messQrCreate;
    prisma.$transaction = originals.transaction;
    whatsappService.sendNotification = originals.sendWhatsapp;
  });

  const adminToken = generateToken({ userId: 'usr-admin-1', role: 'ADMIN' });
  const staffToken = generateToken({ userId: 'usr-staff-1', role: 'STAFF' });
  const custAToken = generateToken({ userId: 'usr-cust-a', role: 'CUSTOMER' });

  await t.test('1. Unauthenticated request rejected with 401', async () => {
    const res = await dispatchRequest(app, { method: 'GET', url: '/api/payments' });
    assert.equal(res.status, 401);
  });

  await t.test('2-3. Customer denied admin APIs and payment approval with 403', async () => {
    const adminRes = await dispatchRequest(app, {
      method: 'GET',
      url: '/api/admin/dashboard-stats',
      headers: { Authorization: `Bearer ${custAToken}` },
    });
    assert.equal(adminRes.status, 403);

    const approveRes = await dispatchRequest(app, {
      method: 'PUT',
      url: '/api/payments/pay-pending-approve/verify',
      headers: { Authorization: `Bearer ${custAToken}` },
      body: { status: 'VERIFIED' },
    });
    assert.equal(approveRes.status, 403);

    const auditReadRes = await dispatchRequest(app, {
      method: 'GET',
      url: '/api/admin/audit-logs',
      headers: { Authorization: `Bearer ${custAToken}` },
    });
    assert.equal(auditReadRes.status, 403);
  });

  await t.test('4. Staff denied owner-only operations (settings, staff, reports, exports, invoices, payments, payment verify)', async () => {
    const ownerEndpoints = [
      { method: 'GET', url: '/api/settings' },
      { method: 'GET', url: '/api/staff' },
      { method: 'GET', url: '/api/reports/analytics' },
      { method: 'GET', url: '/api/attendance/export/excel' },
      { method: 'GET', url: '/api/invoices' },
      { method: 'GET', url: '/api/payments' },
      { method: 'PUT', url: '/api/payments/pay-pending-approve/verify', body: { status: 'VERIFIED' } },
      { method: 'GET', url: '/api/admin/audit-logs' },
    ];
    for (const ep of ownerEndpoints) {
      const res = await dispatchRequest(app, {
        ...ep,
        headers: { Authorization: `Bearer ${staffToken}` },
      });
      assert.equal(res.status, 403, `Expected 403 for STAFF on ${ep.method} ${ep.url}`);
    }
  });

  await t.test('5, 7, 9, 11. Authorized admin approves payment, records safe transactional audit, and duplicate approval creates NO duplicate audit', async () => {
    const approveRes = await dispatchRequest(app, {
      method: 'PUT',
      url: '/api/payments/pay-pending-approve/verify',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: { status: 'VERIFIED', notes: 'Verified on Axis bank statement' },
    });
    assert.equal(approveRes.status, 200);

    const payment = state.payments.find((p) => p.id === 'pay-pending-approve');
    assert.equal(payment.status, 'VERIFIED');
    assert.equal(state.invoices[0].status, 'PAID');
    assert.equal(state.invoices[0].balanceDue, 0);

    const auditEntries = state.auditLogs.filter((a) => a.entityId === 'pay-pending-approve');
    assert.equal(auditEntries.length, 1);
    assert.equal(auditEntries[0].action, 'PAYMENT_VERIFIED');
    assert.equal(auditEntries[0].details.actorUserId, 'usr-admin-1');
    assert.equal(auditEntries[0].details.actorRole, 'ADMIN');
    assert.equal(auditEntries[0].details.actionType, 'PAYMENT_APPROVED');
    assert.equal(auditEntries[0].details.paymentId, 'pay-pending-approve');
    assert.equal(auditEntries[0].details.previousStatus, 'PENDING');
    assert.equal(auditEntries[0].details.newStatus, 'VERIFIED');
    assert.equal(auditEntries[0].details.reason, 'Verified on Axis bank statement');
    assert.equal(auditEntries[0].details.screenshotUrl, undefined);

    // 11. Duplicate approval returns 409 and creates NO duplicate audit record
    const dupRes = await dispatchRequest(app, {
      method: 'PUT',
      url: '/api/payments/pay-pending-approve/verify',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: { status: 'VERIFIED', notes: 'Retry' },
    });
    assert.equal(dupRes.status, 409);
    assert.equal(state.auditLogs.filter((a) => a.entityId === 'pay-pending-approve').length, 1);
  });

  await t.test('6, 8, 9. Authorized admin rejects payment and records previous/new status & rejection reason', async () => {
    const rejectRes = await dispatchRequest(app, {
      method: 'PUT',
      url: '/api/payments/pay-pending-reject/verify',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: { status: 'REJECTED', notes: 'UTR mismatch' },
    });
    assert.equal(rejectRes.status, 200);

    const payment = state.payments.find((p) => p.id === 'pay-pending-reject');
    assert.equal(payment.status, 'REJECTED');

    const auditEntries = state.auditLogs.filter((a) => a.entityId === 'pay-pending-reject');
    assert.equal(auditEntries.length, 1);
    assert.equal(auditEntries[0].action, 'PAYMENT_REJECTED');
    assert.equal(auditEntries[0].details.previousStatus, 'PENDING');
    assert.equal(auditEntries[0].details.newStatus, 'REJECTED');
    assert.equal(auditEntries[0].details.reason, 'UTR mismatch');
  });

  await t.test('10. Audit insertion failure atomically rolls back payment status change', async () => {
    state.failNextAuditInsert = true;
    const res = await dispatchRequest(app, {
      method: 'PUT',
      url: '/api/payments/pay-pending-rollback/verify',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: { status: 'VERIFIED', notes: 'Should roll back' },
    });
    assert.equal(res.status, 500);

    const payment = state.payments.find((p) => p.id === 'pay-pending-rollback');
    assert.equal(payment.status, 'PENDING', 'Payment status must roll back to PENDING when audit fails');
    assert.equal(state.auditLogs.filter((a) => a.entityId === 'pay-pending-rollback').length, 0);
  });

  await t.test('12. Customer cannot access another customer payment (screenshot/receipt/query)', async () => {
    const screenshotRes = await dispatchRequest(app, {
      method: 'GET',
      url: '/api/payments/pay-verified-b/screenshot',
      headers: { Authorization: `Bearer ${custAToken}` },
    });
    assert.equal(screenshotRes.status, 403);

    const receiptRes = await dispatchRequest(app, {
      method: 'GET',
      url: '/api/payments/pay-verified-b/receipt/pdf',
      headers: { Authorization: `Bearer ${custAToken}` },
    });
    assert.equal(receiptRes.status, 403);

    const listQueryRes = await dispatchRequest(app, {
      method: 'GET',
      url: '/api/payments?customerId=cust-b',
      headers: { Authorization: `Bearer ${custAToken}` },
    });
    assert.equal(listQueryRes.status, 403);
  });

  await t.test('13. Audit logs cannot be modified or deleted through public/admin APIs', async () => {
    const endpoints = [
      { method: 'POST', url: '/api/admin/audit-logs', body: { action: 'TAMPER' } },
      { method: 'PUT', url: '/api/admin/audit-logs/audit-1', body: { action: 'TAMPER' } },
      { method: 'DELETE', url: '/api/admin/audit-logs/audit-1' },
      { method: 'DELETE', url: '/api/payments/pay-verified-b/audit-logs' },
    ];
    for (const ep of endpoints) {
      const res = await dispatchRequest(app, {
        ...ep,
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.ok([404, 405].includes(res.status), `Expected 404/405 for ${ep.method} ${ep.url}, got ${res.status}`);
    }
  });

  await t.test('14. Authorized staff attendance operations continue working', async () => {
    const listRes = await dispatchRequest(app, {
      method: 'GET',
      url: '/api/attendance?limit=10',
      headers: { Authorization: `Bearer ${staffToken}` },
    });
    assert.equal(listRes.status, 200);

    const sessionRes = await dispatchRequest(app, {
      method: 'GET',
      url: '/api/attendance/mess-qr-session',
      headers: { Authorization: `Bearer ${staffToken}` },
    });
    assert.equal(sessionRes.status, 200);
  });
});
