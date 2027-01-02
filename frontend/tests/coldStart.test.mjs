import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  getHealthUrl,
  getLightweightHealthUrl,
  getNextWakeDelayMs,
  ensureServerAwake,
  abortServerWake,
  isServerWakeActive,
  executeQueuedLogin,
  markServerHealthy,
  resetServerWarmState,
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
  const loginStatusSrc = readFrontend('src/components/common/LoginServerStatus.jsx');
  const loginSrc = readFrontend('src/pages/public/LoginPage.jsx');
  const homeSrc = readFrontend('src/pages/public/HomePage.jsx');
  const bannerSrc = readFrontend('src/components/common/StatePrimitives.jsx');
  const appSrc = readFrontend('src/App.jsx');
  const translationsSrc = readFrontend('src/i18n/translations.js');

  assert.match(appSrc, /ensureServerAwake\(\)/);
  assert.match(appSrc, /triggerBackgroundWakeup/);
  assert.match(appSrc, /removeEventListener\('focus'/);
  assert.match(appSrc, /removeEventListener\('visibilitychange'/);
  assert.match(homeSrc, /ColdStartBanner/);
  assert.match(bannerSrc, /Starting server\.\.\. Please wait\./);
  assert.match(bannerSrc, /Server is ready!/);
  assert.match(splashSrc, /Server is waking up\. Please wait\.\.\./);
  assert.match(splashSrc, /checkServerHealth/);
  assert.match(splashSrc, /handleRetryClick/);

  assert.match(loginSrc, /LoginServerStatus/);
  assert.equal(/ColdStartBanner/.test(loginSrc), false, 'LoginPage should not render duplicate ColdStartBanner');
  assert.match(loginSrc, /ensureServerAwake/);
  assert.match(loginSrc, /executeQueuedLogin/);
  assert.match(loginSrc, /triggerBackgroundWakeup/);
  assert.match(loginSrc, /isMountedRef/);
  assert.match(loginSrc, /loginSubmittingRef/);
  assert.match(loginSrc, /Starting server\.\.\./);
  assert.match(loginSrc, /Logging in\.\.\./);
  assert.match(loginSrc, /serverStatusPhase === 'idle'/);
  assert.match(loginSrc, /safe-area-inset-top/);
  assert.match(loginSrc, /overflow-x-hidden/);
  assert.match(loginSrc, /err\.isTimeout/);
  assert.match(loginSrc, /err\.isRateLimited/);
  assert.equal(/toast\.error\(/.test(loginSrc), false, 'LoginPage should show one inline error without duplicate toast.error');

  // Phase 4 inline LoginServerStatus states, elapsed timer, progressbar, timeout & WhatsApp link
  assert.match(loginStatusSrc, /सर्व्हरशी जोडत आहे\.\.\./);
  assert.match(loginStatusSrc, /Connecting to server\.\.\./);
  assert.match(loginStatusSrc, /सर्व्हर सुरू होत आहे\.\.\. कृपया प्रतीक्षा करा\./);
  assert.match(loginStatusSrc, /Server is starting\.\.\. Please wait\./);
  assert.match(loginStatusSrc, /सर्व्हर जोडला गेला\. लॉगिन करत आहे\.\.\./);
  assert.match(loginStatusSrc, /Server connected\. Logging in\.\.\./);
  assert.match(loginStatusSrc, /सर्व्हर सुरू होण्यासाठी जास्त वेळ लागत आहे\./);
  assert.match(loginStatusSrc, /The server is taking longer than expected\./);
  assert.match(loginStatusSrc, /role="progressbar"/);
  assert.match(loginStatusSrc, /login-status-elapsed/);
  assert.match(loginStatusSrc, /whatsappHelpUrl/);
  assert.match(loginStatusSrc, /break-words/);

  assert.match(translationsSrc, /coldStartTitle:\s*'Server is waking up\. Please wait\.\.\.'/);
});

test('Wake-up helper uses lightweight /health, 90s budget, ~3s backoff, and shared promise deduplication', async () => {
  assert.equal(MAX_WAKE_WAIT_MS, 90000);
  assert.deepEqual(WAKE_RETRY_DELAYS_MS, [1000, 2000, 3000]);
  assert.equal(getHealthUrl().endsWith('/api/health'), true);
  assert.equal(getLightweightHealthUrl().endsWith('/health'), true);
  assert.equal(getLightweightHealthUrl().includes('/api/health'), false);

  assert.equal(getNextWakeDelayMs(0), 1000);
  assert.equal(getNextWakeDelayMs(1), 2000);
  assert.equal(getNextWakeDelayMs(2), 3000);
  assert.equal(getNextWakeDelayMs(8), 3000);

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

test('Phase 3 executeQueuedLogin: warm server, sleeping recovery, 90s timeout, and no retry on 401/403', async () => {
  // 1. Warm server submits immediately without wake polling
  resetServerWarmState();
  markServerHealthy();
  let warmPosts = 0;
  let warmWakeCalls = 0;
  const warmResult = await executeQueuedLogin({
    getPayload: () => ({ emailOrPhone: '9876543210', password: 'secret', loginMode: 'CUSTOMER' }),
    submitLogin: async (payload) => {
      warmPosts += 1;
      return { data: { token: 'jwt-ok', payload } };
    },
    ensureAwakeFn: async () => {
      warmWakeCalls += 1;
      return { ok: true };
    },
  });
  assert.equal(warmResult.submitted, true);
  assert.equal(warmPosts, 1);
  assert.equal(warmWakeCalls, 0);

  // 2. Sleeping server polls health and submits login POST exactly once using latest credentials
  resetServerWarmState();
  let sleepHealthCalls = 0;
  let sleepPosts = 0;
  let waitingStates = [];
  let editedPassword = 'initial-password';
  const sleepResult = await executeQueuedLogin({
    getPayload: () => ({ emailOrPhone: '9876543210', password: editedPassword, loginMode: 'CUSTOMER' }),
    ensureAwakeFn: () =>
      ensureServerAwake({
        maxWaitMs: 5000,
        healthUrl: 'https://example.test/health',
        fetcher: async () => {
          sleepHealthCalls += 1;
          if (sleepHealthCalls === 1) {
            editedPassword = 'updated-password';
            throw new Error('503 Sleeping');
          }
          return { status: 200, data: { status: 'healthy', application: 'MessMate' } };
        },
      }),
    submitLogin: async (payload) => {
      sleepPosts += 1;
      return { data: { token: 'jwt-after-wake', passwordUsed: payload.password } };
    },
    onWaitingChange: (v) => waitingStates.push(v),
  });
  assert.equal(sleepResult.submitted, true);
  assert.equal(sleepHealthCalls, 2);
  assert.equal(sleepPosts, 1);
  assert.equal(sleepResult.response.data.passwordUsed, 'updated-password');
  assert.deepEqual(waitingStates, [true, false]);

  // 3. 90s timeout: login POST is never submitted
  resetServerWarmState();
  let timeoutPosts = 0;
  let timeoutTriggered = false;
  const timeoutOutcome = await executeQueuedLogin({
    getPayload: () => ({ emailOrPhone: '9876543210', password: 'secret', loginMode: 'CUSTOMER' }),
    ensureAwakeFn: () =>
      ensureServerAwake({
        maxWaitMs: 40,
        healthUrl: 'https://example.test/health',
        fetcher: async () => {
          throw new Error('Still sleeping');
        },
      }),
    submitLogin: async () => {
      timeoutPosts += 1;
      return {};
    },
    onWakeFailure: () => {
      timeoutTriggered = true;
    },
  });
  assert.equal(timeoutOutcome.submitted, false);
  assert.equal(timeoutPosts, 0);
  assert.equal(timeoutTriggered, true);

  // 4. HTTP 401/403 on login POST is never retried automatically
  markServerHealthy();
  for (const status of [401, 403]) {
    let attempts = 0;
    await assert.rejects(
      () =>
        executeQueuedLogin({
          getPayload: () => ({ emailOrPhone: '9876543210', password: 'wrong', loginMode: 'CUSTOMER' }),
          submitLogin: async () => {
            attempts += 1;
            const err = new Error(`HTTP ${status}`);
            err.status = status;
            throw err;
          },
        }),
      (err) => err.status === status
    );
    assert.equal(attempts, 1);
  }
});
