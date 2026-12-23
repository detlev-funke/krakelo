// Handschrift -> Text, vollständig auf dem Gerät. Vergleicht Punktwolken samt Strichrichtung, daher ist egal,
// in welcher Reihenfolge und Richtung gezeichnet wurde. Zerlegt Zeilen per dynamischer Programmierung. Für Druckschrift; eigene Zeichen sind anlernbar.
import { resample } from './vectorize.js';

// Oberlänge y=0, Grundlinie y=10, Mittellänge y=4, Unterlänge y=14. @cx,cy,rx,ry,a0,a1 = Bogen
const DOTS = '|1.2,1.2 1.3,1.7|4,1.2 4.1,1.7', CAPD = '|2,-2.6 2.1,-2.1|6,-2.6 6.1,-2.1';
const T = {
  A: ['0,10 4,0 8,10|1.6,6.5 6.4,6.5'], B: ['0,0 0,10|0,0 @2.5,2.4,3,2.4,-90,90 0,4.8 @2.8,7.4,3.4,2.6,-90,90 0,10'],
  C: ['@4,5,4,5,-50,-310'], D: ['0,0 0,10|0,0 @2,5,5,5,-90,90 0,10'], E: ['6,0 0,0 0,10 6,10|0,5 5,5'], F: ['6,0 0,0 0,10|0,5 5,5'],
  G: ['@4,5,4,5,-45,-360 5,5', '@4,5,4,5,-45,-320 7,5.5 4.5,5.5|7,5.5 7,10'], H: ['0,0 0,10|7,0 7,10|0,5 7,5'], I: ['0,0 0,10', '0,0 4,0|2,0 2,10|0,10 4,10'],
  J: ['4,0 4,8 @2,8,2,2,0,160'], K: ['0,0 0,10|6,0 0,6|1.8,4.5 6,10'], L: ['0,0 0,10 5,10'], M: ['0,10 1,0 4.5,7 8,0 9,10', '0,10 0,0 4,6 8,0 8,10'], N: ['0,10 0,0 7,10 7,0'],
  O: ['@4.5,5,4.5,5,-90,270'], P: ['0,10 0,0 @2.5,2.7,3.5,2.7,-90,90 0,5.4'], Q: ['@4.5,5,4.5,5,-90,270|5.5,7 9,10.5'], R: ['0,10 0,0 @2.5,2.6,3.5,2.6,-90,90 0,5.2|2.5,5.2 6.5,10'],
  S: ['6,1.2 4.5,0.1 2.5,0 0.7,1 0.4,2.7 1.6,4.2 3.6,5.2 5.6,6.5 6,8.2 4.8,9.7 2.6,10 0,9'], T: ['0,0 8,0|4,0 4,10'], U: ['0,0 0,6.5 @3.5,6.5,3.5,3.5,180,0 7,0'],
  V: ['0,0 4,10 8,0'], W: ['0,0 2.5,10 5,2 7.5,10 10,0'], X: ['0,0 7,10|7,0 0,10'], Y: ['0,0 3.5,5 7,0|3.5,5 3.5,10'], Z: ['0,0 7,0 0,10 7,10', '0,0 7,0 0,10 7,10|1.5,5 5.5,5'],
  a: ['@2.6,7,2.6,3,-30,-390|5.2,4 5.2,10', '0.5,4.6 2.5,4 4.5,5 4.6,10|4.6,6.6 2,6.8 0.2,8.3 1.4,10 3.4,9.7 4.6,8.2'], b: ['0,0 0,10|@2.7,7,2.7,3,180,540'], c: ['@2.7,7,2.7,3,-45,-315'],
  d: ['@2.6,7,2.6,3,0,360|5.2,0 5.2,10'], e: ['0.1,7 5.2,7 @2.6,7,2.6,3,0,-310'], f: ['4.5,0.6 3,0 1.8,1 1.6,3 1.6,10|0,4 4,4'], g: ['@2.6,7,2.6,3,0,360|5.2,4 5.2,11.5 @2.7,11.5,2.5,2.5,0,150'],
  h: ['0,0 0,10|0,6.5 @2.4,6.4,2.4,2.4,180,360 4.8,10'], i: ['0,4 0,10|0,1.3 0,1.8'], j: ['2,4 2,12 @0.5,12,1.5,1.8,0,120|2,1.3 2,1.8'], k: ['0,0 0,10|4,4 0,7.3|1.3,6.3 4.3,10'], l: ['0,0 0,10', '0,0 0,9 1.5,10'],
  m: ['0,4 0,10|0,6 @2,5.8,2,1.8,180,360 4,10|4,6 @6,5.8,2,1.8,180,360 8,10'], n: ['0,4 0,10|0,6.2 @2.3,6.2,2.3,2.2,180,360 4.6,10'], o: ['@2.7,7,2.7,3,-90,270'], p: ['0,4 0,14|@2.6,7,2.6,3,180,540'],
  q: ['@2.6,7,2.6,3,0,360|5.2,4 5.2,14'], r: ['0,4 0,10|0,6.5 1.5,4.4 3.4,4.2'], s: ['4,4.8 2.5,4 0.8,4.4 0.5,5.8 2,6.8 3.8,7.8 4,9.2 2.5,10 0,9.4'], t: ['1.6,1.5 1.6,8.7 2.6,10 4,9.6|0,4 3.8,4', '1.8,1 1.8,10|0,4 3.6,4'],
  u: ['0,4 0,7.8 @2.4,7.8,2.4,2.2,180,0 4.8,4|4.8,4 4.8,10', '0,4 0,7.8 @2.4,7.8,2.4,2.2,180,0 4.8,4'], v: ['0,4 2.4,10 4.8,4'], w: ['0,4 1.8,10 3.5,5 5.2,10 7,4'], x: ['0,4 4.6,10|4.6,4 0,10'], y: ['0,4 2.5,9.5|5,4 1.2,14'], z: ['0,4 4.6,4 0,10 4.6,10'],
  'ß': ['0,10 0,2.5 @2,2.2,2,2.2,180,360 3.6,3.6 2,4.8 4.6,6.8 4.4,9 2.6,10 1.4,9.8'],
  0: ['@3,5,3,5,-90,270'], 1: ['0,2.6 2.6,0 2.6,10'], 2: ['0.3,2.4 @3,2.6,2.8,2.6,190,390 0,10 6,10'], 3: ['0.4,1 2.5,0 4.8,1 4.8,3.4 2.4,4.7 5,5.8 5.6,7.8 4,9.7 2,10 0,9'], 4: ['4,0 0,6.5 6.2,6.5|4.4,4 4.4,10'],
  5: ['5.5,0 1,0 0.6,4.3 3,3.8 5.4,5.4 5.6,7.8 4,9.7 2,10 0,9.2'], 6: ['4.8,0 1.8,3 0.2,7 @3,7.2,2.8,2.8,180,-180'], 7: ['0,0 6,0 2,10', '0,0 6,0 2,10|1.5,5 5.3,5'], 8: ['3,4.7 @3,2.4,2.3,2.4,90,450 @3,7.3,2.9,2.7,-90,270'], 9: ['@3,3,2.8,3,0,-360 5.6,3.2 5,7.5 3,10'],
  '.': ['0,9.6 0.2,10'], ',': ['0.6,9.3 0,11.5'], '!': ['0,0 0,7|0,9.6 0,10'], '?': ['0.2,2 1.5,0.2 3.8,0.3 4.8,2 3.8,4 2.4,5.3 2.4,7|2.4,9.6 2.4,10'], '-': ['0,6.5 4,6.5'], '+': ['0,6 6,6|3,3 3,9'], '=': ['0,5 5,5|0,7.5 5,7.5'], ':': ['0,5 0,5.4|0,9.6 0,10'], '/': ['4,0 0,10'], '(': ['2,-.5 .3,2.5 0,5 .3,8 2,11'], ')': ['0,-.5 1.7,2.5 2,5 1.7,8 0,11'],
};
T['ä'] = T.a.map((s) => s + DOTS); T['ö'] = T.o.map((s) => s + DOTS); T['ü'] = T.u.map((s) => s + DOTS);
T['Ä'] = T.A.map((s) => s + CAPD); T['Ö'] = T.O.map((s) => s + CAPD); T['Ü'] = T.U.map((s) => s + CAPD);

