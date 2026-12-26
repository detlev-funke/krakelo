// Füllwerkzeug: zeichnet das Blatt als Suchbild, lässt den Werker die angetippte Fläche suchen und legt sie als Element an.
// Regler wirken auf die letzte Füllung nach: Das Suchbild bleibt beim Werker, solange sich die Zeichnung nicht ändert.
import { app } from './app.js';
import { h } from './dom.js';
import { mul, inv, apply, uid, scaleOf, union, grow, clamp, boxOf, hits, isEmpty, segDist } from './geom.js';
import { drawEl, boxOfAll, worldBox, zuSehen, subsOf, hitEl, formVon, localBox } from './scene.js';
import { docBox, visible } from './view.js';
import { leaves, mapLeaves, reId } from './model.js';
import { hexToRgb } from './color.js';
import { maleGanz, abgebrochen } from './druck.js';
import { rechnet } from './standbild.js';
import { istNass } from './aquarell.js';
import { istMuster, mittel } from './muster.js';
import { MOTIVTEILE } from './format.js';
import { flickeFarbe, tausche, istAcryl, istWasser } from './farbflicken.js';
import { ringe, kreise, drin } from './flaeche.js';
import { rezeptIn, gussMittel } from './gussfuell.js';

/** Linienzug [x, y, …] ohne Punkte, die weniger als t neben ihm lägen */
function rdp2(p, t) {
  const n = p.length / 2, da = new Uint8Array(n), st = [[0, n - 1]]; da[0] = da[n - 1] = 1; while (st.length) { const [a, b] = st.pop(); let g = t, k = -1; for (let i = a + 1; i < b; i++) { const d = segDist(p[i * 2], p[i * 2 + 1], p[a * 2], p[a * 2 + 1], p[b * 2], p[b * 2 + 1]); if (d > g) { g = d; k = i; } } if (k > 0) { da[k] = 1; st.push([a, k], [k, b]); } }
  const o = []; for (let i = 0; i < n; i++) if (da[i]) o.push(p[i * 2], p[i * 2 + 1]); return o;
}
const hat = (e, f) => f(e) || (e.t === 'g' && e.c.some((c) => hat(c, f))), hatGuss = (e) => hat(e, istAcryl);
/** Liegt das Element ganz im Umriss? T: Welt -> Umriss */
const innen = (el, T, subs) => { for (const [x, M] of leaves(el)) { const Q = mul(T, M), b = localBox(x), geo = x.t === 's' ? x.p.filter((_, i) => i % 3 < 2) : [b[0], b[1], b[2], b[1], b[2], b[3], b[0], b[3]]; for (let i = 0; i < geo.length; i += 2) if (!drin(subs, ...apply(Q, geo[i], geo[i + 1]))) return false; } return true; };
const farbeVon = (l) => { for (const e of l) for (const [x] of leaves(e)) if (x.f || x.c || x.k) { const c = [x.f, x.c, x.k].find((v) => typeof v === 'string' && v[0] === '#'); if (c) return c; } return null; };
/** Größtes Suchbild in Bildpunkten: ganze Zeichnung, der sichtbare Ausschnitt, mit Acryl oder Aquarell außerhalb des Sichtbaren */
const GANZ = 1.2e7, SICHT = 8e6, NASS = 4e6;
export const GRENZEN = { farbe: 'Farbe', kanten: 'Kanten', linien: 'Linien' };

// ---------- Werker ----------
let werker = null, tot = false, nr = 0, ruhe = 0, hier = null; const wartet = new Map();
function hole() {
  if (werker || tot) return werker; try { werker = new Worker(new URL('./fuell-werker.js', import.meta.url), { type: 'module' }); } catch { tot = true; return null; }
  werker.onmessage = ({ data }) => { const p = wartet.get(data.nr); wartet.delete(data.nr); if (data.fehler) p?.no(new Error(data.fehler)); else p?.ok(data.r); };
  werker.onerror = (e) => { e.preventDefault?.(); tot = true; werker?.terminate(); werker = null; for (const p of wartet.values()) p.no(Object.assign(new Error('Das Füllen ist fehlgeschlagen.'), { nochmal: true })); wartet.clear(); }; return werker;
}
/** Sucht im Suchbild des Werkers. neu: Zeichenfläche, die es ersetzt */
async function frage(neu, papier, opt) {
  const w = hole(); clearTimeout(ruhe); let bild = null, los = [];
  if (neu) { if (w && typeof OffscreenCanvas === 'function' && typeof createImageBitmap === 'function') { bild = await createImageBitmap(neu); los = [bild]; } else { bild = neu.getContext('2d').getImageData(0, 0, neu.width, neu.height); if (w) los = [bild.data.buffer]; } neu.width = 0; }
  if (!w) { const { suche } = await import('./gebiet.js'); if (bild) hier = { roh: bild, papier: null }; return suche(hier, papier, opt); }
  return new Promise((ok, no) => { const n = ++nr; wartet.set(n, { ok, no }); w.postMessage({ nr: n, neu: bild, papier, opt }, los); });
}

