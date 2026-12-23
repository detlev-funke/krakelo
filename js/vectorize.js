// Adaptive Vektorisierung: Rohpunkte -> (ecken-erhaltend) glätten -> Bézierkurven einpassen.
// Rohpunkte bleiben immer erhalten, Stufe und Glätte sind jederzeit nachträglich änderbar.
import { clamp, emptyBox, addPt, segDist } from './geom.js';

/** Stufen. "auto" misst Zittern und Größe des Strichs und wählt die Toleranz selbst. */
export const LEVELS = [
  { id: 'auto', name: 'Auto', hint: 'Passt sich Zittern und Größe des Strichs an' },
  { id: 0, name: 'Roh', hint: 'Exakt wie gezeichnet' },
  { id: 1, name: 'Fein', hint: 'Kurven mit allen Details' },
  { id: 2, name: 'Klar', hint: 'Ausgewogene Kurven' },
  { id: 3, name: 'Stark', hint: 'Wenige, ruhige Kurven' },
  { id: 4, name: 'Minimal', hint: 'So wenig Kurven wie möglich' },
  { id: 5, name: 'Form', hint: 'Erkennt Linie, Kreis, Rechteck, Vieleck' },
];
const TOL = [0, 0.45, 1.3, 3.2, 8, 8];

// ---------- Vorbereitung ----------
export function dedupe(p) {
  const o = [];
  for (let i = 0; i < p.length; i += 3) {
    const n = o.length;
    if (n && Math.hypot(p[i] - o[n - 3], p[i + 1] - o[n - 2]) < 0.05) { o[n - 1] = Math.max(o[n - 1], p[i + 2]); continue; }
    o.push(p[i], p[i + 1], p[i + 2]);
  }
  return o;
}
export function lengthOf(p, st = 3) {
  let l = 0;
  for (let i = st; i < p.length; i += st) l += Math.hypot(p[i] - p[i - st], p[i + 1] - p[i - st + 1]);
  return l;
}
export function resample(p, n) {
  const total = lengthOf(p), step = total / (n - 1), o = [p[0], p[1], p[2]];
  let need = step, i = 3, x = p[0], y = p[1], pr = p[2];
  while (i < p.length && o.length < (n - 1) * 3) {
    const d = Math.hypot(p[i] - x, p[i + 1] - y);
    if (d >= need && d > 0) {
      const t = need / d;
      x += (p[i] - x) * t; y += (p[i + 1] - y) * t; pr += (p[i + 2] - pr) * t;
      o.push(x, y, pr); need = step;
    } else { need -= d; x = p[i]; y = p[i + 1]; pr = p[i + 2]; i += 3; }
  }
  const e = p.length - 3;
  while (o.length < n * 3) o.push(p[e], p[e + 1], p[e + 2]);
  return o;
}

/** Ecken auf gleichmäßig abgetasteten Punkten: starke Richtungsänderung im Fenster w. */
function corners(p, w, minAngle) {
  const n = p.length / 3, out = [0], ang = new Float64Array(n);
  for (let i = w; i < n - w; i++) {
    const ax = p[i * 3] - p[(i - w) * 3], ay = p[i * 3 + 1] - p[(i - w) * 3 + 1];
    const bx = p[(i + w) * 3] - p[i * 3], by = p[(i + w) * 3 + 1] - p[i * 3 + 1];
    ang[i] = Math.abs(Math.atan2(ax * by - ay * bx, ax * bx + ay * by));
  }
  for (let i = w; i < n - w; i++) {
    if (ang[i] < minAngle) continue;
    let best = true;
    for (let j = Math.max(0, i - w); j <= Math.min(n - 1, i + w); j++) if (ang[j] > ang[i] || (ang[j] === ang[i] && j < i)) { best = false; break; }
    // Echte Ecke: die Drehung passiert fast vollständig in der Mitte, sonst ist es ein Bogen.
    const h = Math.max(1, w >> 1);
    const ax = p[i * 3] - p[(i - h) * 3], ay = p[i * 3 + 1] - p[(i - h) * 3 + 1];
    const bx = p[(i + h) * 3] - p[i * 3], by = p[(i + h) * 3 + 1] - p[i * 3 + 1];
    if (best && Math.abs(Math.atan2(ax * by - ay * bx, ax * bx + ay * by)) > ang[i] * 0.72) out.push(i);
  }
  out.push(n - 1);
  return out;
}