/** Vorlagentext -> Striche [[x,y,p,…],…] */
export function glyphStrokes(def) {
  return def.split('|').map((s) => {
    const o = [];
    for (const t of s.trim().split(/\s+/)) {
      if (t[0] === '@') {
        const [cx, cy, rx, ry, a, b] = t.slice(1).split(',').map(Number), n = Math.max(6, Math.ceil(Math.abs(b - a) / 18));
        for (let i = 0; i <= n; i++) { const w = ((a + ((b - a) * i) / n) * Math.PI) / 180; o.push(cx + rx * Math.cos(w), cy + ry * Math.sin(w), 0.5); }
      } else { const [x, y] = t.split(',').map(Number); o.push(x, y, 0.5); }
    }
    return o;
  });
}
export const GLYPHS = T;
const N = 32, TURN = 0.16;
/** N Punkte je Zeichen: Lage (mittig, längste Seite = 1) und Strichrichtung, für die Hin und Her gleich sind. dots: Zahl der Punkte (i, ä, !) */
function cloud(strokes, small) {
  const L = strokes.map((s) => { let l = 0; for (let i = 3; i < s.length; i += 3) l += Math.hypot(s[i] - s[i - 3], s[i + 1] - s[i - 2]); return l; }), tot = L.reduce((a, b) => a + b, 0) || 1;
  const box = [Infinity, Infinity, -Infinity, -Infinity], P = []; let dots = 0;
  // Kleine Teile (i-Punkte) bekommen mindestens zwei Punkte
  const cnt = L.map((l) => Math.max(2, Math.round((l / tot) * N))); let d = cnt.reduce((a, b) => a + b, 0) - N;
  while (d) { const i = d > 0 ? cnt.indexOf(Math.max(...cnt)) : L.indexOf(Math.max(...L)); cnt[i] -= Math.sign(d); d -= Math.sign(d); }
  strokes.forEach((s, i) => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (let j = 0; j < s.length; j += 3) { x0 = Math.min(x0, s[j]); y0 = Math.min(y0, s[j + 1]); x1 = Math.max(x1, s[j]); y1 = Math.max(y1, s[j + 1]); }
    box[0] = Math.min(box[0], x0); box[1] = Math.min(box[1], y0); box[2] = Math.max(box[2], x1); box[3] = Math.max(box[3], y1); const dot = Math.max(x1 - x0, y1 - y0) < small; if (dot) dots++;
    if (cnt[i] < 1) return; const r = cnt[i] === 1 ? s.slice(0, 3) : resample(s, cnt[i]), n = r.length / 3;
    for (let j = 0; j < n; j++) { const a = Math.max(0, j - 1) * 3, b = Math.min(n - 1, j + 1) * 3, w = 2 * Math.atan2(r[b + 1] - r[a + 1], r[b] - r[a]), t = dot || a === b ? 0 : TURN; P.push(r[j * 3], r[j * 3 + 1], t * Math.cos(w), t * Math.sin(w)); }
  });
  const k = Math.max(box[2] - box[0], box[3] - box[1], 1e-6), mx = (box[0] + box[2]) / 2, my = (box[1] + box[3]) / 2;
  return { c: Float32Array.from(P, (v, i) => (i % 4 === 0 ? (v - mx) / k : i % 4 === 1 ? (v - my) / k : v)), box, dots, asp: Math.max(0.08, (box[2] - box[0]) / k) / Math.max(0.08, (box[3] - box[1]) / k) };
}
const row = new Float32Array(N);
/** Mittlerer Abstand jedes Punkts zum nächsten der anderen Wolke, in beide Richtungen. Breite wird halb angeglichen. */
function cloudDist(A, B, lim = Infinity) {
  const q = Math.max(0.7, Math.min(1.4, Math.sqrt(B.asp / A.asp))), kx = q > 1 && A.asp >= 1 ? 1 : q, ky = q < 1 && A.asp >= 1 ? 1 / q : 1, a = A.c, b = B.c; let s = 0; row.fill(1e9);
  for (let i = 0; i < N * 4; i += 4) {
    const x = a[i] * kx, y = a[i + 1] * ky, u = a[i + 2], v = a[i + 3]; let m = 1e9;
    for (let j = 0, k = 0; k < N; j += 4, k++) { const d = (x - b[j]) ** 2 + (y - b[j + 1]) ** 2 + (u - b[j + 2]) ** 2 + (v - b[j + 3]) ** 2; if (d < m) m = d; if (d < row[k]) row[k] = d; }
    s += Math.sqrt(m); if (s > lim * 2 * N) return Infinity;
  }
  for (let k = 0; k < N; k++) s += Math.sqrt(row[k]); return s / (2 * N);
}

