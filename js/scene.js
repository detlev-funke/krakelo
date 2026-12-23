// Geometrie-Zwischenspeicher, Zeichnen, Treffertest und Begrenzungen aller Elementtypen.
import { mul, inv, apply, scaleOf, emptyBox, addPt, union, grow, hits, boxOf, isEmpty, clipPoly, segDist, inPoly, clamp } from './geom.js';
import { vectorize, sample } from './vectorize.js';
import { brushOf, strokePolys, washPolys, stations, ribbon } from './brushes.js';
import { generate } from './generators.js';
import { hexToRgb, rgba } from './color.js';

const geoCache = new WeakMap(), pathCache = new WeakMap(), subCache = new WeakMap(), boxCache = new WeakMap();
const keep = (map, obj, key, make, max = 5) => {
  let m = map.get(obj); if (!m) map.set(obj, (m = new Map()));
  let v = m.get(key);
  if (v === undefined) { v = make(); if (m.size >= max) m.delete(m.keys().next().value); m.set(key, v); }
  return v;
};
export const strokeGeo = (el, fast) => (fast ? vectorize(el.p, el.l, el.g, true) : keep(geoCache, el.p, el.l + '|' + el.g, () => vectorize(el.p, el.l, el.g)));

/** Pfad-Unterzüge als {curves,cum,press,closed} – für Pfade und Generatoren gleich. */
export function subsOf(el) {
  if (el.t === 'f') return keep(subCache, el.gen, 'x', () => generate(el.gen).map((l) => polySub(l.pts, l.z)), 1);
  return keep(subCache, el.subs, 'x', () => el.subs.map((s) => {
    const c = s.c, o = [];
    for (let i = 2; i + 5 < c.length; i += 6) o.push(c[i - 2], c[i - 1], c[i], c[i + 1], c[i + 2], c[i + 3], c[i + 4], c[i + 5]);
    if (s.z && c.length > 4) { const x = c[c.length - 2], y = c[c.length - 1]; if (Math.hypot(x - c[0], y - c[1]) > 1e-9) o.push(x, y, x, y, c[0], c[1], c[0], c[1]); }
    return { curves: o, closed: !!s.z, cum: null, press: null };
  }), 1);
}
const polySub = (pts, z) => ({ pts, closed: z });
const HALF = new Float32Array(128).fill(0.5);
function subGeo(s) {
  if (s.cum) return s;
  if (s.pts) {
    const p = s.pts, o = [], n = p.length / 2;
    for (let i = 0; i + 1 < n + (s.closed ? 1 : 0); i++) { const j = (i + 1) % n; o.push(p[i * 2], p[i * 2 + 1], p[i * 2], p[i * 2 + 1], p[j * 2], p[j * 2 + 1], p[j * 2], p[j * 2 + 1]); }
    s.curves = o;
  }
  s.cum = new Float64Array(s.curves.length / 8 + 1).fill(1); s.press = HALF; return s;
}

// ---------- Begrenzungen (lokal) ----------
export function localBox(el) {
  let b = boxCache.get(el); if (b) return b;
  b = emptyBox();
  if (el.t === 's') {
    const c = strokeGeo(el).curves; for (let i = 0; i < c.length; i += 2) addPt(b, c[i], c[i + 1]);
    b = grow(b, (el.s / 2) * brushOf(el.b).max * (el.b === 'aqua' ? 1.35 : 1));
  } else if (el.t === 'p' || el.t === 'f') {
    for (const s of subsOf(el)) { const c = s.pts || s.curves; for (let i = 0; i < c.length; i += 2) addPt(b, c[i], c[i + 1]); }
    if (el.k) b = grow(b, el.s / 2);
  } else if (el.t === 'i') b = [0, 0, el.w, el.h];
  else if (el.t === 't') { const m = textLayout(el); b = [0, 0, m.w, m.h]; }
  else if (el.t === 'g') for (const c of el.c) b = union(b, boxOf(c.m, localBox(c)));
  boxCache.set(el, b); return b;
}
export const worldBox = (el, m) => boxOf(m ? mul(m, el.m) : el.m, localBox(el));
export const boxOfAll = (els) => els.reduce((b, e) => union(b, worldBox(e)), emptyBox());

