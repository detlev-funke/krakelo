// Aquarell auf dem Blatt: aus gespeicherten Strichen entsteht durch die Rechnung in nass.js jedes Mal dasselbe Bild.
// Ein nasser Strich trägt n = 1 + Schritte seit dem ersten Strich seiner Pfütze. Striche, die ineinander gelaufen
// sind, liegen als Gruppe mit n: 1 im Dokument und werden gemeinsam gerechnet.
import { mul, inv, apply, scaleOf, emptyBox, addPt, union, boxOf, grow, clamp, hits, uid, I, wegPfad, rng } from './geom.js';
import { brushOf } from './brushes.js';
import { sample, Abtastung } from './vectorize.js';
import { strokeGeo } from './scene.js';
import { Nass, relief } from './nass.js';
import { auftragKern } from './kern.js';
import { stoff, schicht, kodiert } from './color.js';
import { bestelle, streiche, offen, jetzt, viele, rechneAus } from './werk.js';
import { ringe, raster, drin } from './flaeche.js';
import { setzeFlicken, FLICKEN, FLICKZAHLEN } from './flicken.js';
import { felder, packe, kannGL, schnell, langsam } from './nassbild.js';

const ZELLEN = 6e5, STOFFE = 8, GEFLICKT = 1.5e6; // Zellen: So weit dürfen Flicken das Gitter vergrößern
let TAKT = 36; // ms je Rechenschritt
/** Uhr schneller oder langsamer stellen (Tests) */
export const stelleUhr = (ms) => { TAKT = ms; };
const FLAECHE = 9e6; // Zellen im Zwischenspeicher
const FEIN = 2.6e7, FEIN_JE_BILD = 1.2e7, KNAPP = 3e6; // Bildpunkte der scharfen Bilder im Zwischenspeicher und je Aufbau der Ansicht

const grund = (e) => e.t === 's' && e.b === 'aqua' && e.n > 0;
export const istNass = (e) => e.t === 'w' || grund(e) || (e.t === 'g' && e.n > 0 && e.c.every(grund));
const teile = (el) => (el.t === 'g' ? el.c.slice().sort((a, b) => a.n - b.n) : [{ ...el, m: I, n: 1 }]);

const rohBox = new WeakMap();
/** Rahmen eines Strichs samt dem Rand, in den er auslaufen darf (lokal) */
function strichBox(e) {
  let b = rohBox.get(e); if (b) return b; b = emptyBox(); const g = strokeGeo(e), c = g.curves; let p = 0;
  for (let i = 0; i < c.length; i += 2) addPt(b, c[i], c[i + 1]); for (const v of g.press) if (v > p) p = v;
  b = grow(b, (e.s / 2) * brushOf('aqua').w(p) + e.s * (0.14 + 0.34 * (e.w ?? 0.5)) + 4); if (e.nei) b[3] += e.s * 1.2 * e.nei; rohBox.set(e, b); return b;
}
const grundBox = (el) => (el.t === 'w' ? el.b : el.t === 's' ? strichBox(el) : el.c.reduce((b, e) => union(b, boxOf(e.m, strichBox(e))), emptyBox()));
const geprueft = new WeakMap(), breite = (b) => b[2] - b[0], hoehe = (b) => b[3] - b[1];
/**
 * el.fl: Flicken [{s: Umriss wie subs, d: [dx, dy] oder null}, …] in Maßen des Elements, der Reihe nach in die getrocknete Farbe gesetzt (flicken.js).
 * l: die davon mitgerechneten, b: Rahmen samt ihnen. Was keine Farbe berührt oder das Gitter zu groß machte, entfällt.
 */
export function flickenVon(el) {
  let o = geprueft.get(el); if (o) return o; let b = grundBox(el); const l = [], Z = el.fl ? zelleVon(el) : 0;
  if (Z > 0) for (const f of el.fl) {
    const q = ringe(f.s).b, { d } = f; if (!hits(q, b) && !(d && hits([q[0] + d[0], q[1] + d[1], q[2] + d[0], q[3] + d[1]], b))) continue; if (el.t === 'w') { l.push(f); continue; }
    const n = union(b, grow(q, 2 * Z)); if (breite(n) * hoehe(n) > Math.max(GEFLICKT * Z * Z, breite(b) * hoehe(b)) || Math.max(breite(n), hoehe(n)) > Math.max(4000 * Z, breite(b), hoehe(b))) continue; b = n; l.push(f);
  } geprueft.set(el, (o = { l, b })); return o;
}
export const nassBox = (el) => (el.fl ? flickenVon(el).b : grundBox(el));
/** Zellgröße: fein genug für Säume und Fasern, bei sehr großen Flächen gröber. 0 = zu dünn oder zu groß zum Rechnen */
function zelleVon(el) {
  if (el.t === 'w') { const [x, y, X, Y] = el.b; return Math.max(clamp(Math.min(X - x, Y - y) / 60, 0.7, 2.2), Math.sqrt(((X - x) * (Y - y)) / 1.5e5), Math.max(X - x, Y - y) / 2000); }
  const e = teile(el)[0], s = e.s * scaleOf(e.m), b = grundBox(el), a = (b[2] - b[0]) * (b[3] - b[1]), z = Math.max(clamp(s / 22, 0.7, 2.4), s / 100);
  if (el.t === 'g') return a / (z * z) < ZELLEN * 2 ? z : Math.sqrt(a / ZELLEN / 2);
  const Z = Math.max(z, Math.sqrt(a / ZELLEN)); return Z > s / 5 || !Number.isFinite(Z) ? 0 : Z;
}
export const rechenbar = (el) => istNass(el) && zelleVon(el) > 0;

const nummer = new WeakMap(); let zaehler = 0;
const num = (p) => { let n = nummer.get(p); if (!n) nummer.set(p, (n = ++zaehler)); return n; };
const merk = new WeakMap(), sig = (e) => [num(e.p), e.s, e.l, e.g, e.c, e.c2, e.w, e.o, e.n, e.nei].join(), flSig = (el) => (el.fl ? '#' + el.fl.map(({ s, d }) => num(s) + ':' + (d || '')).join(';') : '');
const schluessel = (el) => { let k = merk.get(el); if (!k) merk.set(el, (k = (el.t === 'w' ? ['w', num(el.r), el.c, el.c2, el.w, el.o, el.u, el.wi, el.nr].join() : el.t === 'g' ? el.c.map((e) => sig(e) + '@' + e.m).join('|') : sig({ ...el, n: 1 })) + flSig(el))); return k; };

