// Inhaltsbasiertes Füllen für nasse Farbe und Acryl. Ergänzt wird am Rezept, nie mit einem Bild:
//   Radiertes wird wieder geschlossen, wenn darunter Farbe liegt, die zur Umgebung passt.
//   Acryl     Die Handgriffe einer passenden Stelle nebenan ergeben einen Guss, beschnitten an einer Naht, die möglichst dort verläuft, wo
//             beide Seiten gleich aussehen. Kleine Züge schieben die Farbgrenzen des Stücks genau auf die vorhandenen.
//   Aquarell  Flicken im Pigmentfeld (aquarell.js, el.fl) übernehmen Farbe von nebenan oder setzen den Rand glatt nach innen fort.
// Gerechnet wird wie in umgebung.js in den Maßen des Gebiets.
import { mul, inv, apply, scaleOf, uid, clamp, emptyBox, union, grow, hits, boxOf, isEmpty } from './geom.js';
import { flaeche, maske, stellen, duenne, atmer } from './umgebung.js';
import { acrylBox, acrylFarbe, mitgenommen, KR, MI } from './acryl.js';
import { baue, sieb, alle } from './spur.js';
import { flach } from './radwerk.js';
import { drin, ringe } from './flaeche.js';
import { istNass, flicke, flickbar } from './aquarell.js';
import { localBox } from './scene.js';
import { wachse, umriss, weite, putze } from './gebiet.js';

/** Größte Seite des Vergleichsbilds, Zahl der Lösungen, Rand in Bildschirmpunkten, in dem Wulst und Saum einer Kante liegen */
const BILD = 220, VARIANTEN = 5, SAUM = 5;
export const istAcryl = (e) => e.t === 'a', istWasser = (e) => istNass(e) || ((e.t === 'p' || e.t === 'f') && e.fu?.a === 'aqua');
const rund = (v) => +v.toPrecision(9), dreh = (M, x, y) => [M[0] * x + M[2] * y, M[1] * x + M[3] * y];
const kasten = (e) => (e.t === 'a' ? (e.form ? schnitt(acrylBox(e), ringe(e.form).b) : acrylBox(e)) : localBox(e)), schnitt = (a, b) => [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])];
const legeUm = (subs, M) => subs.map(({ c, z }) => { const o = []; for (let i = 0; i < c.length; i += 2) o.push(...apply(M, c[i], c[i + 1]).map(rund)); return { c: o, z }; });

/** Farben einer Art in der Zeichnung, auch in Gruppen: [{el, M: Lage in der Welt, frei: darf geändert werden}] */
function* teile(e, M, gehoert, frei) { if (gehoert(e)) yield { el: e, M, frei }; else if (e.t === 'g') for (const c of e.c) yield* teile(c, mul(M, c.m), gehoert, frei); }
/** Dasselbe Element mit ausgetauschten Teilen. tausch: Map vorher -> nachher */
export const tausche = (e, tausch) => { const n = tausch.get(e); if (n) return n; if (e.t !== 'g') return e; let ch = false; const c = e.c.map((x) => { const y = tausche(x, tausch); if (y !== x) ch = true; return y; }); return ch ? { ...e, c } : e; };

/** Ohne die Radierspuren, deren Mitte in der Lücke liegt. T: Element -> Gebiet */
export function heile(el, T, G) {
  let neu = el; const in_ = (x, y) => G.drin(...apply(T, x, y));
  if (el.weg) { const w = []; for (let i = 0; i < el.weg.length; i += 3) if (!in_(el.weg[i], el.weg[i + 1])) w.push(el.weg[i], el.weg[i + 1], el.weg[i + 2]); if (w.length < el.weg.length) { neu = { ...neu, weg: w }; if (!w.length) delete neu.weg; } }
  if (el.t === 'a' && el.ops.some((o) => o[0] === 4)) { const ops = el.ops.filter((o, i) => { if (o[0] !== 4) return true; const spaeter = el.ops.slice(i + 1).flatMap((q) => (q[0] < 6 ? [q] : flach([q]))); return !in_(...mitgenommen(spaeter, 0, o[1], o[2])); }); if (ops.length < el.ops.length) neu = { ...neu, ops }; }
  if (el.rad) {
    let ch = false; const rad = []; for (const s of el.rad) {
      const A = s.m ? mul(T, s.m) : T, { p, r } = s, da = (x, y) => G.drin(...apply(A, x, y)); if (p.length < 4) { if (da(p[0], p[1])) ch = true; else rad.push(s); continue; }
      const stuecke = []; let q = []; for (let i = 0; i < p.length; i += 2) { const n = i ? Math.max(1, Math.ceil(Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]) / (r * 0.3))) : 1; for (let k = 1; k <= n; k++) { const x = i ? p[i - 2] + ((p[i] - p[i - 2]) * k) / n : p[0], y = i ? p[i - 1] + ((p[i + 1] - p[i - 1]) * k) / n : p[1]; if (da(x, y)) { ch = true; if (q.length) stuecke.push(q); q = []; } else if (k === n || !q.length) q.push(x, y); else if (da(p[i - 2] + ((p[i] - p[i - 2]) * (k + 1)) / n, p[i - 1] + ((p[i + 1] - p[i - 1]) * (k + 1)) / n)) q.push(x, y); } } if (q.length) stuecke.push(q);
      if (stuecke.length === 1 && stuecke[0].length === p.length) rad.push(s); else for (const q of stuecke) rad.push({ ...s, p: q.map(rund) });
    } if (ch) { neu = { ...neu, rad }; if (!rad.length) delete neu.rad; }
  } return neu;
}