let mctx;
export const FONTS = { hand: '"Segoe Print","Bradley Hand","Chalkboard SE","Comic Sans MS",cursive', sans: 'system-ui,sans-serif', serif: 'Georgia,serif', mono: 'ui-monospace,monospace' };
export const fontOf = (el) => `${el.s}px ${FONTS[el.f] || FONTS.sans}`;
export function textLayout(el) {
  mctx ||= document.createElement('canvas').getContext('2d');
  mctx.font = `100px ${FONTS[el.f] || FONTS.sans}`;
  const lines = el.tx.split('\n'), lh = el.s * 1.3;
  return { lines, lh, w: Math.max(el.s * 0.3, ...lines.map((l) => (mctx.measureText(l).width * el.s) / 100)), h: lh * lines.length };
}

// ---------- Texturen ----------
const tiles = new Map();
function grainTile(hex, cover) {
  const key = hex + cover; let c = tiles.get(key);
  if (c) return c;
  const n = 192; c = document.createElement('canvas'); c.width = c.height = n;
  const x = c.getContext('2d'), d = x.createImageData(n, n), [r, g, b] = hexToRgb(hex), v = noiseField(n);
  for (let i = 0; i < n * n; i++) { d.data[i * 4] = r; d.data[i * 4 + 1] = g; d.data[i * 4 + 2] = b; d.data[i * 4 + 3] = 255 * clamp((v[i] - cover) * 3.4 + 0.5, 0.06, 1); }
  x.putImageData(d, 0, 0);
  if (tiles.size > 40) tiles.delete(tiles.keys().next().value);
  tiles.set(key, c); return c;
}
let field;
function noiseField(n) {
  if (field) return field;
  let s = 1234567; const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const a = Float32Array.from({ length: n * n }, rnd), f = new Float32Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    let t = 0; for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) t += a[((y + j) % n) * n + ((x + i) % n)];
    f[y * n + x] = clamp((t / 4 - 0.5) * 1.7 + 0.5, 0, 1);
  }
  return (field = f);
}
const sprites = new Map();
function spraySprite(hex) {
  let c = sprites.get(hex); if (c) return c;
  c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  for (const [t, a] of [[0, 0.34], [0.3, 0.2], [0.6, 0.07], [1, 0]]) g.addColorStop(t, rgba(hex, a));
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  if (sprites.size > 40) sprites.delete(sprites.keys().next().value);
  sprites.set(hex, c); return c;
}

const toPath = (polys) => { const P = new Path2D(); for (const p of polys) { P.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) P.lineTo(p[i], p[i + 1]); P.closePath(); } return P; };
const tf = (polys, S, view) => polys.map((p) => { const o = new Array(p.length); for (let i = 0; i < p.length; i += 2) { o[i] = S[0] * p[i] + S[2] * p[i + 1] + S[4]; o[i + 1] = S[1] * p[i] + S[3] * p[i + 1] + S[5]; } return clipPoly(o, view); }).filter((p) => p.length > 5);

const DEEP = 24000;
let washA, washB;
const scratch = (c, w, h) => { c ||= document.createElement('canvas'); if (c.width < w || c.height < h) { c.width = Math.max(c.width, w); c.height = Math.max(c.height, h); } return c; };

/**
 * Zeichnet ein Element. S: lokale -> Gerätepixel. env: {w,h (Gerätepixel), assets, dark, fast}
 */