// ---------- Acryl, das eine Fläche füllt ----------
// Ein Guss mit Rezept [7, q]. form: Umriss, an dem er abgeschnitten wird. um: derselbe Umriss, wenn er frei auslaufen darf
const istGuss = (e) => rezeptIn(e) >= 0 && !!(e.form || e.um), umrissVon = (e) => (e.t === 'a' ? e.form || e.um : formVon(e)), istFuellung = (e) => !!e.fu || istGuss(e);
const rund3 = (v) => Math.round(v * 1000) / 1000;
/** Setzt Rezept und Umriss. frei: nicht abschneiden */
export function giess(el, subs, q, frei, i = rezeptIn(el)) {
  let R = 0; for (const p of ringe(subs).r) for (let j = 0; j < p.length; j += 2) R = Math.max(R, Math.hypot(p[j] - q.x, p[j + 1] - q.y)); const { k, ...r } = q; r.R = rund3(R) || 1; if (frei) r.k = kreise(subs).map((e) => e.map(rund3));
  const { form, um, ...e } = el; return { ...e, ops: i < 0 ? [[7, r], ...el.ops] : el.ops.map((o, j) => (j === i ? [7, r] : o)), [frei ? 'um' : 'form']: subs };
}
const REZEPT = { gart: 'art', gfarben: 'farben', gg: 'g', nr: 'nr' };

/** Für das Suchbild zählt eine Füllung als eine Fläche in einer Farbe, sonst wäre jeder Strich einer Schraffur eine Grenze */
const flache = new WeakMap(), flach = (e) => {
  if (e.t !== 'g' && !e.fu && !(e.form && istGuss(e))) return e; let v = flache.get(e); if (v) return v;
  if (e.t === 'g') { const c = e.c.map(flach); v = c.some((x, i) => x !== e.c[i]) ? { ...e, c } : e; } else if (e.t === 'a') { v = { id: e.id, t: 'p', m: e.m, subs: e.form, f: gussMittel(e.ops[rezeptIn(e)][1]), k: null, s: 0 }; if (e.o != null) v.o = e.o; if (e.rad) v.rad = e.rad; } else { v = { ...e, f: e.f && mittel(e) }; delete v.fu; } flache.set(e, v); return v;
};
const ohneFuellung = (e) => { if (istFuellung(e)) return null; if (e.t !== 'g') return e; const c = e.c.map(ohneFuellung).filter(Boolean); return !c.length ? null : c.length === e.c.length && c.every((x, i) => x === e.c[i]) ? e : { ...e, c }; };
const nasse = (e) => { for (const [x] of leaves(e)) if (x.t === 'a' || istNass(x) || x.fu?.a === 'aqua') return true; return false; };
const ohne = (layers, id) => layers.map((l) => (l.items.some((e) => e.id === id) ? { ...l, items: l.items.filter((e) => e.id !== id) } : l));
const gleich = (a, b) => a.length === b.length && a.every((l, i) => { const k = b[i]; return l === k || (l.v === k.v && l.o === k.o && l.b === k.b && l.items.length === k.items.length && l.items.every((e, j) => e === k.items[j])); });
/** Fläche (Betrag) und Rahmen eines Elements in Bildschirmpunkten der Ansicht V */
function mass(el, V) { const T = mul(V, el.m); let a = 0; for (const s of subsOf(el)) { const c = s.curves || s.pts, st = s.curves ? 8 : 2; let X = c[0], Y = c[1]; const zu = (x, y) => { a += X * y - x * Y; X = x; Y = y; }; for (let i = 0; i < c.length; i += st) if (st === 8) for (let k = 1; k <= 8; k++) { const t = k / 8, u = 1 - t, B = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t]; zu(B[0] * c[i] + B[1] * c[i + 2] + B[2] * c[i + 4] + B[3] * c[i + 6], B[0] * c[i + 1] + B[1] * c[i + 3] + B[2] * c[i + 5] + B[3] * c[i + 7]); } else zu(c[i], c[i + 1]); zu(c[0], c[1]); } return { a: (Math.abs(a) / 2) * scaleOf(T) ** 2, b: boxOf(V, worldBox(el)) }; }

let probe;
export class Fuellen {
  letzte = null; bild = null; motivBild = null; reihe = Promise.resolve(); offen = null; stand = 0; zahl = 0;
  constructor() {
    const S = app.store; S.addEventListener('load', () => { this.letzte = null; this.bild = null; this.offen = null; this.stand++; });
    S.addEventListener('change', () => { if (!this.selbst) { this.offen = null; this.stand++; } }); // Wer inzwischen etwas anderes tut, will die alte Rechnung nicht mehr
  }
  get P() { return app.prefs.fuellen; }

