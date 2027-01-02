import axios from 'axios';
import toast from 'react-hot-toast';
import { mapApiErrorMessage } from '../i18n/apiErrors.js';
import {
  executeDedupedGet,
  invalidateCacheForMutation,
  clearApiCache,
} from './apiCache.js';
import { clearDashboardCache } from './dashboardCache.js';

// Normalize VITE_API_URL to ensure /api suffix is present and trailing slashes are handled
const rawApiUrl = import.meta.env?.VITE_API_URL;
let baseURL = '/api';

if (rawApiUrl && typeof rawApiUrl === 'string') {
  const trimmed = rawApiUrl.trim().replace(/\/+$/, '');
  if (trimmed) {
    const withProtocol = trimmed.startsWith('//') ? `https:${trimmed}` : trimmed;
    baseURL = withProtocol.endsWith('/api') ? withProtocol : `${withProtocol}/api`;
  }
}

if (import.meta.env?.PROD && baseURL.startsWith('/')) {
  console.warn('[MessMate API] VITE_API_URL is not set to an absolute backend URL in production; falling back to relative /api.');
}

// 65-second timeout to safely accommodate Render Free-Tier cold starts (45-60s)
const api = axios.create({
  baseURL,
  timeout: 65000,
});

let coldStartTimer = null;
let inFlightRequests = 0;
let activeHealthCheckPromise = null;
let activeWakePromise = null;
let activeWakeAbortController = null;
let activeWakeSleepTimer = null;
let activeWakeRejectSleep = null;
let readyHideTimer = null;
let lastHealthyTimestamp = 0;
let lastBackgroundWakeTriggerAt = 0;
let lastWakeState = {
  active: false,
  attempt: 0,
  elapsedSeconds: 0,
  maxWaitSeconds: 90,
  progressPct: 0,
  status: 'idle',
};

export const MAX_WAKE_WAIT_MS = 90000;
export const WAKE_RETRY_DELAYS_MS = [1000, 2000, 3000];
export const SERVER_READY_DISPLAY_MS = 3000;
export const SERVER_WARM_WINDOW_MS = 30000;

export const getHealthUrl = () => `${baseURL}/health`;

export const getLightweightHealthUrl = () => {
  if (baseURL === '/api') return '/health';
  if (baseURL.endsWith('/api')) return `${baseURL.slice(0, -4)}/health`;
  return `${baseURL}/health`;
};

export const markServerHealthy = (nowMs = Date.now()) => {
  lastHealthyTimestamp = nowMs;
};

export const isServerKnownWarm = (nowMs = Date.now()) =>
  lastHealthyTimestamp > 0 && nowMs - lastHealthyTimestamp < SERVER_WARM_WINDOW_MS;

export const resetServerWarmState = () => {
  lastHealthyTimestamp = 0;
  lastBackgroundWakeTriggerAt = 0;
};

export const getWakeStatus = () => ({ ...lastWakeState });

export const getNextWakeDelayMs = (attemptIndex = 0) =>
  WAKE_RETRY_DELAYS_MS[Math.min(Math.max(0, attemptIndex), WAKE_RETRY_DELAYS_MS.length - 1)];

export const isServerWakeActive = () => Boolean(activeWakePromise);

export const abortServerWake = () => {
  if (activeWakeAbortController) {
    activeWakeAbortController.abort();
    activeWakeAbortController = null;
  }
  if (activeWakeSleepTimer) {
    clearTimeout(activeWakeSleepTimer);
    activeWakeSleepTimer = null;
  }
  if (activeWakeRejectSleep) {
    activeWakeRejectSleep(new Error('WAKE_ABORTED'));
    activeWakeRejectSleep = null;
  }
};

const isEnglishSelected = () => {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem('messmate_lang') === 'en';
  } catch {
    return false;
  }
};

const emitColdStartEvent = (detail) => {
  lastWakeState = { ...lastWakeState, ...detail };
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('messmate:cold-start', { detail: lastWakeState }));
  }
};

const getColdStartToastText = (elapsedSeconds = 0) => {
  const en = isEnglishSelected();
  if (elapsedSeconds > 0) {
    return en
      ? `Starting server... Please wait. (${elapsedSeconds}s / 90s)`
      : `सर्व्हर सुरू होत आहे... कृपया थोडा वेळ थांबा. (${elapsedSeconds}s / 90s)`;
  }
  return en
    ? 'Starting server... Please wait.'
    : 'सर्व्हर सुरू होत आहे... कृपया थोडा वेळ थांबा.';
};

