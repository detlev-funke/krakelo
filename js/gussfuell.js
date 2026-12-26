// Acryl, das eine Fläche füllt: Gespeichert wird ein einziger Handgriff [7, q] als Rezept, darum bleibt die Füllung nachträglich verstellbar.
// Zum Rechnen wird er in einfache Handgriffe aufgelöst, danach lässt sich weiter gießen, ziehen und rühren.
//   q.art     'voll', 'schicht', 'marmor' oder 'zellen'      q.x, q.y, q.R  angetippte Stelle und Abstand bis zum fernsten Punkt der Fläche
//   q.farben  1–8 Farben, die erste ist der Grund            q.g            Größe der Formen     q.nr  Zufallszahl
//   q.k       Kreise, die die Fläche ausfüllen: Dann wird nicht am Rand abgeschnitten, sondern frei gegossen
import { rng } from './geom.js';
import { hexToRgb, rgbToHex } from './color.js';

export const GUSSARTEN = { voll: 'Glatt', schicht: 'Ringe', marmor: 'Marmor', zellen: 'Zellen' };
/** So viele Ringe, Tropfen oder Züge hat eine Füllung höchstens; kleinere Formen werden dafür vergrößert */
const RINGE = 60, TROPFEN = 500, TEILE = 620, KREISE = 60;
const klemm = (v, a, b) => Math.min(b, Math.max(a, v));