let base;
const templates = (trained) => {
  base ||= Object.entries(T).flatMap(([ch, v]) => v.map((d) => ({ ch, ...cloud(glyphStrokes(d), 1.6) })));
  return base.concat((trained || []).map((t) => ({ ch: t.ch, own: true, ...cloud(t.s, 1.6) })));
};
/** Trainingsvorlage aus Strichen: normiert auf Zeilenmaße (u = Einheit, b = Grundlinie) */
export const makeSample = (ch, strokes, u, b) => { const x0 = Math.min(...strokes.map((s) => Math.min(...s.filter((_, i) => i % 3 === 0)))); return { ch, s: strokes.map((s) => { const r = resample(s, Math.min(24, Math.max(2, s.length / 3))); return r.map((v, i) => Math.round((i % 3 === 0 ? (v - x0) / u : i % 3 === 1 ? (v - b) / u + 10 : v) * 100) / 100); }) }; };

/** Striche in Zeilen ordnen */
export function lines(strokes) {
  const S = strokes.map((p) => { const b = [Infinity, Infinity, -Infinity, -Infinity]; for (let i = 0; i < p.length; i += 3) { b[0] = Math.min(b[0], p[i]); b[1] = Math.min(b[1], p[i + 1]); b[2] = Math.max(b[2], p[i]); b[3] = Math.max(b[3], p[i + 1]); } return { p, b }; });
  const hs = S.map((s) => s.b[3] - s.b[1]).sort((a, b) => a - b), H = hs[Math.floor(hs.length * 0.7)] || 1, out = [];
  const big = S.filter((s) => s.b[3] - s.b[1] >= H * 0.45), small = S.filter((s) => !big.includes(s));
  for (const s of big.sort((a, b) => a.b[1] + a.b[3] - b.b[1] - b.b[3])) {
    const c = (s.b[1] + s.b[3]) / 2; let l = out.find((q) => c > q.y0 - H * 0.1 && c < q.y1 + H * 0.1 && Math.min(s.b[3], q.y1) - Math.max(s.b[1], q.y0) > 0.35 * Math.min(s.b[3] - s.b[1], q.y1 - q.y0));
    if (!l) out.push((l = { s: [], y0: s.b[1], y1: s.b[3] })); l.s.push(s);
    const m = l.s.map((q) => q.b); l.y0 = Math.min(...m.map((b) => b[1])); l.y1 = Math.max(...m.map((b) => b[3]));
  }
  for (const s of small) { const c = (s.b[1] + s.b[3]) / 2; let l = null, d = Infinity; for (const q of out) { const e = c < q.y0 ? (q.y0 - c) * 0.8 : c > q.y1 ? (c - q.y1) * 1.6 : 0; if (e < d) { d = e; l = q; } } if (!l) out.push((l = { s: [], y0: s.b[1], y1: s.b[3] })); l.s.push(s); }
  out.sort((a, b) => a.y0 + a.y1 - b.y0 - b.y1); for (const l of out) l.s.sort((a, b) => a.b[0] + a.b[2] - b.b[0] - b.b[2]);
  return out;
}
/** Neigung (dx je dy): die Scherung, bei der die Striche am besten übereinander stehen */
export function slantOf(strokes) {
  const y = strokes.flatMap((s) => s.filter((_, i) => i % 3 === 1)), hs = strokes.map((s) => { let a = Infinity, b = -Infinity; for (let i = 1; i < s.length; i += 3) { a = Math.min(a, s[i]); b = Math.max(b, s[i]); } return b - a; }).sort((a, b) => a - b), H = hs[Math.floor(hs.length * 0.7)];
  if (strokes.length < 4 || !H || y.length < 12) return 0;
  const P = strokes.flatMap((s) => { const r = resample(s, Math.max(2, Math.min(60, Math.round((s.length / 3) * 1.5)))), o = []; for (let i = 3; i < r.length; i += 3) { const l = Math.hypot(r[i] - r[i - 3], r[i + 1] - r[i - 2]); o.push([(r[i] + r[i - 3]) / 2, (r[i + 1] + r[i - 2]) / 2, l]); } return o; });
  let best = 0, m = -1; for (let k = -6; k <= 14; k++) { const t = k / 20, h = new Map(); for (const [x, y, l] of P) { const v = (x + y * t) / (H * 0.07), i = Math.floor(v), f = v - i; h.set(i, (h.get(i) || 0) + l * (1 - f)); h.set(i + 1, (h.get(i + 1) || 0) + l * f); } let s = 0; for (const v of h.values()) s += v * v; s *= 1 - Math.abs(t) * 0.25; if (s > m) { m = s; best = t; } }
  return best;
}
// Seltene Zeichen müssen besser passen als häufige
const RARE = Object.fromEntries([...[...'=:!?()/+-'].map((c) => [c, 0.012]), ...[...'QXYqxy'].map((c) => [c, 0.008])]);
const kind = (c) => (/[0-9]/.test(c) ? 1 : /\p{Ll}/u.test(c) ? 2 : /\p{Lu}/u.test(c) ? 3 : 0);
/** Kosten eines Übergangs zwischen Nachbarzeichen eines Worts: Großbuchstaben mitten im Wort, Ziffern neben Buchstaben und Satzzeichen davor sind selten */
const step = (a, b) => { const p = kind(a), q = kind(b); return /[.,!?]/.test(a) && q > 1 ? 0.05 : !p || !q ? 0 : p === 2 && q === 3 ? 0.05 : (p === 1) !== (q === 1) ? 0.035 : a === 'I' && q === 2 ? 0.01 : 0; };
/** Erkennt Text. Ergebnis: {text, chars:[{ch, strokes, norm (aufgerichtet), u, b, score}]} */
export function recognize(strokes, trained = []) {
  const tm = templates(trained), text = [], chars = [], sl = slantOf(strokes), orig = new Map();
  const up = strokes.map((p) => { const q = sl ? p.map((v, i) => (i % 3 === 0 ? v + p[i + 1] * sl : v)) : p; orig.set(q, p); return q; });
  for (const l of lines(up)) {
    const S = l.s, n = S.length, y0 = Math.min(...S.map((s) => s.b[1])), y1 = Math.max(...S.map((s) => s.b[3])), H = Math.max(y1 - y0, 1), seg = new Map();
    const segOf = (i, k) => {
      const key = i * 8 + k; if (seg.has(key)) return seg.get(key);
      const g = S.slice(i, i + k), b = [Math.min(...g.map((s) => s.b[0])), Math.min(...g.map((s) => s.b[1])), Math.max(...g.map((s) => s.b[2])), Math.max(...g.map((s) => s.b[3]))]; let r = null;
      let gap = 0, reach = g[0].b[2]; for (const s of g.slice(1)) { gap = Math.max(gap, s.b[0] - reach); reach = Math.max(reach, s.b[2]); }
      if (gap < H * 0.12 && b[2] - b[0] < H * 1.9) {
        const c = cloud(g.map((s) => s.p), H * 0.14), cand = []; let lim = Infinity;
        // Nur Vorlagen weiterverfolgen, die nicht viel schlechter sind als die beste
        for (const t of tm) { const d = cloudDist(c, t, lim) * (t.own ? 0.8 : 1); if (d === Infinity) continue; cand.push({ t, d: d + 0.05 * Math.abs(c.dots - t.dots) + (RARE[t.ch] || 0) }); lim = Math.min(lim, d + 0.11); }
        r = { b, g, gap: Math.max(0, gap / H), cand: cand.filter((x) => x.d < lim + 0.05).sort((a, z) => a.d - z.d).slice(0, 30) };
      }
      seg.set(key, r); return r;
    };
    /** Beste Zerlegung bei Zeilenmaß u, Grundlinie b0 + slope·x */
    const solve = (u, b0, slope) => {
      const at = Array.from({ length: n + 1 }, () => []); at[0] = [{ cost: 0, ch: ' ', s: null }];
      for (let e = 1; e <= n; e++) {
        const all = new Map();
        for (let k = 1; k <= Math.min(5, e); k++) {
          const s = segOf(e - k, k), prev = at[e - k]; if (!s || !prev.length) continue;
          const base = b0 + slope * (s.b[0] + s.b[2]) * 0.5, top = (s.b[1] - base) / u + 10, bot = (s.b[3] - base) / u + 10, w = (s.b[2] - s.b[0]) / u, by = new Map();
          for (const { t, d } of s.cand) { const m = d + 0.02 * (Math.abs(top - t.box[1]) + Math.abs(bot - t.box[3])) + 0.045 * Math.abs(Math.log((w + 1.5) / (t.box[2] - t.box[0] + 1.5))), o = by.get(t.ch); if (!o || m < o.m) by.set(t.ch, { m, t }); }
          for (const [ch, { m, t }] of [...by].sort((a, z) => a[1].m - z[1].m).slice(0, 8)) {
            let c = Infinity, from = null; for (const p of prev) { const far = p.s && s.b[0] - p.s.b[2] > u * 3.4, v = p.cost + (p.s && !far ? step(p.ch, ch) : 0); if (v < c) { c = v; from = p; } }
            c += m * (1 + 0.45 * (k - 1)) + 0.035 + s.gap * 0.3; const o = all.get(ch); if (!o || c < o.cost) all.set(ch, { cost: c, ch, m, t, s, from });
          }
        }
        at[e] = [...all.values()].sort((a, z) => a.cost - z.cost).slice(0, 8);
      }
      const end = at[n][0]; if (!end) return null; const path = []; for (let p = end; p.s; p = p.from) path.unshift(p); return { cost: end.cost, path, u, b0, slope };
    };
    let best = null; const keep = (r) => { if (r && r.cost < (best?.cost ?? Infinity)) best = r; };
    // Zeilenhöhe deuten: welche Längen (Ober-/Unterlänge) kommen vor?
    for (const [a, z] of [[0, 10], [4, 10], [0, 14], [4, 14], [-2.6, 10], [0, 11.5], [1.2, 10], [1.2, 14]]) { const u = H / (z - a); keep(solve(u, y1 - (z - 10) * u, 0)); }
    if (!best) continue;
    // Aus den erkannten Zeichen Größe, Grundlinie und deren Schräglage genauer bestimmen und noch einmal lesen
    for (let it = 0; it < 2; it++) { const f = fitLine(best.path); if (!f || f.u < best.u * 0.7 || f.u > best.u * 1.4 || Math.abs(f.slope) > 0.2) break; const c = best.cost; keep(solve(f.u, f.b0, f.slope)); if (best.cost >= c) break; }
    const { u } = best, line = best.path.map(({ ch, m, s }) => { const g = s.g.map((q) => orig.get(q.p)), b = [Infinity, Infinity, -Infinity, -Infinity]; for (const p of g) for (let i = 0; i < p.length; i += 3) { b[0] = Math.min(b[0], p[i]); b[1] = Math.min(b[1], p[i + 1]); b[2] = Math.max(b[2], p[i]); b[3] = Math.max(b[3], p[i + 1]); } return { ch, score: m, strokes: g, norm: s.g.map((q) => q.p), b: best.b0 + best.slope * (s.b[0] + s.b[2]) * 0.5, u, box: b, at: s.b }; });
    context(line);
    let t = ''; line.forEach((c, i) => { if (i && c.at[0] - line[i - 1].at[2] > u * 3.4) { t += ' '; c.space = true; } t += c.ch; chars.push(c); if (!i && chars.length > 1) c.nl = true; });
    text.push(t);
  }
  return { text: text.join('\n'), chars };
}
/** Ausgleichsrechnung: gemessene Ober-/Unterkanten = b0 + slope·x + u·(Vorlage − 10) */
function fitLine(path) {
  const A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], B = [0, 0, 0]; if (path.length < 3) return null; const x0 = path[0].s.b[0];
  for (const { s, t } of path) for (const [y, ty] of [[s.b[1], t.box[1]], [s.b[3], t.box[3]]]) { const v = [1, (s.b[0] + s.b[2]) / 2 - x0, ty - 10]; for (let i = 0; i < 3; i++) { B[i] += v[i] * y; for (let j = 0; j < 3; j++) A[i][j] += v[i] * v[j]; } }
  const det = (m) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]), D = det(A); if (Math.abs(D) < 1e-6) return null;
  const [b, slope, u] = [0, 1, 2].map((k) => det(A.map((q, i) => q.map((v, j) => (j === k ? B[i] : v)))) / D); return u > 0 ? { u, slope, b0: b - slope * x0 } : null;
}
/** Verwechslungen über Nachbarzeichen auflösen (0/O, 1/l/I, 5/S …) */
function context(row) {
  const D = /[0-9]/, A = /\p{L}/u, dig = { O: '0', o: '0', l: '1', I: '1', S: '5', Z: '2', z: '2', B: '8' }, let_ = { 0: 'O', 1: 'l', 5: 'S', 2: 'Z' };
  row.forEach((c, i) => {
    const wide = (j) => (row[j] && Math.abs(j < i ? c.at[0] - row[j].at[2] : row[j].at[0] - c.at[2]) < c.u * 3.4 ? row[j].ch : ''), p = wide(i - 1), n = wide(i + 1);
    if (dig[c.ch] && (D.test(p) || D.test(n)) && !A.test(p) && !(A.test(n) && !dig[n])) c.ch = dig[c.ch];
    else if (let_[c.ch] && A.test(p + n) && !D.test(p + n)) c.ch = let_[c.ch] === 'O' && /\p{Ll}/u.test(p) ? 'o' : let_[c.ch];
    if (c.ch === 'I' && /\p{Ll}/u.test(p)) c.ch = 'l';
    // Am Wortanfang sehen l und I gleich aus: vor Selbstlauten steht im Deutschen fast immer l (los, lies), sonst I (Igel, Insel)
    else if (/[lI]/.test(c.ch) && !p && /\p{Ll}/u.test(n)) c.ch = /[aeiouäöü]/.test(n) ? 'l' : 'I'; else if (c.ch === 'l' && !p && A.test(n)) c.ch = 'I';
  });
}
/** Nutzt die Handschrifterkennung des Betriebssystems, falls der Browser sie anbietet (z. B. ChromeOS). */
export async function recognizeNative(strokes) {
  if (!navigator.createHandwritingRecognizer) return null;
  try {
    const r = await navigator.createHandwritingRecognizer({ languages: ['de'] }), d = r.startDrawing({ recognitionType: 'text', inputType: 'stylus', alternatives: 1 });
    for (const p of strokes) { const s = new HandwritingStroke(); for (let i = 0; i < p.length; i += 3) s.addPoint({ x: p[i], y: p[i + 1] }); d.addStroke(s); }
    const q = await d.getPrediction(); r.finish(); return q?.[0]?.text || null;
  } catch { return null; }
}
