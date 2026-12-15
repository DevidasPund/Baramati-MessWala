import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FRONTEND_SRC = path.resolve(__dirname, '../src');

test('Frontend enforces role-based UI hiding and handles HTTP 403 access denied clearly', () => {
  const apiSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'services/api.js'), 'utf8');
  const appSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'App.jsx'), 'utf8');
  const payMgmtSrc = fs.readFileSync(
    path.join(FRONTEND_SRC, 'pages/admin/PaymentManagementPage.jsx'),
    'utf8'
  );
  const protectedRouteSrc = fs.readFileSync(
    path.join(FRONTEND_SRC, 'components/common/ProtectedRoute.jsx'),
    'utf8'
  );

  assert.match(apiSrc, /messmate:access-denied/);
  assert.match(apiSrc, /response\.status === 403/);
  assert.match(appSrc, /messmate:access-denied/);
  assert.match(payMgmtSrc, /canManagePayments = \['SUPER_ADMIN', 'ADMIN'\]\.includes\(user\?\.role\)/);
  assert.match(payMgmtSrc, /accessDeniedMessage/);
  assert.match(protectedRouteSrc, /allowedRoles/);
});
