// Dateiformat .krakelo (JSON): schreiben, lesen und streng prüfen. Fremde Dateien sind nicht vertrauenswürdig.
import { uid } from './geom.js';
import { isHex } from './color.js';
import { cleanGen } from './generators.js';
import { brushOf } from './brushes.js';

export const FORMAT = 1;
/** Dokument -> einfaches Objekt. Geteilte Geometrien (Ornamente, Kopien) stehen nur einmal in "geo". */
export function pack(doc) {
  const geo = [], idx = new Map(), ref = (a) => { let i = idx.get(a); if (i == null) { i = geo.length; idx.set(a, i); geo.push(a); } return i; }, used = new Set();
  const el = (e) => {
    const { id, ...o } = e; if (e.t === 's') o.p = ref(e.p); else if (e.t === 'p') o.subs = ref(e.subs); else if (e.t === 'g') o.c = e.c.map(el); else if (e.t === 'i') used.add(e.a);
    return o;
  };
  const layers = doc.layers.map((l) => ({ ...l, items: l.items.map(el) }));
  return { id: doc.id, name: doc.name, created: doc.created, modified: doc.modified, paper: doc.paper, cam: doc.cam, layers, geo, assets: Object.fromEntries(Object.entries(doc.assets).filter(([k]) => used.has(k))) };
}
export const stringify = (docs) => JSON.stringify({ format: 'krakelo', version: FORMAT, docs: docs.map(pack) });

