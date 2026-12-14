import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FRONTEND_SRC = path.resolve(__dirname, '../src');

function hexToRgb(hex) {
  const clean = hex.replace('#', '');
  return [0, 2, 4].map((i) => parseInt(clean.slice(i, i + 2), 16) / 255);
}

function relativeLuminance(hex) {
  const [r, g, b] = hexToRgb(hex).map((c) =>
    c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(fgHex, bgHex) {
  const l1 = relativeLuminance(fgHex);
  const l2 = relativeLuminance(bgHex);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function blendHex(fgHex, bgHex, alpha) {
  const [r1, g1, b1] = [0, 2, 4].map((i) => parseInt(fgHex.slice(1 + i, 3 + i), 16));
  const [r2, g2, b2] = [0, 2, 4].map((i) => parseInt(bgHex.slice(1 + i, 3 + i), 16));
  const mix = (a, b) => Math.round(a * alpha + b * (1 - alpha)).toString(16).padStart(2, '0');
  return `#${mix(r1, r2)}${mix(g1, g2)}${mix(b1, b2)}`;
}

function walkFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(p, out);
    else if (/\.(jsx|js)$/.test(entry.name)) out.push(p);
  }
  return out;
}

test('CSS custom properties and placeholder rules enforce >= 4.5:1 WCAG AA contrast', () => {
  const css = fs.readFileSync(path.join(FRONTEND_SRC, 'index.css'), 'utf8');

  const extractVar = (name) => {
    const m = css.match(new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})`));
    assert.ok(m, `Missing CSS variable ${name}`);
    return m[1];
  };

  const secondary = extractVar('--mm-text-secondary');
  const primary = extractVar('--mm-text-primary');
  const success = extractVar('--mm-success');
  const warning = extractVar('--mm-warning');
  const danger = extractVar('--mm-danger');

  for (const surface of ['#FFFFFF', '#FAF6ED', '#F4F6F1']) {
    assert.ok(contrastRatio(primary, surface) >= 4.5, `primary ${primary} on ${surface}`);
    assert.ok(contrastRatio(secondary, surface) >= 4.5, `secondary ${secondary} on ${surface}`);
    assert.ok(contrastRatio(success, surface) >= 4.5, `success ${success} on ${surface}`);
    assert.ok(contrastRatio(warning, surface) >= 4.5, `warning ${warning} on ${surface}`);
    assert.ok(contrastRatio(danger, surface) >= 4.5, `danger ${danger} on ${surface}`);
  }

  assert.match(css, /input::placeholder/);
  assert.match(css, /\.dark\s+input::placeholder/);
  assert.ok(contrastRatio('#CBD5E1', '#281309') >= 4.5, 'Dark placeholder contrast >= 4.5:1');
});

test('DesignSystem badges, buttons, and layout opacity text pairs satisfy WCAG AA contrast', () => {
  assert.ok(contrastRatio('#FFFFFF', '#205D48') >= 4.5, 'Primary button contrast');
  assert.ok(contrastRatio('#205D48', '#FAF6ED') >= 4.5, 'Secondary button contrast');
  assert.ok(contrastRatio('#123F30', '#FFC94A') >= 4.5, 'Accent button contrast');
  assert.ok(contrastRatio('#FFFFFF', '#C2352E') >= 4.5, 'Danger button contrast');

  assert.ok(
    contrastRatio('#1A6B48', blendHex('#21865B', '#FFFFFF', 0.12)) >= 4.5,
    'Success badge contrast on 12% green tint'
  );
  assert.ok(
    contrastRatio('#855206', blendHex('#E8A33A', '#FFFFFF', 0.15)) >= 4.5,
    'Warning badge contrast on 15% amber tint'
  );
  assert.ok(
    contrastRatio('#B8322C', blendHex('#C2352E', '#FFFFFF', 0.12)) >= 4.5,
    'Danger badge contrast on 12% red tint'
  );

  assert.ok(
    contrastRatio(blendHex('#A7F3D0', '#123F30', 0.9), '#123F30') >= 4.5,
    'Sidebar heading contrast on dark forest backdrop'
  );
  assert.ok(
    contrastRatio(blendHex('#FAF6ED', '#205D48', 0.9), '#205D48') >= 4.5,
    'Header subtitle contrast on primary green'
  );
});

test('Light-surface muted and brand low-contrast tokens are eliminated across Customer, Staff, and Admin screens', () => {
  const files = walkFiles(FRONTEND_SRC);

  for (const filePath of files) {
    const rel = path.relative(FRONTEND_SRC, filePath).replace(/\\/g, '/');
    const src = fs.readFileSync(filePath, 'utf8');

    assert.equal(/#758179/.test(src), false, `Old low-contrast #758179 remains in ${rel}`);
    assert.equal(/#D94A43/.test(src), false, `Old low-contrast #D94A43 remains in ${rel}`);
    assert.equal(/text-\[#21865B\]/.test(src), false, `Old low-contrast text-[#21865B] remains in ${rel}`);
    assert.equal(/text-emerald-200\/60/.test(src), false, `Low-contrast emerald-200/60 remains in ${rel}`);

    if (rel !== 'components/public/Footer.jsx') {
      assert.equal(
        /(?<![:\w-])text-(?:slate|stone|gray)-400\b/.test(src),
        false,
        `Low-contrast text-*-400 on light surface remains in ${rel}`
      );
    }

    assert.equal(
      /(?<!dark:)(?:placeholder:text-|placeholder-)(?:slate|stone|gray)-[345]00\b/.test(src),
      false,
      `Low-contrast explicit placeholder class remains in ${rel}`
    );
  }
});
