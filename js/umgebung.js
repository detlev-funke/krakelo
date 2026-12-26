// Inhaltsbasiertes Füllen, nur mit Vektoren: Eine Lücke bekommt Elemente, die Muster, Linien und Farben ihrer Umgebung fortsetzen.
// „muster“ holt den Inhalt einer passenden Stelle nebenan, „linien“ verbindet, was am Rand der Lücke abreißt. Bilder entstehen nur zum Vergleichen.
// Gerechnet wird in den Maßen des Gebiets: Eine Einheit ist ein Bildschirmpunkt, der Ursprung liegt in der Nähe. So bleibt es bei jedem Zoom genau.
import { mul, inv, apply, scaleOf, uid, clamp, emptyBox, addPt, union, grow, hits, boxOf, isEmpty, inPoly, segDist } from './geom.js';
import { localBox, sichtBox, subsOf, strokeGeo, flatFill } from './scene.js';
import { brushOf } from './brushes.js';
import { sample, vectorize, rdp, lineCurves } from './vectorize.js';
import { hexToRgb, rgbToHex } from './color.js';
import { istNass } from './aquarell.js';
import { istMuster } from './muster.js';
import { weite } from './gebiet.js';
import { leaves, mapLeaves, reId } from './model.js';
import { MOTIVTEILE } from './format.js';

/** Größte Seite des groben und des feinen Vergleichsbilds, Zahl der Varianten, höchstens so viele Linienenden */
const GROB = 384, FEIN = 640, VARIANTEN = 6, ENDEN = 400;
/** Pause, sobald die Oberfläche lange genug gewartet hat */
export const atmer = () => { let t = performance.now(); return () => (performance.now() - t < 12 ? null : new Promise((ok) => setTimeout(() => { t = performance.now(); ok(); }))); };
const rund = (v) => Math.round(v * 1000) / 1000, breite = (b) => b[2] - b[0], hoehe = (b) => b[3] - b[1], laengste = (b) => Math.max(breite(b), hoehe(b));
const punkt = (c, i, t) => { const u = 1 - t, a = u * u * u, b = 3 * u * u * t, d = 3 * u * t * t, e = t * t * t; return [a * c[i] + b * c[i + 2] + d * c[i + 4] + e * c[i + 6], a * c[i + 1] + b * c[i + 3] + d * c[i + 5] + e * c[i + 7]]; };
const schiebe = (b, [x, y]) => [b[0] + x, b[1] + y, b[2] + x, b[3] + y];

// ---------- Gebiet ----------
/** Umriss als Vielecke, Innentest und Maße. lok(M): Welt -> Gebiet, ohne dass sich große Verschiebungen auslöschen */
export function flaeche({ m, subs }) {
  const zuege = []; for (const { c } of subs) {
    const p = [c[0], c[1]]; for (let i = 0; i + 7 < c.length; i += 6) { const l = Math.hypot(c[i + 2] - c[i], c[i + 3] - c[i + 1]) + Math.hypot(c[i + 4] - c[i + 2], c[i + 5] - c[i + 3]) + Math.hypot(c[i + 6] - c[i + 4], c[i + 7] - c[i + 5]), n = clamp(Math.ceil(l / 3), 1, 60); for (let k = 1; k <= n; k++) p.push(...punkt(c, i, k / n)); }
    const o = []; for (let i = 0; i < p.length; i += 2) if (!o.length || Math.hypot(p[i] - o.at(-2), p[i + 1] - o.at(-1)) > 1e-3) o.push(p[i], p[i + 1]); while (o.length > 4 && Math.hypot(o[0] - o.at(-2), o[1] - o.at(-1)) < 1e-3) o.length -= 2;
    let a = 0; for (let i = 0, j = o.length - 2; i < o.length; j = i, i += 2) a += o[j] * o[i + 1] - o[i] * o[j + 1]; if (Math.abs(a) > 4) zuege.push({ p: o, a: a / 2 });
  }
  const box = emptyBox(); for (const { p } of zuege) for (let i = 0; i < p.length; i += 2) addPt(box, p[i], p[i + 1]);
  const drin = (x, y) => { if (x < box[0] || x > box[2] || y < box[1] || y > box[3]) return false; let q = false; for (const { p } of zuege) if (inPoly(p, x, y)) q = !q; return q; };
  // Ein Zug, der in einem anderen liegt, ist ein Loch
  const innen = zuege.map((z, i) => zuege.reduce((n, y, j) => n + (i !== j && inPoly(y.p, z.p[0], z.p[1]) ? 1 : 0), 0) & 1); let A = 0; zuege.forEach((z, i) => { A += Math.abs(z.a) * (innen[i] ? -1 : 1); });
  const J = inv(m); return { m, box, drin, zuege, innen, A, gr: laengste(box), mx: (box[0] + box[2]) / 2, my: (box[1] + box[3]) / 2, mi: Math.sqrt(Math.max(A, 1)), J, lok: (M) => mul([J[0], J[1], J[2], J[3], 0, 0], [M[0], M[1], M[2], M[3], M[4] - m[4], M[5] - m[5]]) };
}
/** Gebiet als Maske aus Bildpunkten, ihre Mitte zählt. (x0, y0) linke obere Ecke, q Bildpunkte je Einheit */
export function maske(G, q, x0, y0, w, h) {
  const M = new Uint8Array(w * h); for (let y = 0; y < h; y++) {
    const Y = y0 + (y + 0.5) / q, s = []; for (const { p } of G.zuege) for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if ((p[i + 1] > Y) !== (p[j + 1] > Y)) s.push(p[i] + ((p[j] - p[i]) * (Y - p[i + 1])) / (p[j + 1] - p[i + 1])); s.sort((a, b) => a - b);
    for (let i = 0; i + 1 < s.length; i += 2) for (let x = Math.max(0, Math.ceil((s[i] - x0) * q - 0.5)); x < w && x + 0.5 < (s[i + 1] - x0) * q; x++) M[y * w + x] = 1;
  } return M;
}