export function drawEl(ctx, el, S0, env, alpha = 1) {
  const S = mul(S0, el.m), k = scaleOf(S);
  if (!(k > 0) || !Number.isFinite(k)) return;
  const lb = localBox(el); if (isEmpty(lb)) return;
  const sb = boxOf(S, lb), view = [0, 0, env.w, env.h];
  if (!hits(sb, view) || Math.max(sb[2] - sb[0], sb[3] - sb[1]) < 0.25) return;
  const a = alpha * (el.o ?? 1);
  if (el.t === 'g') { for (const c of el.c) drawEl(ctx, c, S, env, a); return; }
  ctx.globalAlpha = a;
  const deep = Math.max(sb[2] - sb[0], sb[3] - sb[1]) > DEEP;
  if (el.t === 's') drawStroke(ctx, el, S, k, env, deep, sb, a);
  else if (el.t === 'p' || el.t === 'f') drawPath(ctx, el, S, k, env, deep);
  else if (el.t === 'i') drawImg(ctx, el, S, env);
  else if (el.t === 't') {
    const m = textLayout(el); ctx.setTransform(S[0], S[1], S[2], S[3], S[4], S[5]);
    ctx.font = fontOf(el); ctx.fillStyle = el.c; ctx.textBaseline = 'middle';
    m.lines.forEach((t, i) => ctx.fillText(t, 0, m.lh * (i + 0.5)));
  }
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
}
const visLocal = (S, env, pad) => grow(boxOf(inv(S), [0, 0, env.w, env.h]), pad);

function drawStroke(ctx, el, S, k, env, deep, sb, a) {
  const br = brushOf(el.b), bucket = 2 ** Math.ceil(Math.log2(k)), hw = (el.s / 2) * br.max;
  const geo = strokeGeo(el, env.fast);
  const tol = (deep ? 0.25 / k : 0.2 / bucket), maxLen = br.flat ? Infinity : Math.max(el.s * 0.8, 3 / bucket);
  const runs = () => sample(geo, tol, deep ? visLocal(S, env, hw * 1.4) : null, deep ? Math.max(maxLen, 30 / k) : maxLen);
  const cached = (key, make) => (env.fast ? make() : keep(pathCache, el.p, [key, el.l, el.g, el.b, el.s, bucket].join('|'), make, 8));
  const mult = br.comp === 'multiply' && !env.dark;
  if (br.kind === 'spray') {
    const spr = spraySprite(el.c); ctx.setTransform(S[0], S[1], S[2], S[3], S[4], S[5]);
    const st = deep ? runs().flatMap((r) => stations(r, () => el.s * 0.16)) : cached('st', () => runs().flatMap((r) => stations(r, () => el.s * 0.16)));
    for (const [x, y, p] of st) { const r = (el.s / 2) * br.w(p) * 1.45; ctx.globalAlpha = a * (0.35 + 0.65 * p); ctx.drawImage(spr, x - r, y - r, 2 * r, 2 * r); }
    return;
  }
  if (br.kind === 'wash' && !deep) { drawWash(ctx, el, S, env, sb, a, br, runs, tol, cached, mult); return; }
  if (mult) ctx.globalCompositeOperation = 'multiply';
  let path;
  if (deep) { path = toPath(tf(strokePolys(br, el.s, runs(), tol), S, grow([0, 0, env.w, env.h], 50))); ctx.setTransform(1, 0, 0, 1, 0, 0); }
  else { path = cached('p', () => toPath(strokePolys(br, el.s, runs(), tol))); ctx.setTransform(S[0], S[1], S[2], S[3], S[4], S[5]); }
  ctx.globalAlpha = a * (br.alpha ?? 1) * (br.kind === 'wash' ? 0.5 : 1);
  if (br.kind === 'grain') {
    const pat = ctx.createPattern(grainTile(el.c, br.grain), 'repeat'), q = deep ? 1 : (env.dpr || 1) / bucket;
    pat.setTransform(new DOMMatrix([q, 0, 0, q, 0, 0])); ctx.fillStyle = pat;
  } else ctx.fillStyle = el.c;
  ctx.fill(path);
}