// ---------- Bilder ----------
/** Ein großes Bild der Teile, aus dem alle Ausschnitte stammen: Güsse und Pfützen rechnen sonst bei jedem Vergleich von vorn */
class Vorlage {
  constructor(G, els, box, male, q) { Object.assign(this, { G, els, box, male, q, gross: null }); }
  async #hole(b) {
    const g = this.gross, v = schnitt(b, this.box); if (v[2] <= v[0] || v[3] <= v[1]) return null; if (g && v[0] >= g.b[0] - 1e-6 && v[1] >= g.b[1] - 1e-6 && v[2] <= g.b[2] + 1e-6 && v[3] <= g.b[3] + 1e-6) return g;
    const B = g ? union(g.b, v) : v, L = Math.max(B[2] - B[0], B[3] - B[1]), q = Math.min(this.q, 1500 / L), w = Math.max(1, Math.ceil((B[2] - B[0]) * q)), h = Math.max(1, Math.ceil((B[3] - B[1]) * q)), { data } = await this.male(this.els, mul([q, 0, 0, q, -B[0] * q, -B[1] * q], this.G.J), w, h);
    const f = new Float32Array(w * h * 4); for (let i = 0; i < f.length; i += 4) { const a = data[i + 3] / 255; f[i] = data[i] * a; f[i + 1] = data[i + 1] * a; f[i + 2] = data[i + 2] * a; f[i + 3] = data[i + 3]; } return (this.gross = { b: B, stufen: [{ f, w, h, q }] });
  }
  /** Wie male(): Bild des Ausschnitts, S: Welt -> Bildpunkt */
  bild = async (_, S, w, h) => {
    const N = mul(S, this.G.m), q = N[0], x0 = -N[4] / q, y0 = -N[5] / q, data = new Uint8ClampedArray(w * h * 4), g = await this.#hole([x0, y0, x0 + w / q, y0 + h / q]); if (!g) return { data, width: w, height: h };
    let n = 0; while (g.stufen[0].q / 2 ** (n + 1) >= q * 0.99) n++; for (let i = g.stufen.length; i <= n; i++) { const a = g.stufen[i - 1], W = Math.max(1, a.w >> 1), H = Math.max(1, a.h >> 1), f = new Float32Array(W * H * 4); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let e = 0; e < 4; e++) f[(y * W + x) * 4 + e] = (a.f[(2 * y * a.w + 2 * x) * 4 + e] + a.f[(2 * y * a.w + Math.min(a.w - 1, 2 * x + 1)) * 4 + e] + a.f[(Math.min(a.h - 1, 2 * y + 1) * a.w + 2 * x) * 4 + e] + a.f[(Math.min(a.h - 1, 2 * y + 1) * a.w + Math.min(a.w - 1, 2 * x + 1)) * 4 + e]) / 4; g.stufen.push({ f, w: W, h: H, q: a.q / 2 }); }
    const s = g.stufen[n], c = [0, 0, 0, 0]; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const u = (x0 + (x + 0.5) / q - g.b[0]) * s.q - 0.5, v = (y0 + (y + 0.5) / q - g.b[1]) * s.q - 0.5, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j; if (i < -1 || j < -1 || i >= s.w || j >= s.h) continue; c.fill(0);
      for (const [k, l, z] of [[i, j, (1 - a) * (1 - b)], [i + 1, j, a * (1 - b)], [i, j + 1, (1 - a) * b], [i + 1, j + 1, a * b]]) if (k >= 0 && l >= 0 && k < s.w && l < s.h) { const o = (l * s.w + k) * 4; for (let e = 0; e < 4; e++) c[e] += s.f[o + e] * z; }
      if (c[3] > 0.2) { const o = (y * w + x) * 4, z = 255 / c[3]; data[o] = c[0] * z; data[o + 1] = c[1] * z; data[o + 2] = c[2] * z; data[o + 3] = c[3]; }
    } return { data, width: w, height: h };
  };
}
const alsFarbe = ({ data: d }) => { const o = new Float32Array(d.length); for (let i = 0; i < d.length; i += 4) { const a = d[i + 3] / 255; o[i] = (d[i] / 255) * a; o[i + 1] = (d[i + 1] / 255) * a; o[i + 2] = (d[i + 2] / 255) * a; o[i + 3] = a; } return o; };
const abstand = (A, i, B, j) => Math.sqrt((A[i] - B[j]) ** 2 + (A[i + 1] - B[j + 1]) ** 2 + (A[i + 2] - B[j + 2]) ** 2 + (A[i + 3] - B[j + 3]) ** 2);