// ---------- Elemente der Umgebung ----------
/** Ohne Bilder, Aquarell und Acryl: das Element selbst, eine Gruppe aus dem Rest oder null */
export function sauber(e) {
  if (e.t === 'i' || e.t === 'a' || istNass(e) || (e.t === 's' && brushOf(e.b).id === 'aqua')) return null;
  if (e.f && e.fu?.a === 'aqua') { if (!e.k) return null; const { fu, ...o } = e; return { ...o, f: null }; } if (e.t !== 'g') return e;
  const c = e.c.map(sauber).filter(Boolean); return !c.length ? null : c.length === e.c.length && c.every((x, i) => x === e.c[i]) ? e : { ...e, c };
}
const textBox = (e) => { const z = e.tx.split('\n'); return [0, 0, Math.max(...z.map((l) => l.length), 1) * e.s * 0.55, z.length * e.s * 1.3]; };
/** Rahmen in den Maßen des Elements, f: localBox oder sichtBox. Ohne Zeichenfläche (Tests) wird die Größe von Text geschätzt */
const kasten = (e, f) => { if (typeof document === 'undefined') { if (e.t === 't') return textBox(e); if (e.t === 'g') return e.c.reduce((b, c) => union(b, boxOf(c.m, kasten(c, f))), emptyBox()); } return f(e); };
const folge = (n) => Float64Array.from({ length: n + 1 }, (_, i) => i), eins = new Float32Array(128).fill(0.5);
/** Unterzug eines Pfads oder Ornaments so, wie sample() ihn erwartet */
const kurven = (s) => { const c = s.pts ? lineCurves(s.pts, 2, s.closed) : s.curves; return { curves: c, cum: folge(c.length / 8), press: eins }; };
/** Ein Teil der Zeichnung mit seiner Lage T im Gebiet. nr: Platz in der Zeichenfolge, haupt: Platz des Elements, zu dem er gehört. Geometrie entsteht erst, wenn sie gebraucht wird, und fein nur im Ausschnitt R */
class Teil {
  constructor(G, el, M, o, nr, haupt, R) { Object.assign(this, { G, el, M, o, nr, haupt, R }); this.T = G.lok(M); this.k = scaleOf(this.T); }
  get box() { return (this.b ||= boxOf(this.T, kasten(this.el, localBox))); }
  get kinder() { return (this.ki ||= this.el.c.map((c) => new Teil(this.G, c, mul(this.M, c.m), this.o * (c.o ?? 1), this.nr, this.haupt, this.R))); }
  /** Radierte Spuren in den Maßen des Gebiets */
  get rad() { return (this.ra ||= (this.el.rad || []).map(({ r, p, m }) => { const A = m ? mul(this.T, m) : this.T, q = [], b = emptyBox(), R = r * scaleOf(A); for (let i = 0; i < p.length; i += 2) { const v = apply(A, p[i], p[i + 1]); q.push(...v); addPt(b, ...v); } return { p: q, r: R, b: grow(b, R) }; })); }
  /** Ist der Ort radiert? rand: So weit daneben zählt die Spur auch noch */
  weg(x, y, rand = 0) { for (const { p, r: r0, b } of this.rad) { if (x < b[0] - rand || x > b[2] + rand || y < b[1] - rand || y > b[3] + rand) continue; const r = r0 + rand; if (p.length < 4) { if (Math.hypot(x - p[0], y - p[1]) < r) return true; } else for (let i = 2; i < p.length; i += 2) if (segDist(x, y, p[i - 2], p[i - 1], p[i], p[i + 1]) < r) return true; } return false; }
  get fern() { return (this.fe ||= boxOf(inv(this.T), this.R)); }
  /** Gefüllte Umrisse */
  get vielecke() {
    if (this.vi) return this.vi; const { el, T, k } = this, o = []; if ((el.t === 'p' || el.t === 'f') && el.f) for (const s of subsOf(el)) { const q = s.pts || flatFill(kurven(s), 0.1 / k, this.fern); if (q.length < 6) continue; const p = new Float64Array(q.length); for (let i = 0; i < q.length; i += 2) { p[i] = T[0] * q[i] + T[2] * q[i + 1] + T[4]; p[i + 1] = T[1] * q[i] + T[3] * q[i + 1] + T[5]; } o.push(p); } return (this.vi = o);
  }
  /** Mittellinien [{p: x, y, Druck, halbe Breite …, a, e: beginnt oder endet wirklich hier}] */
  get zuege() {
    if (this.zu) return this.zu; const { el, T, k } = this, o = []; this.zu = o; if (!(k > 0)) return o;
    const zu = (g, w, rund_) => {
      const c = g.curves, n = c.length; if (!n) return;
      for (const r of sample(g, 0.05 / k, grow(this.fern, (3 + el.s * k) / k), 2 / k)) {
        const p = []; for (let i = 0; i < r.length; i += 3) { const j = Math.max(0, Math.min(i, r.length - 6)), dx = (r[j + 3] ?? r[j]) - r[j], dy = (r[j + 4] ?? r[j + 1]) - r[j + 1], l = Math.hypot(dx, dy); p.push(...apply(T, r[i], r[i + 1]), r[i + 2], w(r[i + 2], l ? dx / l : 1, l ? dy / l : 0) * k); }
        o.push({ p, a: !rund_ && r[0] === c[0] && r[1] === c[1], e: !rund_ && r.at(-3) === c[n - 2] && r.at(-2) === c[n - 1] });
      }
    };
    if (el.t === 's') { const br = brushOf(el.b), g = strokeGeo(el); zu(g, (p, x, y) => (el.s / 2) * br.w(p, x, y), g.closed); } else if ((el.t === 'p' || el.t === 'f') && el.k) for (const s of subsOf(el)) zu(kurven(s), () => el.s / 2, s.closed); return o;
  }
  /** Ist hier Farbe? rand: So weit darf sie daneben liegen, nur für Linien */
  deckt(x, y, rand = 0) {
    const b = this.box; if (x < b[0] - rand || x > b[2] + rand || y < b[1] - rand || y > b[3] + rand || this.weg(x, y)) return false; if (this.el.t === 'g') return this.kinder.some((c) => c.deckt(x, y, rand)); if (this.el.t === 't') return true;
    if (this.innen(x, y)) return true;
    for (const { p } of this.zuege) for (let i = p.length > 4 ? 4 : 0; i < p.length; i += 4) { const j = Math.max(0, i - 4), w = Math.max(p[i + 3], p[j + 3]) + rand; if (x < Math.min(p[i], p[j]) - w || x > Math.max(p[i], p[j]) + w || y < Math.min(p[i + 1], p[j + 1]) - w || y > Math.max(p[i + 1], p[j + 1]) + w) continue; if (segDist(x, y, p[j], p[j + 1], p[i], p[i + 1]) < w) return true; } return false;
  }
  innen(x, y) { let q = false; for (const p of this.vielecke) if (inPoly(p, x, y)) q = !q; return q; }
  /** Nur die Füllung, ohne Randlinie. Ein Strich, breiter als die Lücke, ist dort selbst eine Fläche */
  fuellt(x, y) { const b = this.box; return x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3] && (this.breit ? this.deckt(x, y) : this.innen(x, y) && !this.weg(x, y)); }
  /** Rund n Punkte, an denen der Teil Farbe hat, gleichmäßig verteilt */
  proben(n = 32) {
    if (this.pr) return this.pr; const o = (this.pr = []), { el } = this; if (el.t === 'g') { for (const c of this.kinder) o.push(...c.proben(Math.max(6, n / this.kinder.length))); return o; }
    const gitter = (gut) => { const b = this.box, e = Math.max(2, Math.round(Math.sqrt(n * 1.5))); for (let j = 0; j < e; j++) for (let i = 0; i < e; i++) { const x = b[0] + ((i + 0.5) / e) * breite(b), y = b[1] + ((j + 0.5) / e) * hoehe(b); if (gut(x, y)) o.push([x, y]); } };
    if (el.t === 't') gitter(() => true); else if (this.vielecke.length) gitter((x, y) => this.deckt(x, y));
    if (!o.length) { const z = this.zuege, l = z.reduce((s, { p }) => s + p.length / 4, 0), st = Math.max(1, Math.floor(l / n)); for (const { p } of z) for (let i = (Math.min(st, p.length / 4) >> 1) * 4; i < p.length; i += 4 * st) if (!this.weg(p[i], p[i + 1])) o.push([p[i], p[i + 1]]); } return o;
  }
  get farbe() { const e = this.el; if (e.t === 'g') return this.kinder.map((c) => c.farbe).join(); return e.t === 'p' || e.t === 'f' ? `${e.f}${e.k}${e.fu?.a || ''}` : e.c; }
}
/** Zerlegt die Zeichnung. liste: [{el, haupt}]. Gruppen bleiben beisammen, wenn sie zusammen durchscheinen oder ganz(Rahmen) es will */
function zerlege(G, liste, R, ganz) {
  const o = []; let nr = 0; for (const { el, haupt } of liste) { const geh = (x, M, a) => { a *= x.o ?? 1; const t = new Teil(G, x, M, a, nr++, haupt, R); if (x.t === 'g' && !(ganz && ((x.o ?? 1) < 1 || ganz(t.box)))) { for (const c of x.c) geh(c, mul(M, c.m), a); return; } if (hits(t.box, R)) o.push(t); }; geh(el, el.m, 1); } return o;
}

// ---------- Muster: Stelle suchen ----------
/** Vormultipliziertes Bild eines Ausschnitts R (Maße des Gebiets) */
async function bild(Z, R, q, w, h) {
  const S = mul([q, 0, 0, q, -R[0] * q, -R[1] * q], Z.G.J), d = (await Z.male(Z.da.filter((e) => hits(e.b, R)).map((e) => e.el), S, w, h)).data, o = new Float32Array(w * h * 4);
  for (let i = 0; i < o.length; i += 4) { const a = d[i + 3] / 255; if (!a) continue; const k = a / 255; o[i] = d[i] * k; o[i + 1] = d[i + 1] * k; o[i + 2] = d[i + 2] * k; o[i + 3] = a; } return o;
}
const unterschied = (A, i, B, j) => { const r = A[i] - B[j], g = A[i + 1] - B[j + 1], b = A[i + 2] - B[j + 2], a = A[i + 3] - B[j + 3]; return r * r + g * g + b * b + a * a; };
/** Mittel m und Streuung v der Farben an den Punkten P: [Platz, Gewicht] */
export function unruhe(A, P) { const m = [0, 0, 0, 0]; let s = 0, g = 0; for (const [i, w] of P) { g += w; for (let c = 0; c < 4; c++) m[c] += A[i * 4 + c] * w; } for (let c = 0; c < 4; c++) m[c] /= g || 1; for (const [i, w] of P) for (let c = 0; c < 4; c++) s += w * (A[i * 4 + c] - m[c]) ** 2; return { v: s / (g || 1), m }; }
/** Höchstens n Einträge, gleichmäßig verteilt, aber nicht im Takt eines Musters */
export const duenne = (P, n) => { if (P.length <= n) return P; const o = [], st = P.length / n; for (let i = 0; i < n; i++) o.push(P[Math.min(P.length - 1, Math.floor((i + ((i * 0.618034) % 1)) * st))]); return o; };
/**
 * Verschiebungen d, für die der Ring um die Lücke zum Ring um die Stelle nebenan passt: erst alle auf einem kleinen Bild, die besten dann fein bis auf Bruchteile eines Bildpunkts.
 * Ergebnis: {k: [{d, v}], v: Fehler im Verhältnis zu dem, den eine beliebige Stelle hätte, einfarbig}
 */
