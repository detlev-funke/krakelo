// Dateiformat .krakelo (JSON): schreiben, lesen und streng prüfen. Fremde Dateien sind nicht vertrauenswürdig.
import { uid } from './geom.js';
import { isHex } from './color.js';
import { cleanGen } from './generators.js';
import { brushOf } from './brushes.js';
import { HOECHSTENS, KR } from './acryl.js';
import { reinRad, loese, RADGRENZE } from './radwerk.js';
import { reinGuss } from './gussfuell.js';
import { FLICKEN, FLICKZAHLEN } from './flicken.js';
import { istForm } from './form.js';
import { istMuster, INHALTE, MOTIVTIEFE } from './muster.js';

export const FORMAT = 1;
// Grenzen für Fremdes: Koordinaten, die sicher rechnen, Verschachtelung ohne Stapelüberlauf
const FAR = 1e9, DEEP = 200;
/** Mehr Elemente hat kein Füllmotiv */
export const MOTIVTEILE = 2000;
/** Packt Elemente: ref(Geometrie) liefert ihren Platz in "geo", bild(Kennung) meldet benutzte Bilder */
export function packer(ref, bild) {
  const el = ({ id, ...e }) => { for (const k in e) if (e[k] !== null && typeof e[k] === 'object' || k === 'a') e[k] = feld(e, k, e[k]); return e; };
  const feld = (e, k, v) => {
    if (!v) return v; const t = e.t; if ((k === 'p' && t === 's') || (k === 'subs' && t === 'p') || (t === 'a' && (k === 'form' || k === 'um'))) return ref(v);
    if (k === 'fu' && v.c) return { ...v, c: v.c.map(el) }; if (k === 'c' && t === 'g') return v.map(el); if (k === 'a' && t === 'i') bild?.(v); if (k === 'fl') return v.map(({ s, d }) => ({ s: ref(s), d })); return v;
  };
  el.feld = feld; return el;
}
/** Kennungen aller Bilder, die in den Ebenen vorkommen */
export function bilderIn(layers) { const da = new Set(), geh = (e) => { if (e.t === 'i') da.add(e.a); else if (e.t === 'g') e.c.forEach(geh); e.fu?.c?.forEach(geh); }; for (const l of layers) l.items.forEach(geh); return da; }
/**
 * Dokument -> einfaches Objekt. Geteilte Geometrien (Ornamente, Kopien) stehen nur einmal in "geo".
 * Ein Verlauf {pos, s} kommt mit, wenn er im Dokument steht. bilder: auch solche behalten, die nur noch der Verlauf braucht
 */
export function pack(doc, { bilder = false } = {}) {
  const geo = [], idx = new Map(), used = new Set(), v = doc.verlauf?.s.length ? doc.verlauf : null;
  const el = packer((a) => { let i = idx.get(a); if (i == null) { i = geo.length; idx.set(a, i); geo.push(a); } return i; }, (a) => used.add(a)), layers = doc.layers.map((l) => ({ ...l, items: l.items.map(el) }));
  return { id: doc.id, name: doc.name, created: doc.created, modified: doc.modified, paper: doc.paper, cam: doc.cam, layers, geo, assets: bilder || v ? doc.assets : Object.fromEntries(Object.entries(doc.assets).filter(([k]) => used.has(k))), ...(v && { verlauf: { pos: v.pos, s: v.s.map((j) => JSON.parse(j)) } }) };
}
export const stringify = (docs, opt) => JSON.stringify({ format: 'krakelo', version: FORMAT, docs: docs.map((d) => pack(d, opt)) });

