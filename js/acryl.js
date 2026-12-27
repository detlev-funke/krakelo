// Acrylguss: Zähe, deckende Farbe verdrängt vorhandene, statt sich mit ihr zu vermengen. Jeder Handgriff ist eine
// flächentreue Verformung, die Farbmenge bleibt also erhalten. Gespeichert wird nur die Liste der Handgriffe;
// für jeden Bildpunkt wird rückwärts verfolgt, wo er herkommt. Deshalb ist der Guss in jeder Vergrößerung scharf.
//   [0, x, y, r, farbe]     Gießen: Klecks mit Radius r schiebt alles nach außen
//   [1, x, y, dx, dy, R]    Ziehen: Stäbchen der Breite R bewegt sich um (dx, dy), daneben strömt Farbe zurück
//   [2, x, y, R, w]         Rühren: Wirbel mit Radius R um den Winkel w
//   [3, dx, dy, x, y, W]    Kippen: zähe Strömung, in der Mitte am schnellsten, am Rand (Abstand W) in Ruhe
//   [4, x, y, r]           Auskratzen: Loch, das spätere Handgriffe mitnehmen und wieder zugießen können
//   [6, {…}]                Spirograph: wird in radwerk.js in Züge [1, …] und Fadenstücke [5, x0, y0, x1, y1, r0, r1, h, farbe] aufgelöst.
//                           Ein Faden legt sich obenauf und schiebt nichts beiseite
// mi: Diffusion, wie weit benachbarte Farben an ihren Grenzen ineinander übergehen. Bis MI bleiben Grenzen scharf, 1 = am weitesten
import { mul, inv, boxOf, emptyBox, addPt, grow, clamp, rng, scaleOf, wegPfad } from './geom.js';
import { acrylstoff, schicht, kodiert } from './color.js';
import { baue, sieb, alle, wirkung, Sieb, aufwand, JE, imFaden, amFaden } from './spur.js';
import { flach, loese } from './radwerk.js';
import { ringe } from './flaeche.js';
import { bestelle, streicheAb, offen, jetzt, kannThreads, viele, rechneAus } from './werk.js';
import { raster, vieleProben, weichKern, kannKern } from './kern.js';
import { rundet, rundRoh, reichweite, rundZellen } from './rund.js';
import { vermenge, mengRand, mengZelle } from './mengen.js';
import { Zug, genauGL, dauerGL, kannGL } from './acrylgl.js';

export const HOECHSTENS = 2500;
export const MI = 0.12;
/** Voreinstellung für den kleinsten Krümmungsradius el.kr in lokalen Einheiten, 0 = beliebig feine Fäden. Siehe rund.js */
export const KR = 0.6;
/** Breite des Übergangs in lokalen Einheiten */
export const uebergang = (el) => (Math.max(0, (el.mi ?? MI) - MI) / (1 - MI)) ** 1.5 * 16;
const FLAECHE = 1.3e6, boxen = new WeakMap(), bilder = new WeakMap();

const LOCH = -2; let U = 0, V = 0;
/** Verfolgt (x, y) durch die Handgriffe n-1 … ab zurück. Ergebnis: Farbnummer, -1 (davor schon da, Ursprung in U, V) oder LOCH */
export function zurueck(z, n, x, y, ab = 0) {
  for (let i = n - 1; i >= ab; i--) {
    const o = i * JE, art = z[o]; if (art >= 5) { if (imFaden(z, o, x, y)) return art - 5; continue; }
    if (art === 0) { const a = x - z[o + 1], b = y - z[o + 2], r = z[o + 3] * z[o + 3], d = a * a + b * b; if (d < r) return z[o + 4]; const s = Math.sqrt(1 - r / d); x = z[o + 1] + a * s; y = z[o + 2] + b * s; }
    else if (art === 1) {
      const a = x - z[o + 1], b = y - z[o + 2], R = z[o + 5], q = (a * a + b * b) / (R * R); if (q > 9) continue;
      const g = Math.exp(-q), u = z[o + 3], v = z[o + 4], c = (2 * (u * b - v * a)) / (R * R); x -= g * (u - b * c); y -= g * (v + a * c);
    } else if (art === 2) { const a = x - z[o + 1], b = y - z[o + 2], q = (a * a + b * b) / (z[o + 3] * z[o + 3]); if (q > 12) continue; const w = -z[o + 4] * Math.exp(-q), c = Math.cos(w), s = Math.sin(w); x = z[o + 1] + a * c - b * s; y = z[o + 2] + a * s + b * c; }
    else if (art === 4) { const a = x - z[o + 1], b = y - z[o + 2]; if (a * a + b * b < z[o + 3] * z[o + 3]) return LOCH; }
    else { const u = z[o + 1], v = z[o + 2], l = Math.hypot(u, v) || 1, q = ((x - z[o + 3]) * v - (y - z[o + 4]) * u) / l / z[o + 5]; if (q > -1 && q < 1) { const t = 1 - q * q; x -= u * t; y -= v * t; } }
  }
  U = x; V = y; return -1;
}
// Ecken (Proben 0, 3, 12, 15) und Mitte eines Bildpunkts
const PX = new Float64Array(5), PY = new Float64Array(5), OX = [0.125, 0.875, 0.125, 0.875, 0.5], OY = [0.125, 0.125, 0.875, 0.875, 0.5];
/**
 * 16 Proben eines Bildpunkts mit Ecke (X, Y) und Kante h auf einmal, Ergebnis in art: true, wenn sie verschieden sind.
 * Sie liegen dicht beisammen und gehen fast den ganzen Weg gemeinsam: Nur Ecken und Mitte werden verfolgt, bis ein Kleckserand
 * zwischen ihnen durchläuft. Ab dort geht jede Probe für sich weiter.
 */
export function proben(z, n, X, Y, h, art) {
  for (let e = 0; e < 5; e++) { PX[e] = X + OX[e] * h; PY[e] = Y + OY[e] * h; } let weit = 0.54 * h;
  for (let i = n - 1; i >= 0; i--) {
    const o = i * JE, a = z[o], cx = z[o + 1], cy = z[o + 2];
    if (a >= 5) { const q = amFaden(z, o, PX[4], PY[4], weit * 1.3); if (q < 0) { art.fill(a - 5); return false; } if (q) continue; return verteile(z, i + 1, art, h); }
    if (a === 1) {
      const R = z[o + 5], I = 1 / (R * R), u = z[o + 3], v = z[o + 4], g = 3 * R + weit, mx = PX[4] - cx, my = PY[4] - cy; if (mx * mx + my * my > g * g) continue;
      for (let e = 0; e < 5; e++) { const x = PX[e] - cx, y = PY[e] - cy, q = (x * x + y * y) * I; if (q > 9) continue; const w = Math.exp(-q), c = 2 * (u * y - v * x) * I; PX[e] -= w * (u - y * c); PY[e] -= w * (v + x * c); }
    } else if (a === 0 || a === 4) {
      const r = z[o + 3], mx = PX[4] - cx, my = PY[4] - cy, d = Math.sqrt(mx * mx + my * my); if (d + weit * 1.3 < r) { art.fill(a ? LOCH : z[o + 4]); return false; }
      if (d - weit * 1.5 < r) {
        return verteile(z, i + 1, art, h);
      }
      if (a) continue; const r2 = r * r; for (let e = 0; e < 5; e++) { const x = PX[e] - cx, y = PY[e] - cy, s = Math.sqrt(Math.max(0, 1 - r2 / (x * x + y * y))); PX[e] = cx + x * s; PY[e] = cy + y * s; }
    } else for (let e = 0; e < 5; e++) { zurueck(z, i + 1, PX[e], PY[e], i); PX[e] = U; PY[e] = V; }
    weit = 0; for (let e = 0; e < 4; e++) { const x = PX[e] - PX[4], y = PY[e] - PY[4], d = x * x + y * y; if (d > weit) weit = d; } 
    // Verbiegt sich der Bildpunkt zu stark, gehen die Proben ab hier einzeln weiter
    const qx = PX[4] - (PX[0] + PX[1] + PX[2] + PX[3]) / 4, qy = PY[4] - (PY[0] + PY[1] + PY[2] + PY[3]) / 4; if (qx * qx + qy * qy > 0.003 * weit) return verteile(z, i, art, h); weit = Math.sqrt(weit);
  }
  art.fill(-1); return false;
}
/**
 * Farbe aller Zellen (Kante s) eines Quadrats aus m × m Zellen, m Zweierpotenz bis 8. (X, Y): Ecke, x, y: Nummer der ersten Zelle.
 * Verfolgt wird das ganze Quadrat auf einmal über Ecken und Mitte. Geht eine Grenze hindurch oder verbiegt es sich zu stark, wird
 * es geteilt, und die Teile gehen von dort aus weiter, statt von vorn zu beginnen.
 * flaeche(x, y, m, farbe) meldet einfarbige Quadrate, grenze(x, y, art) Zellen mit viel verschiedenen Proben
 */
