const CACHE = 'snapstudy-v78';
const MEDIA = 'snapstudy-media';
const SHELL = [
  './', 'index.html', 'app.html', 'pitch.css', 'pitch.js', 'explain.css', 'explain.js', 'app.css', 'app.js', 'sync.js', 'profiles.js', 'manifest.webmanifest', 'data/institutions.json',
  'data/course-c.json',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/favicon-32.png', 'icons/apple-touch-icon.png',
  'fonts/inter-var.woff2', 'fonts/sora-var.woff2',
  'libs/pdf.min.mjs', 'libs/pdf.worker.min.mjs', 'libs/mammoth.browser.min.js', 'libs/jszip.min.js'
];
/* Code and data go network-first so updates land promptly; audio, fonts,
   icons and libs stay cache-first. Everything falls back to cache offline. */
const CODE = /(\/|\.(html|js|mjs|css|json|webmanifest))(\?.*)?$/;
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE && k !== MEDIA).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.pathname.startsWith('/api/')) return;
  /* Audio: bypass the cache for Range requests - serving a cached 200 to a
     Range request breaks media playback in Android WebView. Cache only full
     200 GETs, keyed by path, for offline use. */
  if (url.origin === location.origin && url.pathname.endsWith('.mp3')) {
    e.respondWith(
      fetch(e.request).then(res => {
        if (res.ok && res.status === 200 && !e.request.headers.has('range')) {
          const copy = res.clone();
          caches.open(MEDIA).then(c => c.put(url.pathname, copy));
        }
        return res;
      }).catch(() => caches.match(url.pathname))
    );
    return;
  }
  if (url.origin === location.origin && CODE.test(url.pathname + (url.pathname.endsWith('/') ? '' : ''))) {
    e.respondWith(
      fetch(e.request).then(res => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then(c => c.put(e.request, copy));
        }
        return res;
      }).catch(() => caches.match(e.request, { ignoreSearch: true }))
    );
    return;
  }
  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then(hit => hit ||
      fetch(e.request).then(res => {
        if (res.ok && url.origin === location.origin) {
          const copy = res.clone();
          caches.open(CACHE).then(c => c.put(e.request, copy));
        }
        return res;
      }).catch(() => hit))
  );
});
