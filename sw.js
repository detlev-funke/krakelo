// Offline-Betrieb und Updates. VERSION und ASSETS setzt tools/build.mjs beim Veröffentlichen ein.
const VERSION = 'dev';
const ASSETS = {}; // Pfad -> SHA-256 (hex)
// version.js enthält den Bauzeitpunkt. So bekommt auch ein erneuter Bau desselben Commits einen eigenen Cache
// und kann bei einem Fehlschlag nicht den der laufenden App löschen.
const CACHE = `krakelo-${VERSION}-${(ASSETS['./js/version.js'] || '').slice(0, 12)}`, SHARE = 'krakelo-geteilt';

self.addEventListener('install', (e) => e.waitUntil((async () => {
  const c = await caches.open(CACHE);
  await Promise.all(Object.entries(ASSETS).map(async ([path, hash]) => {
    // Prüfsumme verhindert, dass während einer Veröffentlichung alte und neue Dateien gemischt werden
    const r = await fetch(`${path}?v=${hash.slice(0, 12)}`, { cache: 'no-store' }); if (!r.ok) throw new Error(path + ' ' + r.status);
    const b = await r.arrayBuffer(), h = [...new Uint8Array(await crypto.subtle.digest('SHA-256', b))].map((x) => x.toString(16).padStart(2, '0')).join('');
    if (h !== hash) throw new Error('Prüfsumme passt nicht: ' + path);
    await c.put(path, new Response(b, { headers: { 'Content-Type': r.headers.get('Content-Type') || 'application/octet-stream' } }));
  }));
})().catch(async (err) => { await caches.delete(CACHE); throw err; })));

self.addEventListener('activate', (e) => e.waitUntil((async () => {
  // Lädt gerade schon die übernächste Version, gehört einer der Caches ihr: dann räumt sie selbst auf
  if (!self.registration.installing && !self.registration.waiting) for (const k of await caches.keys()) if (k.startsWith('krakelo-') && k !== CACHE && k !== SHARE) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('message', (e) => { if (e.data === 'aktivieren') self.skipWaiting(); });

self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url), scope = new URL(self.registration.scope);
  if (u.origin !== scope.origin || !u.pathname.startsWith(scope.pathname)) return;
  const rel = u.pathname.slice(scope.pathname.length);
  if (e.request.method === 'POST' && rel === 'teilen') {
    // Aus dem Teilenmenü anderer Apps empfangene Dateien zwischenlagern
    e.respondWith((async () => {
      const f = await e.request.formData(), c = await caches.open(SHARE); let n = 0;
      for (const x of f.getAll('dateien')) if (x instanceof File) await c.put(`geteilt-${Date.now()}-${n++}`, new Response(x, { headers: { 'Content-Type': x.type || 'application/octet-stream', 'X-Name': encodeURIComponent(x.name) } }));
      return Response.redirect('./?geteilt=1', 303);
    })());
    return;
  }
  if (e.request.method !== 'GET') return;
  const key = e.request.mode === 'navigate' && (rel === '' || rel === 'index.html') ? './' : './' + rel;
  if (!(key in ASSETS)) return;
  e.respondWith(caches.open(CACHE).then((c) => c.match(key)).then((r) => r || fetch(e.request)));
});
