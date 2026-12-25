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
  { id: 'ranke', name: 'Blätterranke', kind: 'stamp', max: 6, size: 6, w: (p) => 0.6 + 0.6 * p },
];
const MAP = new Map(BRUSHES.map((b) => [b.id, b]));
export const brushOf = (id) => MAP.get(id) || BRUSHES[0];

/** Abstand eines Punkts zu einem Rechteck */
const away = (r, x, y) => Math.hypot(Math.max(0, r[0] - x, x - r[2]), Math.max(0, r[1] - y, y - r[3]));
/** Kreisbogen ohne Endpunkte, Radius gleitet von r0 nach r1. Mit rect (Sichtfeld) wird nur fein unterteilt, was durchs Bild läuft. */
function arc(poly, x, y, r0, r1, a0, a1, tol, rect) {
  const r = Math.max(r0, r1), at = (t) => { const a = a0 + (a1 - a0) * t, q = r0 + (r1 - r0) * t * t * (3 - 2 * t); return [x + Math.cos(a) * q, y + Math.sin(a) * q]; };
  if (!rect) {
    const m = clamp(Math.ceil(Math.abs(a1 - a0) / Math.acos(clamp(1 - tol / Math.max(r, tol * 1.01), -1, 1)) / 1.5), 3, 400);
    for (let i = 1; i < m; i++) poly.push(...at(i / m));
    return;
  }
  const rec = (a, b, d) => {
    const c = (a + b) / 2, w = (b - a) * Math.abs(a1 - a0), [px, py] = at(c);
    if (d > 2 && (d > 40 || (r * w * w) / 8 <= tol || away(rect, px, py) > 2 * r * w)) return;
    rec(a, c, d + 1); poly.push(px, py); rec(c, b, d + 1);
  };
  rec(0, 1, 0);
}
/**
 * Band um abgetastete Punkte. Enge Kurven werden in Teilstücke mit runden Kappen zerlegt,
 * damit nie Löcher durch negative Umlaufrichtung entstehen.
 * Lange Bänder bestehen aus Stücken mit gemeinsamer Naht; zusammen gefüllt sieht man sie nicht. teil: {von, marke} setzt an der
 * Naht von fort und meldet jede neue, damit ein wachsender Strich nur sein letztes Stück neu braucht.
 */