export async function stellen(Z, weitab) {
  const { G, atme } = Z, { box: B, gr, mi } = G, rb = clamp(0.35 * mi, 6, 90), alles = Z.da.reduce((b, e) => union(b, e.genau), emptyBox()), F = grow(B, weitab * gr + 40), rand = 0.08 * gr + 2;
  const W = union([Math.max(F[0], alles[0] - rand), Math.max(F[1], alles[1] - rand), Math.min(F[2], alles[2] + rand), Math.min(F[3], alles[3] + rand)], grow(B, rb + 2)), q = Math.min(3, GROB / laengste(W)), w = Math.ceil(breite(W) * q), h = Math.ceil(hoehe(W) * q), N = w * h;
  const A = await bild(Z, W, q, w, h), O = maske(G, q, W[0], W[1], w, h), aus = new Uint8Array(N), leer = new Uint8Array(N); for (let i = 0; i < N; i++) { aus[i] = O[i] ? 0 : 1; leer[i] = A[i * 4 + 3] < 0.03 ? 1 : 0; }
  const D = weite(aus, w, h), T = weite(leer, w, h), gw = rb * q * 5 + 5, ring = [], lueck = []; for (let i = 0; i < N; i++) if (O[i]) lueck.push(i); else if (D[i] <= gw) ring.push([i, 1 - (0.7 * D[i]) / gw]); await atme(); if (!lueck.length || !ring.length) return { k: [], einfarbig: true };
  const U = unruhe(A, ring); if (U.v < 5e-4) return { k: [], einfarbig: true };
  // Gezeichnet ist auch das Papier dazwischen, solange es nicht leerer ist als rings um die Lücke
  const a = ring.map(([i]) => T[i]).sort((x, y) => x - y), R = Math.max(10, a[Math.floor(a.length * 0.95)] * 1.6), nahe = new Uint8Array(N); for (let i = 0; i < N; i++) nahe[i] = T[i] <= R ? 1 : 0; const E = weite(nahe, w, h), frei = new Uint8Array(N); for (let i = 0; i < N; i++) frei[i] = D[i] > 5 && (!leer[i] || E[i] > R * 0.75) ? 1 : 0;
  let u0 = w, v0 = h, u1 = 0, v1 = 0; for (const i of lueck) { const x = i % w, y = (i / w) | 0; if (x < u0) u0 = x; if (x > u1) u1 = x; if (y < v0) v0 = y; if (y > v1) v1 = y; }
  const saum = lueck.filter((i) => aus[i - 1] || aus[i + 1] || aus[i - w] || aus[i + w]), innen = [...duenne(saum, 120), ...duenne(lueck, 160)], P = duenne(ring, 260), w2 = 2 * w + 2, kost = new Float32Array(w2 * (2 * h + 2)).fill(Infinity), platz = (dx, dy) => (dy + h) * w2 + dx + w;
  const preis = (dx, dy, L, halt) => { let s = 0, g = 0, alle = 0; for (let k = 0; k < L.length; k++) { const i = L[k][0], c = L[k][1], x = (i % w) + dx, y = ((i / w) | 0) + dy; alle += c; if (x < 0 || y < 0 || x >= w || y >= h) continue; const j = i + dy * w + dx; if (O[j]) continue; g += c; s += c * unterschied(A, i * 4, A, j * 4); if (k > 60 && s > halt * alle) return Infinity; } return g < 0.55 * alle ? Infinity : s / g; };
  let best = Infinity; const liste = []; for (let dy = -v0; dy < h - v1; dy++) {
    const p = atme(); if (p) await p; for (let dx = -u0; dx < w - u1; dx++) {
      const o = dy * w + dx; let fehl = 0; for (let k = 0; k < innen.length && fehl < 16; k++) { const j = innen[k] + o; if (!frei[j]) fehl += D[j] <= 5 ? 99 : 1; } if (fehl >= 16) continue; const c = preis(dx, dy, P, Math.max(4 * best, 2 * U.v)); if (c < Infinity) { kost[platz(dx, dy)] = c; if (c < best) best = c; }
    }
  }
  for (let dy = -v0; dy < h - v1; dy++) for (let dx = -u0; dx < w - u1; dx++) { const o = platz(dx, dy), c = kost[o]; if (c === Infinity) continue; let min = true; for (let y = -1; y <= 1 && min; y++) for (let x = -1; x <= 1; x++) if ((x || y) && kost[o + y * w2 + x] < c) { min = false; break; } if (min) liste.push({ dx, dy, c }); }
  // Genauer nachrechnen. Näher gelegene Stellen und solche mit ähnlicher Farbe wie der Ring sind im Zweifel besser
  liste.sort((x, y) => x.c - y.c); const voll = duenne(ring, 2500), feld = duenne(lueck, 500), kand = []; for (const l of liste.slice(0, 60)) { const o = l.dy * w + l.dx, c = preis(l.dx, l.dy, voll, Infinity) / (2 * U.v), m = [0, 0, 0, 0]; if (c === Infinity) continue; for (const i of feld) for (let e = 0; e < 4; e++) m[e] += A[(i + o) * 4 + e] / feld.length; kand.push({ ...l, o, v: c, note: c + (0.15 * m.reduce((s, x, e) => s + (x - U.m[e]) ** 2, 0)) / U.v + (0.03 * Math.hypot(l.dx, l.dy)) / (gr * q) }); }
  // Verschiebungen um eine ganze Periode ergeben dasselbe Bild und zählen nur einmal
  kand.sort((x, y) => x.note - y.note); const gut = []; for (const l of kand) { if (gut.length >= VARIANTEN + 2) break; if (gut.some((g) => { let s = 0; for (const i of feld) s += unterschied(A, (i + l.o) * 4, A, (i + g.o) * 4); s /= feld.length * U.v; return s < 1.2 && s < Math.max(0.5, 4 * Math.max(l.v, g.v)); })) continue; gut.push(l); }
  await atme(); if (!gut.length) return { k: [] };
  // Fein: ein Bild der Lücke, dazu je Stelle eines mit Spielraum
  const fb = Math.min(rb, 40), X0 = grow(B, fb + 1), Q = Math.min(2, FEIN / laengste(X0)), fw = Math.ceil(breite(X0) * Q), fh = Math.ceil(hoehe(X0) * Q), C = await bild(Z, X0, Q, fw, fh), fo = maske(G, Q, X0[0], X0[1], fw, fh), fd = weite(fo.map((v) => 1 - v), fw, fh), fr = [], fg = fb * Q * 5 + 5;
  for (let i = 0; i < fd.length; i++) { const x = i % fw, y = (i / fw) | 0; if (!fo[i] && fd[i] <= fg && fd[i] > 5 && x && y && x < fw - 1 && y < fh - 1) fr.push([i, 1 - (0.8 * fd[i]) / fg]); } if (!fr.length) return { k: [] };
  const FP = duenne(fr, 3000), FU = Math.max(unruhe(C, fr).v, 5e-4), L = duenne(fr, 900), k = [], sp = Math.min(14, Math.ceil((1.2 * Q) / q) + 1);
  for (const l of gut) {
    await atme(); const X = fw + 2 * sp, H = await bild(Z, schiebe(grow(X0, sp / Q), [l.dx / q, l.dy / q]), Q, X, fh + 2 * sp); let m = Infinity, e = [0, 0]; for (let y = -sp; y <= sp; y++) for (let x = -sp; x <= sp; x++) { let s = 0; for (const [i, c] of L) { s += c * unterschied(C, i * 4, H, ((((i / fw) | 0) + sp + y) * X + (i % fw) + sp + x) * 4); if (s > m) break; } if (s < m) { m = s; e = [x, y]; } } let d = [l.dx / q + e[0] / Q, l.dy / q + e[1] / Q];
    // Ausgleichsrechnung über die Farbgefälle. Jedes Mal wird neu gezeichnet, darum stimmt es am Ende auf Bruchteile
    let c = Infinity, vor = d; const grob = m / L.reduce((s, x) => s + x[1], 0) / (2 * FU); for (let n = grob > 0.6 ? 4 : 0; n < 5; n++) {
      const H = await bild(Z, schiebe(X0, d), Q, fw, fh); let s = 0, g = 0, xx = 0, xy = 0, yy = 0, bx = 0, by = 0; for (const [i, wt] of FP) { const j = i * 4; g += wt; for (let e = 0; e < 4; e++) { const r = C[j + e] - H[j + e], u = (H[j + 4 + e] - H[j - 4 + e]) / 2, v = (H[j + fw * 4 + e] - H[j - fw * 4 + e]) / 2; s += wt * r * r; xx += wt * u * u; xy += wt * u * v; yy += wt * v * v; bx += wt * u * r; by += wt * v * r; } } s /= g;
      if (s >= c) { d = vor; break; } c = s; const la = 0.002 * (xx + yy) + 1e-9, det = (xx + la) * (yy + la) - xy * xy, u = ((yy + la) * bx - xy * by) / det, v = ((xx + la) * by - xy * bx) / det, z = Math.hypot(u, v); if (n === 4 || z < 0.004) break; const f = Math.min(1, 1.5 / z) / Q; vor = d; d = [d[0] + u * f, d[1] + v * f];
    } k.push({ d, v: c / (2 * FU), note: c / (2 * FU) + l.note - l.v });
  }
  k.sort((x, y) => x.note - y.note); const v = k[0].v; return { k: k.filter((x) => x.v <= Math.max(2.5 * v, v + 0.25)).slice(0, VARIANTEN), v, ganz: F[0] <= alles[0] && F[1] <= alles[1] && F[2] >= alles[2] && F[3] >= alles[3] };
}

