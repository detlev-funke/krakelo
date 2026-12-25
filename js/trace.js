// Bilder vektorisieren: Farbflächen (Quantisierung + Konturen) oder Linien (Skelett -> Striche).
import { fitCurves } from './vectorize.js';
import { rgbToHex } from './color.js';
import { glaette, kante } from './kern.js';
import { rng, uid } from './geom.js';

const lin = Float32Array.from({ length: 256 }, (_, i) => { const v = i / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
function oklab(r, g, b) {
  r = lin[r]; g = lin[g]; b = lin[b];
  const l = Math.cbrt(0.4122 * r + 0.5363 * g + 0.0515 * b), m = Math.cbrt(0.2119 * r + 0.6807 * g + 0.1074 * b), s = Math.cbrt(0.0883 * r + 0.2817 * g + 0.63 * b);
  return [0.2105 * l + 0.7936 * m - 0.0041 * s, 1.978 * l - 2.4286 * m + 0.4506 * s, 0.0259 * l + 0.7828 * m - 0.8087 * s];
}
/** K-Means in OKLab. Liefert Labels (255 = transparent) und Palette. */
export function quantize({ data, width: w, height: h }, k) {
  const r = rng(42), N = w * h, st = Math.max(1, Math.floor(N / 12000)), S = [];
  for (let i = 0; i < N; i += st) if (data[i * 4 + 3] > 127) S.push(oklab(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]));
  if (!S.length) return { labels: new Uint8Array(N).fill(255), palette: [], close: [] };
  const D = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 * 1.6 + (a[2] - b[2]) ** 2 * 1.6;
  let C = []; const near = (c) => { let b = 0, bd = Infinity; for (let j = 0; j < C.length; j++) { const d = D(c, C[j]); if (d < bd) { bd = d; b = j; } } return b; };
  // Das Ergebnis hängt vom zufälligen Start ab: mehrere Anläufe auf einer Teilmenge, der beste wird ausgearbeitet
  const seed = (P) => {
    C = [P[(r() * P.length) | 0]]; const dist = P.map((s) => D(s, C[0]));
    while (C.length < k) { // K-Means++
      let t = r() * dist.reduce((a, b) => a + b, 0), i = 0; if (t <= 0) break;
      while (i < P.length - 1 && (t -= dist[i]) > 0) i++;
      const c = P[i]; C.push(c); P.forEach((s, j) => { dist[j] = Math.min(dist[j], D(s, c)); });
    }
  };
  const refine = (P, n) => { let e = 0; for (let it = 0; it < n; it++) { const s = C.map(() => [0, 0, 0, 0]); e = 0; for (const c of P) { const j = near(c), q = s[j]; e += D(c, C[j]); q[0] += c[0]; q[1] += c[1]; q[2] += c[2]; q[3]++; } s.forEach((q, j) => { if (q[3]) C[j] = [q[0] / q[3], q[1] / q[3], q[2] / q[3]]; }); } return e; };
  const part = S.filter((_, i) => i % 5 === 0 || S.length < 5000); let bestC = null, bestE = Infinity;
  for (let i = 0; i < 6; i++) { seed(part); const e = refine(part, 8); if (e < bestE) { bestE = e; bestC = C; } } C = bestC; refine(S, 8);
  // Fast gleiche Farben zusammenlegen, sonst entstehen Flecken entlang der Kanten; winzige Anteile großzügiger
  const cnt = C.map(() => 0); for (const c of S) cnt[near(c)]++;
  for (let ch = true; ch;) { ch = false; for (let i = 0; i < C.length && !ch; i++) for (let j = 0; j < C.length; j++) if (i !== j && cnt[i] <= cnt[j] && D(C[i], C[j]) < (cnt[i] < S.length * 0.02 ? 2.5e-3 : 4e-4)) { cnt[j] += cnt[i]; C.splice(i, 1); cnt.splice(i, 1); ch = true; break; } }
  const lut = new Int16Array(32768).fill(-1), labels = new Uint8Array(N), sum = C.map(() => [0, 0, 0, 0]);
  for (let i = 0; i < N; i++) {
    const o = i * 4; if (data[o + 3] <= 127) { labels[i] = 255; continue; }
    const key = ((data[o] >> 3) << 10) | ((data[o + 1] >> 3) << 5) | (data[o + 2] >> 3);
    if (lut[key] < 0) lut[key] = near(oklab(data[o], data[o + 1], data[o + 2]));
    const l = (labels[i] = lut[key]), q = sum[l]; q[0] += data[o]; q[1] += data[o + 1]; q[2] += data[o + 2]; q[3]++;
  }
  return { labels, palette: sum.map((q) => (q[3] ? rgbToHex(q[0] / q[3], q[1] / q[3], q[2] / q[3]) : null)), close: C.map((a) => C.map((b) => D(a, b) < 0.02)) };
}
/** Ausgefranste Übergänge zwischen ähnlichen Farben (Verläufe, Rauschen) beruhigen: häufigste Nachbarfarbe im 5×5-Feld gewinnt */
export function calm(L, w, h, close, passes = 2) {
  const cnt = new Uint8Array(256);
  for (let k = 0; k < passes; k++) {
    const s = L.slice();
    for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) {
      const i = y * w + x, c = s[i]; if (c === 255 || (s[i - 2] === c && s[i + 2] === c && s[i - 2 * w] === c && s[i + 2 * w] === c)) continue;
      let b = c; for (let v = -2; v <= 2; v++) for (let u = -2; u <= 2; u++) cnt[s[i + v * w + u]]++;
      for (let v = -2; v <= 2; v++) for (let u = -2; u <= 2; u++) { const l = s[i + v * w + u]; if (l !== 255 && cnt[l] > cnt[b] && close[c][l]) b = l; }
      for (let v = -2; v <= 2; v++) for (let u = -2; u <= 2; u++) cnt[s[i + v * w + u]] = 0;
      L[i] = b;
    }
  }
}
/** Kleine Inseln in die Nachbarfläche mit der längsten gemeinsamen Grenze einschmelzen. */
export function despeckle(L, w, h, min) {
  for (let pass = 0; pass < 3; pass++) {
    const seen = new Uint8Array(w * h), st = new Int32Array(w * h); let ch = false;
    for (let s = 0; s < w * h; s++) {
      if (seen[s]) continue;
      const c = L[s]; let n = 0, t = 0; st[n++] = s; seen[s] = 1; const cnt = new Map();
      while (t < n) {
        const i = st[t++], x = i % w;
        for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) {
          if (j < 0 || j >= w * h) continue;
          if (L[j] === c) { if (!seen[j]) { seen[j] = 1; st[n++] = j; } } else cnt.set(L[j], (cnt.get(L[j]) || 0) + 1);
        }
      }
      if (n < min && cnt.size) { let b = c, m = 0; for (const [k, v] of cnt) if (v > m) { m = v; b = k; } for (let i = 0; i < n; i++) L[st[i]] = b; ch = true; }
    }
    if (!ch) break;
  }
}
/** Umrisse einer Farbmaske entlang der Pixelkanten, als Kantenmittelpunkte. */
export function contours(L, w, h, c) {
  const W = w + 1, E = new Uint8Array(W * (h + 1)), at = (x, y) => x >= 0 && y >= 0 && x < w && y < h && L[y * w + x] === c;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (L[y * w + x] === c) {
    if (!at(x, y - 1)) E[y * W + x] |= 1; if (!at(x + 1, y)) E[y * W + x + 1] |= 2;
    if (!at(x, y + 1)) E[(y + 1) * W + x + 1] |= 4; if (!at(x - 1, y)) E[(y + 1) * W + x] |= 8;
  }
  const dx = [1, 0, -1, 0], dy = [0, 1, 0, -1], out = [];
  for (let v = 0; v < E.length; v++) while (E[v]) {
    let i = v, d = Math.log2(E[v] & -E[v]); const p = [];
    do {
      E[i] &= ~(1 << d); const x = i % W, y = (i / W) | 0;
      p.push(x + dx[d] / 2, y + dy[d] / 2); i = (y + dy[d]) * W + x + dx[d];
      const f = E[i]; if (!f) break;
      // Rechtsabbiegen bevorzugen: diagonal berührende Pixel bleiben getrennt
      for (const t of [(d + 1) & 3, d, (d + 3) & 3]) if (f & (1 << t)) { d = t; break; }
    } while (true);
    out.push(p);
  }
  return out;
}
const wrap = (i, n) => ((i % n) + n) % n;
const turnAt = (p, n, i, k) => { const a = wrap(i - k, n) * 2, b = i * 2, c = wrap(i + k, n) * 2, ax = p[b] - p[a], ay = p[b + 1] - p[a + 1], bx = p[c] - p[b], by = p[c + 1] - p[b + 1]; return Math.abs(Math.atan2(ax * by - ay * bx, ax * bx + ay * by)); };
/** Geradeste Stelle eines Umrisses ohne Ecken: dort fällt die Naht nicht auf */
const calmest = (p, n) => { const k = Math.max(2, Math.min(24, Math.floor(n / 8))); let b = 0, m = Infinity; for (let i = 0; i < n; i += Math.max(1, k >> 2)) { const t = turnAt(p, n, i, k) + turnAt(p, n, i, k >> 1); if (t < m) { m = t; b = i; } } return b; };
/** Ausgleichsgerade durch Ringpunkte a..b: Punkt und Richtung */
function lineFit(p, a, b) {
  const n = p.length / 2; let mx = 0, my = 0, xx = 0, xy = 0, yy = 0; const k = b - a + 1;
  for (let i = a; i <= b; i++) { const j = wrap(i, n) * 2; mx += p[j]; my += p[j + 1]; } mx /= k; my /= k;
  for (let i = a; i <= b; i++) { const j = wrap(i, n) * 2, x = p[j] - mx, y = p[j + 1] - my; xx += x * x; xy += x * y; yy += y * y; }
  const w = 0.5 * Math.atan2(2 * xy, xx - yy); return [mx, my, Math.cos(w), Math.sin(w)];
}
/** Ecken eines geschlossenen Umrisses: Index und (durch Geradenschnitt geschärfte) Lage */
function loopCorners(p, minAngle) {
  const n = p.length / 2, w = Math.min(7, Math.floor(n / 6)); if (w < 3) return [];
  const turn = (i, k) => turnAt(p, n, i, k);
  const ang = Float64Array.from({ length: n }, (_, i) => turn(i, w)), out = [];
  for (let i = 0; i < n; i++) {
    if (ang[i] < minAngle) continue; let best = true; for (let j = 1; j <= w && best; j++) if (ang[wrap(i - j, n)] >= ang[i] || ang[wrap(i + j, n)] > ang[i]) best = false;
    // Bei einem Bogen verteilt sich die Drehung, bei einer Ecke steckt sie in der Mitte
    if (!best || turn(i, Math.max(2, w >> 1)) < ang[i] * 0.72) continue;
    const A = lineFit(p, i - w - 2, i - 2), B = lineFit(p, i + 2, i + w + 2), d = A[2] * B[3] - A[3] * B[2]; let x = p[i * 2], y = p[i * 2 + 1];
    if (Math.abs(d) > 0.25) { const t = ((B[0] - A[0]) * B[3] - (B[1] - A[1]) * B[2]) / d, X = A[0] + A[2] * t, Y = A[1] + A[3] * t; if (Math.hypot(X - x, Y - y) < 3) { x = X; y = Y; } }
    out.push([i, x, y]);
  }
  return out;
}
const TOL = [0.25, 0.42, 0.9, 2];
/** Geschlossener Umriss -> Kurven. Ecken bleiben spitz, Geraden gerade, und die Naht ist knickfrei. */
export function loopSub(loop, detail, smooth) {
  const n = loop.length / 2, cs = loopCorners(loop, 0.5 + smooth * 0.5), m = cs.length, from = m ? cs[0][0] : calmest(loop, n), tol = TOL[Math.max(0, Math.min(3, detail - 1))] * (0.7 + smooth), at = m ? cs.map(([i]) => i - from).concat(n) : [0, n], P = [];
  const kern = (sg) => Array.from({ length: Math.ceil(sg * 2.5) + 1 }, (_, j) => Math.exp((-j * j) / (2 * sg * sg)));
  // Zwischen den Ecken glätten; an Ecken wird gespiegelt, damit sie stehen bleiben
  const mean = (k, s, i) => {
    let x = 0, y = 0, q = 0; const r = k.length - 1;
    for (let j = -r; j <= r; j++) {
      let t = i + j, sx = 0, sy = 0, f = 1; const g = k[Math.abs(j)];
      if (m) { const e = t < at[s] ? s : t > at[s + 1] ? s + 1 : -1; if (e >= 0) { const c = cs[e % m]; t = Math.max(at[s], Math.min(at[s + 1], 2 * at[e] - t)); sx = 2 * c[1]; sy = 2 * c[2]; f = -1; } }
      const o = wrap(t + from, n) * 2; x += g * (sx + f * loop[o]); y += g * (sy + f * loop[o + 1]); q += g;
    }
    return [x / q, y / q];
  };
  for (let s = 0; s + 1 < at.length; s++) {
    // Pixeltreppen langer Bögen brauchen einen breiten Filter; wo der mehr als die Treppe wegnimmt, gilt der schmale
    const l = at[s + 1] - at[s], s1 = Math.min(0.9 + smooth * 3.2, l / 14 + 0.3), k1 = kern(s1), k2 = l > 60 ? kern(Math.min(8, s1 + l / 40)) : null;
    for (let i = at[s]; i < at[s + 1]; i++) { const a = mean(k1, s, i); if (k2) { const b = mean(k2, s, i), w = Math.max(0, Math.min(1, (1.1 - Math.hypot(a[0] - b[0], a[1] - b[1])) / 0.6)); a[0] += (b[0] - a[0]) * w; a[1] += (b[1] - a[1]) * w; } P.push(a[0], a[1], 0.5); }
  }
  P.push(P[0], P[1], 0.5); if (m) { at.forEach((i, s) => { P[i * 3] = cs[s % m][1]; P[i * 3 + 1] = cs[s % m][2]; }); }
  const out = [];
  for (let s = 0; s + 1 < at.length; s++) {
    const a = at[s], b = at[s + 1], x = P[a * 3], y = P[a * 3 + 1], dx = P[b * 3] - x, dy = P[b * 3 + 1] - y, l = Math.hypot(dx, dy); let dev = m && l > 0 ? 0 : Infinity;
    for (let i = a + 1; i < b && dev < 1; i++) dev = Math.max(dev, Math.abs((P[i * 3] - x) * dy - (P[i * 3 + 1] - y) * dx) / l);
    if (dev < Math.max(0.55, tol * 0.8)) out.push(x, y, x + dx / 3, y + dy / 3, x + (dx * 2) / 3, y + (dy * 2) / 3, x + dx, y + dy); else out.push(...fitCurves(P, [a, b], tol));
  }
  if (!m && out.length >= 16) { // Naht: beide Griffe auf eine gemeinsame Richtung drehen
    const e = out.length, ax = out[2] - out[0], ay = out[3] - out[1], bx = out[e - 2] - out[e - 4], by = out[e - 1] - out[e - 3], la = Math.hypot(ax, ay), lb = Math.hypot(bx, by);
    // Lange Griffe nur so weit drehen, dass die Kurve höchstens ein halbes Pixel wandert
    if (la && lb) { const d = Math.atan2(ax * by - ay * bx, ax * bx + ay * by), rot = (x, y, w) => [x * Math.cos(w) - y * Math.sin(w), x * Math.sin(w) + y * Math.cos(w)], lim = (w, l) => Math.max(-0.5 / l, Math.min(0.5 / l, w)); if (Math.abs(d) < 1.2) { const [u, v] = rot(ax, ay, lim(d / 2, la)), [g, f] = rot(bx, by, lim(-d / 2, lb)); out[2] = out[0] + u; out[3] = out[1] + v; out[e - 4] = out[e - 2] - g; out[e - 3] = out[e - 1] - f; } }
  }
  const R = (v) => Math.round(v * 100) / 100, c = [R(out[0]), R(out[1])]; for (let i = 0; i < out.length; i += 8) for (let j = 2; j < 8; j++) c.push(R(out[i + j]));
  return { c, z: true };
}
/** Bild fürs Quantisieren vorbereiten: Rauschen kantenerhaltend glätten, Kantenglättung in klare Grenzen auflösen */
export function prepare({ data, width: w, height: h }) {
  let src = data; const N = w * h, lum = (i) => src[i] * 0.3 + src[i + 1] * 0.59 + src[i + 2] * 0.11;
  // Rauschen schätzen: Median der zweiten Ableitung ist unempfindlich gegen echte Kanten
  const H = new Uint32Array(256); let c = 0; for (let y = 1; y < h - 1; y += 2) for (let x = 1; x < w - 1; x += 3) { const i = (y * w + x) * 4; H[Math.min(255, Math.abs(4 * lum(i) - lum(i - 4) - lum(i + 4) - lum(i - w * 4) - lum(i + w * 4)) | 0)]++; c++; }
  let noise = 0; for (let t = 0; noise < 255 && (t += H[noise]) < c / 2;) noise++;
  if (noise > 3) {
    const R = Math.min(90, 14 + noise * 2.2), K = glaette(src, w, h, R), o = K || new Uint8ClampedArray(src), W = Float32Array.from({ length: 766 }, (_, d) => Math.exp(-((d / 3 / R) ** 2) * 2)), S = [];
    for (let y = -3; y <= 3; y++) for (let x = -3; x <= 3; x++) if (x * x + y * y < 8) S.push([x, y, Math.exp(-(x * x + y * y) / 8)]);
    if (!K) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4, r = src[i], g = src[i + 1], b = src[i + 2]; let sr = 0, sg = 0, sb = 0, q = 0;
      for (const [dx, dy, k] of S) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const j = (Y * w + X) * 4, e = k * W[Math.abs(src[j] - r) + Math.abs(src[j + 1] - g) + Math.abs(src[j + 2] - b)]; sr += e * src[j]; sg += e * src[j + 1]; sb += e * src[j + 2]; q += e; }
      o[i] = sr / q; o[i + 1] = sg / q; o[i + 2] = sb / q;
    }
    src = o;
  }
  // Pixel zwischen zwei deutlich verschiedenen Farben gehört zur ähnlicheren; feine Linien (beide Seiten gleich) bleiben
  for (const d of [1, 2]) {
    const K = kante(src, w, h, d); if (K) { src = K; continue; }
    const o = new Uint8ClampedArray(src), D = [d, w * d, w * d + d, w * d - d];
    for (let y = d; y < h - d; y++) for (let x = d; x < w - d; x++) {
      const i = y * w + x; let best = 90, k = 0; for (const e of D) { const a = (i - e) * 4, b = (i + e) * 4, q = Math.abs(src[a] - src[b]) + Math.abs(src[a + 1] - src[b + 1]) + Math.abs(src[a + 2] - src[b + 2]); if (q > best) { best = q; k = e; } }
      if (!k) continue; const p = i * 4, a = (i - k) * 4, b = (i + k) * 4; let da = 0, db = 0; for (let j = 0; j < 3; j++) { da += Math.abs(src[p + j] - src[a + j]); db += Math.abs(src[p + j] - src[b + j]); }
      if (da + db > best * 1.35) continue; const q = da < db ? a : b; if (src[q + 3] > 127) for (let j = 0; j < 3; j++) o[p + j] = src[q + j];
    }
    src = o;
  }
  return { data: src, width: w, height: h };
}
/** Farbflächen. opt: {colors, detail: 1..4, smooth, speckle, bg} -> Pfadelemente */
export function traceColors(img, opt, progress = () => {}) {
  const { width: w, height: h } = img, pre = prepare(img); progress(0.25); const { labels, palette, close } = quantize(pre, opt.colors); progress(0.35); calm(labels, w, h, close);
  despeckle(labels, w, h, opt.speckle); progress(0.4);
  const area = palette.map(() => 0); let trans = 0; for (const l of labels) if (l === 255) trans++; else area[l]++;
  const order = palette.map((_, i) => i).filter((i) => area[i]).sort((a, b) => area[b] - area[a]), out = [];
  order.forEach((c, n) => {
    if (n === 0 && !trans) {
      if (!opt.dropBg) out.push({ id: uid(), t: 'p', m: [1, 0, 0, 1, 0, 0], subs: [{ c: [0, 0, 0, 0, w, 0, w, 0, w, 0, w, h, w, h, w, h, 0, h, 0, h], z: true }], f: palette[c], k: null, s: 0 });
      return;
    }
    const subs = contours(labels, w, h, c).filter((l) => l.length >= 8).map((l) => loopSub(l, opt.detail, opt.smooth));
    if (subs.length) out.push({ id: uid(), t: 'p', m: [1, 0, 0, 1, 0, 0], subs, f: palette[c], k: palette[c], s: 0.9 });
    progress(0.4 + (0.6 * (n + 1)) / order.length);
  });
  return out;
}

