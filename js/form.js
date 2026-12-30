// Exakte Formen: Linie, Rechteck und Oval als Striche. fo nennt die Art, die Punkte p legen sie fest. So passen alle Stifte,
// Füllen und Radieren, die Kurve selbst entsteht aber aus der Form und nicht aus gezeichneten Punkten.
import { ellipseCurves, lineCurves } from './vectorize.js';
import { mul, apply, scaleOf } from './geom.js';

export const FORMEN = { linie: 'Linie', rect: 'Rechteck', oval: 'Oval', kreis: 'Kreis' };
const N = 64, spanne = (p, o) => { let a = Infinity, b = -Infinity; for (let i = o; i < p.length; i += 3) { a = Math.min(a, p[i]); b = Math.max(b, p[i]); } return [a, b]; };
/** Punkte einer Form zwischen zwei Ecken, d: Druck */
export function formPunkte(art, x0, y0, x1, y1, d = 0.5) {
  if (art === 'linie') return [x0, y0, d, x1, y1, d]; [x0, x1] = [Math.min(x0, x1), Math.max(x0, x1)]; [y0, y1] = [Math.min(y0, y1), Math.max(y0, y1)];
  if (art === 'rect') return [x0, y0, d, x1, y0, d, x1, y1, d, x0, y1, d, x0, y0, d];
  const o = [], cx = (x0 + x1) / 2, cy = (y0 + y1) / 2; for (let i = 0; i <= N; i++) { const a = ((i % N) / N) * 2 * Math.PI; o.push(cx + ((x1 - x0) / 2) * Math.cos(a), cy + ((y1 - y0) / 2) * Math.sin(a), d); } return o;
}
/** Gehören die Punkte zu dieser Art? Für fremde Dateien */
export const istForm = (art, p) => (art === 'linie' && p.length === 6) || (art === 'rect' && p.length === 15) || (art === 'oval' && p.length === (N + 1) * 3);
export function formGeo({ fo, p }) {
  let curves, closed = true; if (fo === 'linie') { curves = lineCurves([p[0], p[1], p[3], p[4]]); closed = false; }
  else if (fo === 'rect') curves = lineCurves([0, 3, 6, 9].flatMap((i) => [p[i], p[i + 1]]), 2, true);
  else { const [a, b] = spanne(p, 0), [c, d] = spanne(p, 1); curves = ellipseCurves((a + b) / 2, (c + d) / 2, (b - a) / 2, (d - c) / 2); }
  const n = curves.length / 8; return { curves, cum: Float64Array.from({ length: n + 1 }, (_, i) => i / n), press: new Float32Array(2).fill(p[2]), closed, shape: FORMEN[fo] };
}
/** Bei gedrückter Strg-Taste: waagerecht und senkrecht fangen am weitesten, sonst gilt die nächste 5°-Stufe. Der Zeiger bestimmt die Länge */
export function einrasten(dx, dy) {
  const g = (Math.atan2(dy, dx) * 180) / Math.PI, q = Math.round(g / 90) * 90, a = ((Math.abs(g - q) < 7.5 ? q : Math.round(g / 5) * 5) * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), l = dx * c + dy * s;
  return [Math.abs(c) < 1e-9 ? 0 : l * c, Math.abs(s) < 1e-9 ? 0 : l * s];
}
const starr = (M) => Math.abs(M[0] ** 2 + M[1] ** 2 - 1) < 1e-9 && Math.abs(M[2] ** 2 + M[3] ** 2 - 1) < 1e-9 && Math.abs(M[0] * M[2] + M[1] * M[3]) < 1e-9;
/** Element nach der Abbildung M. Eine einzelne Form behält dabei ihre Strichstärke: Es ändern sich ihre Maße, nicht der Maßstab */
export function bewegt(el, M) {
  const m = mul(M, el.m), e = { ...el, m }; if (!el.fo || starr(M) || el.rad || el.weg || el.fl) return e; const p = el.p, d = p[2];
  if (el.fo === 'linie') { const k = scaleOf(el.m), [x0, y0] = apply(m, p[0], p[1]), [x1, y1] = apply(m, p[3], p[4]); return k > 0 ? { ...e, m: [k, 0, 0, k, x0, y0], p: [0, 0, d, (x1 - x0) / k, (y1 - y0) / k, d] } : e; }
  const a = Math.hypot(m[0], m[1]), b = Math.hypot(m[2], m[3]), sx = a / Math.hypot(el.m[0], el.m[1]), sy = b / Math.hypot(el.m[2], el.m[3]);
  if (!(sx > 0 && sy > 0) || Math.abs(m[0] * m[2] + m[1] * m[3]) > 1e-6 * a * b) return e; // schräg verzerrt ist es kein Rechteck mehr
  return { ...e, m: [m[0] / sx, m[1] / sx, m[2] / sy, m[3] / sy, m[4], m[5]], p: p.map((v, i) => (i % 3 === 0 ? v * sx : i % 3 === 1 ? v * sy : v)) };
}
