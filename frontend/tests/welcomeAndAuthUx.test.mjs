import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { buildWelcomeToastMessage, sanitizeDisplayName } from '../src/utils/welcomeToast.js';

const readFrontend = (relPath) =>
  fs.readFileSync(path.join(process.cwd(), 'frontend', relPath), 'utf8');

test('Phase 7 welcomeToast: uses real person name and never displays IDs, phones, or emails', () => {
  assert.equal(
    buildWelcomeToastMessage({ role: 'CUSTOMER', customer: { name: '  राहुल   पाटील ' } }),
    'नमस्कार, राहुल पाटील! · Welcome'
  );
  assert.equal(
    buildWelcomeToastMessage({ role: 'STAFF', staff: { name: 'Sunil' } }),
    'नमस्कार, Sunil! · Welcome'
  );
  assert.equal(
    buildWelcomeToastMessage({ role: 'SUPER_ADMIN', name: 'Devidas' }),
    'नमस्कार, Devidas! · Welcome'
  );

  // Missing/blank names fall back cleanly
  assert.equal(buildWelcomeToastMessage({ role: 'CUSTOMER', customer: { name: '   ' } }), 'नमस्कार! · Welcome, Student');
  assert.equal(buildWelcomeToastMessage({ role: 'CUSTOMER', customer: null }), 'नमस्कार! · Welcome, Student');
  assert.equal(buildWelcomeToastMessage({ role: 'ADMIN', name: '' }), 'नमस्कार, व्यवस्थापक! · Welcome');
  assert.equal(buildWelcomeToastMessage({ role: 'STAFF', staff: { name: null } }), 'नमस्कार! · Welcome, Staff');

  // Technical IDs, phones, emails, UUIDs must be rejected
  for (const bad of [
    'Student 4718',
    'Customer #12',
    'BMW-2026-048',
    '9876543210',
    '+91 9876543210',
    'rahul@example.com',
    '550e8400-e29b-41d4-a716-446655440000',
  ]) {
    assert.equal(sanitizeDisplayName(bad), '');
    assert.equal(
      buildWelcomeToastMessage({ role: 'CUSTOMER', customer: { name: bad } }),
      'नमस्कार! · Welcome, Student'
    );
  }
});

test('Phase 7 LoginPage & SessionExpiredModal: error codes, autocomplete, no password-length hint, and SPA session cleanup', () => {
  const loginSrc = readFrontend('src/pages/public/LoginPage.jsx');
  const modalSrc = readFrontend('src/components/common/SessionExpiredModal.jsx');
  const apiSrc = readFrontend('src/services/api.js');

  // Deduplicated short welcome toast
  assert.match(loginSrc, /buildWelcomeToastMessage\(res\.data\.user\)/);
  assert.match(loginSrc, /id:\s*'login-welcome'/);

  // Distinct auth error codes
  for (const code of [
    'PENDING_APPROVAL',
    'ADMIN_ROLE_REQUIRED',
    'INVALID_MOBILE_FORMAT',
    'ACCOUNT_NOT_FOUND',
    'INVALID_PASSWORD',
    'ACCOUNT_DISABLED',
    'STAFF_DISABLED',
  ]) {
    assert.match(loginSrc, new RegExp(code));
  }

  // Autocomplete & password manager attributes
  assert.match(loginSrc, /autoComplete="tel"/);
  assert.match(loginSrc, /autoComplete="username"/);
  assert.match(loginSrc, /autoComplete="current-password"/);
  assert.match(loginSrc, /htmlFor="login-identifier"/);
  assert.match(loginSrc, /htmlFor="login-password"/);
  assert.match(loginSrc, /role="tablist"/);
  assert.match(loginSrc, /role="alert"/);

  // No password-length hint on login page
  assert.equal(/minLength/i.test(loginSrc), false, 'LoginPage must not show password minLength hints');
  assert.equal(/किमान\s*\d+\s*अक्षरे/.test(loginSrc), false, 'LoginPage must not show password-length hints');

  // SessionExpiredModal uses router navigation without hard page reload, and 401 clears dashboard cache
  assert.match(modalSrc, /navigate\('\/login',\s*\{\s*replace:\s*true\s*\}\)/);
  assert.equal(/window\.location\.reload/.test(modalSrc), false);
  assert.match(apiSrc, /clearDashboardCache\(\)/);
});