// ---------- Naht ----------
/**
 * Billigster Schnitt zwischen kern (2: muss zum Stück) und außen (0) im erlaubten Bereich (1). preis: je Bildpunkt, wie verschieden beide
 * Seiten dort aussehen. Ergebnis: Maske des Stücks. Fluss nach Dinic, die Wege sind kurz, weil der Bereich ein Band ist
 */
export function naht(art, preis, w, h) {
  const N = w * h, R = [1, -1, w, -w], rest = new Float32Array(N * 4), D = new Int32Array(N), zeiger = new Uint8Array(N), st = new Int32Array(N), aus = new Uint8Array(N), quellen = []; for (let i = 0; i < N; i++) { if (!art[i]) continue; const x = i % w; for (let r = 0; r < 4; r++) { const j = i + R[r]; if ((r === 0 && x === w - 1) || (r === 1 && !x) || j < 0 || j >= N) continue; rest[i * 4 + r] = art[i] === 2 && art[j] === 2 ? 0 : 0.02 + preis[i] + preis[j]; } if (art[i] === 2) quellen.push(i); }
  const breit = () => { D.fill(-1); let n = 0, ziel = false; for (const i of quellen) { D[i] = 0; st[n++] = i; } for (let k = 0; k < n; k++) { const i = st[k]; if (!art[i]) { ziel = true; continue; } for (let r = 0; r < 4; r++) { if (!(rest[i * 4 + r] > 1e-4)) continue; const j = i + R[r]; if (D[j] < 0) { D[j] = D[i] + 1; st[n++] = j; } } } return ziel; };
  if (!quellen.length) return aus; const weg = new Int32Array(N), kante = new Uint8Array(N);
  while (breit()) { zeiger.fill(0); for (const q of quellen) for (;;) {
    let n = 0, i = q, gut = true; while (art[i]) { let r = zeiger[i]; for (; r < 4; r++) { if (rest[i * 4 + r] > 1e-4) { const j = i + R[r]; if (D[j] === D[i] + 1) break; } } zeiger[i] = r; if (r === 4) { if (!n) { gut = false; break; } i = weg[--n]; zeiger[i]++; continue; } weg[n] = i; kante[n++] = r; i += R[r]; } if (!gut) break;
    let f = Infinity; for (let k = 0; k < n; k++) f = Math.min(f, rest[weg[k] * 4 + kante[k]]); for (let k = 0; k < n; k++) { rest[weg[k] * 4 + kante[k]] -= f; const j = weg[k] + R[kante[k]]; if (art[j]) rest[j * 4 + (kante[k] ^ 1)] += f; }
  } } for (let i = 0; i < N; i++) aus[i] = art[i] && D[i] >= 0 ? 1 : 0; return aus;
}