const clearColdStartIndicator = (status = 'ready') => {
  if (coldStartTimer) {
    clearTimeout(coldStartTimer);
    coldStartTimer = null;
  }
  if (readyHideTimer) {
    clearTimeout(readyHideTimer);
    readyHideTimer = null;
  }
  if (status === 'ready') {
    emitColdStartEvent({
      active: true,
      attempt: 0,
      elapsedSeconds: 0,
      maxWaitSeconds: 90,
      progressPct: 100,
      status: 'ready',
    });
    readyHideTimer = setTimeout(() => {
      readyHideTimer = null;
      emitColdStartEvent({
        active: false,
        attempt: 0,
        elapsedSeconds: 0,
        maxWaitSeconds: 90,
        progressPct: 0,
        status: 'idle',
      });
    }, SERVER_READY_DISPLAY_MS);
  } else {
    emitColdStartEvent({
      active: false,
      attempt: 0,
      elapsedSeconds: 0,
      maxWaitSeconds: 90,
      progressPct: 0,
      status,
    });
  }
  toast.dismiss('server-cold-start');
};

/**
 * Shared 90-second wake-up manager with increasing backoff (1s, 2s, 4s, 8s, 10s, 10s...).
 * Multiple callers share the same activeWakePromise so duplicate /health requests are never sent.
 */
export const ensureServerAwake = ({
  maxWaitMs = MAX_WAKE_WAIT_MS,
  healthUrl = getLightweightHealthUrl(),
  fetcher = null,
} = {}) => {
  if (activeWakePromise) {
    return activeWakePromise;
  }

  activeWakePromise = (async () => {
    const startedAt = Date.now();
    let attempt = 0;

    if (readyHideTimer) {
      clearTimeout(readyHideTimer);
      readyHideTimer = null;
    }
    emitColdStartEvent({
      active: true,
      attempt: 0,
      elapsedSeconds: 0,
      maxWaitSeconds: Math.round(maxWaitMs / 1000),
      progressPct: 15,
      status: 'waking',
    });

    while (true) {
      const elapsedMs = Date.now() - startedAt;
      const remainingMs = maxWaitMs - elapsedMs;
      if (remainingMs <= 0) {
        clearColdStartIndicator('timeout');
        return {
          ok: false,
          isTimeout: true,
          elapsedMs,
          attempts: attempt,
          error: 'Server wake-up timed out after 90 seconds.',
        };
      }

      const controller = new AbortController();
      activeWakeAbortController = controller;
      const attemptTimeout = Math.min(10000, remainingMs);
      const timeoutId = setTimeout(() => controller.abort(), attemptTimeout);

      try {
        const res = fetcher
          ? await fetcher(healthUrl, { signal: controller.signal, timeout: attemptTimeout })
          : await axios.get(healthUrl, { signal: controller.signal, timeout: attemptTimeout });
        clearTimeout(timeoutId);
        activeWakeAbortController = null;

        if (res && res.status === 200 && (res.data?.status === 'healthy' || res.data?.status === 'ok')) {
          markServerHealthy();
          clearColdStartIndicator('ready');
          return {
            ok: true,
            status: res.status,
            data: res.data,
            elapsedMs: Date.now() - startedAt,
            attempts: attempt + 1,
          };
        }
      } catch (err) {
        clearTimeout(timeoutId);
        activeWakeAbortController = null;
        if (err?.message === 'WAKE_ABORTED') {
          clearColdStartIndicator('aborted');
          return { ok: false, aborted: true, elapsedMs: Date.now() - startedAt, attempts: attempt + 1 };
        }
        const errStatus = err?.response?.status;
        if (errStatus === 401 || errStatus === 403) {
          clearColdStartIndicator('error');
          return {
            ok: false,
            status: errStatus,
            isAuthError: true,
            elapsedMs: Date.now() - startedAt,
            attempts: attempt + 1,
            error: err?.message || 'Unauthorized',
          };
        }
      }

      const afterAttemptElapsed = Date.now() - startedAt;
      const afterRemaining = maxWaitMs - afterAttemptElapsed;
      if (afterRemaining <= 0) {
        clearColdStartIndicator('timeout');
        return {
          ok: false,
          isTimeout: true,
          elapsedMs: afterAttemptElapsed,
          attempts: attempt + 1,
          error: 'Server wake-up timed out after 90 seconds.',
        };
      }

      const delayMs = Math.min(getNextWakeDelayMs(attempt), afterRemaining);
      attempt += 1;
      const elapsedSeconds = Math.max(1, Math.round(afterAttemptElapsed / 1000));
      const maxWaitSeconds = Math.round(maxWaitMs / 1000);
      const progressPct = Math.min(92, Math.max(15, Math.round((afterAttemptElapsed / maxWaitMs) * 100)));

      emitColdStartEvent({
        active: true,
        attempt,
        elapsedSeconds,
        maxWaitSeconds,
        progressPct,
        status: 'waking',
      });

      try {
        await new Promise((resolve, reject) => {
          activeWakeRejectSleep = reject;
          activeWakeSleepTimer = setTimeout(() => {
            activeWakeSleepTimer = null;
            activeWakeRejectSleep = null;
            resolve();
          }, delayMs);
        });
      } catch {
        clearColdStartIndicator('aborted');
        return { ok: false, aborted: true, elapsedMs: Date.now() - startedAt, attempts: attempt };
      }
    }
  })().finally(() => {
    activeWakePromise = null;
    activeWakeAbortController = null;
    activeWakeSleepTimer = null;
    activeWakeRejectSleep = null;
  });

  return activeWakePromise;
};