/** Gauß-Glättung eines Abschnitts mit festen Endpunkten (Punktspiegelung am Rand). */
function gauss(p, a, b, sigma, out) {
  const r = Math.min(Math.ceil(sigma * 2.5), (b - a) * 2);
  const k = [];
  for (let j = 0; j <= r; j++) k.push(Math.exp((-j * j) / (2 * sigma * sigma)));
  const at = (i, c) => {
    if (i < a) return 2 * p[a * 3 + c] - p[Math.min(b, 2 * a - i) * 3 + c];
    if (i > b) return 2 * p[b * 3 + c] - p[Math.max(a, 2 * b - i) * 3 + c];
    return p[i * 3 + c];
  };
  for (let i = a; i <= b; i++) {
    let x = 0, y = 0, w = 0;
    for (let j = -r; j <= r; j++) { const g = k[Math.abs(j)]; x += g * at(i + j, 0); y += g * at(i + j, 1); w += g; }
    out[i * 3] = x / w; out[i * 3 + 1] = y / w; out[i * 3 + 2] = p[i * 3 + 2];
  }
}

/** Mittlere hochfrequente Abweichung = Zittern in Bildschirmpixeln beim Zeichnen. */
export function jitter(p) {
  const n = p.length / 3;
  if (n < 5) return 0;
  let s = 0, c = 0;
  for (let i = 2; i < n - 2; i++) {
    const mx = (p[(i - 2) * 3] + p[(i - 1) * 3] + p[(i + 1) * 3] + p[(i + 2) * 3]) / 4;
    const my = (p[(i - 2) * 3 + 1] + p[(i - 1) * 3 + 1] + p[(i + 1) * 3 + 1] + p[(i + 2) * 3 + 1]) / 4;
    s += Math.hypot(p[i * 3] - mx, p[i * 3 + 1] - my); c++;
  }
  return s / c;
}