  // ---------- Inhalt ----------
  /** Das eigene Motiv: zuletzt gewählt, sonst das zuletzt im Scribble verwendete. {c, b, assets} */
  get motiv() {
    if (this.motivBild) return this.motivBild; for (const l of [...app.store.layers].reverse()) for (let i = l.items.length - 1; i >= 0; i--) for (const [x] of leaves(l.items[i])) if (x.fu?.a === 'motiv') return { c: x.fu.c, b: x.fu.b, assets: {} }; return null;
  }
  /** Inhalt nach den Einstellungen W. k: Bildschirmpunkte je Einheit des Elements */
  inhalt(W, k = 1) {
    const a = W.inhalt; if (a === 'lin' || a === 'rad') return { a, c2: W.c2, w: W.w }; if (a === 'aqua') return { a, w: W.nass, o: W.kraft, u: W.wolken, c2: W.zwei ? W.c2 : null, wi: W.w, nr: W.nr }; if (istMuster(a)) return { a, h: W.grund ? W.h : null, g: W.g / k, w: W.w, d: W.d };
    if (a === 'umgebung') return null; if (a !== 'motiv') return { a: 'voll' }; const M = this.motiv; if (!M) return null; Object.assign(app.store.doc.assets, { ...M.assets, ...app.store.doc.assets }); return { a, h: W.grund ? W.h : null, c: M.c, b: M.b, g: W.mg / k, w: W.mw, ab: W.ab, p: W.passt };
  }
  /** Rezept eines Gusses nach den Einstellungen W, erste Farbe f. k: Bildschirmpunkte je Einheit */
  rezept(W, f, k = 1) { return { art: W.gart, x: 0, y: 0, farben: [f, ...(W.gart === 'voll' ? [] : W.gfarben.filter((c) => c !== f))].slice(0, 8), g: rund3(W.gg / k) || 1e-3, nr: W.nr }; }
  /** Dieselbe Fläche mit anderem Inhalt: Aus einem Guss wird eine Fläche und umgekehrt. k: Bildschirmpunkte je Einheit */
  wandle(e, W, k) {
    if (W.inhalt === 'acryl') {
      const f = e.t === 'a' ? e.ops[rezeptIn(e)][1].farben[0] : e.f, q = this.rezept(W, f, k); if (e.t === 'a') { const alt = e.ops[rezeptIn(e)][1]; return giess(e, umrissVon(e), { ...q, x: alt.x, y: alt.y }, !W.ab_rand); }
      const s = formVon(e), b = ringe(s).b, a = { id: e.k ? uid() : e.id, t: 'a', m: e.k ? [1, 0, 0, 1, 0, 0] : e.m, ops: [], mi: app.prefs.acryl.mi, kr: app.prefs.acryl.kr / k }; if (e.o != null && !e.k) a.o = e.o; if (e.rad) a.rad = e.rad;
      const g = giess(a, s, { ...q, x: rund3((b[0] + b[2]) / 2), y: rund3((b[1] + b[3]) / 2) }, !W.ab_rand); if (!e.k) return g;
      const { fu, m, o, ...linie } = e; return { id: e.id, t: 'g', m, ...(o != null && { o }), c: [g, { ...linie, id: uid(), m: [1, 0, 0, 1, 0, 0], f: null }] }; // Die Linie bleibt über der Farbe stehen
    }
    const u = this.inhalt(W, k); if (!u) return e; if (e.t !== 'a') return { ...e, fu: u };
    const p = { id: e.id, t: 'p', m: e.m, subs: umrissVon(e), f: e.ops[rezeptIn(e)][1].farben[0], k: null, s: 0, fu: u }, rad = [...(e.rad || [])]; for (let i = 0; i < (e.weg?.length || 0); i += 3) rad.push({ r: e.weg[i + 2], p: [e.weg[i], e.weg[i + 1]] }); if (e.o != null) p.o = e.o; if (rad.length) p.rad = rad; return p;
  }
  /** Umgekehrt: Einstellungen, die zu einer vorhandenen Fläche passen */
  liesAus(el, k) { if (el.t === 'a') { const q = el.ops[rezeptIn(el)][1]; return { ...structuredClone(this.P), inhalt: 'acryl', gart: q.art, gfarben: q.farben.length > 1 ? q.farben.slice(1) : this.P.gfarben.slice(), gg: q.g * k, ab_rand: !!el.form, nr: q.nr }; } const u = el.fu || { a: 'voll' }, W = { ...this.P, inhalt: u.a }; if (u.c2) W.c2 = u.c2; if (u.a === 'aqua') { Object.assign(W, { nass: u.w, kraft: u.o, wolken: u.u, zwei: !!u.c2, w: u.wi, nr: u.nr }); return W; } if (u.a === 'motiv') Object.assign(W, { mg: u.g * k, mw: u.w, ab: u.ab, passt: u.p }); else { if (u.w != null) W.w = u.w; if (u.g) Object.assign(W, { g: u.g * k, d: u.d }); } if ('h' in u) { W.grund = !!u.h; if (u.h) W.h = u.h; } return W; }
  /** Ausgewählte Flächen mit ihrer Vergrößerung: [Element, Bildschirmpunkte je Einheit] */
  gewaehlt() { const o = []; if (app.prefs.tool === 'auswahl') for (const e of app.store.selected()) for (const [x, m] of leaves(e)) if (((x.t === 'p' || x.t === 'f') && x.f) || istGuss(x)) o.push([x, scaleOf(m) * app.view.cam.z]); return o; }
  /** Überträgt Einstellungen auf die Auswahl oder die letzte Füllung. felder: nur diese, sonst der ganze Inhalt */
  aendere(W, key, felder = null) {
    const S = app.store, z = app.view.cam.z, sel = app.prefs.tool === 'auswahl' && S.sel.size > 0, id = this.letzte?.id; if (!sel && (!this.P.mit || !id)) return;
    const neu = (e, m) => {
      const M = mul(m, e.m); if (e.t === 'g') { const c = e.c.map((x) => neu(x, M)); return c.some((x, i) => x !== e.c[i]) ? { ...e, c } : e; } const guss = istGuss(e), k = scaleOf(M) * z; if (!guss && ((e.t !== 'p' && e.t !== 'f') || !e.f)) return e; if (!felder) return this.wandle(e, W, k);
      if (guss) { if (W.inhalt !== 'acryl') return e; const i = rezeptIn(e), alt = e.ops[i][1], q = this.rezept(W, alt.farben[0], k), n = { ...alt }; for (const f of felder) if (REZEPT[f]) n[REZEPT[f]] = q[REZEPT[f]]; if (felder.includes('gart')) n.farben = q.farben; return giess(e, umrissVon(e), n, felder.includes('ab_rand') ? !W.ab_rand : !e.form, i); }
      const u = this.inhalt(W, k); if (!u) return e; if (e.fu?.a !== u.a) return e; const o = { ...e.fu }; for (const f of felder) if (f in u) o[f] = u[f]; return { ...e, fu: o };
    };
    this.eigen(() => S.edit('Füllung ändern', (e) => ((sel ? S.sel.has(e.id) : e.id === id) ? neu(e, [1, 0, 0, 1, 0, 0]) : e), key && key + (sel ? 'auswahl' : id)));
  }
  /** Auswahl als Motiv merken. Was erst gerechnet werden muss (Acryl, Aquarell), wird dabei zum Bild */
  async motivAusAuswahl() {
    const S = app.store, els = S.selected(); if (!els.length) { app.toast('Wähle zuerst aus, was die Fläche füllen soll.'); return; } let n = 0; for (const e of els) for (const _ of leaves(e)) n++; if (n > MOTIVTEILE) { app.toast(`Ein Motiv darf höchstens ${MOTIVTEILE} Elemente haben.`); return; }
    const z = app.view.cam.z, b = boxOfAll(els), B = [(b[2] - b[0]) * z, (b[3] - b[1]) * z].map((v) => clamp(v, 0.5, 1e7)), T = [z, 0, 0, z, -b[0] * z, -b[1] * z], assets = {}; let c;
    if (els.some(nasse)) {
      const k = Math.min(3, 1600 / Math.max(...B)), plan = { w: Math.max(1, Math.round(B[0] * k)), h: Math.max(1, Math.round(B[1] * k)), S: mul([k, 0, 0, k, 0, 0], T), z, d: k, mass: 1 }, id = uid(), fertig = this.meldung('Motiv wird vorbereitet');
      try { const bild = await maleGanz(app, plan, [{ ...S.layer, v: true, o: 1, b: 'normal', items: els }], { bg: false }); assets[id] = { src: bild.toDataURL('image/png'), w: plan.w, h: plan.h }; app.assets.set(id, bild); } finally { fertig(); } c = [{ id: uid(), t: 'i', a: id, w: B[0], h: B[1], m: [1, 0, 0, 1, 0, 0] }];
    } else { c = els.map((e) => reId({ ...e, m: mul(T, e.m) })); for (const e of c) for (const [x] of leaves(e)) if (x.t === 'i') assets[x.a] = S.doc.assets[x.a]; }
    this.motivBild = { c, b: B, assets }; Object.assign(S.doc.assets, assets); Object.assign(this.P, { inhalt: 'motiv', mg: Math.round(clamp(B[0], 4, 160)) }); this.letzte = null; app.set('fuellen', this.P); app.set('tool', 'fuellen'); app.toast('Motiv übernommen. Tippe in die Fläche, die es füllen soll.');
  }

