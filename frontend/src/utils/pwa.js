/**
 * PWA installation, service-worker lifecycle, and browser capability helpers.
 * Pure helpers accept optional runtime adapters so Node unit tests can exercise all branches.
 */

export const OFFICIAL_PRODUCTION_APP_URL = 'https://baramati-messwala-1.onrender.com';

/**
 * Returns the official HTTPS production URL for QR code generation.
 * Never returns localhost or 127.0.0.1 even during local development.
 */
export function getOfficialAppUrl() {
  const configured =
    typeof import.meta !== 'undefined' && import.meta.env?.VITE_PUBLIC_APP_URL
      ? String(import.meta.env.VITE_PUBLIC_APP_URL).trim().replace(/\/+$/, '')
      : '';
  if (
    configured &&
    configured.startsWith('https://') &&
    !/localhost|127\.0\.0\.1|\[::1\]|staging/i.test(configured)
  ) {
    return configured;
  }
  return OFFICIAL_PRODUCTION_APP_URL;
}

export function isLocalDevHostname(hostname = '') {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';
}

export function isServiceWorkerSupported({
  navigatorObj = typeof navigator !== 'undefined' ? navigator : undefined,
  locationObj = typeof window !== 'undefined' ? window.location : undefined,
  isNativePlatform = false,
} = {}) {
  if (isNativePlatform) return false;
  if (!navigatorObj || !('serviceWorker' in navigatorObj)) return false;
  if (!locationObj) return false;

  const isHttps = locationObj.protocol === 'https:';
  const isLocalhost = isLocalDevHostname(locationObj.hostname);
  return isHttps || isLocalhost;
}

export function isStandaloneDisplayMode({
  windowObj = typeof window !== 'undefined' ? window : undefined,
  navigatorObj = typeof navigator !== 'undefined' ? navigator : undefined,
  isNativePlatform = false,
} = {}) {
  if (isNativePlatform) return true;
  if (navigatorObj && navigatorObj.standalone === true) return true;
  try {
    if (windowObj && typeof windowObj.matchMedia === 'function') {
      if (windowObj.matchMedia('(display-mode: standalone)').matches) return true;
      if (windowObj.matchMedia('(display-mode: minimal-ui)').matches) return true;
    }
  } catch {
    // Ignore matchMedia errors in constrained environments
  }
  return false;
}

export function detectInstallPlatform(
  userAgent = typeof navigator !== 'undefined' ? navigator.userAgent : ''
) {
  const ua = String(userAgent || '').toLowerCase();
  const isIos = /iphone|ipad|ipod/.test(ua);
  if (isIos) {
    return 'ios-safari';
  }
  if (/android/.test(ua)) {
    return 'android-chrome';
  }
  if (/edg|chrome|chromium|brave|opr\//.test(ua) && !/firefox/.test(ua)) {
    return 'desktop-chromium';
  }
  return 'other';
}

export function computeInstallButtonState({
  hasDeferredPrompt = false,
  isInstalled = false,
  isNative = false,
} = {}) {
  if (isNative) {
    return { visible: false, reason: 'native-app' };
  }
  if (isInstalled) {
    return { visible: false, reason: 'already-installed' };
  }
  if (!hasDeferredPrompt) {
    return { visible: false, reason: 'prompt-unavailable' };
  }
  return { visible: true, reason: 'ready' };
}

export async function registerServiceWorkerWithUpdates({
  swPath = '/sw.js',
  navigatorObj = typeof navigator !== 'undefined' ? navigator : undefined,
  locationObj = typeof window !== 'undefined' ? window.location : undefined,
  isNativePlatform = false,
  onUpdateReady,
} = {}) {
  if (!isServiceWorkerSupported({ navigatorObj, locationObj, isNativePlatform })) {
    return null;
  }

  try {
    const registration = await navigatorObj.serviceWorker.register(swPath, { scope: '/' });

    if (registration?.waiting && typeof onUpdateReady === 'function') {
      onUpdateReady(registration);
    }

    if (registration && typeof registration.addEventListener === 'function') {
      registration.addEventListener('updatefound', () => {
        const newWorker = registration.installing;
        if (!newWorker || typeof newWorker.addEventListener !== 'function') return;

        newWorker.addEventListener('statechange', () => {
          if (
            newWorker.state === 'installed' &&
            navigatorObj.serviceWorker.controller &&
            typeof onUpdateReady === 'function'
          ) {
            onUpdateReady(registration);
          }
        });
      });
    }

    if (registration && typeof registration.update === 'function') {
      registration.update().catch(() => {
        // Ignore periodic update check failures while offline
      });
    }

    return registration;
  } catch (error) {
    console.warn('[PWA] Service Worker registration skipped/failed:', error?.message || error);
    return null;
  }
}

export function activateWaitingServiceWorker(registration, windowObj = typeof window !== 'undefined' ? window : undefined) {
  if (!registration || !registration.waiting) return false;
  try {
    registration.waiting.postMessage({ type: 'SKIP_WAITING' });
    if (windowObj && navigator?.serviceWorker) {
      let reloaded = false;
      navigator.serviceWorker.addEventListener(
        'controllerchange',
        () => {
          if (!reloaded) {
            reloaded = true;
            windowObj.location.reload();
          }
        },
        { once: true }
      );
    }
    return true;
  } catch {
    return false;
  }
}