// ---------- Bézier-Einpassung (Schneider) ----------
const unit = (x, y) => { const l = Math.hypot(x, y) || 1; return [x / l, y / l]; };
function bez(c, o, t) {
  const u = 1 - t, a = u * u * u, b = 3 * u * u * t, d = 3 * u * t * t, e = t * t * t;
  return [a * c[o] + b * c[o + 2] + d * c[o + 4] + e * c[o + 6], a * c[o + 1] + b * c[o + 3] + d * c[o + 5] + e * c[o + 7]];
}
function tangent(P, i, dir, a, b) {
  let j = i, d = 0;
  while (j + dir >= a && j + dir <= b && d < 4) { d += Math.hypot(P[(j + dir) * 3] - P[j * 3], P[(j + dir) * 3 + 1] - P[j * 3 + 1]); j += dir; }
  return unit(P[j * 3] - P[i * 3], P[j * 3 + 1] - P[i * 3 + 1]);
}
function generate(P, a, b, u, t1, t2) {
  const x0 = P[a * 3], y0 = P[a * 3 + 1], x3 = P[b * 3], y3 = P[b * 3 + 1];
  let c00 = 0, c01 = 0, c11 = 0, r0 = 0, r1 = 0;
  for (let i = a; i <= b; i++) {
    const t = u[i - a], v = 1 - t, b0 = v * v * v, b1 = 3 * v * v * t, b2 = 3 * v * t * t, b3 = t * t * t;
    const ax = t1[0] * b1, ay = t1[1] * b1, bx = t2[0] * b2, by = t2[1] * b2;
    c00 += ax * ax + ay * ay; c01 += ax * bx + ay * by; c11 += bx * bx + by * by;
    const dx = P[i * 3] - (x0 * (b0 + b1) + x3 * (b2 + b3)), dy = P[i * 3 + 1] - (y0 * (b0 + b1) + y3 * (b2 + b3));
    r0 += ax * dx + ay * dy; r1 += bx * dx + by * dy;
  }
  const det = c00 * c11 - c01 * c01, seg = Math.hypot(x3 - x0, y3 - y0);
  let al = det ? (r0 * c11 - r1 * c01) / det : 0, ar = det ? (c00 * r1 - c01 * r0) / det : 0;
  if (!(al > 1e-6 * seg && ar > 1e-6 * seg) || al > seg * 30 || ar > seg * 30) al = ar = seg / 3;
  return [x0, y0, x0 + t1[0] * al, y0 + t1[1] * al, x3 + t2[0] * ar, y3 + t2[1] * ar, x3, y3];
}
function reparam(P, a, c, u) {
  const d = [], e = [];
  for (let k = 0; k < 3; k++) d.push(3 * (c[k * 2 + 2] - c[k * 2]), 3 * (c[k * 2 + 3] - c[k * 2 + 1]));
  for (let k = 0; k < 2; k++) e.push(2 * (d[k * 2 + 2] - d[k * 2]), 2 * (d[k * 2 + 3] - d[k * 2 + 1]));
  return u.map((t, i) => {
    const v = 1 - t, q = bez(c, 0, t);
    const x1 = v * v * d[0] + 2 * v * t * d[2] + t * t * d[4], y1 = v * v * d[1] + 2 * v * t * d[3] + t * t * d[5];
    const x2 = v * e[0] + t * e[2], y2 = v * e[1] + t * e[3];
    const dx = q[0] - P[(a + i) * 3], dy = q[1] - P[(a + i) * 3 + 1];
    const den = x1 * x1 + y1 * y1 + dx * x2 + dy * y2;
    return den ? clamp(t - (dx * x1 + dy * y1) / den, 0, 1) : t;
  });
}
function fitCubic(P, a, b, t1, t2, tol2, out, depth) {
  if (b - a < 2) {
    const x0 = P[a * 3], y0 = P[a * 3 + 1], x3 = P[b * 3], y3 = P[b * 3 + 1];
    out.push(x0, y0, x0 + (x3 - x0) / 3, y0 + (y3 - y0) / 3, x3 - (x3 - x0) / 3, y3 - (y3 - y0) / 3, x3, y3);
    return;
  }
  let u = [0];
  for (let i = a + 1; i <= b; i++) u.push(u[i - a - 1] + Math.hypot(P[i * 3] - P[i * 3 - 3], P[i * 3 + 1] - P[i * 3 - 2]));
  const L = u[u.length - 1] || 1;
  u = u.map((v) => v / L);
  let split = (a + b) >> 1;
  for (let it = 0; it < 5; it++) {
    const c = generate(P, a, b, u, t1, t2);
    let max = 0;
    for (let i = a + 1; i < b; i++) {
      const q = bez(c, 0, u[i - a]), e = (q[0] - P[i * 3]) ** 2 + (q[1] - P[i * 3 + 1]) ** 2;
      if (e > max) { max = e; split = i; }
    }
    if (max <= tol2) { for (const v of c) out.push(v); return; }
    if (max > tol2 * 24 || depth > 24) break;
    u = reparam(P, a, c, u);
  }
  split = clamp(split, a + 1, b - 1);
  const f = tangent(P, split, 1, a, b), g = tangent(P, split, -1, a, b);
  let tc = unit(g[0] - f[0], g[1] - f[1]);
  if (g[0] === f[0] && g[1] === f[1]) tc = [-f[1], f[0]];
  fitCubic(P, a, split, t1, tc, tol2, out, depth + 1);
  fitCubic(P, split, b, [-tc[0], -tc[1]], t2, tol2, out, depth + 1);
}
/** Passt Kurven an Punkte (x,y,p) zwischen den Eckindizes an. Ergebnis: je 8 Zahlen pro Kurve. */
export function fitCurves(P, cs, tol) {
  const out = [];
  for (let k = 0; k + 1 < cs.length; k++) {
    const a = cs[k], b = cs[k + 1];
    if (b <= a) continue;
    fitCubic(P, a, b, tangent(P, a, 1, a, b), tangent(P, b, -1, a, b), tol * tol, out, 0);
  }
  return out;
}
export const lineCurves = (pts, st = 2, closed = false) => {
  const o = [], n = pts.length / st;
  for (let i = 0; i + 1 < n + (closed ? 1 : 0); i++) {
    const j = (i + 1) % n, x = pts[i * st], y = pts[i * st + 1], X = pts[j * st], Y = pts[j * st + 1];
    o.push(x, y, x + (X - x) / 3, y + (Y - y) / 3, X - (X - x) / 3, Y - (Y - y) / 3, X, Y);
  }
  return o;
};