export function quadrate(z, n, X, Y, s, x, y, m, viel, art, flaeche, grenze) {
  const Q = STUFEN[0]; for (let e = 0; e < 5; e++) { Q[e] = X + (e === 4 ? 0.5 : e & 1) * s * m; Q[e + 5] = Y + (e === 4 ? 0.5 : e >> 1) * s * m; }
  const geh = (tief, n, x, y, m) => {
    const Q = STUFEN[tief], N = NEU; let weit = 0, i = n - 1; for (let e = 0; e < 4; e++) { const a = Q[e] - Q[4], b = Q[e + 5] - Q[9], d = a * a + b * b; if (d > weit) weit = d; } weit = Math.sqrt(weit); const krumm = 0.012 / (m * m);
    for (; i >= 0; i--) {
      const o = i * JE, a = z[o]; if (a >= 5) { const q = amFaden(z, o, Q[4], Q[9], weit * 1.05); if (q < 0) { flaeche(x, y, m, a - 5); return; } if (q) continue; break; }
      const cx = z[o + 1], cy = z[o + 2], mx = Q[4] - cx, my = Q[9] - cy, d2 = mx * mx + my * my;
      if (a === 1) {
        const R = z[o + 5], g = 3 * R + weit; if (d2 > g * g) continue; const I = 1 / (R * R), u = z[o + 3], v = z[o + 4];
        // Ein Handgriff, der kleiner ist als das Quadrat, könnte zwischen den fünf Punkten durchrutschen
        if (weit > R * 0.8 && m > 1) { const q = Math.max(0, Math.sqrt(d2) - weit) / R; if (Math.exp(-q * q) * (Math.abs(u) + Math.abs(v)) * 1.9 > weit * 0.02) break; }
        for (let e = 0; e < 5; e++) { const x = Q[e] - cx, y = Q[e + 5] - cy, q = (x * x + y * y) * I; if (q > 9) { N[e] = Q[e]; N[e + 5] = Q[e + 5]; continue; } const w = Math.exp(-q), c = 2 * (u * y - v * x) * I; N[e] = Q[e] - w * (u - y * c); N[e + 5] = Q[e + 5] - w * (v + x * c); }
      } else if (a === 0 || a === 4) {
        const r = z[o + 3], d = Math.sqrt(d2); if (d + weit * 1.05 < r) { flaeche(x, y, m, a ? LOCH : z[o + 4]); return; } if (d - weit * 1.05 < r) break; if (a) continue;
        const r2 = r * r; for (let e = 0; e < 5; e++) { const x = Q[e] - cx, y = Q[e + 5] - cy, w = Math.sqrt(Math.max(0, 1 - r2 / (x * x + y * y))); N[e] = cx + x * w; N[e + 5] = cy + y * w; }
      } else { if (a === 2 && m > 1 && weit > z[o + 3] * 0.5 && d2 < (3.47 * z[o + 3] + weit) ** 2) break; for (let e = 0; e < 5; e++) { zurueck(z, i + 1, Q[e], Q[e + 5], i); N[e] = U; N[e + 5] = V; } }
      let w = 0; for (let e = 0; e < 4; e++) { const x = N[e] - N[4], y = N[e + 5] - N[9], d = x * x + y * y; if (d > w) w = d; }
      const qx = N[4] - (N[0] + N[1] + N[2] + N[3]) / 4, qy = N[9] - (N[5] + N[6] + N[7] + N[8]) / 4; if (qx * qx + qy * qy > krumm * w) break; weit = Math.sqrt(w); for (let e = 0; e < 10; e++) Q[e] = N[e];
    }
    if (i < 0) { flaeche(x, y, m, -1); return; }
    const qx = Q[4] - (Q[0] + Q[1] + Q[2] + Q[3]) / 4, qy = Q[9] - (Q[5] + Q[6] + Q[7] + Q[8]) / 4;
    if (m > 1) {
      const T = STUFEN[tief + 1], h = m >> 1; for (let k = 0; k < 4; k++) { for (let e = 0; e < 5; e++) { const u = ((k & 1) + (e === 4 ? 0.5 : e & 1)) / 2, v = ((k >> 1) + (e === 4 ? 0.5 : e >> 1)) / 2, A = (1 - u) * (1 - v), B = u * (1 - v), C = (1 - u) * v, D = u * v, b = 16 * A * D; T[e] = Q[0] * A + Q[1] * B + Q[2] * C + Q[3] * D + qx * b; T[e + 5] = Q[5] * A + Q[6] * B + Q[7] * C + Q[8] * D + qy * b; } geh(tief + 1, i + 1, x + (k & 1) * h, y + (k >> 1) * h, h); } return;
    }
    // Proben im schrägen Gitter: Es trifft auch fast waagerechte und senkrechte Kanten gleichmäßig
    let bunt = false; const schritt = viel > 16 ? 19 : viel > 8 ? 7 : 3; for (let q = 0; q < viel; q++) { const u = (q + 0.5) / viel, v = ((q * schritt) % viel + 0.5) / viel, A = (1 - u) * (1 - v), B = u * (1 - v), C = (1 - u) * v, D = u * v, b = 16 * A * D; art[q] = zurueck(z, i + 1, Q[0] * A + Q[1] * B + Q[2] * C + Q[3] * D + qx * b, Q[5] * A + Q[6] * B + Q[7] * C + Q[8] * D + qy * b); if (art[q] !== art[0]) bunt = true; }
    if (bunt) grenze(x, y, art); else flaeche(x, y, 1, art[0]);
  }; geh(0, n, x, y, m);
}
const STUFEN = [0, 1, 2, 3].map(() => new Float64Array(10)), NEU = new Float64Array(10);
/** Verfolgt die 16 Proben einzeln durch die ersten n Handgriffe. Ihre Orte ergeben sich aus Ecken und Mitte */
function verteile(z, n, art, h) {
  const qx = PX[4] - (PX[0] + PX[1] + PX[2] + PX[3]) / 4, qy = PY[4] - (PY[0] + PY[1] + PY[2] + PY[3]) / 4; let bunt = false;
  // Hier liegen Schlieren viel feiner als ein Bildpunkt: acht Proben im Schachbrett genügen
  const halb = Math.hypot(PX[3] - PX[0], PY[3] - PY[0]) > 12 * h;
  for (let q = 0; q < 16; q++) { if (halb && ((q ^ (q >> 2)) & 1)) continue; const u = (q & 3) / 3, v = (q >> 2) / 3, A = (1 - u) * (1 - v), B = u * (1 - v), C = (1 - u) * v, D = u * v, m = 16 * A * D; art[q] = zurueck(z, n, PX[0] * A + PX[1] * B + PX[2] * C + PX[3] * D + qx * m, PY[0] * A + PY[1] * B + PY[2] * C + PY[3] * D + qy * m); if (art[q] !== art[0]) bunt = true; if (halb) art[q ^ 1] = art[q]; } return bunt;
}
/** Bewegt Punkte vorwärts durch einen Handgriff: für Umriss und Begrenzung */
function vor(p, o) {
  for (let i = 0; i < p.length; i += 2) {
    const x = p[i], y = p[i + 1];
    if (o[0] === 0) { const a = x - o[1], b = y - o[2], d = a * a + b * b || 1e-9, s = Math.sqrt(1 + (o[3] * o[3]) / d); p[i] = o[1] + a * s; p[i + 1] = o[2] + b * s; }
    else if (o[0] === 1) { const a = x - o[1], b = y - o[2], R = o[5], q = (a * a + b * b) / (R * R); if (q < 9) { const g = Math.exp(-q), c = (2 * (o[3] * b - o[4] * a)) / (R * R); p[i] += g * (o[3] - b * c); p[i + 1] += g * (o[4] + a * c); } }
    else if (o[0] === 2) { const a = x - o[1], b = y - o[2], w = o[4] * Math.exp(-(a * a + b * b) / (o[3] * o[3])), c = Math.cos(w), s = Math.sin(w); p[i] = o[1] + a * c - b * s; p[i + 1] = o[2] + a * s + b * c; }
    else if (o[0] === 3) { const l = Math.hypot(o[1], o[2]) || 1, q = ((x - o[3]) * o[2] - (y - o[4]) * o[1]) / l / o[5]; if (q > -1 && q < 1) { const t = 1 - q * q; p[i] += o[1] * t; p[i + 1] += o[2] * t; } }
  }
}
/** Wohin die Handgriffe ab Nummer i den Punkt (x, y) mitnehmen. ops ohne Spirographen und Füllungen */
export function mitgenommen(ops, i, x, y) { const p = [x, y]; for (; i < ops.length; i++) if (ops[i][0] < 5) vor(p, ops[i]); return p; }
/** Umrisspunkte aller Kleckse nach den Handgriffen ab … Ende, p: Punkte davor */
function umriss(ops, ab = 0, p = []) {
  ops = flach(ops); const { z } = baue(ops), b0 = ab ? rahmen(p) : null; p = p.slice();
  for (let i = ab; i < ops.length; i++) {
    const o = ops[i]; if (o[0] === 5) { const r = Math.abs(o[7]) + 1.7 * Math.max(o[5], o[6]); for (const e of [1, 3]) p.push(o[e] - r, o[e + 1], o[e] + r, o[e + 1], o[e], o[e + 1] - r, o[e], o[e + 1] + r); continue; } vor(p, o); if (o[0] === 0) for (let k = 0; k < 32; k++) p.push(o[1] + o[3] * Math.cos(k * 0.19635), o[2] + o[3] * Math.sin(k * 0.19635));
    // Schmale Zungen vor dem Stäbchen lägen sonst zwischen den Umrisspunkten
    if (o[0] === 1) { const x = o[1] + o[3], y = o[2] + o[4], R = o[5]; if (farbig(z, i + 1, x, y, ab, b0)) p.push(x - R, y - R, x + R, y + R); }
  }
  return p;
}
const farbig = (z, n, x, y, ab, b) => { const i = zurueck(z, n, x, y, ab); return i >= 0 || (i === -1 && !!b && U > b[0] && V > b[1] && U < b[2] && V < b[3]); };
const rahmen = (p) => { const b = emptyBox(); for (let i = 0; i < p.length; i += 2) addPt(b, p[i], p[i + 1]); return grow(b, Math.max(b[2] - b[0], b[3] - b[1]) * 0.03 + 1); };
export function acrylBox(el) {
  let b = boxen.get(el.ops); if (!b) boxen.set(el.ops, (b = rahmen(umriss(el.ops)))); return b;
}
/** Rahmen des Sichtbaren: el.form schneidet den Guss an einem Umriss ab */
export const gussBox = (el) => (el.form ? schnitt(acrylBox(el), ringe(el.form).b) : acrylBox(el));
/** Farbe an einem Punkt (lokal) oder null */
export function acrylFarbe(el, x, y) { const c = baue(el.ops), i = zurueck(c.z, c.n, x, y); return i < 0 ? null : c.farben[i]; }