const STUECK = 48;
export function ribbon(run, hwL, hwR, tol, out, rect = null, teil = null) {
  const n = run.length / 3, von = teil?.von;
  const cap = (poly, x, y, dx, dy, r0, r1, back) => { const a = Math.atan2(dy, dx) + (back ? Math.PI / 2 : -Math.PI / 2); arc(poly, x, y, r0, r1, a, a + Math.PI, tol, rect); };
  if (!von) if (n === 1 || (n === 2 && run[0] === run[3] && run[1] === run[4])) {
    const r = Math.max(hwL(0, 1, 0), hwR(0, 1, 0)), p = [];
    cap(p, run[0], run[1], 1, 0, r, r, false); p.push(run[0], run[1] + r); cap(p, run[0], run[1], 1, 0, r, r, true); p.push(run[0], run[1] - r);
    out.push(p); return;
  }
  const X = [], Y = [], L = [], R = [], DX = [], DY = [];
  for (let i = von?.i || 0; i < n; i++) {
    const x = run[i * 3], y = run[i * 3 + 1], k = X.length;
    if (k && Math.hypot(x - X[k - 1], y - Y[k - 1]) < tol * 0.02) continue;
    if (k) { const l = Math.hypot(x - X[k - 1], y - Y[k - 1]); DX[k - 1] = (x - X[k - 1]) / l; DY[k - 1] = (y - Y[k - 1]) / l; }
    X.push(x); Y.push(y); L.push(i); R.push(0);
  }
  const m = X.length, ort = L.slice();
  if (m === 1) { ribbon([X[0], Y[0], run[2]], hwL, hwR, tol, out, rect); return; }
  for (let i = 0; i < m; i++) {
    const dx = DX[Math.min(i, m - 2)], dy = DY[Math.min(i, m - 2)], src = L[i];
    L[i] = hwL(src, dx, dy); R[i] = hwR(src, dx, dy);
  }
  let left, right, start, naht = false; // naht: Das Stück beginnt glatt an der Kante des vorigen
  // Normale (dy,-dx) = links in Bildschirmkoordinaten
  const begin = (i, nx, ny) => { left = [X[i] + nx * L[i], Y[i] + ny * L[i]]; right = [X[i] - nx * R[i], Y[i] - ny * R[i]]; start = i; naht = false; };
  const end = (i, d) => {
    const poly = left;
    cap(poly, X[i], Y[i], d < 0 ? von.dx : DX[d], d < 0 ? von.dy : DY[d], L[i], R[i], false);
    for (let k = right.length - 2; k >= 0; k -= 2) poly.push(right[k], right[k + 1]);
    if (!naht) cap(poly, X[start], Y[start], DX[start], DY[start], R[start], L[start], true);
    out.push(poly);
  };
  const naehe = (i, l, r) => { left = l.slice(); right = r.slice(); start = i; naht = true; };
  if (von) naehe(0, von.l, von.r); else begin(0, DY[0], -DX[0]);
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
      if (start !== d || naht) end(d, d - 1);
      begin(d, DY[d], -DX[d]);
      nx = DY[d]; ny = -DX[d]; brk = !last;
      left.push(X[i] + nx * L[i], Y[i] + ny * L[i]); right.push(X[i] - nx * R[i], Y[i] - ny * R[i]);
    } else { left.push(lx, ly); right.push(rx, ry); }
    if (last) end(i, d);
    else if (brk) { end(i, d); begin(i, DY[i], -DX[i]); }
    else if (!rect && i - start >= STUECK) {
      const l = left.slice(-2), r = right.slice(-2), poly = left; for (let k = right.length - 2; k >= 0; k -= 2) poly.push(right[k], right[k + 1]);
      if (!naht) cap(poly, X[start], Y[start], DX[start], DY[start], R[start], L[start], true); out.push(poly); naehe(i, l, r); teil?.marke({ i: ort[i], naechst: ort[i + 1], l, r, dx: DX[d], dy: DY[d] });
    }
  }
}