/** Ramer-Douglas-Peucker auf flachem Array. */
export function rdp(p, tol, st = 2) {
  const n = p.length / st;
  if (n < 3) return p.slice();
  const keep = new Uint8Array(n); keep[0] = keep[n - 1] = 1;
  const stack = [[0, n - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    let m = 0, k = -1;
    for (let i = a + 1; i < b; i++) {
      const d = segDist(p[i * st], p[i * st + 1], p[a * st], p[a * st + 1], p[b * st], p[b * st + 1]);
      if (d > m) { m = d; k = i; }
    }
    if (m > tol) { keep[k] = 1; stack.push([a, k], [k, b]); }
  }
  const o = [];
  for (let i = 0; i < n; i++) if (keep[i]) for (let c = 0; c < st; c++) o.push(p[i * st + c]);
  return o;
}

// ---------- Formerkennung ----------
export function ellipseCurves(cx, cy, rx, ry, rot = 0, start = 0) {
  const k = 0.5522847498, o = [], c = Math.cos(rot), s = Math.sin(rot);
  const T = (x, y) => [cx + x * rx * c - y * ry * s, cy + x * rx * s + y * ry * c];
  for (let i = 0; i < 4; i++) {
    const a = start + (i * Math.PI) / 2, b = a + Math.PI / 2;
    const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
    o.push(...T(ca, sa), ...T(ca - k * sa, sa + k * ca), ...T(cb + k * sb, sb - k * cb), ...T(cb, sb));
  }
  return o;
}
/** Erkennt eine Grundform. Liefert {name, curves, closed, pts} oder null. */
export function recognizeShape(raw) {
  const p0 = dedupe(raw);
  if (p0.length < 6) return null;
  const len = lengthOf(p0), n = 96, p = resample(p0, n);
  const box = emptyBox();
  for (let i = 0; i < p.length; i += 3) addPt(box, p[i], p[i + 1]);
  const size = Math.hypot(box[2] - box[0], box[3] - box[1]), e = p.length - 3;
  if (size < 6) return null;
  const gap = Math.hypot(p[e] - p[0], p[e + 1] - p[1]);
  let dev = 0;
  for (let i = 0; i < p.length; i += 3) dev = Math.max(dev, segDist(p[i], p[i + 1], p[0], p[1], p[e], p[e + 1]));
  if (gap > len * 0.9 && dev < gap * 0.07) {
    let a = Math.atan2(p[e + 1] - p[1], p[e] - p[0]);
    const q = Math.round(a / (Math.PI / 12)) * (Math.PI / 12);
    if (Math.abs(a - q) < 0.045) a = q;
    const pts = [p[0], p[1], p[0] + Math.cos(a) * gap, p[1] + Math.sin(a) * gap];
    return { name: 'Linie', curves: lineCurves(pts), closed: false, pts };
  }
  const closed = gap < size * 0.22 && len > size * 1.6;
  if (closed) {
    // Ellipse über Hauptachsen
    let mx = 0, my = 0;
    for (let i = 0; i < p.length; i += 3) { mx += p[i]; my += p[i + 1]; }
    mx /= n; my /= n;
    let xx = 0, yy = 0, xy = 0;
    for (let i = 0; i < p.length; i += 3) { const x = p[i] - mx, y = p[i + 1] - my; xx += x * x; yy += y * y; xy += x * y; }
    const rot = 0.5 * Math.atan2(2 * xy, xx - yy);
    const ext = (r) => {
      const c = Math.cos(r), s = Math.sin(r), b = emptyBox();
      for (let i = 0; i < p.length; i += 3) addPt(b, p[i] * c + p[i + 1] * s, -p[i] * s + p[i + 1] * c);
      const ux = (b[0] + b[2]) / 2, uy = (b[1] + b[3]) / 2;
      return { rx: (b[2] - b[0]) / 2, ry: (b[3] - b[1]) / 2, cx: ux * c - uy * s, cy: ux * s + uy * c, r };
    };
    const err = (g) => {
      const c = Math.cos(g.r), s = Math.sin(g.r); let m = 0;
      for (let i = 0; i < p.length; i += 3) {
        const x = p[i] - g.cx, y = p[i + 1] - g.cy;
        m += Math.abs(Math.hypot((x * c + y * s) / g.rx, (-x * s + y * c) / g.ry) - 1);
      }
      return m / n;
    };
    let g = ext(rot); const g0 = ext(0);
    if (err(g0) < err(g) * 1.15) g = g0;
    const ee = err(g);
    const poly = polygonCorners(p, size);
    if (ee < 0.105 && !(poly.length === 8 && poly.fit < ee * 0.6 && ee > 0.05)) {
      const m = (g.rx + g.ry) / 2;
      if (Math.abs(g.rx - g.ry) < m * 0.14) g.rx = g.ry = m;
      const start = Math.atan2(p[1] - g.cy, p[0] - g.cx) - g.r;
      return { name: g.rx === g.ry ? 'Kreis' : 'Ellipse', curves: ellipseCurves(g.cx, g.cy, g.rx, g.ry, g.r, start), closed: true };
    }
    if (poly.length === 8) {
      const r = squareUp(poly);
      return { name: r ? 'Rechteck' : 'Viereck', curves: lineCurves(r || poly, 2, true), closed: true, pts: r || poly };
    }
    if (poly.length >= 6 && poly.length <= 24 && poly.fit < 0.06)
      return { name: poly.length === 6 ? 'Dreieck' : 'Vieleck', curves: lineCurves(poly, 2, true), closed: true, pts: poly };
    return null;
  }
  const open = rdp(p, size * 0.06, 3), pts = [];
  for (let i = 0; i < open.length; i += 3) pts.push(open[i], open[i + 1]);
  if (pts.length <= 12) {
    let worst = 0;
    for (let i = 0; i < p.length; i += 3) {
      let d = Infinity;
      for (let j = 0; j + 3 < pts.length; j += 2) d = Math.min(d, segDist(p[i], p[i + 1], pts[j], pts[j + 1], pts[j + 2], pts[j + 3]));
      worst += d;
    }
    if (worst / n < size * 0.013) return { name: 'Linienzug', curves: lineCurves(pts), closed: false, pts };
  }
  return null;
}
function polygonCorners(p, size) {
  // Startpunkt auf die entfernteste Stelle vom Schwerpunkt legen, dann vereinfachen.
  const n = p.length / 3; let mx = 0, my = 0;
  for (let i = 0; i < n; i++) { mx += p[i * 3]; my += p[i * 3 + 1]; }
  mx /= n; my /= n;
  let far = 0, fd = -1;
  for (let i = 0; i < n; i++) { const d = Math.hypot(p[i * 3] - mx, p[i * 3 + 1] - my); if (d > fd) { fd = d; far = i; } }
  const q = [];
  for (let i = 0; i <= n; i++) { const j = ((far + i) % n) * 3; q.push(p[j], p[j + 1]); }
  const r = rdp(q, size * 0.075);
  r.length -= 2;
  // Fast gerade Ecken entfernen
  for (let i = 0; i < r.length && r.length > 6;) {
    const m = r.length, a = (i - 2 + m) % m, b = (i + 2) % m;
    const x1 = r[i] - r[a], y1 = r[i + 1] - r[a + 1], x2 = r[b] - r[i], y2 = r[b + 1] - r[i + 1];
    if (Math.abs(Math.atan2(x1 * y2 - y1 * x2, x1 * x2 + y1 * y2)) < 0.42) r.splice(i, 2); else i += 2;
  }
  let s = 0;
  for (let i = 0; i < n; i++) {
    let d = Infinity;
    for (let j = 0; j < r.length; j += 2) { const k = (j + 2) % r.length; d = Math.min(d, segDist(p[i * 3], p[i * 3 + 1], r[j], r[j + 1], r[k], r[k + 1])); }
    s += d;
  }
  r.fit = s / n / (size / 2);
  return r;
}
function squareUp(q) {
  const v = []; let rot = 0, w = 0;
  for (let i = 0; i < 4; i++) {
    const j = ((i + 1) % 4) * 2, dx = q[j] - q[i * 2], dy = q[j + 1] - q[i * 2 + 1];
    v.push([dx, dy]);
  }
  for (let i = 0; i < 4; i++) {
    const a = v[i], b = v[(i + 1) % 4];
    const c = Math.abs(a[0] * b[0] + a[1] * b[1]) / (Math.hypot(...a) * Math.hypot(...b));
    if (c > 0.3) return null;
  }
  const base = Math.atan2(v[0][1], v[0][0]);
  for (let i = 0; i < 4; i++) {
    let d = Math.atan2(v[i][1], v[i][0]) - base;
    d -= Math.round(d / (Math.PI / 2)) * (Math.PI / 2);
    const l = Math.hypot(...v[i]); rot += d * l; w += l;
  }
  rot = base + rot / w;
  const sn = Math.round(rot / (Math.PI / 2)) * (Math.PI / 2);
  if (Math.abs(rot - sn) < 0.13) rot = sn;
  const c = Math.cos(rot), s = Math.sin(rot), xs = [], ys = [];
  for (let i = 0; i < 4; i++) { xs.push(q[i * 2] * c + q[i * 2 + 1] * s); ys.push(-q[i * 2] * s + q[i * 2 + 1] * c); }
  xs.sort((a, b) => a - b); ys.sort((a, b) => a - b);
  const x0 = (xs[0] + xs[1]) / 2, x1 = (xs[2] + xs[3]) / 2, y0 = (ys[0] + ys[1]) / 2, y1 = (ys[2] + ys[3]) / 2;
  return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].flatMap(([x, y]) => [x * c - y * s, x * s + y * c]);
}

