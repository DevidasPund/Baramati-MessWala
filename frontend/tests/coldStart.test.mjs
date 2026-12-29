import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const readFrontend = (relPath) =>
  fs.readFileSync(path.join(process.cwd(), 'frontend', relPath), 'utf8');

test('Phase 2: api.js implements GET-only cold-start retry, deduplicated /health check, and timeout/connection flags', () => {
  const apiSrc = readFrontend('src/services/api.js');

  assert.match(apiSrc, /timeout:\s*65000/);
  assert.match(apiSrc, /export const checkServerHealth\b/);
  assert.match(apiSrc, /activeHealthCheckPromise/);
  assert.match(apiSrc, /`\$\{baseURL\}\/health`/);
  assert.match(apiSrc, /isSafeMethod\s*=\s*\(config\?\.method\s*\|\|\s*'get'\)\.toUpperCase\(\)\s*===\s*'GET'/);
  assert.match(apiSrc, /if\s*\(isSafeMethod\s*&&\s*isColdStartError/);
  assert.match(apiSrc, /isRateLimited\s*=\s*status\s*===\s*429/);
  assert.match(apiSrc, /enrichedError\.isRateLimited\s*=\s*isRateLimited/);
  assert.match(apiSrc, /Server is waking up\. Please wait\.\.\./);
  assert.match(apiSrc, /enrichedError\.isTimeout\s*=\s*isTimeout/);
  assert.match(apiSrc, /enrichedError\.isConnectionError\s*=\s*isConnectionError/);
});

test('Phase 2: DabewalaLoadingScreen and LoginPage provide slow-response notice, honest errors, and retry', () => {
  const splashSrc = readFrontend('src/components/common/DabewalaLoadingScreen.jsx');
  const loginSrc = readFrontend('src/pages/public/LoginPage.jsx');
  const translationsSrc = readFrontend('src/i18n/translations.js');

  assert.match(splashSrc, /Server is waking up\. Please wait\.\.\./);
  assert.match(splashSrc, /checkServerHealth/);
  assert.match(splashSrc, /handleRetryClick/);

  assert.match(loginSrc, /ColdStartBanner/);
  assert.match(loginSrc, /checkServerHealth\(\{\s*timeoutMs:\s*20000\s*\}\)/);
  assert.match(loginSrc, /err\.isTimeout/);
  assert.match(loginSrc, /err\.isRateLimited/);
  assert.match(loginSrc, /canRetryConnection/);

  assert.match(translationsSrc, /coldStartTitle:\s*'Server is waking up\. Please wait\.\.\.'/);
});
