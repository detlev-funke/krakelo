// Verlauf eines Scribbles für Rückgängig und Wiederholen, ohne Obergrenze und mitgespeichert.
// Ein Schritt wird als Unterschied in beide Richtungen abgelegt: v stellt den Stand davor her, z den danach. Beide verweisen nur über
// die Lage (Ebene, Platz) auf den Stand, von dem aus es losgeht, denn Kennungen sind nach dem Laden neu.
// Geladene Schritte bleiben Text, bis man zu ihnen zurückgeht. Erst dann werden sie gelesen und wie jede fremde Datei geprüft.
import { uid } from './geom.js';
import { leser, packer, stringify } from './format.js';

/** So viele Stände bleiben auf jeder Seite ausgepackt, damit Rückgängig sofort und mit fertig gerechneten Farben da ist */
const GANZ = 100, MENGE = 2e6;
const gleich = (a, b) => a === b || (Array.isArray(a) && Array.isArray(b) && JSON.stringify(a) === JSON.stringify(b));
const EBENE = ['n', 'v', 'o', 'lock', 'b'], form = (e) => e.p || e.subs || e.ops || null;

/** Unterschied, der aus dem Stand von den Stand nach macht. Stand: {layers, paper, active} */
export function unterschied(von, nach) {
  const geo = [], idx = new Map(), pack = packer((a) => { let i = idx.get(a); if (i == null) { i = geo.length; idx.set(a, i); geo.push(a); } return i; });
  const r = { a: nach.layers.findIndex((l) => l.id === nach.active), z: von.layers.map((l) => l.items.length) }; if (nach.paper !== von.paper) r.p = nach.paper; if (nach.layers === von.layers) return r;
  // Vorn und hinten Gleiches zählt nur, alles Übrige wird unter den geänderten Elementen gesucht
  const wo = new Map(von.layers.map((l, i) => [l.id, i])), teile = nach.layers.map((l) => { const i = wo.get(l.id); if (i == null) return null; const A = von.layers[i].items, B = l.items; let a = 0, n = 0; if (A !== B) { const m = Math.min(A.length, B.length); while (a < m && A[a] === B[a]) a++; while (n < m - a && A[A.length - 1 - n] === B[B.length - 1 - n]) n++; } else a = A.length; return { i, a, n }; });
  let such = null; const finde = (e) => {
    if (!such) {
      such = new Map(); const rein = (x, w) => { for (const k of [form(x), x.id, x]) if (k) such.set(k, [x, w]); if (x.t === 'g') x.c.forEach((c, i) => rein(c, [...w, i])); }, da = new Map(teile.filter(Boolean).map((t) => [t.i, t]));
      von.layers.forEach((l, i) => { const t = da.get(i); for (let j = t ? t.a : 0; j < l.items.length - (t ? t.n : 0); j++) rein(l.items[j], [i, j]); });
    }
    return such.get(e) || such.get(e.id) || such.get(form(e));
  };
  const lauf = (o, w, i, n) => { if (!n) return; const l = o.at(-1); if (l?.[0] === 0 && l[2] + l[3] === i && l[1].length === w.length && l[1].every((v, k) => v === w[k])) l[3] += n; else o.push([0, w, i, n]); };
  const liste = (els, o = []) => { for (const e of els) { const f = finde(e); if (f?.[0] === e) lauf(o, f[1].slice(0, -1), f[1].at(-1), 1); else if (f && f[0].t === e.t) o.push([1, f[1], anders(f[0], e)]); else if (e.t === 'g') { const { c, id, ...x } = e; o.push([3, x, liste(c)]); } else o.push([2, pack(e)]); } return o; };
  const anders = (a, b) => {
    const d = {}; if (a.id !== b.id) d.n = 1;
    for (const [k, v] of Object.entries(b)) {
      if (k === 'id' || v === undefined || a[k] === v) continue; if (k === 'c' && b.t === 'g') { d.c = liste(v); continue; }
      const u = a[k]; if ((k === 'ops' || k === 'weg' || k === 'rad') && Array.isArray(u)) { const m = Math.min(u.length, v.length); let p = 0, q = 0; while (p < m && gleich(u[p], v[p])) p++; while (q < m - p && gleich(u[u.length - 1 - q], v[v.length - 1 - q])) q++; (d.o ||= {})[k] = [p, u.length - p - q, v.slice(p, v.length - q)]; continue; }
      (d.s ||= {})[k] = pack.feld(b, k, v);
    }
    const w = Object.keys(a).filter((k) => a[k] !== undefined && b[k] === undefined); if (w.length) d.w = w; return d;
  };
  r.l = nach.layers.map((l, k) => {
    const t = teile[k], A = t && von.layers[t.i], x = {}; for (const e of EBENE) if (!A || A[e] !== l[e]) x[e] = l[e];
    if (!t) return [-1, x, liste(l.items)]; if (A.items === l.items) return [t.i, x, 0];
    const o = []; lauf(o, [t.i], 0, t.a); liste(l.items.slice(t.a, l.items.length - t.n), o); lauf(o, [t.i], A.items.length - t.n, t.n); return [t.i, x, o];
  });
  if (geo.length) r.g = geo; return r;
}

