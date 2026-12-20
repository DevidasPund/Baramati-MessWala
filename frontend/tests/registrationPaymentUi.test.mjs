import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SRC_ROOT = path.resolve(__dirname, '../src');
const readSrc = (rel) => fs.readFileSync(path.join(SRC_ROOT, rel), 'utf8');

test('RegisterPage submits UPI registration payment to /auth/register-payment without fake 300ms-only confirmation', () => {
  const src = readSrc('pages/public/RegisterPage.jsx');
  assert.match(src, /api\.post\(['"]\/auth\/register-payment['"]/);
  assert.match(src, /idempotencyKey/);
  assert.doesNotMatch(src, /setTimeout\(\(\)\s*=>\s*\{\s*setPaymentMode\(['"]AWAITING_VERIFICATION['"]\)/);
});

test('CustomerVerificationPage shows real payment status and Record & Verify Payment shortcut via QuickCustomerPaymentModal', () => {
  const src = readSrc('pages/admin/CustomerVerificationPage.jsx');
  assert.match(src, /QuickCustomerPaymentModal/);
  assert.match(src, /Record & Verify Payment/);
  assert.match(src, /Pending Verification/);
});