// ---------- Muster: Elemente holen ----------
/** Neue Flächen zur Fläche z verdecken, was in der Lücke noch darüber steht: Kennung des untersten Elements, unter das sie darum gehören, sonst null */
function darueber(Z, z) { const { G } = Z; let n = Infinity; if (z >= 0) for (const t of Z.blaetter) if (t.haupt > z && t.haupt < n && hits(t.box, G.box) && (t.zuege.some(({ p }) => { for (let i = 0; i < p.length; i += 4) if (G.drin(p[i], p[i + 1]) && !t.weg(p[i], p[i + 1])) return true; return false; }) || Z.gitter.some(([x, y]) => t.deckt(x, y)))) n = t.haupt; return n < Infinity ? Z.items[n].id : null; }
const zahl = (e) => { let n = 0; for (const _ of leaves(e)) n++; return n; };
/** Stücke einer Linie, die um d verschoben in der Lücke liegen: Punkte p (x, y, Druck, halbe Breite) mit etwas Vorlauf, drin von a bis b, dazu ein paar Orte zum Vergleichen */
function stuecke(G, t, d) {
  const o = []; for (const { p: r } of t.zuege) {
    const p = r.slice(), n = p.length / 4; for (let i = 0; i < n; i++) { p[i * 4] -= d[0]; p[i * 4 + 1] -= d[1]; }
    for (let i = 0; i < n; i++) { if (!G.drin(p[i * 4], p[i * 4 + 1])) continue; let j = i; while (j + 1 < n && G.drin(p[j * 4 + 4], p[j * 4 + 5])) j++; const u = Math.max(0, i - 8), v = Math.min(n - 1, j + 8), ort = []; for (let k = i; k <= j; k += 2) ort.push([p[k * 4], p[k * 4 + 1]]); o.push({ p: p.slice(u * 4, v * 4 + 4), a: i - u, b: j - u, ort, an: [null, null] }); i = j; }
  } return o;
}
/** Wo die Linie s am Ende e vorbeikommt, falls das nah genug ist und sie dort in dieselbe Richtung läuft (an Ecken täuscht die Richtung, da genügt die Nähe). seite: 0 beginnt dort, 1 endet dort */
function naechst(s, e, seite) {
  const { p } = s, n = p.length / 4, tol = Math.max(9, 3 * e.w); let m = tol, i = -1; const h = (s.a + s.b) / 2; for (let k = seite ? Math.ceil(h) : 0; k < (seite ? n : h); k++) { const l = Math.hypot(p[k * 4] - e.x, p[k * 4 + 1] - e.y); if (l < m) { m = l; i = k; } } if (i < 0 || n < 2) return null;
  const a = Math.max(0, i - 2) * 4, b = Math.min(n - 1, i + 2) * 4, x = p[b] - p[a], y = p[b + 1] - p[a + 1], l = Math.hypot(x, y) || 1, c = ((x * e.d[0] + y * e.d[1]) / l) * (seite ? -1 : 1); return c > (m < 2.5 ? 0 : 0.6) ? { i, weit: m + 6 * (1 - c) } : null;
}
/** Das Stück s als eigener Strich. Der Versatz an seinen Enden verteilt sich über die ganze Länge, seine Form bleibt */
function gerueckt(G, t, { p, a, b, an: [A, B] }, felder) {
  const i = A ? A.i : a, j = B ? B.i : b, ruck = (z) => (z ? [z.e.x - p[z.i * 4], z.e.y - p[z.i * 4 + 1], z.e.p[2] - p[z.i * 4 + 2]] : [0, 0, 0]), u = ruck(A), v = ruck(B), o = A ? vonHinten(hinein(G, A.e, felder)) : []; if (j <= i) return null;
  for (let k = i; k <= j; k++) { const f = (k - i) / (j - i), g = f * f * (3 - 2 * f); if (!(A && k === i) && !(B && k === j)) for (let c = 0; c < 3; c++) o.push(p[k * 4 + c] + u[c] * (1 - g) + v[c] * g); } if (B) o.push(...hinein(G, B.e, felder)); return strich(t, o, A?.e, B?.e);
}
/** Liegen zwei Rahmen fast genau aufeinander? */
const gleichauf = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 0.15 * laengste(b) + 0.5);
/** Kopiert, was um d neben der Lücke liegt. v: wie gut es passt */
async function hole(Z, d, v) {
  const { G, atme } = Z, B = G.box, D = schiebe(B, d), klein = Z.klein, da = Z.stuecke, quelle = da.filter((t) => hits(t.box, D)), hier = da.filter((t) => hits(t.box, grow(B, 0.7 * G.mi))), feste = hier.filter((t) => klein(t.box)), grosse = hier.filter((t) => !klein(t.box)), ab = [], ganz = [], zuege = []; let formen = 0;
  const kopie = (t) => { const T = t.T.slice(); T[4] -= d[0]; T[5] -= d[1]; let e = t.el; if (e.t === 'g' && !klein(t.box)) { const c = e.c.filter((_, i) => hits(t.kinder[i].box, D)); if (!c.length) return null; e = { ...e, c }; } return reId({ ...e, m: T }); }, zu = (l, t) => { const e = kopie(t); if (e) l.push([t, e]); };
  // Kleine Formen, von denen in der Lücke noch ein gutes Stück steht oder die auch nebenan dort stünden, werden selbst wieder ganz
  for (const [i, t] of feste.entries()) {
    if (![...leaves(t.el)].some(([e]) => e.rad) || t.o < 0.995 || (t.el.t !== 'g' && zart(t))) continue; const el = mapLeaves(t.el, ({ rad, ...e }) => e), neu = new Teil(G, el, t.M, t.o, t.nr, t.haupt, t.R), p = neu.proben(), da = p.filter(([x, y]) => t.deckt(x, y)).length; if (!da || da >= p.length || !p.some(([x, y]) => G.drin(x, y) && !t.deckt(x, y))) continue;
    if (da >= 0.3 * p.length || quelle.some((q) => q.farbe === t.farbe && gleichauf(t.box, schiebe(q.box, [-d[0], -d[1]])))) { feste[i] = neu; ab.push([t, reId({ ...el, m: t.T })]); }
  }
  for (const t of quelle) {
    await atme(); if (klein(t.box)) {
      const p = t.proben().map(([x, y]) => [x - d[0], y - d[1]]), n = p.length; if (!n) continue; const b = grow(schiebe(t.box, [-d[0], -d[1]]), 2), nah = feste.filter((f) => hits(f.box, b)), rest = nah.some((f) => f.farbe === t.farbe && gleichauf(f.box, schiebe(t.box, [-d[0], -d[1]]))); let ein = 0, einZu = 0, ausZu = 0, sx = 0, sy = 0;
      for (const [x, y] of p) { const da = nah.some((f) => f.deckt(x, y, 1)); sx += x / n; sy += y / n; if (G.drin(x, y)) { ein++; if (da) einZu++; } else if (da) ausZu++; } if (!ein || einZu >= 0.5 * ein) continue; // liegt nicht in der Lücke oder ist schon da
      // Draußen steht der Rest derselben Form: nur das fehlende Stück ergänzen. Sonst kommt sie ganz oder gar nicht: Passt die Stelle gut, fehlt sie hier wirklich, sonst entscheidet ihre Mitte
      if (rest && n - ein > 0.08 * n && ausZu >= 0.7 * (n - ein)) { zu(ab, t); formen++; } else if ((v < 0.35 || G.drin(sx, sy)) && einZu + ausZu <= 0.08 * n) { zu(ganz, t); formen++; } continue;
    }
    // Große Formen, die in der Lücke gar nicht fehlen, kämen sonst doppelt
    const linie = !t.breit && t.el.t !== 't' && t.el.t !== 'g' && !t.vielecke.length, f = t.farbe, gleich = grosse.filter((g) => g.el.t === t.el.t && g.farbe === f), da = (p, nah, viel) => { let n = 0; if (gleich.length) for (const [x, y] of p) if (gleich.some((g) => g.deckt(x, y, nah))) n++; return n >= viel * p.length; };
    if (!linie) { const p = Z.gitter.filter(([x, y]) => t.deckt(x + d[0], y + d[1])); if (!p.length || !da(p, 0, 0.92)) zu(ab, t); continue; }
    if (t.rad.some((r) => hits(r.b, D))) { zu(ab, t); continue; } const s = stuecke(G, t, d).filter((s) => !da(s.ort, 2, 0.7)); if (s.length) zuege.push([t, s]);
  }
  let z = -1; for (const [t] of ab) if (!Z.klein(t.box) && (t.breit || t.el.f)) z = Math.max(z, t.haupt);
  // Linien rücken mit ihren Enden auf die vorhandenen, die sie fortsetzen: Eine Stelle nebenan passt nie ganz genau
  const moeglich = []; for (const [t, l] of zuege) { const art = linienart(t); for (const s of l) for (const e of Z.enden) if (e.art === art) for (const seite of [0, 1]) { const v = naechst(s, e, seite); if (v) moeglich.push({ s, e, seite, ...v }); } } const belegt = new Set();
  for (const { s, e, seite, i } of moeglich.sort((a, b) => a.weit - b.weit)) { if (belegt.has(e) || s.an[seite] || (s.an[1 - seite] && (seite ? i <= s.an[0].i : i >= s.an[1].i))) continue; belegt.add(e); s.an[seite] = { e, i }; }
  for (const [t, l] of zuege) { await atme(); if (!l.some((s) => s.an[0] || s.an[1])) { zu(ab, t); continue; } for (const s of l) { const e = gerueckt(G, t, s, z >= 0); if (e) ganz.push([t, e]); } }
  // Was am Rand noch offen ist und offensichtlich zusammengehört, wird verbunden
  for (const x of zuege.length ? await paare(Z, Z.enden.filter((e) => !belegt.has(e))) : []) if (x.c < 0.7 && x.g.l < 0.3 * G.mi) { const e = bruecke(G, x, z >= 0); if (e) ganz.push([x.A.t, e]); belegt.add(x.A).add(x.B); }
  const offen = Z.enden.filter((e) => !belegt.has(e) && !klein(e.t.box)).length; if (ab.length + ganz.length) ganz.push(...Z.heil);
  for (const l of [ab, ganz]) l.sort((x, y) => x[0].nr - y[0].nr);
  let n = 0; for (const [, e] of [...ab, ...ganz]) n += zahl(e); if (!n) return null; const wahl = (l) => l.map(([, e]) => e); const unter = darueber(Z, z); if (n <= MOTIVTEILE) return { teile: wahl(ab), ganz: wahl(ganz), unter, offen, formen };
  // Zu viele: Die kleinsten entbehrt man am ehesten
  const g = [...ab, ...ganz].map((x) => [x, breite(x[0].box) + hoehe(x[0].box), zahl(x[1])]).sort((x, y) => y[1] - x[1]), bleibt = new Set(); let s = 0; for (const [x, , z] of g) if (s + z <= MOTIVTEILE) { s += z; bleibt.add(x); } return { teile: wahl(ab.filter((x) => bleibt.has(x))), ganz: wahl(ganz.filter((x) => bleibt.has(x))), unter, offen, formen };
}

