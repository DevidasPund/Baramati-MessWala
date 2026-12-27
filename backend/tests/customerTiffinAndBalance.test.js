import test from 'node:test';
import assert from 'node:assert/strict';
import app from '../src/app.js';
import prisma from '../src/config/db.js';
import { generateToken } from '../src/utils/tokens.js';
import { getTodayIST, getStartOfDayIST, getEndOfDayIST } from '../src/utils/timezone.js';

let server;
let baseUrl;
const createdUserIds = [];
const createdCustomerIds = [];
const createdPlanIds = [];

const authHeader = (token) => ({
  Authorization: `Bearer ${token}`,
  'Content-Type': 'application/json',
});

test.before(async () => {
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      baseUrl = `http://127.0.0.1:${server.address().port}`;
      resolve();
    });
  });
});

test.after(async () => {
  if (createdCustomerIds.length) {
    await prisma.attendance.deleteMany({ where: { customerId: { in: createdCustomerIds } } });
    await prisma.payment.deleteMany({ where: { customerId: { in: createdCustomerIds } } });
    await prisma.invoiceItem.deleteMany({ where: { invoice: { customerId: { in: createdCustomerIds } } } });
    await prisma.invoice.deleteMany({ where: { customerId: { in: createdCustomerIds } } });
    await prisma.subscription.deleteMany({ where: { customerId: { in: createdCustomerIds } } });
    await prisma.customer.deleteMany({ where: { id: { in: createdCustomerIds } } });
  }
  if (createdPlanIds.length) {
    await prisma.subscriptionPlan.deleteMany({ where: { id: { in: createdPlanIds } } });
  }
  if (createdUserIds.length) {
    await prisma.auditLog.deleteMany({ where: { userId: { in: createdUserIds } } });
    await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
  }
  if (server) {
    await new Promise((r) => server.close(r));
  }
  await prisma.$disconnect();
});

