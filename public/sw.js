// Keeps the app itself available offline. Your data is not handled here: it lives in the app's own storage.
const CACHE = 'app-v1';
const fetchPage = async () => {
  const res = await fetch('./index.html', { cache: 'no-cache' });
  if (!res.ok) throw new Error('offline');
  const cache = await caches.open(CACHE);
  const html = await res.clone().text();
  const need = [...html.matchAll(/(?:src|href)="(\.\/[^"]+)"/g)].map(m => m[1]);
  // Store the files first and the page last, so the saved page always has everything it asks for.
  await Promise.all(need.map(async u => { if (!(await cache.match(u))) await cache.add(u); }));
  await cache.put('./index.html', res.clone());
  return res;
};
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(fetchPage()); });
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  if (/\/tv(\.html)?$/.test(url.pathname)) return; // the television's page is a separate one, always fetched fresh
  if (e.request.mode === 'navigate') {
    e.respondWith(fetchPage().catch(async () => (await caches.match('./index.html')) ?? Response.error()));
    return;
  }
  e.respondWith((async () => {
    const hit = await caches.match(e.request);
    if (hit) return hit;
    const res = await fetch(e.request);
    if (res.ok && url.pathname.includes('/assets/')) (await caches.open(CACHE)).put(e.request, res.clone());
    return res;
  })());
});
