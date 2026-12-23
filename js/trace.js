// Bilder vektorisieren: Farbflächen (Quantisierung + Konturen) oder Linien (Skelett -> Striche).
import { vectorize } from './vectorize.js';
import { rgbToHex } from './color.js';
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
  if (!S.length) return { labels: new Uint8Array(N).fill(255), palette: [] };
  const D = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 * 1.6 + (a[2] - b[2]) ** 2 * 1.6;
  const C = [S[(r() * S.length) | 0]], dist = S.map((s) => D(s, C[0]));
  while (C.length < k) { // K-Means++
    let t = r() * dist.reduce((a, b) => a + b, 0), i = 0; if (t <= 0) break;
    while (i < S.length - 1 && (t -= dist[i]) > 0) i++;
    C.push(S[i]); S.forEach((s, j) => { dist[j] = Math.min(dist[j], D(s, S[i])); });
  }
  const near = (c) => { let b = 0, bd = Infinity; for (let j = 0; j < C.length; j++) { const d = D(c, C[j]); if (d < bd) { bd = d; b = j; } } return b; };
  for (let it = 0; it < 14; it++) {
    const s = C.map(() => [0, 0, 0, 0]);
    for (const c of S) { const q = s[near(c)]; q[0] += c[0]; q[1] += c[1]; q[2] += c[2]; q[3]++; }
    s.forEach((q, j) => { if (q[3]) C[j] = [q[0] / q[3], q[1] / q[3], q[2] / q[3]]; });
  }
  const lut = new Int16Array(32768).fill(-1), labels = new Uint8Array(N), sum = C.map(() => [0, 0, 0, 0]);
  for (let i = 0; i < N; i++) {
    const o = i * 4; if (data[o + 3] <= 127) { labels[i] = 255; continue; }
    const key = ((data[o] >> 3) << 10) | ((data[o + 1] >> 3) << 5) | (data[o + 2] >> 3);
    if (lut[key] < 0) lut[key] = near(oklab(data[o], data[o + 1], data[o + 2]));
    const l = (labels[i] = lut[key]), q = sum[l]; q[0] += data[o]; q[1] += data[o + 1]; q[2] += data[o + 2]; q[3]++;
  }
  return { labels, palette: sum.map((q) => (q[3] ? rgbToHex(q[0] / q[3], q[1] / q[3], q[2] / q[3]) : null)) };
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
const loopSub = (loop, detail, smooth) => {
  const raw = []; for (let i = 0; i < loop.length; i += 2) raw.push(loop[i], loop[i + 1], 0.5);
  raw.push(loop[0], loop[1], 0.5);
  const g = vectorize(raw, detail, smooth).curves, c = [g[0], g[1]];
  for (let i = 0; i < g.length; i += 8) for (let j = 2; j < 8; j++) c.push(Math.round(g[i + j] * 100) / 100);
  return { c, z: true };
};
/** Farbflächen. opt: {colors, detail: 1..4, smooth, speckle, bg} -> Pfadelemente */
export function traceColors(img, opt, progress = () => {}) {
  const { width: w, height: h } = img, { labels, palette } = quantize(img, opt.colors); progress(0.25);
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
