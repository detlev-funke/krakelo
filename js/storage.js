// Lokale Ablage für beliebig viele Scribbles. IndexedDB statt localStorage, weil dieses bei ~5 MB endet;
// localStorage dient nur als Rückfall, wenn IndexedDB gesperrt ist.
let dbp;
const open = () => (dbp ||= new Promise((ok, no) => {
  const r = indexedDB.open('krakelo', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('meta', { keyPath: 'id' }); r.result.createObjectStore('data'); };
  r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); dbp = null; }; ok(r.result); };
  r.onerror = () => no(r.error);
}));
const run = async (mode, f) => {
  const db = await open();
  return new Promise((ok, no) => {
    const t = db.transaction(['meta', 'data'], mode); let q;
    t.oncomplete = () => ok(q?.result); t.onerror = t.onabort = () => no(t.error || new Error('Speichern abgebrochen'));
    q = f(t.objectStore('meta'), t.objectStore('data'));
  });
};
const idb = {
  list: () => run('readonly', (m) => m.getAll()),
  get: (id) => run('readonly', (_, d) => d.get(id)),
  put: (meta, json) => run('readwrite', (m, d) => { d.put(json, meta.id); return m.put(meta); }),
  del: (id) => run('readwrite', (m, d) => { d.delete(id); return m.delete(id); }),
  patch: async (id, p) => { const all = await idb.list(), x = all.find((q) => q.id === id); if (x) await run('readwrite', (m) => m.put({ ...x, ...p })); },
};
const P = 'krakelo.doc.', ls = {
  list: async () => Object.keys(localStorage).filter((k) => k.startsWith(P)).map((k) => JSON.parse(localStorage[k]).meta),
  get: async (id) => { const s = localStorage.getItem(P + id); return s ? JSON.parse(s).json : undefined; },
  put: async (meta, json) => localStorage.setItem(P + meta.id, JSON.stringify({ meta, json })),
  del: async (id) => localStorage.removeItem(P + id),
  patch: async (id, p) => { const s = JSON.parse(localStorage.getItem(P + id)); localStorage.setItem(P + id, JSON.stringify({ ...s, meta: { ...s.meta, ...p } })); },
};
let impl;
export async function storage() {
  if (impl) return impl;
  try { await open(); impl = idb; } catch { impl = ls; }
  return impl;
}
export const channel = 'BroadcastChannel' in globalThis ? new BroadcastChannel('krakelo') : null;