/** Aquarell: Lasurschichten mit ausgefranstem Rand, Pigmentsaum und Körnung. */
function drawWash(ctx, el, S, env, sb, a, br, runs, tol, cached, mult) {
  const x0 = Math.max(0, Math.floor(sb[0] - 2)), y0 = Math.max(0, Math.floor(sb[1] - 2));
  const w = Math.min(env.w, Math.ceil(sb[2] + 2)) - x0, h = Math.min(env.h, Math.ceil(sb[3] + 2)) - y0;
  if (w <= 0 || h <= 0) return;
  const wet = el.w ?? 0.5, seed = (el.p[0] * 131 + el.p[1] * 717 + 1) | 0;
  const paths = cached('w' + wet, () => {
    const r = runs(), t = tol * 1.5, o = [];
    for (let i = 0; i < 3; i++) o.push(toPath(washPolys(br, el.s, r, t, seed + i * 13, 0.1 + wet * 0.34, 1.08 - i * 0.1)));
    o.push(toPath(washPolys(br, el.s, r, t, seed, 0.1 + wet * 0.34, 0.9)));
    return o;
  });
  washA = scratch(washA, w, h);
  const c = washA.getContext('2d');
  c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1; c.clearRect(0, 0, w, h);
  c.setTransform(S[0], S[1], S[2], S[3], S[4] - x0, S[5] - y0);
  let fill = el.c;
  if (el.c2) {
    const n = el.p.length, g = c.createLinearGradient(el.p[0], el.p[1], el.p[n - 3] + 0.01, el.p[n - 2] + 0.01);
    g.addColorStop(0, el.c2); g.addColorStop(0.75, el.c); fill = g;
  }
  c.fillStyle = fill;
  for (let i = 0; i < 3; i++) { c.globalAlpha = 0.42; c.fill(paths[i]); }
  // Innenfläche aufhellen: dunkler Pigmentsaum bleibt am Rand stehen
  c.globalCompositeOperation = 'destination-out'; c.globalAlpha = 0.12 + wet * 0.34; c.fillStyle = '#000'; c.fill(paths[3]);
  const pat = c.createPattern(grainTile('#000000', 0.55), 'repeat'), q = (env.dpr || 1) * 1.3;
  c.setTransform(1, 0, 0, 1, 0, 0); pat.setTransform(new DOMMatrix([q, 0, 0, q, (S[4] - x0) % (192 * q), (S[5] - y0) % (192 * q)]));
  c.globalAlpha = 0.22; c.fillStyle = pat; c.fillRect(0, 0, w, h);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (mult) ctx.globalCompositeOperation = 'multiply';
  ctx.globalAlpha = a * (0.95 - wet * 0.45);
  ctx.drawImage(washA, 0, 0, w, h, x0, y0, w, h);
}