// ---------- Auftragen ----------
/** Je Zelle die größte Deckung aller Abdrücke und der Weg dort. Dasselbe wie auftrag() in wasm/src/nass.rs */
function abdruecke(T, F, G, rau, papier) {
  const deckung = new Float32Array(F * G), stand = new Float32Array(F * G);
  for (let i = 0; i < T.length; i += 6) {
    const cx = T[i], cy = T[i + 1], r = T[i + 2], zahn = T[i + 3], kraft = T[i + 4], weg = T[i + 5];
    for (let y = Math.max(0, Math.floor(cy - r - 1)), y1 = Math.min(G - 1, cy + r + 1); y <= y1; y++) for (let x = Math.max(0, Math.floor(cx - r - 1)), x1 = Math.min(F - 1, cx + r + 1); x <= x1; x++) {
      const j = y * F + x, g = r * rau[j] - Math.hypot(x - cx, y - cy); if (g <= 0) continue;
      let f = Math.min(1, g / 1.6); if (zahn > 0) f *= clamp((papier[j] - zahn) * 7 + 0.5, 0, 1); if (f <= 0.01) continue;
      const t = f * kraft; if (t > deckung[j]) { deckung[j] = t; stand[j] = weg; }
    }
  }
  return { deckung, stand };
}
/** Pinselabdrücke eines Strichs in Papierpunkten: x, y, Druck und Weg bis dorthin, hintereinander */
function stempel(e) {
  const o = []; let weg = 0; if (e.live?.abdruck) return e.live.abdruck(e);
  for (const run of sample(strokeGeo(e), 0.12, null, abstand(e))) for (let i = 0; i < run.length; i += 3) { if (i) weg += Math.hypot(run[i] - run[i - 3], run[i + 1] - run[i - 2]); o.push(...apply(e.m, run[i], run[i + 1]), run[i + 2], weg); }
  return o;
}
const abstand = (e) => Math.max(0.5, e.s * 0.09);
/** Setzt einen Strich ins Gitter: Der Pinsel gibt Wasser und Pigment ab, wird unterwegs leerer und streift trocken nur noch die Kuppen */
function auftragen(sim, e, st = stempel(e), lang = Math.max(1e-6, (st.at(-1) || 0) * 0.75)) {
  const { nx, ny, x0, y0, zelle: Z, w, s, q, h, on } = sim, wet = e.w ?? 0.5, k = scaleOf(e.m), R = (e.s / 2) * k, br = brushOf('aqua');
  const a = sim.stoffe.findIndex((f) => f.hex === e.c), b = e.c2 ? sim.stoffe.findIndex((f) => f.hex === e.c2) : -1, { H, N } = relief(), T = [], von = [nx, ny], bis = [0, 0];
  for (let i = 0; i < st.length; i += 4) {
    const p = st[i + 2], weg = st[i + 3], cx = st[i] / Z - x0, cy = st[i + 1] / Z - y0, r = (R * br.w(p)) / Z; if (cx + r < 0 || cy + r < 0 || cx - r > nx || cy - r > ny) continue;
    // Vorrat: ein nasser Pinsel reicht weit, ein fast trockener reißt bald auf. Druck presst nach.
    const rest = Math.exp(-weg / (e.s * (22 + 90 * wet))), saft = wet * rest, zahn = clamp(0.5 - saft * 2.6 - p * 0.35 + (1 - rest) * 0.42, 0, 0.8); T.push(cx, cy, r, zahn, 0.55 + 0.45 * rest, weg);
    von[0] = Math.min(von[0], cx - r - 1); von[1] = Math.min(von[1], cy - r - 1); bis[0] = Math.max(bis[0], cx + r + 2); bis[1] = Math.max(bis[1], cy + r + 2);
  }
  // Nur das Fenster rechnen, in das der Strich fällt; der äußerste Rand des Gitters bleibt frei
  const X = Math.max(1, Math.floor(von[0])), Y = Math.max(1, Math.floor(von[1])), F = Math.min(nx - 1, Math.floor(bis[0])) - X, G = Math.min(ny - 1, Math.floor(bis[1])) - Y; if (F <= 0 || G <= 0) return sim;
  for (let i = 0; i < T.length; i += 6) { T[i] -= X; T[i + 1] -= Y; }
  const m = F * G, rau = new Float32Array(m), papier = new Float32Array(m), sp = new Int32Array(F); for (let x = 0; x < F; x++) sp[x] = Math.floor((x + X + x0) * Z * 0.31) & (N - 1);
  for (let y = 0; y < G; y++) { const v = (Math.floor((y + Y + y0) * Z * 0.31) & (N - 1)) * N, o = y * F; for (let x = 0; x < F; x++) rau[o + x] = 1 + (H[v + sp[x]] - 0.5) * 0.16; papier.set(h.subarray((y + Y) * nx + X, (y + Y) * nx + X + F), o); }
  const { deckung, stand } = auftragKern(T, F, G, rau, papier) || abdruecke(T, F, G, rau, papier);
  const W = 0.16 + 0.95 * wet, P = (1.12 - 0.86 * wet) * (e.o ?? 1);
  for (let i = 0; i < m; i++) {
    const f = deckung[i], j = (Y + ((i / F) | 0)) * nx + X + (i % F); if (!f || on[j] === 255) continue; w[j] += W * f * (1 - 0.45 * Math.min(1, w[j])); if (sim.art.saugt) s[j] = Math.max(s[j], sim.c[j] * 0.5 * f);
    if (b < 0) q[a][j] += P * f; else { const t = clamp(stand[i] / lang, 0, 1); q[a][j] += P * f * t; q[b][j] += P * f * (1 - t); }
    sim.wach(j);
  }
  if (e.nei) sim.neigung = e.nei * 0.13; return sim;
}
const farbenVon = (list, alt = []) => {
  const o = alt.slice(); for (const e of list) for (const c of [e.c, e.c2]) if (c && !o.some((f) => f.hex === c)) o.push(stoff(c)); return o;
};
const gitter = (b, Z) => [Math.floor(b[0] / Z) - 3, Math.floor(b[1] / Z) - 3, Math.ceil(b[2] / Z) + 3, Math.ceil(b[3] / Z) + 3];
/**
 * Eine ganze Fläche auf einmal nass eingefärbt (fu.a 'aqua', siehe muster.js). Außerhalb des Umrisses ist das Gitter gesperrt: Die Farbe
 * bleibt an der Grenze stehen und bildet dort ihren dunklen Saum. Unruhe verteilt Wasser und Pigment in Wolken; später fallen Tropfen
 * in die trocknende Farbe und schieben sie zu Blüten auseinander.
 */
