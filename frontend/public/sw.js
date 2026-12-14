const CACHE_NAME = 'messmate-v5';
const PRECACHE_ASSETS = [
  '/offline.html',
  '/manifest.webmanifest',
  '/icons/icon-192x192.png',
  '/icons/icon-512x512.png',
  '/icons/icon-maskable-192x192.png',
  '/icons/icon-maskable-512x512.png',
];

const PRIVATE_OR_DYNAMIC_PREFIXES = ['/api', '/uploads', '/auth'];
const PUBLIC_CACHEABLE_ASSET_RE = /^\/(assets|icons|images)\/.*\.(js|css|png|jpg|jpeg|svg|webp|woff2?)$/i;

function isPrivateOrUncacheableRequest(request, url) {
  if (!request || request.method !== 'GET') return true;
  if (url.origin !== self.location.origin) return true;
  if (request.headers && request.headers.has('authorization')) return true;
  if (PRIVATE_OR_DYNAMIC_PREFIXES.some((prefix) => url.pathname.startsWith(prefix))) {
    return true;
  }
  return false;
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_ASSETS))
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  // Strictly bypass authenticated APIs, uploads, cross-origin requests, and non-GET requests
  if (isPrivateOrUncacheableRequest(request, url)) {
    return;
  }

  // Navigation requests: network-first, fall back only to standalone offline page (never stale customer state)
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(async () => {
        const offline = await caches.match('/offline.html');
        if (offline) return offline;
        return new Response('Offline — please reconnect and reload.', {
          status: 503,
          headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        });
      })
    );
    return;
  }

  // Only cache immutable public static assets and manifest/offline precache entries
  const isPrecachedStatic = PRECACHE_ASSETS.includes(url.pathname);
  const isStaticPublicAsset = PUBLIC_CACHEABLE_ASSET_RE.test(url.pathname);
  if (!isPrecachedStatic && !isStaticPublicAsset) {
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => {
      const networkFetch = fetch(request)
        .then((response) => {
          if (
            response &&
            response.status === 200 &&
            response.type === 'basic' &&
            !response.headers.get('cache-control')?.includes('no-store') &&
            !response.headers.get('cache-control')?.includes('private')
          ) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => cached);

      return cached || networkFetch;
    })
  );
});
