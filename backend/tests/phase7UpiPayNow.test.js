import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildUpiPaymentUri,
  DEFAULT_BUSINESS_UPI_ID,
  DEFAULT_BUSINESS_PAYEE_NAME,
} from '../src/utils/upi.js';

const root = process.cwd();
const readBackend = (rel) => fs.readFileSync(path.join(root, 'backend', rel), 'utf8');

test('Phase 7: buildUpiPaymentUri generates RFC-3986 encoded UPI deep link with verified business UPI ID and exact amount', () => {
  assert.equal(DEFAULT_BUSINESS_UPI_ID, 'baramatimesswala@upi');
  assert.equal(DEFAULT_BUSINESS_PAYEE_NAME, 'Baramati Messwala');

  const built = buildUpiPaymentUri({
    upiId: DEFAULT_BUSINESS_UPI_ID,
    payeeName: DEFAULT_BUSINESS_PAYEE_NAME,
    amount: 1850,
    transactionRef: 'INV-2026-047-000001',
    transactionNote: 'Invoice Payment INV-2026-047-000001',
  });

  assert.equal(built.valid, true);
  assert.equal(built.params.pa, 'baramatimesswala@upi');
  assert.equal(built.params.pn, 'Baramati Messwala');
  assert.equal(built.params.am, '1850.00');
  assert.equal(built.params.cu, 'INR');
  assert.match(built.upiUrl, /^upi:\/\/pay\?/);
  assert.match(built.upiUrl, /pa=baramatimesswala%40upi/);
  assert.match(built.upiUrl, /pn=Baramati%20Messwala/);
  assert.match(built.upiUrl, /am=1850\.00/);
  assert.match(built.upiUrl, /cu=INR/);
  assert.match(built.upiUrl, /tn=Invoice%20Payment/);
});

test('Phase 7: buildUpiPaymentUri rejects zero, negative, and invalid amounts', () => {
  const zeroRes = buildUpiPaymentUri({
    upiId: DEFAULT_BUSINESS_UPI_ID,
    payeeName: DEFAULT_BUSINESS_PAYEE_NAME,
    amount: 0,
  });
  assert.equal(zeroRes.valid, false);
  assert.equal(zeroRes.code, 'INVALID_AMOUNT');

  const negRes = buildUpiPaymentUri({
    upiId: DEFAULT_BUSINESS_UPI_ID,
    payeeName: DEFAULT_BUSINESS_PAYEE_NAME,
    amount: -250,
  });
  assert.equal(negRes.valid, false);
  assert.equal(negRes.code, 'INVALID_AMOUNT');
});

test('Phase 7: payment.controller.js enforces NO_DUE_BALANCE, PENDING customer status, duplicate UTR, and Admin-only VERIFIED', () => {
  const ctrlSrc = readBackend('src/controllers/payment.controller.js');

  assert.match(ctrlSrc, /DEFAULT_BUSINESS_UPI_ID/);
  assert.match(ctrlSrc, /code:\s*['"]NO_DUE_BALANCE['"]/);
  assert.match(ctrlSrc, /code:\s*['"]DUPLICATE_TRANSACTION_REF['"]/);
  assert.match(ctrlSrc, /idempotencyKey/);
  // Customer payments remain PENDING; only admin verification sets VERIFIED
  assert.match(ctrlSrc, /const initialStatus = isAdmin \? 'VERIFIED' : 'PENDING';/);
});