// ---------- Bild ----------
const weich = (f, w, h, r, t) => {
  // Zweimal gleitender Mittelwert je Richtung nähert die Glockenkurve der Diffusion an
  r = Math.max(1, Math.round(r)); if (weichKern(f, w, h, r)) return; const g = 1 / (2 * r + 1);
  for (let k = 0; k < 2; k++) {
    for (let y = 0; y < h; y++) { const o = y * w; let s = 0; for (let x = -r; x <= r; x++) s += f[o + clamp(x, 0, w - 1)]; for (let x = 0; x < w; x++) { t[o + x] = s * g; s += f[o + Math.min(w - 1, x + r + 1)] - f[o + Math.max(0, x - r)]; } }
    for (let x = 0; x < w; x++) { let s = 0; for (let y = -r; y <= r; y++) s += t[clamp(y, 0, h - 1) * w + x]; for (let y = 0; y < h; y++) { f[y * w + x] = s * g; s += t[Math.min(h - 1, y + r + 1) * w + x] - t[Math.max(0, y - r) * w + x]; } }
  }
};
// Reine Verdrängung ließe zwischen zwei Farben immer einen haarfeinen Spalt Papier stehen. Echte Farbe zieht die
// Oberflächenspannung dort zusammen: Papier bleibt nur frei, wo ein Kreis mit diesem Radius hineinpasst.
export const SPALT = 3;
const scheiben = new Map(), scheibe = (r) => { let s = scheiben.get(r); if (!s) { s = []; for (let y = Math.ceil(-r); y <= r; y++) for (let x = Math.ceil(-r); x <= r; x++) if (x * x + y * y <= r * r) s.push(x, y, x * x + y * y); if (scheiben.size > 40) scheiben.clear(); scheiben.set(r, s); } return s; };
/** Abstand jedes Bildpunkts zum nächsten Ort, an dem ein Papierkreis mit Radius R frei liegt. farbe: 1, wo Farbe ist, außerhalb ist Papier */
export function freiraum(farbe, w, h, R) {
  const q = Math.ceil(R) + 3, W = w + 2 * q, H = h + 2 * q, voll = new Uint8Array(W * H), eng = new Uint8Array(W * H), d = new Float32Array(W * H).fill(1e6), S = scheibe(R), T = scheibe(q);
  for (let y = 0; y < h; y++) voll.set(farbe.subarray(y * w, (y + 1) * w), (y + q) * W + q);
  const rand = (f, i, v) => f[i - 1] !== v || f[i + 1] !== v || f[i - W] !== v || f[i + W] !== v; eng.set(voll);
  for (let y = q; y < q + h; y++) for (let x = q, i = y * W + q; x < q + w; x++, i++) if (voll[i] && rand(voll, i, 1)) for (let k = 0; k < S.length; k += 3) eng[i + S[k] + S[k + 1] * W] = 1;
  for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) if (!eng[i]) {
    d[i] = 0; if (!(x && y && x < W - 1 && y < H - 1) || !rand(eng, i, 0)) continue;
    for (let k = 0; k < T.length; k += 3) { const u = x + T[k], v = y + T[k + 1]; if (u >= 0 && v >= 0 && u < W && v < H && T[k + 2] < d[i + T[k] + T[k + 1] * W]) d[i + T[k] + T[k + 1] * W] = T[k + 2]; }
  }
  const o = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) o[y * w + x] = Math.sqrt(d[(y + q) * W + x + q]); return o;
}
/** Nächster Bildpunkt mit Farbe für alle in leer. hat: 1, wo Farbe ist */
export function naechster(leer, hat, w, h) {
  const von = new Int32Array(w * h).fill(-1), weit = new Float32Array(w * h).fill(1e9), offen = new Uint8Array(w * h); for (const j of leer) offen[j] = 1;
  const nimm = (j, q) => { const a = (j % w) - (q % w), b = ((j / w) | 0) - ((q / w) | 0), e = a * a + b * b; if (e >= weit[j]) return false; weit[j] = e; von[j] = q; return true; };
  const um = (j, f) => { const x = j % w, y = (j / w) | 0; for (let v = Math.max(0, y - 1); v <= Math.min(h - 1, y + 1); v++) for (let u = Math.max(0, x - 1); u <= Math.min(w - 1, x + 1); u++) f(v * w + u); }, reihe = [];
  for (const j of leer) { um(j, (q) => { if (hat[q]) nimm(j, q); }); if (von[j] >= 0) reihe.push(j); }
  for (let i = 0; i < reihe.length; i++) { const q = von[reihe[i]]; um(reihe[i], (j) => { if (offen[j] && nimm(j, q)) reihe.push(j); }); }
  return von;
}
/** Füllt die Bildpunkte in leer mit der nächsten Farbe und glättet die Naht, an der sich zwei Farben treffen. lies(q, i), setze(j, i, v): Kanal i */
function fuelle(leer, hat, w, h, kanaele, lies, setze) {
  const von = naechster(leer, hat, w, h), da = leer.filter((j) => von[j] >= 0), t = new Float32Array(da.length); for (const j of leer) if (von[j] < 0) von[j] = -2;
  for (let i = 0; i < kanaele; i++) {
    da.forEach((j, e) => { const x = j % w, y = (j / w) | 0; let s = 0, n = 0; for (let v = Math.max(0, y - 1); v <= Math.min(h - 1, y + 1); v++) for (let u = Math.max(0, x - 1); u <= Math.min(w - 1, x + 1); u++) { const q = v * w + u, a = hat[q] ? q : von[q]; if (a >= 0) { const g = (u === x ? 2 : 1) * (v === y ? 2 : 1); s += g * lies(a, i); n += g; } } t[e] = s / n; });
    da.forEach((j, e) => setze(j, i, t[e]));
  }
  return von;
}
/** Wie weit jeder Bildpunkt zugelaufen ist, 0–1. D: Deckung. enge: kleinster Papierkreis in Bildpunkten. ganz: Der Ausschnitt enthält den ganzen Guss */
function* zugelaufen(z, n, b, k, w, h, D, ganz, enge = 1.5) {
  // Klein gezeigt ist der Papierkreis nur ein, zwei Bildpunkte groß. Dann wird feiner gesucht, sonst zerfiele das Ende eines Spalts zu Punkten
  const g0 = Math.min(k, 12 / SPALT), R0 = Math.max(enge, SPALT * g0), fein = clamp(Math.ceil(4.5 / R0), 1, 3), g = g0 * fein, R = R0 * fein, o = new Float32Array(w * h);
  if (ganz && g === k) { const f = freiraum(D.map((v) => (v >= 0.5 ? 1 : 0)), w, h, R); yield; for (let j = 0; j < o.length; j++) o[j] = clamp(f[j] - R - 1, 0, 1); return o; }
  // Ausschnitt: Der Rand zählt mit, sonst hinge das Zulaufen davon ab, was gerade zu sehen ist
  const m = (g < k ? 4.4 : 0) + 2 * SPALT + 3 / g, X = Math.floor((b[0] - m) * g) / g, Y = Math.floor((b[1] - m) * g) / g, W = Math.ceil((b[2] + m - X) * g) + 1, H = Math.ceil((b[3] + m - Y) * g) + 1, F = new Uint8Array(W * H);
  const nur = new Sieb(z, n, X, Y, g, W, H); if (fein > 1) {
    // Erst grob, dann genau nur in der Nähe von Rändern zum Papier: Überall sonst ändert das feine Raster nichts
    const U = Math.ceil(W / fein) + 1, V = Math.ceil(H / fein) + 1, C = new Uint8Array(U * V), nah = new Uint8Array(U * V), e = 2;
    for (let y = 0; y < V; y += 24) { const y2 = Math.min(V, y + 24), r = raster(z, n, X + 0.5 / g0, Y + 0.5 / g0, 1 / g0, U, y, y2); if (r) for (let i = 0; i < r.length; i++) C[y * U + i] = r[i] >= 0 ? 1 : 0; else for (let v = y; v < y2; v++) for (let u = 0; u < U; u++) { const s = nur.bei(Math.min(W - 1, u * fein + 1), Math.min(H - 1, v * fein + 1)); C[v * U + u] = zurueck(s.z, s.n, X + (u + 0.5) / g0, Y + (v + 0.5) / g0) >= 0 ? 1 : 0; } yield; }
    for (let v = 0; v < V; v++) for (let u = 0; u < U; u++) { const i = v * U + u; if ((u + 1 < U && C[i] !== C[i + 1]) || (v + 1 < V && C[i] !== C[i + U])) for (let q = Math.max(0, v - e); q <= Math.min(V - 1, v + 1 + e); q++) nah.fill(1, q * U + Math.max(0, u - e), q * U + Math.min(U, u + 2 + e)); }
    const xy = []; for (let y = 0; y < H; y++) { const v = ((y / fein) | 0) * U; for (let x = 0; x < W; x++) { const i = v + ((x / fein) | 0); if (nah[i]) xy.push(x, y); else F[y * W + x] = C[i]; } } yield;
    for (let i = 0; i < xy.length; i += 2) { const x = xy[i], y = xy[i + 1], s = nur.bei(x, y); F[y * W + x] = zurueck(s.z, s.n, X + (x + 0.5) / g, Y + (y + 0.5) / g) >= 0 ? 1 : 0; if (i % 4000 === 0) yield; }
  } else for (let y = 0; y < H; y++) {
    if (y % 24 === 0) { const y2 = Math.min(H, y + 24), r = raster(z, n, X + 0.5 / g, Y + 0.5 / g, 1 / g, W, y, y2); if (r) { for (let i = 0; i < r.length; i++) F[y * W + i] = r[i] >= 0 ? 1 : 0; y = y2 - 1; yield; continue; } }
    for (let x = 0; x < W; x++) { const s = nur.bei(x, y); F[y * W + x] = zurueck(s.z, s.n, X + (x + 0.5) / g, Y + (y + 0.5) / g) >= 0 ? 1 : 0; } if (y % 4 === 3) yield; }
  const f = freiraum(F, W, H, R); yield; const L = g < k ? new Float32Array(W * H) : null; if (L) { for (let j = 0; j < L.length; j++) L[j] = Math.max(F[j], clamp(f[j] - R - 1, 0, 1)); weich(L, W, H, 2.2 * g, new Float32Array(W * H)); o.licht = new Float32Array(w * h); yield; }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const u = (b[0] + (x + 0.5) / k - X) * g - 0.5, v = (b[1] + (y + 0.5) / k - Y) * g - 0.5, i = u | 0, j = v | 0, s = u - i, t = v - j, q = j * W + i;
    o[y * w + x] = clamp(((f[q] * (1 - s) + f[q + 1] * s) * (1 - t) + (f[q + W] * (1 - s) + f[q + W + 1] * s) * t - R - 1.5) * (k / g) + 0.5, 0, 1);
    if (L) o.licht[y * w + x] = (L[q + W + 1] - L[q]) * g * 1.4;
  }
  return o;
}
/**
 * Rechnet den Ausschnitt b (lokal) mit k Bildpunkten je Einheit, in Happen.
 * rand: so viele Bildpunkte werden ringsum mitgerechnet und wieder abgeschnitten, damit Kacheln nahtlos aneinanderpassen
 */