// ---------- Gesamtablauf ----------
/** Druckverlauf in gleichen Wegabständen; lange Striche bekommen mehr Stützstellen, sonst verwischt ihr Druck. */
function pressureTable(p, len) {
  const PN = clamp(Math.ceil(len / 5), 128, 2048), r = resample(p, PN), t = new Float32Array(PN);
  for (let i = 0; i < PN; i++) {
    let s = 0, w = 0;
    for (let j = -3; j <= 3; j++) { const k = clamp(i + j, 0, PN - 1), g = 4 - Math.abs(j); s += r[k * 3 + 2] * g; w += g; }
    t[i] = s / w;
  }
  return t;
}
function finish(curves, press, extra) {
  const n = curves.length / 8, cum = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) {
    let l = 0, x = curves[i * 8], y = curves[i * 8 + 1];
    for (let k = 1; k <= 8; k++) { const q = bez(curves, i * 8, k / 8); l += Math.hypot(q[0] - x, q[1] - y); x = q[0]; y = q[1]; }
    cum[i + 1] = cum[i] + l;
  }
  return { curves, cum, press, closed: false, ...extra };
}
/**
 * Rohpunkte (x,y,druck,…) -> Kurvengeometrie.
 * level: 'auto'|0..5, smooth: 0..1. Einheiten sind Bildschirmpixel zum Zeichenzeitpunkt,
 * dadurch passt sich die Toleranz automatisch an die Zoomstufe an.
 */
