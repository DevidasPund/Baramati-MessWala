import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { TRANSLATIONS } from '../src/i18n/translations.js';
import { mapApiErrorMessage, translateStatusLabel } from '../src/i18n/apiErrors.js';
import { formatTimeLocale, formatDateLocale, formatCurrencyINR } from '../src/utils/date.js';

const frontendRoot = path.join(process.cwd(), 'frontend');

const listPageFiles = (dir) => {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...listPageFiles(full));
    } else if (entry.isFile() && entry.name.endsWith('.jsx')) {
      files.push(full);
    }
  }
  return files;
};

test('Phase 3: Every page component integrates useLanguage() for immediate EN/MR switching', () => {
  const pagesDir = path.join(frontendRoot, 'src', 'pages');
  const pageFiles = listPageFiles(pagesDir);

  assert.ok(pageFiles.length >= 28, `Expected at least 28 pages, found ${pageFiles.length}`);

  const missingHook = [];
  for (const file of pageFiles) {
    const src = fs.readFileSync(file, 'utf8');
    const importsHook = /import\s+\{[^}]*\buseLanguage\b[^}]*\}\s+from\s+['"][^'"]*LanguageContext['"]/.test(src);
    const callsHook = /\buseLanguage\s*\(\s*\)/.test(src);
    if (!importsHook || !callsHook) {
      missingHook.push(path.relative(frontendRoot, file));
    }
  }

  assert.deepEqual(missingHook, [], `Pages missing useLanguage(): ${missingHook.join(', ')}`);
});

const flattenKeys = (obj, prefix = '') => {
  const out = {};
  for (const [k, v] of Object.entries(obj || {})) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      Object.assign(out, flattenKeys(v, key));
    } else {
      out[key] = v;
    }
  }
  return out;
};

test('Phase 3: TRANSLATIONS.mr and TRANSLATIONS.en share identical keys with non-empty strings', () => {
  const mrFlat = flattenKeys(TRANSLATIONS.mr);
  const enFlat = flattenKeys(TRANSLATIONS.en);
  const mrKeys = Object.keys(mrFlat).sort();
  const enKeys = Object.keys(enFlat).sort();

  assert.deepEqual(enKeys, mrKeys, 'EN and MR translation key sets must match');

  for (const key of mrKeys) {
    assert.equal(typeof mrFlat[key], 'string', `MR key ${key} must be a string`);
    assert.ok(mrFlat[key].trim().length > 0, `MR key ${key} must not be empty`);
    assert.equal(typeof enFlat[key], 'string', `EN key ${key} must be a string`);
    assert.ok(enFlat[key].trim().length > 0, `EN key ${key} must not be empty`);
  }
});

test('Phase 3: LanguageContext persists selection in messmate_lang and AuthContext logout preserves it', () => {
  const langCtxSrc = fs.readFileSync(path.join(frontendRoot, 'src', 'context', 'LanguageContext.jsx'), 'utf8');
  const authCtxSrc = fs.readFileSync(path.join(frontendRoot, 'src', 'context', 'AuthContext.jsx'), 'utf8');

  assert.match(langCtxSrc, /messmate_lang/);
  assert.match(langCtxSrc, /localStorage\.getItem/);
  assert.match(langCtxSrc, /localStorage\.setItem/);
  assert.match(langCtxSrc, /document\.documentElement\.lang/);
  assert.doesNotMatch(authCtxSrc, /messmate_lang/);
});

test('Phase 3: mapApiErrorMessage and translateStatusLabel localize known codes/statuses and preserve unknown messages', () => {
  assert.equal(
    mapApiErrorMessage({ code: 'SUBSCRIPTION_EXPIRED', status: 403, rawMessage: 'Expired', lang: 'en' }),
    'Customer subscription has expired. Please renew the plan.'
  );
  assert.match(
    mapApiErrorMessage({ code: 'SUBSCRIPTION_EXPIRED', status: 403, rawMessage: 'Expired', lang: 'mr' }),
    /सबस्क्रिप्शन संपले/
  );
  assert.equal(
    mapApiErrorMessage({ code: 'UNKNOWN_CUSTOM_CODE', status: 400, rawMessage: 'Custom validation error', lang: 'en' }),
    'Custom validation error'
  );
  assert.equal(translateStatusLabel('PENDING_APPROVAL', 'en'), 'Pending Approval');
  assert.equal(translateStatusLabel('PENDING_APPROVAL', 'mr'), 'मंजुरीच्या प्रतीक्षेत');
  assert.equal(translateStatusLabel('CUSTOM_STATUS', 'en'), 'CUSTOM_STATUS');
});

test('Phase 3: Locale-aware date, time, and INR formatting helpers preserve financial values', () => {
  const sampleIso = '2026-12-15T08:30:00+05:30';
  const enTime = formatTimeLocale(sampleIso, false);
  const mrTime = formatTimeLocale(sampleIso, true);
  assert.ok(enTime && enTime !== '—');
  assert.ok(mrTime && mrTime !== '—');

  const enDate = formatDateLocale(sampleIso, false);
  const mrDate = formatDateLocale(sampleIso, true);
  assert.ok(enDate && enDate !== '—');
  assert.ok(mrDate && mrDate !== '—');

  assert.equal(formatCurrencyINR(3500, false), '₹3,500');
  assert.ok(formatCurrencyINR(3500, true).startsWith('₹'));
});

test('Phase 3: No page hardcodes static mr-IN in toLocaleTimeString/toLocaleDateString without isMarathi', () => {
  const pagesDir = path.join(frontendRoot, 'src', 'pages');
  const pageFiles = listPageFiles(pagesDir);
  const offenders = [];

  for (const file of pageFiles) {
    const src = fs.readFileSync(file, 'utf8');
    const lines = src.split(/\r?\n/);
    lines.forEach((line, idx) => {
      if (/toLocale(Date|Time)?String\(\s*['"]mr-IN['"]/.test(line)) {
        offenders.push(`${path.relative(frontendRoot, file)}:${idx + 1}`);
      }
    });
  }

  assert.deepEqual(offenders, [], `Static mr-IN locale calls found: ${offenders.join(', ')}`);
});