function subPath(s, P) {
  const p = s.pts;
  if (p) { P.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) P.lineTo(p[i], p[i + 1]); }
  else { const c = s.curves; if (!c.length) return; P.moveTo(c[0], c[1]); for (let i = 0; i < c.length; i += 8) P.bezierCurveTo(c[i + 2], c[i + 3], c[i + 4], c[i + 5], c[i + 6], c[i + 7]); }
  if (s.closed) P.closePath();
}
function drawPath(ctx, el, S, k, env, deep) {
  const subs = subsOf(el), src = el.t === 'f' ? el.gen : el.subs;
  if (!deep) {
    const P = keep(pathCache, src, 'P', () => { const q = new Path2D(); for (const s of subs) subPath(s, q); return q; });
    ctx.setTransform(S[0], S[1], S[2], S[3], S[4], S[5]);
    if (el.f) { ctx.fillStyle = el.f; ctx.fill(P, 'evenodd'); }
    if (el.k) { ctx.strokeStyle = el.k; ctx.lineWidth = Math.max(el.s, 0.35 / k); ctx.lineCap = ctx.lineJoin = 'round'; ctx.stroke(P); }
    return;
  }
  const view = grow([0, 0, env.w, env.h], 50), rect = visLocal(S, env, el.s || 0), tol = 0.25 / k;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (el.f) { ctx.fillStyle = el.f; ctx.fill(toPath(tf(subs.map((s) => flatFill(subGeo(s), tol, rect)), S, view)), 'evenodd'); }
  if (el.k) {
    const h = () => Math.max(el.s, 0.35 / k) / 2, polys = [];
    for (const s of subs) for (const r of sample(subGeo(s), tol, rect)) ribbon(r, h, h, tol, polys);
    ctx.fillStyle = el.k; ctx.fill(toPath(tf(polys, S, view)));
  }
}
/** Geschlossener Umriss, außerhalb des Sichtfelds nur grob. */
export function flatFill(g, tol, rect) {
  const o = [], c = g.curves;
  for (let i = 0; i < c.length; i += 8) {
    const r = sample({ curves: c.slice(i, i + 8), cum: [0, 1], press: HALF }, tol, rect);
    o.push(c[i], c[i + 1]);
    for (const q of r) for (let j = 0; j < q.length; j += 3) o.push(q[j], q[j + 1]);
  }
  return o;
}
function drawImg(ctx, el, S, env) {
  const im = env.assets(el.a); if (!im) return;
  const v = boxOf(inv(S), [0, 0, env.w, env.h]);
  const x0 = clamp(v[0], 0, el.w), y0 = clamp(v[1], 0, el.h), x1 = clamp(v[2], 0, el.w), y1 = clamp(v[3], 0, el.h);
  if (x1 <= x0 || y1 <= y0) return;
  const qx = im.width / el.w, qy = im.height / el.h, M = mul(S, [x1 - x0, 0, 0, y1 - y0, x0, y0]);
  ctx.setTransform(M[0], M[1], M[2], M[3], M[4], M[5]);
  ctx.imageSmoothingEnabled = scaleOf(S) / qx < 6;
  ctx.drawImage(im, x0 * qx, y0 * qy, (x1 - x0) * qx, (y1 - y0) * qy, 0, 0, 1, 1);
  ctx.imageSmoothingEnabled = true;
}

// ---------- Treffertest ----------
/** Probepunkte in Weltkoordinaten (für Lasso und Handschrift) */
export function probe(el, m, n = 40) {
  const M = m ? mul(m, el.m) : el.m, o = [];
  if (el.t === 'g') { for (const c of el.c) o.push(...probe(c, M, 16)); return o; }
  const add = (x, y) => o.push(apply(M, x, y));
  if (el.t === 's') { const p = el.p, st = Math.max(1, Math.floor(p.length / 3 / n)); for (let i = 0; i < p.length; i += 3 * st) add(p[i], p[i + 1]); }
  else if (el.t === 'p' || el.t === 'f') {
    const subs = subsOf(el), per = Math.max(2, Math.ceil(n / subs.length));
    for (const s of subs) { const c = s.pts || s.curves, st = Math.max(1, Math.floor(c.length / 2 / per)); for (let i = 0; i < c.length; i += 2 * st) add(c[i], c[i + 1]); if (o.length > 400) break; }
  } else { const b = localBox(el); for (let i = 0; i <= 3; i++) for (let j = 0; j <= 3; j++) add(b[0] + ((b[2] - b[0]) * i) / 3, b[1] + ((b[3] - b[1]) * j) / 3); }
  return o;
}
/** Trifft Punkt (Welt) mit Radius r das Element? */
export function hitEl(el, x, y, r, m) {
  const M = m ? mul(m, el.m) : el.m, k = scaleOf(M);
  if (!k) return false;
  if (el.t === 'g') return hits(boxOf(M, localBox(el)), [x - r, y - r, x + r, y + r]) && el.c.some((c) => hitEl(c, x, y, r, M));
  const [lx, ly] = apply(inv(M), x, y), lr = r / k, b = localBox(el);
  if (!hits(b, [lx - lr, ly - lr, lx + lr, ly + lr])) return false;
  if (el.t === 'i' || el.t === 't') return true;
  if (el.t === 's') {
    const hw = (el.s / 2) * brushOf(el.b).max * 0.7;
    for (const run of sample(strokeGeo(el), Math.max(0.3, lr * 0.2))) {
      if (run.length === 3 && Math.hypot(run[0] - lx, run[1] - ly) < lr + hw) return true;
      for (let i = 3; i < run.length; i += 3) if (segDist(lx, ly, run[i - 3], run[i - 2], run[i], run[i + 1]) < lr + hw) return true;
    }
    return false;
  }
  let inside = false;
  for (const s of subsOf(el)) {
    const p = s.pts || (s.flat ||= flatFill(subGeo(s), Math.max(b[2] - b[0], b[3] - b[1]) / 800, null));
    if (el.f && s.closed && inPoly(p, lx, ly)) inside = !inside;
    const h = lr + (el.k ? el.s / 2 : 0);
    for (let i = 2; i < p.length; i += 2) if (segDist(lx, ly, p[i - 2], p[i - 1], p[i], p[i + 1]) < h) return true;
  }
  return inside;
}

