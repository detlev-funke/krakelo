// Inhaltsbasiertes Füllen in nasser Farbe: Ein Flicken holt die Pigmentmengen von einer anderen Stelle und gleicht sie so an,
// dass an seinem Umriss nichts zu sehen ist. Der Unterschied am Umriss läuft nach innen glatt aus (Laplace-Gleichung, je Farbstoff).
// Gerechnet wird auf dem Gitter der trockenen Farbe. Erst danach entstehen Farbe, Säume und Papierkorn in voller Auflösung.
import { clamp } from './geom.js';
import { ringe, raster } from './flaeche.js';

/** Mehr Flicken hat kein Element, und mehr Zahlen haben ihre Umrisse zusammen nicht */
export const FLICKEN = 60, FLICKZAHLEN = 6e4;
const RAND = 4; // Zellen: so breit ist der dunkle Saum am Umriss einer gefüllten Fläche

// ---------- Laplace-Gleichung, mehrstufig ----------
const F = (n) => new Float32Array(n);
// q: So viel zählt die Verbindung zum Bekannten auf der nächsten Stufe. Vom Rand bis zur Mitte einer groben Zelle ist es weiter als bis zur feinen
const stufe = (w, h, k) => { const n = w * h; return { w, h, q: (2 ** k + 1) / (2 ** (k + 1) + 1), R: F(n), U: F(n), K: F(n), D: F(n), b: F(n), u: F(n), c: F(n), e: F(n), p: F(n), r: F(n) }; };
/**
 * Bereitet Z vor: 1 gesucht, 2 bekannt, 0 gesperrt (dorthin fließt nichts). Die äußerste Reihe darf nicht gesucht sein.
 * R, U: Verbindung nach rechts und unten, D: Verbindungen zu Bekanntem, K: Kehrwert ihrer Summe. Jede Stufe fasst 2 × 2 Zellen zusammen.
 */