// ---------- Linien: Verlauf in die Lücke ----------
/** Richtung d und Krümmung kr (in diese Richtung gesehen) am Ende eines Zugs. p: Punkte ab dem Ende rückwärts [x, y …]. Eine Ausgleichsparabel beruhigt das Zittern der Hand */
function verlauf(p) {
  const n = p.length / 2, S = [0, 0, 0, 0, 0], X = [0, 0, 0], Y = [0, 0, 0], x0 = p[0], y0 = p[1], l = (i) => Math.hypot(p[i * 2] - p[i * 2 - 2], p[i * 2 + 1] - p[i * 2 - 1]); let L = 0, t = 0; for (let i = 1; i < n; i++) L += l(i);
  const gerade = () => { const x = p[n * 2 - 2] - x0, y = p[n * 2 - 1] - y0, l = Math.hypot(x, y) || 1; return { d: [-x / l, -y / l], kr: 0 }; }; if (n < 5 || L < 3) return gerade();
  for (let i = 0; i < n; i++) { if (i) t += l(i) / L; let q = (i ? 1 : 6) * (1.15 - t); for (let k = 0; k < 5; k++) { S[k] += q; if (k < 3) { X[k] += q * (p[i * 2] - x0); Y[k] += q * (p[i * 2 + 1] - y0); } q *= t; } }
  const [a, b, c, e, f] = S, D = a * (c * f - e * e) - b * (b * f - c * e) + c * (b * e - c * c); if (Math.abs(D) < 1e-12) return gerade(); const loes = (v) => [(a * (v[1] * f - v[2] * e) - v[0] * (b * f - c * e) + c * (b * v[2] - c * v[1])) / D, (a * (c * v[2] - e * v[1]) - b * (b * v[2] - c * v[1]) + v[0] * (b * e - c * c)) / D];
  const [ux, vx] = loes(X), [uy, vy] = loes(Y), m = Math.hypot(ux, uy); return m > 0.2 * L ? { d: [-ux / m, -uy / m], kr: ((uy * vx - ux * vy) * 2) / m ** 3 } : gerade();
}
/** Glatte Verbindung zweier Enden {x, y, d: Richtung in die Lücke, kr}: Kurvenstücke c und was dagegen spricht. Zwei gerade Kanten, die sich in der Lücke schneiden, bekommen dort ihre Ecke */
function bogen(G, A, B) {
  const x = B.x - A.x, y = B.y - A.y, l = Math.hypot(x, y); if (l < 0.05) return { c: [A.x, A.y, A.x, A.y, B.x, B.y, B.x, B.y], l, preis: 0.1 }; const w = (u, v) => Math.atan2(x * v - y * u, x * u + y * v), a = w(A.d[0], A.d[1]), b = w(-B.d[0], -B.d[1]), dreh = Math.abs(b - a), s = A.d[0] * B.d[1] - A.d[1] * B.d[0];
  // Sind beide Enden gleich gekrümmt, soll es im selben Bogen weitergehen: Ringe verbinden sich dann mit sich selbst
  const kr = A.kr * -B.kr > 0 ? (Math.sign(A.kr) * Math.min(Math.abs(A.kr), Math.abs(B.kr)) * l) / 2 : 0, z = clamp(kr, -1.2, 1.2);
  let preis = (0.65 * ((a + z) ** 2 + (b - z) ** 2) + 0.15 * (a * a + b * b) + 0.5 * (a + b) ** 2) * clamp(l / 6, 0.4, 1) + (0.3 * l) / G.gr, c;
  if (Math.abs(s) > 0.5 && dreh > 0.6 && dreh < 2.5 && Math.max(Math.abs(A.kr), Math.abs(B.kr)) * l < 0.22 * dreh) { const t = (x * B.d[1] - y * B.d[0]) / s, u = (x * A.d[1] - y * A.d[0]) / s, X = A.x + A.d[0] * t, Y = A.y + A.d[1] * t; if (t > 0 && u > 0 && G.drin(X, Y)) { c = lineCurves([A.x, A.y, X, Y, B.x, B.y]); preis *= 0.75; } }
  if (!c) { const h = l / (3 * Math.max(0.35, Math.cos(Math.min(Math.PI, Math.abs(a) + Math.abs(b)) / 4) ** 2)); c = [A.x, A.y, A.x + A.d[0] * h, A.y + A.d[1] * h, B.x + B.d[0] * h, B.y + B.d[1] * h, B.x, B.y]; }
  let aus = 0; for (let i = 0; i < c.length; i += 8) for (let k = 1; k < 10; k++) { const [X, Y] = punkt(c, i, k / 10); if (!G.drin(X, Y) && !G.drin(X + (G.mx - X) * 0.12, Y + (G.my - Y) * 0.12) && Math.min(Math.hypot(X - A.x, Y - A.y), Math.hypot(X - B.x, Y - B.y)) > 6) aus += 8 / 9 / c.length; } return { c, l, preis: preis + 5 * Math.max(0, aus - 0.12) };
}
const linienart = (t) => { const e = t.el, s = e.t === 's'; return [s ? e.c : e.k, s ? brushOf(e.b).id : 'fine', (s && e.c2) || '', Math.round(t.o * 10)].join(); };
/** Offene Enden der Linien am Rand der Lücke. Z.heil: Stellen darin, an denen eine Linie nur angekratzt ist. Sie bekommt dort ihre volle Breite zurück */
function enden(Z) {
  const { G } = Z, o = [], heil = [], linien = Z.blaetter.filter((t) => !t.breit && (t.el.t === 's' || ((t.el.t === 'p' || t.el.t === 'f') && t.el.k)) && hits(t.box, grow(G.box, 24)));
  for (const t of linien) {
    const art = linienart(t);
    for (const z of t.zuege) {
      const p = z.p, n = p.length / 4; if (n < 2) continue; const kratzt = (x, y, w) => t.weg(x, y, G.drin(x, y) ? 0.95 * w : 0), stand = (i, j, f) => [0, 1, 2, 3].map((e) => p[i * 4 + e] + (p[j * 4 + e] - p[i * 4 + e]) * f), grenze = (i, j) => { let a = 0, b = 1; for (let k = 0; k < 10; k++) { const m = (a + b) / 2, q = stand(i, j, m); if (kratzt(q[0], q[1], q[3])) b = m; else a = m; } return stand(i, j, a); };
      // Radiertes unterbricht die Linie, auch wenn ihr Element weiterläuft. a, e: 1 hier hört sie auf, 2 hier wurde sie unterbrochen
      const weg = t.rad.length ? Array.from({ length: n }, (_, i) => kratzt(p[i * 4], p[i * 4 + 1], p[i * 4 + 3])) : null, stuecke = [];
      for (let i = 0; weg && i < n; i++) { if (!weg[i]) continue; let j = i, nur = true; for (; j < n && weg[j]; j++) nur &&= !t.weg(p[j * 4], p[j * 4 + 1]); if (nur) { weg.fill(false, i, j); if (!zart(t)) { const q = []; for (let k = Math.max(0, i - 2); k < Math.min(n, j + 2); k++) q.push(p[k * 4], p[k * 4 + 1], p[k * 4 + 2]); const e = strich(t, q); if (e) heil.push([t, e]); } } i = j; }
       for (let i = 0; i < n; i++) { if (weg?.[i]) continue; let j = i; while (j + 1 < n && !weg?.[j + 1]) j++; const q = []; if (i) q.push(...grenze(i, i - 1)); for (let k = i * 4; k < j * 4 + 4; k++) q.push(p[k]); if (j < n - 1) q.push(...grenze(j, j + 1)); stuecke.push({ q, a: i ? 2 : z.a ? 1 : 0, e: j < n - 1 ? 2 : z.e ? 1 : 0 }); i = j; }
      stuecke.forEach(({ q, a, e }, nr) => {
        let lang = 0, drin = true; for (let i = 0; i < q.length; i += 4) { if (i) lang += Math.hypot(q[i] - q[i - 4], q[i + 1] - q[i - 3]); drin &&= G.drin(q[i], q[i + 1]); } if (drin || lang < 0.5) return; // Krümel mitten in der Lücke
        const zurueck = []; for (let i = q.length - 4; i >= 0; i -= 4) zurueck.push(q[i], q[i + 1], q[i + 2], q[i + 3]); if (a === 1 && e === 1 && Math.hypot(q[0] - zurueck[0], q[1] - zurueck[1]) < 2 * Math.max(q[3], 1)) return; // geschlossen gezeichnet
        for (const [p, wie] of [[q, a], [zurueck, e]]) {
          if (!wie) continue; const [x, y, , w] = p, r = Math.max(clamp(0.25 * G.gr, 8, 40), 3 * w), l = [x, y]; let s = 0; for (let i = 4; i < p.length && s < r; i += 4) { s += Math.hypot(p[i] - p[i - 4], p[i + 1] - p[i - 3]); l.push(p[i], p[i + 1]); } const { d, kr } = verlauf(l), tol = Math.max(4, 2 * w) * wie;
          if (!G.drin(x, y)) { let da = false; for (let k = 0.5; k <= tol + 1 && !da; k += 0.5) da = G.drin(x + d[0] * k, y + d[1] * k); if (!da) continue; }
          // Stößt sie an eine andere Linie, ist sie dort zu Ende
          if (wie === 1 && linien.some((u) => u !== t && u.deckt(x + d[0] * (w + 1), y + d[1] * (w + 1)))) continue; o.push({ x, y, d, kr, w, p, t, art, lang, natur: wie === 1, zug: z, nr, stueck: q });
        }
      });
    }
  }
  Z.heil = heil; const weit = (e) => Math.abs(e.x - G.mx) + Math.abs(e.y - G.my); return o.length > ENDEN ? o.sort((a, b) => weit(a) - weit(b)).slice(0, ENDEN) : o;
}
/** Verbindet Enden zu Paaren. Offen bleiben kostet auch, darum bleibt nur Unpassendes offen */
async function paare(Z, E) {
  const { G, atme } = Z, n = E.length, OFFEN = 0.8, K = new Map(), key = (a, b) => (a < b ? a * n + b : b * n + a), seite = (p, q, r) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x), kreuzt = (a, b, c, d) => seite(a, b, c) * seite(a, b, d) < 0 && seite(c, d, a) * seite(c, d, b) < 0;
  for (let a = 0; a < n; a++) {
    await atme(); for (let b = a + 1; b < n; b++) {
      const A = E[a], B = E[b]; if (A.art !== B.art || A.d[0] * B.d[0] + A.d[1] * B.d[1] > 0.75) continue; const v = Math.max(A.w, B.w) / Math.max(1e-6, Math.min(A.w, B.w)); if (v > 2.2 && Math.max(A.w, B.w) > 1) continue;
      const g = bogen(G, A, B); let c = g.preis + (v > 1.15 ? 0.5 * Math.log2(v) ** 2 : 0); for (const e of [A, B]) if (e.natur) c += 0.45 * clamp(1 - e.lang / (0.6 * G.mi), 0, 1) + (e.lang < G.mi ? Math.min(0.4, 0.12 * Math.abs(e.kr) * g.l) : 0); if (A.stueck === B.stueck && A.natur && B.natur) c += 0.8 * clamp(2 - A.lang / G.gr, 0, 1); else if (A.zug === B.zug && Math.abs(A.nr - B.nr) === 1 && !A.natur && !B.natur) c *= 0.6;
      if (c < 2 * OFFEN) K.set(key(a, b), { c, g, a, b });
    }
  }
  // Erst das Beste zuerst, dann tauschen, solange es besser wird. Nachbarn, die fast gleich laufen, sollen sich nicht kreuzen
  const mit = new Int32Array(n).fill(-1), P = (a, b) => (a < 0 || b < 0 ? (a < 0 && b < 0 ? 0 : OFFEN) : K.get(key(a, b))?.c ?? Infinity), X = (a, b, c, d) => { if (a < 0 || b < 0 || c < 0 || d < 0 || !kreuzt(E[a], E[b], E[c], E[d])) return 0; const u = [E[b].x - E[a].x, E[b].y - E[a].y], v = [E[d].x - E[c].x, E[d].y - E[c].y]; return 0.4 * Math.max(0, 1 - Math.atan2(Math.abs(u[0] * v[1] - u[1] * v[0]), Math.abs(u[0] * v[0] + u[1] * v[1])) / 0.2); };
  for (const { a, b } of [...K.values()].sort((x, y) => x.c - y.c)) if (mit[a] < 0 && mit[b] < 0) { mit[a] = b; mit[b] = a; }
  const setze = (p, q) => { if (p >= 0) mit[p] = q; if (q >= 0) mit[q] = p; }; for (let lauf = 0, neu = true; neu && lauf < 20; lauf++) {
    neu = false; await atme(); for (let a = 0; a < n; a++) for (let c = a + 1; c < n; c++) {
      const b = mit[a], d = mit[c]; if (b === c || (b >= 0 && b < a) || (d >= 0 && d < c) || (b < 0 && d < 0 && !K.has(key(a, c)))) continue; const jetzt = P(a, b) + P(c, d) + X(a, b, c, d) - 1e-9, v1 = P(a, c) + P(b, d) + X(a, c, b, d), v2 = P(a, d) + P(b, c) + X(a, d, b, c); if (v1 < jetzt && v1 <= v2) { setze(a, c); setze(b, d); neu = true; } else if (v2 < jetzt) { setze(a, d); setze(b, c); neu = true; }
    }
  }
  const o = []; for (let a = 0; a < n; a++) if (mit[a] > a) { const { c, g } = K.get(key(a, mit[a])); o.push({ A: E[a], B: E[mit[a]], c, g }); } return o;
}
/** Scheint die Linie durch? Dann darf sie nur knapp überlappen, sonst entstehen dunkle Flecken */
const zart = (t) => { const br = brushOf(t.el.t === 's' ? t.el.b : 'fine'); return (br.alpha ?? 1) * t.o < 0.8 || br.kind === 'spray' || !!br.comp; };
/** Vom Ende E zurück auf die vorhandene Linie, damit man keine Naht sieht. felder: Neue Flächen verdecken, was in der Lücke steht. Ergebnis: x, y, Druck … ab dem Ende */
function hinein(G, E, felder = false) { const q = [E.x, E.y, E.p[2]], z = zart(E.t), lang = z ? 0 : Math.min(Math.max(0.35 * E.w, 0.3), 0.45 * E.lang), p = E.p; let l = 0; for (let i = 4; i < p.length && (l < lang || (felder && !z && G.drin(p[i - 4], p[i - 3]))); i += 4) { l += Math.hypot(p[i] - p[i - 4], p[i + 1] - p[i - 3]); q.push(p[i], p[i + 1], p[i + 2]); } return q; }
const vonHinten = (q) => { const o = []; for (let i = q.length - 3; i >= 0; i -= 3) o.push(q[i], q[i + 1], q[i + 2]); return o; };
/** Strich durch die Punkte o mit den Eigenschaften der Linie t. a, b: An diesem Ende stößt er an eine vorhandene */
function strich(t, o, a, b) {
  const { el } = t, s = el.t === 's', len = [0], q = []; for (let i = 3; i < o.length; i += 3) len.push(len.at(-1) + Math.hypot(o[i] - o[i - 3], o[i + 1] - o[i - 2])); const L = len.at(-1), w = (E) => (E && zart(t) ? Math.min((E.natur && brushOf(el.b).kind !== 'spray' ? 1.25 : 0.75) * E.w, 0.3 * L) : 0), von = w(a), bis = L - w(b);
  for (let i = 0; i < o.length; i += 3) { const l = len[i / 3]; if (l < von || l > bis) continue; const x = rund(o[i]), y = rund(o[i + 1]); if (q.length && Math.hypot(x - q.at(-3), y - q.at(-2)) < 0.08) continue; q.push(x, y, rund(clamp(o[i + 2], 0, 1))); } if (q.length < 6) return null;
  const e = { id: uid(), t: 's', m: [1, 0, 0, 1, 0, 0], p: q, b: s ? brushOf(el.b).id : 'fine', c: s ? el.c : el.k, s: el.s * t.k, l: s ? el.l : 1, g: s ? el.g : 0 }; if (t.o < 1) e.o = t.o; if (s && el.c2) e.c2 = el.c2; if (s && el.w != null) e.w = el.w; if (!(e.s >= 0.01)) return null;
  // Stufe und Glätte der Quelle nur, wenn die Kurve damit genau liegen bleibt
  for (const [l, gl] of [[e.l, e.g], [1, 0], [0, 0]]) { e.l = l; e.g = gl; const r = sample(vectorize(q, l, gl), 0.05, null, 4)[0]; let w = Math.hypot(r[0] - q[0], r[1] - q[1]); for (let i = 0; i < q.length && w < 0.3; i += 3) { let m = Infinity; for (let j = 3; j < r.length; j += 3) m = Math.min(m, segDist(q[i], q[i + 1], r[j - 3], r[j - 2], r[j], r[j + 1])); if (m > w) w = m; } if (w < 0.3) break; } return e;
}
/** Verbindung eines Paars */
function bruecke(G, { A, B, g }, felder) {
  const a = hinein(G, A, felder), b = hinein(G, B, felder), o = vonHinten(a), n = Math.max(2, Math.ceil(g.l / 3)), z = g.c.length / 8; for (let i = 0; i < z; i++) for (let k = 1; k <= n; k++) { if (i === z - 1 && k === n) break; const f = (i + k / n) / z, u = f * f * (3 - 2 * f); o.push(...punkt(g.c, i * 8, k / n), a[2] + (b[2] - a[2]) * u); } o.push(...b); return strich(A.t, o, A, B);
}

