// Service worker: lets Pop chain start and play with no network.
//
// Strategy: "stale-while-revalidate". Every request is answered from the cache
// at once (fast, works offline), while a fresh copy is fetched in the background
// and saved for next time. So a new release reaches players on their NEXT launch.
//
// Bump VERSION whenever the list of files changes, so old caches get cleaned up.
const VERSION = 'popchain-v2';
const FILES = [
  '/', '/index.html', '/app.css', '/game.js', '/skins.js', '/sound.js', '/manifest.webmanifest',
  '/fonts/fredoka-latin.woff2',
  '/icons/icon-192.png', '/icons/icon-512.png', '/icons/maskable-192.png', '/icons/maskable-512.png',
  '/icons/apple-touch-icon.png', '/icons/favicon-48.png',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(caches.open(VERSION).then(async cache => {
    const cached = await cache.match(req, { ignoreSearch: true });
    const fresh = fetch(req).then(res => {
      if (res.ok) cache.put(req, res.clone());
      return res;
    }).catch(() => cached);
    return cached || fresh;
  }));
});
