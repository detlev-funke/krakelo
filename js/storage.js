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
    let q; t.oncomplete = () => ok(q?.result); t.onerror = t.onabort = (e) => no(t.error || e.target.error || new Error('Speichern abgebrochen'));
    q = f(t.objectStore('meta'), t.objectStore('data'));
  });
};
/** Stand eines Eintrags: null = nicht vorhanden, '' = aus der Zeit vor den Ständen */
const revOf = (m) => (m ? m.rev ?? '' : null);
const conflict = (m) => Object.assign(new Error('Dieses Scribble wurde in einem anderen Fenster geändert.'), { name: 'Konflikt', weg: !m });
/*
 * put(meta, json, {base, rev}): base ist der Stand, auf dem die Änderung aufbaut. Liegt inzwischen ein anderer,
 * wird nichts überschrieben, sondern 'Konflikt' gemeldet. Ohne base wird immer geschrieben. Ergebnis: neuer Stand.
 * verlauf: {pos, n, neu: [[Platz, Schritt]], alles}, siehe verlauf.js. Jeder Schritt liegt einzeln in 'data' unter [id, Platz], so schreibt
 * das Speichern nur neue. Ohne verlauf bleiben die Schritte, wie sie sind; meta.verlauf {pos, n} sagt, ob sie zum Inhalt gehören.
 */
const reihe = (id, ab = 0) => IDBKeyRange.bound([id, ab], [id, Infinity]), kopf = (v) => v && { verlauf: { pos: v.pos, n: v.n } };
const passt = (m, s) => (m?.verlauf?.n > 0 && s?.length === m.verlauf.n ? { pos: m.verlauf.pos, s, fest: s.length } : undefined);
const idb = {
  list: () => run('readonly', (m) => m.getAll()),
  get: (id) => run('readonly', (_, d) => d.get(id)),
  load: async (id) => { let m, s; const json = await run('readonly', (a, d) => { a.get(id).onsuccess = (e) => { m = e.target.result; }; d.getAll(reihe(id)).onsuccess = (e) => { s = e.target.result; }; return d.get(id); }); return json && { json, rev: revOf(m), verlauf: passt(m, s) }; },
  put: async (meta, json, { base, rev = uid(), verlauf: v } = {}) => {
    let bad = null;
    await run('readwrite', (m, d) => { m.get(meta.id).onsuccess = (e) => { const old = e.target.result; if (base !== undefined && revOf(old) !== base) { bad = conflict(old); return; } d.put(json, meta.id); m.put({ ...meta, ...kopf(v), rev }); if (v) { d.delete(reihe(meta.id, v.alles ? 0 : v.n)); for (const [i, s] of v.neu) d.put(s, [meta.id, i]); } }; });
    if (bad) throw bad; return rev;
  },
  del: (id) => run('readwrite', (m, d) => { d.delete(id); d.delete(reihe(id)); return m.delete(id); }),
};
const P = 'krakelo.doc.', rd = (id) => { try { return JSON.parse(localStorage.getItem(P + id)); } catch { return null; } }, ls = {
  list: async () => Object.keys(localStorage).filter((k) => k.startsWith(P)).map((k) => rd(k.slice(P.length))?.meta).filter(Boolean),
  get: async (id) => rd(id)?.json,
  load: async (id) => { const s = rd(id); return s ? { json: s.json, rev: revOf(s.meta), verlauf: passt(s.meta, s.verlauf) } : undefined; },
  put: async (meta, json, { base, rev = uid(), verlauf: v } = {}) => {
    const alt = rd(meta.id), old = alt?.meta; if (base !== undefined && revOf(old) !== base) throw conflict(old); const s = (!v || !v.alles) && alt?.verlauf || []; if (v) { s.length = v.n; for (const [i, j] of v.neu) s[i] = j; }
    const leg = (o) => localStorage.setItem(P + meta.id, JSON.stringify({ meta: { ...meta, ...kopf(v), rev }, json, ...o }));
    // Hier ist es eng: Passt der Verlauf nicht mehr dazu, geht die Zeichnung vor
    if (!s.length || s.includes(undefined)) leg(); else try { leg({ verlauf: s }); } catch { leg(); } return rev;
  },
  del: async (id) => localStorage.removeItem(P + id),
};
let impl;
export async function storage() {
  if (impl) return impl;
  try { await open(); impl = idb; } catch { impl = ls; }
  return impl;
}
export const channel = 'BroadcastChannel' in globalThis ? new BroadcastChannel('krakelo') : null;