// ---------- Linien: Flächen ----------
const deckkraft = (t) => t.o * (t.breit ? brushOf(t.el.b).alpha ?? 1 : 1), deckend = (t) => { const u = t.el.fu; return deckkraft(t) > 0.995 && (t.breit || !u || !(istMuster(u.a) || u.a === 'motiv') || !!u.h); };
/** Kennzeichen einer Füllung: Einfarbiges gleicher Farbe ist dasselbe, Muster und Verläufe gehören zu ihrem Element */
const sorte = (t) => { const e = t.el, u = !t.breit && e.fu; return `${t.breit ? e.c : e.f}/${Math.round(deckkraft(t) * 50)}${u && u.a !== 'voll' ? '/' + t.nr : ''}`; };
/** Verlauf auf den Rahmen b einer neuen Fläche umgerechnet, damit jede Stelle ihre Farbe behält */
function weiterVerlauf(t, b) {
  const { f, fu: u } = t.el, a = localBox(t.el), w = (u.w * Math.PI) / 180, c = Math.cos(w), s = Math.sin(w), mitte = (r) => ((r[0] + r[2]) / 2) * c + ((r[1] + r[3]) / 2) * s, halb = (r) => (Math.abs(c) * breite(r) + Math.abs(s) * hoehe(r)) / 2 || 1, p = hexToRgb(f), q = hexToRgb(u.c2), farbe = (z) => { const k = clamp((z - mitte(a) + halb(a)) / (2 * halb(a)), 0, 1); return rgbToHex(...p.map((v, i) => v + (q[i] - v) * k)); };
  return { f: farbe(mitte(b) - halb(b)), fu: { ...u, c2: farbe(mitte(b) + halb(b)) } };
}
/** Fläche mit der Füllung von t. c: Umriss in den Maßen des Gebiets */
function feld(t, c) {
  const e = t.el, u = !t.breit && e.fu, o = deckkraft(t), r = { id: uid(), t: 'p', m: [1, 0, 0, 1, 0, 0], subs: null, f: t.breit ? e.c : e.f, k: null, s: 0 }; if (o < 0.995) r.o = o; if (!u || u.a === 'voll') { r.subs = [{ c: c.map(rund), z: true }]; return r; }
  // Muster hängen am Ursprung ihres Elements: gleiches Maß, gleiche Lage, dann stimmt die Phase
  const J = inv(t.T), q = [], b = emptyBox(); for (let i = 0; i < c.length; i += 2) { const p = apply(J, c[i], c[i + 1]); q.push(...p); addPt(b, ...p); } r.m = t.T.slice(); r.subs = [{ c: q, z: true }]; if (u.a === 'lin') return Object.assign(r, weiterVerlauf(t, b));
  // Runde Verläufe und eingepasste Motive richten sich nach dem Rahmen: Zwei Umrisse ohne Fläche halten den alten fest
  if (u.a === 'rad' || u.p === 'passt') { const a = localBox(e); for (const [x, y] of [[a[0], a[1]], [a[2], a[3]]]) r.subs.push({ c: [x, y, x, y, x, y, x, y], z: true }); } r.fu = u.a === 'motiv' ? { ...u, c: u.c.map(reId) } : u; return r;
}
const umgekehrt = (c) => { const o = []; for (let i = c.length - 2; i >= 0; i -= 2) o.push(c[i], c[i + 1]); return o; }, linie = (x, y, X, Y) => [x + (X - x) / 3, y + (Y - y) / 3, X - (X - x) / 3, Y - (Y - y) / 3, X, Y];
/** Rand eines Zugs nach Bogenlänge. ort(s, e): Punkt bei s, e außerhalb, dazu die Normale nach außen. sg: Umlaufsinn */
function rand({ p, a }) {
  const n = p.length / 2, um = [0], sg = a > 0 ? 1 : -1; for (let i = 1; i <= n; i++) um.push(um[i - 1] + Math.hypot(p[(i % n) * 2] - p[i * 2 - 2], p[(i % n) * 2 + 1] - p[i * 2 - 1])); const U = um[n];
  const bei = (s) => { s = ((s % U) + U) % U; let a = 0, b = n; while (b - a > 1) { const m = (a + b) >> 1; if (um[m] <= s) a = m; else b = m; } const g = (s - um[a]) / (um[a + 1] - um[a] || 1), h = (a + 1) % n; return [p[a * 2] + (p[h * 2] - p[a * 2]) * g, p[a * 2 + 1] + (p[h * 2 + 1] - p[a * 2 + 1]) * g]; };
  return { U, sg, ort: (s, e) => { const [x, y] = bei(s), [ax, ay] = bei(s - 1.5), [bx, by] = bei(s + 1.5), d = Math.hypot(bx - ax, by - ay) || 1, nx = (sg * (by - ay)) / d, ny = (-sg * (bx - ax)) / d; return [x + nx * e, y + ny * e, nx, ny]; } };
}
/** Zerteilt die Lücke in Felder. bei(x, y): Art der Fläche an einem Ort, '' ist Papier. rang(Art): Höhe deckender Flächen, sonst −1. raus: So weit reichen die Felder über den Rand hinaus, fest oder je Ort. Ergebnis: [{a: Art, c: Umriss}] */
async function zerteile(Z, bei, rang, raus = 1) {
  const { G, atme } = Z, alle = [];
  for (const [zi, zug] of G.zuege.entries()) {
    if (G.innen[zi]) continue; const { U, sg, ort } = rand(zug), n = clamp(Math.round(U / 1.5), 24, 1600), P = [];
    // Dicht am Rand kann die Lücke etwas größer sein als markiert: Dann zählt, was dahinter kommt
    for (let i = 0; i < n; i++) { let q = null; for (const e of [1.5, 4.5]) { const [x, y] = ort((i / n) * U, e); if (G.drin(x, y)) continue; const a = bei(x, y); q ||= { a, e }; if (a) { q = { a, e }; break; } } P.push(q || { a: null, e: 1.5 }); if (i % 50 === 0) await atme(); }
    for (let i = 0, v = P.find((x) => x.a !== null)?.a ?? ''; i < 2 * n; i++) { const x = P[i % n]; if (x.a === null) x.a = v; else v = x.a; }
    /** Randstück der Art a ab Messpunkt i über m Punkte, etwas nach außen gerückt, damit dort kein Papierhaar bleibt. Ragt es in eine fremde Fläche, bleibt der Punkt auf dem Rand */
    const randstueck = (a, i, m, von = null, bis = 0) => { const p = [], l = von === null ? U : (((bis - von) % U) + U) % U || U, k0 = von === null ? 0 : 1; for (let k = 0; k < m + k0; k++) { const s = (von ?? 0) + (l * k) / m, e = P[(i + Math.min(k, m - 1)) % n].e - 1.5 + (raus.call ? raus(...ort(s, 1.5)) : raus), q = ort(s, e), knapp = k0 && (k < 6 || k > m - 6) && bei(q[0], q[1]) !== a; if (!knapp) p.push(q[0], q[1]); else if (!k || k === m) p.push(...ort(s, 0).slice(0, 2)); } if (!k0) p.push(p[0], p[1]); return rdp(p, 0.08); };
    const rundum = (a) => { const r = randstueck(a, 0, n), c = [r[0], r[1]]; for (let k = 2; k < r.length; k += 2) c.push(...linie(r[k - 2], r[k - 1], r[k], r[k + 1])); if (a) alle.push({ a, c }); };
    const B = []; for (let i = 0; i < n; i++) if (P[i].a !== P[(i + n - 1) % n].a) B.push({ i, a: P[i].a }); if (!B.length) { rundum(P[0].a); continue; }
    // Bogen j reicht vom Übergang j bis zum nächsten. tilge(): Der kürzeste geht in seinem längeren Nachbarn auf
    const laenge = (j) => (B[(j + 1) % B.length].i - B[j].i + n) % n || n, tilge = () => { let m = 0; for (let j = 1; j < B.length; j++) if (laenge(j) < laenge(m)) m = j; const N = B.length, vor = (m + N - 1) % N, nach = (m + 1) % N; if (laenge(vor) < laenge(nach)) B[nach].i = B[m].i; B.splice(m, 1); for (let j = 0; j < B.length && B.length > 1; ) if (B[(j + B.length - 1) % B.length].a === B[j].a) { B.splice(j, 1); j = 0; } else j++; };
    while (B.length > 1 && Math.min(...B.map((_, j) => laenge(j))) < 3) tilge(); while (B.length > 40) tilge();
    /** Verlauf der Kante, die bei Übergang j in die Lücke läuft: draußen Punkt für Punkt verfolgt */
    const kante = (j) => {
      const L = B[(j + B.length - 1) % B.length].a, R = B[j].a, e = Math.max(P[B[j].i].e, P[(B[j].i + n - 1) % n].e); let a = ((B[j].i - 1) / n) * U, b = (B[j].i / n) * U; for (let i = 0; i < 9; i++) { const m = (a + b) / 2, [x, y] = ort(m, e); if (bei(x, y) === L) a = m; else b = m; }
      let [x, y, nx, ny] = ort((a + b) / 2, e), r = Math.atan2(ny, nx); const q = [x, y], st = clamp(0.02 * G.gr, 1.5, 4); for (let k = 0; k < 12; k++) { // sg: Drehsinn von L nach R
        const weit = k ? 0.7 : 1.35, da = (f) => bei(x + Math.cos(r + sg * f) * st, y + Math.sin(r + sg * f) * st); let vor = null, w = null; for (let i = -9; i <= 9 && w === null; i++) { const f = (i / 9) * weit, v = da(f); if (v === R && vor !== null) { let g = vor, h = f; for (let z = 0; z < 7; z++) { const m = (g + h) / 2; if (da(m) === L) g = m; else h = m; } w = (g + h) / 2; } if (v === L) vor = f; } if (w === null) break; r += sg * w; x += Math.cos(r) * st; y += Math.sin(r) * st; q.push(x, y);
      } return { x: q[0], y: q[1], ...(q.length > 4 ? verlauf(q) : { d: [-nx, -ny], kr: 1 }), s: (a + b) / 2, aussen: q.length > 2 ? [q[2], q[3]] : null };
    };
    const kanten = new Map(), hol = (j) => { const { i } = B[j]; if (!kanten.has(i)) kanten.set(i, kante(j)); return kanten.get(i); }; let paar = null, mitte = null;
    while (B.length > 1) {
      await atme(); const N = B.length, davor = (j) => B[(j + N - 1) % N].a, E = B.map((_, j) => hol(j));
      if (N === 3) { // Drei Flächen treffen sich in der Lücke: dort, wo ihre Kanten zusammenlaufen
        let a = 0, b = 0, c = 0, u = 0, v = 0; for (const { x, y, d } of E) { const X = 1 - d[0] * d[0], Y = 1 - d[1] * d[1], K = -d[0] * d[1]; a += X; b += K; c += Y; u += X * x + K * y; v += K * x + Y * y; } const D = a * c - b * b; let x = (c * u - b * v) / D, y = (a * v - b * u) / D; if (!(D > 0.05) || !G.drin(x, y)) { x = (E[0].x + E[1].x + E[2].x) / 3; y = (E[0].y + E[1].y + E[2].y) / 3; }
        mitte = E.map((e) => { const X = x - e.x, Y = y - e.y, l = Math.hypot(X, Y) / 3; return [e.x, e.y, e.x + e.d[0] * l, e.y + e.d[1] * l, x - X / 3, y - Y / 3, x, y]; }); break;
      }
      if (N % 2 === 0) { // Kreuzungsfrei paaren: bester Partner m für i, darin und dahinter wieder bestmöglich
        const f = new Map(), bestes = (i, j) => { if (j < i) return { c: 0 }; const k = i * 99 + j; let r = f.get(k); if (r) return r; r = { c: Infinity }; for (let m = i + 1; m <= j; m += 2) { if (davor(i) !== B[m].a || B[i].a !== davor(m)) continue; const g = bogen(G, E[i], E[m]), c = g.preis + bestes(i + 1, m - 1).c + bestes(m + 1, j).c; if (c < r.c) r = { c, m, g }; } f.set(k, r); return r; };
        if (bestes(0, N - 1).c < Infinity) { paar = []; const leg = (i, j) => { if (j < i) return; const { m, g } = bestes(i, j); paar[i] = { j: m, c: g.c }; paar[m] = { j: i, c: umgekehrt(g.c) }; leg(i + 1, m - 1); leg(m + 1, j); }; leg(0, N - 1); break; }
      } tilge();
    }
    if (B.length < 2) { rundum(B[0].a); continue; }
    const N = B.length, fertig = new Set();
    /** Naht zwischen a und seinen Nachbarn (nb: je Kurvenstück). Davor und dahinter liegt sie noch ein Stück genau auf der vorhandenen Kante, dazwischen reicht die untere Fläche ein wenig unter ihre Nachbarin */
    const naht = (c, a, nb, A, E, zu, dran) => { const nr = (i, k) => { const b = nb[i / 8] ?? nb[0], e = a && b && rang(a) >= 0 && rang(b) > rang(a) ? 1 : 0; for (const [u, v] of k) { const x = c[i + v] - c[i + u], y = c[i + v + 1] - c[i + u + 1], l = Math.hypot(x, y); if (l > 1e-6) return [(sg * y * e) / l, (-sg * x * e) / l]; } return [0, 0]; }; for (let i = 0; i < c.length; i += 8) { const [ax, ay] = nr(i, [[0, 2], [0, 4], [0, 6]]), [bx, by] = nr(i, [[4, 6], [2, 6], [0, 6]]); const v = i ? 1 : 0, h = i + 8 < c.length ? 1 : 0; if (!i && A.aussen) zu(...A.aussen); zu(c[i] + ax * v, c[i + 1] + ay * v); dran(c[i + 2] + ax, c[i + 3] + ay, c[i + 4] + bx, c[i + 5] + by, c[i + 6] + bx * h, c[i + 7] + by * h); if (!h && E.aussen) zu(...E.aussen); } };
    for (let j = 0; j < N; j++) {
      if (fertig.has(j)) continue; const { a } = B[j], c = [], zu = (x, y) => { if (!c.length) c.push(x, y); else if (Math.hypot(x - c.at(-2), y - c.at(-1)) > 1e-3) c.push(...linie(c.at(-2), c.at(-1), x, y)); }, dran = (...v) => c.push(...v);
      for (let i = j; !fertig.has(i); ) { fertig.add(i); const k = (i + 1) % N, r = randstueck(a, B[i].i, laenge(i), hol(i).s, hol(k).s), z = mitte ? i : paar[k].j; for (let q = 0; q < r.length; q += 2) zu(r[q], r[q + 1]); naht(mitte ? [...mitte[k], ...umgekehrt(mitte[i])] : paar[k].c, a, mitte ? [B[k].a, B[(i + N - 1) % N].a] : [B[k].a], hol(k), hol(z), zu, dran); i = z; } if (a && c.length > 8) alle.push({ a, c });
    }
  }
  return alle;
}
/** Setzt die Flächen rings um die Lücke darin fort. Ergebnis: {els, z: Platz der obersten Quelle, loch} */
async function flaechen(Z) {
  const { G } = Z, loch = G.innen.some(Boolean), F = Z.blaetter.filter((t) => t.breit || ((t.el.t === 'p' || t.el.t === 'f') && t.el.f && !Z.klein(t.box))).filter((t) => hits(t.box, grow(G.box, 60))).reverse(); if (!F.length) return { els: [], z: -1, loch };
  // Füllung an einem Ort: von der obersten Fläche bis zur ersten deckenden
  const lagen = (x, y) => { const o = []; for (const t of F) if (t.fuellt(x, y)) { o.push(t); if (deckend(t) || o.length > 3) break; } return o; }, merk = new Map(), bei = (x, y) => { const l = lagen(x, y), k = l.map(sorte).join('|'); if (k && !merk.has(k)) merk.set(k, l); return k; };
  // Gehört jede Kante nur zu einer Fläche, die über oder neben den anderen liegt, wird jede für sich ergänzt. Wo zwei aneinanderstoßen, teilen sie sich eine Kante
  let einzeln = true; const ohne = (a, b) => a.filter((t) => !b.includes(t)).length; for (const [i, z] of G.zuege.entries()) {
    if (G.innen[i]) continue; const { U, ort } = rand(z), n = clamp(Math.round(U / 3), 24, 800); let vor = null; for (let k = 0; k <= n; k++) { const [x, y] = ort((k / n) * U, 1.5), l = F.filter((t) => t.fuellt(x, y)); bei(x, y); if (vor && ohne(l, vor) + ohne(vor, l) > 1) einzeln = false; vor = l; } await Z.atme();
  }
  const alle = []; if (!einzeln) for (const { a, c } of await zerteile(Z, bei, (a) => (a && deckend(merk.get(a).at(-1)) ? merk.get(a).at(-1).nr : -1))) alle.push([merk.get(a), c]); else {
    // Obere Flächen reichen am Rand weiter hinaus als untere, sonst schimmert dort eine Haarlinie durch. Durchscheinendes endet mit dem, worauf es liegt
    let raus = 0.6; const unten = []; for (const t of [...new Set([...merk.values()].flat())].sort((a, b) => a.nr - b.nr)) { const r = deckend(t) ? raus : (x, y) => unten.findLast(([u]) => u.fuellt(x, y))?.[1] ?? 0; for (const { c } of await zerteile(Z, (x, y) => (t.fuellt(x, y) ? 'x' : ''), () => -1, r)) alle.push([[t], c]); if (deckend(t)) { unten.push([t, raus]); raus += 0.8; } }
  }
  // Nur, wo wirklich etwas fehlt: Eine Fläche, die heil unter der Lücke liegt, bekommt keine zweite
  const els = [], proben = Z.gitter.map(([x, y]) => [x, y, lagen(x, y)]); let z = -1; for (const [l, c] of alle) {
    const v = []; for (let i = 2; i + 5 < c.length; i += 6) for (let k = 0; k < 6; k++) v.push(...punkt(c, i - 2, k / 6)); const drin = proben.filter(([x, y]) => inPoly(v, x, y)); if (!drin.length) continue;
    for (const t of l) { const s = sorte(t), fehlt = drin.filter(([, , q]) => !q.some((u) => sorte(u) === s || (deckend(u) && u.nr > t.nr))).length / drin.length; if (fehlt > (deckend(t) ? 0.015 : 0.4)) { els.push([einzeln || deckend(t) ? t.nr : 1e9 + t.nr, feld(t, c)]); z = Math.max(z, t.haupt); } }
  } return { els: els.sort((a, b) => a[0] - b[0]).map((x) => x[1]), z, loch };
}
/** Schwingt die Linie draußen so, dass eine glatte Verbindung der Länge l nicht zu ihr passt (Wellen, Zickzack)? Gemessen am Abstand von der besten Parabel */
function unstet({ p }, l) {
  const q = []; let s = 0; for (let i = 0; i < p.length && s < l; i += 4) { if (i) s += Math.hypot(p[i] - p[i - 4], p[i + 1] - p[i - 3]); q.push([s, p[i], p[i + 1]]); } if (s < 0.4 * l || q.length < 8) return false;
  // Zueinander senkrechte Grundkurven abziehen: fest, gerade, gekrümmt
  const f = [() => 1, (t) => t, (t) => t * t].map((g) => q.map(([t]) => g((2 * t) / s - 1))), mal = (a, b) => a.reduce((z, v, i) => z + v * b[i], 0); for (let i = 0; i < 3; i++) for (let j = 0; j < i; j++) { const k = mal(f[i], f[j]) / mal(f[j], f[j]); f[i] = f[i].map((v, z) => v - k * f[j][z]); }
  let r = 0; for (const c of [1, 2]) { let v = q.map((x) => x[c]); for (const g of f) { const k = mal(v, g) / (mal(g, g) || 1); v = v.map((x, i) => x - k * g[i]); } r += mal(v, v); } return Math.sqrt(r / q.length) > Math.max(1, 0.012 * s);
}
/** Linien und Flächen verbinden, Flächen unter Strichen */
async function verbinde(Z) {
  const { G } = Z, F = await flaechen(Z), E = Z.enden, P = await paare(Z, E), striche = Z.heil.map((x) => x[1]); let krumm = 0; for (const p of P) { if (p.g.l > 12 && (unstet(p.A, p.g.l) || unstet(p.B, p.g.l))) krumm++; if (p.g.l < 0.6 * Math.min(p.A.w, p.B.w) && p.A.natur && p.B.natur) continue; const s = bruecke(G, p, F.els.length > 0); if (s) striche.push(s); }
  // Mit Löchern im Gebiet müssen die Flächen beschnitten werden, sonst decken sie zu, was darin steht
  const erg = { teile: F.loch ? F.els : [], ganz: F.loch ? striche : [...F.els, ...striche], offen: E.length - 2 * P.length, enden: E.length, glatt: P.length > 0 && 2 * P.length === E.length && krumm <= 0.2 * P.length, unter: darueber(Z, F.els.length ? F.z : -1) }; return erg.teile.length + erg.ganz.length ? erg : null;
}

