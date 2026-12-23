// Handschrift -> Text, vollständig auf dem Gerät. Punktwolken-Vergleich ($P-Verfahren) mit
// Segmentierung per dynamischer Programmierung. Für Druckschrift; eigene Zeichen sind anlernbar.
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
const N = 28;
function cloud(strokes) {
  const L = strokes.map((s) => { let l = 0; for (let i = 3; i < s.length; i += 3) l += Math.hypot(s[i] - s[i - 3], s[i + 1] - s[i - 2]); return l; }), tot = L.reduce((a, b) => a + b, 0) || 1;
  const box = [Infinity, Infinity, -Infinity, -Infinity], P = [];
  // Kleine Teile (i-Punkte) bekommen mindestens zwei Punkte
  let cnt = L.map((l) => Math.max(2, Math.round((l / tot) * N))), d = cnt.reduce((a, b) => a + b, 0) - N;
  while (d) { const i = d > 0 ? cnt.indexOf(Math.max(...cnt)) : L.indexOf(Math.max(...L)); cnt[i] -= Math.sign(d); d -= Math.sign(d); }
  strokes.forEach((s, i) => {
    for (let j = 0; j < s.length; j += 3) { box[0] = Math.min(box[0], s[j]); box[1] = Math.min(box[1], s[j + 1]); box[2] = Math.max(box[2], s[j]); box[3] = Math.max(box[3], s[j + 1]); }
    if (cnt[i] < 1) return; const r = cnt[i] === 1 ? s.slice(0, 3) : resample(s, cnt[i]); for (let j = 0; j < r.length; j += 3) P.push(r[j], r[j + 1]);
  });
  const k = Math.max(box[2] - box[0], box[3] - box[1], 1e-6); let cx = 0, cy = 0;
  for (let i = 0; i < P.length; i += 2) { cx += P[i]; cy += P[i + 1]; } cx /= P.length / 2; cy /= P.length / 2;
  return { c: Float32Array.from(P, (v, i) => (v - (i % 2 ? cy : cx)) / k), box };
}
function match(A, B, start, lim) {
  const used = new Uint8Array(N); let s = 0, i = start, w = 1;
  do {
    let m = Infinity, q = 0;
    for (let j = 0; j < N; j++) if (!used[j]) { const d = (A[i * 2] - B[j * 2]) ** 2 + (A[i * 2 + 1] - B[j * 2 + 1]) ** 2; if (d < m) { m = d; q = j; } }
    used[q] = 1; s += w * Math.sqrt(m); w -= 1 / N; if (s > lim) return s; i = (i + 1) % N;
  } while (i !== start);
  return s;
}
function cloudDist(A, B, best = Infinity) { let m = best; for (let i = 0; i < N; i += 7) m = Math.min(m, match(A, B, i, m), match(B, A, i, m)); return m / (N / 2); }

