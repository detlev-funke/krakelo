// Lokale Ablage für beliebig viele Scribbles. IndexedDB statt localStorage, weil dieses bei ~5 MB endet;
// localStorage dient nur als Rückfall, wenn IndexedDB gesperrt ist.
import { uid } from './geom.js';
let dbp;
const open = () => (dbp ||= new Promise((ok, no) => {
  const r = indexedDB.open('krakelo', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('meta', { keyPath: 'id' }); r.result.createObjectStore('data'); };
  r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); dbp = null; }; r.result.onclose = () => { dbp = null; }; ok(r.result); };
  r.onerror = () => no(r.error);
}));
const run = async (mode, f, again = true) => {
  const db = await open(); let t;
  // Browser schließen die Verbindung gelegentlich von sich aus (iOS im Hintergrund): einmal neu öffnen
  try { t = db.transaction(['meta', 'data'], mode); } catch (e) { dbp = null; if (again) return run(mode, f, false); throw e; }
  return new Promise((ok, no) => {
    let q; t.oncomplete = () => ok(q?.result); t.onerror = t.onabort = () => no(t.error || new Error('Speichern abgebrochen'));
    q = f(t.objectStore('meta'), t.objectStore('data'));
  });
};
/** Stand eines Eintrags: null = nicht vorhanden, '' = aus der Zeit vor den Ständen */
const revOf = (m) => (m ? m.rev ?? '' : null);
const conflict = (m) => Object.assign(new Error('Dieses Scribble wurde in einem anderen Fenster geändert.'), { name: 'Konflikt', weg: !m });
/*
 * put(meta, json, {base, rev}): base ist der Stand, auf dem die Änderung aufbaut. Liegt inzwischen ein anderer,
 * wird nichts überschrieben, sondern 'Konflikt' gemeldet. Ohne base wird immer geschrieben. Ergebnis: neuer Stand.
 */
const idb = {
  list: () => run('readonly', (m) => m.getAll()),
  get: (id) => run('readonly', (_, d) => d.get(id)),
  load: async (id) => { let m; const json = await run('readonly', (a, d) => { a.get(id).onsuccess = (e) => { m = e.target.result; }; return d.get(id); }); return json && { json, rev: revOf(m) }; },
  put: async (meta, json, { base, rev = uid() } = {}) => {
    let bad = null;
    await run('readwrite', (m, d) => { m.get(meta.id).onsuccess = (e) => { const old = e.target.result; if (base !== undefined && revOf(old) !== base) { bad = conflict(old); return; } d.put(json, meta.id); m.put({ ...meta, rev }); }; });
    if (bad) throw bad; return rev;
  },
  del: (id) => run('readwrite', (m, d) => { d.delete(id); return m.delete(id); }),
};
const P = 'krakelo.doc.', rd = (id) => { try { return JSON.parse(localStorage.getItem(P + id)); } catch { return null; } }, ls = {
  list: async () => Object.keys(localStorage).filter((k) => k.startsWith(P)).map((k) => rd(k.slice(P.length))?.meta).filter(Boolean),
  get: async (id) => rd(id)?.json,
  load: async (id) => { const s = rd(id); return s ? { json: s.json, rev: revOf(s.meta) } : undefined; },
  put: async (meta, json, { base, rev = uid() } = {}) => { const old = rd(meta.id)?.meta; if (base !== undefined && revOf(old) !== base) throw conflict(old); localStorage.setItem(P + meta.id, JSON.stringify({ meta: { ...meta, rev }, json })); return rev; },
  del: async (id) => localStorage.removeItem(P + id),
};
let impl;
export async function storage() {
  if (impl) return impl;
  try { await open(); impl = idb; } catch { impl = ls; }
  return impl;
}
export const channel = 'BroadcastChannel' in globalThis ? new BroadcastChannel('krakelo') : null;