function* formen(el, b, k, rand = 0) {
  if (rundet(el, k)) return yield* rundRoh(el, b, k);
  const aussen = b; if (rand) b = [b[0] - rand / k, b[1] - rand / k, b[2] + rand / k, b[3] + rand / k];
  const { z, n, farben } = el.spur || baue(el.ops), w = Math.max(1, Math.ceil((b[2] - b[0]) * k - 1e-6)), h = Math.max(1, Math.ceil((b[3] - b[1]) * k - 1e-6)), nur = new Sieb(z, n, b[0], b[1], k, w, h);
  // Grenzen suchen: eine Probe je 2 × 2 Bildpunkte genügt, denn von jeder Fundstelle aus wird die Grenze unten weiterverfolgt
  const W = (w >> 1) + 2, V = (h >> 1) + 2, id = new Int16Array(W * V);
  for (let y = 0; y < V; y++) {
    if (y % 24 === 0) { const r = raster(z, n, b[0], b[1], 2 / k, W, y, Math.min(V, y + 24)); if (r) { id.set(r, y * W); y += 23; yield; continue; } }
    const Y = b[1] + (2 * y) / k; for (let x = 0; x < W; x++) { const s = nur.bei(2 * x, 2 * y); id[y * W + x] = zurueck(s.z, s.n, b[0] + (2 * x) / k, Y); } if (y % 4 === 3) yield;
  }
  // An Grenzen 16 Proben je Bildpunkt. Wo sie verschieden ausfallen, kommen die Nachbarn dazu: So wird auch eine Schliere,
  // die schmaler als ein Bildpunkt ist, bis ans Ende verfolgt und reißt nicht zu Punkten auf
  const N = w * h, alle = [0, 1, 2, 3].map(() => new Float32Array(N)), [A, B, C, D] = alle, kl = new Int16Array(N).fill(-1), li = new Int8Array(N), T = farben.map(ton), reihe = new Int32Array(N), fein = new Uint8Array(N);
  const gib = (j, i, a) => { if (i < 0) return; const f = T[i]; A[j] += f[0] * a; B[j] += f[1] * a; C[j] += f[2] * a; D[j] += a; if (a === 1) kl[j] = i; };
  /** Die häufigste Farbe unter 16 Proben */
  const haupt = (j, art, o) => { let n = 0; for (let q = 0; q < 16 && n < 9; q++) { const i = art[o + q]; if (i < 0 || i === kl[j]) continue; let m = 0; for (let e = q; e < 16; e++) if (art[o + e] === i) m++; if (m > n) { n = m; kl[j] = i; } } };
  let von = 0, bis = 0; const rundum = (x, y) => { for (let v = Math.max(0, y - 1); v <= Math.min(h - 1, y + 1); v++) for (let u = Math.max(0, x - 1); u <= Math.min(w - 1, x + 1); u++) if (!fein[v * w + u]) { fein[v * w + u] = 1; reihe[bis++] = v * w + u; } };
  for (let y = 0; y < V - 1; y++) for (let x = 0; x < W - 1; x++) { const o = y * W + x, i = id[o]; if (i !== id[o + 1] || i !== id[o + W] || i !== id[o + W + 1]) for (let e = 0; e < 4; e++) if (2 * x + (e & 1) < w && 2 * y + (e >> 1) < h) rundum(2 * x + (e & 1), 2 * y + (e >> 1)); } yield;
  const kern = kannKern(), G = Math.ceil(w / 96), kachel = (j) => { const x = j % w, y = (j - x) / w; return (((y / 96) | 0) * G + ((x / 96) | 0)) * 16 + (((y / 24) & 3) << 2) + ((x / 24) & 3); }, wie = kern ? new Int32Array(G * Math.ceil(h / 96) * 16 + 1) : null;
  while (von < bis) {
    if (kern) {
      // Der Rechenkern nimmt viele Bildpunkte auf einmal, nach Kacheln geordnet, damit er jede nur einmal aussieben muss
      const l = reihe.slice(von, Math.min(bis, von + 8192)), xy = new Int32Array(l.length * 2); wie.fill(0); for (const j of l) wie[kachel(j) + 1]++; for (let i = 1; i < wie.length; i++) wie[i] += wie[i - 1];
      for (const j of l) { const i = wie[kachel(j)]++, x = j % w; xy[2 * i] = x; xy[2 * i + 1] = (j - x) / w; }
      const r = vieleProben(z, n, b[0], b[1], 1 / k, xy);
      if (r) { for (let i = 0; i < l.length; i++) { const x = xy[2 * i], y = xy[2 * i + 1], j = y * w + x; if (r.bunt[i]) { for (let q = 0; q < 16; q++) gib(j, r.art[i * 16 + q], 1 / 16); haupt(j, r.art, i * 16); rundum(x, y); } else gib(j, r.art[i * 16], 1); } von += l.length; yield; continue; }
    }
    const j = reihe[von++], x = j % w, y = (j - x) / w, s = nur.bei(x, y); if (proben(s.z, s.n, b[0] + x / k, b[1] + y / k, 1 / k, art)) { for (let q = 0; q < 16; q++) gib(j, art[q], 1 / 16); haupt(j, art, 0); rundum(x, y); } else gib(j, art[0], 1);
    if (von % 200 === 0) yield;
  }
  for (let y = 0, j = 0; y < h; y++) for (let x = 0; x < w; x++, j++) if (!fein[j]) gib(j, id[(y >> 1) * W + (x >> 1)], 1); yield;
  const zu = yield* zugelaufen(z, n, b, k, w, h, D, !el.spur && enthaelt(b, acrylBox(el)), el.enge), leer = [], hat = new Uint8Array(N); yield;
  for (let j = 0; j < N; j++) { if (D[j] > 0) hat[j] = 1; else if (zu[j]) leer.push(j); }
  if (leer.length) { const G = D.slice(), von = fuelle(leer, hat, w, h, alle.length, (q, i) => alle[i][q] / G[q], (j, i, v) => { alle[i][j] = v; }); for (const j of leer) if (von[j] < 0) zu[j] = 0; else kl[j] = kl[von[j]]; yield; }
  // Ein haarfeiner Spalt gehört beiden Farben daneben: Sein Anteil am Bildpunkt wird aus der Umgebung gefüllt, sonst gäbe es Stufen
  const halb = []; for (let j = 0; j < N; j++) if (zu[j] && hat[j] && D[j] < 0.999) halb.push(j);
  if (halb.length) {
    const neu = alle.map(() => new Float32Array(halb.length)), um = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    halb.forEach((j, e) => { const x = j % w, y = (j - x) / w; let n = 0, g = 0; for (let v = Math.max(0, y - 1); v <= Math.min(h - 1, y + 1); v++) for (let u = Math.max(0, x - 1); u <= Math.min(w - 1, x + 1); u++) { um[n++] = v * w + u; g += D[v * w + u]; } const a = ((1 - D[j]) * zu[j]) / g; alle.forEach((f, i) => { let s = 0; for (let c = 0; c < n; c++) s += f[um[c]]; neu[i][e] = f[j] + s * a; }); });
    alle.forEach((f, i) => halb.forEach((j, e) => { f[j] = neu[i][e]; }));
  }
  for (let j = 0; j < N; j++) if (zu[j] && !hat[j]) { const f = zu[j] / D[j]; for (const q of alle) q[j] *= f; }
  const H = zu.licht ? null : D.slice(); if (H) weich(H, w, h, 2.2 * k, new Float32Array(N)); yield;
  const o = new Uint8ClampedArray(N * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const j = y * w + x, m = D[j]; if (!m) { kl[j] = -1; continue; }
      // Wulst am Rand: Licht kommt von links oben
      const l = zu.licht ? clamp(zu.licht[j], -0.3, 0.3) : clamp((H[Math.min(h - 1, y + 1) * w + Math.min(w - 1, x + 1)] - H[Math.max(0, y - 1) * w + Math.max(0, x - 1)]) * k * 0.7, -0.3, 0.3), q = j * 4;
      for (let e = 0; e < 3; e++) { const v = alle[e][j] / m; o[q + e] = 255 * (l > 0 ? v + (1 - v) * l : v * (1 + l)); } o[q + 3] = 255 * m; li[j] = Math.round(l * 400);
    }
    if (y % 16 === 15) yield;
  }
  return schneide({ o, kl, li, w, h, k }, rand, aussen);
}
/** Schneidet ringsum rand Bildpunkte ab. b: was übrig bleibt */
function schneide({ o, kl, li, w, h, k }, rand, b) {
  if (!rand) return { o, kl, li, w, h, x: b[0], y: b[1], k, b };
  const w1 = Math.max(1, Math.ceil((b[2] - b[0]) * k - 1e-6)), h1 = Math.max(1, Math.ceil((b[3] - b[1]) * k - 1e-6)), aus = (f, n, m) => { const p = new f.constructor(w1 * h1 * n); for (let y = 0; y < Math.min(h1, h - rand); y++) { const e = ((y + rand) * w + rand) * n; p.set(f.subarray(e, e + Math.min(w1, w - rand) * n), y * w1 * n); } return p; };
  return { o: aus(o, 4), kl: aus(kl, 1), li: aus(li, 1), w: w1, h: h1, x: b[0], y: b[1], k, b };
}
/** Rechnet den Ausschnitt b (lokal) mit k Bildpunkten je Einheit, in Happen: erst die Formen, dann das Vermengen. rand wie bei formen() */
export function* acrylRoh(el, b, k, rand = 0) {
  const r = uebergang(el) * k; if (!r) return yield* formen(el, b, k, rand);
  // Außerhalb des Gusses liegt keine Farbe, dort braucht es keinen Rand
  const voll = el.voll || acrylBox(el), m = mengRand(r) + mengZelle(r), nah = b[0] > voll[0] || b[1] > voll[1] || b[2] < voll[2] || b[3] < voll[3], e = nah ? m : 0, B = e ? [b[0] - e / k, b[1] - e / k, b[2] + e / k, b[3] + e / k] : b, g = yield* formen(el, B, k, rand);
  g.o = yield* vermenge(g, (el.spur || baue(el.ops)).farben, r, Math.round(B[0] * k), Math.round(B[1] * k)); return schneide(g, e, b);
}
const art = new Int32Array(16);
const alsBild = ({ o, w, h, kl, li, ...e }) => { const cv = Object.assign(document.createElement('canvas'), { width: w, height: h }); cv.getContext('2d').putImageData(new ImageData(o, w, h), 0, 0); return { cv, ...e }; };
function* rechne(el, b, k) { return alsBild(yield* acrylRoh(el, b, k)); }
/** Farbton der ungemischten Farbe, 0–1 */
const tonwerte = new Map(); export const ton = (c) => { let t = tonwerte.get(c); if (!t) { const f = acrylstoff(c); tonwerte.set(c, (t = f.K.map((v) => kodiert(schicht(v, f.S)[0])))); } return t; };
const flaeche = (b) => (b[2] - b[0]) * (b[3] - b[1]);
const stufen = (ops) => { let m = bilder.get(ops); if (!m) bilder.set(ops, (m = new Map())); return m; };
// Höchstens so viele Bildpunkte bleiben im Speicher. Was am längsten nicht zu sehen war, geht zuerst und wird bei Bedarf neu gerechnet
const VORRAT = 3e7, reihum = new Map(); let summe = 0;
const wirf = (e) => { const r = reihum.get(e); if (!r) return; reihum.delete(e); summe -= r.zahl; if (r.m.get(r.name) === e) r.m.delete(r.name); };
const nutze = (e) => { const r = reihum.get(e); if (r) { reihum.delete(e); reihum.set(e, r); r.bild = jetzt(); } };
function lege(ops, name, e, b = acrylBox({ ops })) {
  e.b = b; const m = stufen(ops), alt = m.get(name); if (alt) wirf(alt); wirf(e); m.delete(name); m.set(name, e); const zahl = e.cv.width * e.cv.height * (e.roh ? 3.5 : 1); reihum.set(e, { m, name, zahl, bild: jetzt() }); summe += zahl; while (m.size > 5) wirf(m.values().next().value);
  if (summe > VORRAT) for (const [q, r] of reihum) { if (summe < VORRAT * 0.8) break; if (q !== e && r.bild < jetzt() - 1) wirf(q); } return e;
}
const durch = (g) => { let r; do r = g.next(); while (!r.done); return r.value; };
const sicht = (S, env) => boxOf(inv(S), [0, 0, env.w, env.h]), schnitt = (a, b) => [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])];
const enthaelt = (a, b, t = 1e-6) => a[0] <= b[0] + t && a[1] <= b[1] + t && a[2] >= b[2] - t && a[3] >= b[3] - t;
/** Sichtbarer Teil des Gusses, auf ein Raster gerundet, damit kleines Verschieben nichts neu rechnet. null: nichts zu sehen */
function ausschnitt(voll, v, teile) { const s = Math.max(v[2] - v[0], v[3] - v[1]) / teile, b = schnitt(voll, [Math.floor(v[0] / s) * s, Math.floor(v[1] / s) * s, Math.ceil(v[2] / s) * s, Math.ceil(v[3] / s) * s]); return b[2] > b[0] && b[3] > b[1] ? b : null; }
const nummern = new WeakMap(); let zaehler = 0; const nummer = (ops) => { let n = nummern.get(ops); if (!n) nummern.set(ops, (n = ++zaehler)); return n; };
// Ein Bild entsteht in Kacheln: Mehrere Threads rechnen zugleich, Leeres kostet nichts, und nach einem Handgriff,
// der nur an einer Stelle wirkt, bleiben alle übrigen Kacheln vom vorigen Bild stehen. Ergebnis ist dasselbe wie am Stück.
const KANTE = 192, imBau = new WeakMap(), herkunft = new WeakMap();
/** Legt b nach außen auf das Raster der Bildpunkte. So passen Bilder desselben Gusses immer genau übereinander */
const raste = (b, k) => [Math.floor(b[0] * k + 1e-6) / k, Math.floor(b[1] * k + 1e-6) / k, Math.ceil(b[2] * k - 1e-6) / k, Math.ceil(b[3] * k - 1e-6) / k];
/** So weit außerhalb seines Wirkungskreises kann ein Handgriff das Bild noch ändern (Zulaufen, Wulst, Vermengen), in Bildpunkten */
const saum = (el, k) => { const r = uebergang(el) * k; return (rundet(el, k) ? Math.ceil(reichweite(el, k) * k) + 2 : Math.ceil(18 * Math.max(k, 1))) + (r ? mengRand(r) + mengZelle(r) : 0); };
/** Fertiges Bild eines früheren Zustands, aus dem sich dieses durch örtliche Handgriffe ergibt: {e, neu} oder null */
function vorbild(el, b, k) {
  const neu = []; let ops = el.ops;
  for (let t = 0; t < 30; t++) {
    const h = herkunft.get(ops); if (!h) return null; for (let i = h.length; i < ops.length; i++) { const w = wirkung(ops[i]); if (!w) return null; neu.push(w); } ops = h;
    const voll = acrylBox({ ops }), da = schnitt(voll, b); for (const e of stufen(ops).values()) if (e.genau && (e.roh || !el.meng) && e.mi === el.mi && e.kr === el.kr && e.k === k && enthaelt(e.b, da, 1e-3 / k)) return { e, neu };
  } return null;
}
/** Zerlegt den Ausschnitt b (w × h Bildpunkte) in Kacheln mit den Handgriffen, die dort wirken. alt: nur neu, was sich seit dem Vorbild geändert hat, leer(X, Y, u, v) macht dort Platz */
function zerlege(el, b, k, w, h, alt = null, leer = null) {
  const { z, n, farben } = baue(el.ops), s = saum(el, k), l = alle(n), voll = acrylBox(el), p = new Int32Array(n), weit = (s + 4) / k, o1 = [];
  const ganz = w * h <= KANTE * KANTE * 1.6 && !alt, rund = rundet(el, k), W = ganz ? w : rund ? clamp(Math.round(12 * k), alt ? 256 : 384, 640) : alt ? KANTE / 2 : KANTE, H = ganz ? h : W;
  for (let Y = 0; Y < h; Y += H) for (let X = 0; X < w; X += W) {
    const u = Math.min(W, w - X), v = Math.min(H, h - Y), q = [b[0] + X / k, b[1] + Y / k, b[0] + (X + u) / k, b[1] + (Y + v) / k];
    if (alt && !alt.neu.some(([mx, my, r]) => Math.hypot(mx - clamp(mx, q[0], q[2]), my - clamp(my, q[1], q[3])) < r + s / k)) continue; if (alt) leer(X, Y, u, v);
    const c = sieb(z, l, n, q[0] - weit, q[1] - weit, q[2] + weit, q[3] + weit, p); let farbe = false; for (let i = 0; i < c && !farbe; i++) farbe = z[p[i] * JE] === 0 || z[p[i] * JE] >= 5; if (!farbe) continue;
    const o = new Float64Array(c * JE); for (let e = 0; e < c; e++) o.set(z.subarray(p[c - 1 - e] * JE, p[c - 1 - e] * JE + JE), e * JE); const last = (rund ? u * v * 2.5e-4 + rundZellen(el, k, u, v) * (3.5e-4 + c * 4e-6) : (u * v * (c + 20)) / 2.4e4) * (kannKern() ? 0.4 : 1) + 0.5;
    o1.push({ X, Y, b: q, w: u, h: v, el: { spur: { z: o, n: c, farben }, mi: el.mi, kr: el.kr, voll }, rand: ganz ? 0 : Math.ceil(7 * (k > 4 ? 1 : Math.max(k, 1))) + 4, last });
  } return o1;
}
/** Beginnt das Bild im Ausschnitt b oder holt das schon begonnene */
function baustelle(el, name, b, k) {
  let m = imBau.get(el.ops); if (!m) imBau.set(el.ops, (m = new Map())); let B = m.get(name); if (B) return B; if (m.size > 2) m.clear();
  const w = Math.max(1, Math.round((b[2] - b[0]) * k)), h = Math.max(1, Math.round((b[3] - b[1]) * k)), cv = Object.assign(document.createElement('canvas'), { width: w, height: h }), x = cv.getContext('2d'), alt = vorbild(el, b, k); B = { cv, offen: [], da: [], js: 0, art: alt?.e.art, t: performance.now(), alt: !!alt, x: b[0], y: b[1], k, roh: null };
  // Farbnummer und Licht je Bildpunkt bleiben neben dem Bild liegen: Daraus entsteht jedes Vermengen, ohne die Formen neu zu rechnen
  if (!alt || alt.e.roh) { B.roh = { o: new Uint8ClampedArray(w * h * 4), kl: new Int16Array(w * h).fill(-1), li: new Int8Array(w * h), w, h }; if (alt) trage(B.roh, alt.e.roh, Math.round((alt.e.x - b[0]) * k), Math.round((alt.e.y - b[1]) * k)); }
  if (alt) x.drawImage(alt.e.cv, Math.round((alt.e.x - b[0]) * k), Math.round((alt.e.y - b[1]) * k)); B.offen = zerlege(el, b, k, w, h, alt, (X, Y, u, v) => { x.clearRect(X, Y, u, v); if (B.roh) for (let y = Y; y < Y + v; y++) { const j = y * w + X; B.roh.kl.fill(-1, j, j + u); B.roh.o.fill(0, j * 4, (j + u) * 4); } }); for (const t of B.offen) B.js += t.last;
  B.fertig = () => { m.delete(name); statt.delete(el.ops); return lege(el.ops, name, { cv, x: b[0], y: b[1], k, genau: true, roh: B.roh, art: B.art, mi: el.mi, kr: el.kr }, b); };
  // Für die Grafikeinheit ist ein großes Stück schneller als viele kleine
  const r = B.offen.reduce((r, t) => [Math.min(r[0], t.X), Math.min(r[1], t.Y), Math.max(r[2], t.X + t.w), Math.max(r[3], t.Y + t.h)], [w, h, 0, 0]); B.r = r; B.alles = !alt; m.set(name, B); return B;
}
/** Trägt ein Stück ab Bildpunkt (X, Y) ein. Was übersteht, fällt weg */
function trage(R, r, X, Y) { const a = Math.max(0, -X), b = Math.min(r.w, R.w - X); if (b > a) for (let y = Math.max(0, -Y); y < Math.min(r.h, R.h - Y); y++) { const q = y * r.w, j = (y + Y) * R.w + X + a; R.o.set(r.o.subarray((q + a) * 4, (q + b) * 4), j * 4); R.kl.set(r.kl.subarray(q + a, q + b), j); R.li.set(r.li.subarray(q + a, q + b), j); } }
const setze = (B, t, r) => { if (B.roh) trage(B.roh, r, t.X, t.Y); B.cv.getContext('2d').putImageData(new ImageData(r.o, r.w, r.h), t.X, t.Y); B.offen.splice(B.offen.indexOf(t), 1); B.da.push(t); };
/** Ausschnitt für die Grafikeinheit: ganz oder nur das Geänderte mit Rand */
function stelle(el, B, b, k) { if (B.alles) return { b, m: 0 }; const [x, y, X, Y] = B.r, m = saum(el, k); return { b: [b[0] + (x - m) / k, b[1] + (y - m) / k, b[0] + (X + m) / k, b[1] + (Y + m) / k], m }; }
function setzeGL(B, e, m) { B.roh = null; const [x, y, X, Y] = B.r, c = B.cv.getContext('2d'); if (B.alles) c.drawImage(e.cv, 0, 0); else { c.clearRect(x, y, X - x, Y - y); c.drawImage(e.cv, m, m, X - x, Y - y, x, y, X - x, Y - y); } B.offen.length = 0; }
/** Rechnet das Bild sofort (wenn es höchstens rest ms dauert) oder bestellt es. Ergebnis: Bild oder null. gl: darf auf die Grafikeinheit */
function besorge(el, name, b, k, gl, rest) {
  const B = baustelle(el, name, b, k); if (!B.offen.length) return B.fertig(); const S = gl ? stelle(el, B, b, k) : null, zeit = !gl || B.art === 'js' ? Infinity : dauerGL(S.b, k, el.ops) + 6, id = 'a' + nummer(el.ops) + ',' + name;
  if (Math.min(zeit, B.js) < rest) {
    if (zeit < B.js) { const e = durch(genauGL(el.ops, S.b, k, ton, SPALT, false, !S.m)); if (e) { B.art = 'gl'; setzeGL(B, e, S.m); return B.fertig(); } }
    B.art = 'js'; for (const t of B.offen.slice()) setze(B, t, durch(acrylRoh(t.el, t.b, k, t.rand))); return B.fertig();
  }
  // Dauert es länger, kommt zuerst ein kleineres, aber sauber geglättetes Bild vom Ganzen: So stehen neben fertigen Kacheln keine groben Klötze
  if (B.alles && !B.vor && Math.min(zeit, B.js) > 120) {
    const { z, n, farben } = baue(el.ops), kv = Math.min(k / 1.5, Math.sqrt(1.6e5 / flaeche(b))), q = { art: 'acryl', el: { spur: { z, n, farben }, mi: el.meng?.mi ?? el.mi, kr: el.kr, voll: acrylBox(el), enge: Math.max(0.6, (1.5 * kv) / k) }, b, k: kv, rand: 0 }; if ([...stufen(el.ops).values()].some((e) => e.k > kv * 0.8 && enthaelt(e.b, b, 1 / kv))) B.vor = true;
    else { B.vor = false; bestelle(id + ',vor', 'acryl', q, () => acrylRoh(q.el, b, kv), (r) => { B.vor = true; if (imBau.get(el.ops)?.get(name) === B) lege(el.ops, 'vor', { ...alsBild(r), mi: q.el.mi }, b); }, B.js * (kv / k)); }
  }
  if (B.art === 'gl' ? zeit < Infinity : B.art !== 'js' && zeit < (kannThreads() ? B.js / 3 : B.js)) { bestelle(id, 'acryl', null, () => genauGL(el.ops, S.b, k, ton, SPALT, true, !S.m), (e) => { if (!e) return; B.art = 'gl'; setzeGL(B, e, S.m); B.fertig(); }, zeit); return null; }
  B.art = 'js'; for (const t of B.offen) bestelle(id + ',' + t.X + ',' + t.Y, 'acryl', { art: 'acryl', el: t.el, b: t.b, k, rand: t.rand }, () => acrylRoh(t.el, t.b, k, t.rand), (r) => { setze(B, t, r); if (!B.offen.length) { B.fertig(); return 'gleich'; } if (performance.now() - B.t < 250) return false; B.t = performance.now(); }, t.last); return null;
}
/** Wie besorge(), mit Vermengen: Die Formen kommen von dort und bleiben liegen, dazu kommt nur noch das Mischen */
function vermengt(el, name, b, k, rest) {
  const m = stufen(el.ops), o = { ...el, mi: MI, meng: { mi: el.mi } }, n0 = [MI, el.kr, k, ...b].join(), n1 = m.get(n0) && !m.get(n0).roh ? n0 + ',roh' : n0; let f = m.get(n1), t = performance.now(); if (!f) f = besorge(o, n1, b, k, false, rest); if (!f?.roh) return null;
  m.delete(n1); m.set(n1, f); nutze(f); rest -= performance.now() - t;
  const { farben, z, n } = baue(el.ops), r = uebergang(el) * k, voll = acrylBox(el), nah = b[0] > voll[0] + 1e-6 || b[1] > voll[1] + 1e-6 || b[2] < voll[2] - 1e-6 || b[3] < voll[3] - 1e-6, last = 5 + f.roh.w * f.roh.h * 1.2e-4, d = { roh: f.roh, farben, r, ax: Math.round(b[0] * k), ay: Math.round(b[1] * k), spur: nah ? { z, n, x: b[0], y: b[1], k } : null };
  const fertig = (p) => { const e = { ...(p.gitter ? setzeZusammen(f, p) : alsBild({ o: p, w: f.roh.w, h: f.roh.h })), x: b[0], y: b[1], k, mi: el.mi, kr: el.kr, meng: true }; for (const q of [...m.values()]) if (q.meng) wirf(q); return lege(el.ops, name, e, b); };
  if (last < rest) return fertig(durch(mengRoh(d))); bestelle('a' + nummer(el.ops) + ',meng', 'acryl', { art: 'mengen', lager: f.nr ||= ++zaehler, ...d }, () => mengRoh(d), (p) => { fertig(p); return 'gleich'; }, last); return null;
}
/** Vermengen als Auftrag. spur: Handgriffe, wenn der Guss über den Ausschnitt hinausgeht. Dann zählen auch die Farben draußen */
export const mengRoh = ({ roh, farben, r, ax, ay, spur: s }) => vermenge(roh, farben, r, ax, ay, s && ((x, y, b, h, c) => { const X = s.x + (x + c / 2) / s.k, Y = s.y + (y + c / 2) / s.k, d = c / s.k, e = raster(s.z, s.n, X, Y, d, b, 0, h)?.slice(); if (e) return e; const o = new Int16Array(b * h); for (let j = 0; j < h; j++) for (let i = 0; i < b; i++) o[j * b + i] = zurueck(s.z, s.n, X + i * d, Y + j * d); return o; }), true);
/** Farbraster, vergrößert, dazu Glanz und Umriss vom Bild f ohne Vermengen */
function setzeZusammen(f, { gitter, W, H, c, x, y }) {
  const { li, w, h } = f.roh; if (f.glanz === undefined) { const o = new Uint8ClampedArray(w * h * 4), v = new Uint32Array(o.buffer); let da = false; for (let j = 0; j < li.length; j++) if (li[j]) { da = true; if (li[j] > 0) v[j] = 0xffffffff; o[j * 4 + 3] = Math.abs(li[j]) * 0.6375; } f.glanz = da ? alsBild({ o, w, h }).cv : null; }
  const cv = Object.assign(document.createElement('canvas'), { width: w, height: h }), q = cv.getContext('2d'); q.drawImage(alsBild({ o: gitter, w: W, h: H }).cv, x, y, W * c, H * c);
  if (f.glanz) { q.globalCompositeOperation = 'source-atop'; q.drawImage(f.glanz, 0, 0); } q.globalCompositeOperation = 'destination-in'; q.drawImage(f.cv, 0, 0); return { cv };
}
/** Weiche, in Sekundenbruchteilen gerechnete Andeutung, bis das richtige Bild da ist */
function skizze(el, K, fein) {
  const b = acrylBox(el), k = Math.min(K, Math.sqrt((fein ? clamp((kannKern() ? 2.5e5 : 1e5) / (aufwand(el.ops, flach(el.ops).length, b) + 1), 1600, kannKern() ? 2.5e4 : 1e4) : 500) / flaeche(b))), w = Math.max(1, Math.ceil((b[2] - b[0]) * k)), h = Math.max(1, Math.ceil((b[3] - b[1]) * k)), { z, n, farben } = baue(el.ops), s = new Sieb(z, n, b[0], b[1], k, w, h), o = new Uint8ClampedArray(w * h * 4), F = farben.map((c) => ton(c).map((v) => v * 255));
  const E = raster(z, n, b[0] + 0.25 / k, b[1] + 0.25 / k, 0.5 / k, 2 * w, 0, 2 * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const c = E ? null : s.bei(x, y), j = (y * w + x) * 4; let R = 0, G = 0, B = 0, a = 0; for (let e = 0; e < 4; e++) { const i = E ? E[(2 * y + (e >> 1)) * 2 * w + 2 * x + (e & 1)] : zurueck(c.z, c.n, b[0] + (x + 0.25 + (e & 1) * 0.5) / k, b[1] + (y + 0.25 + (e >> 1) * 0.5) / k); if (i >= 0) { const f = F[i]; R += f[0]; G += f[1]; B += f[2]; a++; } } if (a) { o[j] = R / a; o[j + 1] = G / a; o[j + 2] = B / a; o[j + 3] = (255 * a) / 4; } }
  return lege(el.ops, 'skizze', alsBild({ o, w, h, x: b[0], y: b[1], k }), b);
}
/** Übersicht über den ganzen Guss, grob, aber nirgends abgeschnitten */
function uebersicht(el, k) {
  const voll = acrylBox(el), n = flach(el.ops).length, kg = Math.min(k, Math.sqrt(4e5 / flaeche(voll))); if (dauerGL(voll, kg, el.ops) < 120) { const e = durch(genauGL(el.ops, voll, kg, ton, SPALT)); if (e) return lege(el.ops, 'ganz', e, voll); }
  return lege(el.ops, 'ganz', durch(rechne(el, voll, Math.min(k, Math.sqrt(1.2e6 / (n + 40) / flaeche(voll))))), voll);
}
/** Was gezeigt wird, solange das genaue Bild fehlt: vorhandene Bilder, die zusammen alles Sichtbare decken, das feinste zuletzt */
function vorerst(el, da, k, env = null) {
  // Ein Bild mit anderem Vermengen ist besser als ein grobes, eins mit ähnlichem besser als eins ohne
  const wert = (e) => e.k * (e.mi === undefined || e.mi === el.mi ? 1 : 0.9 - 0.4 * Math.abs(e.mi - el.mi)), l = [...stufen(el.ops).values()].sort((a, b) => wert(b) - wert(a)), o = []; for (const e of l) { if (!o.some((q) => enthaelt(q.b, schnitt(e.b, da)))) o.unshift(e); if (enthaelt(e.b, da, 1.5 / e.k)) return o; } if (!env) o.unshift(uebersicht(el, k)); else { const t = performance.now(); env.skizze ??= 25; o.unshift(skizze(el, k, env.skizze > 0)); env.skizze -= performance.now() - t; } return o;
}
/**
 * Der Teil des Gusses, den eine Kachel der Ausgabe zeigt, immer in deren voller Auflösung und in Threads gerechnet. S und env wie bei zeichneAcryl(),
 * dort liegt das Ergebnis dann als env.vorrat bereit. null: nichts zu sehen
 */