// ---------- Linien ----------
function boxBlur(a, w, h, r) {
  const t = new Float32Array(w * h), o = new Float32Array(w * h);
  for (let y = 0; y < h; y++) { let s = 0, n = 0; for (let x = -r; x < w; x++) { if (x + r < w) { s += a[y * w + x + r]; n++; } if (x - r - 1 >= 0) { s -= a[y * w + x - r - 1]; n--; } if (x >= 0) t[y * w + x] = s / n; } }
  for (let x = 0; x < w; x++) { let s = 0, n = 0; for (let y = -r; y < h; y++) { if (y + r < h) { s += t[(y + r) * w + x]; n++; } if (y - r - 1 >= 0) { s -= t[(y - r - 1) * w + x]; n--; } if (y >= 0) o[y * w + x] = s / n; } }
  return o;
}
/** Tinte vom Papier trennen, unabhängig von ungleichmäßiger Beleuchtung */
export function inkMask({ data, width: w, height: h }, sens = 0.5) {
  const g = new Float32Array(w * h); let mean = 0;
  for (let i = 0; i < w * h; i++) { const a = data[i * 4 + 3] / 255; g[i] = (0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2]) * a + 255 * (1 - a); mean += g[i]; }
  if (mean / (w * h) < 100) for (let i = 0; i < g.length; i++) g[i] = 255 - g[i]; // helle Linien auf dunklem Grund
  const bg = boxBlur(g, w, h, Math.max(8, Math.round(Math.max(w, h) / 24))), m = new Uint8Array(w * h);
  const d = new Float32Array(w * h), H = new Uint32Array(256);
  for (let i = 0; i < g.length; i++) { d[i] = Math.max(0, 1 - g[i] / Math.max(bg[i], 1)); H[Math.min(255, (d[i] * 255) | 0)]++; }
  let sum = 0, wb = 0, sb = 0, best = 0, th = 40; H.forEach((n, i) => { sum += n * i; });
  for (let i = 0; i < 256; i++) { wb += H[i]; if (!wb || wb === g.length) continue; sb += i * H[i]; const v = wb * (g.length - wb) * (sb / wb - (sum - sb) / (g.length - wb)) ** 2; if (v > best) { best = v; th = i; } }
  const t = Math.max(0.08, (th / 255) * (1.5 - sens)); for (let i = 0; i < d.length; i++) m[i] = d[i] > t ? 1 : 0;
  return m;
}
function distance(m, w, h) {
  const d = new Float32Array(w * h), B = 1e6; for (let i = 0; i < d.length; i++) d[i] = m[i] ? B : 0;
  const q = Math.SQRT2, g = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : d[y * w + x]);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (d[i]) d[i] = Math.min(d[i], g(x - 1, y) + 1, g(x, y - 1) + 1, g(x - 1, y - 1) + q, g(x + 1, y - 1) + q); }
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) { const i = y * w + x; if (d[i]) d[i] = Math.min(d[i], g(x + 1, y) + 1, g(x, y + 1) + 1, g(x + 1, y + 1) + q, g(x - 1, y + 1) + q); }
  return d;
}
/** Zhang-Suen-Ausdünnung auf ein Pixel Breite */
export function thin(m, w, h) {
  const s = m.slice(); for (let x = 0; x < w; x++) s[x] = s[(h - 1) * w + x] = 0; for (let y = 0; y < h; y++) s[y * w] = s[y * w + w - 1] = 0;
  let act = []; for (let i = 0; i < s.length; i++) if (s[i]) act.push(i);
  for (let ch = true; ch;) {
    ch = false;
    for (let k = 0; k < 2; k++) {
      const del = [];
      for (const i of act) {
        const a = s[i - w], b = s[i - w + 1], c = s[i + 1], d = s[i + w + 1], e = s[i + w], f = s[i + w - 1], g = s[i - 1], q = s[i - w - 1], n = a + b + c + d + e + f + g + q;
        if (n < 2 || n > 6) continue;
        const t = (!a && b) + (!b && c) + (!c && d) + (!d && e) + (!e && f) + (!f && g) + (!g && q) + (!q && a);
        if (t !== 1) continue;
        if (k ? a && c && g || a && e && g : a && c && e || c && e && g) continue;
        del.push(i);
      }
      if (del.length) { ch = true; for (const i of del) s[i] = 0; act = act.filter((i) => s[i]); }
    }
  }
  return s;
}
/** Skelett in Striche zerlegen; an Kreuzungen wird geradeaus weitergeführt. */
export function skeletonStrokes(s, w, h, dist, minLen) {
  const N8 = [-w, -w + 1, 1, w + 1, w, w - 1, -1, -w - 1], nb = (i) => N8.map((o) => i + o).filter((j) => s[j]);
  // Diagonale Nachbarn, die schon über einen geraden Nachbarn verbunden sind, zählen nicht
  const links = (i) => nb(i).filter((j) => { const o = j - i; return !(o === -w + 1 && (s[i - w] || s[i + 1])) && !(o === w + 1 && (s[i + w] || s[i + 1])) && !(o === w - 1 && (s[i + w] || s[i - 1])) && !(o === -w - 1 && (s[i - w] || s[i - 1])); });
  const node = new Int32Array(w * h).fill(-1), px = []; for (let i = 0; i < s.length; i++) if (s[i]) px.push(i);
  let nodes = 0; const deg = new Map(px.map((i) => [i, links(i)]));
  for (const i of px) if (deg.get(i).length > 2 && node[i] < 0) { const st = [i]; node[i] = nodes; while (st.length) for (const j of deg.get(st.pop())) if (deg.get(j).length > 2 && node[j] < 0) { node[j] = nodes; st.push(j); } nodes++; }
  const used = new Set(), key = (a, b) => (a < b ? a + ':' + b : b + ':' + a); let edges = [];
  const walk = (a, b) => {
    const p = [a, b]; used.add(key(a, b)); let prev = a, cur = b;
    while (node[cur] < 0) { const n = deg.get(cur).find((j) => j !== prev && !used.has(key(cur, j))); if (n == null) break; used.add(key(cur, n)); prev = cur; cur = n; p.push(cur); }
    edges.push({ p, a: node[p[0]], b: node[cur] });
  };
  for (const i of px) if (node[i] >= 0 || deg.get(i).length === 1) for (const j of deg.get(i)) if (!used.has(key(i, j)) && !(node[i] >= 0 && node[i] === node[j])) walk(i, j);
  for (const i of px) { const l = deg.get(i); if (!l.length) edges.push({ p: [i], a: -1, b: -1 }); else if (node[i] < 0) for (const j of l) if (!used.has(key(i, j))) walk(i, j); }
  // Kurze Stummel an Kreuzungen sind Ausdünnungsreste
  edges = edges.filter((e) => !((e.a < 0) !== (e.b < 0) && e.p.length < 1.6 * dist[e.a >= 0 ? e.p[0] : e.p[e.p.length - 1]] + 2));
  const P = (i) => [i % w, (i / w) | 0], dir = (p, end) => { const k = Math.min(p.length - 1, 9), a = P(end ? p[p.length - 1] : p[0]), b = P(end ? p[p.length - 1 - k] : p[k]); const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
  for (let n = 0; n < nodes; n++) for (;;) {
    let best = -0.72, pick = null; const E = [];
    for (const e of edges) { if (e.a === n) E.push([e, false]); if (e.b === n) E.push([e, true]); }
    for (let i = 0; i < E.length; i++) for (let j = i + 1; j < E.length; j++) { if (E[i][0] === E[j][0]) continue; const u = dir(E[i][0].p, E[i][1]), v = dir(E[j][0].p, E[j][1]), c = u[0] * v[0] + u[1] * v[1]; if (c < best) { best = c; pick = [E[i], E[j]]; } }
    if (!pick) break;
    const [[x, xe], [y, ye]] = pick, A = xe ? x.p : x.p.slice().reverse(), B = ye ? y.p.slice().reverse() : y.p;
    edges = edges.filter((e) => e !== x && e !== y); edges.push({ p: A.concat(B), a: xe ? x.a : x.b, b: ye ? y.a : y.b });
  }
  return edges.filter((e) => e.p.length >= minLen || (e.a < 0 && e.b < 0 && dist[e.p[0]] >= 1.5)).map((e) => e.p.map((i) => [(i % w) + 0.5, ((i / w) | 0) + 0.5, Math.max(1, dist[i] * 2 - 0.6)]));
}
/** Linienzeichnung -> bearbeitbare Striche. opt: {sens, level, smooth, minLen, color, keepColor} */
export function traceLines(img, opt, progress = () => {}) {
  const { width: w, height: h, data } = img, m = inkMask(img, opt.sens); progress(0.2);
  const inv = Uint8Array.from(m); despeckle(inv, w, h, opt.speckle ?? 12); progress(0.35);
  const d = distance(inv, w, h), s = thin(inv, w, h); progress(0.7);
  return skeletonStrokes(s, w, h, d, opt.minLen ?? 6).map((pts) => {
    const ws = pts.map((p) => p[2]).sort((a, b) => a - b), size = Math.max(1, ws[(ws.length * 0.6) | 0]), p = []; const c = [0, 0, 0];
    for (const [x, y, q] of pts) { const o = ((y | 0) * w + (x | 0)) * 4; c[0] += data[o]; c[1] += data[o + 1]; c[2] += data[o + 2]; p.push(x, y, Math.max(0.05, Math.min(1, (q / size - 0.28) / 1.15))); }
    return { id: uid(), t: 's', m: [1, 0, 0, 1, 0, 0], p, b: 'feder', c: opt.keepColor ? rgbToHex(...c.map((v) => v / pts.length)) : opt.color, s: size, l: opt.level ?? 2, g: opt.smooth ?? 0.3 };
  });
}
export const trace = (img, opt, progress) => (opt.mode === 'linien' ? traceLines(img, opt, progress) : traceColors(img, opt, progress));