/** Wendet einen gelesenen Unterschied an. Passt er nicht zum Stand oder ist er beschädigt, gibt es einen Fehler. */
export function wende(von, r, assets) {
  const schlecht = () => { throw new Error('Dieser Schritt im Verlauf ist beschädigt.'); }, L = von.layers, zahl = (v, max) => (Number.isInteger(v) && v >= 0 && v <= max ? v : schlecht());
  if (!r || !Array.isArray(r.z) || r.z.length !== L.length || L.some((l, i) => l.items.length !== r.z[i])) schlecht();
  const R = leser(r.g, assets), kinder = (w) => { if (!Array.isArray(w) || !w.length) schlecht(); let a = L[zahl(w[0], L.length - 1)].items; for (const i of w.slice(1)) a = a[i]?.t === 'g' ? a[i].c : schlecht(); return a; }, knoten = (w) => (Array.isArray(w) && kinder(w.slice(0, -1))[w.at(-1)]) || schlecht();
  let menge = 0; const rein = (e, id) => { const n = R.el(e) || schlecht(); if (id) n.id = id; return n; };
  const liste = (o) => {
    if (!Array.isArray(o)) schlecht(); const aus = [];
    for (const q of o) {
      if (!Array.isArray(q)) schlecht();
      if (q[0] === 0) { const a = kinder(q[1]), i = zahl(q[2], a.length), n = zahl(q[3], a.length - i); if ((menge += n) > MENGE) schlecht(); for (let k = i; k < i + n; k++) aus.push(a[k]); }
      else if (q[0] === 1) {
        const a = knoten(q[1]), d = q[2] || schlecht(), e = { ...a, ...d.s, t: a.t }; for (const k of Array.isArray(d.w) ? d.w : []) delete e[k];
        for (const [k, s] of Object.entries(d.o || {})) { const u = Array.isArray(a[k]) && Array.isArray(s?.[2]) ? a[k] : schlecht(), i = zahl(s[0], u.length), n = zahl(s[1], u.length - i); e[k] = u.slice(0, i).concat(s[2], u.slice(i + n)); }
        if (d.c) e.c = liste(d.c); aus.push(rein(e, !d.n && a.id));
      } else if (q[0] === 2) aus.push(rein(q[1])); else if (q[0] === 3) aus.push(rein({ ...q[1], t: 'g', c: liste(q[2]) })); else schlecht();
    }
    return aus;
  };
  const layers = r.l == null ? L : (Array.isArray(r.l) && r.l.length ? r.l : schlecht()).map((q, i) => { if (!Array.isArray(q)) schlecht(); const A = q[0] === -1 ? null : L[zahl(q[0], L.length - 1)], e = R.ebene({ ...A, ...q[1] }, i, q[2] === 0 && A ? A.items : liste(q[2])); e.id = A ? A.id : uid(); return e; });
  if (new Set(layers.map((l) => l.id)).size < layers.length) schlecht();
  return { layers, paper: r.p ? R.papier(r.p) : von.paper, active: layers[r.a]?.id };
}

