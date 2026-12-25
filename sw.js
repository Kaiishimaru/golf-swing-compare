// Offline support: keep the app shell cached; always try the network first so updates show up.
const CACHE = 'swingcmp-v3';
const SHELL = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png', './apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('swingcmp-') && k !== CACHE && k !== INBOX).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Files shared from other apps (e.g. Google Drive → 共有 → スイング比較) arrive here.
// They are parked in a separate cache until the page asks where to register them.
const INBOX = 'swingcmp-inbox';
async function takeShare(req) {
  try {
    const fd = await req.formData();
    const c = await caches.open(INBOX);
    let i = 0;
    for (const f of fd.getAll('videos')) {
      if (!f || typeof f === 'string') continue;
      const name = encodeURIComponent(f.name || ('video' + i + '.mp4'));
      await c.put('./inbox/' + Date.now() + '-' + (i++), new Response(f, {headers: {'Content-Type': f.type || 'video/mp4', 'X-Name': name}}));
    }
  } catch (err) {}
  return Response.redirect('./?shared=1', 303);
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method === 'POST' && new URL(req.url).pathname.endsWith('/share')) { e.respondWith(takeShare(req)); return; }
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const sameOrigin = url.origin === location.origin;
  const isFont = url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com';
  if (!sameOrigin && !isFont) return; // YouTube etc. go straight to the network

  if (sameOrigin) {
    // network first, fall back to cache (pages and app files)
    e.respondWith(fetch(req).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req, {ignoreSearch: true}).then(r => r || caches.match('./index.html'))));
  } else {
    // fonts: cache first
    e.respondWith(caches.match(req).then(r => r || fetch(req).then(res => {
      const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); return res;
    })));
  }
});