export function gleichung(Z, w, h) {
  const l = [stufe(w, h, 0)], { R, U, D } = l[0]; for (let i = w; i < Z.length - w; i++) if (Z[i] === 1) { R[i] = +(Z[i + 1] === 1); U[i] = +(Z[i + w] === 1); D[i] = (Z[i - 1] === 2) + (Z[i + 1] === 2) + (Z[i - w] === 2) + (Z[i + w] === 2); }
  for (let a = l[0]; ; a = l.at(-1)) {
    const { w, h, R, U, D, K } = a; for (let i = w; i < K.length - w; i++) { const s = R[i] + R[i - 1] + U[i] + U[i - w] + D[i]; K[i] = s > 0 ? 1 / s : 0; } if (w < 6 || h < 6) return l;
    const g = stufe(((w - 1) >> 1) + 2, ((h - 1) >> 1) + 2, l.length); l.push(g);
    for (let y = 1; y < h - 1; y++) for (let x = 1, i = y * w + 1; x < w - 1; x++, i++) if (K[i] > 0) { const j = ((y + 1) >> 1) * g.w + ((x + 1) >> 1); g.D[j] += D[i] * a.q; if (!(x & 1)) g.R[j] += R[i] / 2; if (!(y & 1)) g.U[j] += U[i] / 2; }
  }
}
function glaette({ w, h, R, U, K }, x, b, mal, erst = 0) {
  for (let n = 0; n < 2 * mal; n++) for (let y = 1; y < h - 1; y++) for (let i = y * w + 1 + ((y + n + erst) & 1), e = y * w + w - 1; i < e; i += 2) { const k = K[i]; if (k > 0) x[i] = (b[i] + R[i] * x[i + 1] + R[i - 1] * x[i - 1] + U[i] * x[i + w] + U[i - w] * x[i - w]) * k; }
}
/** Zur feineren Stufe: Jede Zelle liest weich aus den vier nächsten groben */
function fein({ w, h, K }, x, g, v) {
  for (let y = 1; y < h - 1; y++) for (let q = 1, i = y * w + 1; q < w - 1; q++, i++) if (K[i] > 0) { const j = ((y + 1) >> 1) * g.w + ((q + 1) >> 1), s = j + (q & 1 ? -1 : 1), t = y & 1 ? -g.w : g.w, p = v[j]; x[i] = (9 * p + 3 * (g.K[s] > 0 ? v[s] : p) + 3 * (g.K[j + t] > 0 ? v[j + t] : p) + (g.K[s + t] > 0 ? v[s + t] : p)) / 16; }
}
function runde(l, n, x, b) {
  const a = l[n], g = l[n + 1]; if (!g) { glaette(a, x, b, 20); return; } const { w, h, R, U, K, p, r } = a; glaette(a, x, b, 1); g.c.fill(0); g.e.fill(0);
  for (let y = 1; y < h - 1; y++) for (let q = 1, i = y * w + 1; q < w - 1; q++, i++) if (K[i] > 0) g.c[((y + 1) >> 1) * g.w + ((q + 1) >> 1)] += r[i] = b[i] - x[i] / K[i] + R[i] * x[i + 1] + R[i - 1] * x[i - 1] + U[i] * x[i + w] + U[i - w] * x[i - w];
  // So weit gehen, wie es wirklich hilft: An zerklüfteten Umrissen trifft die grobe Stufe die Größe der Verbesserung nicht genau
  runde(l, n + 1, g.e, g.c); fein(a, p, g, g.e); let s = 0, t = 0; for (let i = w; i < p.length - w; i++) if (K[i] > 0) { const v = p[i]; s += v * r[i]; t += v * (v / K[i] - 2 * (R[i] * p[i + 1] + U[i] * p[i + w])); }
  if (t > 0) { s /= t; for (let i = w; i < p.length - w; i++) x[i] += s * p[i]; } glaette(a, x, b, 1, 1);
}
/** Löst die Gleichung. b: je gesuchter Zelle die Summe der bekannten Nachbarn. Das Ergebnis gilt bis zum nächsten Aufruf */
export function* loese(l, b, runden = 2) {
  l[0].b = b; for (let n = 1; n < l.length; n++) { const a = l[n - 1], g = l[n]; g.b.fill(0); for (let y = 1; y < a.h - 1; y++) for (let q = 1, i = y * a.w + 1; q < a.w - 1; q++, i++) if (a.K[i] > 0) g.b[((y + 1) >> 1) * g.w + ((q + 1) >> 1)] += a.b[i] * a.q; }
  l.at(-1).u.fill(0); for (let n = l.length - 1; n >= 0; n--) { const { u, b } = l[n]; if (l[n + 1]) fein(l[n], u, l[n + 1], l[n + 1].u); for (let i = n ? 1 : runden; i > 0; i--) { runde(l, n, u, b); if (!n) yield; } } return l[0].u;
}

