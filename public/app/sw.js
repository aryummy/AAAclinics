// The LVL app's service worker. It lives at /app/sw.js and only ever controls pages under /app/. The rest of the website has none.
// It makes the home screen app open with no connection after one visit, and it never shows an old page while there is a connection:
//   pages                          network first; the kept copy is used only when the network fails
//   /_astro/ files with a hash     kept copy first (the name changes when the file does)
//   /app/models/                   kept copy first; fetched again whenever a new version of this file is installed
//   pictures, icons, the manifest  network first
// Nothing is sent anywhere by this file. It only keeps copies of this site's own files on this device.
// The next two lines are filled in by the build (tools/app_assets.mjs, from astro.config.mjs). Left as they are, the worker still
// runs: it keeps whatever the pages fetch, which is how it behaves on the development server.
const VERSION = 'dev';
const PRECACHE = [];

const FIXED = 'lvl-fixed-1', LIVE = 'lvl-live-1';
const hashed = (p) => /^\/_astro\/.+[.-][A-Za-z0-9_-]{8}\.\w+$/.test(p);
const fixed = (p) => hashed(p) || p.startsWith('/app/models/');
const kept = (p) => p.startsWith('/img/') || p.startsWith('/app/') || p.startsWith('/fonts/') || /^\/(favicon\.(svg|png|ico)|apple-touch-icon\.png)$/.test(p);

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const [f, l] = await Promise.all([caches.open(FIXED), caches.open(LIVE)]);
    // One file failing must not stop the rest: what is missing is kept the first time a page asks for it.
    await Promise.allSettled(PRECACHE.map(async (u) => {
      if (hashed(u) && await f.match(u)) return;
      const r = await fetch(u, { cache: 'no-cache', credentials: 'same-origin' });
      if (r.ok && !r.redirected) await (fixed(u) ? f : l).put(u, r);
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('lvl-') && k !== FIXED && k !== LIVE) await caches.delete(k);
    if (PRECACHE.length) { // drop files the pages no longer use
      const want = new Set(PRECACHE);
      for (const name of [FIXED, LIVE]) { const c = await caches.open(name); for (const r of await c.keys()) if (!want.has(new URL(r.url).pathname)) await c.delete(r); }
    }
    await self.clients.claim();
  })());
});

const keep = async (name, req, res) => { if (res.ok && !res.redirected && res.type === 'basic') { try { await (await caches.open(name)).put(req, res.clone()); } catch {} } return res; };

async function page(req) {
  try { return await keep(LIVE, req, await fetch(req)); }
  catch (err) {
    const c = await caches.open(LIVE);
    return (await c.match(req, { ignoreSearch: true })) || (await c.match('/app/')) || Promise.reject(err);
  }
}
async function fixedFirst(req) {
  const c = await caches.open(FIXED);
  return (await c.match(req)) || keep(FIXED, req, await fetch(req));
}
async function networkFirst(req) {
  try { return await keep(LIVE, req, await fetch(req)); }
  catch (err) { return (await (await caches.open(LIVE)).match(req)) || Promise.reject(err); }
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  const p = url.pathname;
  if (req.mode === 'navigate') { if (p.startsWith('/app/')) e.respondWith(page(req)); return; }
  if (fixed(p)) e.respondWith(fixedFirst(req));
  else if (kept(p) && p !== '/app/sw.js') e.respondWith(networkFirst(req));
});

self.addEventListener('message', (e) => { if (e.data === 'version') e.source?.postMessage({ version: VERSION, files: PRECACHE.length }); });
