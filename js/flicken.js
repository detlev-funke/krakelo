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
/** Summe über 2r + 1 Zellen im Quadrat, erst längs, dann zeilenweise quer */
function weichzeichnen(a, w, h, r) {
  const o = F(a.length), z = F(a.length), s = new Float64Array(w); for (let y = 0; y < h; y++) { let q = 0; const k = y * w; for (let x = -r; x < w; x++) { if (x + r < w) q += a[k + x + r]; if (x > r) q -= a[k + x - r - 1]; if (x >= 0) z[k + x] = q; } }
  for (let y = -r; y < h; y++) { const p = (y + r) * w, q = (y - r - 1) * w, k = y * w; if (y + r < h) for (let x = 0; x < w; x++) s[x] += z[p + x]; if (y > r) for (let x = 0; x < w; x++) s[x] -= z[q + x]; if (y >= 0) for (let x = 0; x < w; x++) o[k + x] = s[x]; } return o;
}
/**
 * Papierkörnung für Flicken ohne Quelle. Pigment setzt sich in den Tälern des Papiers ab (nass.js): T ist dieser Anteil je Zelle. Wie stark er die
 * Farbe ringsum schwanken lässt, sagt der Vergleich mit den Mengen in einem Streifen um den Flicken. Das Ergebnis gehört zum Papier an dieser Stelle,
 * deshalb läuft das Muster über den Umriss hinweg weiter. Liefert je Farbstoff die Schwankung im Flicken und an seinem Rand oder null
 */
function koernung({ nx, ny, h: relief }, frei, Z, X, Y, w, h, G, grenze, ort) {
  const R = 6, a = Math.max(0, X - 2 * R), b = Math.max(0, Y - 2 * R), W = Math.min(nx, X + w + 2 * R) - a, H = Math.min(ny, Y + h + 2 * R) - b, n = W * H, T = F(n), m = F(n), wo = new Int32Array(n); let mitte = 0;
  for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) { const j = (wo[i] = (b + y) * nx + a + x), u = a + x - X, v = b + y - Y; T[i] = Math.max(0, 0.1 + 1.5 * (1 - 2 * relief[j])); mitte += T[i]; m[i] = (!frei || frei[j]) && !(u >= 0 && v >= 0 && u < w && v < h && Z[v * w + u] === 1) ? 1 : 0; }
  mitte /= n; const mal = (f, ort) => { const o = F(n); for (let i = 0; i < n; i++) if (m[i]) o[i] = f[ort ? ort[i] : i]; return weichzeichnen(o, W, H, R); }, zahl = mal(m), Tm = mal(T);
  return function* (f) {
    const fm = mal(f, wo); yield; let xy = 0, xx = 0, yy = 0, k = 0; for (let i = 0; i < n; i++) { if (!m[i] || !(zahl[i] > 20)) continue; const q = fm[i] / zahl[i], v = f[wo[i]] - q; if (!(q > 1e-3) || Math.abs(v) > 0.6 * q) continue; const u = q * (T[i] - Tm[i] / zahl[i]); xy += u * v; xx += u * u; yy += v * v; k++; }
    // Hängt die Schwankung kaum vom Papier ab, ist es keine Körnung
    const S = k > 40 && xy > 0 ? clamp(xy / xx, 0, 1.2) * clamp((xy / Math.sqrt(xx * yy) - 0.15) / 0.2, 0, 1) : 0; if (!S) return null;
    const c = F(w * h), g = F(w * h); for (const [i, j] of grenze) c[i] += f[ort(j)]; const u = yield* loese(G, c, 1), an = (i) => ((i / w) | 0) * W + (Y - b) * W + (i % w) + X - a;
    for (let i = w; i < g.length - w; i++) if (Z[i] === 1) g[i] = u[i] * S * (T[an(i)] - mitte); for (const [, j] of grenze) { const i = an(j); g[j] = (zahl[i] ? fm[i] / zahl[i] : 0) * S * (T[i] - mitte); } return g;
  };
}
/**
 * Setzt Flicken [{s, d}, …] der Reihe nach in die getrocknete Farbe sim. s: Umriss, d: woher die Farbe kommt (null: vom Umriss her glatt füllen und die Körnung des Papiers fortsetzen).
 * becken: Außerhalb der Fläche ist gesperrt. Dort holt sich kein Flicken Farbe, und ihr dunkler Saum behält seine Form.
 */
