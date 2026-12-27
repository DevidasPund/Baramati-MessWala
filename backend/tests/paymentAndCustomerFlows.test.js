import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import bcrypt from 'bcryptjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Explicitly bind isolated staging PostgreSQL BEFORE importing Prisma/app
dotenv.config({ path: path.resolve(__dirname, '../.env.staging'), override: true });
const dbUrl = process.env.DATABASE_URL || '';
if (
  (!dbUrl.includes('127.0.0.1:5432/messmate_staging') && !dbUrl.includes('127.0.0.1:5433')) ||
  dbUrl.includes('supabase.co')
) {
  console.error('SAFETY ABORT: paymentAndCustomerFlows must run strictly against local staging PostgreSQL (messmate_staging)');
  process.exit(1);
}

const { default: prisma } = await import('../src/config/db.js');
const { default: app } = await import('../src/app.js');

let server;
let baseUrl;
let adminToken;
let custAToken;
let custBToken;
let planRecord;

const uniqueTag = crypto.randomBytes(3).toString('hex');
const custAPhone = `91${Math.floor(10000000 + Math.random() * 89999999)}`;
const custBPhone = `92${Math.floor(10000000 + Math.random() * 89999999)}`;
let custA;
let custB;

async function reqJson(method, path, body = null, token = null, headers = {}) {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text };
  }
  return { status: res.status, data: json };
}

