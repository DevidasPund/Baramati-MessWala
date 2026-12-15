import axios from 'axios';
import toast from 'react-hot-toast';

// Normalize VITE_API_URL to ensure /api suffix is present and trailing slashes are handled
const rawApiUrl = import.meta.env.VITE_API_URL;
let baseURL = '/api';

if (rawApiUrl && typeof rawApiUrl === 'string') {
  const trimmed = rawApiUrl.trim().replace(/\/+$/, '');
  if (trimmed) {
    baseURL = trimmed.endsWith('/api') ? trimmed : `${trimmed}/api`;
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

api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('messmate_token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }

    // If request takes longer than 3.5 seconds, show cold-start warning for Render free instances
    if (!coldStartTimer) {
      coldStartTimer = setTimeout(() => {
        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('messmate:cold-start', { detail: { active: true, attempt: 0, maxAttempts: 2 } })
          );
        }
        toast.loading('सर्व्हर सुरू होत आहे, कृपया थोडा वेळ थांबा…', {
          id: 'server-cold-start',
          duration: 15000,
        });
      }, 3500);
    }

    return config;
  },
  (error) => {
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
    return Promise.reject(error);
  }
);

api.interceptors.response.use(
  (response) => {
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
    return response.data;
  },
  async (error) => {
    if (coldStartTimer) {
      clearTimeout(coldStartTimer);
      coldStartTimer = null;
    }

    const config = error.config;
    const status = error.response?.status;
    const isColdStartError =
      !error.response ||
      status === 502 ||
      status === 503 ||
      status === 504 ||
      error.code === 'ECONNABORTED' ||
      error.message?.includes('timeout') ||
      error.message?.includes('Network Error');

    const isSafeMethod = (config?.method || 'get').toUpperCase() === 'GET';

    // Auto-retry cold start errors up to 2 times STRICTLY for safe GET requests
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
      toast.loading(`सर्व्हर सुरू होत आहे, कृपया थोडा वेळ थांबा… (${config.__retryCount}/2)`, {
        id: 'server-cold-start',
        duration: 8000,
      });

      // Backoff delay (3s, then 6s) before retrying
      await new Promise((resolve) => setTimeout(resolve, 3000 * config.__retryCount));
      return api(config);
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('messmate:cold-start', { detail: { active: false, attempt: 0, maxAttempts: 2 } })
      );
    }
    toast.dismiss('server-cold-start');

    const requestUrl = config?.url || '';
    const isAuthAttempt = requestUrl.includes('/auth/login') || requestUrl.includes('/auth/register');

    if (status === 401 && !isAuthAttempt) {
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
        window.dispatchEvent(
          new CustomEvent('messmate:access-denied', {
            detail: {
              message:
                error.response?.data?.message ||
                'प्रवेश नाकारला: ही कृती करण्यासाठी आपल्याकडे अधिकार नाहीत. (Access denied: insufficient permissions.)',
            },
          })
        );
      }
    }

    const message = error.response?.data?.message || error.message || 'काहीतरी त्रुटी आली, कृपया पुन्हा प्रयत्न करा';
    const enrichedError = new Error(message);
    enrichedError.response = error.response;
    enrichedError.status = status;
    enrichedError.code = error.response?.data?.code || error.code;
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
    if (response.status === 403) {
      throw new Error('प्रवेश नाकारला: ही फाइल डाउनलोड करण्याचे अधिकार नाहीत. (Access denied.)');
    }
    throw new Error('फाइल डाउनलोड करण्यात अडचण आली.');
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

export default api;