function* beckenLauf(el, grob) {
  const Z = zelleVon(el) * grob, [x0, y0, x1, y1] = gitter(el.b, Z), nx = x1 - x0, ny = y1 - y0, sim = new Nass(x0, y0, nx, ny, farbenVon([el]), undefined, Z), M = raster(el.r, x0, y0, nx, ny, Z), z = rng(el.nr * 7919 + 5), { on, w, q, s, c } = sim, a = sim.stoffe.findIndex((f) => f.hex === el.c), b = el.c2 ? sim.stoffe.findIndex((f) => f.hex === el.c2) : -1;
  for (let i = 0; i < M.length; i++) if (!M[i]) on[i] = 255; yield; const B = el.b[2] - el.b[0], H = el.b[3] - el.b[1], weite = clamp(Math.min(B, H) / 2.4, 14, 130), N = 64, T = [0, 1, 2].map(() => Float32Array.from({ length: N * N }, z)), S = (t) => t * t * (3 - 2 * t);
  const wolke = (k, X, Y) => { let o = 0; for (const [f, g] of [[1, 0.66], [2.3, 0.34]]) { const x = X * f, y = Y * f, i = Math.floor(x), j = Math.floor(y), u = S(x - i), v = S(y - j), t = T[k], at = (i, j) => t[(j & (N - 1)) * N + (i & (N - 1))]; o += g * ((at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v); } return o * 2 - 1; };
  const W = 0.16 + 0.95 * el.w, P = (1.12 - 0.86 * el.w) * el.o, u = el.u, C = Math.cos((el.wi * Math.PI) / 180), D = Math.sin((el.wi * Math.PI) / 180), L = Math.abs(C) * B + Math.abs(D) * H || 1, mx = (el.b[0] + el.b[2]) / 2, my = (el.b[1] + el.b[3]) / 2;
  for (let y = 0, i = 0; y < ny; y++) { for (let x = 0; x < nx; x++, i++) {
    if (!M[i] || on[i] === 255) continue; const X = (x + x0 + 0.5) * Z, Y = (y + y0 + 0.5) * Z, wx = X / weite + 7, wy = Y / weite + 7, p = P * Math.max(0.12, 1 + 1.1 * u * wolke(1, wx, wy)); w[i] = W * Math.max(0.2, 1 + 0.8 * u * wolke(0, wx, wy)); s[i] = c[i] * 0.5;
    if (b < 0) q[a][i] = p; else { const t = S(clamp(((X - mx) * C + (Y - my) * D) / L + 0.5 + 0.35 * u * wolke(2, wx, wy), 0, 1)); q[a][i] = p * (1 - t); q[b][i] = p * t; } sim.wach(i);
  } if (!(y & 63)) yield; }
  const blueten = Math.round(u * (0.3 + el.w) * clamp((B * H) / (weite * weite), 1, 14)); let takt = 0; const bis = function* (n) { while (sim.takt < n) { if (!sim.schritte(Math.min(sim.happen(), n - sim.takt))) return; yield; } };
  for (let k = 0; k < blueten; k++) { takt += 12 + Math.round(20 * z()); yield* bis(30 + 60 * el.w + takt); const X = (el.b[0] + z() * B) / Z - x0, Y = (el.b[1] + z() * H) / Z - y0, r = (weite * (0.08 + 0.16 * z())) / Z; for (let y = Math.max(1, Math.floor(Y - r)); y <= Math.min(ny - 2, Y + r); y++) for (let x = Math.max(1, Math.floor(X - r)); x <= Math.min(nx - 2, X + r); x++) { const i = y * nx + x, d = Math.hypot(x - X, y - Y) / r; if (d < 1 && on[i] !== 255) { w[i] += 1.1 * (1 - d * d); sim.wach(i); } } }
  return sim;
}
/** Zieht das getrocknete Pigment zwei Zellen über die gesperrte Grenze: Beim Zeichnen schneidet der Umriss genau ab, und dort darf nichts heller werden */
function ueberDenRand(sim) {
  const { nx, ny, on, d, liste } = sim; for (let r = 0; r < 2; r++) { const neu = []; for (let y = 1; y < ny - 1; y++) for (let x = 1; x < nx - 1; x++) { const i = y * nx + x; if (on[i] !== 255) continue; const n = [i - 1, i + 1, i - nx, i + nx, i - nx - 1, i - nx + 1, i + nx - 1, i + nx + 1].filter((j) => on[j] !== 255 && on[j]); if (n.length) neu.push([i, n]); } for (const [i, n] of neu) for (const f of d) f[i] = n.reduce((s, j) => s + f[j], 0) / n.length; for (const [i] of neu) { on[i] = 1; liste[sim.zahl++] = i; } } return sim;
}
/** Rechnet eine Pfütze bis zu ihrem letzten Strich (oder bis Schritt bis) */
function* ablauf(el, bis = 0, grob = 1) {
  if (el.t === 'w') return yield* beckenLauf(el, grob);
  const l = teile(el), Z = zelleVon(el) * grob, [x0, y0, x1, y1] = gitter(grundBox(el), Z), sim = new Nass(x0, y0, x1 - x0, y1 - y0, farbenVon(l), undefined, Z);
  for (const e of l) { while (sim.takt < e.n - 1) { if (!sim.schritte(Math.min(sim.happen(), e.n - 1 - sim.takt))) sim.takt = e.n - 1; yield; } auftragen(sim, e); yield; }
  while (sim.takt < bis) { if (!sim.schritte(Math.min(sim.happen(), bis - sim.takt))) break; yield; } return sim;
}
const durch = (g) => { let r; do r = g.next(); while (!r.done); return r.value; };

// ---------- Bild ----------
const kurven = new Map();
/** Farbe eines einzelnen Farbstoffs je Schichtdicke: [Weiß r,g,b, Schwarz r,g,b], sRGB 0–1 */
function kurve(f) {
  let t = kurven.get(f.hex); if (t) return t; t = new Float32Array(1025 * 6);
  for (let i = 0; i <= 1024; i++) { const x = i / 170; for (let c = 0; c < 3; c++) { const [a, b] = schicht(f.K[c] * x, f.S * x); t[i * 6 + c] = kodiert(a); t[i * 6 + 3 + c] = kodiert(b); } }
  if (kurven.size > 60) kurven.clear(); kurven.set(f.hex, t); return t;
}
const flaeche = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
/** Bildpunkte und Pigmentfelder des Zustands. cv: Wirkung auf hellem Grund, licht: zusätzliches Streulicht deckender Farbe auf dunklem Grund */
function punkte(sim, alt) {
  const { nx, ny, q, d, w, stoffe, liste, zahl } = sim, K = q.length, deckt = stoffe.some((f) => f.deck > 0.3), leer = () => new Uint8ClampedArray(nx * ny * 4), o = leer(), ib = deckt ? leer() : null, ic = deckt ? leer() : null;
  const x = new Float32Array(K), W = [0, 0, 0], R = [0, 0, 0], T = stoffe.map(kurve), f = alt && alt.nx === nx && alt.ny === ny && !alt.klein ? alt : felder(nx, ny), { A: fA, M: fM, B: fB } = f; f.v++;
  for (let z = 0; z < zahl; z++) {
    const i = liste[z]; let sum = 0, nur = 0, viele = 0; const glanz = 1 + 0.22 * Math.min(1, w[i] * 2); // nasse Farbe wirkt satter
    for (let k = 0; k < K; k++) { const v = (q[k][i] + d[k][i]) * glanz; x[k] = v; if (v > 0.002) { viele++; nur = k; } sum += v; }
    { let r = 0, g = 0, b = 0, s = 0, t = 0; for (let k = 0; k < K; k++) { const v = x[k], f = stoffe[k]; if (v <= 0) continue; r += v * f.K[0]; g += v * f.K[1]; b += v * f.K[2]; s += v * f.S; t += v * f.korn; } const j = 4 * i; fA[j] = r; fA[j + 1] = g; fA[j + 2] = b; fA[j + 3] = s; fM[i] = sum; fB[i] = sum > 1e-7 ? t / sum : 0; }
    if (sum < 0.004) continue;
    if (viele < 2) { const p = Math.min(1023.99, x[nur] * 170), j = p | 0, t = p - j, Q = T[nur], a = j * 6; for (let c = 0; c < 3; c++) { W[c] = Q[a + c] + (Q[a + 6 + c] - Q[a + c]) * t; R[c] = Q[a + 3 + c] + (Q[a + 9 + c] - Q[a + 3 + c]) * t; } }
    else { let S = 0; for (let k = 0; k < K; k++) S += stoffe[k].S * x[k]; for (let c = 0; c < 3; c++) { let a = 0; for (let k = 0; k < K; k++) a += stoffe[k].K[c] * x[k]; const v = schicht(a, S); W[c] = kodiert(v[0]); R[c] = kodiert(v[1]); } }
    const j = i * 4, tupf = (o, r, g, b) => { const m = Math.min(r, g, b), a = 1 - m; if (a <= 0) return; o[j] = (255 * (r - m)) / a; o[j + 1] = (255 * (g - m)) / a; o[j + 2] = (255 * (b - m)) / a; o[j + 3] = 255 * a; };
    tupf(o, W[0], W[1], W[2]);
    if (deckt) { tupf(ib, W[0] - R[0], W[1] - R[1], W[2] - R[2]); const m = Math.max(R[0], R[1], R[2]); if (m > 0) { const l = ic; l[j] = (255 * R[0]) / m; l[j + 1] = (255 * R[1]) / m; l[j + 2] = (255 * R[2]) / m; l[j + 3] = 255 * m; } }
  }
  return { nx, ny, cv: o, mal: ib, licht: ic, f, x: sim.x0 * sim.zelle, y: sim.y0 * sim.zelle, z: sim.zelle, q: 1 };
}
/** Legt die Bildpunkte p in den Eintrag e */
function lege(p, e) {
  for (const n of ['cv', 'mal', 'licht']) { if (!p[n]) { e[n] = null; continue; } const c = (e[n] ||= flaeche(p.nx, p.ny)); if (c.width !== p.nx || c.height !== p.ny) { c.width = p.nx; c.height = p.ny; } c.getContext('2d').putImageData(new ImageData(p[n], p.nx, p.ny), 0, 0); }
  e.weg = null; e.nr ||= ++zaehler; e.f = p.f; e.x = p.x; e.y = p.y; e.z = p.z; e.q = p.q; return e;
}
const malen = (sim, e) => lege(punkte(sim, e.f), e);
/** Für weit herausgezoomte Ansichten genügt ein verkleinertes Bild ohne Pigmentfelder: braucht nur einen Bruchteil des Speichers */
function kleiner(p, f, q) {
  const s = Math.round(1 / f), w = Math.ceil(p.nx / s), h = Math.ceil(p.ny / s), o = { ...p, nx: w, ny: h, z: p.z * s, q, f: null };
  for (const n of ['cv', 'mal', 'licht']) if (p[n]) {
    const a = p[n], S = new Float32Array(w * h * 4), d = (o[n] = new Uint8ClampedArray(w * h * 4));
    for (let y = 0; y < p.ny; y++) for (let x = 0; x < p.nx; x++) { const i = (y * p.nx + x) * 4, t = a[i + 3]; if (!t) continue; const j = (((y / s) | 0) * w + ((x / s) | 0)) * 4; S[j] += a[i] * t; S[j + 1] += a[i + 1] * t; S[j + 2] += a[i + 2] * t; S[j + 3] += t; }
    for (let j = 0; j < S.length; j += 4) { const t = S[j + 3]; if (t) { d[j] = S[j] / t; d[j + 1] = S[j + 1] / t; d[j + 2] = S[j + 2] / t; d[j + 3] = t / s / s; } }
  } return o;
}
/** Getrocknete Pfütze als Bildpunkte, auch in werker.js. q < 1: verkleinert */
export function* nassRoh(el, q = 1) { const g = q > 1 / 8 ? 1 : 2, p = punkte(yield* ganz(el, g)); if (q < 1) return kleiner(p, q * g, q); packe(p.f); return p; }

// ---------- Zwischenspeicher und Uhr ----------
const speicher = new Map(), laufend = new Set(); let flaechen = 0, fenster = 0, verbraucht = 0, uhr = 0, haupt = null, eng = { z: 0, f: 1 };
const zellen = (e) => e.cv.width * e.cv.height, entferne = (k) => { const e = speicher.get(k); if (e) { speicher.delete(k); flaechen -= zellen(e); } };
function ablegen(k, e) {
  entferne(k); speicher.set(k, e); e.k = k; e.bild = jetzt(); flaechen += zellen(e);
  for (const [n, a] of speicher) { if (flaechen < FLAECHE || speicher.size < 3) break; if (!laufend.has(a) && a !== e && a.bild < jetzt() - 1) entferne(n); }
  // Ist allein das Sichtbare zu viel, genügt es gröber. Sonst würde ständig verworfen, was gleich wieder gebraucht wird
  if (flaechen > 2 * FLAECHE) { const z = haupt?.view.cam?.z; eng = { z, f: eng.z === z ? Math.max(1 / 8, eng.f / 2) : 1 / 2 }; for (const [n, a] of speicher) { if (flaechen < FLAECHE) break; if (!laufend.has(a) && a !== e) entferne(n); } }
  return e;
}
const holen = (k) => { const e = speicher.get(k); if (e) { speicher.delete(k); speicher.set(k, e); } return e; };
const fertig = (e) => { e.sim = null; e.fertig = true; packe(e.f); laufend.delete(e); return e; };
/** Verbindet die Uhr mit der Ansicht: Nasse Farbe läuft sichtbar weiter, bis sie trocken ist */
export function verbinde(view, ruht = () => false) { haupt = { view, ruht }; }
function ticken() {
  if (uhr || !haupt || !laufend.size) return;
  uhr = setTimeout(() => {
    uhr = 0; const { view, ruht } = haupt;
    if (!ruht()) for (const e of [...laufend]) {
      const t = performance.now(); let nass = true; const S = e.langsam > 30 ? 3 : 1; for (let i = 0; i < S && nass; i++) nass = e.sim.schritt();
      if (e.sim.takt > e.ende) nass = false; if (!nass) e.sim.absetzen();
      malen(e.sim, e); e.langsam = performance.now() - t; if (!nass) fertig(e); if (e.wo) view.redrawRect(e.wo);
    }
    ticken();
  }, TAKT);
}
const starte = (e) => { if (e.fertig || !e.sim || e.halt) return; if (!laufend.has(e)) { laufend.add(e); e.ende ??= e.sim.takt + 420; } ticken(); };
function* geflickt(sim, el) {
  const { l, b } = flickenVon(el); if (!l.length) return sim; if (el.t !== 'w') { const [x0, y0, x1, y1] = gitter(b, sim.zelle); if (x0 < sim.x0 || y0 < sim.y0 || x1 > sim.x0 + sim.nx || y1 > sim.y0 + sim.ny) sim = sim.kopie(x0, y0, x1, y1); } return yield* setzeFlicken(sim, l, el.t === 'w');
}
function* ganz(el, grob = 1) { let sim = yield* ablauf(el, 0, grob); for (let i = 0, n; i < 420; i += n) { n = Math.min(sim.happen(), 420 - i); if (!sim.schritte(n)) break; yield; } sim.absetzen(); if (el.fl) sim = yield* geflickt(sim, el); return el.t === 'w' ? ueberDenRand(sim) : sim; }
const trocken = (k, p) => { const da = speicher.get(k); if (da && (da.sim || da.q >= p.q)) return da; const e = lege(p, {}); e.fertig = true; return ablegen(k, e); };
/** Bild einer Pfütze. spaet: Ansicht am Bildschirm, darf später kommen (null) und zeigt nasse Farbe; sonst immer fertig getrocknet. s: Gerätepixel je lokaler Einheit */
function bildVon(el, spaet, s = Infinity, nurDa = false) {
  const k = schluessel(el), e = holen(k); if (e) e.bild = jetzt();
  if (!spaet) { if (e?.sim && !e.fertig) return (e.trocken ||= malen(e.sim.kopie().trocknen(), {})); return e?.q >= 1 ? e : trocken(k, durch(nassRoh(el))); }
  if (e && !e.fertig) { starte(e); return e; }
  const Z = zelleVon(el), g = s * Z * (eng.z === haupt?.view.cam?.z ? eng.f : 1), q = g > 0.5 ? 1 : Math.max(1 / 32, 2 ** Math.ceil(Math.log2(g))); if ((e && e.q >= q) || nurDa) return e || null;
  if (!e) { // Weniges sofort rechnen, damit nichts aufblitzt
    const t = performance.now(), b = nassBox(el); if (t - fenster > 250) { fenster = t; verbraucht = 0; }
    if (!offen('nass') && verbraucht < 60 && !viele() && (b[2] - b[0]) * (b[3] - b[1]) < 9e4 * Z * Z) { const n = trocken(k, durch(nassRoh(el, q))); fenster = performance.now(); verbraucht += fenster - t; return n; }
  }
  const rein = ({ p, l, g, c, c2, w, o, n, nei, s, t, b, m }) => ({ p, l, g, c, c2, w, o, n, nei, s, t, b, m }), nackt = el.t === 'w' ? el : { ...(el.t === 'g' ? { t: 'g', n: el.n, c: el.c.map(rein) } : rein(el)), ...(el.fl && { fl: el.fl }) };
  bestelle('n' + q + k, 'nass', { art: 'nass', el: nackt, q }, () => nassRoh(el, q), (p) => trocken(k, p)); return e || null;
}
/** Fertig getrocknete Pfütze für die Ausgabe, in Threads gerechnet. zeichneNass() findet sie in env.vorrat */
export async function nassDruck(el) {
  const e = speicher.get(schluessel(el)); if (e && ((e.sim && !e.fertig) || e.q >= 1)) return bildVon(el, false);
  return { ...lege(await rechneAus({ art: 'nass', el, q: 1 }, () => nassRoh(el), 60), {}), fertig: true };
}
// ---------- Flicken ----------
const vorher = new WeakMap(), beckenEl = (el) => (el.t === 'p' || el.t === 'f') && !!el.f && el.fu?.a === 'aqua', zahlen = (s) => s.reduce((n, { c }) => n + c.length, 0);
/** Lässt sich in die Farbe von el ein Flicken setzen? Mit s, d: genau dieser */
export function flickbar(el, s, d = null) {
  if (!(beckenEl(el) || rechenbar(el)) || el.live || (el.fl?.length || 0) >= FLICKEN) return false; if (!s) return true;
  if (!s.length || (el.fl || []).reduce((n, f) => n + zahlen(f.s), zahlen(s)) > FLICKZAHLEN) return false; if (beckenEl(el)) return true; const f = { s, d }; return flickenVon({ ...el, fl: [...(el.fl || []), f] }).l.includes(f);
}
/** Neues Element, in dem der Umriss s (Maße von el) mit der Farbe von x + d gefüllt ist; d null: vom Umriss her, mit der Körnung des Papiers. Geht es nicht, bleibt el, wie es ist */
export function flicke(el, s, d) { if (!flickbar(el, s, d)) return el; const fl = [...(el.fl || []), { s, d: d ? [d[0], d[1]] : null }]; vorher.set(fl, el); return { ...el, fl }; }
/** Flicken der Gruppe el für ihr Mitglied c, wenn sie aufgelöst wird. Der Ausgleich addiert sich über alle Striche zu demselben Bild */
export function flickenFuer(el, c) {
  const J = inv(c.m), l = el.fl.map(({ s, d }) => ({ s: s.map(({ c: p, z }) => { const o = []; for (let i = 0; i < p.length; i += 2) o.push(...apply(J, p[i], p[i + 1])); return { c: o, z }; }), d: d && [J[0] * d[0] + J[2] * d[1], J[1] * d[0] + J[3] * d[1]] })), fl = flickenVon({ ...c, fl: l }).l; return fl.length ? fl : null;
}
/** Woher die Farbe eines geflickten Elements an der Stelle (x, y) kommt: Liste von Stellen, an denen es ohne Flicken gefärbt sein müsste */
export function herkunft(el, x, y) {
  const { l } = flickenVon(el); for (let k = l.length - 1; k >= 0; k--) { const { s, d } = l[k]; if (!drin(s, x, y)) continue; if (d) { x += d[0]; y += d[1]; continue; } return ringe(s).r.flatMap((p) => { const o = [], n = Math.max(2, 2 * Math.ceil(p.length / 32)); for (let i = 0; i < p.length; i += n) o.push([p[i], p[i + 1]]); return o; }); } return [[x, y]];
}
/** Zeichnet eine Pfütze; false, wenn ihr Bild noch nicht fertig ist. S: lokal -> Gerätepixel */
/** Solange eine Pfütze aus gespiegelten Strichen noch gerechnet wird, bleibt das Bild stehen, das beim Malen zu sehen war */
function vertritt(ctx, el, S, env, a) { const V = vertretung; if (V?.G !== el) return false; for (const c of el.c) V.v.zeichne(ctx, V.el, mul(S, c.m), env, a, V.blaetter); return true; }
/** Bis der neue Flicken gerechnet ist, bleibt das Bild ohne ihn stehen */
function ungeflickt(ctx, el, S, env, a) { let v = el.fl && vorher.get(el.fl); while (v && !speicher.has(schluessel(v))) v = v.fl && vorher.get(v.fl); return !!v && zeichneNass(ctx, { ...v, m: el.m, weg: el.weg }, S, env, a); }
export function zeichneNass(ctx, el, S, env, a) {
  if (el.live) return el.live.zeichne(ctx, el, S, env, a);
  const e = env.vorrat?.get(el) || bildVon(el, env.spaet, scaleOf(S), env.probe); if (!e) return !!env.spaet && !env.probe && (vertritt(ctx, el, S, env, a) || ungeflickt(ctx, el, S, env, a)); if (env.spaet && vertretung?.G === el) vertretung = null;
  if (env.spaet && !env.probe) { const r = boxOf(S, nassBox(el)), c = haupt?.view.drawnKey?.(); e.wo = e.cam === c && e.wo ? union(e.wo, r) : r; e.cam = c; }
  const { cv } = e, G = mul(S, [e.z, 0, 0, e.z, e.x, e.y]), v = boxOf(inv(G), [0, 0, env.w, env.h]), r = env.spaet ? 1 : 2 + Math.ceil(4 / scaleOf(G)), x0 = clamp(Math.floor(v[0]) - r, 0, cv.width), y0 = clamp(Math.floor(v[1]) - r, 0, cv.height), x1 = clamp(Math.ceil(v[2]) + r, 0, cv.width), y1 = clamp(Math.ceil(v[3]) + r, 0, cv.height);
  if (x1 <= x0 || y1 <= y0) return true;
  const arten = env.dark || !e.licht || env.leer ? ['cv'] : ['mal', 'licht'], misch = env.dark ? ['source-over'] : arten.length > 1 ? ['multiply', 'lighter'] : ['multiply'];
  if (e.f && scaleOf(G) > 1.15 && !env.probe && scharf(ctx, e, el, G, env, a, arten, misch)) return true;
  const bild = (n) => (el.weg ? radiert(e, n, el.weg) : e[n]), put = (c, art) => { const M = mul(G, [x1 - x0, 0, 0, y1 - y0, x0, y0]); ctx.setTransform(...M); ctx.globalCompositeOperation = art; ctx.globalAlpha = a; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(c, x0, y0, x1 - x0, y1 - y0, 0, 0, 1, 1); };
  // Deckende Farbe: erst schluckt sie Licht des Untergrunds, dann gibt sie eigenes Streulicht dazu
  arten.forEach((n, i) => put(bild(n), misch[i]));
  ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1; return true;
}
const feine = new Map(); let feinSumme = 0, liveMass = 1.5e6, nachholen = 0;
const vergissFein = (k) => { const s = feine.get(k); if (s) { feine.delete(k); feinSumme -= s.zahl; } };
/** Radierte Stellen aus einem scharfen Ausschnitt nehmen. T: lokal -> Bildpunkt */
const ausradieren = (c, weg, T) => { const x = c.getContext('2d'); x.globalCompositeOperation = 'destination-out'; x.setTransform(...T); x.beginPath(); wegPfad(x, weg); x.fill(); x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = 'source-over'; };
/**
 * Zeichnet die Pfütze in der Auflösung des Bildschirms statt der des Rechengitters. G: Zelle -> Gerätepixel.
 * false: Das scharfe Bild fehlt noch, bis dahin genügt das grobe.
 */
function scharf(ctx, e, el, G, env, a, arten, misch) {
  const J = inv(G), R = [Math.round(G[4]), Math.round(G[5])], nass = !e.fertig, p = boxOf([G[0], G[1], G[2], G[3], 0, 0], [0, 0, e.cv.width, e.cv.height]), rand = env.spaet && !nass ? 1 / 8 : 0;
  const seh = (r) => { const x = Math.round(env.w * r), y = Math.round(env.h * r); return [Math.max(Math.floor(p[0]), -R[0] - x), Math.max(Math.floor(p[1]), -R[1] - y), Math.min(Math.ceil(p[2]), env.w - R[0] + x), Math.min(Math.ceil(p[3]), env.h - R[1] + y)]; }, da = seh(0); if (da[2] <= da[0] || da[3] <= da[1]) return true;
  const opt = { zelle: e.z, ort: [e.x, e.y], arten }, gl = kannGL(e.f), rechne = (b, q, alt) => { const w = Math.max(1, Math.round((b[2] - b[0]) * q)), h = Math.max(1, Math.round((b[3] - b[1]) * q)), L = [J[0] / q, J[1] / q, J[2] / q, J[3] / q], o = [J[0] * b[0] + J[2] * b[1], J[1] * b[0] + J[3] * b[1]]; return gl ? schnell(e.f, L, o, w, h, { ...opt, alt }) : langsam(e.f, L, o, w, h, opt); };
  const fertigen = (s, b, q) => { if (el.weg) for (const n of arten) ausradieren(s[n], el.weg, mul([G[0] * q, G[1] * q, G[2] * q, G[3] * q, -b[0] * q, -b[1] * q], [1 / e.z, 0, 0, 1 / e.z, -e.x / e.z, -e.y / e.z])); return s; };
  const lege = (s, b) => { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = a; ctx.imageSmoothingQuality = 'high'; arten.forEach((n, i) => { ctx.globalCompositeOperation = misch[i]; if (s[n].width === b[2] - b[0] && s[n].height === b[3] - b[1]) ctx.drawImage(s[n], R[0] + b[0], R[1] + b[1]); else ctx.drawImage(s[n], R[0] + b[0], R[1] + b[1], b[2] - b[0], b[3] - b[1]); }); ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1; };
  // Ausgabe: in Kacheln, damit auch sehr große Bilder in voller Schärfe entstehen. env.nachher: Der Aufrufer zeichnet selbst, in Happen
  if (!env.spaet) {
    const g = (function* () { for (let y = da[1]; y < da[3]; y += 1024) for (let x = da[0]; x < da[2]; x += 1024) { const b = [x, y, Math.min(da[2], x + 1024), Math.min(da[3], y + 1024)], s = rechne(b, 1); lege(fertigen(gl ? s : yield* s, b, 1), b); yield; } })();
    if (env.nachher) env.nachher.push(g); else durch(g); return true;
  }
  const k = [e.nr, ...G.slice(0, 4).map((v) => v.toPrecision(9)), el.weg ? num(el.weg) : 0, arten.length].join(), rest = env.fein || (env.fein = { ms: 60, zahl: FEIN_JE_BILD }), alt = feine.get(k), v = e.f.v;
  const zahl = (da[2] - da[0]) * (da[3] - da[1]) * arten.length; // Sehr viele große Flächen auf einmal: Was nicht mehr in den Speicher passt, wird mit halber Auflösung gerechnet
  let voll = 1; if (rest.zahl >= zahl) rest.zahl -= zahl; else { rest.knapp ??= KNAPP; if (rest.knapp < zahl / 9) return false; rest.knapp -= zahl / 9; voll = zahl > 2e6 ? 1 / 3 : 1 / 2; }
  if (alt && alt.v === v && (alt.q >= voll || nass) && alt.b[0] <= da[0] && alt.b[1] <= da[1] && alt.b[2] >= da[2] && alt.b[3] >= da[3]) { feine.delete(k); feine.set(k, alt); lege(alt.s, alt.b); return true; }
  const spaeter = () => { if (!env.grob) { nachholen = performance.now(); haupt?.view.redrawSoon(); } return false; };
  if (nass && !gl) return false; if (gl && rest.ms <= 0) return spaeter();
  let b = seh(rand); if (Math.max(b[2] - b[0], b[3] - b[1]) > 4000) b = da; const w = b[2] - b[0], h = b[3] - b[1], q = Math.min(1, 4096 / Math.max(w, h), nass ? Math.sqrt(liveMass / (w * h)) : voll);
  const merke = (s) => { vergissFein(k); const n = w * h * q * q * arten.length; feine.set(k, { s, b, q: nass ? q : voll, v, zahl: n }); feinSumme += n; for (const o of feine.keys()) { if (feinSumme < FEIN || feine.size < 2) break; if (o !== k) vergissFein(o); } return s; };
  if (!gl) { // Ohne Grafikeinheit im Hintergrund, nur für die Ansicht, die gerade zu sehen ist
    if (!env.grob) bestelle('fein' + k, 'nass', null, () => rechne(b, q), (s) => merke(fertigen(s, b, q))); return false;
  }
  const t = performance.now(), s = merke(fertigen(rechne(b, q, alt?.s), b, q)), ms = performance.now() - t; rest.ms -= ms; if (nass) liveMass = clamp(liveMass * clamp(16 / Math.max(1, ms), 0.6, 1.25), 1.2e5, 6e6); lege(s, b); return true;
}
/** Radiertes wird aus dem fertigen Bild genommen: So bleiben die Schnittkanten scharf und die übrige Farbe unverändert */
function radiert(e, n, weg) {
  if (e.weg !== weg) { e.weg = weg; e.rest = {}; } if (e.rest[n]) return e.rest[n];
  const c = (e.rest[n] = flaeche(e[n].width, e[n].height)), x = c.getContext('2d'); x.drawImage(e[n], 0, 0); x.globalCompositeOperation = 'destination-out'; x.setTransform(1 / e.z, 0, 0, 1 / e.z, -e.x / e.z, -e.y / e.z);
  x.beginPath(); wegPfad(x, weg); x.fill(); return c;
}
/** Bild für den SVG-Export: {href, x, y, w, h} (lokal) */
export function alsBild(el) {
  const e = bildVon(el, false), { width: w, height: h } = e.cv, p = Math.min(4, Math.sqrt(6e6 / (w * h)), 4096 / Math.max(w, h));
  if (p > 1.15) { const W = Math.round(w * p), H = Math.round(h * p), L = [w / W, 0, 0, h / H], o = { zelle: e.z, ort: [e.x, e.y] }, { cv } = kannGL(e.f) ? schnell(e.f, L, [0, 0], W, H, o) : durch(langsam(e.f, L, [0, 0], W, H, o)); if (el.weg) ausradieren(cv, el.weg, [W / w / e.z, 0, 0, H / h / e.z, (-e.x / e.z) * (W / w), (-e.y / e.z) * (H / h)]); return { href: cv.toDataURL('image/png'), x: e.x, y: e.y, w: w * e.z, h: h * e.z }; }
  const c = el.weg ? radiert(e, 'cv', el.weg) : e.cv; return { href: c.toDataURL('image/png'), x: e.x, y: e.y, w: c.width * e.z, h: c.height * e.z };
}

// ---------- Gefüllte Flächen ----------
const becken = new WeakMap(), zuletzt = new WeakMap();
/** Die nasse Farbe einer Fläche {t: 'p' oder 'f', f, fu: {a: 'aqua', w, o, u, c2, wi, nr}}. subs: ihre Umrisse */
export function beckenVon(el, subs) {
  let m = becken.get(subs); if (!m) becken.set(subs, (m = new Map())); const u = el.fu, k = [el.f, u.c2, u.w, u.o, u.u, u.wi, u.nr].join() + flSig(el); let B = m.get(k);
  if (!B) { const { r, b } = ringe(subs); B = { t: 'w', n: 1, m: I, r, b, c: el.f, c2: u.c2, w: u.w, o: u.o, u: u.u, wi: u.wi, nr: u.nr, ...(el.fl && { fl: el.fl }) }; if (m.size > 6) m.delete(m.keys().next().value); m.set(k, B); } return B;
}
/** Zeichnet sie; beschneiden muss der Aufrufer. false: noch nichts zu sehen. Beim Verstellen bleibt das vorige Bild stehen, bis das neue fertig ist */
export function zeichneBecken(ctx, B, subs, S, env, a) {
  const e = env.nachher ? { ...env, nachher: null } : env; if (zeichneNass(ctx, B, S, e, a)) { if (env.spaet) zuletzt.set(subs, B); return true; }
  const alt = zuletzt.get(subs); return !!alt && alt !== B && !!speicher.get(schluessel(alt)) && zeichneNass(ctx, alt, S, e, a);
}

// ---------- Malen ----------
const blaetter = {}; let vertretung = null;
/**
 * Bild des Strichs, der gerade entsteht. Er liegt einfach über der nassen Farbe; ineinander laufen beide erst beim Absetzen.
 * Gerechnet wird nur das Stück an der Pinselspitze, das sich seit dem letzten Bild geändert hat. So bleibt das Malen auch in
 * großen Pfützen und bei langen Strichen gleich schnell, und das Gezeigte ist trotzdem so scharf wie das Ergebnis.
 */
class Vorschau {
  #neu(el, S, env, arten) {
    const e = { ...el, m: I }, z = zelleVon(e), st = stempel(e), alt = this.st || [], ende = (st.at(-1) || 0) * 0.75, R = (e.s / 2) * 1.16, w = brushOf('aqua').w, M = S.join() + arten + env.w + ',' + env.h;
    let k = 0, b = emptyBox(); const n = Math.min(st.length, alt.length), dazu = (l, i) => { for (; i < l.length; i += 4) { const r = R * w(l[i + 2]); addPt(b, l[i] - r, l[i + 1] - r); addPt(b, l[i] + r, l[i + 1] + r); } };
    // Ganz von vorn nur, wenn sich Zellgröße, Ansicht oder der Farbverlauf über die Länge merklich ändern
    if (!this.Z || z > this.Z * 1.3 || this.M !== M || (e.c2 && ende > this.lang * 1.25)) { this.Z = z; this.M = M; this.S = S; this.arten = arten; this.lang = Math.max(1e-6, ende * (this.st ? 1.12 : 1)); for (const a of arten) { const c = (blaetter[a] ||= flaeche(env.w, env.h)); if (c.width !== env.w || c.height !== env.h) { c.width = env.w; c.height = env.h; } else c.getContext('2d').clearRect(0, 0, env.w, env.h); } } else {
      const t = this.Z * 0.03; while (k < n && Math.abs(st[k] - alt[k]) < t && Math.abs(st[k + 1] - alt[k + 1]) < t && Math.abs(st[k + 2] - alt[k + 2]) < 0.004) { for (let c = 0; c < 4; c++) st[k + c] = alt[k + c]; k += 4; } dazu(alt, k);
    }
    dazu(st, k); this.st = st; if (b[0] > b[2]) return; const { Z } = this, sicht = boxOf(inv(S), [0, 0, env.w, env.h]);
    b = grow(b, 3 * Z); b = [Math.max(b[0], sicht[0]), Math.max(b[1], sicht[1]), Math.min(b[2], sicht[2]), Math.min(b[3], sicht[3])]; if (b[0] >= b[2] || b[1] >= b[3]) return;
    const [x0, y0, x1, y1] = gitter(grow(b, 4 * Z), Z), p = punkte(auftragen(new Nass(x0, y0, x1 - x0, y1 - y0, farbenVon([e]), undefined, Z), e, st, e.c2 ? this.lang : undefined));
    const G = mul(S, [Z, 0, 0, Z, p.x, p.y]), J = inv(G), q = boxOf(S, b), X = Math.max(0, Math.floor(q[0])), Y = Math.max(0, Math.floor(q[1])), W = Math.min(env.w, Math.ceil(q[2])) - X, H = Math.min(env.h, Math.ceil(q[3])) - Y; if (W < 1 || H < 1) return;
    const gl = kannGL(p.f), s = gl ? schnell(p.f, J.slice(0, 4), [J[0] * X + J[2] * Y + J[4], J[1] * X + J[3] * Y + J[5]], W, H, { zelle: Z, ort: [p.x, p.y], arten, lesen: true, alt: (this.alt ||= {}) }) : lege(p, {});
    for (const a of arten) { const c = blaetter[a].getContext('2d'); c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(X, Y, W, H); if (gl) { c.drawImage(s[a], X, Y); continue; } c.save(); c.beginPath(); c.rect(X, Y, W, H); c.clip(); c.setTransform(...G); c.imageSmoothingQuality = 'high'; c.drawImage(s[a], 0, 0); c.restore(); }
  }
  /** Wie stempel(), rechnet aber nur, was seit dem vorigen Bild anders ist */
  abdruck(e) {
    const A = (this.A ||= new Abtastung(0.12, abstand(e))), o = (this.roh ||= []), n = A.weiter(strokeGeo(e)), r = A.run; o.length = Math.min(o.length, n * 4);
    for (let i = o.length / 4; i < r.length / 3; i++) o.push(r[i * 3], r[i * 3 + 1], r[i * 3 + 2], i ? o[i * 4 - 1] + Math.hypot(r[i * 3] - r[i * 3 - 3], r[i * 3 + 1] - r[i * 3 - 2]) : 0); return o.slice();
  }
  zeichne(ctx, el, S, env, a, bild = blaetter) {
    const arten = env.dark || env.leer || stoff(el.c).deck <= 0.3 && !(el.c2 && stoff(el.c2).deck > 0.3) ? ['cv'] : ['mal', 'licht'], misch = env.dark ? ['source-over'] : arten.length > 1 ? ['multiply', 'lighter'] : ['multiply'];
    if (this.el !== el) { this.el = el; this.#neu(el, S, env, arten); }
    // Gespiegelte und gedrehte Kopien zeigen dasselbe Bild an anderer Stelle
    const T = mul(S, inv(this.S)), r = boxOf(this.S, strichBox(el)), x = clamp(Math.floor(r[0]) - 2, 0, env.w), y = clamp(Math.floor(r[1]) - 2, 0, env.h), w = clamp(Math.ceil(r[2]) + 2, 0, env.w) - x, h = clamp(Math.ceil(r[3]) + 2, 0, env.h) - y; if (w < 1 || h < 1) return true;
    ctx.setTransform(...(S === this.S || T.every((v, i) => Math.abs(v - I[i]) < 1e-6) ? I : T)); ctx.globalAlpha = a; this.arten.forEach((n, i) => { ctx.globalCompositeOperation = misch[i] || 'source-over'; ctx.drawImage(bild[n], x, y, w, h, x, y, w, h); }); ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1; return true;
  }
}
/** Ein begonnener Aquarellstrich. nass: läuft in frische Farbe derselben Ebene hinein */
export class Pinselzug {
  constructor(layer, nass) { this.nass = nass ? this.#offene(layer) : []; this.dabei = []; this.basis = null; }
  /** Noch feuchte Pfützen, über denen nur weitere Lasuren liegen (deren Reihenfolge ist für das Bild ohne Belang) */
  #offene(layer) {
    const o = [], it = layer.items; for (let i = it.length - 1; i >= 0 && istNass(it[i]) && !(it[i].t === 'g' && it[i].o < 1); i--) { const e = speicher.get(schluessel(it[i])); if (e?.sim && !e.fertig && !it[i].weg) o.push({ el: it[i], e }); } return o;
  }
  #trifft({ el, e }, z) {
    const M = mul(inv(el.m), z.m), Z = e.sim.zelle, r = (z.s / 2) * scaleOf(M); if (!hits(boxOf(M, strichBox(z)), nassBox(el))) return false;
    for (let i = 0; i < z.p.length; i += 3) { const [x, y] = apply(M, z.p[i], z.p[i + 1]), R = r * brushOf('aqua').w(z.p[i + 2]); for (const [u, v] of [[0, 0], [R, 0], [-R, 0], [0, R], [0, -R]]) if (e.sim.feucht((x + u) / Z, (y + v) / Z)) return true; } return false;
  }
  /** Fängt der Strich in nasser Farbe an? */
  inNass(z) { z = { ...z, p: z.p.slice() }; return this.nass.some((o) => this.#trifft(o, z)); }
  /** Der Strich, solange er entsteht. bild: gemeinsam für alle Bilder dieses Strichs */
  vorschau(z) { z = { ...z, n: 1, live: (this.bild ||= new Vorschau()) }; if (rechenbar(z)) return z; const { n, live, ...ohne } = z; return ohne; }
  /** Element für den fertigen Strich z: allein oder vereint mit den Pfützen, die er berührt */
  element(z, id = z.id) {
    // Eigene Punktliste: Die wächst beim Zeichnen weiter, Zwischenspeicher hängen aber an ihr
    z = { ...z, n: 1, p: z.p.slice() }; if (!rechenbar(z)) { const { n, ...ohne } = z; return ohne; }
    for (const o of this.nass) if (!this.dabei.includes(o) && this.#trifft(o, z)) { this.dabei.push(o); this.basis = null; }
    let el = z, sim = null;
    if (this.dabei.length) {
      const alt = this.dabei.slice().sort((a, b) => b.e.sim.takt - a.e.sim.takt), A = alt[0], M0 = inv(A.el.m), T = A.e.sim.takt;
      const c = alt.flatMap(({ el: g, e }) => { const M = mul(M0, g.m), dt = T - e.sim.takt; return (g.t === 'g' ? g.c : [{ ...g, m: I, n: 1 }]).map((k) => ({ ...k, m: mul(M, k.m), n: k.n + dt })); });
      const G = { id, t: 'g', n: 1, m: A.el.m, c: [...c, { ...z, m: mul(M0, z.m), n: T + 1 }] }, neu = G.c.at(-1), farben = new Set(G.c.flatMap((k) => [k.c, k.c2]).filter(Boolean));
      if (farben.size <= STOFFE && Math.abs(zelleVon(G) / A.e.sim.zelle - 1) < 1e-3) {
        this.basis ||= alt.length > 1 ? durch(ablauf({ ...G, c }, T)) : A.e.sim;
        const [x0, y0, x1, y1] = gitter(boxOf(neu.m, strichBox(neu)), this.basis.zelle); sim = auftragen(this.basis.kopie(x0, y0, x1, y1, farbenVon([neu], this.basis.stoffe)), neu); el = G;
      } else this.dabei = []; // zu groß oder zu bunt: als eigene Lasur darüber
    }
    if (!sim) { const Z = zelleVon(z), [x0, y0, x1, y1] = gitter(strichBox(z), Z); sim = auftragen(new Nass(x0, y0, x1 - x0, y1 - y0, farbenVon([z]), undefined, Z), { ...z, m: I }); }
    if (this.live) entferne(this.live.k);
    this.live = ablegen(schluessel(el), malen(sim, { sim, halt: true })); return el;
  }
  get ersetzt() { return new Set(this.dabei.map((o) => o.el.id)); }
  /** Strich ist fertig: ab jetzt läuft die Farbe */
  los() { if (!this.live) return; const e = this.live; for (const o of this.dabei) laufend.delete(o.e); this.live = null; e.halt = false; starte(e); }
  /** Die Vorschau vertritt das Element G, bis dessen Bild gerechnet ist */
  bleibt(G) { if (this.bild?.st) vertretung = { G, v: this.bild, el: this.bild.el, blaetter: { ...blaetter } }; for (const k in blaetter) delete blaetter[k]; }
  weg() { if (this.live) { entferne(this.live.k); this.live = null; } }
}
/** Fasst gleichzeitig entstandene Striche (Symmetrie) zu einer Pfütze zusammen */
export const pfuetze = (list) => { const M = list[0].m, J = inv(M); return { id: uid(), t: 'g', n: 1, m: M, c: list.map((e) => ({ ...e, n: 1, m: mul(J, e.m) })) }; };
/** Nur für Tests: läuft noch etwas? Zwischenspeicher leeren */
export const laeuft = () => laufend.size + offen('nass') + (performance.now() - nachholen < 400 ? 1 : 0);
/** Rechnet eine Pfütze in einem Zug bis zu ihrem Ende */
export function trockne(el) { const g = ganz(el, 1); for (;;) { const r = g.next(); if (r.done) return Object.assign(r.value, { Z: zelleVon(el) }); } }
export const vergiss = () => { speicher.clear(); laufend.clear(); streiche('nass'); eng = { z: 0, f: 1 }; feine.clear(); flaechen = feinSumme = 0; };
