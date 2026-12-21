/*
 * Chess Studio service worker.
 * - Precaches the app shell so the app opens offline (puzzles, learning, records and the
 *   analysis board's move entry all work without a network).
 * - Same-origin files: cache first, refreshed in the background (stale-while-revalidate).
 * - The engine server is cross-origin and is never cached or intercepted.
 * VERSION is stamped by tools/build-pwa.js from a hash of every asset below, so any change
 * to the site produces a new worker, which the app offers as an update.
 */
const VERSION = '5.1.0-29c0d5c50c';
const CACHE = 'chess-studio-' + VERSION;
const ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/app.css',
  './js/chess-rules.js',
  './js/pieces.js',
  './js/util.js',
  './js/commentary.js',
  './js/board.js',
  './js/engine-client.js',
  './js/openings.js',
  './js/knowledge.js',
  './js/puzzles.js',
  './js/app.js',
  './js/analysis.js',
  './js/extras.js',
  './js/online.js',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(ASSETS.map((u) => new Request(u, { cache: 'reload' })))),
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('chess-studio-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

function refresh(cache, request, key) {
  return fetch(request).then((res) => {
    if (res && res.ok && res.type === 'basic') cache.put(key || request, res.clone());
    return res;
  }).catch(() => null);
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // engine API etc.: straight to the network

  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      const cached = (await cache.match('./index.html')) || (await cache.match('./'));
      const network = refresh(cache, req, './index.html');
      if (cached) { event.waitUntil(network); return cached; }
      return (await network) || new Response('오프라인입니다.', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    })());
    return;
  }

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(req, { ignoreSearch: true });
    const network = refresh(cache, req);
    if (cached) { event.waitUntil(network); return cached; }
    return (await network) || new Response('', { status: 504, statusText: 'offline' });
  })());
});
