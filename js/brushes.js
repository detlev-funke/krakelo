// Stift- und Pinseltypen. Jeder Pinsel erzeugt aus einer Kurve Polygone (auflösungsunabhängig).
import { clamp, rng } from './geom.js';

const ANG = -Math.PI / 4.2;
/** w(p, dx, dy): Strichbreite relativ zur Größe */
export const BRUSHES = [
  { id: 'kuli', name: 'Kugelschreiber', kind: 'fill', max: 1.1, size: 2.5, w: (p) => 0.75 + 0.35 * p },
  { id: 'fine', name: 'Fineliner', kind: 'fill', max: 1, size: 3, flat: true, w: () => 1 },
  { id: 'feder', name: 'Füller', kind: 'fill', max: 1.5, size: 4, w: (p) => 0.28 + 1.15 * p },
  { id: 'tusche', name: 'Tuschepinsel', kind: 'fill', max: 2.1, size: 9, taper: true, w: (p) => 0.05 + 2 * p ** 1.4 },
  { id: 'kalli', name: 'Kalligrafie', kind: 'fill', max: 1.3, size: 10, w: (p, dx, dy) => (0.13 + 0.9 * Math.abs(dx * Math.sin(ANG) - dy * Math.cos(ANG))) * (0.8 + 0.4 * p) },
  { id: 'blei', name: 'Bleistift', kind: 'grain', grain: 0.36, max: 1.3, size: 3, alpha: 0.85, w: (p) => 0.55 + 0.75 * p },
  { id: 'kreide', name: 'Kreide', kind: 'grain', grain: 0.46, max: 1.3, size: 14, alpha: 0.95, w: (p) => 0.8 + 0.4 * p },
  { id: 'marker', name: 'Filzstift', kind: 'fill', max: 1.05, size: 9, alpha: 0.9, comp: 'multiply', w: (p) => 0.95 + 0.1 * p },
  { id: 'text', name: 'Textmarker', kind: 'fill', max: 1, size: 20, alpha: 0.42, comp: 'multiply', flat: true, w: () => 1 },
  { id: 'aqua', name: 'Aquarell', kind: 'wash', max: 1.9, size: 34, comp: 'multiply', w: (p) => 0.45 + 1.0 * p },
  { id: 'spray', name: 'Airbrush', kind: 'spray', max: 2.2, size: 40, w: (p) => 0.7 + 0.8 * p },
  { id: 'perlen', name: 'Perlenkette', kind: 'stamp', max: 1.3, size: 9, w: (p) => 0.6 + 0.7 * p },
  { id: 'ranke', name: 'Blätterranke', kind: 'stamp', max: 5.2, size: 6, w: (p) => 0.6 + 0.6 * p },
];
const MAP = new Map(BRUSHES.map((b) => [b.id, b]));
export const brushOf = (id) => MAP.get(id) || BRUSHES[0];

/**
 * Band um abgetastete Punkte. Enge Kurven werden in Teilstücke mit runden Kappen zerlegt,
 * damit nie Löcher durch negative Umlaufrichtung entstehen.
 */
