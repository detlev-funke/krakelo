// Handgriffe eines Acrylgusses als Zahlen, und welche davon für einen Ausschnitt überhaupt zählen.
// Ziehen, Rühren und Auskratzen wirken nur in ihrer Nähe, und unter einem frischen Klecks ist alles Ältere egal.
// Je Kachel bleiben deshalb von Hunderten Handgriffen meist nur wenige übrig. Das Ergebnis ändert sich dadurch nicht.
import { flach, radKreis } from './radwerk.js';
import { gussKreis } from './gussfuell.js';
/** Zahlen je Handgriff. Ein Fadenstück trägt seine Farbe in der Art: 5 + Nummer, x0, y0, x1, y1, r0, r1, h (Höhe des Bogens über der Sehne) */
export const JE = 8;
const listen = new WeakMap();
/** Handgriffe als Zahlenfeld (JE Zahlen je Handgriff), Farben als Nummern */
export function baue(ops) {
  let o = listen.get(ops); if (o) return o; const roh = ops; ops = flach(ops); const f = [], nr = new Map(), n = ops.length, z = new Float64Array(n * JE), farbe = (h) => { let c = nr.get(h); if (c === undefined) { nr.set(h, (c = f.length)); f.push(h); } return c; };
  for (let i = 0; i < n; i++) { const p = ops[i], j = i * JE; if (p[0] === 5) { for (let k = 1; k < 8; k++) z[j + k] = p[k]; z[j] = 5 + farbe(p[8]); continue; } for (let k = 0; k < p.length; k++) if (k !== 4 || p[0]) z[j + k] = p[k]; if (p[0] === 0) z[j + 4] = farbe(p[4]); }
  listen.set(roh, (o = { z, n, farben: f })); return o;
}
/** Liegt (x, y) im Fadenstück z[o…]? Seine Mitte ist ein flacher Parabelbogen, seine Breite ändert sich gleichmäßig, die Enden sind rund */
export function imFaden(z, o, x, y) {
  const u = z[o + 3] - z[o + 1], v = z[o + 4] - z[o + 2], i = 1 / (u * u + v * v), q = Math.sqrt(i), a = x - z[o + 1], b = y - z[o + 2], t = (a * u + b * v) * i, c = Math.min(1, Math.max(0, t)), r = z[o + 5] + c * (z[o + 6] - z[o + 5]), g = 4 * z[o + 7], p = (b * u - a * v) * q - g * (c * (1 - c)), e = t - c, s = e === 0 ? g * (1 - 2 * c) * q : 0;
  return p * p + (e * e) / i < r * r * (1 + s * s);
}
/** So weit kann das Fadenstück von seiner Sehne abstehen */
export const fadenWeite = (z, o) => { const u = z[o + 3] - z[o + 1], v = z[o + 4] - z[o + 2], h = z[o + 7]; return Math.abs(h) + Math.max(z[o + 5], z[o + 6]) * Math.sqrt(1 + (16 * h * h) / (u * u + v * v)); };
/** Lage eines Kreises (x, y, w) zum Fadenstück: 1 ganz außerhalb, -1 ganz darin, 0 weder noch oder unklar */
export function amFaden(z, o, x, y, w) {
  const u = z[o + 3] - z[o + 1], v = z[o + 4] - z[o + 2], i = 1 / (u * u + v * v), a = x - z[o + 1], b = y - z[o + 2], t = (a * u + b * v) * i, c = Math.min(1, Math.max(0, t)), X = a - c * u, Y = b - c * v, m = fadenWeite(z, o) + w; if (X * X + Y * Y > m * m) return 1;
  const r = Math.min(z[o + 5], z[o + 6]) - 1.4 * w; if (r <= 0 || t !== c) return 0; const q = Math.sqrt(i), p = (b * u - a * v) * q - 4 * z[o + 7] * (c * (1 - c)); return p * p < r * r ? -1 : 0;
}
/** Wirkungskreis eines Handgriffs [x, y, Radius] oder null, wenn er überall wirkt */
export const wirkung = (o) => (o[0] === 1 ? [o[1], o[2], 3 * o[5]] : o[0] === 2 ? [o[1], o[2], 3.47 * o[3]] : o[0] === 4 ? [o[1], o[2], o[3]] : o[0] === 5 ? [(o[1] + o[3]) / 2, (o[2] + o[4]) / 2, Math.hypot(o[3] - o[1], o[4] - o[2]) / 2 + Math.abs(o[7]) + 1.7 * Math.max(o[5], o[6])] : o[0] === 6 ? radKreis(o) : o[0] === 7 ? gussKreis(o[1]) : null);
/**
 * Behält aus von (Nummern, der letzte zuerst, n Stück) die Handgriffe, die Punkte im Rechteck beim Zurückverfolgen berühren können.
 * Das Rechteck wandert dabei mit. Schreibt nach nach, Ergebnis: Anzahl.
 */
