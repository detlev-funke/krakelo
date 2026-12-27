// Vermengen: lässt die Farben eines fertig gerechneten Gusses an ihren Grenzen ineinanderlaufen. Die Formen (acryl.js, rund.js)
// hängen nicht davon ab, darum kostet ein anderer Wert am Regler nur diesen Schritt und nicht die ganze Rückverfolgung.
// Gemischt wird über die Absorption der Pigmente. Alle Acrylfarben streuen gleich stark, siehe acrylstoff() in color.js.
import { clamp } from './geom.js';
import { acrylstoff, schicht, kodiert } from './color.js';
import { gewichte, verwische } from './rund.js';

/** Breite der Glockenkurve je Reichweite: zweimal gleitend gemittelt über ± Reichweite ist dasselbe */
export const GLOCKE = 0.816;
/** So viele Bildpunkte ringsum wirken bei r Bildpunkten Reichweite noch herein */
export const mengRand = (r) => (r > 0 ? Math.ceil(3 * GLOCKE * r) + 2 : 0);
/** Bildpunkte je Zelle: Weite Übergänge sind glatt, dafür genügt ein gröberes Raster */
export const mengZelle = (r) => Math.max(1, Math.floor((GLOCKE * r) / 2.5));
// Farbwert (sRGB 0–1) einer deckenden Schicht zur Absorption K, über 1 / (1 + √K) aus einer Tabelle
const STUFEN = 4096; let tab; const wert = (K) => { tab ||= Float32Array.from({ length: STUFEN + 2 }, (_, i) => { const u = Math.max(i, 1) / STUFEN, q = Math.max(0, 1 / u - 1); return kodiert(schicht(q * q, 8)[0]); }); const u = STUFEN / (1 + Math.sqrt(K)), i = u | 0; return tab[i] + (tab[i + 1] - tab[i]) * (u - i); };

/**
 * geo: {o: Bildpunkte, kl: Nummer der Farbe je Bildpunkt oder -1, li: Licht vom Wulst · 400, w, h}, farben: Farbe je Nummer, r: Reichweite in Bildpunkten.
 * ax, ay: Lage der linken oberen Ecke im Raster der ganzen Zeichnung, damit Kacheln zusammenpassen.
 * ring(x, y, b, h, c): Farbnummern außerhalb, b × h Zellen zu je c Bildpunkten ab Bildpunkt (x, y), oder null. Ergebnis: neue Bildpunkte.
 * raster: Ist der Übergang weit genug, genügt dem Aufrufer das grobe Farbraster {gitter, W, H, c, x, y}: Zelle 0 beginnt bei Bildpunkt (x, y)
 */
export function* vermenge({ o, kl, li, w, h }, farben, r, ax = 0, ay = 0, ring = null, raster = false) {
  const c = mengZelle(r), s = GLOCKE * r, m = Math.ceil((3 * s) / c) + 1, px = ((ax % c) + c) % c, py = ((ay % c) + c) % c, W = Math.ceil((w + px) / c) + 2 * m, H = Math.ceil((h + py) / c) + 2 * m, N = W * H;
  const F = [0, 1, 2, 3].map(() => new Float32Array(N)), [A, B, C, D] = F, stoffe = farben.map((f) => acrylstoff(f).K), eins = 1 / (c * c);
  const zelle = new Int32Array(w); for (let x = 0; x < w; x++) zelle[x] = (((x + px) / c) | 0) + m;
  for (let y = 0; y < h; y++) { const q = (((y + py) / c | 0) + m) * W; let alt = -1, K = null; for (let x = 0, j = y * w; x < w; x++, j++) { const l = kl[j]; if (l < 0) continue; if (l !== alt) K = stoffe[(alt = l)]; const i = q + zelle[x]; A[i] += K[0] * eins; B[i] += K[1] * eins; C[i] += K[2] * eins; D[i] += eins; } if (y % 256 === 255) yield; }
  if (ring) for (const [x, y, b, l] of [[0, 0, W, m], [0, H - m, W, m], [0, m, m, H - 2 * m], [W - m, m, m, H - 2 * m]]) {
    const n = ring((x - m) * c - px, (y - m) * c - py, b, l, c); if (n) for (let v = 0, e = 0; v < l; v++) for (let u = 0, i = (y + v) * W + x; u < b; u++, i++, e++) if (n[e] >= 0) { const K = stoffe[n[e]]; A[i] = K[0]; B[i] = K[1]; C[i] = K[2]; D[i] = 1; } yield;
  }
  const t = new Float32Array(N); for (const f of F) { verwische(f, W, H, Math.sqrt(Math.max(0.09, (s * s - (c * c - 1) / 12) / (c * c))), t); yield; }
  for (let i = 0; i < N; i++) { const d = D[i]; if (d < 1e-4) { A[i] = B[i] = C[i] = D[i] = 0; continue; } A[i] = wert(A[i] / d); B[i] = wert(B[i] / d); C[i] = wert(C[i] / d); D[i] = 1; } yield;
  if (raster && c > 1) { const g = new Uint8ClampedArray(N * 4); for (let i = 0; i < N; i++) if (D[i]) { g[i * 4] = A[i] * 255; g[i * 4 + 1] = B[i] * 255; g[i * 4 + 2] = C[i] * 255; g[i * 4 + 3] = 255; } return { gitter: g, W, H, c, x: -px - m * c, y: -py - m * c }; }
  // Zwischen den Zellen linear. Sehr schmale Übergänge gehen in die geglättete Kante des Bildes ohne Vermengen über
  const aus = new Uint8ClampedArray(o.length), hart = 1 - clamp((r - 0.4) / 1.2, 0, 1), I = new Int32Array(w), T = new Float32Array(w); for (let x = 0; x < w; x++) { const q = (x + px + 0.5) / c - 0.5 + m; I[x] = Math.floor(q); T[x] = q - I[x]; }
  for (let y = 0; y < h; y++) {
    const q = (y + py + 0.5) / c - 0.5 + m, J = Math.floor(q), ty = q - J, zeile = J * W;
    for (let x = 0, j = y * w; x < w; x++, j++) {
      const a = o[j * 4 + 3]; if (!a) continue; const i = zeile + I[x], tx = T[x], l = li[j] / 400, hell = l > 0 ? 1 - l : 1 + l, plus = l > 0 ? 255 * l : 0; let R, G, U;
      if (c === 1) { R = A[i]; G = B[i]; U = C[i]; } else { const g0 = (1 - tx) * (1 - ty) * D[i], g1 = tx * (1 - ty) * D[i + 1], g2 = (1 - tx) * ty * D[i + W], g3 = tx * ty * D[i + W + 1], g = 1 / (g0 + g1 + g2 + g3 + 1e-9); R = (A[i] * g0 + A[i + 1] * g1 + A[i + W] * g2 + A[i + W + 1] * g3) * g; G = (B[i] * g0 + B[i + 1] * g1 + B[i + W] * g2 + B[i + W + 1] * g3) * g; U = (C[i] * g0 + C[i + 1] * g1 + C[i + W] * g2 + C[i + W + 1] * g3) * g; }
      const e = j * 4, f = 255 * hell * (1 - hart), g = plus * (1 - hart); aus[e] = R * f + g + o[e] * hart; aus[e + 1] = G * f + g + o[e + 1] * hart; aus[e + 2] = U * f + g + o[e + 2] * hart; aus[e + 3] = a;
    }
    if (y % 128 === 127) yield;
  }
  return aus;
}
