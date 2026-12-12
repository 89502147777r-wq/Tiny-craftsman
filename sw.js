// The game's own cache (the owner, 2026-12-12: «почему всё загружается каждый раз? можно, чтобы загружались только изменения?»).
// Pages lets a browser keep a file 10 minutes; after that every one of the ~700 files is asked for again — and iPhone clears its cache
// on its own. Here: files.json (written at deploy, scripts/files-manifest.mjs) lists every file with a fingerprint of its content; a file
// is kept in the Cache Storage under that fingerprint and served from there; a new build fetches only the files whose fingerprint
// changed, the old copies are dropped. The page (index.html) and the list always come from the network first (offline: the kept ones).
const FILES = 'tc-files', META = 'tc-meta';
const base = new URL(self.registration.scope).pathname;
let man = null, manP = null;

async function manifest(fresh) {
  if (man && !fresh) return man;
  try {
    const r = await fetch(base + 'files.json', { cache: 'no-store' });
    if (r.ok) { const j = await r.json(); man = j; const c = await caches.open(META); await c.put(base + 'files.json', new Response(JSON.stringify(j), { headers: { 'Content-Type': 'application/json' } })); prune(); return man; }
  } catch { /* offline */ }
  if (!man) { const c = await (await caches.open(META)).match(base + 'files.json'); if (c) man = await c.json(); }
  return man;
}
// the copies of files no longer in the list, or with another fingerprint: gone
async function prune() {
  if (!man) return;
  const c = await caches.open(FILES);
  for (const k of await c.keys()) { const u = new URL(k.url), p = u.pathname.slice(base.length), h = u.searchParams.get('h'); if (man.files[p] !== h) c.delete(k); }
}
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || req.headers.has('range')) return;
  const url = new URL(req.url);
  if (url.origin !== location.origin || !url.pathname.startsWith(base)) return;
  const p = url.pathname.slice(base.length);
  if (req.mode === 'navigate' || p === '' || p === 'index.html') { e.respondWith(page(req)); return; }
  if (p === 'files.json' || p === 'sw.js' || url.search) return;
  e.respondWith(file(req, p, url));
});
async function page(req) {
  manP = manifest(true);
  try { const r = await fetch(req, { cache: 'no-cache' }); if (r.ok) (await caches.open(META)).put(base + 'index.html', r.clone()); return r; }
  catch { return (await (await caches.open(META)).match(base + 'index.html')) || Response.error(); }
}
async function file(req, p, url) {
  const m = await (manP || (manP = manifest(false))), h = m?.files?.[p];
  if (!h) return fetch(req);
  const c = await caches.open(FILES), key = base + p + '?h=' + h, hit = await c.match(key);
  if (hit) return hit;
  const r = await fetch(url.href, { cache: 'no-cache' });
  if (r.ok && r.status === 200) c.put(key, r.clone());
  return r;
}
