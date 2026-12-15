import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  validateScreenshotFile,
  isValidUpiIntentPayload,
  isLikelyMobileUpiDevice,
  MAX_SCREENSHOT_SIZE_BYTES,
} from '../src/utils/upi.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FRONTEND_SRC = path.resolve(__dirname, '../src');

test('validateScreenshotFile enforces MIME type, extension, non-empty, and 5 MB limit', () => {
  assert.deepEqual(validateScreenshotFile(null), { valid: true });

  const invalidType = validateScreenshotFile({
    name: 'malware.svg',
    type: 'image/svg+xml',
    size: 1024,
  });
  assert.equal(invalidType.valid, false);
  assert.equal(invalidType.code, 'INVALID_FILE_TYPE');

  const spoofedExt = validateScreenshotFile({
    name: 'payload.html',
    type: 'image/jpeg',
    size: 1024,
  });
  assert.equal(spoofedExt.valid, false);
  assert.equal(spoofedExt.code, 'INVALID_FILE_TYPE');

  const oversized = validateScreenshotFile({
    name: 'huge.png',
    type: 'image/png',
    size: MAX_SCREENSHOT_SIZE_BYTES + 1,
  });
  assert.equal(oversized.valid, false);
  assert.equal(oversized.code, 'FILE_TOO_LARGE');

  const emptyFile = validateScreenshotFile({
    name: 'empty.jpg',
    type: 'image/jpeg',
    size: 0,
  });
  assert.equal(emptyFile.valid, false);
  assert.equal(emptyFile.code, 'EMPTY_FILE');

  assert.deepEqual(
    validateScreenshotFile({ name: 'upi_proof.webp', type: 'image/webp', size: 204800 }),
    { valid: true }
  );
});

test('isValidUpiIntentPayload and device detection handle valid/invalid UPI intent payloads', () => {
  assert.equal(
    isValidUpiIntentPayload({
      upiUrl: 'upi://pay?pa=mess%40okaxis&pn=Baramati&am=1800.00&cu=INR',
      upiId: 'mess@okaxis',
      amount: 1800,
      currency: 'INR',
    }),
    true
  );

  assert.equal(
    isValidUpiIntentPayload({
      upiUrl: 'https://evil.example/pay',
      upiId: 'mess@okaxis',
      amount: 1800,
      currency: 'INR',
    }),
    false
  );

  assert.equal(
    isValidUpiIntentPayload({
      upiUrl: 'upi://pay?pa=badvpa&am=0&cu=INR',
      upiId: 'badvpa',
      amount: 0,
      currency: 'INR',
    }),
    false
  );

  assert.equal(isLikelyMobileUpiDevice('Mozilla/5.0 (Linux; Android 14; Pixel 7)'), true);
  assert.equal(isLikelyMobileUpiDevice('Mozilla/5.0 (Windows NT 10.0; Win64; x64)'), false);
});

test('CustomerBillsPage and admin viewers use verified UPI intent, protected screenshots, and VERIFIED-gated PDF receipts', () => {
  const billsSrc = fs.readFileSync(
    path.join(FRONTEND_SRC, 'pages/customer/CustomerBillsPage.jsx'),
    'utf8'
  );

  // No hardcoded fake UPI fallback or static QR image overriding dynamic QR
  assert.doesNotMatch(billsSrc, /pa=baramatimesswala@upi/);
  assert.doesNotMatch(billsSrc, /baramaticha-dabewala-qr\.png/);
  assert.doesNotMatch(billsSrc, /setPayAmount/);

  assert.match(billsSrc, /\/payments\/upi-intent/);
  assert.match(billsSrc, /<QRCodeSVG\s+value=\{upiIntent\.upiUrl\}/);
  assert.match(billsSrc, /p\.status === 'VERIFIED'/);
  assert.match(billsSrc, /\/receipt\/pdf/);
  assert.match(billsSrc, /fetchProtectedScreenshotUrl/);

  // Phase 7: Invoice breakdown, zero/paid guard, copy payable amount, confirmation prompt, and idempotencyKey
  assert.match(billsSrc, /inv\.status === 'PAID' \|\| remaining <= 0/);
  assert.match(billsSrc, /selectedInvoice\.totalAmount/);
  assert.match(billsSrc, /selectedInvoice\.paidAmount/);
  assert.match(billsSrc, /selectedInvoice\.balanceDue/);
  assert.match(billsSrc, /handleCopyPayableAmount/);
  assert.match(billsSrc, /Have you completed the payment\?/);
  assert.match(billsSrc, /तुम्ही पेमेंट पूर्ण केले आहे का\?/);
  assert.match(billsSrc, /Idempotency-Key/);

  // Ensure service role keys are never present anywhere in frontend/src
  const checkFiles = [
    'services/api.js',
    'pages/customer/CustomerBillsPage.jsx',
    'pages/admin/PaymentManagementPage.jsx',
    'pages/admin/PaymentsPage.jsx',
  ];
  for (const rel of checkFiles) {
    const src = fs.readFileSync(path.join(FRONTEND_SRC, rel), 'utf8');
    assert.doesNotMatch(src, /SUPABASE_SERVICE_ROLE_KEY/);
    assert.doesNotMatch(src, /\?token=\$\{encodeURIComponent/);
  }
});
