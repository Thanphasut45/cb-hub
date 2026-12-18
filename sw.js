// Chonburi Commercial Intelligence Hub — Offline PWA Service Worker
// CACHE_VERSION is automatically stamped by update_dashboard.py on every build.
const CACHE_VERSION = 'cb-hub-v179-20261218213743-a379f4';
const CACHE_NAME = CACHE_VERSION;
const CORE_ASSETS = [
  './index.html',
  './',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png'
];
const NAV_TIMEOUT_MS = 4000;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => Promise.allSettled(
        CORE_ASSETS.map((url) => cache.add(url).catch(() => {}))
      ))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  const isHtmlNav =
    req.mode === 'navigate' ||
    url.pathname.endsWith('/') ||
    url.pathname.endsWith('/index.html');

  if (isHtmlNav) {
    // Network-First with 4s timeout race against Cache Fallback for index.html and ./
    event.respondWith(
      new Promise((resolve, reject) => {
        let settled = false;
        const timer = setTimeout(() => {
          caches.match(req).then((c) => c || caches.match('./index.html')).then((cached) => {
            if (!settled && cached) {
              settled = true;
              resolve(cached);
            }
          }).catch(() => {});
        }, NAV_TIMEOUT_MS);

        fetch(req)
          .then((res) => {
            clearTimeout(timer);
            if (res && res.ok) {
              const copy = res.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
            }
            if (!settled) {
              settled = true;
              resolve(res);
            }
          })
          .catch((err) => {
            clearTimeout(timer);
            if (!settled) {
              caches.match(req).then((c) => c || caches.match('./index.html')).then((cached) => {
                settled = true;
                if (cached) resolve(cached);
                else reject(err);
              }).catch(() => {
                settled = true;
                reject(err);
              });
            }
          });
      })
    );
    return;
  }

  // Same-origin static assets (manifest, icons): Cache-First with Network Fallback
  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
        }
        return res;
      }).catch(() => caches.match(req));
    })
  );
});
