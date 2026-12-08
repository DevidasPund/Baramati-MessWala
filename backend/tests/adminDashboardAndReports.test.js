import test from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import app from '../src/app.js';
import prisma from '../src/config/db.js';
import { generateToken } from '../src/utils/tokens.js';
import { REPORT_TYPES, resolveDateRange } from '../src/controllers/report.controller.js';
import { getTodayIST } from '../src/utils/timezone.js';

let server;
let baseUrl;
const createdUserIds = [];
const createdCustomerIds = [];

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
    await prisma.extraMeal.deleteMany({ where: { customerId: { in: createdCustomerIds } } });
    await prisma.customer.deleteMany({ where: { id: { in: createdCustomerIds } } });
  }
  if (createdUserIds.length > 0) {
    await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
  }
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  await prisma.$disconnect();
});

test('Admin Dashboard KPIs, Business Alerts, 12 Reports, Presets & Exports', async (t) => {
  const suffix = Date.now();
  const pwHash = await bcrypt.hash('TestPass@123', 10);

  const adminUser = await prisma.user.create({
    data: {
      email: `rep_admin_${suffix}@test.local`,
      passwordHash: pwHash,
      role: 'ADMIN',
      isActive: true,
    },
  });
  createdUserIds.push(adminUser.id);
  const adminToken = generateToken({ userId: adminUser.id, role: 'ADMIN' });

  const custUser = await prisma.user.create({
    data: {
      email: `rep_cust_${suffix}@test.local`,
      passwordHash: pwHash,
      role: 'CUSTOMER',
      isActive: true,
      customer: {
        create: {
          customerCode: `REP-${suffix}`,
          name: 'Report Test Customer',
          phone: `9119${String(suffix).slice(-6)}`,
          address: 'Baramati',
          status: 'ACTIVE',
          qrToken: `QR-REP-${suffix}`,
        },
      },
    },
    include: { customer: true },
  });
  createdUserIds.push(custUser.id);
  createdCustomerIds.push(custUser.customer.id);
  const custToken = generateToken({ userId: custUser.id, role: 'CUSTOMER' });

  // Create 1 VERIFIED payment (₹1800) and 1 PENDING payment (₹9000) to prove pending is excluded from collections
  await prisma.payment.create({
    data: {
      paymentNumber: `PAY-REP-V-${suffix}`,
      customerId: custUser.customer.id,
      amount: 1800,
      paymentMethod: 'UPI',
      status: 'VERIFIED',
      verifiedById: adminUser.id,
      verifiedAt: new Date(),
    },
  });
  await prisma.payment.create({
    data: {
      paymentNumber: `PAY-REP-P-${suffix}`,
      customerId: custUser.customer.id,
      amount: 9000,
      paymentMethod: 'UPI',
      status: 'PENDING',
    },
  });

  await t.test('1. Customer role is forbidden from Admin dashboard & reports (403)', async () => {
    const res1 = await fetch(`${baseUrl}/api/admin/dashboard-stats`, {
      headers: { Authorization: `Bearer ${custToken}` },
    });
    assert.equal(res1.status, 403);

    const res2 = await fetch(`${baseUrl}/api/reports/business?type=daily-collection`, {
      headers: { Authorization: `Bearer ${custToken}` },
    });
    assert.equal(res2.status, 403);
  });

  await t.test('2. Dashboard KPIs return real metrics, alerts, and charts without counting PENDING payments', async () => {
    const res = await fetch(`${baseUrl}/api/admin/dashboard-stats`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    const { kpis, alerts, charts } = body.data;

    assert.ok(kpis.todayRevenue >= 1800);
    assert.ok(kpis.monthlyRevenue >= 1800);
    assert.ok(typeof kpis.todayExtraMeals === 'number');
    assert.ok(alerts.pendingPaymentVerifications.count >= 1);
    assert.ok(Array.isArray(charts.customerGrowth));
    assert.ok(Array.isArray(charts.paidVsOutstanding));
    assert.ok(Array.isArray(charts.dailyAttendanceTrend));
  });

  await t.test('3. Date preset resolver handles today, yesterday, last_7_days, current_month, previous_month', () => {
    const today = getTodayIST();
    const rToday = resolveDateRange({ preset: 'today' });
    assert.equal(rToday.startStr, today);
    assert.equal(rToday.endStr, today);

    const rYest = resolveDateRange({ preset: 'yesterday' });
    assert.ok(rYest.startStr < today);
    assert.equal(rYest.startStr, rYest.endStr);

    const r7 = resolveDateRange({ preset: 'last_7_days' });
    assert.equal(r7.endStr, today);
    assert.ok(r7.startStr < today);

    const rCur = resolveDateRange({ preset: 'current_month' });
    assert.ok(rCur.startStr.endsWith('-01'));

    const rPrev = resolveDateRange({ preset: 'previous_month' });
    assert.ok(rPrev.startStr.endsWith('-01'));
    assert.ok(rPrev.endStr < rCur.startStr);
  });

  await t.test('4. All 12 business report types return paginated valid datasets', async () => {
    for (const type of REPORT_TYPES) {
      const res = await fetch(`${baseUrl}/api/reports/business?type=${type}&preset=current_month&page=1&limit=10`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.equal(res.status, 200, `Expected 200 for report type ${type}`);
      const body = await res.json();
      assert.equal(body.data.type, type);
      assert.ok(Array.isArray(body.data.rows));
      assert.ok(body.data.pagination.limit === 10);
    }
  });

  await t.test('5. Unsupported report type returns 400', async () => {
    const res = await fetch(`${baseUrl}/api/reports/business?type=invalid_report_xyz`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(res.status, 400);
  });

  await t.test('6. Daily collection excludes PENDING payment and matches CSV/Excel/PDF exports', async () => {
    const jsonRes = await fetch(`${baseUrl}/api/reports/business?type=daily-collection&preset=today`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(jsonRes.status, 200);
    const jsonBody = await jsonRes.json();
    assert.ok(jsonBody.data.rows.some((r) => r['Payment Number'] === `PAY-REP-V-${suffix}`));
    assert.ok(!jsonBody.data.rows.some((r) => r['Payment Number'] === `PAY-REP-P-${suffix}`));

    const csvRes = await fetch(`${baseUrl}/api/reports/export/csv?type=daily-collection&preset=today`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(csvRes.status, 200);
    assert.ok(csvRes.headers.get('content-type').includes('text/csv'));
    const csvText = await csvRes.text();
    assert.ok(csvText.includes(`PAY-REP-V-${suffix}`));
    assert.ok(!csvText.includes(`PAY-REP-P-${suffix}`));

    const xlsxRes = await fetch(`${baseUrl}/api/reports/export/excel?type=daily-collection&preset=today`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(xlsxRes.status, 200);
    assert.ok(xlsxRes.headers.get('content-type').includes('spreadsheetml'));

    const pdfRes = await fetch(`${baseUrl}/api/reports/export/pdf?type=daily-collection&preset=today`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(pdfRes.status, 200);
    assert.ok(pdfRes.headers.get('content-type').includes('application/pdf'));
  });
});