const JA = '{"y":', fremd = (json, nr = -1) => ({ json, nr, fremd: true });
/** Schritt als Text, mitsamt den anderen Fassungen, die an ihm hängen */
const text = (s) => (s.zweige?.length ? `${JA}[${s.zweige.map((z) => `[${z.map(text).join(',')}]`).join(',')}],${s.json.slice(1)}` : s.json);
/** Andere Fassungen, die am Stand nach diesem Schritt beginnen: Listen von Schritten */
export function zweige(s) {
  if (s.json?.startsWith(JA)) { const { y, ...r } = JSON.parse(s.json); s.json = JSON.stringify(r); s.zweige = (Array.isArray(y) ? y : []).filter((z) => Array.isArray(z) && z.length).map((z) => z.map((q) => fremd(JSON.stringify(q)))); }
  return s.zweige ||= [];
}
/** Name und Zeit eines Schritts, ohne ihn ganz zu lesen */
export function kopf(s) {
  if (s.fremd && s.label == null) { zweige(s); const m = /^\{"n":("(?:[^"\\]|\\.)*"),"t":(\d+)/.exec(s.json); let n, t; if (m) { n = JSON.parse(m[1]); t = +m[2]; } else { try { ({ n, t } = JSON.parse(s.json)); } catch { /* beschädigt */ } } s.label = String(n || 'Schritt').slice(0, 200); s.t = t > 0 && t < 8e15 ? t : 0; }
  return s;
}

/**
 * Verlauf eines Dokuments: zwei Stapel mit Ständen. Zu jedem gehört ein Schritt sch, der beim Hin und Her derselbe bleibt.
 * Wer zurückgeht und dann etwas anderes tut, verliert nichts: Die bisherige Fortsetzung hängt als andere Fassung am Stand, an dem sie begann.
 */
export class Verlauf {
  /** doc.verlauf: {pos, s: Schritte als Text, fest: so viele davon liegen schon in der Ablage}. s[0] ist der Anfang und nur für andere Fassungen da */
  constructor(doc) {
    const v = doc.verlauf; delete doc.verlauf; this.doc = doc; this.undo = []; this.redo = []; this.aktiv = null; this.aus = false; this.anfang = { json: '{"n":"Anfang"}', nr: -1 };
    if (v?.s.length) { const [a, ...s] = v.s.map((j, i) => fremd(j, i < (v.fest || 0) ? i : -1)), e = s.map((sch) => ({ sch })); this.anfang = a; this.undo = e.slice(0, v.pos); this.redo = e.slice(v.pos).reverse(); }
  }
  get stand() { return { layers: this.doc.layers, paper: this.doc.paper, active: this.aktiv }; }
  get pos() { return this.undo.length; }
  get zahl() { return this.undo.length + this.redo.length; }
  /** Schritt, der zum Stand i geführt hat; 0 ist der Anfang */
  bei(i) { return i ? (i <= this.pos ? this.undo[i - 1] : this.redo[this.zahl - i]).sch : this.anfang; }
  /** Nimmt die Fortsetzung vom Stapel, bereit zum Ablegen als andere Fassung */
  #fort() { this.packe(); const z = this.redo.map((e) => e.sch).reverse(); for (const s of z) s.nr = -1; this.redo.length = 0; return z; }
  neu(label, mehr) {
    if (this.redo.length) { const k = this.bei(this.pos); zweige(k).push(this.#fort()); k.nr = -1; }
    this.undo.push({ ...this.stand, sch: { label, t: Date.now(), json: null, nr: -1, ...mehr } });
  }
  /** Tauscht die Fortsetzung am jetzigen Stand gegen die andere Fassung k. Ergebnis: Zahl ihrer Schritte */
  wechsle(k) { const s = this.bei(this.pos), Z = zweige(s), z = Z[k]; if (!z) return 0; const alt = this.#fort(); Z.splice(k, 1, ...(alt.length ? [alt] : [])); s.nr = -1; this.redo.push(...z.map((sch) => ({ sch })).reverse()); return z.length; }
  /** Der letzte Schritt geht weiter, zum Beispiel am Regler */
  weiter() { const s = this.undo.at(-1)?.sch; if (s) { s.fl = s.json = null; s.nr = -1; } }
  /** Stand eines Eintrags; vor: rückgängig, sonst wiederholen */
  hol(e, vor) {
    const s = kopf(e.sch); if (e.layers && !s.fremd) return e; const j = JSON.parse(s.json);
    if (s.fremd) { if (typeof j.s === 'string') Object.assign(s, { s: j.s, vor: j.vor, nach: j.nach, fl: { v: j.v, z: j.z } }); s.fremd = false; } return e.layers ? e : Object.assign(e, wende(this.stand, vor ? j.v : j.z, this.doc.assets));
  }
  /** Eine Einstellung hatte vor dem Zurücknehmen einen anderen Wert als gemerkt */
  merke(s, k, w) { if (JSON.stringify(w) === JSON.stringify(s[k])) return; zweige(s); s[k] = w; s.json = null; s.nr = -1; }
  /** Packt neue Schritte und lässt ausgepackte Stände los, die weit weg sind. Ergebnis: alle Schritte der Reihe nach */
  packe() {
    const jetzt = this.stand;
    for (const [L, vor] of [[this.undo, true], [this.redo, false]]) {
      L.forEach((e, i) => {
        const s = e.sch; if (s.json) return; if (!s.fl) { const n = L[i + 1] || jetzt, [a, b] = vor ? [e, n] : [n, e]; s.fl = { v: unterschied(b, a), z: unterschied(a, b) }; }
        s.json = JSON.stringify({ n: s.label, t: s.t, ...(s.s && { s: s.s, vor: s.vor, nach: s.nach }), v: s.fl.v, z: s.fl.z }); if (!s.s) s.fl = 1;
      });
      this.lass(L);
    }
    return [this.anfang, ...this.undo.map((e) => e.sch), ...this.redo.map((e) => e.sch).reverse()];
  }
  lass(L) { for (let i = L.length - GANZ - 1; i >= 0 && L[i].layers && L[i].sch.json; i--) L[i] = { sch: L[i].sch }; }
  /** Alles für eine Datei */
  mit() { return { pos: this.pos, s: this.packe().map(text) }; }
  /** Was die Ablage noch nicht hat. Nach dem Schreiben fertig() aufrufen, erst dann gilt es als abgelegt. nurSehen: dazu kommt es nicht */
  offen(alles = false, nurSehen = false) {
    if (this.aus) return { pos: 0, n: 0, neu: [], alles: true, fertig() {} };
    const r = this.packe(), neu = []; r.forEach((s, i) => { if (!alles && s.nr === i) return; neu.push([i, text(s)]); if (!nurSehen) s.nr = -2 - i; });
    return { pos: this.pos, n: r.length, neu, alles, fertig() { r.forEach((s, i) => { if (s.nr === -2 - i) s.nr = i; }); } };
  }
}

/** Legt ein Dokument samt mitgebrachtem Verlauf ab, ohne es zu öffnen */
export const ablegen = (st, meta, { verlauf: v, ...doc }) => st.put(meta, stringify([doc], { bilder: !!v }), { verlauf: { pos: v?.pos || 0, n: v?.s.length || 0, neu: (v?.s || []).map((j, i) => [i, j]), alles: true } });
/** Abgelegtes mit Verlauf als Dokumente einer Datei */
export const fuerDatei = (r) => { const { docs } = JSON.parse(r.json); if (r.verlauf?.s.length) docs[0].verlauf = { pos: r.verlauf.pos, s: r.verlauf.s.map((j) => JSON.parse(j)) }; return docs; };