// ---------- Ablauf ----------
const gemerkt = new WeakMap();
/** Zeichnung für dieses Gebiet vorbereiten. Für weitere Varianten bleibt alles Gerechnete stehen */
function bereite(items, gebiet, male) {
  const alt = gemerkt.get(gebiet.subs); if (alt && alt.items.length === items.length && alt.items.every((e, i) => e === items[i]) && alt.G.m.every((v, i) => v === gebiet.m[i])) { alt.male = male; return alt; }
  const G = flaeche(gebiet), Z = { G, male, atme: atmer(), items: items.slice(), da: [], gitter: [], viele: 0, klein: (b) => laengste(b) < 0.7 * G.mi }, weit = grow(G.box, 8 * G.gr + 60), nah = grow(G.box, G.gr + 60); gemerkt.set(gebiet.subs, Z); if (!G.zuege.length || G.A <= 4) return Z;
  items.forEach((e, haupt) => { const el = sauber(e); if (!el) return; Z.viele++; const T = G.lok(el.m), b = scaleOf(T) > 0 ? boxOf(T, kasten(el, sichtBox)) : emptyBox(); if (isEmpty(b) || !hits(b, weit)) return; let g; Z.da.push({ el, b, haupt, get genau() { return (g ||= boxOf(T, kasten(el, localBox))); } }); });
  const st = Math.sqrt(G.A / 500); for (let y = G.box[1] + st / 2; y < G.box[3]; y += st) for (let x = G.box[0] + st / 2; x < G.box[2]; x += st) if (G.drin(x, y)) Z.gitter.push([x, y]);
  const breitens = (t) => { t.breit = t.el.t === 's' && !['spray', 'stamp'].includes(brushOf(t.el.b).kind) && t.el.s * t.k > 0.6 * G.mi; return t; };
  let bl, st_, en; Object.defineProperties(Z, { enden: { get: () => (en ||= enden(Z)) }, stuecke: { get: () => (st_ ||= zerlege(G, Z.da, weit, Z.klein).map(breitens)) }, blaetter: { get: () => { if (!bl) { bl = zerlege(G, Z.da.filter((e) => hits(e.b, nah)), nah); bl.forEach(breitens); } return bl; } } }); return Z;
}
/**
 * Setzt die Umgebung in der Lücke fort.
 * items: Elemente in Weltmaßen, unterstes zuerst. gebiet: {m: Maß des Gebiets -> Welt, subs: Umriss}. opt: {art: 'auto' | 'muster' | 'linien', nr: Variante, male(items, S, w, h) -> ImageData}
 * Ergebnis in den Maßen des Gebiets: {art, teile: am Gebiet zu beschneiden, ganz: unbeschnitten darüber, varianten,
 * unter: Kennung des Elements, unter das alles gehört, weil es in der Lücke noch steht (null: obenauf)} oder {leer: Grund}.
 */
