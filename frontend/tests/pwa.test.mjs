import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

import {
  activateWaitingServiceWorker,
  computeInstallButtonState,
  detectInstallPlatform,
  getOfficialAppUrl,
  isServiceWorkerSupported,
  isStandaloneDisplayMode,
  registerServiceWorkerWithUpdates,
} from '../src/utils/pwa.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FRONTEND_DIR = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(FRONTEND_DIR, 'public');

function readPngDimensions(filePath) {
  const buf = fs.readFileSync(filePath);
  const pngSig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  assert.ok(buf.subarray(0, 8).equals(pngSig), `${filePath} must be a valid PNG`);
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
  };
}

test('Canonical manifest.webmanifest is valid and duplicate manifest.json is removed', () => {
  assert.equal(
    fs.existsSync(path.join(PUBLIC_DIR, 'manifest.json')),
    false,
    'Duplicate manifest.json should not exist'
  );

  const manifestRaw = fs.readFileSync(path.join(PUBLIC_DIR, 'manifest.webmanifest'), 'utf8');
  const manifest = JSON.parse(manifestRaw);

  assert.equal(manifest.start_url, '/');
  assert.equal(manifest.scope, '/');
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.theme_color, '#205D48');
  assert.equal(manifest.background_color, '#FAF6ED');
  assert.ok(Array.isArray(manifest.icons) && manifest.icons.length >= 4);

  const icon192 = manifest.icons.find((i) => i.sizes === '192x192' && i.purpose === 'any');
  const icon512 = manifest.icons.find((i) => i.sizes === '512x512' && i.purpose === 'any');
  const mask192 = manifest.icons.find((i) => i.sizes === '192x192' && i.purpose === 'maskable');
  const mask512 = manifest.icons.find((i) => i.sizes === '512x512' && i.purpose === 'maskable');

  assert.ok(icon192 && icon512 && mask192 && mask512);
  assert.notEqual(icon192.src, icon512.src, '192x192 and 512x512 must be distinct assets');
  assert.notEqual(mask192.src, mask512.src, 'Maskable 192 and 512 must be distinct assets');

  for (const icon of manifest.icons) {
    const filePath = path.join(PUBLIC_DIR, icon.src.replace(/^\//, ''));
    assert.ok(fs.existsSync(filePath), `Icon file must exist: ${icon.src}`);
    const [expectedW, expectedH] = icon.sizes.split('x').map(Number);
    const dims = readPngDimensions(filePath);
    assert.equal(dims.width, expectedW, `${icon.src} PNG width mismatch`);
    assert.equal(dims.height, expectedH, `${icon.src} PNG height mismatch`);
  }
});

test('index.html references canonical manifest.webmanifest and 192x192 icon cleanly', () => {
  const html = fs.readFileSync(path.join(FRONTEND_DIR, 'index.html'), 'utf8');
  assert.match(html, /rel="manifest"\s+href="\/manifest\.webmanifest"/);
  assert.doesNotMatch(html, /manifest\.json/);
  assert.match(html, /href="\/icons\/icon-192x192\.png"/);
});

test('offline.html provides bilingual Marathi and English offline fallback', () => {
  const offlineHtml = fs.readFileSync(path.join(PUBLIC_DIR, 'offline.html'), 'utf8');
  assert.match(offlineHtml, /इंटरनेट कनेक्शन तपासा/);
  assert.match(offlineHtml, /You appear to be offline/);
});

test('sw.js handles precache, old cache cleanup, skipWaiting, offline fallback, and never caches private routes', async () => {
  const swSource = fs.readFileSync(path.join(PUBLIC_DIR, 'sw.js'), 'utf8');

  const cacheStore = new Map([
    ['messmate-v4', new Map([['/stale.js', 'old']])],
  ]);
  const listeners = new Map();
  let skipWaitingCalled = false;
  let claimed = false;

  const makeCacheApi = (map) => ({
    addAll: async (urls) => {
      for (const u of urls) {
        map.set(u, { url: u, status: 200 });
      }
    },
    put: async (req, res) => {
      const key = typeof req === 'string' ? req : req.url;
      map.set(key, res);
    },
  });

  const cachesMock = {
    open: async (name) => {
      if (!cacheStore.has(name)) cacheStore.set(name, new Map());
      return makeCacheApi(cacheStore.get(name));
    },
    keys: async () => Array.from(cacheStore.keys()),
    delete: async (name) => cacheStore.delete(name),
    match: async (req) => {
      const key = typeof req === 'string' ? req : req.url;
      const active = cacheStore.get('messmate-v5');
      return active?.get(key) || undefined;
    },
  };

  let fetchCalls = [];
  const fetchMock = async (req) => {
    const url = typeof req === 'string' ? req : req.url;
    fetchCalls.push(url);
    if (url.includes('/fail-nav')) {
      throw new Error('Network offline');
    }
    if (url.endsWith('/assets/private.js')) {
      return {
        status: 200,
        type: 'basic',
        headers: new Headers({ 'cache-control': 'private, no-store' }),
        clone() {
          return this;
        },
      };
    }
    return {
      status: 200,
      type: 'basic',
      headers: new Headers({ 'cache-control': 'public, max-age=31536000' }),
      clone() {
        return this;
      },
    };
  };

  const sandbox = {
    URL,
    Headers,
    Response,
    caches: cachesMock,
    fetch: fetchMock,
    self: {
      location: { origin: 'https://baramati-messwala-1.onrender.com' },
      addEventListener: (type, fn) => listeners.set(type, fn),
      skipWaiting: () => {
        skipWaitingCalled = true;
      },
      clients: {
        claim: async () => {
          claimed = true;
        },
      },
    },
  };
  vm.createContext(sandbox);
  vm.runInContext(swSource, sandbox);

  // Install
  const installPromises = [];
  listeners.get('install')({ waitUntil: (p) => installPromises.push(p) });
  await Promise.all(installPromises);
  assert.ok(cacheStore.get('messmate-v5')?.has('/offline.html'));

  // Activate cleans stale cache
  const activatePromises = [];
  listeners.get('activate')({ waitUntil: (p) => activatePromises.push(p) });
  await Promise.all(activatePromises);
  assert.equal(cacheStore.has('messmate-v4'), false);
  assert.equal(claimed, true);

  // Skip waiting message
  listeners.get('message')({ data: { type: 'SKIP_WAITING' } });
  assert.equal(skipWaitingCalled, true);

  // Bypass /api, /uploads, Authorization header, POST, and cross-origin requests
  const shouldBypassRequests = [
    { url: 'https://baramati-messwala-1.onrender.com/api/customers/me', method: 'GET', headers: new Headers() },
    { url: 'https://baramati-messwala-1.onrender.com/api/payments', method: 'GET', headers: new Headers() },
    { url: 'https://baramati-messwala-1.onrender.com/uploads/payment-proof.png', method: 'GET', headers: new Headers() },
    {
      url: 'https://baramati-messwala-1.onrender.com/assets/secret.js',
      method: 'GET',
      headers: new Headers({ Authorization: 'Bearer secret-jwt' }),
    },
    { url: 'https://baramati-messwala-1.onrender.com/assets/index.js', method: 'POST', headers: new Headers() },
    { url: 'https://other-origin.example/assets/index.js', method: 'GET', headers: new Headers() },
  ];

  for (const req of shouldBypassRequests) {
    let responded = false;
    listeners.get('fetch')({
      request: req,
      respondWith: () => {
        responded = true;
      },
    });
    assert.equal(responded, false, `SW must bypass fetch interception for ${req.url}`);
  }

  // Navigation offline fallback serves /offline.html
  let navResponsePromise;
  listeners.get('fetch')({
    request: {
      url: 'https://baramati-messwala-1.onrender.com/fail-nav',
      method: 'GET',
      mode: 'navigate',
      headers: new Headers(),
    },
    respondWith: (p) => {
      navResponsePromise = p;
    },
  });
  const offlineFallback = await navResponsePromise;
  assert.equal(offlineFallback.url, '/offline.html');

  // Public hashed asset IS cached
  let assetResponsePromise;
  const assetUrl = 'https://baramati-messwala-1.onrender.com/assets/main-abc123.js';
  listeners.get('fetch')({
    request: { url: assetUrl, method: 'GET', mode: 'cors', headers: new Headers() },
    respondWith: (p) => {
      assetResponsePromise = p;
    },
  });
  await assetResponsePromise;
  await new Promise((r) => setTimeout(r, 10));
  assert.ok(cacheStore.get('messmate-v5').has(assetUrl));

  // Private cache-control response is NOT written to cache
  let privPromise;
  const privUrl = 'https://baramati-messwala-1.onrender.com/assets/private.js';
  listeners.get('fetch')({
    request: { url: privUrl, method: 'GET', mode: 'cors', headers: new Headers() },
    respondWith: (p) => {
      privPromise = p;
    },
  });
  await privPromise;
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(cacheStore.get('messmate-v5').has(privUrl), false);
});

test('Install prompt visibility hides when unavailable, installed, or native Capacitor', () => {
  assert.deepEqual(
    computeInstallButtonState({ hasDeferredPrompt: false, isInstalled: false, isNative: false }),
    { visible: false, reason: 'prompt-unavailable' }
  );
  assert.deepEqual(
    computeInstallButtonState({ hasDeferredPrompt: true, isInstalled: true, isNative: false }),
    { visible: false, reason: 'already-installed' }
  );
  assert.deepEqual(
    computeInstallButtonState({ hasDeferredPrompt: true, isInstalled: false, isNative: true }),
    { visible: false, reason: 'native-app' }
  );
  assert.deepEqual(
    computeInstallButtonState({ hasDeferredPrompt: true, isInstalled: false, isNative: false }),
    { visible: true, reason: 'ready' }
  );
});

test('Platform detection and standalone display detection classify devices accurately', () => {
  assert.equal(
    detectInstallPlatform('Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15'),
    'ios-safari'
  );
  assert.equal(
    detectInstallPlatform('Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 Chrome/123.0 Mobile'),
    'android-chrome'
  );
  assert.equal(
    detectInstallPlatform('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/123.0'),
    'desktop-chromium'
  );

  assert.equal(isStandaloneDisplayMode({ isNativePlatform: true }), true);
  assert.equal(isStandaloneDisplayMode({ navigatorObj: { standalone: true } }), true);
  assert.equal(
    isStandaloneDisplayMode({
      windowObj: { matchMedia: (q) => ({ matches: q === '(display-mode: standalone)' }) },
    }),
    true
  );
  assert.equal(
    isStandaloneDisplayMode({
      windowObj: { matchMedia: () => ({ matches: false }) },
      navigatorObj: {},
    }),
    false
  );
});

test('Service Worker registration degrades safely when unsupported or throwing, and triggers update callback', async () => {
  // Missing serviceWorker API -> safe null
  assert.equal(
    isServiceWorkerSupported({ navigatorObj: {}, locationObj: { protocol: 'https:', hostname: 'example.com' } }),
    false
  );
  const missingResult = await registerServiceWorkerWithUpdates({
    navigatorObj: {},
    locationObj: { protocol: 'https:', hostname: 'example.com' },
  });
  assert.equal(missingResult, null);

  // Capacitor native -> never registers web service worker
  assert.equal(
    isServiceWorkerSupported({
      navigatorObj: { serviceWorker: {} },
      locationObj: { protocol: 'https:', hostname: 'localhost' },
      isNativePlatform: true,
    }),
    false
  );

  // Insecure non-localhost HTTP -> skipped safely
  assert.equal(
    isServiceWorkerSupported({
      navigatorObj: { serviceWorker: {} },
      locationObj: { protocol: 'http:', hostname: '192.168.1.5' },
    }),
    false
  );

  // Registration throws -> catches cleanly and returns null
  const failingReg = await registerServiceWorkerWithUpdates({
    navigatorObj: {
      serviceWorker: {
        register: async () => {
          throw new Error('Blocked by browser privacy setting');
        },
      },
    },
    locationObj: { protocol: 'https:', hostname: 'baramati-messwala-1.onrender.com' },
  });
  assert.equal(failingReg, null);

  // Update found lifecycle triggers onUpdateReady and activateWaitingServiceWorker posts SKIP_WAITING
  let updateTriggered = false;
  let postedMessage = null;
  const regListeners = new Map();
  const workerListeners = new Map();
  const installingWorker = {
    state: 'installing',
    addEventListener: (ev, fn) => workerListeners.set(ev, fn),
  };
  const waitingWorker = {
    postMessage: (msg) => {
      postedMessage = msg;
    },
  };
  const mockRegistration = {
    installing: installingWorker,
    waiting: null,
    addEventListener: (ev, fn) => regListeners.set(ev, fn),
    update: async () => {},
  };

  await registerServiceWorkerWithUpdates({
    navigatorObj: {
      serviceWorker: {
        controller: {},
        register: async () => mockRegistration,
      },
    },
    locationObj: { protocol: 'https:', hostname: 'baramati-messwala-1.onrender.com' },
    onUpdateReady: () => {
      updateTriggered = true;
    },
  });

  regListeners.get('updatefound')();
  installingWorker.state = 'installed';
  workerListeners.get('statechange')();
  assert.equal(updateTriggered, true);

  mockRegistration.waiting = waitingWorker;
  const activated = activateWaitingServiceWorker(mockRegistration, null);
  assert.equal(activated, true);
  assert.deepEqual(postedMessage, { type: 'SKIP_WAITING' });
});

test('Official app install QR URL uses production HTTPS and PwaInstallBanner + AppInstallQrCard are wired', () => {
  const officialUrl = getOfficialAppUrl();
  assert.equal(officialUrl.startsWith('https://'), true);
  assert.doesNotMatch(officialUrl, /localhost|127\.0\.0\.1/);

  const bannerSrc = fs.readFileSync(path.join(FRONTEND_DIR, 'src/components/common/PwaInstallBanner.jsx'), 'utf8');
  assert.match(bannerSrc, /Install Baramati Messwala App/);
  assert.match(bannerSrc, /Safari → Share → Add to Home Screen/);
  assert.match(bannerSrc, /triggerInstall/);

  const qrCardSrc = fs.readFileSync(path.join(FRONTEND_DIR, 'src/components/admin/AppInstallQrCard.jsx'), 'utf8');
  assert.match(qrCardSrc, /App Installation QR Code/);
  assert.match(qrCardSrc, /Scan to Install Baramati Messwala App/);
  assert.match(qrCardSrc, /स्कॅन करा आणि बारामती मेसवाला ॲप इन्स्टॉल करा/);
  assert.match(qrCardSrc, /handleDownloadPng/);
  assert.match(qrCardSrc, /handlePrint/);
  assert.match(qrCardSrc, /handleCopyUrl/);

  // Verify api.js normalizes //example.com, https://example.com, https://example.com/api, and empty string
  const apiSrc = fs.readFileSync(path.join(FRONTEND_DIR, 'src/services/api.js'), 'utf8');
  assert.match(apiSrc, /trimmed\.startsWith\('\/\/'\)\s*\?\s*`https:\$\{trimmed\}`\s*:\s*trimmed/);
  assert.match(apiSrc, /withProtocol\.endsWith\('\/api'\)\s*\?\s*withProtocol\s*:\s*`\$\{withProtocol\}\/api`/);
});
