// Geschlossene Umrisse als Vielecke und Raster: für Aquarell und Acryl, die eine Fläche füllen. Läuft auch in den Rechen-Threads.
import { emptyBox, addPt, clamp } from './geom.js';

const merk = new WeakMap();
/** Umrisse {c: Punkt, dann je Kurve 6 Zahlen} als Vielecke [x, y, …], auf etwa ein Tausendstel ihrer Größe genau. {r: Vielecke, b: Rahmen} */
export function ringe(subs) {
  let o = merk.get(subs); if (o) return o; const g = emptyBox(), b = emptyBox(); for (const { c } of subs) for (let i = 0; i < c.length; i += 2) addPt(g, c[i], c[i + 1]); const fein = Math.max(g[2] - g[0], g[3] - g[1]) / 1500 || 1;
  const r = subs.map(({ c }) => {
    const p = [c[0], c[1]]; for (let i = 2; i + 5 < c.length; i += 6) {
      const x = c[i - 2], y = c[i - 1], [a, d, e, f, X, Y] = [c[i], c[i + 1], c[i + 2], c[i + 3], c[i + 4], c[i + 5]], krumm = Math.max(Math.hypot(x - 2 * a + e, y - 2 * d + f), Math.hypot(a - 2 * e + X, d - 2 * f + Y)), n = clamp(Math.ceil(Math.sqrt((0.75 * krumm) / fein)), 1, 60);
      for (let k = 1; k <= n; k++) { const t = k / n, u = 1 - t, A = u * u * u, B = 3 * u * u * t, C = 3 * u * t * t, D = t * t * t; p.push(A * x + B * a + C * e + D * X, A * y + B * d + C * f + D * Y); }
    } return p;
  }); for (const p of r) for (let i = 0; i < p.length; i += 2) addPt(b, p[i], p[i + 1]); merk.set(subs, (o = { r, b })); return o;
}
/** Liegt der Punkt im Umriss? Gerade oft umschlossen ist ein Loch */
export function drin(subs, x, y) {
  const { r, b } = ringe(subs); if (x < b[0] || y < b[1] || x > b[2] || y > b[3]) return false; let i = false;
  for (const p of r) for (let k = 0, j = p.length - 2; k < p.length; j = k, k += 2) if (p[k + 1] > y !== p[j + 1] > y && x < ((p[j] - p[k]) * (y - p[k + 1])) / (p[j + 1] - p[k + 1]) + p[k]) i = !i; return i;
}
/** Raster aus nx × ny Zellen der Größe Z ab der Zelle (x0, y0): 1, wo die Zellmitte in den Vielecken liegt */
export function raster(r, x0, y0, nx, ny, Z) {
  const M = new Uint8Array(nx * ny), s = []; for (let y = 0; y < ny; y++) {
    const Y = (y + y0 + 0.5) * Z; s.length = 0; for (const p of r) for (let k = 0, j = p.length - 2; k < p.length; j = k, k += 2) if (p[k + 1] > Y !== p[j + 1] > Y) s.push(((p[j] - p[k]) * (Y - p[k + 1])) / (p[j + 1] - p[k + 1]) + p[k]);
    s.sort((a, b) => a - b); for (let k = 0; k + 1 < s.length; k += 2) { const a = Math.max(0, Math.ceil(s[k] / Z - x0 - 0.5)), e = Math.min(nx - 1, Math.floor(s[k + 1] / Z - x0 - 0.5)); for (let x = a; x <= e; x++) M[y * nx + x] = 1; }
  } return M;
}
/** Kreise, die den Umriss ungefähr ausfüllen, der größte zuerst: [[x, y, r], …]. Zusammen haben sie seine Fläche */
export function kreise(subs, hoechstens = 40) {
  const { r, b } = ringe(subs), Z = Math.max(b[2] - b[0], b[3] - b[1]) / 90, x0 = Math.floor(b[0] / Z) - 1, y0 = Math.floor(b[1] / Z) - 1, nx = Math.ceil(b[2] / Z) + 1 - x0, ny = Math.ceil(b[3] / Z) + 1 - y0; if (!(Z > 0)) return [];
  const M = raster(r, x0, y0, nx, ny, Z), innen = []; let zahl = 0; for (let i = 0; i < M.length; i++) if (M[i]) { zahl++; innen.push(i % nx, (i / nx) | 0); }
  // Abstand jeder Zelle zum Rand, danach zu jedem schon gelegten Kreis
  const rand = []; for (let i = 0; i < innen.length; i += 2) { const x = innen[i], y = innen[i + 1], j = y * nx + x; if (!M[j - 1] || !M[j + 1] || !M[j - nx] || !M[j + nx]) rand.push(x, y); }
  const D = new Float32Array(innen.length / 2); for (let i = 0; i < D.length; i++) { let d = Infinity; for (let k = 0; k < rand.length; k += 2) { const u = rand[k] - innen[2 * i], v = rand[k + 1] - innen[2 * i + 1], q = u * u + v * v; if (q < d) d = q; } D[i] = Math.sqrt(d) + 0.5; }
  const o = []; let summe = 0; while (o.length < hoechstens) { let g = 0; for (let i = 1; i < D.length; i++) if (D[i] > D[g]) g = i; const R = D[g]; if (!(R > 0.6) || (o.length && R < o[0][2] * 0.12)) break; const X = innen[2 * g], Y = innen[2 * g + 1]; o.push([X, Y, R]); summe += R * R; for (let i = 0; i < D.length; i++) D[i] = Math.min(D[i], Math.hypot(innen[2 * i] - X, innen[2 * i + 1] - Y) - R); }
  const f = Math.sqrt(zahl / Math.PI / (summe || 1)); return o.map(([x, y, R]) => [(x + x0 + 0.5) * Z, (y + y0 + 0.5) * Z, R * f * Z]);
}