const ok = (v) => Number.isFinite(v) && Math.abs(v) <= FAR;
const num = (v, d, a = -1e15, b = 1e15) => (Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : d);
const str = (v, d, n = 200) => (typeof v === 'string' ? v.slice(0, n) : d);
const col = (v, d) => (isHex(v) ? v.toLowerCase() : d);
const PAPERS = ['blank', 'kariert', 'liniert', 'punkte', 'aquarell'], BL = ['normal', 'multiply', 'screen', 'overlay', 'darken', 'lighten'];
const KEY = /^[\w-]{1,40}$/;
const papier = (p) => ({ k: PAPERS.includes(p?.k) ? p.k : 'blank', c: col(p?.c, '#ffffff'), ...(p?.ms > 0 && { ms: num(p.ms, 100, 1e-6, 1e9) }), ...(['m', 'cm', 'mm'].includes(p?.me) && { me: p.me }), ...(p?.mo === true && { mo: true }), ...(Number.isFinite(p?.nx) && Number.isFinite(p?.ny) && { nx: num(p.nx, 0), ny: num(p.ny, 0) }) });
/** Prüft Elemente aus fremden Daten. g: Liste der geteilten Geometrien, assets: vorhandene Bilder */
export function leser(g, assets) {
  const rawGeo = Array.isArray(g) ? g : [], cache = new Map();
  /** Punktliste oder Index darauf. Gleicher Index ergibt dasselbe Array, damit Kopien ihre Geometrie weiter teilen. */
  const geo = (v, kind) => {
    if (Array.isArray(v)) return kind(v);
    if (!Number.isInteger(v) || !(v in rawGeo)) return null;
    if (!cache.has(v)) cache.set(v, kind(rawGeo[v])); return cache.get(v);
  };
  // Druck außerhalb 0–1 wird begrenzt, sonst entstehen riesige oder ungültige Strichbreiten
  const pts = (a) => { if (!(Array.isArray(a) && a.length >= 3 && a.length % 3 === 0 && a.every(ok))) return null; return a.every((v, i) => i % 3 < 2 || (v >= 0 && v <= 1)) ? a : a.map((v, i) => (i % 3 < 2 ? v : Math.min(1, Math.max(0, v)))); };
  // Ein kilometerlanger, haarfeiner Strich würde beim Abtasten Millionen Punkte erzeugen und die App anhalten
  const thick = (p, s) => { let l = 0; for (let i = 3; i < p.length; i += 3) l += Math.hypot(p[i] - p[i - 3], p[i + 1] - p[i - 2]); return Math.max(s, l / 2e5); };
  const subs = (a) => { if (!Array.isArray(a)) return null; const o = a.filter((s) => Array.isArray(s?.c) && s.c.length >= 8 && (s.c.length - 2) % 6 === 0 && s.c.every(ok)).map((s) => ({ c: s.c, z: !!s.z })); return o.length ? o : null; };
  const mat = (m) => (Array.isArray(m) && m.length === 6 && m.every((v, i) => Number.isFinite(v) && Math.abs(v) <= (i < 4 ? 1e12 : 1e20)) ? m.slice() : [1, 0, 0, 1, 0, 0]);
  // Gerechnetes Aquarell: Zeitpunkt des Strichs, Neigung und radierte Stellen als Kreise x, y, Radius
  const weg = (o, e) => { if (Array.isArray(e.weg) && e.weg.length && e.weg.length % 3 === 0 && e.weg.length < 6e4 && e.weg.every(ok)) o.weg = e.weg.map((v, i) => (i % 3 === 2 ? Math.abs(v) : v)); };
  // Radierspuren {r, p, m}, siehe scene.js
  const spuren = (o, e) => { if (!Array.isArray(e.rad)) return; let n = 0; const l = e.rad.filter((s) => s && s.r > 0 && ok(s.r) && Array.isArray(s.p) && s.p.length >= 2 && s.p.length % 2 === 0 && s.p.every(ok) && (n += s.p.length) < 4e5 && (s.m == null || (Array.isArray(s.m) && s.m.length === 6 && s.m.every(ok) && Math.abs(s.m[0] * s.m[3] - s.m[1] * s.m[2]) > 0))).map((s) => ({ r: s.r, p: s.p.slice(), ...(s.m && { m: s.m.slice() }) })); if (l.length) o.rad = l; };
  // Flicken in nasser Farbe {s: Umriss, d: Verschiebung oder null}, siehe aquarell.js
  const flicken = (o, e) => { if (!Array.isArray(e.fl)) return; let n = 0; const l = []; for (const f of e.fl.slice(0, FLICKEN)) { const s = f && geo(f.s, subs), d = f?.d ?? null; if (!s || (d && !(Array.isArray(d) && d.length === 2 && d.every(ok)))) continue; if ((n += s.reduce((a, { c }) => a + c.length, 0)) > FLICKZAHLEN) break; l.push({ s, d: d && d.slice() }); } if (l.length) o.fl = l; };
  const nass = (o, e) => { o.n = Math.round(num(e.n, 1, 1, 1e5)); if (e.nei > 0) o.nei = num(e.nei, 0, 0, 1); weg(o, e); };
  /** Inhalt einer Fläche (siehe muster.js). Unbekanntes und Kaputtes: einfarbig */
  const inhalt = (o, e, depth, tief) => {
    const u = e.fu, a = u?.a; if (!o.f || !u || typeof u !== 'object' || typeof a !== 'string' || !Object.hasOwn(INHALTE, a)) return o; const w = num(u.w, 0, -360, 360);
    if (a === 'acryl') return o; if (a === 'aqua') { if (tief) return o; o.fu = { a, w: num(u.w, 0.6, 0, 1), o: num(u.o, 1, 0.05, 2), u: num(u.u, 0.5, 0, 1), c2: col(u.c2, null), wi: num(u.wi, 0, -360, 360), nr: Math.round(num(u.nr, 1, 0, 1e6)) }; flicken(o, e); } else if (a === 'voll') o.fu = { a }; else if (a === 'lin' || a === 'rad') o.fu = { a, c2: col(u.c2, '#ffffff'), w }; else if (istMuster(a)) o.fu = { a, h: col(u.h, null), g: num(u.g, 16, 1e-3, 1e6), w, d: num(u.d, INHALTE[a].d, 0.01, 1) };
    else if (a === 'umgebung') { const c = tief < MOTIVTIEFE && Array.isArray(u.c) ? u.c.slice(0, MOTIVTEILE).map((x) => el(x, depth + 1, tief + 1)).filter(Boolean) : []; if (c.length) o.fu = { a, c }; }
    else { // Eigenes Motiv: Elemente wie überall, aber ohne das, was erst gerechnet werden müsste
      const c = tief < MOTIVTIEFE && Array.isArray(u.b) && u.b.length === 2 && u.b.every((v) => v >= 1e-3 && v <= 1e7) ? (Array.isArray(u.c) ? u.c.slice(0, MOTIVTEILE) : []).map((x) => el(x, depth + 1, tief + 1)).filter(Boolean) : []; if (c.length) o.fu = { a, h: col(u.h, null), c, b: u.b.slice(), g: num(u.g, u.b[0], 1e-3, 1e7), w, ab: num(u.ab, 0, 0, 4), p: ['kachel', 'versetzt', 'passt'].includes(u.p) ? u.p : 'kachel' };
    } return o;
  };
  const el = (e, depth = 0, tief = 0) => {
    if (!e || typeof e !== 'object' || depth > DEEP) return null;
    const o = { id: uid(), t: e.t, m: mat(e.m) }; if (Number.isFinite(e.o) && e.o < 1) o.o = Math.max(0, e.o); if (e.t !== 'g') { spuren(o, e); if (e.bm > 0) o.bm = num(e.bm, 13, 1e-12, 1e12); }
    switch (e.t) {
      case 's': { const p = geo(e.p, pts); if (!p) return null; Object.assign(o, { p, b: brushOf(e.b).id, c: col(e.c, '#1f2a6b'), s: thick(p, num(e.s, 3, 0.01, 1e5)), l: e.l === 'auto' || [0, 1, 2, 3, 4, 5].includes(e.l) ? e.l : 'auto', g: num(e.g, 0.35, 0, 1) }); if (Number.isFinite(e.w)) o.w = num(e.w, 0.5, 0, 1); if (isHex(e.c2)) o.c2 = col(e.c2); if (istForm(e.fo, p)) o.fo = e.fo; if (o.b === 'aqua' && e.n > 0 && !tief) { nass(o, e); flicken(o, e); } return o; }
      case 'p': { const q = geo(e.subs, subs); if (!q) return null; return inhalt(Object.assign(o, { subs: q, f: col(e.f, null), k: col(e.k, null), s: num(e.s, 1, 0, 1e5) }), e, depth, tief); }
      case 'f': { const g = cleanGen(e.gen); if (!g) return null; return inhalt(Object.assign(o, { gen: g, f: col(e.f, null), k: col(e.k, e.f ? null : '#1f2a6b'), s: num(e.s, 1, 0, 1e5) }), e, depth, tief); }
      case 'i': return Object.hasOwn(assets, e.a) ? Object.assign(o, { a: e.a, w: num(e.w, 100, 0.01, 1e6), h: num(e.h, 100, 0.01, 1e6) }) : null;
      case 'a': {
        if (tief) return null;
        // Handgriffe eines Acrylgusses: [Art, Zahlen …], Maße müssen positiv sein
        let viele = 0; const ops = (Array.isArray(e.ops) ? e.ops.slice(0, HOECHSTENS) : []).map((q) => { if (q?.[0] !== 6 && q?.[0] !== 7) return q; const r = (q[0] === 6 ? reinRad : reinGuss)(q[1], isHex), s = r && [q[0], r]; if (!s || (viele += loese(s).length) > RADGRENZE) return null; return s; }).filter((q) => Array.isArray(q) && (q[0] >= 6 || (q.length === [5, 6, 5, 6, 4][q[0]] && q.every((v, i) => (q[0] === 0 && i === 4 ? isHex(v) : ok(v))) && q[[3, 5, 3, 5, 3][q[0]]] > 0))).map((q) => q.slice());
        if (!ops.some((q) => q[0] === 0 || q[0] === 7 || (q[0] === 6 && q[1].art !== 'ziehen'))) return null; Object.assign(o, { ops, mi: num(e.mi, 0.12, 0, 1), kr: num(e.kr, KR, 0, 1e5) }); const form = e.form != null && geo(e.form, subs); if (form) o.form = form; else if (ops.some((q) => q[0] === 7) && e.um != null) { const um = geo(e.um, subs); if (um) o.um = um; } weg(o, e); return o;
      }
      case 't': return Object.assign(o, { tx: str(e.tx, '', 20000), c: col(e.c, '#1f2a6b'), s: num(e.s, 24, 0.01, 1e5), f: ['hand', 'sans', 'serif', 'mono'].includes(e.f) ? e.f : 'sans' });
      case 'g': { const c = (Array.isArray(e.c) ? e.c : []).map((x) => el(x, depth + 1, tief)).filter(Boolean); if (!c.length) return null; o.c = c; if (e.n > 0 && !tief && c.every((x) => x.t === 's' && x.n)) { nass(o, e); flicken(o, e); for (const x of c) delete x.fl; } return o; }
      default: return null;
    }
  };
  /** items: schon geprüfte Elemente */
  const ebene = (l, i, items) => ({ id: uid(), n: str(l?.n, 'Ebene ' + (i + 1), 120), v: l?.v !== false, o: num(l?.o, 1, 0, 1), lock: !!l?.lock, b: BL.includes(l?.b) ? l.b : 'normal', items: items || (Array.isArray(l?.items) ? l.items : []).map((e) => el(e)).filter(Boolean) });
  return { el: (e) => el(e), ebene, papier };
}
export function unpack(d) {
  if (!d || typeof d !== 'object' || !Array.isArray(d.layers)) throw new Error('Keine gültige Krakelo-Datei.');
  const assets = {};
  for (const [k, a] of Object.entries(d.assets || {})) if (KEY.test(k) && k !== '__proto__' && typeof a?.src === 'string' && /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(a.src)) assets[k] = { src: a.src, w: num(a.w, 1, 1, 1e5), h: num(a.h, 1, 1, 1e5) };
  const { ebene } = leser(d.geo, assets), layers = d.layers.slice(0, 500).map((l, i) => ebene(l, i));
  if (!layers.length) throw new Error('Die Datei enthält keine Ebenen.');
  return {
    id: KEY.test(d.id) && typeof d.id === 'string' ? d.id : uid(), name: str(d.name, '', 120).trim() || 'Ohne Titel', created: num(d.created, Date.now(), 0, Date.now()), modified: num(d.modified, Date.now(), 0, Date.now()),
    paper: papier(d.paper), layers, assets,
    cam: { x: num(d.cam?.x, 0), y: num(d.cam?.y, 0), z: num(d.cam?.z, 1, 1e-7, 1e10) },
    // Schritte bleiben Text und werden erst geprüft, wenn man zu ihnen zurückgeht (verlauf.js)
    ...(Array.isArray(d.verlauf?.s) && d.verlauf.s.length && { verlauf: { pos: Math.round(num(d.verlauf.pos, 0, 0, d.verlauf.s.length)), s: d.verlauf.s.map((q) => JSON.stringify(q)) } }),
  };
}
/** Text einer .krakelo-Datei -> Dokumente */
export function parse(text) {
  let j; try { j = JSON.parse(text); } catch { throw new Error('Die Datei ist kein lesbares JSON.'); }
  if (j?.format !== 'krakelo') throw new Error('Das ist keine Krakelo-Datei.');
  if (j.version > FORMAT) throw new Error('Diese Datei stammt aus einer neueren Krakelo-Version. Bitte zuerst die App aktualisieren.');
  // Ein beschädigtes Scribble soll nicht die ganze Sicherung unlesbar machen
  const docs = []; let bad = null; for (const d of Array.isArray(j.docs) ? j.docs : []) try { docs.push(unpack(d)); } catch (e) { bad ||= e; }
  if (bad && !docs.length) throw bad; return docs;
}