let base;
const templates = (trained) => {
  base ||= Object.entries(T).flatMap(([ch, v]) => v.map((d) => ({ ch, ...cloud(glyphStrokes(d)) })));
  return base.concat((trained || []).map((t) => ({ ch: t.ch, own: true, ...cloud(t.s) })));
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
/** Erkennt Text. Ergebnis: {text, chars:[{ch, strokes, u, b, score}]} */
export function recognize(strokes, trained = []) {
  const tm = templates(trained), text = [], chars = [];
  for (const l of lines(strokes)) {
    const S = l.s, n = S.length, y0 = Math.min(...S.map((s) => s.b[1])), y1 = Math.max(...S.map((s) => s.b[3])), H = Math.max(y1 - y0, 1), seg = new Map();
    const segOf = (i, k) => {
      const key = i * 8 + k; if (seg.has(key)) return seg.get(key);
      const g = S.slice(i, i + k), b = [Math.min(...g.map((s) => s.b[0])), Math.min(...g.map((s) => s.b[1])), Math.max(...g.map((s) => s.b[2])), Math.max(...g.map((s) => s.b[3]))]; let r = null;
      let gap = 0, reach = g[0].b[2]; for (const s of g.slice(1)) { gap = Math.max(gap, s.b[0] - reach); reach = Math.max(reach, s.b[2]); }
      if (gap < H * 0.07 && b[2] - b[0] < H * 1.9) { const c = cloud(g.map((s) => s.p)); r = { b, g, cand: tm.map((t) => ({ t, d: cloudDist(c.c, t.c) * (t.own ? 0.85 : 1) })).sort((a, z) => a.d - z.d).slice(0, 26) }; }
      seg.set(key, r); return r;
    };
    let best = null;
    // Zeilenhöhe deuten: welche Längen (Ober-/Unterlänge) kommen vor?
    for (const [a, z] of [[0, 10], [4, 10], [0, 14], [4, 14], [-2.6, 10], [0, 11.5], [1.2, 10], [1.2, 14]]) {
      const u = H / (z - a), base0 = y1 - (z - 10) * u, cost = [0], from = [];
      for (let e = 1; e <= n; e++) {
        cost[e] = Infinity;
        for (let k = 1; k <= Math.min(4, e); k++) {
          const s = segOf(e - k, k); if (!s || cost[e - k] === Infinity) continue;
          const top = (s.b[1] - base0) / u + 10, bot = (s.b[3] - base0) / u + 10, w = (s.b[2] - s.b[0]) / u; let m = Infinity, c = null;
          for (const { t, d } of s.cand) {
            const q = d + 0.045 * (Math.abs(top - t.box[1]) + Math.abs(bot - t.box[3])) + 0.09 * Math.abs(Math.log((w + 1.5) / (t.box[2] - t.box[0] + 1.5)));
            if (q < m) { m = q; c = t.ch; }
          }
          const v = cost[e - k] + m * (1 + 0.35 * (k - 1)) + 0.07; if (v < cost[e]) { cost[e] = v; from[e] = { k, ch: c, m }; }
        }
      }
      if (cost[n] < (best?.cost ?? Infinity)) best = { cost: cost[n], from, u, b: base0 };
    }
    if (!best) continue;
    const row = []; for (let e = n; e > 0; e -= best.from[e].k) { const f = best.from[e], s = segOf(e - f.k, f.k); row.unshift({ ch: f.ch, score: f.m, strokes: s.g.map((q) => q.p), b: best.b, u: best.u, box: s.b }); }
    context(row);
    let t = ''; row.forEach((c, i) => { if (i && c.box[0] - row[i - 1].box[2] > best.u * 3.4) { t += ' '; c.space = true; } t += c.ch; chars.push(c); if (!i && chars.length > 1) c.nl = true; });
    text.push(t);
  }
  return { text: text.join('\n'), chars };
}
/** Verwechslungen über Nachbarzeichen auflösen (0/O, 1/l/I, 5/S …) */
function context(row) {
  const D = /[0-9]/, A = /\p{L}/u, dig = { O: '0', o: '0', l: '1', I: '1', S: '5', Z: '2', z: '2', B: '8' }, let_ = { 0: 'O', 1: 'l', 5: 'S', 2: 'Z' };
  row.forEach((c, i) => {
    const wide = (j) => (row[j] && Math.abs(j < i ? c.box[0] - row[j].box[2] : row[j].box[0] - c.box[2]) < c.u * 3.4 ? row[j].ch : ''), p = wide(i - 1), n = wide(i + 1);
    if (dig[c.ch] && (D.test(p) || D.test(n)) && !A.test(p) && !(A.test(n) && !dig[n])) c.ch = dig[c.ch];
    else if (let_[c.ch] && A.test(p + n) && !D.test(p + n)) c.ch = let_[c.ch] === 'O' && /\p{Ll}/u.test(p) ? 'o' : let_[c.ch];
    if (c.ch === 'I' && /\p{Ll}/u.test(p)) c.ch = 'l'; else if (c.ch === 'l' && !p && /\p{L}/u.test(n)) c.ch = 'I';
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
