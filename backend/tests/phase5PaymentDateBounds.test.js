import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { getMonthBoundsIST, getStartOfDayIST, getEndOfDayIST } from '../src/utils/timezone.js';

test('Phase 5: getMonthBoundsIST computes exact Asia/Kolkata month boundaries independent of server TZ', () => {
  const bounds = getMonthBoundsIST('2026-12-15');
  assert.equal(bounds.monthKey, '2026-12');
  assert.equal(bounds.startOfMonthStr, '2026-12-01');
  assert.equal(bounds.endOfMonthStr, '2026-12-31');
  assert.equal(bounds.startOfMonth.toISOString(), '2026-11-30T18:30:00.000Z');
  assert.equal(bounds.endOfMonth.toISOString(), '2026-12-31T18:29:59.999Z');

  // Leap-year February check
  const febLeap = getMonthBoundsIST('2028-02-10');
  assert.equal(febLeap.endOfMonthStr, '2028-02-29');
  assert.equal(febLeap.startOfMonth.getTime(), getStartOfDayIST('2028-02-01').getTime());
  assert.equal(febLeap.endOfMonth.getTime(), getEndOfDayIST('2028-02-29').getTime());
});

test('Phase 5: payment.controller.js uses getMonthBoundsIST instead of server-local new Date() month bounds', () => {
  const ctrlSrc = fs.readFileSync(
    path.join(process.cwd(), 'backend', 'src', 'controllers', 'payment.controller.js'),
    'utf8'
  );
  assert.match(ctrlSrc, /getMonthBoundsIST\(todayStr\)/);
  assert.doesNotMatch(ctrlSrc, /new Date\(currentYear,\s*currentMonth\s*-\s*1,\s*1\)/);
});