// ---------- Acryl ----------
/** Farbe des obersten Gusses an einem Ort im Gebiet oder null */
function farbeBei(T, x, y) { for (let i = T.length - 1; i >= 0; i--) { const { el, J, k } = T[i], [u, v] = apply(J, x, y); if (el.form && !drin(el.form, u, v)) continue; if (el.weg) { let weg = false; for (let e = 0; e < el.weg.length && !weg; e += 3) weg = Math.hypot(u - el.weg[e], v - el.weg[e + 1]) < el.weg[e + 2]; if (weg) continue; } const c = acrylFarbe(el, u, v); if (c) return c; } return null; }
/** Zug rückwärts: Woher kommt, was jetzt bei p liegt? Dieselbe Rechnung wie Handgriff [1, …] in acryl.js */
const zurueck = (zuege, p) => { let [x, y] = p; for (let i = zuege.length - 1; i >= 0; i--) { const [, X, Y, u, v, R] = zuege[i], a = x - X, b = y - Y, q = (a * a + b * b) / (R * R); if (q > 9) continue; const g = Math.exp(-q), c = (2 * (u * b - v * a)) / (R * R); x -= g * (u - b * c); y -= g * (v + a * c); } return [x, y]; };
/** Punkte im Abstand von rund st auf den Umrissen, je Zug [x, y, …] */
function punkte(subs, st) { return ringe(subs).r.map((p) => { const o = []; let rest = 0; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) { const dx = p[i] - p[j], dy = p[i + 1] - p[j + 1], l = Math.hypot(dx, dy); let t = rest; for (; t < l; t += st) o.push([p[j] + (dx * t) / l, p[j + 1] + (dy * t) / l]); rest = t - l; } return o; }).filter((p) => p.length > 8); }
/** Wechsel der Farbe entlang eines Zugs: [{i: Stelle mit Bruchteil, a, b}]. Haarfeines zählt nicht */
function wechsel(F) { const n = F.length, o = []; for (let i = 0; i < n; i++) { const j = (i + 1) % n; if (F[i] === F[j]) continue; if (F[(i + 2) % n] === F[i]) { i++; continue; } o.push({ i: i + 0.5, a: F[i], b: F[j] }); } return o; }
/** Züge, die die Farbgrenzen des Stücks an der Naht auf die vorhandenen schieben. soll, ist: Farbe an einem Ort */
function richteAus(zuege, soll, ist, st) {
  const Z = []; for (let runde = 0; runde < 3; runde++) {
    let viel = 0; for (const { p, S } of zuege) {
      const n = p.length, A = wechsel(S), B = wechsel(p.map((q) => ist(...zurueck(Z, q)))), paare = [], um = (d) => ((((d + n / 2) % n) + n) % n) - n / 2;
      for (const a of A) for (const b of B) if (a.a === b.a && a.b === b.b) { const d = um(b.i - a.i); if (Math.abs(d) * st < 14) paare.push({ a, b, d: Math.abs(d) }); } const da = new Set();
      for (const { a, b } of paare.sort((x, y) => x.d - y.d)) {
        if (da.has(a) || da.has(b)) continue; da.add(a).add(b); const ort = (i, f) => { const k = Math.floor(i) % n, l = (k + 1) % n; let u = 0, v = 1; const [x0, y0] = p[k], [x1, y1] = p[l], c = f(x0, y0); for (let e = 0; e < 7; e++) { const m = (u + v) / 2; if (f(x0 + (x1 - x0) * m, y0 + (y1 - y0) * m) === c) u = m; else v = m; } const m = (u + v) / 2; return [x0 + (x1 - x0) * m, y0 + (y1 - y0) * m]; };
        const P = ort(a.i, soll), Q = ort(b.i, (x, y) => ist(...zurueck(Z, [x, y]))), u = P[0] - Q[0], v = P[1] - Q[1], l = Math.hypot(u, v); if (l < 0.02 || l > 16) continue; let eng = Infinity; for (const o of A) if (o !== a) eng = Math.min(eng, Math.abs(um(o.i - a.i)) * st); viel++; Z.push([1, P[0], P[1], u, v, clamp(Math.max(2.2 * l, eng * 0.45), 1.5, 22)]);
      }
    } if (!viel) break;
  } return Z;
}
/** Guss aus den Handgriffen von t, um -d verschoben, beschnitten an subs */
function stueck(t, d, zuege, subs) {
  const M = t.T.slice(), J = inv(t.T), k = t.k; M[4] -= d[0]; M[5] -= d[1]; const K = inv(M), form = legeUm(subs, K), b = grow(ringe(form).b, 6 / k), F = flach(t.el.ops); let ops = t.el.ops;
  // Nur, was in diesem Ausschnitt etwas bewirkt. Spirograph und Füllung lassen sich nur ganz mitnehmen
  if (F === ops) { const { z, n } = baue(ops), l = new Int32Array(n), m = sieb(z, alle(n), n, b[0], b[1], b[2], b[3], l); ops = Array.from(l.subarray(0, m)).sort((x, y) => x - y).map((i) => ops[i]); }
  if (!ops.some((o) => [0, 6, 7].includes(o[0]))) return null; const um = zuege.map(([, x, y, u, v, R]) => [1, ...apply(K, x, y), ...dreh(J, u, v), R / k].map(rund));
  return { id: uid(), t: 'a', m: M, ops: [...ops, ...um], mi: t.el.mi ?? MI, kr: t.el.kr ?? KR, form, ...(t.el.o != null && { o: t.el.o }) };
}
/**
 * Setzt Felder aus dem Rand der Maske M glatt ins Innere fort, auch in ihrer Richtung (gespannte Platte, Δ²u = κΔu): Nahe am
 * Rand zählt die Richtung, weiter innen gleicht die Spannung aus, sonst schwängen große Flächen über. kappa: (Bildpunkt / Reichweite)². F: ein Feld je Farbe, außerhalb von M
 * bekannt. Gerechnet wird von grob nach fein, darum genügen auf jeder Stufe wenige Durchgänge
 */
