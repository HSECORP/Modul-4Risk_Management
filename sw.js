/* Menyimpan kerangka aplikasi agar bisa dibuka tanpa internet. Data diurus oleh index.html. */
const CACHE = 'rm-shell-0.9.0';
const BERKAS = ['./', 'index.html', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(BERKAS)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('rm-shell-') && n !== CACHE).map(n => caches.delete(n)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET' || new URL(r.url).origin !== location.origin) return;
  // Internet dulu agar pembaruan langsung terpakai; cache bila offline.
  e.respondWith(fetch(r).then(res => {
    if (res.ok && !new URL(r.url).search) { const salin = res.clone(); caches.open(CACHE).then(c => c.put(r, salin)); }
    return res;
  }).catch(() => caches.match(r, { ignoreSearch: true }).then(x => x || caches.match('index.html'))));
});
