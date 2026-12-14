import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FRONTEND_SRC = path.resolve(__dirname, '../src');

test('OwnerRemindersSection is wired to NotificationsPage and AdminDashboardPage cleanly without auto-send', () => {
  const componentSource = fs.readFileSync(
    path.join(FRONTEND_SRC, 'components/admin/OwnerRemindersSection.jsx'),
    'utf8'
  );
  const notificationsPage = fs.readFileSync(
    path.join(FRONTEND_SRC, 'pages/admin/NotificationsPage.jsx'),
    'utf8'
  );
  const adminDashboard = fs.readFileSync(
    path.join(FRONTEND_SRC, 'pages/admin/AdminDashboardPage.jsx'),
    'utf8'
  );

  assert.match(componentSource, /\/notifications\/reminders/);
  assert.match(componentSource, /\/notifications\/reminders\/generate/);
  assert.match(componentSource, /\/notifications\/reminders\/\$\{item\.id\}\/handled/);
  assert.match(componentSource, /item\.phoneValid && item\.waUrl/);
  assert.match(componentSource, /target="_blank"/);
  assert.match(componentSource, /rel="noopener noreferrer"/);

  // Clicking WhatsApp link must NEVER auto-mark handled in UI
  assert.doesNotMatch(componentSource, /<a[^>]*onClick=\{[^}]*handleToggleHandled/);

  // Mounted in both Admin Dashboard (compact) and Notifications Page (full)
  assert.match(notificationsPage, /<OwnerRemindersSection/);
  assert.match(adminDashboard, /<OwnerRemindersSection compact limit=\{5\}/);
});