// ---------- Link-Kodierung (Daten stecken im #Fragment und erreichen keinen Server) ----------
const pipe = async (data, s) => new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(s)).arrayBuffer());
export async function toLink(doc, base) {
  if (typeof CompressionStream === 'undefined') throw new Error('Dieser Browser kann keine Links erzeugen. Bitte als Krakelo-Datei teilen.');
  const z = await pipe(new TextEncoder().encode(stringify([doc])), new CompressionStream('deflate-raw')); let s = '';
  for (let i = 0; i < z.length; i += 8192) s += String.fromCharCode(...z.subarray(i, i + 8192));
  return base + '#k=' + btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
/** Dokumente aus einem Link oder null, wenn keiner darin steckt */
export async function fromLink(hash) {
  const m = /[#&]k=([^&]*)/.exec(hash); if (!m) return null;
  if (typeof DecompressionStream === 'undefined') throw new Error('Dieser Browser kann keine Krakelo-Links öffnen.');
  const parts = []; let n = 0;
  try {
    const s = atob(decodeURIComponent(m[1]).trim().replace(/-/g, '+').replace(/_/g, '/')), rd = new Blob([Uint8Array.from(s, (c) => c.charCodeAt(0))]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
    // Schutz vor Dekompressionsbomben: bei 50 MB abbrechen
    for (;;) { const { done, value } = await rd.read(); if (done) break; n += value.length; if (n > 5e7) { rd.cancel().catch(() => {}); break; } parts.push(value); }
  } catch { throw new Error('Der Link ist unvollständig oder beschädigt.'); }
  if (n > 5e7) throw new Error('Der Link enthält zu viele Daten.');
  return parse(await new Blob(parts).text());
}