// ---------- Flicken ----------
/** Gewichte, um zwischen den Zellen zu lesen, ohne dass die Körnung verwischt (Lanczos über sechs Zellen) */
const gewichte = (t) => { const g = [-2, -1, 0, 1, 2, 3].map((k) => { const x = Math.PI * (t - k); return x ? (3 * Math.sin(x) * Math.sin(x / 3)) / (x * x) : 1; }), s = g.reduce((a, b) => a + b); return g.map((v) => v / s); };
const teile = (d) => { const i = Math.floor(d), t = d - i; return t < 1e-3 ? [i, 0] : t > 1 - 1e-3 ? [i + 1, 0] : [i, t]; };
/** Verschiebt a (B Zellen breit, w × h mit 3 Zellen Rand ringsum) um den Bruchteil einer Zelle. Wo beide Nachbarn leer sind, bleibt es leer */
function schiebe(a, B, w, h, tx, ty) {
  const lies = (o, p, q, n, G) => { const c = o[p], d = o[p + n]; return c === 0 && d === 0 ? 0 : G[0] * o[p - 2 * n] + G[1] * o[p - n] + G[2] * c + G[3] * d + G[4] * o[p + 2 * n] + G[5] * o[p + 3 * n]; };
  if (tx) { const G = gewichte(tx), o = F(a.length); for (let y = 0; y < h + 7; y++) for (let x = 0, p = y * B + 3; x < w; x++, p++) o[p] = lies(a, p, 0, 1, G); a = o; }
  const o = F(w * h), G = ty && gewichte(ty); for (let y = 0; y < h; y++) for (let x = 0, p = (y + 3) * B + 3; x < w; x++, p++) o[y * w + x] = ty ? lies(a, p, 0, B, G) : a[p]; return o;
}
/** 1, wo eine Zelle weiter als n von allem Gesperrten liegt */
function kern(on, nx, ny, n) {
  let a = Uint8Array.from(on, (v) => +(v !== 255)); for (; n > 0; n--) { const o = new Uint8Array(a.length); for (let y = 1; y < ny - 1; y++) for (let i = y * nx + 1, e = y * nx + nx - 1; i < e; i++) o[i] = a[i] & a[i - 1] & a[i + 1] & a[i - nx] & a[i + nx] & (n & 1 ? 1 : a[i - nx - 1] & a[i - nx + 1] & a[i + nx - 1] & a[i + nx + 1]); a = o; } return a;
}
/** Nimmt aus Z, was mit nichts Bekanntem zusammenhängt: Dort gäbe es nichts fortzusetzen */
function ohneInseln(Z, w) { const da = new Uint8Array(Z.length), l = []; for (let i = 0; i < Z.length; i++) if (Z[i] === 2) l.push(i); while (l.length) { const i = l.pop(); for (const j of [i - 1, i + 1, i - w, i + w]) if (Z[j] === 1 && !da[j]) { da[j] = 1; l.push(j); } } for (let i = 0; i < Z.length; i++) if (Z[i] === 1 && !da[i]) Z[i] = 0; }
/**
 * Setzt Flicken [{s, d}, …] der Reihe nach in die getrocknete Farbe sim. s: Umriss, d: woher die Farbe kommt (null: nur vom Umriss her glatt füllen).
 * becken: Außerhalb der Fläche ist gesperrt. Dort holt sich kein Flicken Farbe, und ihr dunkler Saum behält seine Form.
 */