  // ---------- Füllen ----------
  /** Antippen bei (x, y) der Ansicht. Mehrere Tipps nacheinander werden der Reihe nach ausgeführt */
  tippe(x, y) {
    const L = app.store.layer, { cam, W, H } = app.view; if (L.lock || !L.v) { app.toast(L.lock ? 'Diese Ebene ist gesperrt.' : 'Diese Ebene ist ausgeblendet.'); return; }
    if (this.P.inhalt === 'motiv' && !this.motiv) { app.toast('Es gibt noch kein Motiv. Wähle Elemente aus und tippe dann auf „Auswahl als Motiv nehmen“.', ['Auswählen', () => { app.set('tool', 'auswahl'); app.run('fuelltafel'); }]); return; }
    const auf = { x, y, W, H, cam: { ...cam }, V: app.view.matrix(), ebene: L.id, doc: app.store.doc, farbe: app.prefs.color, o: app.prefs.opacity, P: structuredClone(this.P) }; this.zahl++;
    this.reihe = this.reihe.then(() => this.fuelle(auf)).catch((e) => { if (!abgebrochen(e)) app.cmd.fail(e); }).finally(() => { this.zahl--; });
  }
  /** Oberstes Element der Ebene, das bei (x, y) etwas zeichnet: sein Platz oder −1. Geprüft wird am Bild, denn ein Text oder ein durchsichtiges Bild hat meist nur Leere an der Stelle */
  unter(items, auf, x, y) {
    const c = (probe ||= Object.assign(document.createElement('canvas'), { width: 3, height: 3 }).getContext('2d', { willReadFrequently: true })), S = auf.V.slice(); S[4] -= x - 1.5; S[5] -= y - 1.5; const env = { ...app.view.env({ probe: true, leer: true }), w: 3, h: 3, dpr: 1 }, r = [0, 0, 3, 3];
    for (let i = items.length - 1; i >= 0; i--) { if (!zuSehen(items[i], S, r) || !hits(boxOf(S, worldBox(items[i])), r)) continue; const e = flach(items[i]); c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; c.clearRect(0, 0, 3, 3); drawEl(c, e, S, env); if (c.getImageData(1, 1, 1, 1).data[3] > 24) return i; } return -1;
  }
  /**
   * Oberstes Element, das in der gefundenen Fläche etwas zeichnet (Platz oder −1): Darüber gehört die Füllung, sonst verdeckte es sie. Was nur ihren Rand bildet, bleibt oben.
   * Gezeichnet wird immer die Hälfte der verbliebenen Elemente, das sind auch bei Tausenden nur wenige kleine Bilder.
   */
  async oberstes(items, auf, r) {
    const i = this.unter(items, auf, ...r.saat), K = r.kern; if (!K) return i; const F = 1 / K.schritt, S = mul([F, 0, 0, F, -K.x * F, -K.y * F], auf.V), rand = [0, 0, K.w, K.h], kommt = [], nass = [];
    for (let j = i + 1; j < items.length; j++) if (zuSehen(items[j], S, rand) && hits(boxOf(S, worldBox(items[j])), rand)) (nasse(flach(items[j])) ? nass : kommt).push(j);
    const x = Object.assign(document.createElement('canvas'), { width: K.w, height: K.h }).getContext('2d', { willReadFrequently: true }), env = { ...app.view.env({ probe: true, leer: true }), w: K.w, h: K.h, dpr: F };
    const trifft = (a, b) => { x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, K.w, K.h); for (let j = a; j < b; j++) drawEl(x, flach(items[kommt[j]]), S, env); const d = x.getImageData(0, 0, K.w, K.h).data; for (let j = 0; j < K.M.length; j++) if (K.M[j] && d[j * 4 + 3] > 40) return true; return false; };
    let a = 0, b = kommt.length, oben = i; if (b && trifft(0, b)) { while (b - a > 1) { await new Promise((ok) => setTimeout(ok)); const m = (a + b) >> 1; if (trifft(m, b)) a = m; else b = m; } oben = kommt[a]; }
    // Nasses rechnet erst für die Ansicht; hier genügt der Umriss
    const T = inv(auf.V), alle = []; for (let j = 0; j < K.M.length; j++) if (K.M[j]) alle.push(j); const st = Math.max(1, Math.floor(alle.length / 60)); for (let n = nass.length - 1; n >= 0 && nass[n] > oben; n--) for (let j = st >> 1; j < alle.length; j += st) if (hitEl(items[nass[n]], ...apply(T, K.x + ((alle[j] % K.w) + 0.5) * K.schritt, K.y + (Math.floor(alle[j] / K.w) + 0.5) * K.schritt), 0.5 / auf.cam.z)) { oben = nass[n]; break; }
    return oben;
  }
  async fuelle(auf) {
    const S = app.store, da = () => S.doc === auf.doc && S.layers.find((l) => l.id === auf.ebene); let L = da(); if (!L) return; const r = await this.suche(auf, S.layers, { ...auf.P, ...(auf.P.inhalt === 'umgebung' && { alle: false }) }); if (!(L = da()) || L.lock || !L.v) return;
    if (r.leer) { app.toast({ linien: 'Hier ist alles schon bemalt. Für gemalte Flächen passt die Grenze „Farbe“ oder „Kanten“.', kanten: 'Hier ist es überall unruhig. Ein höherer Schwellwert hilft.', farbe: 'Hier lässt sich keine Fläche finden.' }[auf.P.grenze]); return; }
    if (auf.P.inhalt === 'umgebung') { if (r.offen) app.toast('Diese Stelle ist nach außen offen. Umfahre stattdessen, was gefüllt werden soll.'); else await this.umgebe(auf, r.subs); return; }
    const vor = L.items, platz = await this.oberstes(vor, auf, r); if (!(L = da()) || L.lock || !L.v) return; const m = this.lage(auf), i = L.items.indexOf(vor[platz]), alt = L.items[i], A = auf.P.inhalt === 'acryl'; auf.P.nr = this.P.nr = 1 + Math.floor(Math.random() * 999999); app.save(); const fu = A || this.inhalt(auf.P, 1); if (!fu) return;
    let el = A ? giess({ id: uid(), t: 'a', m, ops: [], mi: app.prefs.acryl.mi, kr: app.prefs.acryl.kr }, r.subs, this.rezept(auf.P, auf.farbe), !auf.P.ab_rand) : { id: uid(), t: 'p', m, subs: r.subs, f: auf.farbe, k: null, s: 0, fu }; if (auf.o < 1) el.o = auf.o;
    // Dieselbe Fläche noch einmal gefüllt: neu einfärben statt stapeln, sonst schimmert die alte Farbe am Rand hervor
    const M = alt && (alt.t === 'p' ? alt.fu && mass(alt, auf.V) : istGuss(alt) && mass({ t: 'p', m: alt.m, subs: umrissVon(alt) }, auf.V)), gleiche = M && M.b.every((v, j) => Math.abs(v - r.box[j]) < 4) && Math.abs(M.a - r.flaeche) < r.umfang * 2.5 + r.flaeche * 0.01; if (gleiche) el = { ...el, id: alt.id };
    const items = L.items.slice(); items.splice(gleiche ? i : i + 1, gleiche ? 1 : 0, el); this.eigen(() => S.commit('Füllen', { layers: S.layers.map((l) => (l === L ? { ...l, items } : l)) })); S.merke(el.id); this.letzte = { id: el.id, m, auf, offen: r.offen };
    if (r.offen && !auf.P.alle) this.sagOffen(auf.P);
  }
  // ---------- Umgebung fortsetzen ----------
  /** Ein Zug um die Stelle, Punkte in Bildschirmpunkten der Ansicht */
  umfahre(pts) {
    const L = app.store.layer, { cam, W, H } = app.view; if (L.lock || !L.v) { app.toast(L.lock ? 'Diese Ebene ist gesperrt.' : 'Diese Ebene ist ausgeblendet.'); return; }
    const [x, y] = pts, p = rdp2(pts, 0.6), c = [p[0] - x, p[1] - y]; for (let i = 2; i < p.length; i += 2) c.push(...c.slice(-2), p[i] - x, p[i + 1] - y, p[i] - x, p[i + 1] - y); if (c.length < 14) return; c.push(...c.slice(-2), c[0], c[1], c[0], c[1]);
    const auf = { x, y, W, H, cam: { ...cam }, ebene: L.id, doc: app.store.doc, farbe: app.prefs.color, P: structuredClone(this.P) }; this.zahl++; this.reihe = this.reihe.then(() => this.umgebe(auf, [{ c: c.map(rund3), z: true }], true)).catch((e) => { app.cmd.fail(e); }).finally(() => { this.zahl--; });
  }
  /** Setzt fort, was rings um den Umriss liegt. frei: selbst umfahren, dann darf Inneres ersetzt werden. alt: voriges Ergebnis (this.um), das eine andere Lösung ablöst */
  async umgebe(auf, subs, frei = false, nr = 0, alt = null) {
    const S = app.store, da = () => S.doc === auf.doc && S.layers.find((l) => l.id === auf.ebene); let L = da(); if (!L) return; const m = this.lage(auf), T = inv(m), B = ringe(subs).b, { P } = auf, weg = new Set();
    // Ausgangslage: ohne das, was die vorige Lösung ergänzt oder geändert hat
    const vorher = (l) => (!alt ? l.items : l.items.filter((e) => !alt.neu.includes(e.id)).map((e) => alt.ersatz.get(e) || e));
    if (frei && P.umraum && !alt) for (const e of L.items) { const b = boxOf(T, worldBox(e)); if (b[0] >= B[0] && b[1] >= B[1] && b[2] <= B[2] && b[3] <= B[3] && innen(e, T, subs)) weg.add(e.id); }
    const quelle = S.layers.filter((l) => visible(l) && (P.quelle !== 'ebene' || l.id === L.id)), alle = quelle.flatMap((l) => vorher(l).filter((e) => !weg.has(e.id)).map((el) => ({ el, frei: !l.lock }))), items = alle.map((e) => e.el), fertig = this.meldung('Umgebung wird fortgesetzt'), entfernt = alt ? alt.entfernt : weg.size > 0; let r, farbe;
    try { const { ergaenze } = await import('./umgebung.js'); r = await ergaenze(items, { m, subs }, { art: P.umart, nr, male: (l, M, w, h) => { const x = Object.assign(document.createElement('canvas'), { width: w, height: h }).getContext('2d', { willReadFrequently: true }), env = { w, h, dpr: 1, assets: (id) => app.image(id), dark: false, leer: true }; for (const e of l) drawEl(x, e, M, env); return x.getImageData(0, 0, w, h); } });
      farbe = await this.farbe(alle, { m, subs }, P.umart, !frei, r.leer && !entfernt && (!frei || P.umraum)); } finally { fertig(); }
    if (!(L = da()) || L.lock || !L.v || (alt && this.umLetzte !== alt)) return; const mehr = farbe.map((l) => l[nr % l.length]);
    if (r.leer && !mehr.length) { if (weg.size) this.eigen(() => S.commit('Inhalt entfernen', { layers: S.layers.map((q) => (q === L ? { ...q, items: L.items.filter((e) => !weg.has(e.id)) } : q)) })); else app.toast(r.leer); return; }
    const neu = [], ersatz = new Map(), ebenen = new Map(S.layers.map((l) => [l, vorher(l).filter((e) => l !== L || !weg.has(e.id))]));
    // Farbe zuerst: Sie ändert vorhandene Elemente oder liegt gleich über dem obersten Guss in der Lücke
    for (const { tausch, neu: stuecke } of mehr) {
      if (tausch) for (const [l, it] of ebenen) if (!l.lock) ebenen.set(l, it.map((e) => { const n = tausche(e, tausch); if (n !== e) ersatz.set(n, ersatz.get(e) || e); return n; }));
      if (stuecke) { let ziel = L, platz = -1; for (const [l, it] of ebenen) if (quelle.includes(l) && !l.lock) it.forEach((e, i) => { if (hatGuss(e) && hits(boxOf(T, worldBox(e)), B)) { ziel = l; platz = i; } }); const it = ebenen.get(ziel).slice(), l = stuecke.map((e) => ({ ...e, id: uid(), m: mul(m, e.m) })); it.splice(platz < 0 ? it.length : platz + 1, 0, ...l); ebenen.set(ziel, it); neu.push(...l.map((e) => e.id)); }
    }
    if (!r.leer) {
      const teile = r.teile.length && { id: uid(), t: 'p', m: [1, 0, 0, 1, 0, 0], subs, f: farbeVon(r.teile) || auf.farbe, k: null, s: 0, fu: { a: 'umgebung', c: r.teile } }, c = [...(teile ? [teile] : []), ...r.ganz];
      if (c.length) { const id = uid(), el = c.length === 1 ? { ...c[0], id, m: mul(m, c[0].m) } : { id, t: 'g', m, c }, it = ebenen.get(L).slice(), i = r.unter ? it.findIndex((e) => e.id === r.unter) : -1; it.splice(i < 0 ? it.length : i, 0, el); ebenen.set(L, it); neu.push(id); }
    } if (!neu.length && !ersatz.size) return;
    const key = alt?.key || 'umgebung' + uid(); this.eigen(() => S.commit('Umgebung fortsetzen', { layers: S.layers.map((q) => ({ ...q, items: ebenen.get(q) })) }, key)); S.merke(neu.at(-1) || [...ersatz.keys()].at(-1).id); this.letzte = null;
    this.um = { key, auf, subs, frei, nr, neu, ersatz, entfernt, zahl: Math.max(r.leer ? 1 : r.varianten, ...farbe.map((l) => l.length)), art: r.leer ? mehr[0].art : r.art }; app.dispatchEvent(new CustomEvent('pref', { detail: 'fuellen' }));
  }
  /** Lösungen für Aquarell und Acryl, je Art eine Liste. ersetzen: Fehlt nirgends etwas, wird ausgetauscht, was in der Stelle liegt */
  async farbe(alle, gebiet, art, getippt, ersetzen) {
    const arten = [istWasser, istAcryl].filter((f) => alle.some(({ el }) => hat(el, f))), o = []; if (!arten.length) return o;
    const male = async (l, M, w, h) => { const { farbbild } = await import('./druck.js'); return farbbild(app, l, M, w, h); };
    for (const tauschen of ersetzen ? [false, true] : [false]) for (const f of tauschen ? arten.slice().reverse() : arten) { if (tauschen && o.length) break; const l = await flickeFarbe(alle, gebiet, f, { male, getippt, ersetzen: tauschen }), passt = l.filter((x) => x.art === art); if (l.length) o.push(passt.length ? passt : l); } return o;
  }
  /** Zuletzt Fortgesetztes, solange es noch unverändert da ist */
  get umLetzte() { const u = this.um; if (!u || app.store.doc !== u.auf.doc) return null; const da = new Set(), ids = new Set(); for (const l of app.store.layers) for (const e of l.items) { da.add(e); ids.add(e.id); } return u.neu.every((id) => ids.has(id)) && [...u.ersatz.keys()].every((e) => da.has(e)) ? u : null; }
  /** Andere Lösung für die zuletzt gefüllte Stelle. art: neue Art, sonst die nächste Variante */
  variante(art = null) { const u = this.umLetzte; if (!u) return; if (art) u.auf.P.umart = art; const nr = art ? 0 : (u.nr + 1) % u.zahl; this.zahl++; this.reihe = this.reihe.then(() => this.umgebe(u.auf, u.subs, u.frei, nr, u)).catch((e) => { app.cmd.fail(e); }).finally(() => { this.zahl--; }); }

  eigen(f) { this.selbst = true; try { f(); } finally { this.selbst = false; } }
  sagOffen(P) {
    const l = P.luecke, n = l < 8 ? 8 : l < 20 ? 20 : 40; app.toast('Die Fläche ist nach außen offen und reicht bis zum Rand der Zeichnung.', l < 40 ? ['Lücken schließen', () => { this.P.luecke = n; app.set('fuellen', this.P); this.regle('luecke', true); }] : undefined);
  }
  /** Lage des Elements: eine Einheit ist ein Bildschirmpunkt beim Tippen, Ursprung der Tipp. So bleibt es auch bei tiefem Zoom genau */
  lage({ cam: { x, y, z }, W, H, x: sx, y: sy }) { return [1 / z, 0, 0, 1 / z, x + (sx - W / 2) / z, y + (sy - H / 2) / z]; }

  // ---------- Nachregeln ----------
  /** Ein Regler für die Grenze hat sich geändert: die letzte Füllung neu suchen. Zwischenstände, die nicht nachkommen, entfallen */
  regle(key, immer = false) { if (!this.letzte || (!this.P.mit && !immer)) return; this.offen = { key }; if (!this.regelt) { this.regelt = true; this.zahl++; this.reihe = this.reihe.then(() => this.neu()).catch((e) => { if (!abgebrochen(e)) app.cmd.fail(e); }).finally(() => { this.regelt = false; this.zahl--; }); } }
  async neu() {
    const S = app.store; while (this.offen) {
      const { key } = this.offen, l = this.letzte; this.offen = null; const el = l && S.layers.flatMap((q) => q.items).find((e) => e.id === l.id); if (!el || el.m.some((v, i) => v !== l.m[i])) return; const P = structuredClone(this.P), stand = this.stand, basis = ohne(S.layers, l.id), r = await this.suche(l.auf, basis, P); if (stand !== this.stand || this.letzte !== l) return;
      if (r.leer) continue; const vor = basis[S.layers.findIndex((q) => q.items.includes(el))]?.items; if (!vor) continue; const i = await this.oberstes(vor, l.auf, r); if (stand !== this.stand || this.letzte !== l) return;
      this.eigen(() => S.commit('Füllung ändern', { layers: S.layers.map((q) => { const e = q.items.find((x) => x.id === l.id); if (!e || q.lock || !q.v) return q; const items = vor.slice(); items.splice(i + 1, 0, istGuss(e) ? giess(e, r.subs, e.ops[rezeptIn(e)][1], !e.form) : { ...e, subs: r.subs }); return { ...q, items }; }) }, 'fuell' + key + l.id)); if (r.offen && !l.offen && !P.alle) this.sagOffen(P); l.offen = r.offen;
    }
  }

  // ---------- Suchen ----------
  /** Kleine Anzeige, wenn es spürbar dauert. Ergebnis: Funktion, die sie wegräumt */
  meldung(text) { let box = null; const t = setTimeout(() => { box = h('div', { id: 'sucht', role: 'status' }, h('span', {}, text + ' …'), h('progress', { 'aria-label': text })); document.getElementById('ui').append(box); }, 450); return () => { clearTimeout(t); box?.remove(); }; }
  async suche(auf, layers, P) { const fertig = this.meldung('Fläche wird gesucht'); try { try { return await this.sucheIn(auf, layers, P); } catch (e) { if (!e.nochmal) throw e; this.bild = null; return await this.sucheIn(auf, layers, P); } } finally { fertig(); ruhe = setTimeout(() => { if (wartet.size) return; werker?.terminate(); werker = hier = null; this.bild = null; }, 45000); } }
  /**
   * Sucht erst im Sichtbaren, dann in immer größeren Ausschnitten bis zur ganzen Zeichnung. Maße in Bildschirmpunkten ab der linken oberen Ecke der Ansicht beim Tippen.
   * Ergebnis: {subs in den Maßen des Elements, offen, saat, box, flaeche, umfang} oder {leer}
   */
  async sucheIn(auf, layers, P) {
    const { V, W, H } = auf, linien = P.grenze === 'linien', aktiv = layers.find((l) => l.id === auf.ebene), nur = P.quelle === 'ebene', i = aktiv ? this.unter(aktiv.items, auf, auf.x, auf.y) : -1;
    // Wer mit der Grenze „Linien“ in eine vorhandene Füllung tippt, will die Fläche zwischen den Linien, nicht deren Farbe
    const nurLinien = linien && i >= 0 && istFuellung(aktiv.items[i]), quelle = nur ? layers.filter((l) => l.id === auf.ebene) : layers, sicht = [0, 0, W, H];
    const rampe = i >= 0 || (!nur && layers.slice(0, layers.indexOf(aktiv)).some(visible)), d = docBox(quelle), ganz = isEmpty(d) ? sicht : union(sicht, grow(boxOf(V, d), 12)).map((v, k) => (k < 2 ? Math.floor(v) : Math.ceil(v))), nass = quelle.some((l) => visible(l) && l.items.some((e) => nasse(flach(e))));
    const zeigt = () => app.view.W === W && app.view.H === H && ['x', 'y', 'z'].every((k) => app.view.cam[k] === auf.cam[k]) && !rechnet(), dpr = app.view.dpr, fein = nass ? dpr : Math.max(2, dpr);
    const bild = (R) => { const F = (R[2] - R[0]) * (R[3] - R[1]), eins = R.every((v, k) => v === sicht[k]); return { R, q: Math.min(fein, Math.sqrt((eins ? SICHT : nass ? NASS : GANZ) / F), 16000 / Math.max(R[2] - R[0], R[3] - R[1])) }; };
    const stufe = (k) => (k ? bild([0, 1, 2, 3].map((e) => { const m = e & 1 ? H / 2 : W / 2, v = m + (e < 2 ? -m : m) * 3 ** k; return e < 2 ? Math.max(ganz[e], Math.floor(v)) : Math.min(ganz[e], Math.ceil(v)); })) : bild(sicht));
    const such = async ({ R, q }) => {
      let neu = null; const b = this.bild; if (!b || b.q !== q || b.nurLinien !== nurLinien || b.R.some((v, k) => v !== R[k]) || !gleich(b.layers, quelle) || b.V !== V) {
        this.bild = null; const w = Math.max(1, Math.round((R[2] - R[0]) * q)), hh = Math.max(1, Math.round((R[3] - R[1]) * q)), plan = { w, h: hh, S: mul([q, 0, 0, q, -R[0] * q, -R[1] * q], V), z: auf.cam.z, d: q, mass: 1 };
        neu = await maleGanz(app, plan, quelle.map((l) => ({ ...l, items: l.items.map(nurLinien ? ohneFuellung : flach).filter(Boolean) })), { bg: false, wieda: nass && R.every((v, k) => v === sicht[k]) && zeigt() });
      }
      const r = await frage(neu, hexToRgb(app.store.doc.paper.c), { grenze: P.grenze, schwelle: P.schwelle[P.grenze] / 100, saat: [(auf.x - R[0]) * q, (auf.y - R[1]) * q], q, luecke: P.luecke, rand: P.rand, alle: P.alle && P.grenze === 'farbe', rampe, fest: R.map((v, k) => (k < 2 ? v <= ganz[k] : v >= ganz[k])), weiter: 0.25 * Math.max(W, H) * q });
      this.bild = { R, q, V, nurLinien, layers: quelle }; return r;
    };
    let g = auf.wahl?.V === V && !P.alle ? auf.wahl : null, k = g?.k || 0, r; if (P.alle && P.grenze === 'farbe') while (!stufe(k).R.every((v, e) => v === ganz[e])) k++;
    for (g ||= { ...stufe(k), k }; ; g = { ...stufe(k), k }) { r = await such(g); if (r.leer) return r; if (!r.fehlt) break; if (!g.eng) k++; }
    // Die ganze Zeichnung war nur grob zu sehen, die Fläche ist aber klein: noch einmal genau
    if (!r.an.some(Boolean) && g.q < fein * 0.7 && !g.eng) { const e = grow(r.box.map((v, j) => v / g.q + g.R[j & 1]), 12).map((v, j) => (j < 2 ? Math.max(ganz[j], Math.floor(v)) : Math.min(ganz[j], Math.ceil(v)))), n = bild(union(e, [auf.x - 2, auf.y - 2, auf.x + 2, auf.y + 2])); if (n.q > g.q * 1.4) { const s = await such(n); if (!s.leer && !s.fehlt) { r = s; g = { ...n, k, eng: true }; } } }
    auf.wahl = { ...g, V }; const { R, q } = g, X = R[0] - auf.x, Y = R[1] - auf.y, rund = (v) => Math.round(v * 1000) / 1000; for (const s of r.subs) for (let j = 0; j < s.c.length; j += 2) { s.c[j] = rund(s.c[j] / q + X); s.c[j + 1] = rund(s.c[j + 1] / q + Y); }
    if (!r.subs.length) return { leer: true }; return { subs: r.subs, offen: r.an.some(Boolean), saat: [r.saat[0] / q + R[0], r.saat[1] / q + R[1]], box: r.box.map((v, j) => v / q + R[j & 1]), flaeche: r.zahl / q / q, umfang: r.umfang / q, kern: r.kern && { ...r.kern, x: r.kern.x / q + R[0], y: r.kern.y / q + R[1], schritt: r.kern.k / q } };
  }
}
/** Farbe auf ein Element übertragen, auch in Gruppen und auf das Motiv einer Fläche */
export const faerbe = (e, c) => mapLeaves(e, (x) => (istGuss(x) ? { ...x, ops: x.ops.map((o) => (o[0] === 7 ? [7, { ...o[1], farben: [c, ...o[1].farben.slice(1)] }] : o)) } : x.t === 's' ? { ...x, c, c2: undefined } : x.t === 't' ? { ...x, c } : x.t === 'p' || x.t === 'f' ? { ...x, ...(x.k ? { k: c } : {}), ...(x.f ? { f: c } : {}), ...(x.fu?.c ? { fu: { ...x.fu, c: x.fu.c.map((y) => faerbe(y, c)) } } : {}) } : x));
