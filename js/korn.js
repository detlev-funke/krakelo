// Feine Körnung für die Ausgabe: Dieselben Muster wie am Bildschirm, aber in der Auflösung des Bildes gerechnet statt vergrößert.
// Jedes Muster ist kachelbar. Zwischen den Zellen wird glatt gelesen, dazu kommen feinere Stufen desselben Rauschens.

/** So viele Punkte je Zelle braucht ein Muster, dessen Zellen im Bild s Bildpunkte groß sind: Zweierpotenz bis max */
export const stufe = (s, max = 16) => (s <= 1.01 ? 1 : Math.min(max, 2 ** Math.ceil(Math.log2(s) - 0.01)));
const gewicht = (t, o, i) => { const q = t * t, c = q * t; o[i] = (2 * q - c - t) / 2; o[i + 1] = (3 * c - 5 * q + 2) / 2; o[i + 2] = (4 * q - 3 * c + t) / 2; o[i + 3] = (c - q) / 2; }; // Catmull-Rom
const W = new Float64Array(8);
/** Addiert zur Zeile o das Rauschen v (g × g Zellen, gekachelt) ab der Stelle (x, y) in Schritten d, mal a */
function addiere(o, v, g, x, y, d, a) {
  const j = Math.floor(y), R = new Float32Array(g), m = (i) => ((i % g) + g) % g; gewicht(y - j, W, 4);
  for (let e = 0; e < 4; e++) { const z = m(j - 1 + e) * g, w = W[4 + e] * a; for (let i = 0; i < g; i++) R[i] += v[z + i] * w; }
  let i = Math.floor(x), t = x - i; i = m(i); for (let k = 0; k < o.length; k++) {
    gewicht(t, W, 0); o[k] += W[0] * R[i ? i - 1 : g - 1] + W[1] * R[i] + W[2] * R[i + 1 < g ? i + 1 : i + 1 - g] + W[3] * R[i + 2 < g ? i + 2 : i + 2 - g];
    t += d; while (t >= 1) { t--; if (++i === g) i = 0; }
  }
}
/** Kachel mit n Punkten Kantenlänge, in Happen: streifenweise gefüllt, damit nicht noch einmal so viel Speicher nötig ist. male(y, Bildpunkte der Zeile) */
function* kachel(n, male) {
  const c = Object.assign(document.createElement('canvas'), { width: n, height: n }), x = c.getContext('2d'), d = x.createImageData(n, 32);
  for (let y = 0; y < n; y += 32) { for (let e = 0; e < 32; e++) male(y + e, d.data.subarray(e * n * 4, (e + 1) * n * 4)); x.putImageData(d, 0, y); yield; } return c;
}
const masken = new Map(), durch = (g) => { let r; do r = g.next(); while (!r.done); return r.value; };
/** Kreide und Bleistift als schwarze Maske. v: Rauschen aus scene.js mit n × n Zellen, cover: Schwelle, f: Punkte je Zelle */
export const kornMaske = (...a) => masken.get(a[2] + '|' + a[3]) || durch(maskeVor(...a));
/** Dasselbe in Happen vorausgerechnet */
export function* maskeVor(v, n, cover, f) {
  const k = cover + '|' + f; let c = masken.get(k); if (c) return c; if (masken.size > 2) masken.clear();
  const z = new Float32Array(n * f), d = 1 / f, steil = 3.4 * f ** 0.35, at = (i, q) => ((i + 0.5) * d - 0.5) * q;
  c = yield* kachel(n * f, (y, o) => {
    z.fill(-cover - (f > 2 ? 0.27 : 0.17)); addiere(z, v, n, at(0, 1), at(y, 1), d, 1); addiere(z, v, n, at(0, 2) + 57, at(y, 2) + 91, 2 * d, 0.34); if (f > 2) addiere(z, v, n, at(0, 4) + 23, at(y, 4) + 131, 4 * d, 0.2);
    for (let i = 0; i < z.length; i++) { const a = z[i] * steil + 0.5; o[i * 4 + 3] = 255 * (a < 0.06 ? 0.06 : a > 1 ? 1 : a); }
  }); masken.set(k, c); return c;
}
let papier = null;
/** Aquarellpapier wie paperTile() in view.js. stufen: [Zellen je Kachel, Werte], n: Kantenlänge dort */
export function papierFein(stufen, n, dark, f) {
  const k = dark + '|' + f; if (papier?.k === k) return papier.c;
  const N = n * f, z = new Float32Array(N), hier = (y) => { z.fill(0); for (const [g, v, a] of stufen) { const q = g / n, d = q / f, o = 0.5 * d - 0.5 * q; addiere(z, v, g, o, y * d + o, d, a); addiere(z, v, g, o + q, y * d + o + q, d, -a); } };
  const c = durch(kachel(N, (y, o) => { hier(y); for (let i = 0; i < N; i++) { const h = z[i], j = i * 4; o[j] = o[j + 1] = o[j + 2] = h > 0 ? 255 : 40; o[j + 3] = Math.min(60, Math.abs(h) * (dark ? 30 : 46)); } }));
  papier = { k, c }; return c;
}
/** Speicher freigeben, wenn ein großes Bild fertig ist */
export const vergissKorn = () => { masken.clear(); papier = null; };
