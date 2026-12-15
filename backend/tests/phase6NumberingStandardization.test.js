import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { generateNextInvoiceNumber } from '../src/utils/invoiceIdGenerator.js';
import { generateNextPaymentNumber, extractCustomerNumber } from '../src/utils/paymentIdGenerator.js';
import { generateInvoicePDF, generatePaymentReceiptPDF } from '../src/utils/pdfInvoice.js';

const root = process.cwd();
const readBackend = (rel) => fs.readFileSync(path.join(root, 'backend', rel), 'utf8');

test('Phase 6: Invoice and Payment formats avoid duplicate year prefixes and enforce 6-digit zero-padded sequence', async () => {
  const mockTx = {
    invoice: { findMany: async () => [] },
    payment: { findMany: async () => [] },
  };

  const invNo = await generateNextInvoiceNumber(mockTx, { customerCode: 'BMW-2026-047', year: 2026 });
  const payNo = await generateNextPaymentNumber(mockTx, { customerCode: 'BMW-2026-047', year: 2026 });

  assert.equal(invNo, 'INV-2026-047-000001');
  assert.equal(payNo, 'PAY-2026-047-000001');
  assert.doesNotMatch(invNo, /2026-2026/);
  assert.doesNotMatch(payNo, /2026-2026/);
});

test('Phase 6: Missing or malformed customer codes fall back cleanly without breaking sequence', async () => {
  assert.equal(extractCustomerNumber(null), '000');
  assert.equal(extractCustomerNumber(''), '000');
  assert.equal(extractCustomerNumber('LEGACY-USER'), '000');
  assert.equal(extractCustomerNumber('BMW-2026-047'), '047');
  assert.equal(extractCustomerNumber('BMW-2026-1234'), '1234');

  const mockTx = {
    customer: { findUnique: async () => null },
    invoice: { findMany: async () => [] },
  };
  const invNo = await generateNextInvoiceNumber(mockTx, { customerId: 'c1', customerCode: 'BAD', year: 2026 });
  assert.equal(invNo, 'INV-2026-000-000001');
});

test('Phase 6: Concurrent generation and retryOffset prevent duplicate invoice and payment numbers', async () => {
  const storedInvoices = [{ invoiceNumber: 'INV-2026-047-000001' }];
  const storedPayments = [{ paymentNumber: 'PAY-2026-047-000003' }];
  let lockCalls = 0;

  // Simple in-memory mutex to mirror pg_advisory_xact_lock serialization
  let locked = Promise.resolve();
  const makeSerializedTx = () => ({
    $executeRaw: async () => {
      lockCalls += 1;
    },
    invoice: {
      findMany: async ({ where }) =>
        storedInvoices.filter((r) => r.invoiceNumber.startsWith(where.invoiceNumber.startsWith)),
    },
    payment: {
      findMany: async ({ where }) =>
        storedPayments.filter((r) => r.paymentNumber.startsWith(where.paymentNumber.startsWith)),
    },
  });

  const runWithLock = async (fn) => {
    const prev = locked;
    let release;
    locked = new Promise((res) => (release = res));
    await prev;
    try {
      return await fn();
    } finally {
      release();
    }
  };

  const results = await Promise.all([
    runWithLock(async () => {
      const no = await generateNextInvoiceNumber(makeSerializedTx(), { customerCode: 'BMW-2026-047', year: 2026 });
      storedInvoices.push({ invoiceNumber: no });
      return no;
    }),
    runWithLock(async () => {
      const no = await generateNextInvoiceNumber(makeSerializedTx(), { customerCode: 'BMW-2026-047', year: 2026 });
      storedInvoices.push({ invoiceNumber: no });
      return no;
    }),
  ]);

  assert.deepEqual(results, ['INV-2026-047-000002', 'INV-2026-047-000003']);
  assert.equal(lockCalls, 2);

  const retryPay = await generateNextPaymentNumber(makeSerializedTx(), {
    customerCode: 'BMW-2026-047',
    year: 2026,
    retryOffset: 1,
  });
  assert.equal(retryPay, 'PAY-2026-047-000005');
});

test('Phase 6: Historical invoice and payment formats remain compatible with sequence & PDF generation', async () => {
  const mockTx = {
    invoice: {
      findMany: async () => [
        { invoiceNumber: 'INV-2026-0001' },
        { invoiceNumber: 'INV-2026-2026-047' },
        { invoiceNumber: 'INV-2026-047-000002' },
      ],
    },
  };

  const nextInv = await generateNextInvoiceNumber(mockTx, { customerCode: 'BMW-2026-047', year: 2026 });
  assert.equal(nextInv, 'INV-2026-047-000003');

  const invPdf = await generateInvoicePDF(
    {
      invoiceNumber: 'INV-2026-2026-047',
      createdAt: new Date(),
      status: 'PENDING',
      periodStart: new Date(),
      periodEnd: new Date(),
      billingMonth: 12,
      billingYear: 2026,
      dueDate: new Date(),
      subscriptionAmount: 3500,
      extraMealCharges: 0,
      guestMealCharges: 0,
      discountAmount: 0,
      totalAmount: 3500,
      paidAmount: 0,
      balanceDue: 3500,
    },
    { name: 'Historical Customer', customerCode: 'BMW-2026-047', phone: '9876543210' }
  );
  assert.ok(Buffer.isBuffer(invPdf) && invPdf.length > 500);

  const payPdf = await generatePaymentReceiptPDF(
    {
      paymentNumber: 'PAY-2026-0001',
      status: 'VERIFIED',
      createdAt: new Date(),
      paymentMethod: 'UPI',
      amount: 3500,
    },
    { name: 'Historical Customer', customerCode: 'BMW-2026-047', phone: '9876543210' },
    { invoiceNumber: 'INV-2026-0001', balanceDue: 0 }
  );
  assert.ok(Buffer.isBuffer(payPdf) && payPdf.length > 500);
});

test('Phase 6: All invoice and payment creation paths use canonical generators', () => {
  const billingSrc = readBackend('src/controllers/billing.controller.js');
  const customerSrc = readBackend('src/controllers/customer.controller.js');
  const subSrc = readBackend('src/controllers/subscription.controller.js');
  const paySrc = readBackend('src/controllers/payment.controller.js');

  for (const [name, src] of [
    ['billing.controller.js', billingSrc],
    ['customer.controller.js', customerSrc],
    ['subscription.controller.js', subSrc],
  ]) {
    assert.match(src, /generateNextInvoiceNumber\(/, `${name} must use generateNextInvoiceNumber`);
    assert.match(src, /generateNextPaymentNumber\(/, `${name} must use generateNextPaymentNumber`);
    assert.doesNotMatch(src, /customerCode\.replace\(['"]BMW-['"],\s*['"]['"]\)/, `${name} must not build manual INV- codes`);
  }

  assert.match(paySrc, /generateNextPaymentNumber\(/);
});