function platte(F, M, w, h, kappa) {
  if (w > 24 && h > 24) { // gröbere Stufe als Startwert
    const W = (w + 1) >> 1, H = (h + 1) >> 1, m = new Uint8Array(W * H), G = F.map(() => new Float32Array(W * H)); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let n = 0; const s = F.map(() => 0); for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const X = Math.min(w - 1, 2 * x + a), Y = Math.min(h - 1, 2 * y + b), i = Y * w + X; if (M[i]) continue; n++; F.forEach((f, k) => { s[k] += f[i]; }); } if (n) G.forEach((g, k) => { g[y * W + x] = s[k] / n; }); else m[y * W + x] = 1; }
    platte(G, m, W, H, 4 * kappa); for (let i = 0; i < M.length; i++) if (M[i]) { const u = clamp(((i % w) - 0.5) / 2, 0, W - 1.001), v = clamp((((i / w) | 0) - 0.5) / 2, 0, H - 1.001), x = u | 0, y = v | 0, a = u - x, b = v - y, j = y * W + x; F.forEach((f, k) => { const g = G[k]; f[i] = (g[j] * (1 - a) + g[j + 1] * a) * (1 - b) + (g[j + W] * (1 - a) + g[j + W + 1] * a) * b; }); }
  } else for (const f of F) { let s = 0, n = 0; for (let i = 0; i < M.length; i++) if (!M[i]) { s += f[i]; n++; } for (let i = 0; i < M.length; i++) if (M[i]) f[i] = s / Math.max(1, n); }
  const l = []; for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) if (M[y * w + x]) l.push(y * w + x); const zahl = w > 24 ? 24 : 160;
  for (const f of F) { if (w <= 24) for (let n = 0; n < 60; n++) for (const i of l) f[i] += 1.5 * ((f[i - 1] + f[i + 1] + f[i - w] + f[i + w]) / 4 - f[i]); for (let n = 0; n < zahl; n++) { const rueck = n & 1; for (let e = 0; e < l.length; e++) { const i = l[rueck ? l.length - 1 - e : e], v = ((8 + kappa) * (f[i - 1] + f[i + 1] + f[i - w] + f[i + w]) - 2 * (f[i - w - 1] + f[i - w + 1] + f[i + w - 1] + f[i + w + 1]) - f[i - 2] - f[i + 2] - f[i - 2 * w] - f[i + 2 * w]) / (20 + 4 * kappa); f[i] += 1.2 * (v - f[i]); } } }
}
/** Farbgrenzen laufen vom Rand aus glatt weiter und treffen sich innen: je Farbe ein einfarbiger Guss, beschnitten an seiner Fläche. subs: was ersetzt wird */
async function fliesse(Z, subs) {
  const { G, atme } = Z, X = grow(ringe(subs).b, 14), q = Math.min(3, 400 / Math.max(X[2] - X[0], X[3] - X[1])), w = Math.ceil((X[2] - X[0]) * q), h = Math.ceil((X[3] - X[1]) * q), N = w * h, M = new Uint8Array(N), farben = [], L = new Int16Array(N).fill(-1), g = flaeche({ m: G.m, subs });
  M.set(maske(g, q, X[0], X[1], w, h)); const D = weite(Uint8Array.from(M, (v) => 1 - v), w, h), r = 4, band = (2 * r + 3) * 5; for (let i = 0; i < N; i++) { if (M[i] || D[i] > band) continue; if (!(i % 2000)) await atme(); const c = farbeBei(Z.teile, X[0] + ((i % w) + 0.5) / q, X[1] + (((i / w) | 0) + 0.5) / q); let k = farben.indexOf(c); if (k < 0) k = farben.push(c) - 1; L[i] = k; }
  if (!farben.length || farben.length > 40) return null; const zahl = farben.map(() => 0); for (let i = 0; i < N; i++) if (L[i] >= 0 && D[i] <= 10) zahl[L[i]]++; const rand = zahl.reduce((a, b) => a + b, 0), wer = farben.map((c, k) => k).filter((k) => zahl[k] > 0); if (!wer.length || (farben.indexOf(null) >= 0 && zahl[farben.indexOf(null)] > 0.6 * rand)) return null;
  // Weiche Zugehörigkeit zu jeder Farbe, gemittelt nur über das, was außen wirklich da ist
  const kern = Array.from({ length: r + 1 }, (_, i) => Math.exp((-i * i) / 6)), F = []; for (const k of wer) {
    await atme(); const f = new Float32Array(N); for (let i = 0; i < N; i++) { if (M[i] || D[i] > 20) continue; const x = i % w, y = (i / w) | 0; let s = 0, n = 0; for (let v = -r; v <= r; v++) for (let u = -r; u <= r; u++) { if (x + u < 0 || x + u >= w || y + v < 0 || y + v >= h) continue; const j = i + v * w + u; if (L[j] < 0) continue; const z = kern[Math.abs(u)] * kern[Math.abs(v)]; n += z; if (L[j] === k) s += z; } f[i] = n ? s / n : 0; } F.push(f);
  }
  await atme(); platte(F, M, w, h, (1 / (q * 9)) ** 2); await atme();
  const wahl = new Int16Array(N).fill(-1); for (let i = 0; i < N; i++) { if (M[i]) { let m = -Infinity; F.forEach((f, k) => { if (f[i] > m) { m = f[i]; wahl[i] = wer[k]; } }); } else if (L[i] >= 0 && D[i] <= 7) wahl[i] = L[i]; }
  // Inseln ohne Verbindung zum Rand gibt es nur aus der Rechnung: Die Farben ringsum schließen sich darüber
  const fest = new Uint8Array(N), kette = []; for (let i = 0; i < N; i++) if (!M[i] && wahl[i] >= 0) { fest[i] = 1; kette.push(i); }
  const nachbarn = (i) => { const x = i % w; return [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w < N ? i + w : -1]; }; for (let e = 0; e < kette.length; e++) for (const j of nachbarn(kette[e])) if (j >= 0 && M[j] && !fest[j] && wahl[j] === wahl[kette[e]]) { fest[j] = 1; kette.push(j); }
  for (let e = 0; e < kette.length; e++) for (const j of nachbarn(kette[e])) if (j >= 0 && M[j] && !fest[j]) { fest[j] = 1; wahl[j] = wahl[kette[e]]; kette.push(j); }
  // Größte Fläche zuerst. Sie reicht unter die späteren, damit an keiner Grenze Papier durchscheint
  const gross = new Map(); for (const k of wahl) if (k >= 0) gross.set(k, (gross.get(k) || 0) + 1); const folge = [...gross].sort((a, b) => b[1] - a[1]).map(([k]) => k).filter((k) => farben[k] != null), rang = new Map(folge.map((k, i) => [k, i])), neu = [];
  for (const k of folge) { const m = Uint8Array.from(wahl, (v) => (v === k ? 1 : 0)); wachse(m, w, h, 3, (i) => rang.get(wahl[i]) > rang.get(k)); putze(m, w, h, 5 * q * q, true); const form = legeUm(umriss(m, w, h), [1 / q, 0, 0, 1 / q, X[0], X[1]]); if (form.length) { const b = ringe(form).b; neu.push({ id: uid(), t: 'a', m: [1, 0, 0, 1, 0, 0], ops: [[0, rund((b[0] + b[2]) / 2), rund((b[1] + b[3]) / 2), rund(Math.hypot(b[2] - b[0], b[3] - b[1]) * 0.6 + 4), farben[k]]], mi: MI, kr: 0, form }); } }
  return neu.length ? { art: 'linien', neu, grenzen: punkte(subs, 1).reduce((s, p) => s + wechsel(p.map((o) => farbeBei(Z.teile, ...o))).length, 0) } : null;
}
/** Lösungen für Acryl. Z: {G, T, H: heile Teile, male, atme, fest: Maske …} */
async function guesse(Z, B, ersetzen) {
  const { G, atme } = Z, { A, w, h, q, x0, y0, O, fehlt } = B, N = w * h, st = 0.7, da = Z.heil;
  // Was unbedingt ersetzt werden muss: die Lücke samt dem Wulst an ihrem Rand, sonst die Mitte des Gebiets
  const bereich = O.slice(); if (B.weiter) wachse(bereich, w, h, Math.ceil((SAUM + 2) * q), () => true); const art = new Uint8Array(N), nah = weite(Uint8Array.from(fehlt, (v) => 1 - v), w, h), tief = weite(bereich, w, h); let max = 0; for (let i = 0; i < N; i++) if (bereich[i] && tief[i] > max) max = tief[i];
  for (let i = 0; i < N; i++) if (bereich[i]) { const x = i % w, y = (i / w) | 0; art[i] = x && y && x < w - 1 && y < h - 1 ? (B.luecke ? nah[i] <= SAUM * q * 5 && tief[i] > 5 : tief[i] > 0.4 * max) ? 2 : 1 : 0; }
  // Nur so viel ersetzen wie nötig: bei einer Lücke sie selbst mit ihrem Rand, sonst alles Markierte
  const eng = umriss(B.luecke ? Uint8Array.from(art, (v) => +(v === 2)) : bereich, w, h), lauf = eng.length ? await fliesse(Z, legeUm(eng, [1 / q, 0, 0, 1 / q, x0, y0])) : null; if (lauf && lauf.grenzen === 0) return [lauf];
  const S = await stellen({ G, da: Z.heil.map((t) => ({ el: t.eins, b: t.b, genau: t.b })), atme, male: Z.vorlage.bild }, 2.4), l = []; let kand = S.k;
  if (!lauf && (S.einfarbig || !kand.length)) { // Ringsum nur eine Farbe: Sie läuft einfach weiter
    const F = new Map(); let n = 0; for (const p of punkte(Z.subs, 2).flat()) { const c = farbeBei(da, ...p); if (c) { F.set(c, (F.get(c) || 0) + 1); n++; } } const [c, z] = [...F].sort((a, b) => b[1] - a[1])[0] || []; if (!c || z < 0.7 * n) return l;
    const M = naht(art, new Float32Array(N), w, h), subs = legeUm(umriss(M, w, h), [1 / q, 0, 0, 1 / q, x0, y0]); return subs.length ? [{ art: 'muster', note: 0, neu: [{ id: uid(), t: 'a', m: [1, 0, 0, 1, 0, 0], ops: [[0, rund(G.mx), rund(G.my), rund(G.gr * 1.2 + 20), c]], mi: MI, kr: KR, form: subs }] }] : l;
  }
  for (const { d, v } of kand) {
    await atme(); const Q = alsFarbe(await Z.vorlage.bild(null, mul([q, 0, 0, q, -(x0 + d[0]) * q, -(y0 + d[1]) * q], G.J), w, h)), preis = new Float32Array(N); for (let i = 0; i < N; i++) if (bereich[i]) preis[i] = abstand(A, i * 4, Q, i * 4);
    const M = naht(art, preis, w, h), subs = legeUm(umriss(M, w, h), [1 / q, 0, 0, 1 / q, x0, y0]); if (!subs.length) continue; await atme();
    const soll = (x, y) => farbeBei(Z.teile, x, y), ist = (x, y) => farbeBei(da, x + d[0], y + d[1]), zuege = punkte(subs, st).map((p) => ({ p, S: p.map((o) => soll(...o)) })), Zg = richteAus(zuege, soll, ist, st); await atme();
    let falsch = 0, n = 0; for (const { p, S } of zuege) p.forEach((o, i) => { n++; if (ist(...zurueck(Zg, o)) !== S[i]) falsch++; });
    const D = boxOf([1, 0, 0, 1, d[0], d[1]], ringe(subs).b), neu = da.filter((t) => hits(t.b, D)).map((t) => stueck(t, d, Zg, subs)).filter(Boolean); if (neu.length) l.push({ art: 'muster', falsch: falsch / Math.max(1, n), note: falsch / Math.max(1, n) + 0.15 * v, neu });
  }
  l.sort((a, b) => a.note - b.note); const gut = l.filter((x) => x.note <= 1.6 * l[0].note + 0.06 && !(lauf && x.falsch > 0.2)).slice(0, VARIANTEN); if (!lauf) return gut;
  // Viele Grenzen ringsum verlangen wieder ein Muster, aber nur eines, das auch anschließt
  return lauf.grenzen > 8 && gut[0]?.falsch < 0.06 ? [...gut, lauf] : [lauf, ...gut];
}

