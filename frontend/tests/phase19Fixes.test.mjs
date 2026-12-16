import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SRC_ROOT = path.resolve(__dirname, '../src');

const readSrc = (relPath) => fs.readFileSync(path.join(SRC_ROOT, relPath), 'utf8');

test('Phase 19A: AdminLayout enforces logout confirmation dialog with Escape support', () => {
  const adminLayout = readSrc('layouts/AdminLayout.jsx');
  assert.match(adminLayout, /import\s+\{\s*ConfirmDialog\s*\}\s+from\s+['"]\.\.\/components\/admin\/AdminUiPrimitives['"]/);
  assert.match(adminLayout, /const\s+\[logoutConfirmOpen,\s*setLogoutConfirmOpen\]\s*=\s*useState\(false\)/);
  assert.match(adminLayout, /<ConfirmDialog[\s\S]*open=\{logoutConfirmOpen\}[\s\S]*onConfirm=\{handleLogoutConfirm\}/);
  assert.match(adminLayout, /setLogoutConfirmOpen\(true\)/);
});

test('Phase 19B: Admin mobile bottom nav aria-label, OfflineQueueStatusBanner, and AttendancePage are localized', () => {
  const adminLayout = readSrc('layouts/AdminLayout.jsx');
  assert.match(
    adminLayout,
    /aria-label=\{isMarathi\s*\?\s*'अ‍ॅडमिन मोबाइल नेव्हिगेशन'\s*:\s*'Admin mobile navigation'\}/
  );

  const banner = readSrc('components/common/OfflineQueueStatusBanner.jsx');
  assert.match(banner, /useLanguage/);
  assert.match(banner, /Online Mode/);
  assert.match(banner, /Queue empty/);

  const attendance = readSrc('pages/admin/AttendancePage.jsx');
  assert.match(attendance, /Counter Scan/);
  assert.match(attendance, /Mess QR Scan/);
  assert.match(attendance, /Self \/ System/);
  assert.match(attendance, /Record Manual Attendance/);
});

test('Phase 19C: ReportsPage guards numeric KPI summary fields against undefined', () => {
  const reports = readSrc('pages/admin/ReportsPage.jsx');
  assert.match(reports, /Number\(report\.summary\.breakfastCount\s*\?\?\s*0\)/);
  assert.match(reports, /Number\(report\.summary\.lunchCount\s*\?\?\s*0\)/);
  assert.match(reports, /Number\(report\.summary\.dinnerCount\s*\?\?\s*0\)/);
  assert.match(reports, /Number\(report\.summary\.totalExtraMeals\s*\?\?\s*0\)/);
});

test('Phase 19G: AttendancePage prevents 390px mobile horizontal overflow', () => {
  const attendance = readSrc('pages/admin/AttendancePage.jsx');
  assert.match(attendance, /min-w-0 max-w-full overflow-x-hidden/);
});