// ---------- Radieren ----------
/**
 * Schneidet aus einem Strich alles heraus, was im Kreis (Welt) um (x,y) liegt.
 * Rückgabe: dasselbe Element (kein Treffer) oder Array der Reststücke.
 */
export function eraseAt(el, x, y, r) {
  if (el.t === 'g') {
    if (!hits(worldBox(el), [x - r, y - r, x + r, y + r])) return el;
    const [lx, ly] = apply(inv(el.m), x, y), lr = r / (scaleOf(el.m) || 1); let ch = false; const c = [];
    for (const e of el.c) { const q = eraseAt(e, lx, ly, lr); if (q === e) c.push(e); else { ch = true; c.push(...q); } }
    return ch ? (c.length ? [{ ...el, c }] : []) : el;
  }
  if (el.t !== 's' || !hitEl(el, x, y, r)) return el;
  const [cx, cy] = apply(inv(el.m), x, y), R = r / scaleOf(el.m);
  let p = el.p, base = el;
  if (el.l === 5) { // erkannte Form: erst in ihre sichtbare Kurve umwandeln
    p = sample(strokeGeo(el), 0.3, null, 6).flat(); base = { ...el, l: 1, g: 0 };
  }
  const out = []; let cur = [];
  const inC = (i) => Math.hypot(p[i] - cx, p[i + 1] - cy) < R;
  const flush = () => { if (cur.length >= 6 || (cur.length && p.length === 3)) out.push(cur); cur = []; };
  if (p.length === 3) return inC(0) || Math.hypot(p[0] - cx, p[1] - cy) < R + el.s / 2 ? [] : el;
  let any = false;
  if (!inC(0)) cur.push(p[0], p[1], p[2]); else any = true;
  for (let i = 3; i < p.length; i += 3) {
    const ax = p[i - 3], ay = p[i - 2], dx = p[i] - ax, dy = p[i + 1] - ay;
    const A = dx * dx + dy * dy, B = 2 * ((ax - cx) * dx + (ay - cy) * dy), C = (ax - cx) ** 2 + (ay - cy) ** 2 - R * R, D = B * B - 4 * A * C;
    if (A > 0 && D > 0) {
      const q = Math.sqrt(D), t0 = (-B - q) / (2 * A), t1 = (-B + q) / (2 * A), at = (t) => [ax + dx * t, ay + dy * t, p[i - 1] + (p[i + 2] - p[i - 1]) * t];
      if (t0 > 0 && t0 < 1) { cur.push(...at(t0)); flush(); any = true; }
      if (t1 > 0 && t1 < 1) { flush(); cur.push(...at(t1)); any = true; }
    }
    if (!inC(i)) cur.push(p[i], p[i + 1], p[i + 2]); else { flush(); any = true; }
  }
  flush();
  if (!any) return el;
  return out.map((q, i) => ({ ...base, id: i ? el.id + 'x' + i + Math.random().toString(36).slice(2, 5) : el.id, p: q }));
}