const NOISE = Array.from({ length: 256 }, rng(1)), PERM = NOISE.map((_, i) => i).sort((a, b) => NOISE[a] - NOISE[b]);
/** Weiches Rauschen -1…1 über der Fläche. Es hängt nur am Ort, daher bleiben Ränder beim Weiterzeichnen, Radieren und Zoomen stehen. */
export function noise2(x, y) {
  const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), w = g * g * (3 - 2 * g);
  const a = PERM[j & 255], b = PERM[(j + 1) & 255], v = (o, k) => NOISE[(o + i + k) & 255];
  return ((v(a, 0) * (1 - u) + v(a, 1) * u) * (1 - w) + (v(b, 0) * (1 - u) + v(b, 1) * u) * w) * 2 - 1;
}
export function widthFn(brush, size, run) {
  const h = size / 2;
  return (i, dx, dy) => h * brush.w(run[i * 3 + 2], dx, dy);
}
/** Halbe Breite eines Kurvenstücks als Schranken für sample(): [min,max] über Druck und Richtung */
export function bandOf(brush, size, scale = 1) {
  const h = (size / 2) * scale, dirs = brush.w.length > 1;
  return (p, q, ...c) => {
    if (!dirs) { const a = h * brush.w(p), b = h * brush.w(q); return [a, b, a, b]; }
    let lo = Infinity, hi = 0, ox = 0, oy = 0, turn = 0;
    for (let i = 0; i < 6; i += 2) {
      let x = c[i + 2] - c[i], y = c[i + 3] - c[i + 1]; const l = Math.hypot(x, y); if (!l) continue; x /= l; y /= l;
      lo = Math.min(lo, brush.w(p, x, y)); hi = Math.max(hi, brush.w(q, x, y)); if (ox || oy) turn += Math.hypot(x - ox, y - oy) * 1.6; ox = x; oy = y;
    }
    if (lo > hi || turn > 1) { lo = 0; hi = brush.max; }
    const a = h * Math.max(0, lo - turn * 1.1), b = h * (hi + turn * 1.1); return [a, b, a, b];
  };
}
/** Polygone für einen Strich aus abgetasteten Läufen. rect: Sichtfeld bei tiefem Zoom, st: feste Stempelorte */
export function strokePolys(brush, size, runs, tol, rect = null, st = null) {
  const out = [];
  if (brush.kind === 'stamp') stampPolys(brush, size, runs, tol, out, rect, st || stampStations(brush, size, runs));
  else for (const run of runs) { const f = widthFn(brush, size, run); ribbon(run, f, f, tol, out, rect); }
  return out;
}
const washNoise = (x, y, q, o) => 0.6 * noise2(x * q + o, y * q) + 0.3 * noise2(x * q * 2.7 + o + 9, y * q * 2.7) + 0.18 * noise2(x * q * 6.1 + o, y * q * 6.1);
const washSide = (side, grow) => side * 40 + Math.round(grow * 50);
/** Unregelmäßiges Band (Aquarell-Lasuren): amp = Ausfransung, grow = Breite der Lage. Der Startwert ist ohne Bedeutung, seit der Rand am Ort hängt. */
export function washPolys(brush, size, runs, tol, _seed, amp, grow, rect = null) {
  const out = [], q = 1 / (size * 0.38);
  for (const run of runs) {
    const f = widthFn(brush, size, run), side = (o) => (i, dx, dy) => f(i, dx, dy) * Math.max(0.1, grow + amp * washNoise(run[i * 3], run[i * 3 + 1], q, o));
    ribbon(run, side(washSide(0, grow)), side(washSide(1, grow)), tol, out, rect);
  }
  return out;
}
export function washBand(brush, size, amp, grow) {
  const q = 1 / (size * 0.38), h = size / 2;
  return (p, P, x0, y0, x1, y1, x2, y2, x3, y3) => {
    const x = (x0 + x3) / 2, y = (y0 + y3) / 2, d = amp * 11 * q * (Math.hypot(x1 - x0, y1 - y0) + Math.hypot(x2 - x1, y2 - y1) + Math.hypot(x3 - x2, y3 - y2)), o = [];
    for (let s = 0; s < 2; s++) { const n = grow + amp * washNoise(x, y, q, washSide(s, grow)); o.push(h * brush.w(p) * Math.max(0.1, n - d), h * brush.w(P) * Math.max(0.1, n + d)); }
    return o;
  };
}
const MAXST = 30000;
/** Orte in gleichem Abstand entlang eines Laufs, auch für einen, der hinten wächst */
export class Stationen {
  constructor(stepOf) { this.stepOf = stepOf; this.orte = []; this.z = []; this.min = Infinity; this.least = 0; this.ersatz = false; }
  /** n: so viele Punkte von run sind unverändert. Ergebnis: so viele Orte blieben stehen */
  weiter(run, n = 0) {
    const { orte: o, z, stepOf } = this, m = run.length / 3; if (this.ersatz) { o.length = 0; this.ersatz = false; }
    z.length = Math.min(z.length, n); let len = z.length ? z.at(-1).len : 0; const weg = []; for (let i = Math.max(1, z.length); i < m; i++) { len += Math.hypot(run[i * 3] - run[i * 3 - 3], run[i * 3 + 1] - run[i * 3 - 2]); weg.push(len); }
    const least = Math.max(0.05, len / MAXST); // sehr lange Striche lieber gröber als abgeschnitten
    if (least !== this.least && Math.max(least, this.least) > this.min) { this.least = least; z.length = 0; return this.weiter(run, 0); }
    this.least = least; if (!z.length) { o.length = 0; z.push({ k: 0, need: 0, len: 0 }); }
    let { k, need } = z.at(-1); o.length = k; const steht = k, ab = z.length;
    for (let i = ab; i < m; i++) {
      const j = i * 3, x = run[j - 3], y = run[j - 2], dx = run[j] - x, dy = run[j + 1] - y, l = Math.hypot(dx, dy);
      if (l) {
        let at = need;
        while (at <= l) {
          const p = run[j - 1] + (run[j + 2] - run[j - 1]) * (at / l), s = stepOf(p); if (s < this.min) this.min = s;
          o.push([x + (dx * at) / l, y + (dy * at) / l, p, dx / l, dy / l]); at += Math.max(s, least);
        }
        need = at - l;
      }
      z.push({ k: o.length, need, len: weg[i - ab] });
    }
    if (!o.length) { o.push([run[0], run[1], run[2], 1, 0]); this.ersatz = true; }
    return steht;
  }
}
export const stations = (run, stepOf) => { const s = new Stationen(stepOf); s.weiter(run); return s.orte; };
export const stampStep = (brush, size) => (brush.kind === 'spray' ? () => size * 0.16 : brush.id === 'perlen' ? (p) => size * brush.w(p) * 1.18 : () => size * 2.1);
/** Orte der Stempel (Perlen, Blätter, Sprühpunkte) */
export const stampStations = (brush, size, runs) => runs.flatMap((r) => stations(r, stampStep(brush, size)));
const circle = (x, y, r, tol, rect) => { const p = [x + r, y]; arc(p, x, y, r, r, 0, Math.PI, tol, rect); p.push(x - r, y); arc(p, x, y, r, r, Math.PI, 2 * Math.PI, tol, rect); return p; };
/** Umlaufrichtung umkehren, damit sich Überlappungen nicht aufheben */
const flip = (q) => { const o = []; for (let i = q.length - 2; i >= 0; i -= 2) o.push(q[i], q[i + 1]); return o; };
const turn = (q) => { let a = 0; for (let i = 0, j = q.length - 2; i < q.length; j = i, i += 2) a += q[j] * q[i + 1] - q[i] * q[j + 1]; return a; };
function stampPolys(brush, size, runs, tol, out, rect, st) {
  if (brush.id !== 'perlen') for (const run of runs) { const f = widthFn(brush, size * 0.45, run); ribbon(run, f, f, tol, out, rect); }
  st.forEach((o, i) => stempelPolys(brush, size, o, i, tol, out, rect));
}
/** Umrisse des i-ten Stempels */
export function stempelPolys(brush, size, [x, y, p, dx, dy], i, tol, out, rect = null) {
  if (brush.id === 'perlen') { const r = (size / 2) * brush.w(p) * (i % 4 === 3 ? 0.62 : 1); if (!rect || away(rect, x, y) <= r) out.push(circle(x, y, r, tol, rect)); return; }
  if (rect && away(rect, x, y) > size * 3.2) return;
  const s = i % 2 ? 1 : -1, l = size * 2.4 * brush.w(p), a = Math.atan2(dy, dx) + s * 0.85, c = Math.cos(a), t = Math.sin(a), q = [];
  const m = clamp(Math.ceil(Math.sqrt((0.3 * l) / tol)), 9, 600), W = (u, k) => Math.sin(Math.PI * u ** 0.8) * l * k;
  for (let k = 0; k <= m; k++) { const u = k / m, w = W(u, 0.24); q.push(x + c * u * l - t * w, y + t * u * l + c * w); }
  for (let k = m - 1; k > 0; k--) { const u = k / m, w = W(u, -0.2); q.push(x + c * u * l - t * w, y + t * u * l + c * w); }
  out.push(turn(q) < 0 ? flip(q) : q);
  if (i % 5 === 4) out.push(circle(x - t * s * size * 1.1, y + c * s * size * 1.1, size * 0.42, tol, rect));
}
