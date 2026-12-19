// Service worker: lets Pop chain start and play with no network.
//
// Strategy:
// - Code and pages (HTML, JS, CSS, manifest): NETWORK FIRST. Ask the server
//   for the newest copy; only if that fails (offline) answer from the cache.
//   This means a new release shows up on the very next load.
// - Fonts and icons: CACHE FIRST. They rarely change, so serve them instantly.
//
// (Version 1 used "stale-while-revalidate" for everything: it always answered
// from the cache and fetched updates in the background. Fast, but it meant
// every update needed an extra reload or two before you saw it.)
//
// Bump VERSION whenever the list of files changes, so old caches get cleaned up.
const VERSION = 'popchain-v3';
const FILES = [
  '/', '/index.html', '/app.css', '/game.js', '/skins.js', '/sound.js', '/manifest.webmanifest',
  '/fonts/fredoka-latin.woff2',
  '/icons/icon-192.png', '/icons/icon-512.png', '/icons/maskable-192.png', '/icons/maskable-512.png',
  '/icons/apple-touch-icon.png', '/icons/favicon-48.png',
];

self.addEventListener('install', e => {
  // cache: 'reload' skips the browser's own HTTP cache, so we store truly fresh files.
  e.waitUntil(caches.open(VERSION)
    .then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  const staticAsset = url.pathname.startsWith('/fonts/') || url.pathname.startsWith('/icons/');
  e.respondWith(staticAsset ? cacheFirst(req) : networkFirst(req));
});

async function networkFirst(req) {
  const cache = await caches.open(VERSION);
  try {
    const res = await fetch(req, { cache: 'no-cache' });
    if (res.ok) cache.put(req, res.clone());
    return res;
  } catch {
    return (await cache.match(req, { ignoreSearch: true })) || (await cache.match('/'));
  }
}

async function cacheFirst(req) {
  const cache = await caches.open(VERSION);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) cache.put(req, res.clone());
  return res;
}