export async function acrylDruck(el, S, env) {
  const gerade = !S[1] && !S[2] && S[0] > 0 && Math.abs(S[0] / S[3] - 1) < 1e-9, k = gerade ? S[0] : 1.5 * Math.max(Math.hypot(S[0], S[1]), Math.hypot(S[2], S[3])), v = grow(sicht(S, env), 3 / k), b = raste(schnitt(gussBox(el), v), k); // Gedrehtes wird feiner gerechnet, damit es beim Drehen nicht weich wird
  if (!(b[2] > b[0] && b[3] > b[1])) return null; const w = Math.max(1, Math.round((b[2] - b[0]) * k)), h = Math.max(1, Math.round((b[3] - b[1]) * k)), cv = Object.assign(document.createElement('canvas'), { width: w, height: h }), x = cv.getContext('2d');
  await Promise.all(zerlege(el, b, k, w, h).map((t) => rechneAus({ art: 'acryl', el: t.el, b: t.b, k, rand: t.rand }, () => acrylRoh(t.el, t.b, k, t.rand), t.last).then((r) => x.putImageData(new ImageData(r.o, r.w, r.h), t.X, t.Y))));
  return { cv, x: b[0], y: b[1], k, b };
}
// Ein neuer Spirograph rechnet einen Augenblick. Bis er fertig ist, liegen seine Fäden gestochen scharf auf dem Guss von vorher
const statt = new WeakMap();
/** alt: Guss davor (oder null), op: Spirograph oder null, warte: noch nichts rechnen */
export const zeigeSolange = (ops, alt, op, warte = false) => { const s = { alt, op, warte }; statt.set(ops, s); return s; };
/** Dieser Stand wird nicht mehr gebraucht */
export const verwirf = (ops) => { statt.delete(ops); imBau.delete(ops); streicheAb('a' + nummer(ops) + ','); };
function einstweilen(ctx, { alt, op }, S, env, a) {
  if (alt) zeichneAcryl(ctx, alt, S, env, a); if (!op) return; ctx.save(); ctx.setTransform(...S); ctx.globalAlpha = a; ctx.lineCap = ctx.lineJoin = 'round'; let zug = null;
  for (const o of loese(op)) {
    if (o[0] === 1) { zug ||= new Path2D(); zug.moveTo(o[1] - o[3] / 2, o[2] - o[4] / 2); zug.lineTo(o[1] + o[3] / 2, o[2] + o[4] / 2); continue; }
    const u = o[3] - o[1], v = o[4] - o[2], q = (2 * o[7]) / (Math.hypot(u, v) || 1), t = ton(o[8]); ctx.strokeStyle = `rgb(${t.map((c) => Math.round(c * 255))})`; ctx.lineWidth = o[5] + o[6]; ctx.beginPath(); ctx.moveTo(o[1], o[2]); ctx.quadraticCurveTo((o[1] + o[3]) / 2 - v * q, (o[2] + o[4]) / 2 + u * q, o[3], o[4]); ctx.stroke();
  }
  if (zug) { const p = 1 / scaleOf(S); ctx.globalAlpha = 0.8; ctx.lineWidth = 3 * env.dpr * p; ctx.strokeStyle = '#fff'; ctx.stroke(zug); ctx.lineWidth = 1.4 * env.dpr * p; ctx.strokeStyle = '#2f55d4'; ctx.stroke(zug); }
  ctx.restore();
}
/** Zeichnet den Guss. S: lokal -> Gerätepixel */
export function zeichneAcryl(ctx, el, S, env, a) {
  const K = scaleOf(S), voll = gussBox(el), m = stufen(el.ops), v = sicht(S, env), da = schnitt(voll, v); if (da[2] <= da[0] || da[3] <= da[1]) return; let bilder, bau = null, solange = null;
  if (env.vorrat?.has(el)) bilder = [env.vorrat.get(el)];
  else if (el.live) bilder = vorerst(el, da, K);
  else {
    // Kleines wird in Zweierstufen gerechnet: Dann genügt beim Zoomen meist das vorhandene Bild
    const klein = flaeche(voll) * K * K < 2.5e4, rund = rundet(el, K), gl = !rund && !klein && !uebergang(el) && env.spaet && kannGL(); let b = voll, k = gl || (rund && !klein) ? K : 2 ** Math.ceil(Math.log2(K) - (klein ? 0 : 0.2));
    if (flaeche(b) * k * k > FLAECHE) { b = ausschnitt(voll, v, gl || rund ? 8 : 4); k = Math.min(k, K, Math.sqrt((gl || rund ? 5.5e6 : FLAECHE * 2.5) / flaeche(b))); }
    const zeit = gl ? dauerGL(b, k, el.ops) + 6 : Infinity; if (gl && zeit === Infinity) k = Math.min(k, Math.sqrt((FLAECHE * 2.5) / flaeche(b)));
    b = raste(b, k); const name = [el.mi, el.kr, k, ...b].join(); let e = m.get(name); if (!e && klein) for (const q of m.values()) if (q.k >= k && q.k < k * 5 && q.mi === el.mi && q.kr === el.kr && enthaelt(q.b, da) && q !== m.get('grob') && q !== m.get('ganz')) e = q;
    if (!e && !env.spaet) e = lege(el.ops, name, { ...durch(rechne(el, b, k)), mi: el.mi, kr: el.kr }, b);
    // Beim Schieben und Zoomen reicht das vorige Bild, solange es alles Sichtbare deckt
    else if (!e && !env.probe && !(env.grob && [...m.values()].some((q) => enthaelt(q.b, da) && q.k > k * 0.3)) && !statt.get(el.ops)?.warte) {
      const rest = (env.acryl ||= { ms: env.grob ? 8 : viele() ? 12 : 60 }), t = performance.now(); e = uebergang(el) ? vermengt(el, name, b, k, rest.ms) : besorge(el, name, b, k, zeit < Infinity, rest.ms); rest.ms -= performance.now() - t;
    }
    if (e) statt.delete(el.ops); else if (env.spaet) solange = statt.get(el.ops);
    bilder = e ? [e] : solange ? [] : vorerst(el, da, K, env.spaet ? env : null); if (!e && !uebergang(el)) bau = imBau.get(el.ops)?.get(name);
  }
  bilder.forEach(nutze);
  ctx.globalAlpha = a; ctx.imageSmoothingQuality = 'high';
  // Eins zu eins und auf ganze Gerätepixel gelegt bleibt ein Bild scharf
  const genau = (T) => { if (Math.abs(T[0] - 1) < 1e-4 && Math.abs(T[3] - 1) < 1e-4 && !T[1] && !T[2]) { T[0] = T[3] = 1; T[4] = Math.round(T[4]); T[5] = Math.round(T[5]); } return T; }; let drauf = null;
  // Fertige Kacheln eines großen Gusses erscheinen gleich, der Rest folgt
  if (bau?.da.length && !bau.alt && bau.vor !== false) {
    const T = genau(mul(S, [1 / bau.k, 0, 0, 1 / bau.k, bau.x, bau.y])), { width: w, height: h } = bau.cv, q = 1 / scaleOf(T), r = Math.min(1.5 * q, KANTE / 8); ctx.save(); ctx.setTransform(...T);
    // Das Gröbere reicht einen Bildpunkt unter die fertigen Kacheln, sonst schiene an ihrem Rand Papier durch
    ctx.beginPath(); ctx.rect(-1e4 * q, -1e4 * q, w + 2e4 * q, h + 2e4 * q); for (const t of bau.da) ctx.rect(t.X + r, t.Y + r, Math.max(0, t.w - 2 * r), Math.max(0, t.h - 2 * r)); ctx.clip('evenodd');
    drauf = () => { ctx.restore(); ctx.setTransform(...T); ctx.drawImage(el.weg ? ohne({ cv: bau.cv, k: bau.k, x: bau.x, y: bau.y }, el.weg) : bau.cv, 0, 0); };
  }
  if (solange) { einstweilen(ctx, solange, S, env, a); ctx.globalAlpha = a; }
  bilder.forEach((e, i) => {
    const T = genau(mul(S, [1 / e.k, 0, 0, 1 / e.k, e.x, e.y])), feiner = bilder.slice(i + 1); if (feiner.length) { // Wo ein feineres Bild liegt, bleibt das gröbere weg
      ctx.save(); ctx.setTransform(...S); const r = 1 / K; for (const q of feiner) { ctx.beginPath(); ctx.rect(voll[0] - 1e3 * r, voll[1] - 1e3 * r, voll[2] - voll[0] + 2e3 * r, voll[3] - voll[1] + 2e3 * r); ctx.rect(q.b[0] + r, q.b[1] + r, Math.max(0, q.b[2] - q.b[0] - 2 * r), Math.max(0, q.b[3] - q.b[1] - 2 * r)); ctx.clip('evenodd'); } }
    ctx.setTransform(...T); ctx.drawImage(el.weg ? ohne(e, el.weg) : e.cv, 0, 0); if (feiner.length) ctx.restore();
  }); drauf?.(); ctx.globalAlpha = 1;
}
function ohne(e, weg) {
  if (e.weg === weg) return e.rest; const c = Object.assign(document.createElement('canvas'), { width: e.cv.width, height: e.cv.height }), x = c.getContext('2d'); x.drawImage(e.cv, 0, 0); x.globalCompositeOperation = 'destination-out'; x.setTransform(e.k, 0, 0, e.k, -e.x * e.k, -e.y * e.k);
  x.beginPath(); wegPfad(x, weg); x.fill(); e.weg = weg; return (e.rest = c);
}
/** Bild für den SVG-Export */
export function acrylBild(el, K = 1) {
  const b = gussBox(el), k = Math.min(2 * K, Math.sqrt((3 * FLAECHE) / ((b[2] - b[0]) * (b[3] - b[1])))), e = durch(rechne(el, b, k)), c = el.weg ? ohne(e, el.weg) : e.cv; return { href: c.toDataURL('image/png'), x: e.x, y: e.y, w: c.width / k, h: c.height / k };
}

