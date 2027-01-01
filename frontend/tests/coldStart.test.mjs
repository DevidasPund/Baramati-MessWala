import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  getHealthUrl,
  getNextWakeDelayMs,
  ensureServerAwake,
  abortServerWake,
  isServerWakeActive,
  MAX_WAKE_WAIT_MS,
  WAKE_RETRY_DELAYS_MS,
} from '../src/services/api.js';

const readFrontend = (relPath) =>
  fs.readFileSync(path.join(process.cwd(), 'frontend', relPath), 'utf8');

test('Phase 2: api.js implements GET-only wake-up replay, lightweight /health check, and timeout/connection flags', () => {
  const apiSrc = readFrontend('src/services/api.js');

  assert.match(apiSrc, /timeout:\s*65000/);
  assert.match(apiSrc, /export const checkServerHealth\b/);
  assert.match(apiSrc, /export const ensureServerAwake\b/);
  assert.match(apiSrc, /activeHealthCheckPromise/);
  assert.match(apiSrc, /activeWakePromise/);
  assert.match(apiSrc, /isSafeMethod\s*=\s*\(config\?\.method\s*\|\|\s*'get'\)\.toUpperCase\(\)\s*===\s*'GET'/);
  assert.match(apiSrc, /status\s*!==\s*401\s*&&\s*status\s*!==\s*403/);
  assert.match(apiSrc, /isRateLimited\s*=\s*status\s*===\s*429/);
  assert.match(apiSrc, /enrichedError\.isRateLimited\s*=\s*isRateLimited/);
  assert.match(apiSrc, /Server is waking up\. Please wait\.\.\.|Starting server\.\.\. Please wait\./);
  assert.match(apiSrc, /SERVER_READY_DISPLAY_MS\s*=\s*3000/);
  assert.match(apiSrc, /res\.data\?\.status\s*===\s*'healthy'/);
  assert.match(apiSrc, /enrichedError\.isTimeout\s*=\s*isTimeout/);
  assert.match(apiSrc, /enrichedError\.isConnectionError\s*=\s*isConnectionError/);
});

test('Phase 2: DabewalaLoadingScreen, HomePage, App, and LoginPage use shared 90s wake-up without duplicate toast errors', () => {
  const splashSrc = readFrontend('src/components/common/DabewalaLoadingScreen.jsx');
  const loginSrc = readFrontend('src/pages/public/LoginPage.jsx');
  const homeSrc = readFrontend('src/pages/public/HomePage.jsx');
  const bannerSrc = readFrontend('src/components/common/StatePrimitives.jsx');
  const appSrc = readFrontend('src/App.jsx');
  const translationsSrc = readFrontend('src/i18n/translations.js');

  assert.match(appSrc, /ensureServerAwake\(\)/);
  assert.match(homeSrc, /ColdStartBanner/);
  assert.match(bannerSrc, /Starting server\.\.\. Please wait\./);
  assert.match(bannerSrc, /Server is ready!/);
  assert.match(splashSrc, /Server is waking up\. Please wait\.\.\./);
  assert.match(splashSrc, /checkServerHealth/);
  assert.match(splashSrc, /handleRetryClick/);

  assert.match(loginSrc, /ColdStartBanner/);
  assert.match(loginSrc, /ensureServerAwake/);
  assert.match(loginSrc, /isServerWakeActive/);
  assert.match(loginSrc, /loginSubmittingRef/);
  assert.match(loginSrc, /Starting server\.\.\. Please wait\./);
  assert.match(loginSrc, /firstStatus\s*!==\s*401/);
  assert.match(loginSrc, /firstStatus\s*!==\s*403/);
  assert.match(loginSrc, /firstStatus\s*!==\s*429/);
  assert.match(loginSrc, /err\.isTimeout/);
  assert.match(loginSrc, /err\.isRateLimited/);
  assert.match(loginSrc, /canRetryConnection/);
  assert.equal(/toast\.error\(/.test(loginSrc), false, 'LoginPage should show one inline error without duplicate toast.error');

  assert.match(translationsSrc, /coldStartTitle:\s*'Server is waking up\. Please wait\.\.\.'/);
});

test('Wake-up helper uses /api/health, 90s budget, increasing backoff, and shared promise deduplication', async () => {
  assert.equal(MAX_WAKE_WAIT_MS, 90000);
  assert.deepEqual(WAKE_RETRY_DELAYS_MS, [1000, 2000, 4000, 8000, 10000]);
  assert.equal(getHealthUrl().endsWith('/api/health'), true);

  assert.equal(getNextWakeDelayMs(0), 1000);
  assert.equal(getNextWakeDelayMs(1), 2000);
  assert.equal(getNextWakeDelayMs(2), 4000);
  assert.equal(getNextWakeDelayMs(3), 8000);
  assert.equal(getNextWakeDelayMs(4), 10000);
  assert.equal(getNextWakeDelayMs(8), 10000);

  let calls = 0;
  const sharedFetcher = async () => {
    calls += 1;
    if (calls < 2) {
      throw new Error('Network Error');
    }
    return { status: 200, data: { status: 'healthy', application: 'MessMate' } };
  };

  const p1 = ensureServerAwake({ maxWaitMs: 5000, healthUrl: 'https://example.test/health', fetcher: sharedFetcher });
  assert.equal(isServerWakeActive(), true);
  const p2 = ensureServerAwake({ maxWaitMs: 5000, healthUrl: 'https://example.test/health', fetcher: sharedFetcher });
  assert.strictEqual(p1, p2);

  const [r1, r2] = await Promise.all([p1, p2]);
  assert.equal(r1.ok, true);
  assert.equal(r2.ok, true);
  assert.equal(calls, 2);
  assert.equal(isServerWakeActive(), false);
});

test('Wake-up stops immediately on 401/403 and times out cleanly after maxWaitMs or abort', async () => {
  let authCalls = 0;
  const authRes = await ensureServerAwake({
    maxWaitMs: 5000,
    healthUrl: 'https://example.test/health',
    fetcher: async () => {
      authCalls += 1;
      const err = new Error('Forbidden');
      err.response = { status: 403 };
      throw err;
    },
  });
  assert.equal(authRes.ok, false);
  assert.equal(authRes.isAuthError, true);
  assert.equal(authCalls, 1);

  const timeoutRes = await ensureServerAwake({
    maxWaitMs: 50,
    healthUrl: 'https://example.test/health',
    fetcher: async () => {
      throw new Error('Still sleeping');
    },
  });
  assert.equal(timeoutRes.ok, false);
  assert.equal(timeoutRes.isTimeout, true);

  const abortPromise = ensureServerAwake({
    maxWaitMs: 5000,
    healthUrl: 'https://example.test/health',
    fetcher: async () => {
      throw new Error('Sleeping');
    },
  });
  setTimeout(() => abortServerWake(), 30);
  const abortedRes = await abortPromise;
  assert.equal(abortedRes.ok, false);
  assert.equal(abortedRes.aborted, true);
});
