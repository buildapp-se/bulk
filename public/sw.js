// Offline: network-first for pages (fresh deploys win), cache-first for hashed static assets.
// One cache per deploy ('bulk-<time>'): sw.js does not change between deploys, so a page whose HTML names an asset
// the cache lacks is a new deploy, and the cache is rebuilt as on a fresh install and the old one deleted. Before
// this, one cache ('bulk-v1') kept every deploy's hashed files forever.
const PAGES = ['/bulk/', '/bulk/ingredienser/', '/bulk/tillagning/', '/bulk/prepp/'];
const PARTIAL = '/bulk/partial';
const assetsIn = (html) => [...new Set(html.match(/\/bulk\/_next\/static\/[^"'\s)\\]+/g) ?? [])];
const isOurs = (k) => k.startsWith('bulk-');
const current = async () => (await caches.keys()).filter((k) => /^bulk-\d+$/.test(k)).sort().pop() ?? 'bulk-0';

// Every route and the assets its HTML names: a first visit to one page must still open the others offline
// (before 2026-11-24 only visited pages were cached, and a deep link to Tillagning showed Välj).
// Assets already cached by the previous deploy are copied, not fetched again.
async function load(c, u, get) {
  const res = await get(u);
  if (!res?.ok) throw new Error(u);
  const html = await res.clone().text();
  await Promise.all(assetsIn(html).map(async (a) => {
    const r = (await caches.match(a)) ?? (await fetch(a));
    if (!r.ok) throw new Error(a);
    await c.put(a, r);
  }));
  await c.put(u, res); // last: a cached page always has its assets
}
let refreshing = null;
function refresh() {
  return (refreshing ??= (async () => {
    const name = 'bulk-' + Date.now();
    const c = await caches.open(name);
    // A page that fails (weak signal, mid-deploy) keeps the copy the older cache has, or it is gone offline. PARTIAL makes
    // the next page view try again.
    await Promise.all(PAGES.map((u) => load(c, u, fetch)
      .catch(async () => { await c.put(PARTIAL, new Response('')); await load(c, u, (k) => caches.match(k)); }).catch(() => {})));
    await Promise.all((await caches.keys()).filter((k) => isOurs(k) && k !== name).map((k) => caches.delete(k)));
  })().catch(() => {}).finally(() => { refreshing = null; }));
}

// ponytail: an asset that fails to precache makes every later page view rebuild the cache; harmless, only extra fetches.
async function stale(html) {
  const c = await caches.open(await current());
  if (await c.match(PARTIAL)) return true;
  for (const a of assetsIn(html)) if (!(await c.match(a))) return true;
  return false;
}

self.addEventListener('install', (e) => e.waitUntil(refresh().then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || !req.url.startsWith(self.location.origin + '/bulk/')) return;
  const hashed = req.url.includes('/_next/static/');
  if (hashed) return e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => put(req, res))));
  const net = fetch(req).then((res) => {
    if (!res.ok || req.mode !== 'navigate') return put(req, res);
    // A page from a new deploy is saved by refresh, together with its assets: alone it replaced the copy that works offline.
    const copy = res.clone();
    e.waitUntil(res.clone().text().then(stale).then((s) => (s ? refresh() : put(req, copy))));
    return res;
  });
  // Only a page falls back to Välj: an RSC payload answered with HTML sent the app back to Välj offline.
  const cached = () => caches.match(req).then((hit) => hit || (req.mode === 'navigate' ? caches.match('/bulk/') : undefined));
  e.waitUntil(net.catch(() => {}));
  // A network that hangs (weak signal in the kitchen) waited forever before 2026-12-09: after SLOW ms the cached
  // page wins if there is one, and the fetch still finishes in the background and updates the cache.
  e.respondWith(new Promise((resolve) => {
    let done = false;
    const give = (r) => { if (!done && r) { done = true; resolve(r); } };
    const timer = setTimeout(() => cached().then(give), SLOW);
    net.then((r) => { clearTimeout(timer); give(r); })
      .catch(() => { clearTimeout(timer); cached().then((hit) => { give(hit); give(Response.error()); }); });
  }));
});
const SLOW = 3000;

function put(req, res) {
  if (res.ok) { const copy = res.clone(); current().then((k) => caches.open(k)).then((c) => c.put(req, copy)); }
  return res;
}

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then((cs) => (cs[0] ? cs[0].focus() : self.clients.openWindow('/bulk/tillagning/'))));
});
