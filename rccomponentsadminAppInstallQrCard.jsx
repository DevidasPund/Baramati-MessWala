warning: in the working copy of 'frontend/src/utils/pwa.js', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'frontend/tests/pwa.test.mjs', LF will be replaced by CRLF the next time Git touches it
[1mdiff --git a/frontend/src/utils/pwa.js b/frontend/src/utils/pwa.js[m
[1mindex 8a1790d..6434a16 100644[m
[1m--- a/frontend/src/utils/pwa.js[m
[1m+++ b/frontend/src/utils/pwa.js[m
[36m@@ -3,6 +3,23 @@[m
  * Pure helpers accept optional runtime adapters so Node unit tests can exercise all branches.[m
  */[m
 [m
[32m+[m[32mexport const OFFICIAL_PRODUCTION_APP_URL = 'https://baramati-messwala-1.onrender.com';[m
[32m+[m
[32m+[m[32m/**[m
[32m+[m[32m * Returns the official HTTPS production URL for QR code generation.[m
[32m+[m[32m * Never returns localhost or 127.0.0.1 even during local development.[m
[32m+[m[32m */[m
[32m+[m[32mexport function getOfficialAppUrl() {[m
[32m+[m[32m  const configured =[m
[32m+[m[32m    typeof import.meta !== 'undefined' && import.meta.env?.VITE_PUBLIC_APP_URL[m
[32m+[m[32m      ? String(import.meta.env.VITE_PUBLIC_APP_URL).trim().replace(/\/+$/, '')[m
[32m+[m[32m      : '';[m
[32m+[m[32m  if (configured && configured.startsWith('https://') && !/localhost|127\.0\.0\.1|\[::1\]/i.test(configured)) {[m
[32m+[m[32m    return configured;[m
[32m+[m[32m  }[m
[32m+[m[32m  return OFFICIAL_PRODUCTION_APP_URL;[m
[32m+[m[32m}[m
[32m+[m
 export function isLocalDevHostname(hostname = '') {[m
   return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';[m
 }[m
[1mdiff --git a/frontend/tests/pwa.test.mjs b/frontend/tests/pwa.test.mjs[m
[1mindex 85dd7ba..94e6356 100644[m
[1m--- a/frontend/tests/pwa.test.mjs[m
[1m+++ b/frontend/tests/pwa.test.mjs[m
[36m@@ -9,6 +9,7 @@[m [mimport {[m
   activateWaitingServiceWorker,[m
   computeInstallButtonState,[m
   detectInstallPlatform,[m
[32m+[m[32m  getOfficialAppUrl,[m
   isServiceWorkerSupported,[m
   isStandaloneDisplayMode,[m
   registerServiceWorkerWithUpdates,[m
[36m@@ -386,3 +387,22 @@[m [mtest('Service Worker registration degrades safely when unsupported or throwing,[m
   assert.equal(activated, true);[m
   assert.deepEqual(postedMessage, { type: 'SKIP_WAITING' });[m
 });[m
[32m+[m
[32m+[m[32mtest('Official app install QR URL uses production HTTPS and PwaInstallBanner + AppInstallQrCard are wired', () => {[m
[32m+[m[32m  const officialUrl = getOfficialAppUrl();[m
[32m+[m[32m  assert.equal(officialUrl.startsWith('https://'), true);[m
[32m+[m[32m  assert.doesNotMatch(officialUrl, /localhost|127\.0\.0\.1/);[m
[32m+[m
[32m+[m[32m  const bannerSrc = fs.readFileSync(path.join(FRONTEND_DIR, 'src/components/common/PwaInstallBanner.jsx'), 'utf8');[m
[32m+[m[32m  assert.match(bannerSrc, /Install Baramati Messwala App/);[m
[32m+[m[32m  assert.match(bannerSrc, /Safari → Share → Add to Home Screen/);[m
[32m+[m[32m  assert.match(bannerSrc, /triggerInstall/);[m
[32m+[m
[32m+[m[32m  const qrCardSrc = fs.readFileSync(path.join(FRONTEND_DIR, 'src/components/admin/AppInstallQrCard.jsx'), 'utf8');[m
[32m+[m[32m  assert.match(qrCardSrc, /App Installation QR Code/);[m
[32m+[m[32m  assert.match(qrCardSrc, /Scan to Install Baramati Messwala App/);[m
[32m+[m[32m  assert.match(qrCardSrc, /स्कॅन करा आणि बारामती मेसवाला ॲप इन्स्टॉल करा/);[m
[32m+[m[32m  assert.match(qrCardSrc, /handleDownloadPng/);[m
[32m+[m[32m  assert.match(qrCardSrc, /handlePrint/);[m
[32m+[m[32m  assert.match(qrCardSrc, /handleCopyUrl/);[m
[32m+[m[32m});[m