const num = (v, d, a = -1e15, b = 1e15) => (Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : d);
const str = (v, d, n = 200) => (typeof v === 'string' ? v.slice(0, n) : d);
const col = (v, d) => (isHex(v) ? v.toLowerCase() : d);
const PAPERS = ['blank', 'kariert', 'liniert', 'punkte', 'aquarell'], BL = ['normal', 'multiply', 'screen', 'overlay', 'darken', 'lighten'];
export function unpack(d) {
  if (!d || typeof d !== 'object' || !Array.isArray(d.layers)) throw new Error('Keine gültige Krakelo-Datei.');
  const rawGeo = Array.isArray(d.geo) ? d.geo : [], cache = new Map(), assets = {};
  for (const [k, a] of Object.entries(d.assets || {})) if (/^[\w-]{1,40}$/.test(k) && typeof a?.src === 'string' && /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(a.src)) assets[k] = { src: a.src, w: num(a.w, 1, 1, 1e5), h: num(a.h, 1, 1, 1e5) };
  const geo = (v, kind) => {
    if (Array.isArray(v)) return kind(v);
    if (!Number.isInteger(v) || !(v in rawGeo)) return null;
    if (!cache.has(v)) cache.set(v, kind(rawGeo[v])); return cache.get(v);
  };
  const pts = (a) => (Array.isArray(a) && a.length >= 3 && a.length % 3 === 0 && a.every(Number.isFinite) ? a : null);
  const subs = (a) => { if (!Array.isArray(a)) return null; const o = a.filter((s) => Array.isArray(s?.c) && s.c.length >= 8 && (s.c.length - 2) % 6 === 0 && s.c.every(Number.isFinite)).map((s) => ({ c: s.c, z: !!s.z })); return o.length ? o : null; };
  const mat = (m) => (Array.isArray(m) && m.length === 6 && m.every(Number.isFinite) ? m.slice() : [1, 0, 0, 1, 0, 0]);
  const el = (e, depth = 0) => {
    if (!e || typeof e !== 'object' || depth > 40) return null;
    const o = { id: uid(), t: e.t, m: mat(e.m) }; if (Number.isFinite(e.o) && e.o < 1) o.o = Math.max(0, e.o);
    switch (e.t) {
      case 's': { const p = geo(e.p, pts); if (!p) return null; Object.assign(o, { p, b: brushOf(e.b).id, c: col(e.c, '#1f2a6b'), s: num(e.s, 3, 0.01, 1e5), l: e.l === 'auto' || [0, 1, 2, 3, 4, 5].includes(e.l) ? e.l : 'auto', g: num(e.g, 0.35, 0, 1) }); if (Number.isFinite(e.w)) o.w = num(e.w, 0.5, 0, 1); if (isHex(e.c2)) o.c2 = e.c2; return o; }
      case 'p': { const q = geo(e.subs, subs); if (!q) return null; return Object.assign(o, { subs: q, f: col(e.f, null), k: col(e.k, null), s: num(e.s, 1, 0, 1e5) }); }
      case 'f': { const g = cleanGen(e.gen); if (!g) return null; return Object.assign(o, { gen: g, f: col(e.f, null), k: col(e.k, e.f ? null : '#1f2a6b'), s: num(e.s, 1, 0, 1e5) }); }
      case 'i': return Object.hasOwn(assets, e.a) ? Object.assign(o, { a: e.a, w: num(e.w, 100, 0.01, 1e6), h: num(e.h, 100, 0.01, 1e6) }) : null;
      case 't': return Object.assign(o, { tx: str(e.tx, '', 20000), c: col(e.c, '#1f2a6b'), s: num(e.s, 24, 0.01, 1e5), f: ['hand', 'sans', 'serif', 'mono'].includes(e.f) ? e.f : 'sans' });
      case 'g': { const c = (Array.isArray(e.c) ? e.c : []).map((x) => el(x, depth + 1)).filter(Boolean); return c.length ? Object.assign(o, { c }) : null; }
      default: return null;
    }
  };
  const layers = d.layers.slice(0, 500).map((l, i) => ({ id: uid(), n: str(l?.n, 'Ebene ' + (i + 1), 80), v: l?.v !== false, o: num(l?.o, 1, 0, 1), lock: !!l?.lock, b: BL.includes(l?.b) ? l.b : 'normal', items: (Array.isArray(l?.items) ? l.items : []).map((e) => el(e)).filter(Boolean) }));
  if (!layers.length) throw new Error('Die Datei enthält keine Ebenen.');
  return {
    id: str(d.id, uid(), 40), name: str(d.name, 'Ohne Titel', 120), created: num(d.created, Date.now()), modified: num(d.modified, Date.now()),
    paper: { k: PAPERS.includes(d.paper?.k) ? d.paper.k : 'blank', c: col(d.paper?.c, '#ffffff') }, layers, assets,
    cam: { x: num(d.cam?.x, 0), y: num(d.cam?.y, 0), z: num(d.cam?.z, 1, 1e-7, 1e10) },
  };
}
/** Text einer .krakelo-Datei -> Dokumente */
export function parse(text) {
  let j; try { j = JSON.parse(text); } catch { throw new Error('Die Datei ist kein lesbares JSON.'); }
  if (j?.format !== 'krakelo') throw new Error('Das ist keine Krakelo-Datei.');
  if (j.version > FORMAT) throw new Error('Diese Datei stammt aus einer neueren Krakelo-Version. Bitte zuerst die App aktualisieren.');
  return (Array.isArray(j.docs) ? j.docs : []).map(unpack);
}

// ---------- Link-Kodierung (Daten stecken im #Fragment und erreichen keinen Server) ----------
const pipe = async (data, s) => new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(s)).arrayBuffer());
export async function toLink(doc, base) {
  const z = await pipe(new TextEncoder().encode(stringify([doc])), new CompressionStream('deflate-raw')); let s = '';
  for (let i = 0; i < z.length; i += 8192) s += String.fromCharCode(...z.subarray(i, i + 8192));
  return base + '#k=' + btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export async function fromLink(hash) {
  const m = /[#&]k=([\w-]+)/.exec(hash); if (!m) return null;
  const s = atob(m[1].replace(/-/g, '+').replace(/_/g, '/'));
  // Schutz vor Dekompressionsbomben: bei 50 MB abbrechen
  const rd = new Blob([Uint8Array.from(s, (c) => c.charCodeAt(0))]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(), parts = []; let n = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; n += value.length; if (n > 5e7) { rd.cancel(); throw new Error('Der Link enthält zu viele Daten.'); } parts.push(value); }
  return parse(await new Blob(parts).text());
}