export function loeseGuss({ art, x, y, R, farben: F, g, nr, k }) {
  const z = rng(nr * 7919 + 13), o = [], um = (f) => (z() - 0.5) * 2 * f, frei = !!k;
  // Beschnitten reicht die Farbe weit über den Rand, dann entsteht dort auch nach dem Ziehen keine Lücke
  const grund = (c, f) => { if (frei) for (const [a, b, r] of k) o.push([0, a, b, r, c]); else o.push([0, x, y, R * f, c]); };
  // Ein zufälliger Ort auf der Farbe
  const flaeche = frei ? k.reduce((s, e) => s + e[2] * e[2], 0) : 0, ort = (f) => { const a = z() * 2 * Math.PI, q = Math.sqrt(z()); if (!frei) return [x + Math.cos(a) * q * R * f, y + Math.sin(a) * q * R * f]; let t = z() * flaeche, i = 0; while (i < k.length - 1 && (t -= k[i][2] ** 2) > 0) i++; return [k[i][0] + Math.cos(a) * q * k[i][2] * 0.9, k[i][1] + Math.sin(a) * q * k[i][2] * 0.9]; };
  if (art === 'voll') { grund(F[0], 1.1); return o; }
  if (art === 'schicht') { // Immer an derselben Stelle gegossen: Jede Farbe schiebt die vorigen als Ring nach außen
    grund(F[F.length - 1], 1.15);
    for (const [a, b, r] of frei ? k : [[x, y, R * 1.08]]) { const n = klemm(Math.ceil(r / g), 1, frei ? Math.ceil(RINGE / Math.sqrt(k.length)) : RINGE), d = r / n; for (let i = n; i > 0; i--) { const q = d * klemm(1 + um(0.3), 0.6, 1.4); o.push([0, a + um(d * 0.22), b + um(d * 0.22), Math.sqrt(Math.max(d * d * 0.2, 2 * i * d * q - q * q)), F[(n - i) % F.length]]); } }
    return o;
  }
  const raum = frei ? flaeche : R * R; grund(F[0], 1.3); const bunt = F.length > 1 ? F.slice(1) : F;
  if (art === 'zellen') { const gr = Math.max(g, Math.sqrt((3.6 * raum) / TROPFEN)), n = Math.min(TROPFEN, Math.round((raum / gr / gr) * 3.6)); for (let i = 0; i < n; i++) { const [a, b] = ort(1), r = gr * (0.18 + 0.5 * z() ** 1.6), c = i % F.length; o.push([0, a, b, r, c ? F[c] : bunt[(z() * bunt.length) | 0]]); if (z() < 0.45) o.push([0, a + um(r * 0.2), b + um(r * 0.2), r * (0.35 + 0.3 * z()), F[(z() * F.length) | 0]]); } return o; }
  // Marmor: Farbtropfen, die ein Stäbchen in geschwungenen Bahnen hin und her zieht; zuletzt einige Wirbel
  const gr = Math.max(g, Math.sqrt(raum) / 7), n = klemm(Math.round((raum / gr / gr) * 2.6), 3, KREISE * 1.5); for (let i = 0; i < n; i++) o.push([0, ...ort(0.95), gr * (0.35 + 0.45 * z()), bunt[i % bunt.length]]);
  const bahn = (mx, my, r, w) => { const c = Math.cos(w), s = Math.sin(w), L = gr * 1.5, m = Math.max(2, Math.round((2 * r) / L)), d = gr * 0.36, b = gr * 0.62, ph = z() * 7, hub = gr * 0.55, schritte = Math.max(4, Math.round((1.8 * r) / d)); for (let j = 0; j < m; j++) { const v = ((j + 0.5) / m - 0.5) * 2 * r, vor = j & 1 ? -1 : 1; for (let e = 0; e < schritte; e++) { if (o.length > TEILE) return; const u = vor * (((e + 0.5) / schritte - 0.5) * 1.8 * r); if (u * u + v * v > r * r) continue; const q = v + hub * Math.sin((u / r) * 4 + ph), st = (hub * 4 * Math.cos((u / r) * 4 + ph)) / r, du = (vor * 0.66 * 1.8 * r) / schritte, dv = du * st; o.push([1, mx + u * c - q * s, my + u * s + q * c, du * c - dv * s, du * s + dv * c, b]); } } };
  const w = z() * Math.PI; if (frei) { for (const [a, b, r] of k.slice(0, 8)) if (r > gr * 0.7) bahn(a, b, r, w); } else { bahn(x, y, R * 1.05, w); if (o.length < TEILE * 0.55) bahn(x, y, R * 1.05, w + Math.PI / 2 + um(0.3)); }
  for (let i = 0, m = klemm(Math.round(raum / gr / gr / 9), 1, 9); i < m; i++) o.push([2, ...ort(0.8), gr * (0.6 + 0.5 * z()), (z() < 0.5 ? -1 : 1) * (1.2 + 1.6 * z())]);
  return o;
}
/** Platz des Rezepts in einem Guss oder −1 */
export const rezeptIn = (el) => (el?.t === 'a' ? el.ops.findIndex((o) => o[0] === 7) : -1);
/** Mischfarbe einer Füllung, etwa für die Gebietssuche */
export const gussMittel = ({ art, farben: F }) => { if (art === 'voll') return F[0]; const s = [0, 0, 0]; for (const f of F) hexToRgb(f).forEach((v, i) => { s[i] += v / F.length; }); return rgbToHex(...s); };
/** Kreis [x, y, Radius] um alles, was das Rezept berühren kann */
export const gussKreis = ({ x, y, R, k }) => [x, y, 1.9 * (k ? Math.max(R, ...k.map((e) => Math.hypot(e[0] - x, e[1] - y) + e[2])) : R)];
/** Prüft ein gespeichertes Rezept. null: unbrauchbar */
export function reinGuss(q, isHex) {
  if (!q || typeof q !== 'object' || !Object.hasOwn(GUSSARTEN, q.art) || ![q.x, q.y, q.R, q.g].every((v) => Number.isFinite(v) && Math.abs(v) < 1e7) || !(q.R > 0) || !(q.g > 0)) return null; const farben = (Array.isArray(q.farben) ? q.farben : []).filter(isHex).slice(0, 8); if (!farben.length) return null;
  const k = Array.isArray(q.k) ? q.k.slice(0, KREISE).filter((e) => Array.isArray(e) && e.length === 3 && e.every((v) => Number.isFinite(v) && Math.abs(v) < 1e7) && e[2] > 0).map((e) => e.slice()) : null;
  return { art: q.art, x: q.x, y: q.y, R: q.R, farben, g: q.g, nr: Number.isInteger(q.nr) ? klemm(q.nr, 0, 1e6) : 0, ...(k?.length && { k }) };
}