export function ribbon(run, hwL, hwR, tol, out) {
  const n = run.length / 3;
  const cap = (poly, x, y, dx, dy, r, back) => {
    const m = clamp(Math.ceil(Math.PI / Math.acos(clamp(1 - tol / Math.max(r, tol * 1.01), -1, 1)) / 1.5), 3, 48);
    const a0 = Math.atan2(dy, dx) + (back ? Math.PI / 2 : -Math.PI / 2);
    for (let i = 1; i < m; i++) { const a = a0 + (Math.PI * i) / m; poly.push(x + Math.cos(a) * r, y + Math.sin(a) * r); }
  };
  if (n === 1 || (n === 2 && run[0] === run[3] && run[1] === run[4])) {
    const r = Math.max(hwL(0, 1, 0), hwR(0, 1, 0)), p = [];
    cap(p, run[0], run[1], 1, 0, r, false); p.push(run[0], run[1] + r); cap(p, run[0], run[1], 1, 0, r, true); p.push(run[0], run[1] - r);
    out.push(p); return;
  }
  const X = [], Y = [], L = [], R = [], DX = [], DY = [];
  for (let i = 0; i < n; i++) {
    const x = run[i * 3], y = run[i * 3 + 1], k = X.length;
    if (k && Math.hypot(x - X[k - 1], y - Y[k - 1]) < tol * 0.02) continue;
    if (k) { const l = Math.hypot(x - X[k - 1], y - Y[k - 1]); DX[k - 1] = (x - X[k - 1]) / l; DY[k - 1] = (y - Y[k - 1]) / l; }
    X.push(x); Y.push(y); L.push(i); R.push(0);
  }
  const m = X.length;
  if (m === 1) { ribbon([X[0], Y[0], run[2]], hwL, hwR, tol, out); return; }
  for (let i = 0; i < m; i++) {
    const dx = DX[Math.min(i, m - 2)], dy = DY[Math.min(i, m - 2)], src = L[i];
    L[i] = hwL(src, dx, dy); R[i] = hwR(src, dx, dy);
  }
  let left, right, start;
  // Normale (dy,-dx) = links in Bildschirmkoordinaten
  const begin = (i, nx, ny) => { left = [X[i] + nx * L[i], Y[i] + ny * L[i]]; right = [X[i] - nx * R[i], Y[i] - ny * R[i]]; start = i; };
  const end = (i, d) => {
    const poly = left;
    cap(poly, X[i], Y[i], DX[d], DY[d], (L[i] + R[i]) / 2, false);
    for (let k = right.length - 2; k >= 0; k -= 2) poly.push(right[k], right[k + 1]);
    cap(poly, X[start], Y[start], DX[start], DY[start], (L[start] + R[start]) / 2, true);
    out.push(poly);
  };
  begin(0, DY[0], -DX[0]);
  for (let i = 1; i < m; i++) {
    const d = i - 1, last = i === m - 1;
    let nx = DY[d], ny = -DX[d], brk = false;
    if (!last) {
      const cos = DX[d] * DX[i] + DY[d] * DY[i];
      if (cos < 0.6) brk = true;
      else { nx = DY[d] + DY[i]; ny = -DX[d] - DX[i]; const q = Math.hypot(nx, ny); nx /= q; ny /= q; }
    }
    const lx = X[i] + nx * L[i], ly = Y[i] + ny * L[i], rx = X[i] - nx * R[i], ry = Y[i] - ny * R[i];
    const e = left.length, f = right.length;
    const okL = (lx - left[e - 2]) * DX[d] + (ly - left[e - 1]) * DY[d] >= 0;
    const okR = (rx - right[f - 2]) * DX[d] + (ry - right[f - 1]) * DY[d] >= 0;
    if (!okL || !okR) {
      // Innenseite läuft rückwärts: Stück beenden und dieses Segment einzeln als Viereck setzen
      if (start !== d) { end(d, d - 1); }
      begin(d, DY[d], -DX[d]);
      nx = DY[d]; ny = -DX[d]; brk = !last;
      left.push(X[i] + nx * L[i], Y[i] + ny * L[i]); right.push(X[i] - nx * R[i], Y[i] - ny * R[i]);
    } else { left.push(lx, ly); right.push(rx, ry); }
    if (last) end(i, d);
    else if (brk) { end(i, d); begin(i, DY[i], -DX[i]); }
  }
}