export function* setzeFlicken(sim, flicken, becken) {
  const { nx, ny, x0, y0, zelle, d: felder, on, liste } = sim, frei = becken && kern(on, nx, ny, RAND);
  for (const { s, d } of flicken) {
    const { r, b } = ringe(s), X = Math.max(0, Math.floor(b[0] / zelle) - x0 - 1), Y = Math.max(0, Math.floor(b[1] / zelle) - y0 - 1), w = Math.min(nx - 1, Math.ceil(b[2] / zelle) - x0 + 1) - X + 1, h = Math.min(ny - 1, Math.ceil(b[3] / zelle) - y0 + 1) - Y + 1; if (!(w > 2 && h > 2)) continue;
    const M = raster(r, X + x0, Y + y0, w, h, zelle), Z = new Uint8Array(w * h), ort = (i) => (Y + ((i / w) | 0)) * nx + X + (i % w); let zahl = 0;
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) { if (!y || !x || y === h - 1 || x === w - 1) M[i] = 0; if (!frei || frei[(Y + y) * nx + X + x]) { Z[i] = M[i] ? 1 : 2; zahl += M[i]; } } if (!zahl) continue;
    if (becken && !d) ohneInseln(Z, w); const G = gleichung(Z, w, h), saum = becken && saumVon(sim, Z, M, w, h, ort), [ix, tx] = d ? teile(d[0] / zelle) : [0, 0], [iy, ty] = d ? teile(d[1] / zelle) : [0, 0], B = w + 7, H = h + 7; let E = null; yield;
    // Quelle samt Rand ausschneiden. In einer gefüllten Fläche wird sie über Saum und Umriss hinaus fortgesetzt
    const quelle = function* (f) {
      const a = F(B * H), von = Math.max(0, 3 - X - ix), bis = Math.min(B, nx + 3 - X - ix); if (bis > von) for (let y = 0; y < H; y++) { const j = Y + iy + y - 3; if (j >= 0 && j < ny) a.set(f.subarray(j * nx + X + ix + von - 3, j * nx + X + ix + bis - 3), y * B + von); }
      if (frei) { if (!E) { const W = B + 2, Q = new Uint8Array(W * (H + 2)); let fehlt = false; for (let y = 0; y < H; y++) for (let x = 0; x < B; x++) { const u = X + ix + x - 3, v = Y + iy + y - 3, da = u >= 0 && v >= 0 && u < nx && v < ny && frei[v * nx + u]; Q[(y + 1) * W + x + 1] = da ? 2 : 1; fehlt ||= !da; } E = { W, Q, l: fehlt && gleichung(Q, W, H + 2) }; }
        if (E.l) { const { W, Q } = E, v = F(Q.length), c = F(Q.length); for (let y = 0; y < H; y++) v.set(a.subarray(y * B, y * B + B), (y + 1) * W + 1); for (let i = W; i < Q.length - W; i++) if (Q[i] === 1) for (const j of [i - 1, i + 1, i - W, i + W]) if (Q[j] === 2) c[i] += v[j]; const u = yield* loese(E.l, c, 1); for (let y = 0; y < H; y++) for (let x = 0; x < B; x++) { const i = (y + 1) * W + x + 1; if (Q[i] === 1) a[y * B + x] = u[i]; } } }
      return schiebe(a, B, w, h, tx, ty);
    };
    for (const f of felder) {
      const g = d ? yield* quelle(f) : null, c = F(w * h), weg = (j) => (Z[j] === 2 ? f[ort(j)] - (g ? g[j] : 0) : 0); let gleich = true; for (let i = w; i < Z.length - w; i++) if (Z[i] === 1 && (Z[i - 1] === 2 || Z[i + 1] === 2 || Z[i - w] === 2 || Z[i + w] === 2)) { c[i] = weg(i - 1) + weg(i + 1) + weg(i - w) + weg(i + w); if (c[i]) gleich = false; }
      const u = gleich ? null : yield* loese(G, c), D = saum && F(w * h); for (let i = w; i < Z.length - w; i++) if (Z[i] === 1) { const j = ort(i), v = Math.max(0, (g ? g[i] : 0) + (u ? u[i] : 0)); if (D) D[i] = v - f[j]; f[j] = v; } if (saum) saum(f, D); yield;
    }
    for (let i = 0; i < Z.length; i++) if (M[i]) { const j = ort(i); if (!on[j]) { on[j] = 1; liste[sim.zahl++] = j; } }
  } return sim;
}
/** Der Saum einer gefüllten Fläche: Er wird mit der Farbe daneben kräftiger oder blasser, behält aber seine Form */
function saumVon({ d: felder, on, nx }, Z, M, w, h, ort) {
  const lage = new Uint8Array(w * h), alle = F(w * h), innen = F(w * h), l = []; for (let i = 0; i < Z.length; i++) { const j = ort(i); for (const f of felder) alle[i] += f[j]; if (Z[i]) { lage[i] = 1; innen[i] = alle[i]; } }
  for (let n = 2; n < RAND + 4; n++) { const neu = []; for (let y = 1; y < h - 1; y++) for (let x = 1, i = y * w + 1; x < w - 1; x++, i++) { if (lage[i] || on[ort(i)] === 255) continue; const v = [i - 1, i + 1, i - w, i + w, i - w - 1, i - w + 1, i + w - 1, i + w + 1].filter((j) => lage[j] && lage[j] < n); if (v.length) neu.push([i, v]); } for (const [i, v] of neu) { lage[i] = n; innen[i] = v.reduce((s, j) => s + innen[j], 0) / v.length; l.push([i, v]); } }
  return (f, D) => { for (const [i, v] of l) { D[i] = v.reduce((s, j) => s + D[j], 0) / v.length; if (M[i]) { const j = ort(i); f[j] = Math.max(0, f[j] + D[i] * clamp(alle[i] / Math.max(innen[i], 1e-3), 0, 4)); } } };
}