describe('Customer & Payment Financial Accuracy Suite (Scenarios A–J)', () => {
  before(async () => {
    await new Promise((resolve) => {
      server = http.createServer(app);
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });

    planRecord = await prisma.subscriptionPlan.findFirst({ where: { isActive: true } });
    if (!planRecord) {
      planRecord = await prisma.subscriptionPlan.create({
        data: {
          name: `Test Plan ${uniqueTag}`,
          code: `TP-${uniqueTag}`,
          price: 3000,
          durationDays: 30,
          includedMeals: ['LUNCH', 'DINNER'],
          isActive: true,
        },
      });
    }

    const adminEmail = `qa_pay_admin_${uniqueTag}@baramatimesswala.com`;
    const adminHash = await bcrypt.hash('AdminQa@2026', 10);
    await prisma.user.create({
      data: { email: adminEmail, passwordHash: adminHash, role: 'ADMIN', isActive: true },
    });
    const adminLogin = await reqJson('POST', '/api/auth/login', {
      emailOrPhone: adminEmail,
      password: 'AdminQa@2026',
    });
    adminToken = adminLogin.data?.data?.token;
    assert.ok(adminToken, 'Admin login token required');

    // Create Customer A via Admin API with Unpaid Invoice
    const createA = await reqJson(
      'POST',
      '/api/customers',
      {
        name: `Financial Customer A ${uniqueTag}`,
        phone: custAPhone,
        planId: planRecord.id,
        initialPaymentMethod: '',
        initialPin: '4321',
        advanceDeposit: 200,
      },
      adminToken
    );
    assert.equal(createA.status, 201);
    custA = createA.data.data;

    // Create Customer B via Admin API for IDOR checks
    const createB = await reqJson(
      'POST',
      '/api/customers',
      {
        name: `Financial Customer B ${uniqueTag}`,
        phone: custBPhone,
        planId: planRecord.id,
        initialPaymentMethod: '',
        initialPin: '4321',
      },
      adminToken
    );
    assert.equal(createB.status, 201);
    custB = createB.data.data;

    const loginA = await reqJson('POST', '/api/auth/login', { emailOrPhone: custAPhone, password: '4321' });
    const tempTokenA = loginA.data?.data?.token;
    assert.ok(tempTokenA, 'Customer A initial login token required');
    assert.equal(loginA.data?.data?.user?.mustChangePassword, true);
    const chgA = await reqJson(
      'POST',
      '/api/auth/change-password',
      { currentPassword: '4321', newPassword: 'StrongPass@123', confirmPassword: 'StrongPass@123' },
      tempTokenA
    );
    assert.equal(chgA.status, 200);
    const reloginA = await reqJson('POST', '/api/auth/login', { emailOrPhone: custAPhone, password: 'StrongPass@123' });
    custAToken = reloginA.data?.data?.token;
    assert.equal(reloginA.data?.data?.user?.mustChangePassword, false);

    const loginB = await reqJson('POST', '/api/auth/login', { emailOrPhone: custBPhone, password: '4321' });
    const tempTokenB = loginB.data?.data?.token;
    assert.ok(tempTokenB, 'Customer B initial login token required');
    assert.equal(loginB.data?.data?.user?.mustChangePassword, true);
    const chgB = await reqJson(
      'POST',
      '/api/auth/change-password',
      { currentPassword: '4321', newPassword: 'StrongPass@123', confirmPassword: 'StrongPass@123' },
      tempTokenB
    );
    assert.equal(chgB.status, 200);
    const reloginB = await reqJson('POST', '/api/auth/login', { emailOrPhone: custBPhone, password: 'StrongPass@123' });
    custBToken = reloginB.data?.data?.token;
    assert.equal(reloginB.data?.data?.user?.mustChangePassword, false);

    assert.ok(custAToken && custBToken);
  });

  after(async () => {
    for (const cObj of [custA?.customer, custB?.customer]) {
      if (!cObj?.id) continue;
      await prisma.payment.deleteMany({ where: { customerId: cObj.id } });
      await prisma.invoiceItem.deleteMany({ where: { invoice: { customerId: cObj.id } } });
      await prisma.invoice.deleteMany({ where: { customerId: cObj.id } });
      await prisma.subscription.deleteMany({ where: { customerId: cObj.id } });
      await prisma.customer.delete({ where: { id: cObj.id } }).catch(() => {});
      if (cObj.userId) await prisma.user.delete({ where: { id: cObj.userId } }).catch(() => {});
    }
    await prisma.user.deleteMany({ where: { email: `qa_pay_admin_${uniqueTag}@baramatimesswala.com` } });
    if (server) server.close();
  });

  test('Scenarios B, C, E, F, G, J: Partial payment, idempotency, double-verify lock, receipt PDF & IDOR checks', async () => {
    const invA = custA.invoice;
    const planPrice = Number(invA.totalAmount);
    assert.ok(planPrice > 100);

    // Scenario E (duplicate idempotencyKey): Submit identical manual payment twice
    const idemKey = `test-idem-${uniqueTag}`;
    const partAmt = Math.floor(planPrice / 2);
    const pay1 = await reqJson(
      'POST',
      '/api/payments/manual-record',
      {
        customerId: custA.customer.id,
        invoiceId: invA.id,
        amount: partAmt,
        paymentMethod: 'CASH',
        idempotencyKey: idemKey,
        remarks: 'Scenario B partial cash',
      },
      adminToken
    );
    assert.equal(pay1.status, 201);

    const payDup = await reqJson(
      'POST',
      '/api/payments/manual-record',
      {
        customerId: custA.customer.id,
        invoiceId: invA.id,
        amount: partAmt,
        paymentMethod: 'CASH',
        idempotencyKey: idemKey,
      },
      adminToken
    );
    assert.equal(payDup.status, 200);
    assert.equal(payDup.data.data.isIdempotent, true);

    // Verify PARTIALLY_PAID balance
    const invCheck1 = await reqJson('GET', `/api/invoices/${invA.id}`, null, adminToken);
    assert.equal(invCheck1.data.data.invoice.status, 'PARTIALLY_PAID');
    assert.equal(Number(invCheck1.data.data.invoice.balanceDue), planPrice - partAmt);

    // Scenario C & F: Customer submits pending UTR payment; duplicate UTR is blocked; concurrent double-verify blocked
    const remAmt = planPrice - partAmt;
    const utrRef = `UTR-${uniqueTag}-999`;

    // Cross-customer invoice IDOR blocked (Customer B cannot submit payment for Customer A's invoice)
    const idorPay = await reqJson(
      'POST',
      '/api/payments',
      { invoiceId: invA.id, amount: 100, paymentMethod: 'UPI', transactionRef: `IDOR-${uniqueTag}` },
      custBToken
    );
    assert.equal(idorPay.status, 403);

    const custSubmit = await reqJson(
      'POST',
      '/api/payments',
      { invoiceId: invA.id, amount: remAmt, paymentMethod: 'UPI', transactionRef: utrRef },
      custAToken
    );
    assert.equal(custSubmit.status, 201);
    const pendingId = custSubmit.data.data.payment.id;
    assert.equal(custSubmit.data.data.payment.status, 'PENDING');

    // Duplicate UTR blocked with 409
    const dupUtr = await reqJson(
      'POST',
      '/api/payments',
      { invoiceId: invA.id, amount: remAmt, paymentMethod: 'UPI', transactionRef: utrRef },
      custAToken
    );
    assert.equal(dupUtr.status, 409);

    // Unverified payment cannot download receipt PDF (400)
    const unverifiedPdf = await fetch(`${baseUrl}/api/payments/${pendingId}/receipt/pdf`, {
      headers: { Authorization: `Bearer ${custAToken}` },
    });
    assert.equal(unverifiedPdf.status, 400);

    // Concurrent double verify: only ONE succeeds (200), second returns 409
    const [v1, v2] = await Promise.all([
      reqJson('PUT', `/api/payments/${pendingId}/verify`, { status: 'VERIFIED', notes: 'Bank confirmed' }, adminToken),
      reqJson('PUT', `/api/payments/${pendingId}/verify`, { status: 'VERIFIED', notes: 'Second click' }, adminToken),
    ]);
    const statuses = [v1.status, v2.status].sort();
    assert.deepEqual(statuses, [200, 409]);

    // Scenario A & G: Invoice is now strictly PAID with balanceDue === 0
    const invFinal = await reqJson('GET', `/api/invoices/${invA.id}`, null, adminToken);
    assert.equal(invFinal.data.data.invoice.status, 'PAID');
    assert.equal(Number(invFinal.data.data.invoice.balanceDue), 0);

    // Scenario J: Receipt PDF works for owner/Customer A and blocks Customer B (403)
    const receiptA = await fetch(`${baseUrl}/api/payments/${pendingId}/receipt/pdf`, {
      headers: { Authorization: `Bearer ${custAToken}` },
    });
    assert.equal(receiptA.status, 200);
    const pdfBuf = await receiptA.arrayBuffer();
    assert.ok(Buffer.from(pdfBuf).toString('utf8', 0, 5).startsWith('%PDF-'));

    const receiptB = await fetch(`${baseUrl}/api/payments/${pendingId}/receipt/pdf`, {
      headers: { Authorization: `Bearer ${custBToken}` },
    });
    assert.equal(receiptB.status, 403);
  });

  test('Scenario D: Rejected payment requires reason and leaves invoice balance unchanged', async () => {
    const invB = custB.invoice;
    const subB = await reqJson(
      'POST',
      '/api/payments',
      { invoiceId: invB.id, amount: 500, paymentMethod: 'UPI', transactionRef: `REJ-${uniqueTag}` },
      custBToken
    );
    assert.equal(subB.status, 201);
    const payId = subB.data.data.payment.id;

    // Reject without reason -> 400
    const missingReason = await reqJson('PUT', `/api/payments/${payId}/verify`, { status: 'REJECTED', notes: '  ' }, adminToken);
    assert.equal(missingReason.status, 400);

    // Reject with reason -> 200 and invoice remains untouched
    const rejOk = await reqJson(
      'PUT',
      `/api/payments/${payId}/verify`,
      { status: 'REJECTED', notes: 'Fake UTR screenshot' },
      adminToken
    );
    assert.equal(rejOk.status, 200);
    assert.equal(rejOk.data.data.payment.status, 'REJECTED');

    const invBCheck = await reqJson('GET', `/api/invoices/${invB.id}`, null, adminToken);
    assert.equal(Number(invBCheck.data.data.invoice.balanceDue), Number(invB.totalAmount));
  });

  test('Scenario H & I: Same-month subscription renewal and soft deactivation preserving payment history', async () => {
    const renewRes = await reqJson(
      'POST',
      `/api/subscriptions/${custA.subscription.id}/renew`,
      { planId: planRecord.id, paymentMethod: 'CASH' },
      adminToken
    );
    assert.equal(renewRes.status, 200);
    assert.ok(renewRes.data.data.invoice?.invoiceNumber);

    // Soft-deactivate Customer A
    const deact = await reqJson('DELETE', `/api/customers/${custA.customer.id}`, null, adminToken);
    assert.equal(deact.status, 200);
    assert.equal(deact.data.data.customer.status, 'INACTIVE');

    // Verify Customer A financial & subscription records remain preserved!
    const afterProfile = await reqJson('GET', `/api/customers/${custA.customer.id}`, null, adminToken);
    assert.equal(afterProfile.status, 200);
    assert.equal(afterProfile.data.data.customer.status, 'INACTIVE');
    assert.ok(afterProfile.data.data.customer.payments.length >= 2);
    assert.ok(afterProfile.data.data.customer.invoices.length >= 2);
  });

  test('Scenario K: createCustomer with security deposit and no initial planId succeeds (retryOffset regression)', async () => {
    const depPhone1 = `93${Math.floor(10000000 + Math.random() * 89999999)}`;
    const depPhone2 = `94${Math.floor(10000000 + Math.random() * 89999999)}`;
    let createdDep1 = null;
    let createdDep2 = null;

    try {
      // 1. Security deposit WITHOUT planId (previously threw ReferenceError: hasPaid is not defined)
      const resNoPlan = await reqJson(
        'POST',
        '/api/customers',
        {
          name: `Deposit NoPlan ${uniqueTag}`,
          phone: depPhone1,
          initialPin: '4321',
          advanceDeposit: 500,
        },
        adminToken
      );
      assert.equal(resNoPlan.status, 201);
      createdDep1 = resNoPlan.data.data.customer;
      const depPayments1 = await prisma.payment.findMany({ where: { customerId: createdDep1.id } });
      assert.equal(depPayments1.length, 1);
      assert.equal(Number(depPayments1[0].amount), 500);
      assert.ok(depPayments1[0].paymentNumber.endsWith('-000001'));

      // 2. Security deposit WITH planId + initialPaymentMethod: 'CASH' (retryOffset: 1 avoids collision)
      const resWithPlan = await reqJson(
        'POST',
        '/api/customers',
        {
          name: `Deposit WithPlan ${uniqueTag}`,
          phone: depPhone2,
          planId: planRecord.id,
          initialPaymentMethod: 'CASH',
          initialPin: '4321',
          advanceDeposit: 500,
        },
        adminToken
      );
      assert.equal(resWithPlan.status, 201);
      createdDep2 = resWithPlan.data.data.customer;
      const depPayments2 = await prisma.payment.findMany({
        where: { customerId: createdDep2.id },
        orderBy: { paymentNumber: 'asc' },
      });
      assert.equal(depPayments2.length, 2);
      assert.notEqual(depPayments2[0].paymentNumber, depPayments2[1].paymentNumber);
      const seq1 = Number(depPayments2[0].paymentNumber.split('-').pop());
      const seq2 = Number(depPayments2[1].paymentNumber.split('-').pop());
      assert.ok(seq2 > seq1, `Expected deposit payment seq (${seq2}) > plan payment seq (${seq1})`);
    } finally {
      for (const cObj of [createdDep1, createdDep2]) {
        if (!cObj?.id) continue;
        await prisma.payment.deleteMany({ where: { customerId: cObj.id } });
        await prisma.invoiceItem.deleteMany({ where: { invoice: { customerId: cObj.id } } });
        await prisma.invoice.deleteMany({ where: { customerId: cObj.id } });
        await prisma.subscription.deleteMany({ where: { customerId: cObj.id } });
        await prisma.customer.delete({ where: { id: cObj.id } }).catch(() => {});
        if (cObj.userId) await prisma.user.delete({ where: { id: cObj.userId } }).catch(() => {});
      }
    }
  });
});