/**
 * Lightweight, deduplicated health check against GET /health.
 * Avoids aggressive polling by sharing any in-flight check.
 */
export const checkServerHealth = async ({
  timeoutMs = 20000,
  healthUrl = getLightweightHealthUrl(),
} = {}) => {
  if (activeHealthCheckPromise) {
    return activeHealthCheckPromise;
  }

  const controller = new AbortController();
  const timerId = setTimeout(() => controller.abort(), timeoutMs);

  activeHealthCheckPromise = axios
    .get(healthUrl, { timeout: timeoutMs, signal: controller.signal })
    .then((res) => {
      const ok = res.status >= 200 && res.status < 300;
      if (ok) markServerHealthy();
      return {
        ok,
        status: res.status,
        data: res.data,
        error: null,
      };
    })
    .catch((err) => {
      const isTimeout =
        err?.code === 'ECONNABORTED' ||
        err?.name === 'CanceledError' ||
        /timeout|abort/i.test(err?.message || '');
      const status = err?.response?.status || null;
      const isRateLimited = status === 429;
      const isBrowserOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
      const isWakingUp =
        isTimeout ||
        isRateLimited ||
        status === 502 ||
        status === 503 ||
        status === 504 ||
        (!err?.response && !isBrowserOffline);
      return {
        ok: false,
        status,
        isTimeout,
        isRateLimited,
        isWakingUp,
        isConnectionError: !err?.response,
        error: err?.response?.data?.message || err?.message || 'Health check failed',
      };
    })
    .finally(() => {
      clearTimeout(timerId);
      activeHealthCheckPromise = null;
    });

  return activeHealthCheckPromise;
};

/**
 * Fire-and-forget lightweight wake-up for startup, mount, focus, and visibilitychange.
 * Avoids overlapping loops and skips when server was recently verified warm.
 */
export const triggerBackgroundWakeup = ({ minCooldownMs = 15000 } = {}) => {
  const now = Date.now();
  if (isServerWakeActive() || isServerKnownWarm(now)) {
    return null;
  }
  if (now - lastBackgroundWakeTriggerAt < minCooldownMs) {
    return null;
  }
  lastBackgroundWakeTriggerAt = now;
  return ensureServerAwake().catch(() => null);
};

/**
 * Queued login orchestrator:
 * - If server is sleeping/unknown, joins or starts 90s /health polling first.
 * - Submits login POST at most once after /health succeeds.
 * - Never retries login POST automatically (even on 401/403/5xx/network error).
 */
export const executeQueuedLogin = async ({
  submitLogin,
  getPayload,
  isWarmFn = isServerKnownWarm,
  isWakeActiveFn = isServerWakeActive,
  ensureAwakeFn = ensureServerAwake,
  onWaitingChange = () => {},
  onSubmittingChange = () => {},
  onWakeFailure = () => {},
}) => {
  if (!isWarmFn() || isWakeActiveFn()) {
    onWaitingChange(true);
    let wakeRes;
    try {
      wakeRes = await ensureAwakeFn();
    } finally {
      onWaitingChange(false);
    }
    if (!wakeRes?.ok) {
      onWakeFailure(wakeRes);
      return { submitted: false, wakeResult: wakeRes };
    }
  }

  onSubmittingChange(true);
  try {
    const payload = getPayload();
    const response = await submitLogin(payload);
    return { submitted: true, response };
  } finally {
    onSubmittingChange(false);
  }
};

