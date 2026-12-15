import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FRONTEND_SRC = path.resolve(__dirname, '../src');

test('LoginPage & AuthContext support session persistence, customer redirect, and clear network/5xx error handling', () => {
  const loginSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'pages/public/LoginPage.jsx'), 'utf8');
  const authCtxSrc = fs.readFileSync(path.join(FRONTEND_SRC, 'context/AuthContext.jsx'), 'utf8');

  assert.match(loginSrc, /api\.post\('\/auth\/login'/);
  assert.match(loginSrc, /messmate_remembered_identifier/);
  assert.match(loginSrc, /navigate\('\/customer\/dashboard'\)/);
  assert.match(loginSrc, /navigate\('\/admin\/dashboard'\)/);
  assert.match(loginSrc, /navigate\('\/staff\/dashboard'\)/);
  assert.match(loginSrc, /navigate\('\/change-password'\)/);
  assert.match(loginSrc, /!err\.response/);
  assert.match(loginSrc, /SERVICE_CONFIGURATION_ERROR|AUTH_SERVICE_MISCONFIGURED/);

  assert.match(authCtxSrc, /messmate_token/);
  assert.match(authCtxSrc, /messmate_user/);
  assert.match(authCtxSrc, /\/auth\/me/);
});
