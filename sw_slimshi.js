const CACHE_VERSION = 'fida-slimshi-v29';
const CODE_CACHE = `${CACHE_VERSION}-code`;
const STATIC_CACHE = `${CACHE_VERSION}-static`;

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('message', (event) => {
  if (event && event.data === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter((key) => key.startsWith('fida-slimshi-') && ![CODE_CACHE, STATIC_CACHE].includes(key))
      .map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

function isCodeRequest(url) {
  return url.pathname === '/' ||
    url.pathname.endsWith('/') ||
    url.pathname.endsWith('.html') ||
    url.pathname.endsWith('.js') ||
    url.pathname.endsWith('.css') ||
    url.pathname.endsWith('.json');
}

function isStaticAssetRequest(url) {
  return url.pathname.includes('/assets_slimshi/') ||
    url.pathname.includes('/fonts_slimshi/') ||
    url.pathname.includes('/vendor_slimshi/');
}

function isCacheableResponse(response) {
  return !!response && response.status === 200 && response.type === 'basic';
}

async function networkFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  try {
    const response = await fetch(request, { cache: 'no-cache' });
    if (isCacheableResponse(response)) cache.put(request, response.clone());
    return response;
  } catch (_) {
    const cached = await cache.match(request);
    if (cached) return cached;
    throw _;
  }
}

async function staleWhileRevalidate(request, cacheName, event) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  const networkPromise = fetch(request).then((response) => {
    if (isCacheableResponse(response)) cache.put(request, response.clone());
    return response;
  }).catch(() => null);
  if (cached) {
    if (event) event.waitUntil(networkPromise);
    return cached;
  }
  const fresh = await networkPromise;
  return fresh || Response.error();
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (!request || request.method !== 'GET') return;
  if (request.headers.has('range')) return;
  const url = new URL(request.url);
  if (url.protocol === 'chrome-extension:' || (url.protocol !== 'http:' && url.protocol !== 'https:')) return;
  if (url.origin !== self.location.origin) return;
  if (url.pathname === '/api' || url.pathname.startsWith('/api/') || url.pathname.includes('/api/')) return;

  if (isStaticAssetRequest(url)) {
    event.respondWith(staleWhileRevalidate(request, STATIC_CACHE, event));
    return;
  }
  if (isCodeRequest(url)) {
    event.respondWith(networkFirst(request, CODE_CACHE));
  }
});
