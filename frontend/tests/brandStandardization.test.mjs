import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { TRANSLATIONS } from '../src/i18n/translations.js';

const root = process.cwd();
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

test('Phase 4: index.html and manifest.webmanifest standardize MessMate & Baramati Messwala metadata', () => {
  const indexHtml = read('frontend/index.html');
  const manifest = JSON.parse(read('frontend/public/manifest.webmanifest'));

  assert.match(indexHtml, /<title>MessMate – Baramati Messwala \| बारामती मेसवाला<\/title>/);
  assert.match(indexHtml, /content="MessMate"/);
  assert.match(indexHtml, /content="#205D48"/);
  assert.doesNotMatch(indexHtml, /बारामतीचा डबेवाला/);

  assert.equal(manifest.name, 'MessMate — Baramati Messwala');
  assert.equal(manifest.short_name, 'MessMate');
  assert.equal(manifest.theme_color, '#205D48');
  assert.equal(manifest.background_color, '#FAF6ED');
});

test('Phase 4: translations, loading screen, navbar, footer, layouts, login, and home use approved branding', () => {
  assert.equal(TRANSLATIONS.mr.brand.name, 'बारामती मेसवाला');
  assert.equal(TRANSLATIONS.en.brand.name, 'Baramati Messwala');
  assert.equal(TRANSLATIONS.en.brand.product, 'MessMate');

  const files = [
    'frontend/src/components/common/DabewalaLoadingScreen.jsx',
    'frontend/src/components/public/Navbar.jsx',
    'frontend/src/components/public/Footer.jsx',
    'frontend/src/layouts/AdminLayout.jsx',
    'frontend/src/pages/public/LoginPage.jsx',
    'frontend/src/pages/public/HomePage.jsx',
  ];

  for (const rel of files) {
    const content = read(rel);
    assert.doesNotMatch(content, /बारामतीचा डबेवाला/, `${rel} must not contain old brand name`);
    assert.doesNotMatch(content, /Baramati MessWala/, `${rel} must use Baramati Messwala capitalization`);
    assert.doesNotMatch(content, /शाखा नं\./, `${rel} must not contain old branch number copy`);
  }

  const loadingSrc = read('frontend/src/components/common/DabewalaLoadingScreen.jsx');
  assert.match(loadingSrc, /#205D48/);
  assert.match(loadingSrc, /#123F30/);
  assert.match(loadingSrc, /#FFC94A/);
  assert.match(loadingSrc, /MessMate/);
});

test('Phase 4: Backend pdfInvoice.js, whatsapp.js, and emailService.js use standardized branding', () => {
  const pdfSrc = read('backend/src/utils/pdfInvoice.js');
  const waSrc = read('backend/src/integrations/whatsapp.js');
  const emailSrc = read('backend/src/integrations/emailService.js');

  assert.match(pdfSrc, /Baramati Messwala/);
  assert.match(pdfSrc, /MessMate/);
  assert.doesNotMatch(pdfSrc, /Baramati MessWala/);

  assert.match(waSrc, /const messName = 'Baramati Messwala'/);
  assert.match(waSrc, /MessMate/);

  assert.doesNotMatch(emailSrc, /बारामतीचा डबेवाला/);
  assert.match(emailSrc, /Baramati Messwala/);
  assert.match(emailSrc, /MessMate/);
});