/** Weiches 1D-Rauschen für Aquarellränder */
export function noise1(seed) {
  const r = rng(seed), v = Array.from({ length: 256 }, r);
  return (x) => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return (v[i & 255] * (1 - u) + v[(i + 1) & 255] * u) * 2 - 1; };
}
export function widthFn(brush, size, run) {
  const h = size / 2;
  return (i, dx, dy) => h * brush.w(run[i * 3 + 2], dx, dy);
}
/** Polygone für einen Strich aus abgetasteten Läufen */
export function strokePolys(brush, size, runs, tol) {
  const out = [];
  for (const run of runs) {
    if (brush.kind === 'stamp') stampPolys(brush, size, run, tol, out);
    else { const f = widthFn(brush, size, run); ribbon(run, f, f, tol, out); }
  }
  return out;
}
/** Unregelmäßiges Band (Aquarell-Lasuren): amp = Ausfransung, k = Lage */
export function washPolys(brush, size, runs, tol, seed, amp, grow) {
  const out = [], a = noise1(seed), b = noise1(seed + 77);
  for (const run of runs) {
    const f = widthFn(brush, size, run), s = [0];
    for (let i = 3; i < run.length; i += 3) s.push(s[s.length - 1] + Math.hypot(run[i] - run[i - 3], run[i + 1] - run[i - 2]));
    const q = 1 / (size * 0.38), nz = (N, o) => (i, dx, dy) => {
      const x = s[i] * q; return f(i, dx, dy) * Math.max(0.1, grow + amp * (0.6 * N(x + o) + 0.3 * N(x * 2.7 + o + 9) + 0.18 * N(x * 6.1 + o)));
    };
    ribbon(run, nz(a, 0), nz(b, 40), tol, out);
  }
  return out;
}
/** Punkte in gleichem Abstand entlang eines Laufs */
export function stations(run, stepOf) {
  const o = []; let need = 0;
  for (let i = 3; i < run.length; i += 3) {
    const x = run[i - 3], y = run[i - 2], dx = run[i] - x, dy = run[i + 1] - y, l = Math.hypot(dx, dy);
    if (!l) continue;
    let at = need;
    while (at <= l) {
      const p = run[i - 1] + (run[i + 2] - run[i - 1]) * (at / l);
      o.push([x + (dx * at) / l, y + (dy * at) / l, p, dx / l, dy / l]);
      at += Math.max(stepOf(p), 0.05);
      if (o.length > 6000) return o;
    }
    need = at - l;
  }
  if (!o.length) o.push([run[0], run[1], run[2], 1, 0]);
  return o;
}
const circle = (x, y, r, tol) => {
  const n = clamp(Math.ceil(Math.PI / Math.sqrt((2 * tol) / Math.max(r, tol))), 8, 48), p = [];
  for (let i = 0; i < n; i++) p.push(x + r * Math.cos((i / n) * 2 * Math.PI), y + r * Math.sin((i / n) * 2 * Math.PI));
  return p;
};
/** Umlaufrichtung umkehren, damit sich Überlappungen nicht aufheben */
const flip = (q) => { const o = []; for (let i = q.length - 2; i >= 0; i -= 2) o.push(q[i], q[i + 1]); return o; };
const turn = (q) => { let a = 0; for (let i = 0, j = q.length - 2; i < q.length; j = i, i += 2) a += q[j] * q[i + 1] - q[i] * q[j + 1]; return a; };
function stampPolys(brush, size, run, tol, out) {
  if (brush.id === 'perlen') {
    stations(run, (p) => size * brush.w(p) * 1.18).forEach(([x, y, p], i) => out.push(circle(x, y, (size / 2) * brush.w(p) * (i % 4 === 3 ? 0.62 : 1), tol)));
    return;
  }
  const f = (i) => (size / 2) * 0.45 * brush.w(run[i * 3 + 2]);
  ribbon(run, f, f, tol, out);
  stations(run, () => size * 2.1).forEach(([x, y, p, dx, dy], i) => {
    const s = i % 2 ? 1 : -1, l = size * 2.4 * brush.w(p), a = Math.atan2(dy, dx) + s * 0.85, c = Math.cos(a), t = Math.sin(a), q = [];
    const m = 9;
    for (let k = 0; k <= m; k++) { const u = k / m, w = Math.sin(Math.PI * u ** 0.8) * l * 0.24; q.push(x + c * u * l - t * w, y + t * u * l + c * w); }
    for (let k = m - 1; k > 0; k--) { const u = k / m, w = -Math.sin(Math.PI * u ** 0.8) * l * 0.2; q.push(x + c * u * l - t * w, y + t * u * l + c * w); }
    out.push(turn(q) < 0 ? flip(q) : q);
    if (i % 5 === 4) out.push(circle(x - t * s * size * 1.1, y + c * s * size * 1.1, size * 0.42, tol));
  });
}