export function vectorize(raw, level = 'auto', smooth = 0.35) {
  let p = dedupe(raw);
  if (p.length < 6) {
    const x = p[0] || 0, y = p[1] || 0;
    return finish([x, y, x, y, x, y, x, y], new Float32Array(2).fill(p[2] ?? 0.5), { dot: true });
  }
  const len = lengthOf(p), press = pressureTable(p, len);
  if (level === 0 && smooth <= 0.001) return finish(lineCurves(p, 3), press);
  if (level === 5) {
    const s = recognizeShape(p);
    if (s) return finish(s.curves, press, { closed: s.closed, shape: s.name });
  }
  const box = emptyBox();
  for (let i = 0; i < p.length; i += 3) addPt(box, p[i], p[i + 1]);
  const ext = Math.hypot(box[2] - box[0], box[3] - box[1]);
  let tol;
  if (level === 'auto') {
    // Zittern hoch -> toleranter; kleine Schrift -> strenger.
    const j = jitter(p);
    tol = clamp(0.35 + j * 1.1, 0.35, 4) * clamp(ext / 90, 0.45, 1.6);
  } else tol = Math.min(TOL[level], Math.max(0.3, ext * 0.09));
  tol *= 0.6 + smooth * 1.4;
  const step = clamp(len / 1600, 1.5, 1e9), n = Math.max(4, Math.min(2400, Math.ceil(len / step) + 1));
  const q = resample(p, n);
  const lv = level === 'auto' ? 2 : level;
  const w = clamp(Math.round((5 + smooth * 6) / step), 2, 12);
  const cs = corners(q, w, 0.95 + smooth * 0.75);
  const sigma = (smooth * smooth * 22 + smooth * 3) * (0.35 + lv * 0.3) / step;
  let s = q;
  if (sigma > 0.25) {
    s = q.slice();
    for (let k = 0; k + 1 < cs.length; k++) {
      const m = cs[k + 1] - cs[k];
      if (m > 1) gauss(q, cs[k], cs[k + 1], Math.min(sigma, m / 5 + 0.3), s);
    }
  }
  if (level === 0) return finish(lineCurves(s, 3), press);
  return finish(fitCurves(s, cs, tol), press);
}