api.interceptors.request.use(
  (config) => {
    inFlightRequests += 1;
    const token = localStorage.getItem('messmate_token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }

    // If request takes longer than 3.5 seconds, show cold-start warning for Render free instances
    if (!coldStartTimer && !config?.skipColdStartBanner) {
      coldStartTimer = setTimeout(() => {
        if (inFlightRequests <= 0) return;
        emitColdStartEvent({
          active: true,
          attempt: 1,
          elapsedSeconds: 4,
          maxWaitSeconds: 90,
          progressPct: 20,
          status: 'waking',
        });
      }, 3500);
    }

    return config;
  },
  (error) => {
    inFlightRequests = Math.max(0, inFlightRequests - 1);
    if (inFlightRequests === 0 && !isServerWakeActive()) {
      clearColdStartIndicator('ready');
    }
    return Promise.reject(error);
  }
);

api.interceptors.response.use(
  (response) => {
    inFlightRequests = Math.max(0, inFlightRequests - 1);
    markServerHealthy();
    if (inFlightRequests === 0 && !isServerWakeActive()) {
      clearColdStartIndicator('ready');
    }
    return response.data;
  },
  async (error) => {
    inFlightRequests = Math.max(0, inFlightRequests - 1);

    const config = error.config;
    const status = error.response?.status;
    const isTimeout =
      error.code === 'ECONNABORTED' ||
      /timeout/i.test(error.message || '');
    const isConnectionError = !error.response;
    const isRateLimited = status === 429;
    const isColdStartError =
      isConnectionError ||
      isRateLimited ||
      status === 502 ||
      status === 503 ||
      status === 504 ||
      isTimeout ||
      error.message?.includes('Network Error');

    const isSafeMethod = (config?.method || 'get').toUpperCase() === 'GET';

    // Never auto-retry 401/403 or non-GET requests.
    // For safe GET requests hitting a cold start, await the shared 90s wake-up promise and replay once.
    if (isSafeMethod && isColdStartError && status !== 401 && status !== 403 && config && !config.__replayedAfterWake) {
      config.__replayedAfterWake = true;
      const wakeResult = await ensureServerAwake();
      if (wakeResult?.ok) {
        return api(config);
      }
    }

    if (inFlightRequests === 0 && !isServerWakeActive()) {
      clearColdStartIndicator('error');
    }

    const requestUrl = config?.url || '';
    const isAuthAttempt = requestUrl.includes('/auth/login') || requestUrl.includes('/auth/register');

    if (status === 401 && !isAuthAttempt) {
      clearApiCache();
      clearDashboardCache();
      localStorage.removeItem('messmate_token');
      localStorage.removeItem('messmate_user');
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('messmate:session-expired'));
      }
    } else if (status === 403 && error.response?.data?.code === 'PASSWORD_CHANGE_REQUIRED') {
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('messmate:password-change-required'));
      }
    } else if (status === 403) {
      if (typeof window !== 'undefined') {
        const enForbidden = isEnglishSelected();
        const forbiddenMessage = mapApiErrorMessage({
          code: error.response?.data?.code || 'FORBIDDEN',
          status: 403,
          rawMessage: error.response?.data?.message,
          lang: enForbidden ? 'en' : 'mr',
        });
        window.dispatchEvent(
          new CustomEvent('messmate:access-denied', {
            detail: {
              message: forbiddenMessage,
            },
          })
        );
      }
    }

    const en = isEnglishSelected();
    const isBrowserOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
    const defaultMessage = isTimeout
      ? en
        ? 'Server request timed out. Please try again.'
        : 'सर्व्हरला प्रतिसाद देण्यास वेळ लागला (Timeout). कृपया पुन्हा प्रयत्न करा.'
      : isConnectionError
      ? isBrowserOffline
        ? en
          ? 'No internet connection detected. Please check your network and try again.'
          : 'इंटरनेट कनेक्शन बंद आहे. कृपया नेटवर्क तपासा आणि पुन्हा प्रयत्न करा.'
        : en
        ? 'Unable to connect to the server (it may still be waking up). Please wait a few seconds and try again.'
        : 'सर्व्हरशी संपर्क होऊ शकला नाही (सर्व्हर सुरू होत असू शकतो). कृपया काही सेकंद थांबून पुन्हा प्रयत्न करा.'
      : en
      ? 'An error occurred. Please try again.'
      : 'काहीतरी त्रुटी आली, कृपया पुन्हा प्रयत्न करा';

    const rawMessage = error.response?.data?.message;
    const mappedMessage = mapApiErrorMessage({
      code: error.response?.data?.code || error.code,
      status,
      rawMessage,
      lang: en ? 'en' : 'mr',
    });
    const message = mappedMessage || defaultMessage;
    const enrichedError = new Error(message);
    enrichedError.rawMessage = rawMessage;
    enrichedError.response = error.response;
    enrichedError.status = status;
    enrichedError.code = error.response?.data?.code || error.code;
    enrichedError.isTimeout = isTimeout;
    enrichedError.isConnectionError = isConnectionError;
    enrichedError.isRateLimited = isRateLimited;
    enrichedError.isColdStart = isColdStartError;
    return Promise.reject(enrichedError);
  }
);

