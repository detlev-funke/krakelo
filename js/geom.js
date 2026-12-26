// Affine Matrizen [a,b,c,d,e,f] wie im Canvas, dazu Rechtecke und Polygone.
export const I = Object.freeze([1, 0, 0, 1, 0, 0]);
export const mul = (A, B) => [
  A[0] * B[0] + A[2] * B[1], A[1] * B[0] + A[3] * B[1],
  A[0] * B[2] + A[2] * B[3], A[1] * B[2] + A[3] * B[3],
  A[0] * B[4] + A[2] * B[5] + A[4], A[1] * B[4] + A[3] * B[5] + A[5]];
export const inv = (m) => {
  const d = m[0] * m[3] - m[1] * m[2];
  if (!d) return [0, 0, 0, 0, 0, 0];
  return [m[3] / d, -m[1] / d, -m[2] / d, m[0] / d,
    (m[2] * m[5] - m[3] * m[4]) / d, (m[1] * m[4] - m[0] * m[5]) / d];
};
export const apply = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
export const scaleOf = (m) => Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));
export const translate = (x, y) => [1, 0, 0, 1, x, y];
export const scaling = (sx, sy = sx, cx = 0, cy = 0) => [sx, 0, 0, sy, cx - sx * cx, cy - sy * cy];
export const rotation = (a, cx = 0, cy = 0) => {
  const c = Math.cos(a), s = Math.sin(a);
  return [c, s, -s, c, cx - c * cx + s * cy, cy - s * cx - c * cy];
};
/** Spiegelung an einer Geraden durch (cx,cy) mit Winkel a. */
export const mirror = (a, cx = 0, cy = 0) => {
  const c = Math.cos(2 * a), s = Math.sin(2 * a);
  return [c, s, s, -c, cx - c * cx - s * cy, cy - s * cx + c * cy];
};

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const uid = () => Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 4);

// Rechtecke: [x0,y0,x1,y1]
export const emptyBox = () => [Infinity, Infinity, -Infinity, -Infinity];
export const isEmpty = (b) => !(b[0] <= b[2] && b[1] <= b[3]);
export const addPt = (b, x, y) => {
  if (x < b[0]) b[0] = x; if (y < b[1]) b[1] = y;
  if (x > b[2]) b[2] = x; if (y > b[3]) b[3] = y;
  return b;
};
export const union = (a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
export const grow = (b, r) => [b[0] - r, b[1] - r, b[2] + r, b[3] + r];
export const hits = (a, b) => a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];
export const contains = (a, b) => a[0] <= b[0] && a[1] <= b[1] && a[2] >= b[2] && a[3] >= b[3];
export const boxOf = (m, b) => {
  const r = emptyBox();
  if (isEmpty(b)) return r;
  for (const [x, y] of [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]]) {
    const p = apply(m, x, y); addPt(r, p[0], p[1]);
  }
  return r;
};

export const segDist = (px, py, ax, ay, bx, by) => {
  const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy;
  const t = l ? clamp(((px - ax) * dx + (py - ay) * dy) / l, 0, 1) : 0;
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
};
/** Punkt in Polygon (flaches Array x,y,…), gerade/ungerade. */
export const inPoly = (poly, x, y) => {
  let c = false;
  for (let i = 0, j = poly.length - 2; i < poly.length; j = i, i += 2) {
    const yi = poly[i + 1], yj = poly[j + 1];
    if ((yi > y) !== (yj > y) && x < ((poly[j] - poly[i]) * (y - yi)) / (yj - yi) + poly[i]) c = !c;
  }
  return c;
};
/** Sutherland-Hodgman: beschneidet ein Polygon auf ein Rechteck. */
export function clipPoly(poly, box) {
  let out = poly;
  for (let e = 0; e < 4 && out.length; e++) {
    const ax = e & 1, lim = box[e], sign = e < 2 ? 1 : -1, src = out;
    out = [];
    let px = src[src.length - 2], py = src[src.length - 1];
    let pin = ((ax ? py : px) - lim) * sign >= 0;
    for (let i = 0; i < src.length; i += 2) {
      const x = src[i], y = src[i + 1], q = ax ? y : x, p = ax ? py : px;
      const cin = (q - lim) * sign >= 0;
      if (cin !== pin) {
        const t = (lim - p) / (q - p);
        if (ax) out.push(px + (x - px) * t, lim); else out.push(lim, py + (y - py) * t);
      }
      if (cin) out.push(x, y);
      px = x; py = y; pin = cin;
    }
  }
  return out;
}

/** Deterministischer Zufall. */
export const rng = (seed) => {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
/** Radierte Kreise (x, y, Radius …) als Pfad. Aufeinanderfolgende gehören zu einer Bewegung und werden verbunden, sonst wäre der Rand gewellt */
export function wegPfad(x, weg) {
  for (let i = 0; i < weg.length; i += 3) {
    const a = weg[i], b = weg[i + 1], r = weg[i + 2]; x.moveTo(a + r, b); x.arc(a, b, r, 0, 2 * Math.PI); if (i + 5 >= weg.length || Math.abs(weg[i + 5] - r) > r * 0.01) continue;
    const c = weg[i + 3], d = weg[i + 4], l = Math.hypot(c - a, d - b); if (!l || l > r * 1.2) continue; const u = (-(d - b) / l) * r, v = ((c - a) / l) * r;
    x.moveTo(a - u, b - v); x.lineTo(c - u, d - v); x.lineTo(c + u, d + v); x.lineTo(a + u, b + v); x.closePath(); // gleicher Umlaufsinn wie die Kreise
  }
}