// ---------- Aquarell ----------
async function pfuetzen(Z, B) {
  const { G } = Z, { w, h, q, x0, y0, O } = B; let { subs } = Z;
  // Angetippt endet das Gebiet genau an der Farbe: Der Flicken muss über ihren dunklen Saum hinausreichen
  if (B.weiter) subs = legeUm(umriss(wachse(O.slice(), w, h, Math.ceil(2.6 * SAUM * q), () => true), w, h), [1 / q, 0, 0, 1 / q, x0, y0]); if (!subs.length) return []; const b = ringe(subs).b;
  const loese = (d) => { let neu = false; const tausch = new Map(); for (const t of Z.heil) { if (!t.frei || !flickbar(t.el) || !(hits(t.b, grow(b, 2)) || (d && hits(t.b, boxOf([1, 0, 0, 1, d[0], d[1]], b))))) { if (t.frei && t.el !== t.alt) tausch.set(t.alt, t.el); continue; } const n = flicke(t.el, legeUm(subs, t.J), d && dreh(t.J, ...d).map(rund)); if (n !== t.alt) { tausch.set(t.alt, n); if (n !== t.el) neu = true; } } return neu ? tausch : null; };
  const S = await stellen({ G, da: Z.heil.map((t) => ({ el: t.eins, b: t.b, genau: t.b })), atme: Z.atme, male: Z.vorlage.bild }, 2.4), l = [], glatt = loese(null); for (const { d, v } of S.k) { const tausch = loese(d); if (tausch) l.push({ art: 'muster', note: v, tausch }); }
  if (!glatt) return l.slice(0, VARIANTEN);
  // Was am Rand gar nicht passt, entfällt. Ohne gute Stelle nebenan ist der glatte Verlauf besser als ein Muster
  const gut = l.filter((x) => x.note < 3).slice(0, VARIANTEN - 1), e = { art: 'linien', tausch: glatt, note: 0 }; return gut[0]?.note < 1.5 ? [...gut, e] : [e, ...gut];
}