// ---------- Eingabe ----------
/** Ein laufender Handgriff. Solange er dauert, wird nur das Ausgangsbild verzerrt, das geht für jedes Bild schnell genug. */
export class Handgriff {
  /** el: vorhandener Guss oder null, m: Lage eines neuen, z: Vergrößerung der Ansicht, denn Maße gelten am Bildschirm */
  constructor(el, P, m, z = 1) {
    this.alt = el; this.P = P; this.m = el ? el.m : m; this.k = 1 / (z * scaleOf(this.m)); this.farben = 0; this.stand = null; this.punkte = 1.6e5;
    // Wer tief hineinzoomt und dort arbeitet, will feinere Formen: Dann darf die Rundung nicht größer sein als das Werkzeug
    const fein = P.breite * this.k * 0.5; this.kr = el ? (el.kr > fein ? Math.min(el.kr, Math.max(P.kr * this.k, fein)) : el.kr) : P.kr;
    // Radierte Stellen werden zu Löchern, die ab jetzt mitfließen
    this.ops = el ? flach(el.ops).slice() : []; this.eigene = el ? el.ops.length : 0; const w = el?.weg || []; for (let i = 0; i < w.length; i += 3) this.ops.push([4, w[i], w[i + 1], w[i + 2]]); this.eigene += w.length / 3; this.ab = this.fest = this.ops.length;
  }
  get voll() { return this.eigene + this.ops.length - this.fest >= HOECHSTENS; }
  get etwas() { return this.ops.length > this.fest; }
  #farbe(farbe) { const b = this.P.becher; return this.P.schicht && b.length ? b[this.farben % b.length] : farbe; }
  /** Gießen an (x, y) lokal, dt in Sekunden: Der Strahl füllt einen Klecks, im Schichtbecher folgt nach und nach die nächste Farbe */
  giesse(x, y, dt, farbe) {
    const g = this.P.menge * this.k, mehr = g * g * 7 * dt, l = this.etwas && this.ops.at(-1), satt = l && l[3] > g * 0.95;
    if (l && Math.hypot(l[1] - x, l[2] - y) < Math.max(l[3] * 0.45, 3 * this.k) && !(this.P.schicht && satt)) { this.ops[this.ops.length - 1] = [0, l[1], l[2], Math.sqrt(l[3] * l[3] + mehr), l[4]]; return; }
    if (this.voll) return; if (l) this.farben++;
    this.ops.push([0, x, y, Math.max(g * 0.3, Math.sqrt(mehr)), this.#farbe(farbe)]);
  }
  /** Stäbchen oder Kamm von (x0,y0) nach (x1,y1). false = noch zu kurz */
  ziehe(x0, y0, x1, y1) {
    const R = this.P.breite * this.k, l = Math.hypot(x1 - x0, y1 - y0); if (l < R * 0.12) return false; const n = Math.ceil(l / (R * 0.4)), dx = (x1 - x0) / n, dy = (y1 - y0) / n, z = this.P.kamm ? 2 : 0;
    for (let i = 0; i < n; i++) for (let q = -z; q <= z; q++) { if (this.voll) return true; const t = (q * R * 2.6) / l; this.ops.push([1, x0 + dx * (i + 0.5) - (y1 - y0) * t, y0 + dy * (i + 0.5) + (x1 - x0) * t, dx, dy, R]); } return true;
  }
  /** Rühren: Der Wirbel dreht sich, solange gehalten wird */
  ruehre(x, y, dt) {
    const R = this.P.breite * this.k * 2.5, l = this.etwas && this.ops.at(-1); if (l && Math.hypot(l[1] - x, l[2] - y) < R * 0.3 && l[4] < 12) { this.ops[this.ops.length - 1] = [2, l[1], l[2], R, l[4] + dt * 5]; return; }
    if (!this.voll) this.ops.push([2, x, y, R, dt * 5]);
  }
  /** Kippen: Die ganze Farbe läuft in Zugrichtung, am Rand haftet sie */
  kippe(dx, dy) {
    const l = Math.hypot(dx, dy); this.ops.length = this.fest; if (l < 2 * this.k) return; const b = acrylBox(this.alt), W = (Math.abs(dy) * (b[2] - b[0]) + Math.abs(dx) * (b[3] - b[1])) / l / 2;
    this.ops.push([3, dx, dy, (b[0] + b[2]) / 2, (b[1] + b[3]) / 2, W]);
  }
  /** Zellen: Leichtere Farbe steigt in vielen kleinen Blasen auf und schiebt die obere zu Netzen zusammen. Rückgabe: Anzahl */
  zellen(n, saat) {
    const z = rng(saat), b = gussBox(this.alt), f = baue(this.alt.ops).farben; if (f.length < 2) return 0; let k = 0;
    for (let v = 0; v < n * 12 && k < n && !this.voll; v++) { const x = b[0] + z() * (b[2] - b[0]), y = b[1] + z() * (b[3] - b[1]), hier = acrylFarbe({ ops: this.ops.slice() }, x, y); if (!hier) continue; const andere = f.filter((c) => c !== hier); this.ops.push([0, x, y, this.P.breite * this.k * (0.2 + 0.8 * z() ** 2), andere[(z() * andere.length) | 0]]); k++; } return k;
  }
  #element(id, ops) { const { weg, ...e } = this.alt || { mi: this.P.mi, id, t: 'a', m: this.m }; return { ...e, kr: this.kr, ops }; }
  /** Fertiges Element, Zahlen auf Hundertstel Bildpunkte gerundet. op: ein Handgriff statt der hinzugekommenen (Spirograph). Bis es genau gerechnet ist, bleibt das Vorschaubild stehen */
  fertig(id, op = null) {
    const g = 10 ** (2 - Math.floor(Math.log10(this.k))), rund = (o) => o.map((v, i) => (i && typeof v === 'number' ? (o[0] === 2 && i === 4 ? Math.round(v * 1e3) / 1e3 : Math.round(v * g) / g) : v)), el = this.#element(id, [...(this.alt?.ops || []), ...this.ops.slice(flach(this.alt?.ops || []).length, op ? this.fest : undefined).map(rund), ...(op ? [op] : [])]), e = this.bild; if (this.alt) herkunft.set(el.ops, this.alt.ops); if (!e) return el;
    lege(el.ops, 'grob', { ...e, weg: undefined }, e.b); const voll = acrylBox(el); if (this.zug?.gilt && !enthaelt(e.b, voll)) { const q = this.zug.ganz(this.ops, voll, this.K); if (q) lege(el.ops, 'ganz', q, voll); } return el;
  }
  /** Zustand nach n Handgriffen, aus dem letzten Zwischenstand verzerrt. d: Bilddaten */
  #male(n, K) {
    const ops = this.ops.slice(0, n), ab = this.ab, B = this.stand, p = umriss(ops, B ? ab : 0, B?.p), b = rahmen(p), w = b[2] - b[0], h = b[3] - b[1], k = Math.min(K, Math.sqrt(this.punkte / (w * h))), W = Math.max(1, Math.ceil(w * k)), H = Math.max(1, Math.ceil(h * k)), { z, farben } = baue(ops);
    const F = farben.map((c) => { const f = acrylstoff(c); return f.K.map((v) => 255 * kodiert(schicht(v, f.S)[0])); }), d = new ImageData(W, H), o = d.data, s = B?.d.data, bw = B?.d.width, bh = B?.d.height, an = B ? ab : 0, nr = new Int16Array(W * H);
    // Eine Probe an (x, y), mit der Deckung gewichtet. Der Zwischenstand wird zwischen den Bildpunkten gelesen, sonst gäbe es Treppen
    let r = 0, g = 0, l = 0, a = 0; const probe = (x, y) => {
      const i = zurueck(z, n, b[0] + x / k, b[1] + y / k, an); if (i >= 0) { const f = F[i]; r += f[0]; g += f[1]; l += f[2]; a++; return i; } if (!B || i === LOCH) return i;
      const X = (U - B.x) * B.k - 0.5, Y = (V - B.y) * B.k - 0.5, x0 = Math.floor(X), y0 = Math.floor(Y), u = X - x0, v = Y - y0; if (x0 < -1 || y0 < -1 || x0 >= bw || y0 >= bh) return i;
      for (let e = 0; e < 4; e++) { const p = x0 + (e & 1), q = y0 + (e >> 1); if (p < 0 || q < 0 || p >= bw || q >= bh) continue; const j = (q * bw + p) * 4, m = ((e & 1 ? u : 1 - u) * (e > 1 ? v : 1 - v) * s[j + 3]) / 255; r += s[j] * m; g += s[j + 1] * m; l += s[j + 2] * m; a += m; } return i;
    };
    const lege1 = (j, n) => { if (a > 0) { o[j] = r / a; o[j + 1] = g / a; o[j + 2] = l / a; o[j + 3] = (255 * a) / n; } r = g = l = a = 0; };
    for (let y = 0, j = 0; y < H; y++) for (let x = 0; x < W; x++, j++) { nr[j] = probe(x + 0.5, y + 0.5); lege1(j * 4, 1); }
    // Kanten: acht versetzte Proben je Bildpunkt
    for (let y = 0, j = 0; y < H; y++) for (let x = 0; x < W; x++, j++) { const i = nr[j]; if ((x && nr[j - 1] !== i) || (x < W - 1 && nr[j + 1] !== i) || (y && nr[j - W] !== i) || (y < H - 1 && nr[j + W] !== i)) { for (let e = 0; e < 8; e++) probe(x + (e + 0.5) / 8, y + (((e * 3) & 7) + 0.5) / 8); o[j * 4 + 3] = 0; lege1(j * 4, 8); } }
    const R = Math.max(1.5, SPALT * k), M = new Uint8Array(W * H), leer = [], hat = new Uint8Array(W * H); for (let j = 0; j < M.length; j++) { M[j] = o[j * 4 + 3] > 127 ? 1 : 0; hat[j] = o[j * 4 + 3] > 8 ? 1 : 0; }
    const f = freiraum(M, W, H, R), deck = (j) => { const q = j * 4 + 3; o[q] += (255 - o[q]) * clamp(f[j] - R - 1, 0, 1); }; for (let j = 0; j < M.length; j++) if (f[j] > R + 1) { if (hat[j]) deck(j); else leer.push(j); }
    if (leer.length) { const von = fuelle(leer, hat, W, H, 3, (q, i) => o[q * 4 + i], (j, i, v) => { o[j * 4 + i] = v; }); for (const j of leer) if (von[j] >= 0) deck(j); }
    return { d, x: b[0], y: b[1], k, p, b };
  }
  /** Element mit schnell gerechnetem Vorschaubild. K: Gerätepixel je lokaler Einheit, sicht: sichtbarer Ausschnitt (lokal) */
  live(id, K, sicht) {
    const n = this.ops.length, fertig = (e, b, voll = b) => { const el = this.#element(id, this.ops.slice()); el.live = true; boxen.set(el.ops, voll); this.bild = { cv: e.cv, x: e.x, y: e.y, k: e.k, b }; this.K = K; lege(el.ops, 'grob', this.bild, b); return el; };
    if (kannGL()) {
      // Gerechnet wird das Sichtbare in voller Schärfe und der ganze Guss als Übersicht: Farbe fließt auch außerhalb des Bildschirms weiter
      const g = sicht && Math.max(sicht[2] - sicht[0], sicht[3] - sicht[1]) / 16, enge = (b) => { if (!g) return b; const r = (v, f) => f(v / g) * g, c = schnitt([r(b[0], Math.floor), r(b[1], Math.floor), r(b[2], Math.ceil), r(b[3], Math.ceil)], [sicht[0] - g, sicht[1] - g, sicht[2] + g, sicht[3] + g]); return c[2] > c[0] && c[3] > c[1] ? c : b; };
      if (!this.zug?.gilt) { const alt = this.alt, vorlage = (b, k) => this.#anfang(b, k); if (alt) { const b = acrylBox(alt), e = enge(b); vorlage.voll = { b, enge: e, k: Math.min(K, 4000 / Math.max(e[2] - e[0], e[3] - e[1]), Math.sqrt(3e6 / flaeche(e))) }; } this.zug = new Zug(ton, SPALT, this.fest, alt && flach(alt.ops), vorlage); this.zug.matt = !!alt && (rundet({ kr: this.kr }, K) || dauerGL(vorlage.voll.enge, vorlage.voll.k, alt.ops) > 150); this.p = alt ? umriss(alt.ops) : []; this.ab = this.fest; }
      if (n - this.ab > 16) { this.p = umriss(this.ops.slice(0, n - 1), this.ab, this.p); this.ab = n - 1; }
      const voll = rahmen(umriss(this.ops, this.ab, this.p)), b = enge(voll); return fertig(this.zug.bild(this.ops, b, voll, K), b, voll);
    }
    if (this.zug) { this.zug = null; this.ab = this.fest; this.stand = null; }
    if (this.alt && !this.stand) { const m = stufen(this.alt.ops), e = [...m.values()].filter((q) => enthaelt(q.b, acrylBox(this.alt))).at(-1) || lege(this.alt.ops, 'grob', durch(rechne(this.alt, acrylBox(this.alt), Math.min(K, Math.sqrt(2e5 / flaeche(acrylBox(this.alt))))))), c = this.alt.weg ? ohne(e, this.alt.weg) : e.cv; this.stand = { d: c.getContext('2d').getImageData(0, 0, c.width, c.height), x: e.x, y: e.y, k: e.k, p: umriss(this.alt.ops) }; }
    // Nach einigen Handgriffen einen neuen Zwischenstand festhalten, damit die Arbeit je Bild gleich bleibt
    if (n - this.ab > 16) { const p = this.punkte; this.punkte *= 1.8; this.stand = this.#male(n - 1, K); this.punkte = p; this.ab = n - 1; }
    // So fein, wie das Gerät es flüssig schafft
    const t = performance.now(), e = this.#male(n, K), dauer = performance.now() - t; this.punkte = clamp(this.punkte * clamp(13 / Math.max(1, dauer), 0.8, 1.15), 5e4, 5e5); const cv = Object.assign(document.createElement('canvas'), { width: e.d.width, height: e.d.height }); cv.getContext('2d').putImageData(e.d, 0, 0);
    return fertig({ ...e, cv }, e.b);
  }
  /** Bild des vorhandenen Gusses im Ausschnitt b aus dem, was schon gezeichnet wurde */
  #anfang(b, k) {
    const cv = Object.assign(document.createElement('canvas'), { width: Math.ceil((b[2] - b[0]) * k), height: Math.ceil((b[3] - b[1]) * k) }), x = cv.getContext('2d'); x.imageSmoothingQuality = 'high';
    for (const e of vorerst(this.alt, b, k)) { x.setTransform(k / e.k, 0, 0, k / e.k, (e.x - b[0]) * k, (e.y - b[1]) * k); x.clearRect(0, 0, e.cv.width, e.cv.height); x.drawImage(this.alt.weg ? ohne(e, this.alt.weg) : e.cv, 0, 0); } x.resetTransform(); return { cv, k };
  }
  /** Gibt den Speicher der Grafikeinheit frei */
  ende() { this.zug?.ende(); this.zug = null; }
}
/** Nur für Tests */
/** Grafikeinheit vorbereiten, damit der erste Handgriff nicht stockt */
export function vorbereiten() { if (!kannGL()) return; const z = new Zug(ton, SPALT, 0, null, null), o = [[0, 0, 0, 8, '#808080']], b = [-9, -9, 9, 9]; z.ab = 1; z.S = z.U = null; z.probelauf(o, b); z.ende(); }
export const acrylLaeuft = () => offen('acryl');