export function sieb(z, von, n, x0, y0, x1, y1, nach) {
  let k = 0;
  for (let e = 0; e < n; e++) {
    const i = von[e], o = i * JE, art = z[o]; if (art >= 5) { const X = (x0 + x1) / 2, Y = (y0 + y1) / 2; if (amFaden(z, o, X, Y, Math.sqrt((x1 - X) * (x1 - X) + (y1 - Y) * (y1 - Y))) < 1) nach[k++] = i; continue; }
    if (art === 3) {
      const u = z[o + 1], v = z[o + 2], l = (Math.hypot(u, v) || 1) * z[o + 5], X = z[o + 3], Y = z[o + 4], a = (x0 - X) * v, b = (x1 - X) * v, c = (y0 - Y) * u, d = (y1 - Y) * u; if ((Math.max(a, b) - Math.min(c, d)) / l <= -1 || (Math.min(a, b) - Math.max(c, d)) / l >= 1) continue;
      nach[k++] = i; if (u > 0) x0 -= u; else x1 -= u; if (v > 0) y0 -= v; else y1 -= v; continue;
    }
    const cx = z[o + 1], cy = z[o + 2], ax = x0 - cx, bx = x1 - cx, ay = y0 - cy, by = y1 - cy, dx = ax > 0 ? ax : bx < 0 ? -bx : 0, dy = ay > 0 ? ay : by < 0 ? -by : 0, nah = dx * dx + dy * dy;
    if (art === 1) {
      const R = z[o + 5]; if (nah > 9 * R * R) continue; nach[k++] = i; const u = z[o + 3], v = z[o + 4], g = 0.58 * Math.hypot(u, v), r = 3 * R;
      x0 = Math.min(x0, Math.max(x0, cx - r) - Math.max(0, u) - g); x1 = Math.max(x1, Math.min(x1, cx + r) + Math.max(0, -u) + g); y0 = Math.min(y0, Math.max(y0, cy - r) - Math.max(0, v) - g); y1 = Math.max(y1, Math.min(y1, cy + r) + Math.max(0, -v) + g); continue;
    }
    const r = z[o + 3], fx = Math.max(-ax, bx), fy = Math.max(-ay, by), weit = fx * fx + fy * fy;
    if (art === 2) {
      if (nah > 12 * r * r) continue; nach[k++] = i; const q = Math.min(Math.sqrt(weit), 3.47 * r), g = 0.43 * r * Math.abs(z[o + 4]), t = 3.47 * r;
      x0 = Math.min(x0, Math.max(cx - q, Math.max(x0, cx - t) - g)); x1 = Math.max(x1, Math.min(cx + q, Math.min(x1, cx + t) + g)); y0 = Math.min(y0, Math.max(cy - q, Math.max(y0, cy - t) - g)); y1 = Math.max(y1, Math.min(cy + q, Math.min(y1, cy + t) + g)); continue;
    }
    if (art === 4) { if (nah >= r * r) continue; nach[k++] = i; if (weit < r * r) return k; continue; }
    nach[k++] = i; if (weit < r * r * 0.999999) return k; // ganz im Klecks: Davor war hier nichts, was noch zu sehen ist
    const S = Math.sqrt(1 - (r * r) / weit), s = nah > r * r ? Math.sqrt(1 - (r * r) / nah) : 0; x0 = cx + ax * (ax < 0 ? S : s); x1 = cx + bx * (bx > 0 ? S : s); y0 = cy + ay * (ay < 0 ? S : s); y1 = cy + by * (by > 0 ? S : s);
  }
  return k;
}
export const alle = (n) => { const l = new Int32Array(n); for (let i = 0; i < n; i++) l[i] = n - 1 - i; return l; };
let puffer = new Int32Array(4096); const platz = (n) => (puffer.length < n ? (puffer = new Int32Array(n * 2)) : puffer);
const G = 96, K = 24;
/** Für die Rechnung in JavaScript: Handgriffe je 24er-Kachel, erst bei Bedarf bestimmt. (x, y) Bildpunkte, k Bildpunkte je Einheit */
export class Sieb {
  constructor(z, n, x0, y0, k, w, h) { Object.assign(this, { z, n, x0, y0, k, W: Math.ceil((w + 2) / G) + 1, B: Math.ceil((w + 2) / K) + 1, l: null, gross: new Map(), klein: [] }); }
  #teil(von, n, x, y, g) { const { z, k } = this, r = 1.5 / k, X = this.x0 + x / k, Y = this.y0 + y / k, p = platz(n), m = sieb(z, von, n, X - r, Y - r, X + g / k + r, Y + g / k + r, p); return p.slice(0, m); }
  /** {z, n}: Zahlenfeld für zurueck() */
  bei(x, y) {
    const i = (x / K) | 0, j = (y / K) | 0, q = j * this.B + i, da = this.klein[q]; if (da) return da;
    if (this.n < 6) return (this.klein[q] = { z: this.z, n: this.n }); const I = (x / G) | 0, J = (y / G) | 0, Q = J * this.W + I; let g = this.gross.get(Q); if (!g) this.gross.set(Q, (g = this.#teil((this.l ||= alle(this.n)), this.n, I * G, J * G, G)));
    const l = this.#teil(g, g.length, i * K, j * K, K), m = l.length, o = new Float64Array(m * JE); for (let e = 0; e < m; e++) { const a = l[m - 1 - e] * JE, b = e * JE; for (let c = 0; c < JE; c++) o[b + c] = this.z[a + c]; }
    return (this.klein[q] = { z: o, n: m });
  }
}
/** Für die Grafikeinheit: teilt das Rechteck r (Bildpunkte) so weit, bis jede Kachel wenig Arbeit ist. Ergebnis: [{x, y, w, h, l, eins}] und Aufwand */
export function kacheln(z, n, x0, y0, k, r, hoechstens = 1.5e6, kante = 1024) {
  const aus = []; let arbeit = 0;
  const teile = (von, m, x, y, w, h) => {
    if (w <= 0 || h <= 0) return; const q = 2.5 / k, p = platz(m), a = sieb(z, von, m, x0 + x / k - q, y0 + y / k - q, x0 + (x + w) / k + q, y0 + (y + h) / k + q, p), l = p.slice(0, a);
    if ((w * h * a <= hoechstens && Math.max(w, h) <= kante) || Math.max(w, h) <= 128 || !a) { aus.push({ x, y, w, h, l, eins: a === 1 && z[l[0] * JE] === 0 && innen(z, l[0] * JE, x0 + x / k - q, y0 + y / k - q, x0 + (x + w) / k + q, y0 + (y + h) / k + q) }); arbeit += w * h * a; return; }
    if (w >= h) { const t = w >> 1; teile(l, a, x, y, t, h); teile(l, a, x + t, y, w - t, h); } else { const t = h >> 1; teile(l, a, x, y, w, t); teile(l, a, x, y + t, w, h - t); }
  };
  teile(alle(n), n, r[0], r[1], r[2] - r[0], r[3] - r[1]); return { teile: aus, arbeit };
}
/** Wie viele der ersten n Handgriffe je Bildpunkt im Rechteck b im Mittel zählen */
const mittel = new WeakMap();
export function aufwand(ops, n, b) {
  if (n < 8) return n; let m = mittel.get(ops); if (!m) mittel.set(ops, (m = new Map())); const key = n + ',' + b.join(), da = m.get(key); if (da !== undefined) return da;
  const w = b[2] - b[0], h = b[3] - b[1], k = 512 / Math.max(w, h, 1e-9), W = Math.max(1, w * k) | 0, H = Math.max(1, h * k) | 0, v = kacheln(baue(ops).z, n, b[0], b[1], k, [0, 0, W, H], 0, 128).arbeit / (W * H); if (m.size > 40) m.clear(); m.set(key, v); return v;
}
const innen = (z, o, x0, y0, x1, y1) => { const a = Math.max(z[o + 1] - x0, x1 - z[o + 1]), b = Math.max(z[o + 2] - y0, y1 - z[o + 2]); return a * a + b * b < z[o + 3] * z[o + 3] * 0.999999; };
const grobe = new WeakMap();
/** Rechteck, das den Guss sicher enthält, ohne ihn auszurechnen: Damit lässt sich Unsichtbares sofort überspringen */
export function grobBox(ops) {
  let b = grobe.get(ops); if (b) return b; let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const o of flach(ops)) {
    const art = o[0], x = o[1], y = o[2];
    if (art === 0) { const r = o[3], q = r * r, w = (a) => (a > 0 ? Math.sqrt(a * a + q) : r); x1 = x + Math.max(r, w(x1 - x)); x0 = x - Math.max(r, w(x - x0)); y1 = y + Math.max(r, w(y1 - y)); y0 = y - Math.max(r, w(y - y0)); continue; }
    if (art === 5) { const r = Math.abs(o[7]) + 1.7 * Math.max(o[5], o[6]); x0 = Math.min(x0, x - r, o[3] - r); x1 = Math.max(x1, x + r, o[3] + r); y0 = Math.min(y0, y - r, o[4] - r); y1 = Math.max(y1, y + r, o[4] + r); continue; }
    if (!(x1 >= x0)) continue;
    if (art === 3) { x0 += Math.min(0, x); x1 += Math.max(0, x); y0 += Math.min(0, y); y1 += Math.max(0, y); continue; } if (art === 4) continue;
    const R = art === 1 ? o[5] * 3 : o[3] * 3.47; if (x + R < x0 || x - R > x1 || y + R < y0 || y - R > y1) continue;
    if (art === 1) { const u = o[3], v = o[4], g = 0.58 * Math.hypot(u, v), r = o[5]; x0 = Math.min(x0, Math.max(x0, x - R) + Math.min(0, u) - g, Math.max(x0, x) + Math.min(0, u) - r); x1 = Math.max(x1, Math.min(x1, x + R) + Math.max(0, u) + g, Math.min(x1, x) + Math.max(0, u) + r); y0 = Math.min(y0, Math.max(y0, y - R) + Math.min(0, v) - g, Math.max(y0, y) + Math.min(0, v) - r); y1 = Math.max(y1, Math.min(y1, y + R) + Math.max(0, v) + g, Math.min(y1, y) + Math.max(0, v) + r); }
    else { const g = 0.43 * o[3] * Math.abs(o[4]); x0 = Math.min(x0, Math.max(x - R, x0 - g)); x1 = Math.max(x1, Math.min(x + R, x1 + g)); y0 = Math.min(y0, Math.max(y - R, y0 - g)); y1 = Math.max(y1, Math.min(y + R, y1 + g)); }
  }
  if (!(x1 >= x0)) b = [0, 0, 0, 0]; else { const g = Math.max(x1 - x0, y1 - y0) * 0.03 + 1; b = [x0 - g, y0 - g, x1 + g, y1 + g]; } grobe.set(ops, b); return b;
}