export function* setzeFlicken(sim, flicken, becken) {
  const { nx, ny, x0, y0, zelle, d: felder, on, liste } = sim, frei = becken && kern(on, nx, ny, RAND);
  for (const { s, d } of flicken) {
    const { r, b } = ringe(s), X = Math.max(0, Math.floor(b[0] / zelle) - x0 - 1), Y = Math.max(0, Math.floor(b[1] / zelle) - y0 - 1), w = Math.min(nx - 1, Math.ceil(b[2] / zelle) - x0 + 1) - X + 1, h = Math.min(ny - 1, Math.ceil(b[3] / zelle) - y0 + 1) - Y + 1; if (!(w > 2 && h > 2)) continue;
    const M = raster(r, X + x0, Y + y0, w, h, zelle), Z = new Uint8Array(w * h), ort = (i) => (Y + ((i / w) | 0)) * nx + X + (i % w); let zahl = 0;
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) { if (!y || !x || y === h - 1 || x === w - 1) M[i] = 0; if (!frei || frei[(Y + y) * nx + X + x]) { Z[i] = M[i] ? 1 : 2; zahl += M[i]; } } if (!zahl) continue;
    if (becken && !d) ohneInseln(Z, w); const G = gleichung(Z, w, h), saum = becken && (yield* saumVon(sim, frei, M, w, h, ort)), [ix, tx] = d ? teile(d[0] / zelle) : [0, 0], [iy, ty] = d ? teile(d[1] / zelle) : [0, 0], B = w + 7, H = h + 7, grenze = []; for (let i = w; i < Z.length - w; i++) if (Z[i] === 1 && G[0].D[i]) for (const j of [i - 1, i + 1, i - w, i + w]) if (Z[j] === 2) grenze.push([i, j]); const korn = d ? null : koernung(sim, frei, Z, X, Y, w, h, G, grenze, ort); let E = null; yield;
    // Quelle samt Rand ausschneiden. In einer gefüllten Fläche wird sie über Saum und Umriss hinaus fortgesetzt
    const quelle = function* (f) {
      const a = F(B * H), von = Math.max(0, 3 - X - ix), bis = Math.min(B, nx + 3 - X - ix); if (bis > von) for (let y = 0; y < H; y++) { const j = Y + iy + y - 3; if (j >= 0 && j < ny) a.set(f.subarray(j * nx + X + ix + von - 3, j * nx + X + ix + bis - 3), y * B + von); }
      if (frei) { if (!E) { const W = B + 2, Q = new Uint8Array(W * (H + 2)); let fehlt = false; for (let y = 0; y < H; y++) for (let x = 0; x < B; x++) { const u = X + ix + x - 3, v = Y + iy + y - 3, da = u >= 0 && v >= 0 && u < nx && v < ny && frei[v * nx + u]; Q[(y + 1) * W + x + 1] = da ? 2 : 1; fehlt ||= !da; } E = { W, Q, l: fehlt && gleichung(Q, W, H + 2) }; }
        if (E.l) { const { W, Q } = E, v = F(Q.length), c = F(Q.length); for (let y = 0; y < H; y++) v.set(a.subarray(y * B, y * B + B), (y + 1) * W + 1); for (let i = W; i < Q.length - W; i++) if (Q[i] === 1) for (const j of [i - 1, i + 1, i - W, i + W]) if (Q[j] === 2) c[i] += v[j]; const u = yield* loese(E.l, c, 1); for (let y = 0; y < H; y++) for (let x = 0; x < B; x++) { const i = (y + 1) * W + x + 1; if (Q[i] === 1) a[y * B + x] = u[i]; } } }
      return schiebe(a, B, w, h, tx, ty);
    };
    for (const f of felder) {
      const g = yield* d ? quelle(f) : korn(f), c = F(w * h); let gleich = true; for (const [i, j] of grenze) { const v = f[ort(j)] - (g ? g[j] : 0); if (v) { c[i] += v; gleich = false; } }
      const u = gleich ? null : yield* loese(G, c), D = saum && F(w * h); for (let y = 1; y < h - 1; y++) for (let i = y * w + 1, e = i + w - 2, j = (Y + y) * nx + X + 1; i < e; i++, j++) if (Z[i] === 1) { const v = Math.max(0, (g ? g[i] : 0) + (u ? u[i] : 0)); if (D) D[i] = v - f[j]; f[j] = v; } if (saum) yield* saum(f, D); yield;
    }
    for (let i = 0; i < Z.length; i++) if (M[i]) { const j = ort(i); if (!on[j]) { on[j] = 1; liste[sim.zahl++] = j; } }
  } return sim;
}
/**
 * Der Saum einer gefüllten Fläche: Er wird mit der Farbe daneben kräftiger oder blasser, behält aber seine Form. Die Änderung D neben ihm
 * setzt sich glatt in ihn fort und endet dort, wo der Flicken ihn verlässt.
 */
function* saumVon({ d: felder, on }, frei, M, w, h, ort) {
  const n = w * h, alle = F(n), Q = new Uint8Array(n), P = new Uint8Array(n), innen = (i) => frei[ort(i)], rand = (i) => i % w === 0 || i % w === w - 1 || i < w || i >= n - w; let da = false;
  for (let i = 0; i < n; i++) { const j = ort(i); if (on[j] === 255) continue; for (const f of felder) alle[i] += f[j]; P[i] = innen(i) ? 2 : rand(i) ? 0 : 1; Q[i] = P[i] !== 1 || !M[i] ? 2 : 1; da ||= Q[i] === 1; } if (!da) return null;
  const setzeFort = function* (l, Z, v) { const c = F(n); for (let i = w; i < n - w; i++) if (Z[i] === 1) for (const j of [i - 1, i + 1, i - w, i + w]) if (Z[j] === 2) c[i] += v[j]; return yield* loese(l, c); };
  const menge = (yield* setzeFort(gleichung(P, w, h), P, alle)).slice(), l = gleichung(Q, w, h);
  return function* (f, D) { const u = yield* setzeFort(l, Q, D); for (let i = w; i < n - w; i++) if (Q[i] === 1) { const j = ort(i); f[j] = Math.max(0, f[j] + u[i] * clamp(alle[i] / Math.max(menge[i], 1e-3), 0, 4)); } };
}