// ---------- Ablauf ----------
const gemerkt = new WeakMap();
/**
 * items: [{el, frei}] in Weltmaßen, unterstes zuerst. gebiet: {m, subs} wie in umgebung.js. gehoert: istAcryl oder istWasser.
 * getippt: Der Umriss folgt der Farbe. ersetzen: auch dann füllen, wenn nichts fehlt. male(items, S, w, h) -> ImageData oder Promise.
 * Ergebnis: Liste der Lösungen, die beste zuerst: {art, neu: Elemente in den Maßen des Gebiets, tausch: Map vorher -> nachher}
 */
export async function flickeFarbe(items, gebiet, gehoert, { male, getippt = false, ersetzen = false } = {}) {
  let M = gemerkt.get(gebiet.subs); if (!M) gemerkt.set(gebiet.subs, (M = [])); const alt = M.find((m) => m.gehoert === gehoert && m.ersetzen === ersetzen && m.items.length === items.length && m.items.every((e, i) => e.el === items[i].el && e.frei === items[i].frei)); if (alt) return alt.l;
  const l = await rechne(items, gebiet, gehoert, { male, getippt, ersetzen }); M.push({ gehoert, ersetzen, items, l }); if (M.length > 4) M.shift(); return l;
}
async function rechne(items, gebiet, gehoert, { male, getippt, ersetzen }) {
  const G = flaeche(gebiet); if (!G.zuege.length || G.A <= 4) return []; const weit = grow(G.box, 2.4 * G.gr + 60), Z = { G, subs: gebiet.subs, atme: atmer(), getippt, teile: [], heil: [] };
  for (const { el, frei } of items) for (const t of teile(el, el.m, gehoert, frei)) {
    const T = G.lok(t.M), k = scaleOf(T); if (!(k > 0)) continue; const lege = (e) => ({ el: e, alt: t.el, T, k, J: inv(T), frei: t.frei, b: boxOf(T, kasten(e)), eins: { ...e, m: t.M } }), a = lege(t.el); if (isEmpty(a.b) || !hits(a.b, weit)) continue; const e = heile(t.el, T, G); Z.teile.push(a); Z.heil.push(e === t.el ? a : lege(e));
  }
  if (!Z.teile.length) return []; const huelle = schnitt(Z.heil.reduce((b, t) => union(b, t.b), emptyBox()), grow(weit, 60)); if (!hits(huelle, G.box)) return [];
  Z.vorlage = new Vorlage(G, Z.heil.map((t) => t.eins), huelle, male, gehoert === istAcryl ? 1.2 : 1.5); const rb = clamp(0.35 * G.mi, 8, 60), X = grow(G.box, rb + 2), q = Math.min(2, BILD / Math.max(X[2] - X[0], X[3] - X[1])), w = Math.ceil((X[2] - X[0]) * q), h = Math.ceil((X[3] - X[1]) * q), N = w * h, S = mul([q, 0, 0, q, -X[0] * q, -X[1] * q], G.J);
  const H = alsFarbe(await Z.vorlage.bild(null, S, w, h)), geheilt = Z.heil.some((t, i) => t !== Z.teile[i]), A = geheilt ? alsFarbe(await male(Z.teile.map((t) => t.eins), S, w, h)) : H, O = maske(G, q, X[0], X[1], w, h), D = weite(Uint8Array.from(O, (v) => 1 - v), w, h); await Z.atme(); 
  // Ring um die Lücke: Wie viel davon trägt Farbe, und wie kräftig ist sie?
  const ring = [], kraft = []; for (let i = 0; i < N; i++) if (!O[i] && D[i] > 5 && D[i] <= rb * q * 5) { ring.push([i, 1]); if (H[i * 4 + 3] > 0.03) kraft.push(H[i * 4 + 3]); } if (!ring.length || kraft.length < 0.12 * ring.length) return []; kraft.sort((a, b) => a - b); const grenze = 0.35 * kraft[kraft.length >> 1];
  // Es fehlt etwas, wo in der Lücke Papier frei liegt, das ringsum von Farbe umschlossen ist, oder wo radiert wurde
  const leer = Uint8Array.from({ length: N }, (_, i) => (A[i * 4 + 3] < grenze ? 1 : 0)), aussen = new Uint8Array(N), st = []; for (let i = 0; i < N; i++) { const x = i % w; if (leer[i] && (!x || x === w - 1 || i < w || i >= N - w)) { aussen[i] = 1; st.push(i); } } while (st.length) { const i = st.pop(), x = i % w; for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < N && leer[j] && !aussen[j]) { aussen[j] = 1; st.push(j); } }
  // Ein Loch, das ein Stück über den Umriss hinausragt, gehört ganz dazu: Mit dem Finger umfährt man es leicht zu knapp
  const mehr = [], dazu = new Uint8Array(N); let innen = 0; for (let i = 0; i < N; i++) if (O[i]) { innen++; if (leer[i] && !aussen[i]) st.push(i); } while (st.length) { const i = st.pop(), x = i % w; for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < N && leer[j] && !aussen[j] && !O[j] && !dazu[j]) { dazu[j] = 1; mehr.push(j); st.push(j); } }
  const knapp = mehr.length > 0 && mehr.length < 0.5 * innen; if (knapp) { for (const i of mehr) O[i] = 1; wachse(O, w, h, Math.ceil(2 * q), () => true); }
  const voll = kraft.length > 0.85 * ring.length, fehlt = new Uint8Array(N); let flaeche_ = 0, zahl = 0, anders = 0, offen = 0; const neu = []; for (let i = 0; i < N; i++) if (O[i]) { flaeche_++; const da = abstand(A, i * 4, H, i * 4) > 0.06; if (da) { anders++; neu.push(i); } if (leer[i] && (!aussen[i] || voll || da)) { fehlt[i] = 1; zahl++; if (H[i * 4 + 3] < grenze) offen++; } }
  const luecke = zahl > 0.01 * flaeche_ || anders > 0.01 * flaeche_; if (!luecke && !ersetzen) return []; const B = { A, H, w, h, q, x0: X[0], y0: X[1], O, fehlt, luecke, weiter: getippt || knapp }, l = gehoert === istAcryl ? await guesse(Z, B, ersetzen) : await pfuetzen(Z, B);
  // Radiertes einfach schließen? Nur zuerst, wenn das, was darunter liegt, auch ringsum vorkommt: Wer einen Fleck weggenommen hat, will ihn nicht zurück
  if (geheilt && anders && offen < 0.03 * flaeche_ && Z.heil.every((t, i) => t === Z.teile[i] || t.frei)) {
    const neben = getippt ? [...ring] : ring; if (getippt) { const n = new Set(neu); for (let i = 0; i < N; i++) if (O[i] && !n.has(i) && !leer[i]) neben.push([i, 1]); } const R = duenne(neben, 600); let fremd = 0; const P = duenne(neu.map((i) => [i]), 600); for (const [i] of P) { let m = Infinity; for (const [j] of R) { const a = abstand(H, i * 4, H, j * 4); if (a < m) m = a; } if (m > 0.13) fremd++; }
    const e = { art: 'linien', note: 0, tausch: new Map(Z.heil.filter((t, i) => t !== Z.teile[i]).map((t) => [t.alt, t.el])) }; if (fremd <= 0.06 * P.length) l.unshift(e); else l.push(e);
  } return l;
}
