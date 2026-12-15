import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

test('Phase 8: CustomerDashboardPage renders today menu, subscription state, upcoming sub, quick actions, and honest attendance', () => {
  const src = read('frontend/src/pages/customer/CustomerDashboardPage.jsx');
  assert.match(src, /\/menu\/today/);
  assert.match(src, /classifySubscriptionState/);
  assert.match(src, /upcomingSub/);
  assert.match(src, /OneTapMealSkipCard/);
  assert.match(src, /No attendance recorded/);
  assert.match(src, /\/customer\/my-qr/);
});

test('Phase 9: CustomerLayout implements 5-tab mobile bottom nav and logout confirmation dialog', () => {
  const src = read('frontend/src/layouts/CustomerLayout.jsx');
  assert.match(src, /grid-cols-5/);
  assert.match(src, /logoutConfirmOpen/);
  assert.match(src, /Confirm Logout/);
  assert.match(src, /खात्यातून लॉगआउट करायचे का\?/);
  assert.match(src, /role="dialog"/);
});

test('Phase 12 & 14: AdminLayout mobile drawer supports Escape key, body scroll lock, role=dialog, and aria-expanded', () => {
  const src = read('frontend/src/layouts/AdminLayout.jsx');
  assert.match(src, /e\.key === 'Escape'/);
  assert.match(src, /document\.body\.style\.overflow = sidebarOpen \? 'hidden' : ''/);
  assert.match(src, /role="dialog"/);
  assert.match(src, /aria-expanded=\{sidebarOpen\}/);
});

test('Admin Panel Master Upgrade: AdminDashboardPage, FoodMenuPage, and AdminUiPrimitives provide IST greetings, live progress, Copy Yesterday, and ConfirmDialog', () => {
  const dashSrc = read('frontend/src/pages/admin/AdminDashboardPage.jsx');
  const menuSrc = read('frontend/src/pages/admin/FoodMenuPage.jsx');
  const primSrc = read('frontend/src/components/admin/AdminUiPrimitives.jsx');

  assert.match(dashSrc, /getGreetingIST/);
  assert.match(dashSrc, /getActiveMealMetaIST/);
  assert.match(dashSrc, /Scan QR Attendance/);

  assert.match(menuSrc, /getTodayISTInputValue/);
  assert.match(menuSrc, /executeCopyYesterday/);
  assert.match(menuSrc, /ConfirmDialog/);
  assert.doesNotMatch(menuSrc, /window\.confirm/);

  assert.match(primSrc, /export const SearchBar/);
  assert.match(primSrc, /export const FilterChips/);
  assert.match(primSrc, /export const MealSwitch/);
  assert.match(primSrc, /export const Modal/);
  assert.match(primSrc, /export const ConfirmDialog/);
});