/**
 * Tastet Kurven mit Toleranz ab. Ergebnis: Läufe [x,y,druck,…]; ist rect gegeben,
 * wird nur der sichtbare Teil fein abgetastet (für beliebig tiefen Zoom).
 * band(druckMin, druckMax, …Kontrollpunkte) nennt die halben Breiten beider Seiten [min,max,min,max]:
 * dann wird nur dort verfeinert, wo ein Rand durchs Sichtfeld läuft. fill behält Verborgenes grob bei.
 */
export function sample(g, tol, rect = null, maxLen = Infinity, band = null, fill = false) {
  const runs = [], { curves, cum, press } = g, total = cum[cum.length - 1] || 1, last = press.length - 1;
  let run = null;
  const pr = (f) => { const v = clamp(f, 0, 1) * last, i = Math.min(last - 1, v | 0); return press[i] + (press[i + 1] - press[i]) * (v - i); };
  const emit = (x, y, f) => { if (!run) runs.push((run = [])); run.push(x, y, pr(f)); };
  const rec = (x0, y0, x1, y1, x2, y2, x3, y3, f0, f1, d) => {
    let ends = false;
    if (rect) {
      const bx0 = Math.min(x0, x1, x2, x3), bx1 = Math.max(x0, x1, x2, x3), by0 = Math.min(y0, y1, y2, y3), by1 = Math.max(y0, y1, y2, y3);
      const ox = Math.max(0, bx0 - rect[2], rect[0] - bx1), oy = Math.max(0, by0 - rect[3], rect[1] - by1);
      if (!band) { if (ox || oy) { if (fill) ends = true; else { run = null; return; } } } else {
        let lo = pr(f0), hi = pr(f1); if (lo > hi) [lo, hi] = [hi, lo];
        for (let i = Math.ceil(clamp(f0, 0, 1) * last); i <= f1 * last && i <= last; i++) { if (press[i] < lo) lo = press[i]; if (press[i] > hi) hi = press[i]; }
        const near = Math.hypot(ox, oy), size = Math.hypot(bx1 - bx0, by1 - by0), b = band(lo, hi, x0, y0, x1, y1, x2, y2, x3, y3);
        if (near > Math.max(b[1], b[3])) { run = null; return; }
        const far = Math.hypot(Math.max(bx1 - rect[0], rect[2] - bx0), Math.max(by1 - rect[1], rect[3] - by0)) + size;
        ends = !((b[0] <= far && b[1] >= near - size) || (b[2] <= far && b[3] >= near - size));
      }
    }
    const dd = Math.max(Math.hypot(x0 - 2 * x1 + x2, y0 - 2 * y1 + y2), Math.hypot(x1 - 2 * x2 + x3, y1 - 2 * y2 + y3));
    if (ends || d > 40 || (dd * 0.75 <= tol && Math.hypot(x3 - x0, y3 - y0) <= maxLen)) {
      if (!run) emit(x0, y0, f0);
      emit(x3, y3, f1); return;
    }
    const a = (x0 + x1) / 2, b = (y0 + y1) / 2, c = (x1 + x2) / 2, e = (y1 + y2) / 2, h = (x2 + x3) / 2, i = (y2 + y3) / 2;
    const j = (a + c) / 2, k = (b + e) / 2, l = (c + h) / 2, m = (e + i) / 2, o = (j + l) / 2, q = (k + m) / 2, fm = (f0 + f1) / 2;
    rec(x0, y0, a, b, j, k, o, q, f0, fm, d + 1); rec(o, q, l, m, h, i, x3, y3, fm, f1, d + 1);
  };
  for (let i = 0; i < curves.length; i += 8) {
    const s = i / 8;
    rec(curves[i], curves[i + 1], curves[i + 2], curves[i + 3], curves[i + 4], curves[i + 5], curves[i + 6], curves[i + 7], cum[s] / total, cum[s + 1] / total, 0);
  }
  return runs;
}