/**
 * Secure file download via Authorization Bearer header (avoids exposing JWTs in URL query strings).
 */
export const downloadProtectedFile = async (apiPath, fallbackFilename = 'download.pdf') => {
  const token = localStorage.getItem('messmate_token');
  const fullUrl = `${baseURL}${apiPath.startsWith('/') ? apiPath : `/${apiPath}`}`;
  const response = await fetch(fullUrl, {
    method: 'GET',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });

  if (!response.ok) {
    const en = isEnglishSelected();
    if (response.status === 403) {
      throw new Error(
        en
          ? 'Access denied: you do not have permission to download this file.'
          : 'प्रवेश नाकारला: ही फाइल डाउनलोड करण्याचे अधिकार नाहीत.'
      );
    }
    throw new Error(en ? 'Failed to download file.' : 'फाइल डाउनलोड करण्यात अडचण आली.');
  }

  const blob = await response.blob();
  const disposition = response.headers.get('Content-Disposition') || '';
  const match = disposition.match(/filename[^;=\n]*=((['"]).*?\2|[^;\n]*)/i);
  const filename = match ? match[1].replace(/['"]/g, '') : fallbackFilename;

  const objectUrl = window.URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.URL.revokeObjectURL(objectUrl);
};

/**
 * Fetches a private payment screenshot securely via Bearer token.
 * Uses short-lived signed Supabase Storage URL when available, or authenticated Blob URL locally.
 */
export const fetchProtectedScreenshotUrl = async (paymentId) => {
  const res = await api.get(`/payments/${paymentId}/screenshot`, {
    params: { format: 'json' },
  });
  const payload = res?.data || {};
  if (payload.storageType === 'SUPABASE' && payload.url) {
    return {
      url: payload.url,
      revoke: () => {},
    };
  }

  const token = localStorage.getItem('messmate_token');
  const fullUrl = `${baseURL}/payments/${paymentId}/screenshot`;
  const response = await fetch(fullUrl, {
    method: 'GET',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!response.ok) {
    throw new Error('पेमेंट स्क्रीनशॉट लोड करता आला नाही. (Unable to load payment screenshot.)');
  }
  const blob = await response.blob();
  const objectUrl = window.URL.createObjectURL(blob);
  return {
    url: objectUrl,
    revoke: () => window.URL.revokeObjectURL(objectUrl),
  };
};

export const getApiBaseUrl = () => baseURL;
export { clearApiCache };

const rawGet = api.get.bind(api);
const rawPost = api.post.bind(api);
const rawPut = api.put.bind(api);
const rawPatch = api.patch.bind(api);
const rawDelete = api.delete.bind(api);

api.get = (url, config = {}) => {
  const token = typeof localStorage !== 'undefined' ? localStorage.getItem('messmate_token') : null;
  return executeDedupedGet({
    url,
    config,
    token,
    fetcher: () => rawGet(url, config),
  });
};

api.post = (url, data, config) =>
  rawPost(url, data, config).then((res) => {
    invalidateCacheForMutation(url);
    return res;
  });

api.put = (url, data, config) =>
  rawPut(url, data, config).then((res) => {
    invalidateCacheForMutation(url);
    return res;
  });

api.patch = (url, data, config) =>
  rawPatch(url, data, config).then((res) => {
    invalidateCacheForMutation(url);
    return res;
  });

api.delete = (url, config) =>
  rawDelete(url, config).then((res) => {
    invalidateCacheForMutation(url);
    return res;
  });

export default api;
