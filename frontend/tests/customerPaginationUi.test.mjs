import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FRONTEND_SRC = path.resolve(__dirname, '../src');

test('CustomersPage uses debounced server search, page reset, AbortController, and pagination controls within max limit', () => {
  const src = fs.readFileSync(path.join(FRONTEND_SRC, 'pages/admin/CustomersPage.jsx'), 'utf8');

  assert.match(src, /debouncedSearch/);
  assert.match(src, /setTimeout\([\s\S]*setDebouncedSearch[\s\S]*300\)/);
  assert.match(src, /new AbortController\(\)/);
  assert.match(src, /setPage\(1\)/);
  assert.match(src, /pagination\.totalPages/);
  assert.match(src, /pageLimit/);
  assert.match(src, /Previous/);
  assert.match(src, /Next/);
  assert.doesNotMatch(src, /limit:\s*(?:1[5-9]\d|[2-9]\d\d)/);
});

test('StaffCustomerSearchPage uses debounced search, pagination controls, AbortController, and retry state', () => {
  const src = fs.readFileSync(path.join(FRONTEND_SRC, 'pages/staff/StaffCustomerSearchPage.jsx'), 'utf8');

  assert.match(src, /debouncedQuery/);
  assert.match(src, /setTimeout\([\s\S]*setDebouncedQuery[\s\S]*300\)/);
  assert.match(src, /new AbortController\(\)/);
  assert.match(src, /STAFF_PAGE_LIMIT = 20/);
  assert.match(src, /setPage\(/);
  assert.match(src, /Retry/);
  assert.match(src, /Previous/);
  assert.match(src, /Next/);
});

test('CustomerVerificationPage and PaymentManagementPage respect <= 100 customer page limit', () => {
  const verifySrc = fs.readFileSync(
    path.join(FRONTEND_SRC, 'pages/admin/CustomerVerificationPage.jsx'),
    'utf8'
  );
  const payMgmtSrc = fs.readFileSync(
    path.join(FRONTEND_SRC, 'pages/admin/PaymentManagementPage.jsx'),
    'utf8'
  );

  assert.doesNotMatch(verifySrc, /limit=250/);
  assert.match(verifySrc, /debouncedSearch/);
  assert.match(verifySrc, /limit:\s*20/);
  assert.match(verifySrc, /pagination\.totalPages/);
  assert.doesNotMatch(payMgmtSrc, /api\.get\('\/customers',\s*\{\s*params:\s*\{\s*page:\s*1,\s*limit:\s*150\s*\}/);
});
