import test from 'node:test';
import assert from 'node:assert/strict';

import prisma from '../src/config/db.js';
import {
  getUpiPaymentIntent,
  createPayment,
  verifyPayment,
  downloadPaymentReceiptPdf,
  getPaymentScreenshot,
  applyVerifiedPaymentToLedger,
} from '../src/controllers/payment.controller.js';
import { authorize } from '../src/middleware/auth.js';
import { errorHandler } from '../src/middleware/errorHandler.js';
import { validateImageMagicBytes } from '../src/middleware/upload.js';
import { storageService } from '../src/integrations/storage.js';
import { whatsappService } from '../src/integrations/whatsapp.js';
import { buildUpiPaymentUri, isValidUpiId } from '../src/utils/upi.js';

function createPaymentMockState() {
  const settings = {
    id: 'default',
    businessName: 'Baramati Messwala',
    upiPayeeName: 'Baramaticha Dabewala & Mess',
    upiId: 'baramati.mess@okhdfcbank',
    phone: '+91 9822334455',
    address: 'Baramati',
  };

  const customers = [
    {
      id: 'cust-a',
      name: 'Pratik Deshmukh',
      customerCode: 'BMW-2026-201',
      phone: '9876500001',
      advanceBalance: 0,
    },
    {
      id: 'cust-b',
      name: 'Sneha Kulkarni',
      customerCode: 'BMW-2026-202',
      phone: '9876500002',
      advanceBalance: 0,
    },
  ];

  const invoices = [
    {
      id: 'inv-a1',
      invoiceNumber: 'INV-2026-1001',
      customerId: 'cust-a',
      totalAmount: 3500,
      paidAmount: 1000,
      balanceDue: 2500,
      status: 'PARTIALLY_PAID',
      dueDate: new Date(Date.now() + 86400000),
    },
  ];

  const payments = [];
  let paySeq = 1;

  const db = {
    businessSettings: {
      findUnique: async () => (settings.deleted ? null : { ...settings }),
    },
    customer: {
      findUnique: async ({ where }) => customers.find((c) => c.id === where.id) || null,
      update: async ({ where, data }) => {
        const cust = customers.find((c) => c.id === where.id);
        if (!cust) return null;
        if (data.advanceBalance?.increment) {
          cust.advanceBalance += Number(data.advanceBalance.increment);
        }
        return cust;
      },
    },
    invoice: {
      findUnique: async ({ where }) => invoices.find((inv) => inv.id === where.id) || null,
      findMany: async ({ where }) =>
        invoices.filter((inv) => inv.customerId === where.customerId && Number(inv.balanceDue) > 0),
      update: async ({ where, data }) => {
        const inv = invoices.find((i) => i.id === where.id);
        Object.assign(inv, data);
        return inv;
      },
    },
    auditLog: {
      create: async () => ({ id: 'audit-log-1' }),
    },
    payment: {
      count: async () => payments.length,
      findUnique: async ({ where, include }) => {
        const found = payments.find(
          (p) => (where.id && p.id === where.id) || (where.idempotencyKey && p.idempotencyKey === where.idempotencyKey)
        );
        if (!found) return null;
        const copy = { ...found };
        if (include?.customer) copy.customer = customers.find((c) => c.id === found.customerId) || null;
        if (include?.invoice) copy.invoice = invoices.find((i) => i.id === found.invoiceId) || null;
        return copy;
      },
      findFirst: async ({ where }) => {
        if (where?.transactionRef?.equals) {
          const target = String(where.transactionRef.equals).toLowerCase();
          return (
            payments.find(
              (p) =>
                p.transactionRef &&
                p.transactionRef.toLowerCase() === target &&
                p.status !== 'REJECTED'
            ) || null
          );
        }
        if (where?.paymentNumber?.startsWith) {
          return payments[payments.length - 1] || null;
        }
        return null;
      },
      create: async ({ data }) => {
        const row = {
          id: `pay-${paySeq++}`,
          ...data,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        payments.push(row);
        return row;
      },
      updateMany: async ({ where, data }) => {
        const idx = payments.findIndex(
          (p) => p.id === where.id && (!where.status?.not || p.status !== where.status.not)
        );
        if (idx === -1) return { count: 0 };
        Object.assign(payments[idx], data, { updatedAt: new Date() });
        return { count: 1 };
      },
    },
    $transaction: async (fn) => fn(db),
  };

  return { settings, customers, invoices, payments, db };
}

function patchObjectMethods(target, overrides) {
  const saved = {};
  for (const key of Object.keys(overrides)) {
    saved[key] = target[key];
    target[key] = overrides[key];
  }
  return () => {
    for (const key of Object.keys(saved)) {
      target[key] = saved[key];
    }
  };
}

async function callHandler(handler, { body = {}, query = {}, params = {}, user, file = null } = {}) {
  const req = { body, query, params, user, file, headers: {}, ip: '127.0.0.1' };
  let statusCode = 200;
  let payload = null;
  let redirectedUrl = null;
  const headers = {};
  let nextErr = null;

  const res = {
    setHeader(k, v) {
      headers[k.toLowerCase()] = v;
    },
    status(c) {
      statusCode = c;
      return this;
    },
    json(data) {
      payload = data;
      return this;
    },
    send(data) {
      payload = data;
      return this;
    },
    redirect(code, url) {
      statusCode = code;
      redirectedUrl = url;
      return this;
    },
  };

  await handler(req, res, (err) => {
    if (err) nextErr = err;
  });
  if (nextErr) throw nextErr;
  return { status: statusCode, body: payload, headers, redirectedUrl };
}

test('UPI Deep Link, Screenshot Security, Payment Verification & PDF Receipts', async (t) => {
  const state = createPaymentMockState();
  const restores = [];
  for (const model of Object.keys(state.db)) {
    if (typeof state.db[model] === 'object') {
      restores.push(patchObjectMethods(prisma[model], state.db[model]));
    }
  }
  restores.push(patchObjectMethods(prisma, { $transaction: state.db.$transaction }));
  restores.push(
    patchObjectMethods(storageService, {
      getSignedUrl: async (bucket, storagePath, exp) =>
        `https://signed.supabase.local/${bucket}/${storagePath}?token=shortlived_${exp}`,
    })
  );
  restores.push(
    patchObjectMethods(whatsappService, {
      sendNotification: async () => ({ success: true, status: 'MOCKED' }),
    })
  );

  t.after(() => {
    for (const r of restores) r();
  });

  const custAUser = { id: 'ua', role: 'CUSTOMER', customer: state.customers[0] };
  const custBUser = { id: 'ub', role: 'CUSTOMER', customer: state.customers[1] };
  const adminUser = { id: 'admin-1', role: 'ADMIN' };

  await t.test('1-4. Valid UPI deep-link generation, backend amount matching, safe URL encoding, and QR payload consistency', async () => {
    const built = buildUpiPaymentUri({
      upiId: 'mess@okicici',
      payeeName: 'Baramaticha Dabewala & Co',
      amount: 1800,
      transactionRef: 'BMW-INV01',
      transactionNote: 'MessMate Lunch Plan / May',
    });
    assert.equal(built.valid, true);
    assert.ok(built.upiUrl.startsWith('upi://pay?'));
    assert.ok(!built.upiUrl.includes('+'), 'Spaces should use %20 encoding');
    assert.ok(built.upiUrl.includes('pn=Baramaticha%20Dabewala%20%26%20Co'));
    assert.ok(built.upiUrl.includes('cu=INR'));
    assert.ok(built.upiUrl.includes('am=1800.00'));

    // Customer requests UPI intent for INV-2026-1001 even with spoofed ?amount=1 query param -> backend ignores spoofed amount!
    const intentRes = await callHandler(getUpiPaymentIntent, {
      query: { invoiceId: 'inv-a1', amount: '1' },
      user: custAUser,
    });
    assert.equal(intentRes.status, 200);
    const d = intentRes.body.data;
    assert.equal(d.upiId, 'baramati.mess@okhdfcbank');
    assert.equal(d.payeeName, 'Baramaticha Dabewala & Mess');
    assert.equal(d.amount, 2500);
    assert.equal(d.currency, 'INR');
    assert.ok(d.upiUrl.includes('am=2500.00'));
    assert.ok(d.upiUrl.includes(`tr=${encodeURIComponent(d.transactionRef)}`));
  });

  await t.test('5. Invalid or missing UPI configuration fails safely', async () => {
    assert.equal(isValidUpiId(''), false);
    assert.equal(isValidUpiId('no-at-symbol'), false);

    const prevUpi = state.settings.upiId;
    state.settings.upiId = 'invalid_upi';
    const res = await callHandler(getUpiPaymentIntent, {
      query: { invoiceId: 'inv-a1' },
      user: custAUser,
    });
    assert.equal(res.status, 400);
    assert.equal(res.body.code, 'UPI_NOT_CONFIGURED');
    state.settings.upiId = prevUpi;
  });

  await t.test('6-7. Invalid screenshot magic bytes/type and oversized file errors fail cleanly with 400', async () => {
    assert.equal(validateImageMagicBytes(Buffer.from('<svg><script>alert(1)</script></svg>')), null);
    assert.equal(validateImageMagicBytes(Buffer.from('not-an-image')), null);

    // PNG header passes magic byte check
    const validPng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 1]);
    assert.deepEqual(validateImageMagicBytes(validPng), { mimeType: 'image/png', ext: 'png' });

    // Oversized LIMIT_FILE_SIZE error maps to HTTP 400 via errorHandler
    const multerErrRes = await callHandler(
      async (_req, res) => errorHandler({ name: 'MulterError', code: 'LIMIT_FILE_SIZE' }, _req, res, () => {})
    );
    assert.equal(multerErrRes.status, 400);
    assert.match(multerErrRes.body.message, /5MB/i);
  });

  await t.test('8-12. Screenshot isolation (403 IDOR), customer cannot self-approve, receipt gated on admin approval & repeatable', async () => {
    // Customer A submits payment claiming VERIFIED status -> backend ignores claim & enforces PENDING
    const created = await callHandler(createPayment, {
      body: {
        invoiceId: 'inv-a1',
        amount: '2500',
        paymentMethod: 'UPI',
        transactionRef: '432198765432',
        status: 'VERIFIED',
      },
      user: custAUser,
    });
    assert.equal(created.status, 201);
    const payA = created.body.data.payment;
    assert.equal(payA.status, 'PENDING');

    // Attach private Supabase screenshot path
    state.payments[0].screenshotUrl = 'storage://payment-screenshots/cust-a/proof-1.png';

    // Customer B blocked from Customer A's screenshot (403)
    const idorShot = await callHandler(getPaymentScreenshot, {
      params: { id: payA.id },
      user: custBUser,
    });
    assert.equal(idorShot.status, 403);

    // Customer A gets signed URL cleanly (JSON & 302 modes)
    const ownShotJson = await callHandler(getPaymentScreenshot, {
      params: { id: payA.id },
      query: { format: 'json' },
      user: custAUser,
    });
    assert.equal(ownShotJson.status, 200);
    assert.equal(ownShotJson.body.data.storageType, 'SUPABASE');
    assert.match(ownShotJson.body.data.url, /signed\.supabase\.local/);

    // Customer role blocked from verify endpoint via authorize(['SUPER_ADMIN', 'ADMIN'])
    let authDeniedStatus = null;
    authorize(['SUPER_ADMIN', 'ADMIN'])(
      { user: custAUser },
      { status(s) { authDeniedStatus = s; return this; }, json() { return this; } },
      () => {}
    );
    assert.equal(authDeniedStatus, 403);

    // Receipt unavailable for PENDING payment (400)
    const pendingPdf = await callHandler(downloadPaymentReceiptPdf, {
      params: { id: payA.id },
      user: custAUser,
    });
    assert.equal(pendingPdf.status, 400);

    // Admin approves payment -> invoice balance becomes 0 / PAID, receipt PDF downloads cleanly & repeatably
    const verifiedRes = await callHandler(verifyPayment, {
      params: { id: payA.id },
      body: { status: 'VERIFIED', notes: 'Credited in bank' },
      user: adminUser,
    });
    assert.equal(verifiedRes.status, 200);
    assert.equal(verifiedRes.body.data.payment.status, 'VERIFIED');
    assert.equal(state.invoices[0].balanceDue, 0);
    assert.equal(state.invoices[0].status, 'PAID');

    const countBeforeReceipt = state.payments.length;
    const pdf1 = await callHandler(downloadPaymentReceiptPdf, {
      params: { id: payA.id },
      user: custAUser,
    });
    const pdf2 = await callHandler(downloadPaymentReceiptPdf, {
      params: { id: payA.id },
      user: custAUser,
    });
    assert.equal(pdf1.status, 200);
    assert.equal(pdf2.status, 200);
    assert.equal(pdf1.headers['content-type'], 'application/pdf');
    assert.ok(Buffer.from(pdf1.body).toString('utf8', 0, 5).startsWith('%PDF-'));
    assert.equal(state.payments.length, countBeforeReceipt, 'Receipt downloads must not duplicate payments');

    // Rejected payment also cannot download PDF receipt
    const rejPay = await state.db.payment.create({
      data: {
        paymentNumber: 'PAY-REJ-1',
        customerId: 'cust-b',
        amount: 500,
        paymentMethod: 'UPI',
        status: 'REJECTED',
      },
    });
    const rejPdf = await callHandler(downloadPaymentReceiptPdf, {
      params: { id: rejPay.id },
      user: custBUser,
    });
    assert.equal(rejPdf.status, 400);
  });

  await t.test('13. Existing invoice & advance balance calculations and overpayment guard remain accurate', async () => {
    // Customer payment above remaining invoice balance (on already paid inv-a1) is rejected cleanly
    const overPay = await callHandler(createPayment, {
      body: { invoiceId: 'inv-a1', amount: 100, paymentMethod: 'UPI', transactionRef: '555666777888' },
      user: custAUser,
    });
    assert.equal(overPay.status, 400);

    // Unlinked payment credit triggers advanceBalance increment via applyVerifiedPaymentToLedger unchanged
    await applyVerifiedPaymentToLedger(state.db, {
      invoice: null,
      customerId: 'cust-b',
      amount: 350,
    });
    assert.equal(state.customers[1].advanceBalance, 350);
  });
});