export async function ergaenze(items, gebiet, { art = 'auto', nr = 0, male } = {}) {
  const Z = bereite(items, gebiet, male), { G } = Z; if (!G.zuege.length || G.A <= 4) return { leer: 'Die markierte Fläche ist zu klein.' }; if (!Z.viele) return { leer: 'Hier gibt es keine Vektorelemente, die sich fortsetzen lassen.' }; if (!Z.da.length) return { leer: 'Rund um die markierte Fläche ist nichts gezeichnet.' };
  const linien = async () => { if (Z.linien === undefined) Z.linien = await verbinde(Z); return Z.linien ? [{ art: 'linien', erg: Z.linien }] : []; };
  // Von den Mustern nur, was an den Linien ringsum anschließt und nicht viel schlechter passt als das beste
  const muster = async () => { if (!Z.muster) { let m = await stellen(Z, 2.4); if (!m.einfarbig && !m.ganz && !(m.v < 0.3)) { const n = await stellen(Z, 6.5); if (n.k.length && !(n.v > (m.v ?? Infinity) * 0.8)) m = n; } Z.muster = []; Z.fehler = m.v; for (const { d, v } of m.k) { const erg = await hole(Z, d, v); if (erg) Z.muster.push({ art: 'muster', erg, v }); } const beste = Math.min(...Z.muster.map((x) => x.v)), offen = Math.min(...Z.muster.map((x) => x.erg.offen)); Z.muster = Z.muster.filter((x) => x.v <= 1.5 * beste + 0.05 && x.erg.offen <= offen); } return Z.muster; };
  // Viele kleine Formen ringsum sind ein Muster. Sonst müssen Stelle und Rand wirklich zusammenpassen
  const klein = Z.stuecke.filter((t) => Z.klein(t.box) && hits(t.box, grow(G.box, 0.6 * G.mi))).length > 2, gute = (M, v) => (klein ? M : M.filter((m) => m.v < v)); let reihe;
  if (art === 'linien') { reihe = await linien(); if (!reihe.length) reihe = gute(await muster(), 0.4); } else if (art === 'muster') { reihe = gute(await muster(), 0.6); if (!reihe.length) reihe = await linien(); }
  else {
    // Reißt hier nichts ab und liegt ringsum kein Muster aus kleinen Formen, fehlt auch nichts. Linien treffen die Enden genau: Finden alle glatt ihren Anschluss, gehen sie vor, finden ihn fast alle, muss ein Muster schon sehr gut passen. Ein Muster, das Linien offen lässt, steht hinter glatten Anschlüssen und zählt nur, wenn es kleine Formen ergänzt
    const L = await linien(), l = Z.linien, M = klein || l || Z.enden.length ? await muster() : []; if (klein) reihe = l?.glatt ? [...M.filter((m) => !m.erg.offen), ...L, ...M.filter((m) => m.erg.offen && m.erg.formen)] : M.length ? M : L; else if (l?.glatt) reihe = [...L, ...gute(M, 0.4).filter((m) => !m.erg.offen)]; else reihe = Z.fehler < (l && l.offen <= 0.25 * l.enden ? 0.2 : 0.4) ? [...M, ...L] : [...L, ...gute(M, 0.4)];
  }
  const n = reihe.length; if (!n) return { leer: 'Hier reißt nichts ab, was sich fortsetzen ließe.' }; const r = reihe[(((nr | 0) % n) + n) % n]; return { art: r.art, teile: r.erg.teile.map(reId), ganz: r.erg.ganz.map(reId), varianten: n, unter: r.erg.unter ?? null };
}