test('Customer List & Details: Monthly Tiffin Usage, Verified Paid, Remaining Balance, IST Month Bounds, Isolation & Duplicate Protection', async () => {
  const suffix = `${Date.now()}_${Math.floor(Math.random() * 1000)}`;
  const pwHash = '$2b$10$dummyhash000000000000000000000000000000000000000000';
  const today = getTodayIST();
  const [yStr, mStr] = today.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const prevMonthDate = new Date(Date.UTC(y, m - 2, 15, 12, 0, 0));
  const prevMonthStr = getTodayIST(prevMonthDate);
  const firstOfMonthStr = `${yStr}-${mStr}-01`;

  const adminUser = await prisma.user.create({
    data: { email: `tb_admin_${suffix}@test.local`, passwordHash: pwHash, role: 'ADMIN', isActive: true },
  });
  createdUserIds.push(adminUser.id);
  const adminToken = generateToken({ userId: adminUser.id, role: 'ADMIN' });

  const limitedPlan = await prisma.subscriptionPlan.create({
    data: {
      code: `TB_LIM_${suffix}`,
      name: `TB Limited Plan ${suffix}`,
      planType: 'MONTHLY',
      durationDays: 30,
      price: 3000,
      includedMeals: ['LUNCH', 'DINNER'],
      isActive: true,
    },
  });
  createdPlanIds.push(limitedPlan.id);

  // Customer 1: Limited plan (60 meals), 2 current-month attendances, 1 prev-month attendance, verified ₹1000, pending ₹500, remaining ₹2000
  const u1 = await prisma.user.create({
    data: { email: `tb_c1_${suffix}@test.local`, passwordHash: pwHash, role: 'CUSTOMER', isActive: true },
  });
  createdUserIds.push(u1.id);
  const c1 = await prisma.customer.create({
    data: {
      userId: u1.id,
      customerCode: `TB1-${String(suffix).slice(-4)}`,
      qrToken: `QR-TB1-${suffix}`,
      name: `TB_SEARCH One ${suffix}`,
      phone: `9610${String(suffix).slice(-6)}`,
      status: 'APPROVED',
    },
  });
  createdCustomerIds.push(c1.id);
  const c1Token = generateToken({ userId: u1.id, role: 'CUSTOMER', customerId: c1.id });

  await prisma.subscription.create({
    data: {
      customerId: c1.id,
      planId: limitedPlan.id,
      status: 'ACTIVE',
      startDate: getStartOfDayIST(firstOfMonthStr),
      endDate: getEndOfDayIST(today),
      amount: 3000,
    },
  });

  const inv1 = await prisma.invoice.create({
    data: {
      invoiceNumber: `INV-TB1-${suffix}`,
      customerId: c1.id,
      billingMonth: m,
      billingYear: y,
      periodStart: getStartOfDayIST(firstOfMonthStr),
      periodEnd: getEndOfDayIST(today),
      dueDate: new Date(Date.now() + 5 * 86400000),
      totalAmount: 3000,
      paidAmount: 1000,
      balanceDue: 2000,
      status: 'PARTIALLY_PAID',
    },
  });

  await prisma.payment.createMany({
    data: [
      {
        paymentNumber: `PAY-TB1V-${suffix}`,
        invoiceId: inv1.id,
        customerId: c1.id,
        amount: 1000,
        paymentMethod: 'UPI',
        status: 'VERIFIED',
        verifiedAt: new Date(),
      },
      {
        paymentNumber: `PAY-TB1P-${suffix}`,
        invoiceId: inv1.id,
        customerId: c1.id,
        amount: 500,
        paymentMethod: 'UPI',
        status: 'PENDING',
      },
    ],
  });

  await prisma.attendance.createMany({
    data: [
      { customerId: c1.id, date: today, mealType: 'LUNCH', isVerified: true },
      { customerId: c1.id, date: firstOfMonthStr, mealType: 'DINNER', isVerified: true },
      { customerId: c1.id, date: prevMonthStr, mealType: 'LUNCH', isVerified: true }, // Prior month -> excluded from current month
    ],
  });

  // Duplicate attendance protection check
  await assert.rejects(
    () =>
      prisma.attendance.create({
        data: { customerId: c1.id, date: today, mealType: 'LUNCH', isVerified: true },
      }),
    (err) => err.code === 'P2002'
  );

  // Customer 2: No attendance, no plan (unlimited/no limit), fully paid
  const u2 = await prisma.user.create({
    data: { email: `tb_c2_${suffix}@test.local`, passwordHash: pwHash, role: 'CUSTOMER', isActive: true },
  });
  createdUserIds.push(u2.id);
  const c2 = await prisma.customer.create({
    data: {
      userId: u2.id,
      customerCode: `TB2-${String(suffix).slice(-4)}`,
      qrToken: `QR-TB2-${suffix}`,
      name: `TB_SEARCH Two ${suffix}`,
      phone: `9620${String(suffix).slice(-6)}`,
      status: 'APPROVED',
    },
  });
  createdCustomerIds.push(c2.id);

  await prisma.invoice.create({
    data: {
      invoiceNumber: `INV-TB2-${suffix}`,
      customerId: c2.id,
      billingMonth: m,
      billingYear: y,
      periodStart: getStartOfDayIST(firstOfMonthStr),
      periodEnd: getEndOfDayIST(today),
      dueDate: new Date(),
      totalAmount: 1500,
      paidAmount: 1500,
      balanceDue: 0,
      status: 'PAID',
    },
  });
  await prisma.payment.create({
    data: {
      paymentNumber: `PAY-TB2V-${suffix}`,
      customerId: c2.id,
      amount: 1500,
      paymentMethod: 'CASH',
      status: 'VERIFIED',
      verifiedAt: new Date(),
    },
  });

  // Verify Customer List API
  const listRes = await fetch(`${baseUrl}/api/customers?search=TB_SEARCH&limit=20`, {
    headers: authHeader(adminToken),
  });
  assert.equal(listRes.status, 200);
  const listJson = await listRes.json();
  const row1 = listJson.data.customers.find((r) => r.id === c1.id);
  const row2 = listJson.data.customers.find((r) => r.id === c2.id);

  assert.equal(row1.monthlyTiffinsUsed, 2); // Only current IST month (today LUNCH + 1st DINNER)
  assert.equal(row1.verifiedPaidAmount, 1000); // Pending ₹500 NOT counted
  assert.equal(row1.pendingVerificationAmount, 500);
  assert.equal(row1.pendingBalance, 2000);
  assert.equal(row1.paymentStatus, 'PENDING');

  assert.equal(row2.monthlyTiffinsUsed, 0);
  assert.equal(row2.verifiedPaidAmount, 1500);
  assert.equal(row2.pendingBalance, 0);
  assert.equal(row2.paymentStatus, 'PAID');

  // Verify Customer Details API (C1 with limit, C2 without limit)
  const [det1Res, det2Res] = await Promise.all([
    fetch(`${baseUrl}/api/customers/${c1.id}`, { headers: authHeader(adminToken) }),
    fetch(`${baseUrl}/api/customers/${c2.id}`, { headers: authHeader(adminToken) }),
  ]);
  const det1 = (await det1Res.json()).data.customer;
  const det2 = (await det2Res.json()).data.customer;

  assert.equal(det1.monthlyTiffinSummary.monthlyAllowance, 60);
  assert.equal(det1.monthlyTiffinSummary.consumedThisMonth, 2);
  assert.equal(det1.monthlyTiffinSummary.remainingTiffins, 58);
  assert.equal(det1.monthlyTiffinSummary.lunchCount, 1);
  assert.equal(det1.monthlyTiffinSummary.dinnerCount, 1);
  assert.equal(det1.monthlyTiffinSummary.attendancePercentage, 3);
  assert.equal(det1.paymentSummary.totalSubscriptionAmount, 3000);
  assert.equal(det1.paymentSummary.totalVerifiedPayments, 1000);
  assert.equal(det1.paymentSummary.remainingAmountDue, 2000);
  assert.equal(det1.paymentSummary.pendingVerificationAmount, 500);

  assert.equal(det2.monthlyTiffinSummary.monthlyAllowance, null);
  assert.equal(det2.monthlyTiffinSummary.remainingTiffins, null);
  assert.equal(det2.monthlyTiffinSummary.consumedThisMonth, 0);
  assert.equal(det2.paymentSummary.remainingAmountDue, 0);

  // Customer isolation check: Customer 1 cannot access Admin list or Customer 2 details
  const isoList = await fetch(`${baseUrl}/api/customers`, { headers: authHeader(c1Token) });
  assert.equal(isoList.status, 403);
  const isoDet = await fetch(`${baseUrl}/api/customers/${c2.id}`, { headers: authHeader(c1Token) });
  assert.equal(isoDet.status, 403);
});
