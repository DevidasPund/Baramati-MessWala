import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  evaluateScrollVisibility,
  readScrollMetrics,
} from '../src/utils/scrollVisibility.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FRONTEND_SRC = path.resolve(__dirname, '../src');

test('Shows floating button at top of page including negative overscroll', () => {
  assert.deepEqual(
    evaluateScrollVisibility({ currentScrollY: 0, lastScrollY: 0, currentVisible: true }),
    { visible: true, nextLastScrollY: 0 }
  );
  assert.deepEqual(
    evaluateScrollVisibility({ currentScrollY: -15, lastScrollY: 100, currentVisible: false }),
    { visible: true, nextLastScrollY: 0 }
  );
  assert.deepEqual(
    evaluateScrollVisibility({ currentScrollY: 20, lastScrollY: 120, currentVisible: false, topOffset: 24 }),
    { visible: true, nextLastScrollY: 20 }
  );
});

test('Hides while scrolling down past topOffset + threshold and reappears on scroll up', () => {
  const stepDown = evaluateScrollVisibility({
    currentScrollY: 120,
    lastScrollY: 40,
    currentVisible: true,
    topOffset: 24,
    threshold: 12,
  });
  assert.equal(stepDown.visible, false);
  assert.equal(stepDown.nextLastScrollY, 120);

  // Stopping scroll retains hidden state
  const stoppedHidden = evaluateScrollVisibility({
    currentScrollY: 120,
    lastScrollY: stepDown.nextLastScrollY,
    currentVisible: stepDown.visible,
  });
  assert.equal(stoppedHidden.visible, false);

  // Scrolling up >= threshold brings it back
  const stepUp = evaluateScrollVisibility({
    currentScrollY: 96,
    lastScrollY: 120,
    currentVisible: false,
    threshold: 12,
  });
  assert.equal(stepUp.visible, true);
  assert.equal(stepUp.nextLastScrollY, 96);

  // Stopping scroll while visible retains visible state
  const stoppedVisible = evaluateScrollVisibility({
    currentScrollY: 96,
    lastScrollY: stepUp.nextLastScrollY,
    currentVisible: stepUp.visible,
  });
  assert.equal(stoppedVisible.visible, true);
});

test('Avoids flickering on small jitter movements and accumulates gradual scroll deltas', () => {
  // Small upward jitter (-5px) while hidden must NOT cause flicker
  const jitterUp = evaluateScrollVisibility({
    currentScrollY: 195,
    lastScrollY: 200,
    currentVisible: false,
    threshold: 12,
  });
  assert.equal(jitterUp.visible, false);
  assert.equal(jitterUp.nextLastScrollY, 200);

  // Cumulative small scroll steps downward (+5, +5, +5 => +15 >= 12) triggers hide cleanly
  let state = { visible: true, nextLastScrollY: 40 };
  for (const y of [45, 50]) {
    state = evaluateScrollVisibility({
      currentScrollY: y,
      lastScrollY: state.nextLastScrollY,
      currentVisible: state.visible,
      threshold: 12,
    });
    assert.equal(state.visible, true);
  }
  state = evaluateScrollVisibility({
    currentScrollY: 55,
    lastScrollY: state.nextLastScrollY,
    currentVisible: state.visible,
    threshold: 12,
  });
  assert.equal(state.visible, false);
  assert.equal(state.nextLastScrollY, 55);
});

test('Protects against mobile rubber-band bounce at the very bottom when hidden', () => {
  const maxScrollY = 1200;
  // Bounce up by 2px right at bottom edge stays hidden
  const bounce = evaluateScrollVisibility({
    currentScrollY: 1197,
    lastScrollY: 1200,
    currentVisible: false,
    maxScrollY,
    threshold: 12,
  });
  assert.equal(bounce.visible, false);

  // Intentional upward scroll away from bottom restores visibility
  const deliberateUp = evaluateScrollVisibility({
    currentScrollY: 1150,
    lastScrollY: 1197,
    currentVisible: false,
    maxScrollY,
    threshold: 12,
  });
  assert.equal(deliberateUp.visible, true);
});

test('readScrollMetrics supports both Element scroll containers and window objects', () => {
  const elMetrics = readScrollMetrics({
    scrollTop: 180,
    scrollHeight: 900,
    clientHeight: 400,
  });
  assert.deepEqual(elMetrics, { scrollY: 180, maxScrollY: 500 });

  const winMetrics = readScrollMetrics(
    { scrollY: 240, innerHeight: 800 },
    { scrollingElement: { scrollHeight: 2000, clientHeight: 800, scrollTop: 240 } }
  );
  assert.deepEqual(winMetrics, { scrollY: 240, maxScrollY: 1200 });
});

test('FloatingScanCta and layout files implement accessibility, pointer-events hiding, and bottom clearances', () => {
  const ctaSource = fs.readFileSync(path.join(FRONTEND_SRC, 'components/common/FloatingScanCta.jsx'), 'utf8');
  assert.match(ctaSource, /useScrollDirectionVisibility/);
  assert.match(ctaSource, /pointer-events-none/);
  assert.match(ctaSource, /aria-hidden=\{!isVisible\}/);
  assert.match(ctaSource, /tabIndex=\{isVisible \? 0 : -1\}/);
  assert.match(ctaSource, /desktopBreakpoint === 'md'/);

  const staffLayoutSource = fs.readFileSync(path.join(FRONTEND_SRC, 'layouts/StaffLayout.jsx'), 'utf8');
  assert.match(staffLayoutSource, /desktopBreakpoint="md"/);
  assert.match(staffLayoutSource, /showFloatingScan && \(/);
  assert.match(staffLayoutSource, /md:pb-24/);

  const adminLayoutSource = fs.readFileSync(path.join(FRONTEND_SRC, 'layouts/AdminLayout.jsx'), 'utf8');
  assert.match(adminLayoutSource, /pb-\[calc\(5\.75rem\+env\(safe-area-inset-bottom,0px\)\)\]/);

  const adminDashSource = fs.readFileSync(path.join(FRONTEND_SRC, 'pages/admin/AdminDashboardPage.jsx'), 'utf8');
  assert.match(adminDashSource, /pb-16 lg:pb-(10|14)/);
  assert.match(adminDashSource, /<FloatingScanCta to="\/admin\/qr-scanner"/);
});
