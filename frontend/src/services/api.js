import axios from 'axios';
import toast from 'react-hot-toast';
import { mapApiErrorMessage } from '../i18n/apiErrors';
import {
  executeDedupedGet,
  invalidateCacheForMutation,
  clearApiCache,
} from './apiCache';

// Normalize VITE_API_URL to ensure /api suffix is present and trailing slashes are handled
const rawApiUrl = import.meta.env.VITE_API_URL;
let baseURL = '/api';

if (rawApiUrl && typeof rawApiUrl === 'string') {
  const trimmed = rawApiUrl.trim().replace(/\/+$/, '');
  if (trimmed) {
    const withProtocol = trimmed.startsWith('//') ? `https:${trimmed}` : trimmed;
    baseURL = withProtocol.endsWith('/api') ? withProtocol : `${withProtocol}/api`;
  }
}

if (import.meta.env.PROD && baseURL.startsWith('/')) {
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

const isEnglishSelected = () => {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem('messmate_lang') === 'en';
  } catch {
    return false;
  }
};

const getColdStartToastText = (attempt = 0) => {
  const en = isEnglishSelected();
  if (attempt > 0) {
    return en
      ? `Server is waking up. Please wait... (Retry ${attempt}/2)`
      : `सर्व्हर सुरू होत आहे, कृपया थोडा वेळ थांबा… (${attempt}/2)`;
  }
  return en
    ? 'Server is waking up. Please wait...'
    : 'सर्व्हर सुरू होत आहे, कृपया थोडा वेळ थांबा…';
};

const clearColdStartIndicator = () => {
  if (coldStartTimer) {
    clearTimeout(coldStartTimer);
    coldStartTimer = null;
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('messmate:cold-start', { detail: { active: false, attempt: 0, maxAttempts: 2 } })
    );
  }
  toast.dismiss('server-cold-start');
};

/**
 * Lightweight, deduplicated health check against GET /api/health.
 * Avoids aggressive polling by sharing any in-flight check.
 */
export const checkServerHealth = async ({ timeoutMs = 20000 } = {}) => {
  if (activeHealthCheckPromise) {
    return activeHealthCheckPromise;
  }

  activeHealthCheckPromise = axios
    .get(`${baseURL}/health`, { timeout: timeoutMs })
    .then((res) => ({
      ok: res.status >= 200 && res.status < 300,
      status: res.status,
      data: res.data,
      error: null,
    }))
    .catch((err) => {
      const isTimeout =
        err?.code === 'ECONNABORTED' ||
        /timeout/i.test(err?.message || '');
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
      activeHealthCheckPromise = null;
    });

  return activeHealthCheckPromise;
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
        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('messmate:cold-start', { detail: { active: true, attempt: 0, maxAttempts: 2 } })
          );
        }
        toast.loading(getColdStartToastText(0), {
          id: 'server-cold-start',
          duration: 15000,
        });
      }, 3500);
    }

    return config;
  },
  (error) => {
    inFlightRequests = Math.max(0, inFlightRequests - 1);
    if (inFlightRequests === 0) {
      clearColdStartIndicator();
    }
    return Promise.reject(error);
  }
);

api.interceptors.response.use(
  (response) => {
    inFlightRequests = Math.max(0, inFlightRequests - 1);
    if (inFlightRequests === 0) {
      clearColdStartIndicator();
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

    // Auto-retry cold start / temporary 429 wake errors up to 2 times STRICTLY for safe GET requests
    // Non-GET requests (POST, PUT, DELETE) are never auto-retried to guarantee idempotency
    if (isSafeMethod && isColdStartError && config && (!config.__retryCount || config.__retryCount < 2)) {
      config.__retryCount = (config.__retryCount || 0) + 1;
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('messmate:cold-start', {
            detail: { active: true, attempt: config.__retryCount, maxAttempts: 2 },
          })
        );
      }
      toast.loading(getColdStartToastText(config.__retryCount), {
        id: 'server-cold-start',
        duration: 8000,
      });

      // Polite backoff delay (respect Retry-After seconds up to 12s when present, otherwise 3s then 6s)
      const retryAfterHeader = Number(error.response?.headers?.['retry-after']);
      const delayMs =
        Number.isFinite(retryAfterHeader) && retryAfterHeader > 0
          ? Math.min(12000, Math.max(2000, retryAfterHeader * 1000))
          : 3000 * config.__retryCount;
      await new Promise((resolve) => setTimeout(resolve, delayMs));
      return api(config);
    }

    if (inFlightRequests === 0) {
      clearColdStartIndicator();
    }

    const requestUrl = config?.url || '';
    const isAuthAttempt = requestUrl.includes('/auth/login') || requestUrl.includes('/auth/register');

    if (status === 401 && !isAuthAttempt) {
      clearApiCache();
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
