// Fib Detective: keeps a copy of the page and its face reader on the device, so it opens and scans without internet.
// publish.sh fills in the two names below on every build, so phones pick up new files after an update.
const PAGE = 'fib-detective-page-f1ed660e4312';      // the page itself, icons, name: small, refreshed whenever online
const READER = 'fib-detective-reader-75bd877313d5';   // face-reader library and models: about 25 MB, fetched once
const FONTS = 'fib-detective-fonts-1';
const SHELL = ['./', './manifest.webmanifest', './icons/icon-180.png', './icons/icon-192.png', './icons/icon-512.png'];
const HOME = new URL('./', self.location).href;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(PAGE)
    .then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

// Only this app's own old copies are removed: other apps on the same site keep theirs.
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys
      .filter((k) => k.startsWith('fib-detective-') && ![PAGE, READER, FONTS].includes(k))
      .map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// The page: the newest one when the internet answers quickly, otherwise the saved one.
async function page(req) {
  const c = await caches.open(PAGE);
  const saved = await c.match(HOME);
  const fresh = fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' })
    .then((res) => { if (res.ok) c.put(HOME, res.clone()); return res; });
  if (!saved) return fresh;
  const slow = new Promise((r) => setTimeout(r, 3500));
  return Promise.race([fresh, slow]).then((res) => (res && res.ok ? res : saved), () => saved);
}

// Saved copy first; anything not saved yet is fetched and kept for next time.
async function keep(req, name, anyOrigin) {
  const c = await caches.open(name);
  const saved = await c.match(req, { ignoreSearch: !anyOrigin });
  if (saved) return saved;
  const res = await fetch(req);
  if (res.ok || (anyOrigin && res.type === 'opaque')) c.put(req, res.clone()).catch(() => {});
  return res;
}

// Saved copy straight away, refreshed in the background.
async function refresh(e, req) {
  const c = await caches.open(PAGE);
  const saved = await c.match(req, { ignoreSearch: true });
  const fresh = fetch(req).then((res) => { if (res.ok) c.put(req, res.clone()); return res; }).catch(() => null);
  if (saved) { e.waitUntil(fresh); return saved; }
  return (await fresh) || Response.error();
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === self.location.origin) {
    if (!url.href.startsWith(HOME)) return;                       // another app on the same site
    const path = url.href.slice(HOME.length).split('?')[0];
    if (req.mode === 'navigate' && (path === '' || path === 'index.html')) e.respondWith(page(req));
    else if (path.startsWith('vendor/')) e.respondWith(keep(req, READER, false));
    else if (path === 'manifest.webmanifest' || path.startsWith('icons/')) e.respondWith(refresh(e, req));
  } else if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    e.respondWith(keep(req, FONTS, true).catch(() => Response.error()));
  }
});
