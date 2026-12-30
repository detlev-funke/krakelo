// Geometrie-Zwischenspeicher, Zeichnen, Treffertest und Begrenzungen aller Elementtypen.
import { mul, inv, apply, scaleOf, emptyBox, addPt, union, grow, hits, boxOf, isEmpty, clipPoly, inPoly, clamp, segDist, I } from './geom.js';
import { vectorize, sample } from './vectorize.js';
import { brushOf, strokePolys, washPolys, washBand, bandOf, stampStations, ribbon } from './brushes.js';
import { generate } from './generators.js';
import { hexToRgb, rgba } from './color.js';
import { stufe, kornMaske, maskeVor } from './korn.js';
import { grobBox } from './spur.js';
import { gussBox, acrylFarbe, zeichneAcryl } from './acryl.js';
import { ringe, drin } from './flaeche.js';
import { istNass, rechenbar, nassBox, zeichneNass, herkunft } from './aquarell.js';
import { fuelle } from './muster.js';
import { formGeo } from './form.js';

const geoCache = new WeakMap(), pathCache = new WeakMap(), subCache = new WeakMap(), boxCache = new WeakMap();
const keep = (map, obj, key, make, max = 5) => {
  let m = map.get(obj); if (!m) map.set(obj, (m = new Map()));
  let v = m.get(key);
  if (v === undefined) { v = make(); if (m.size >= max) m.delete(m.keys().next().value); m.set(key, v); }
  return v;
};
const geoArt = (el) => el.fo || el.l + '|' + el.g;
export const strokeGeo = (el) => keep(geoCache, el.p, geoArt(el), () => (el.fo ? formGeo(el) : vectorize(el.p, el.l, el.g)));
/** Feinheitsstufe, mit der ein Element unter der Abbildung S gezeichnet wird */
export const feinheit = (S) => 2 ** Math.ceil(Math.log2(stretch(S)));
/** Geometrie eines Strichs hinterlegen, die beim Zeichnen schon entstanden ist */
export const kennt = (el, geo) => { keep(geoCache, el.p, geoArt(el), () => geo); return el; };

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
/** Umrisse einer Fläche als {c, z}, auch eines Ornaments. Dieselbe Liste, solange sich nichts ändert */
const formen = new WeakMap();
export function formVon(el) { if (el.t !== 'f') return el.subs; let o = formen.get(el.gen); if (!o) formen.set(el.gen, (o = subsOf(el).map(({ pts: p }) => { const c = [p[0], p[1]]; for (let i = 2; i < p.length; i += 2) c.push(p[i - 2], p[i - 1], p[i], p[i + 1], p[i], p[i + 1]); return { c, z: true }; }))); return o; }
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
/** Echte Grenzen kubischer Kurven über ihre Extremstellen; Kontrollpunkte lägen oft weit draußen */
function addCurves(b, c) {
  for (let i = 0; i < c.length; i += 8) {
    addPt(b, c[i], c[i + 1]); addPt(b, c[i + 6], c[i + 7]);
    for (let k = 0; k < 2; k++) {
      const p = c[i + k], q = c[i + k + 2], r = c[i + k + 4], s = c[i + k + 6]; if (Math.min(q, r) >= b[k] && Math.max(q, r) <= b[k + 2]) continue;
      const A = s - 3 * r + 3 * q - p, B = 2 * (r - 2 * q + p), C = q - p, D = Math.sqrt(Math.max(0, B * B - 4 * A * C)), Q = -0.5 * (B + (B < 0 ? -D : D));
      for (const t of [Q / A, C / Q]) if (t > 0 && t < 1) { const u = 1 - t, v = u * u * u * p + 3 * u * u * t * q + 3 * u * t * t * r + t * t * t * s; if (v < b[k]) b[k] = v; if (v > b[k + 2]) b[k + 2] = v; }
    }
  }
}
export function localBox(el) {
  let b = boxCache.get(el); if (b) return b;
  b = emptyBox();
  if (istNass(el)) b = nassBox(el);
  else if (el.t === 's') {
    const g = strokeGeo(el), br = brushOf(el.b); addCurves(b, g.curves);
    // Größter vorkommender Druck bestimmt die Breite, sonst sitzt der Auswahlrahmen zu weit weg
    let p = 0; for (const v of g.press) if (v > p) p = v;
    const w = br.max * (br.id === 'aqua' ? 1.35 : 1) * (br.w.length > 1 ? 1 : br.w(p) / br.w(1)); b = grow(b, (el.s / 2) * (br.id === 'ranke' ? Math.max(w, 3.1) : w));
  } else if (el.t === 'p' || el.t === 'f') {
    for (const s of subsOf(el)) if (s.pts) for (let i = 0; i < s.pts.length; i += 2) addPt(b, s.pts[i], s.pts[i + 1]); else addCurves(b, s.curves);
    if (el.k) b = grow(b, el.s / 2);
  } else if (el.t === 'i') b = [0, 0, el.w, el.h];
  else if (el.t === 't') { const m = textLayout(el); b = [0, 0, m.w, m.h]; }
  else if (el.t === 'a') b = gussBox(el);
  else if (el.t === 'g') for (const c of el.c) b = union(b, boxOf(c.m, localBox(c)));
  boxCache.set(el, b); return b;
}
const kerne = new WeakMap();
/** Wie localBox, aber ohne die Breite der Linien: danach wird gemessen */
export function kernBox(el) {
  if (!['s', 'p', 'f', 'g'].includes(el.t)) return localBox(el); let b = kerne.get(el); if (b) return b; b = emptyBox();
  if (el.t === 'g') for (const c of el.c) b = union(b, boxOf(c.m, kernBox(c))); else if (el.t === 's') addCurves(b, strokeGeo(el).curves);
  else for (const s of subsOf(el)) if (s.pts) for (let i = 0; i < s.pts.length; i += 2) addPt(b, s.pts[i], s.pts[i + 1]); else addCurves(b, s.curves);
  kerne.set(el, b); return b;
}
const kernW = new WeakMap();
/** Genauer Rahmen in Weltkoordinaten ohne Linienbreite, auch bei gedrehten Rundungen */
export function kernWelt(el, T) {
  if (!T) { let b = kernW.get(el); if (!b) kernW.set(el, (b = kernWelt(el, el.m))); return b; }
  if (el.t === 'g') { let b = emptyBox(); for (const c of el.c) b = union(b, kernWelt(c, mul(T, c.m))); return b; }
  const teile = el.t === 's' ? [strokeGeo(el)] : ['p', 'f'].includes(el.t) ? subsOf(el) : null; if (!teile) return boxOf(T, localBox(el)); const b = emptyBox();
  for (const { pts, curves } of teile) { const q = pts || curves, n = q.length, w = new Float64Array(n); for (let i = 0; i < n; i += 2) { const [x, y] = apply(T, q[i], q[i + 1]); w[i] = x; w[i + 1] = y; if (pts) addPt(b, x, y); } if (!pts) addCurves(b, w); }
  return b;
}
const grobe = new WeakMap();
/**
 * Rahmen, der sicher groß genug ist, ohne das Element auszurechnen. So kostet von vielen Elementen nur das etwas, was zu sehen ist.
 */
export function sichtBox(el) {
  if (el.t !== 's' && el.t !== 'a' && el.t !== 'g') return localBox(el);
  let b = boxCache.get(el) || grobe.get(el); if (b) return b;
  if (el.t === 'a') { b = grobBox(el.ops); if (el.form) { const f = ringe(el.form).b; b = [Math.max(b[0], f[0]), Math.max(b[1], f[1]), Math.min(b[2], f[2]), Math.min(b[3], f[3])]; } }
  else if (el.t === 'g') { b = emptyBox(); for (const c of el.c) b = union(b, boxOf(c.m, sichtBox(c))); }
  else { b = emptyBox(); for (let i = 0; i < el.p.length; i += 3) addPt(b, el.p[i], el.p[i + 1]); b = grow(b, el.s * Math.max(1.6, brushOf(el.b).max * 0.7) + 4 + Math.max(b[2] - b[0], b[3] - b[1]) * 0.1); if (el.nei) b[3] += el.s * 1.2 * el.nei; }
  if (el.fl && el.n) for (const f of el.fl) b = union(b, grow(ringe(f.s).b, 3)); grobe.set(el, b); return b;
}
export const zuSehen = (el, S, r) => hits(boxOf(mul(S, el.m), sichtBox(el)), r);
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
function spraySprite(hex, n = 64) {
  let c = sprites.get(hex + n); if (c) return c;
  c = document.createElement('canvas'); c.width = c.height = n;
  const x = c.getContext('2d'), g = x.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
  for (const [t, a] of FALL) g.addColorStop(t, rgba(hex, a));
  x.fillStyle = g; x.fillRect(0, 0, n, n);
  if (sprites.size > 40) sprites.delete(sprites.keys().next().value);
  sprites.set(hex + n, c); return c;
}

const toPath = (polys) => { const P = new Path2D(); for (const p of polys) { P.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) P.lineTo(p[i], p[i + 1]); P.closePath(); } return P; };
const tf = (polys, S, view) => polys.map((p) => { const o = new Array(p.length); for (let i = 0; i < p.length; i += 2) { o[i] = S[0] * p[i] + S[2] * p[i + 1] + S[4]; o[i + 1] = S[1] * p[i] + S[3] * p[i + 1] + S[5]; } return clipPoly(o, view); }).filter((p) => p.length > 5);

const DEEP = 24000;
let washA, kornA;
const scratch = (c, w, h) => { c ||= document.createElement('canvas'); if (c.width < w || c.height < h) { c.width = Math.max(c.width, w); c.height = Math.max(c.height, h); } return c; };

const stock = []; let stage = 0;
/** Halbdurchsichtige Gruppe: erst für sich zeichnen, dann als Ganzes auflegen, damit Überlappungen nicht durchscheinen */
function drawGroup(ctx, el, S, env, a, sb) { fuerSich(ctx, S, env, sb, 'source-over', a, (c, T, e) => { for (const k of el.c) drawEl(c, k, T, e); }); }
/** Zeichnet mit male() auf eine eigene durchsichtige Fläche und legt sie mit Deckkraft a und Mischmodus art auf */
function fuerSich(ctx, S, env, sb, art, a, male) {
  const q = env.clip || [0, 0, env.w, env.h], x = Math.max(q[0], Math.floor(sb[0] - 2)), y = Math.max(q[1], Math.floor(sb[1] - 2)), w = Math.min(q[2], Math.ceil(sb[2] + 2)) - x, h = Math.min(q[3], Math.ceil(sb[3] + 2)) - y;
  if (w <= 0 || h <= 0 || a <= 0) return;
  // Nur so groß wie nötig: Eine große Fläche bei jeder kleinen Gruppe zu kopieren wäre langsam
  const t = (stock[stage] ||= document.createElement('canvas')), fit = (n, m) => (n < m || n > 2 * m + 64 ? m : n), W = fit(t.width, w), H = fit(t.height, h); if (t.width !== W || t.height !== H) { t.width = W; t.height = H; }
  const c = t.getContext('2d'), T = [S[0], S[1], S[2], S[3], S[4] - x, S[5] - y]; c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.beginPath(); c.rect(0, 0, w, h); c.clip(); c.clearRect(0, 0, w, h);
  stage++; try { male(c, T, { ...env, w, h, clip: null, nur: null, leer: true }); } finally { stage--; c.restore(); }
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = art; ctx.globalAlpha = a; ctx.drawImage(t, 0, 0, w, h, x, y, w, h); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
}

// ---------- Radierspuren ----------
// el.rad: Liste von Spuren {r, p, m}, die der Radierer durch das Element gezogen hat: Linienzug p mit runden Enden und Radius r in
// Elementkoordinaten. m bildet dorthin ab, falls das Element verzerrt ist und der runde Radierer darin eine Ellipse wäre.
const nackte = new WeakMap();
/** Dasselbe Element ohne Radierspuren */
export const nackt = (el) => { if (!el.rad) return el; let n = nackte.get(el); if (!n) { n = { ...el }; delete n.rad; nackte.set(el, n); } return n; };
function drawRadiert(ctx, el, S0, env, alpha, sb) {
  fuerSich(ctx, S0, env, sb, ((el.t === 's' && brushOf(el.b).comp) || el.fu?.a === 'aqua') && !env.dark ? 'multiply' : 'source-over', 1, (c, T, e) => {
    drawEl(c, nackt(el), T, e, alpha); c.globalCompositeOperation = 'destination-out'; c.globalAlpha = 1; c.strokeStyle = c.fillStyle = '#000'; c.lineCap = c.lineJoin = 'round';
    for (const { r, p, m } of el.rad) {
      const G = mul(T, m ? mul(el.m, m) : el.m), k = m ? 1 : scaleOf(G), at = (i) => (m ? [p[i], p[i + 1]] : apply(G, p[i], p[i + 1])); if (m) c.setTransform(...G); else c.setTransform(1, 0, 0, 1, 0, 0);
      c.beginPath(); if (p.length < 4) { c.arc(...at(0), r * k, 0, 7); c.fill(); continue; }
      c.moveTo(...at(0)); for (let i = 2; i < p.length; i += 2) c.lineTo(...at(i)); c.lineWidth = 2 * r * k; c.stroke();
    }
  });
}
const aufSpur = (rad, x, y) => rad.some(({ r, p, m }) => { const [u, v] = m ? apply(inv(m), x, y) : [x, y]; if (p.length < 4) return Math.hypot(u - p[0], v - p[1]) < r; for (let i = 2; i < p.length; i += 2) if (segDist(u, v, p[i - 2], p[i - 1], p[i], p[i + 1]) < r) return true; return false; });
const genau = (v) => +v.toPrecision(8);
/** Radiert genau dort, wo der Radierer entlangfährt, auch nur einen Teil der Breite. pts: Weltpunkte dieses Stücks, offen: Elemente, deren letzte Spur weitergeht */
export function eraseSpur(el, pts, r, offen, m) {
  if (el.t === 'a' || (el.n && rechenbar(el))) { let q = el; for (const [x, y] of pts) { const s = radiereNass(q, x, y, r, m); if (s === q) continue; if (!s.length) return []; q = s[0]; } return q === el ? el : [q]; }
  const M = m ? mul(m, el.m) : el.m, box = pts.reduce((b, [x, y]) => { addPt(b, x - r, y - r); addPt(b, x + r, y + r); return b; }, emptyBox()); if (!hits(boxOf(M, sichtBox(el)), box)) { offen.delete(el.id); return el; }
  if (el.t === 'g') { let ch = false; const c = []; for (const e of el.c) { const q = eraseSpur(e, pts, r, offen, M); if (q === e) c.push(e); else { ch = true; c.push(...q); } } return ch ? (c.length ? [{ ...el, c }] : []) : el; }
  // Ohne die alten Spuren prüfen: Wer in einer Lücke steht, radiert daneben weiter
  if (!pts.some(([x, y]) => hitEl(nackt(el), x, y, r, m, 1))) { offen.delete(el.id); return el; }
  const a = Math.hypot(M[0], M[1]), b = Math.hypot(M[2], M[3]), rund = Math.abs(a - b) < 1e-3 * a && Math.abs(M[0] * M[2] + M[1] * M[3]) < 1e-3 * a * b, J = inv(M), L = [M[0], M[1], M[2], M[3], 0, 0];
  const ort = ([x, y]) => (rund ? apply(J, x, y) : [x - M[4], y - M[5]]).map(genau), rad = el.rad || [], weiter = offen.has(el.id) && rad.length; offen.add(el.id); offen.alle?.add(el.id);
  if (weiter) { const s = rad.at(-1); return [{ ...el, rad: [...rad.slice(0, -1), { ...s, p: [...s.p, ...ort(pts.at(-1))] }] }]; }
  const von = ort(pts[0]), bis = ort(pts.at(-1)); return [{ ...el, rad: [...rad, { r: genau(rund ? r / a : r), p: von[0] === bis[0] && von[1] === bis[1] ? von : [...von, ...bis], ...(!rund && { m: inv(L).map(genau) }) }] }];
}
/** Räumt weg, wovon nach dem Radieren nichts mehr zu sehen ist. ids: Elemente, die der Radierer berührt hat */
export function ohneReste(el, assets, ids) {
  if (el.t === 'g') { const c = el.c.flatMap((e) => ohneReste(e, assets, ids)); return c.length === el.c.length && c.every((e, i) => e === el.c[i]) ? [el] : c.length ? [{ ...el, c }] : []; }
  if (!el.rad || !ids.has(el.id) || (el.t === 'i' && !assets(el.a))) return [el]; const b = localBox(el), w = b[2] - b[0], h = b[3] - b[1], k = 320 / Math.max(w, h); if (!(k > 0 && k < Infinity)) return [el];
  const c = Object.assign(document.createElement('canvas'), { width: Math.ceil(w * k) + 2, height: Math.ceil(h * k) + 2 }), x = c.getContext('2d', { willReadFrequently: true });
  drawEl(x, { ...el, o: 1, m: I }, [k, 0, 0, k, 1 - b[0] * k, 1 - b[1] * k], { w: c.width, h: c.height, dpr: 1, assets, leer: true, spaet: true }); const d = x.getImageData(0, 0, c.width, c.height).data; for (let i = 3; i < d.length; i += 4) if (d[i] > 5) return [el]; return [];
}
export function drawEl(ctx, el, S0, env, alpha = 1) {
  const S = mul(S0, el.m), k = scaleOf(S);
  if (!(k > 0) || !Number.isFinite(k)) return;
  const view = [0, 0, env.w, env.h]; if (!hits(boxOf(S, sichtBox(el)), view)) return;
  const lb = localBox(el); if (isEmpty(lb)) return; const sb = boxOf(S, lb);
  if (!hits(sb, view) || Math.max(sb[2] - sb[0], sb[3] - sb[1]) < 0.25) return;
  const a = alpha * (el.o ?? 1);
  if (el.rad) { drawRadiert(ctx, el, S0, env, alpha, sb); return; }
  // Nasse Farbe wird gerechnet. Bis ihr Bild fertig ist, steht der einfache Strich da. Die Deckkraft eines Strichs ist dort seine Pigmentmenge.
  if (el.n && rechenbar(el) && zeichneNass(ctx, el, S, env, el.t === 'g' ? a : alpha)) return;
  if (el.t === 'g') { if (a < 1) drawGroup(ctx, el, S, env, a, sb); else for (const c of el.c) drawEl(ctx, c, S, env); return; }
  ctx.globalAlpha = a;
  const deep = Math.max(sb[2] - sb[0], sb[3] - sb[1]) > DEEP;
  if (el.t === 's') drawStroke(ctx, el, S, k, env, deep, sb, a);
  else if (el.t === 'p' || el.t === 'f') { if (a < 1 && el.f && el.fu?.h) drawGroup(ctx, { c: [deckend(el)] }, S, env, a, sb); else drawPath(ctx, el, S, k, env, deep); }
  else if (el.t === 'i') drawImg(ctx, el, S, env);
  else if (el.t === 'a') { if (el.form) { ctx.save(); formClip(ctx, el, S, env, deep); } zeichneAcryl(ctx, el, S, env, a); if (el.form) ctx.restore(); }
  else if (el.t === 't') {
    const m = textLayout(el); ctx.setTransform(S[0], S[1], S[2], S[3], S[4], S[5]);
    ctx.font = fontOf(el); ctx.fillStyle = el.c; ctx.textBaseline = 'middle';
    m.lines.forEach((t, i) => ctx.fillText(t, 0, m.lh * (i + 0.5)));
  }
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
}
/** Dieselbe Fläche ohne Deckkraft und Lage: Grund und Muster liegen übereinander und werden zusammen durchsichtig */
const deckende = new WeakMap(), deckend = (el) => { let v = deckende.get(el); if (!v) { v = { ...el, m: I }; delete v.o; deckende.set(el, v); } return v; };
const visLocal = (S, env, pad = 0) => grow(boxOf(inv(S), [-2, -2, env.w + 2, env.h + 2]), pad);
/** Größte Streckung einer Matrix: maßgeblich für die Feinheit bei ungleich skalierten Elementen */
const stretch = (m) => { const e = (m[0] + m[3]) / 2, f = (m[0] - m[3]) / 2, g = (m[1] + m[2]) / 2, h = (m[1] - m[2]) / 2; return Math.hypot(e, h) + Math.hypot(f, g); };
/** Abtasttoleranz bei tiefem Zoom; nie feiner als die Rechengenauigkeit der Koordinaten */
const deepTol = (K, lb) => Math.max(0.25 / K, Math.max(...lb.map(Math.abs)) * 4e-15);
const SCREEN = (env) => grow([0, 0, env.w, env.h], 50);

/** Körnung, die am Strich haftet: Musterursprung = Elementursprung, um ganze Kacheln verschoben (Rechengenauigkeit). */
function grainMatrix(S, q, n) {
  const A = [S[0] * q, S[1] * q, S[2] * q, S[3] * q], d = (A[0] * A[3] - A[1] * A[2]) * n || 1;
  const u = Math.round((A[3] * S[4] - A[2] * S[5]) / d) * n, v = Math.round((A[0] * S[5] - A[1] * S[4]) / d) * n;
  return new DOMMatrix([...A, S[4] - A[0] * u - A[2] * v, S[5] - A[1] * u - A[3] * v]);
}

function drawStroke(ctx, el, S, k, env, deep, sb, a) {
  const br = brushOf(el.b), K = stretch(S), bucket = feinheit(S), lb = localBox(el), geo = strokeGeo(el), W = !deep && el.wuchs?.b === bucket ? el.wuchs : null; // entsteht gerade
  const tol = deep ? deepTol(K, lb) : 0.2 / bucket, rect = deep ? visLocal(S, env) : null, scale = br.id === 'ranke' ? 0.45 : 1;
  const maxLen = br.flat ? Infinity : Math.max(el.s * 0.8, (deep ? 30 : 3) / (deep ? K : bucket));
  const runs = (len = maxLen, band = bandOf(br, el.s, scale)) => sample(geo, tol, rect, len, deep ? band : null);
  const cached = (key, make, b = bucket) => {
    const name = (z) => [key, el.l, el.g, el.b, el.s, z].join('|');
    // Während des Zoomens reicht ein Umriss der Nachbarstufe, der genaue folgt beim Stillstand
    if (env.grob && b) { const m = pathCache.get(el.p); for (const z of [b, b / 2, b * 2, b / 4, b * 4]) { const v = m?.get(name(z)); if (v) return v; } }
    return keep(pathCache, el.p, name(b), make, 8);
  };
  // Stempelorte hängen nie vom Zoom ab, sonst wandern Perlen und Blätter beim Verschieben
  const places = () => W ? W.st : cached('st', () => stampStations(br, el.s, sample(geo, Math.min(0.2, el.s * 0.02), null, el.s * 0.8)), 0);
  const mult = br.comp === 'multiply' && !env.dark;
  if (br.kind === 'spray') { drawSpray(ctx, el, S, K, env, a, br, places()); return; }
  if (br.kind === 'wash' && el.n && env.spaet && (env.wasch ??= 40) <= 0) { // Sehr viele auf einmal: bis die Farbe gerechnet ist, genügt die Fläche
    if (mult) ctx.globalCompositeOperation = 'multiply'; ctx.setTransform(S[0], S[1], S[2], S[3], S[4], S[5]); ctx.globalAlpha = a * 0.6; ctx.lineWidth = el.s * br.w(0.5); ctx.lineCap = ctx.lineJoin = 'round'; ctx.strokeStyle = el.c;
    ctx.stroke(keep(pathCache, el.p, 'mitte', () => { const P = new Path2D(), p = el.p, d = Math.max(3, 3 * Math.floor(p.length / 90)); P.moveTo(p[0], p[1]); for (let i = d; i < p.length; i += d) P.lineTo(p[i], p[i + 1]); P.lineTo(p[p.length - 3] + 0.01, p[p.length - 2]); return P; }, 8)); return;
  }
  if (br.kind === 'wash') { const t = performance.now(); drawWash(ctx, el, S, env, sb, a, br, runs, tol, cached, mult, deep ? rect : null, K); if (env.wasch) env.wasch -= Math.max(performance.now() - t, ((Math.min(env.w, sb[2]) - Math.max(0, sb[0])) * (Math.min(env.h, sb[3]) - Math.max(0, sb[1]))) / 3e3); return; }
  if (mult) ctx.globalCompositeOperation = 'multiply';
  const st = br.kind === 'stamp' && !W ? places() : null; let path;
  if (W) { const I = env.nur && inv(S); path = W.pfad(env.nur && env.nur.map((r) => boxOf(I, r))); ctx.setTransform(S[0], S[1], S[2], S[3], S[4], S[5]); }
  else if (deep) { path = toPath(tf(strokePolys(br, el.s, br.id === 'perlen' ? [] : runs(), tol, rect, st), S, SCREEN(env))); ctx.setTransform(1, 0, 0, 1, 0, 0); }
  else { path = cached('p', () => toPath(strokePolys(br, el.s, runs(), tol, null, st))); ctx.setTransform(S[0], S[1], S[2], S[3], S[4], S[5]); }
  ctx.globalAlpha = a * (br.alpha ?? 1);
  if (br.kind === 'grain') {
    const q = kornMass(env, K), f = env.spaet ? 1 : stufe(q * K);
    if (f > 1) { for (const r of env.nur || [null]) kornFein(ctx, el, S, env, r ? [Math.max(sb[0], r[0]), Math.max(sb[1], r[1]), Math.min(sb[2], r[2]), Math.min(sb[3], r[3])] : sb, br, path, q, f, deep); return; }
    const pat = ctx.createPattern(grainTile(el.c, br.grain), 'repeat');
    pat.setTransform(deep ? grainMatrix(S, q, 192) : new DOMMatrix([q, 0, 0, q, 0, 0])); ctx.fillStyle = pat;
  } else ctx.fillStyle = el.c;
  ctx.fill(path);
}

/** Größe einer Kornzelle am Strich. env.mass: So viel größer als die Bildschirmgröße wird ausgegeben, das Korn wächst dann mit der Zeichnung mit, statt in Stufen zu springen */
const kornMass = (env, K) => (env.dpr || 1) / (env.mass || 1) / 2 ** Math.ceil(Math.log2(K / (env.mass || 1)));
/** Rechnet für die Ausgabe in Happen voraus, was dieses Element an feiner Körnung braucht */
export function* kornVor(el, S0, env) {
  const S = mul(S0, el.m); if (el.t === 'g' && !el.n) for (const c of el.c) yield* kornVor(c, S, env); if (el.t !== 's') return;
  const br = brushOf(el.b), K = stretch(S), f = br.kind === 'grain' ? stufe(kornMass(env, K) * K) : br.kind === 'wash' && !el.n ? stufe(env.dpr * 1.3) : 1; if (f > 1) yield* maskeVor(noiseField(192), 192, br.grain || 0.55, f);
}
/** Kreide und Bleistift in der Ausgabe: Eine fein gerechnete Maske für alle Farben, erst danach kommt die Farbe hinein */
function kornFein(ctx, el, S, env, sb, br, path, q, f, deep) {
  const x = Math.max(0, Math.floor(sb[0] - 2)), y = Math.max(0, Math.floor(sb[1] - 2)), w = Math.min(env.w, Math.ceil(sb[2] + 2)) - x, h = Math.min(env.h, Math.ceil(sb[3] + 2)) - y; if (w <= 0 || h <= 0) return;
  const c = (kornA = scratch(kornA, w, h)).getContext('2d'), pat = c.createPattern(kornMaske(noiseField(192), 192, br.grain, f), 'repeat'), M = deep ? grainMatrix(S, q, 192) : new DOMMatrix([q, 0, 0, q, 0, 0]);
  c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'source-over'; c.clearRect(0, 0, w, h); c.setTransform(...(deep ? [1, 0, 0, 1, -x, -y] : [S[0], S[1], S[2], S[3], S[4] - x, S[5] - y]));
  pat.setTransform(M.scale(1 / f)); c.fillStyle = pat; c.fill(path); c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'source-atop'; c.fillStyle = el.c; c.fillRect(0, 0, w, h);
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(kornA, 0, 0, w, h, x, y, w, h);
}

const FALL = [[0, 0.34], [0.3, 0.2], [0.6, 0.07], [1, 0]];
const sprayAlpha = (t) => { if (t >= 1) return 0; let i = 0; while (t > FALL[i + 1][0]) i++; const [u, a] = FALL[i], [v, b] = FALL[i + 1]; return a + ((b - a) * (t - u)) / (v - u); };
let fog;
function drawSpray(ctx, el, S, K, env, a, br, st) {
  const rOf = (p) => (el.s / 2) * br.w(p) * 1.45, v = visLocal(S, env); if (env.orte && el.wuchs) st = st.slice(...env.orte);
  if (env.nur) { const I = inv(S), rs = env.nur.map((r) => boxOf(I, r)); st = st.filter(([x, y, p]) => { const r = rOf(p); return rs.some((q) => x + r > q[0] && x - r < q[2] && y + r > q[1] && y - r < q[3]); }); }
  if (rOf(1) * K < (env.spaet ? 2000 : 12000)) { // Der grobe Nebel unten hängt am Ausschnitt und passte in der Ausgabe nicht aneinander
    const spr = spraySprite(el.c, env.spaet ? 64 : clamp(2 ** Math.ceil(Math.log2(rOf(1) * K)), 64, 1024)); ctx.setTransform(S[0], S[1], S[2], S[3], S[4], S[5]);
    for (const [x, y, p] of st) { const r = rOf(p); if (x + r < v[0] || x - r > v[2] || y + r < v[1] || y - r > v[3]) continue; ctx.globalAlpha = a * (0.35 + 0.65 * p); ctx.drawImage(spr, x - r, y - r, 2 * r, 2 * r); }
    return;
  }
  // Riesige Sprühpunkte sprengen die Rechengenauigkeit der Grafikkarte: Nebel grob ausrechnen und weich vergrößern
  const n = 48; fog ||= document.createElement('canvas'); fog.width = fog.height = n;
  const x = fog.getContext('2d'), d = x.createImageData(n, n), [R, G, B] = hexToRgb(el.c), I = inv(S);
  const near = st.map(([X, Y, p]) => [X, Y, rOf(p), a * (0.35 + 0.65 * p)]).filter(([X, Y, r]) => X + r > v[0] && X - r < v[2] && Y + r > v[1] && Y - r < v[3]);
  if (!near.length) return;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const [X, Y] = apply(I, ((i - 0.5) / (n - 2)) * env.w, ((j - 0.5) / (n - 2)) * env.h); let t = 1;
    for (const [u, w, r, o] of near) { const q = Math.hypot(X - u, Y - w) / r; if (q < 1) t *= 1 - o * sprayAlpha(q); }
    const o = (j * n + i) * 4; d.data[o] = R; d.data[o + 1] = G; d.data[o + 2] = B; d.data[o + 3] = 255 * (1 - t);
  }
  x.putImageData(d, 0, 0); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1;
  ctx.drawImage(fog, 1, 1, n - 2, n - 2, 0, 0, env.w, env.h);
}

/** Aquarell: Lasurschichten mit ausgefranstem Rand, Pigmentsaum und Körnung. */
function drawWash(ctx, el, S, env, sb, a, br, runs, tol, cached, mult, rect, K) {
  const q0 = env.clip || [0, 0, env.w, env.h], x0 = Math.max(q0[0], Math.floor(sb[0] - 2)), y0 = Math.max(q0[1], Math.floor(sb[1] - 2));
  const w = Math.min(q0[2], Math.ceil(sb[2] + 2)) - x0, h = Math.min(q0[3], Math.ceil(sb[3] + 2)) - y0;
  if (w <= 0 || h <= 0) return;
  const wet = el.w ?? 0.5, amp = 0.1 + wet * 0.34, layers = [1.08, 0.98, 0.88, 0.9];
  // Der Rand braucht Stützstellen passend zur Ausfransung, sonst wird er kantig
  const len = (z) => Math.max(Math.min(el.s * 0.8, 0.5 * Math.sqrt(el.s / z)), 1.5 / z);
  const make = (r, g) => washPolys(br, el.s, r, tol * 1.5, 0, amp, g, rect);
  const paths = rect ? layers.map((g) => toPath(tf(make(runs(len(K), washBand(br, el.s, amp, g)), g), S, SCREEN(env))))
    : cached('w' + wet, () => { const r = runs(len(0.2 / tol)); return layers.map((g) => toPath(make(r, g))); });
  washA = scratch(washA, w, h);
  const c = washA.getContext('2d');
  c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1; c.clearRect(0, 0, w, h);
  if (rect) c.setTransform(1, 0, 0, 1, -x0, -y0); else c.setTransform(S[0], S[1], S[2], S[3], S[4] - x0, S[5] - y0);
  let fill = el.c;
  if (el.c2) {
    const n = el.p.length, T = (x, y) => (rect ? apply(S, x, y) : [x, y]), g = c.createLinearGradient(...T(el.p[0], el.p[1]), ...T(el.p[n - 3] + 0.01, el.p[n - 2] + 0.01));
    g.addColorStop(0, el.c2); g.addColorStop(0.75, el.c); fill = g;
  }
  c.fillStyle = fill;
  for (let i = 0; i < 3; i++) { c.globalAlpha = 0.42; c.fill(paths[i]); }
  // Innenfläche aufhellen: dunkler Pigmentsaum bleibt am Rand stehen
  c.globalCompositeOperation = 'destination-out'; c.globalAlpha = 0.12 + wet * 0.34; c.fillStyle = '#000'; c.fill(paths[3]);
  const q = (env.dpr || 1) * 1.3, f = env.spaet ? 1 : stufe(q), pat = c.createPattern(f > 1 ? kornMaske(noiseField(192), 192, 0.55, f) : grainTile('#000000', 0.55), 'repeat');
  c.setTransform(1, 0, 0, 1, 0, 0); pat.setTransform(new DOMMatrix([q / f, 0, 0, q / f, (S[4] - x0) % (192 * q), (S[5] - y0) % (192 * q)]));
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
/** Beschneidet alles Folgende auf el.form */
function formClip(ctx, el, S, env, deep) {
  const subs = subsOf({ t: 'p', subs: el.form }); let P; if (deep) { const lb = ringe(el.form).b, rect = visLocal(S, env), tol = deepTol(stretch(S), lb); P = toPath(tf(subs.map((s) => flatFill(subGeo(s), tol, rect)), S, SCREEN(env))); ctx.setTransform(1, 0, 0, 1, 0, 0); }
  else { P = keep(pathCache, el.form, 'P', () => { const q = new Path2D(); for (const s of subs) subPath(s, q); return q; }); ctx.setTransform(S[0], S[1], S[2], S[3], S[4], S[5]); } ctx.clip(P, 'evenodd');
}
function drawPath(ctx, el, S, k, env, deep) {
  const subs = subsOf(el), src = el.t === 'f' ? el.gen : el.subs;
  if (!deep) {
    const P = keep(pathCache, src, 'P', () => { const q = new Path2D(); for (const s of subs) subPath(s, q); return q; });
    ctx.setTransform(S[0], S[1], S[2], S[3], S[4], S[5]);
    if (el.f) { if (el.fu) { fuelle(ctx, el, P, S, S, localBox(el), env, drawEl); ctx.setTransform(S[0], S[1], S[2], S[3], S[4], S[5]); } else { ctx.fillStyle = el.f; ctx.fill(P, 'evenodd'); } }
    if (el.k) { ctx.strokeStyle = el.k; ctx.lineWidth = Math.max(el.s, 0.35 / k); ctx.lineCap = ctx.lineJoin = 'round'; ctx.stroke(P); }
    return;
  }
  const view = SCREEN(env), rect = visLocal(S, env), tol = deepTol(stretch(S), localBox(el));
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (el.f) { const P = toPath(tf(subs.map((s) => flatFill(subGeo(s), tol, rect)), S, view)); if (el.fu) { fuelle(ctx, el, P, S, I, localBox(el), env, drawEl); ctx.setTransform(1, 0, 0, 1, 0, 0); } else { ctx.fillStyle = el.f; ctx.fill(P, 'evenodd'); } }
  if (el.k) {
    const w = Math.max(el.s, 0.35 / k) / 2, h = () => w, band = () => [w, w, w, w], polys = [];
    for (const s of subs) for (const r of sample(subGeo(s), tol, rect, Infinity, band)) ribbon(r, h, h, tol, polys, rect);
    ctx.fillStyle = el.k; ctx.fill(toPath(tf(polys, S, view)));
  }
}
/** Geschlossener Umriss, außerhalb des Sichtfelds nur grob (aber lückenlos, sonst schneiden Sehnen durchs Bild). */
export function flatFill(g, tol, rect) {
  const o = []; for (const q of sample(g, tol, rect, Infinity, null, true)) for (let j = 0; j < q.length; j += 3) o.push(q[j], q[j + 1]);
  return o;
}
function drawImg(ctx, el, S, env) {
  const im = env.assets(el.a); if (!im) return;
  const qx = im.width / el.w, qy = im.height / el.h, r = env.spaet ? 0 : 4 * Math.max(1 / scaleOf(S), 1 / Math.min(qx, qy)), v = boxOf(inv(S), [0, 0, env.w, env.h]); // r: Nachbarn mitlesen, sonst gäbe es Nähte zwischen Kacheln
  const x0 = clamp(v[0] - r, 0, el.w), y0 = clamp(v[1] - r, 0, el.h), x1 = clamp(v[2] + r, 0, el.w), y1 = clamp(v[3] + r, 0, el.h);
  if (x1 <= x0 || y1 <= y0) return;
  const M = mul(S, [x1 - x0, 0, 0, y1 - y0, x0, y0]);
  ctx.setTransform(M[0], M[1], M[2], M[3], M[4], M[5]);
  ctx.imageSmoothingEnabled = !env.spaet || scaleOf(S) / qx < 6; if (!env.spaet) ctx.imageSmoothingQuality = 'high';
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
  } else if (el.t === 'a') { const b = localBox(el); for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) { const x = b[0] + ((b[2] - b[0]) * i) / 8, y = b[1] + ((b[3] - b[1]) * j) / 8; if (!wegRadiert(el, x, y) && inForm(el, x, y) && acrylFarbe(el, x, y)) add(x, y); }
  } else { const b = localBox(el); for (let i = 0; i <= 3; i++) for (let j = 0; j <= 3; j++) add(b[0] + ((b[2] - b[0]) * i) / 3, b[1] + ((b[3] - b[1]) * j) / 3); }
  return o;
}
/** Abstand (Welt) eines Punkts zur Strecke zwischen lokalen Punkten, abzüglich der halben Breite h (lokal) in dieser Richtung */
function gap(M, x, y, ax, ay, bx, by, h) {
  const [X, Y] = apply(M, ax, ay), [U, V] = apply(M, bx, by), dx = U - X, dy = V - Y, l = dx * dx + dy * dy;
  const t = l ? clamp(((x - X) * dx + (y - Y) * dy) / l, 0, 1) : 0, ex = x - X - t * dx, ey = y - Y - t * dy, d = Math.hypot(ex, ey);
  return d ? d - (h * Math.hypot(M[0] * ex + M[1] * ey, M[2] * ex + M[3] * ey)) / d : 0;
}
const inForm = (el, x, y) => !el.form || drin(el.form, x, y);
/** Trifft Punkt (Welt) mit Radius r das Element? */
export function hitEl(el, x, y, r, m, wide = 0.7) {
  const M = m ? mul(m, el.m) : el.m;
  if (!scaleOf(M)) return false;
  // Der Kreis der Welt ist im Element bei freier Skalierung eine Ellipse: ihr Rahmen genügt zum Aussortieren
  const c = boxOf(inv(M), [x - r, y - r, x + r, y + r]); if (!hits(sichtBox(el), c)) return false; const b = localBox(el);
  if (!hits(b, c) || (el.t !== 'a' && wegRadiert(el, ...apply(inv(M), x, y)))) return false;
  if (el.fl && el.n && rechenbar(el)) { const { fl, weg, rad, ...e } = el; return herkunft(el, ...apply(inv(M), x, y)).some(([u, v]) => hitEl(e, ...apply(M, u, v), r, m, wide)); }
  if (el.t === 'g') return el.c.some((q) => hitEl(q, x, y, r, M));
  const [lx, ly] = apply(inv(M), x, y);
  if (el.t === 'i' || el.t === 't') return true;
  if (el.t === 'a') { for (let i = 0; i < 9; i++) { const q = i ? r * 0.8 : 0, p = apply(inv(M), x + q * Math.cos(i * 0.785), y + q * Math.sin(i * 0.785)); if (!wegRadiert(el, ...p) && inForm(el, ...p) && acrylFarbe(el, ...p)) return true; } return false; }
  if (el.t === 's') {
    const hw = (el.s / 2) * brushOf(el.b).max * wide;
    for (const run of sample(strokeGeo(el), Math.max((c[2] - c[0]) * 0.05, hw * 0.05), grow(c, hw))) for (let i = 3; i < run.length; i += 3) if (gap(M, x, y, run[i - 3], run[i - 2], run[i], run[i + 1], hw) < r) return true;
    return false;
  }
  let inside = false;
  for (const s of subsOf(el)) {
    const p = s.pts || (s.flat ||= flatFill(subGeo(s), Math.max(b[2] - b[0], b[3] - b[1]) / 800, null)), h = el.k ? el.s / 2 : 0;
    if (el.f && inPoly(p, lx, ly)) inside = !inside;
    for (let i = 2; i < p.length; i += 2) if (gap(M, x, y, p[i - 2], p[i - 1], p[i], p[i + 1], h) < r) return true;
    if (s.closed && p.length > 4 && gap(M, x, y, p[p.length - 2], p[p.length - 1], p[0], p[1], h) < r) return true;
  }
  return inside;
}

// ---------- Radieren ----------
/** Liegt der Punkt (lokal) in einer Stelle, die aus getrockneter Wasserfarbe schon herausradiert ist? */
const wegRadiert = (el, x, y) => { const w = el.weg; if (w) for (let i = 0; i < w.length; i += 3) if (Math.hypot(x - w[i], y - w[i + 1]) < w[i + 2]) return true; return !!el.rad && aufSpur(el.rad, x, y); };
/** Wasserfarbe und Acryl werden nicht zerschnitten, sonst liefe der Rest neu aus: Das Element merkt sich, wo radiert wurde */
/** Ohne radierte Kreise: Wer in einer Lücke steht, radiert daneben weiter */
const ganze = new WeakMap(), ohneWeg = (el) => { if (!el.weg) return el; let n = ganze.get(el); if (!n) { n = { ...el }; delete n.weg; ganze.set(el, n); } return n; };
function radiereNass(el, x, y, r, m) {
  const M = m ? mul(m, el.m) : el.m;
  if (!hitEl(ohneWeg(el), x, y, r, m, 1)) return el;
  const [X, Y] = apply(inv(M), x, y), R = r / scaleOf(M), w = el.weg || [], n = w.length; if (n && Math.hypot(X - w[n - 3], Y - w[n - 2]) < R * 0.25 && w[n - 1] >= R) return el;
  const neu = { ...el, weg: [...w, X, Y, R].map((v) => Math.round(v * 100) / 100) }, b = localBox(el), g = (el.t === 'a' ? (Math.max(b[2] - b[0], b[3] - b[1]) / 40) * 5 : el.t === 's' ? el.s : Math.max(...el.c.map((e) => e.s * scaleOf(e.m)))) / 5;
  // Ist nichts mehr übrig, verschwindet das Element ganz
  for (let v = b[1]; v <= b[3]; v += g) for (let u = b[0]; u <= b[2]; u += g) if (!wegRadiert(neu, u, v) && hitEl({ ...el, m: [1, 0, 0, 1, 0, 0] }, u, v, 1e-6, null, 1)) return [neu];
  return [];
}
/** Entfernt ganze Striche, auch einzeln aus Gruppen. Rückgabe wie eraseAt. */
export function eraseWhole(el, x, y, r, m) {
  if (!hitEl(el, x, y, r, m)) return el;
  if (el.t !== 'g') return [];
  const M = m ? mul(m, el.m) : el.m, c = el.c.flatMap((e) => eraseWhole(e, x, y, r, M));
  return c.length ? [{ ...el, c }] : [];
}
/**
 * Schneidet aus einem Strich alles heraus, was der Kreis (Welt) um (x,y) berührt.
 * Rückgabe: dasselbe Element (kein Treffer) oder Array der Reststücke.
 */
export function eraseAt(el, x, y, r, m) {
  if (el.t === 'a' || (el.n && rechenbar(el))) { const q = radiereNass(el, x, y, r, m); return q === el ? el : q; }
  const M = m ? mul(m, el.m) : el.m;
  if (el.t === 'g') {
    if (!hits(boxOf(M, sichtBox(el)), [x - r, y - r, x + r, y + r]) || !hits(boxOf(M, localBox(el)), [x - r, y - r, x + r, y + r])) return el;
    let ch = false; const c = [];
    for (const e of el.c) { const q = eraseAt(e, x, y, r, M); if (q === e) c.push(e); else { ch = true; c.push(...q); } }
    return ch ? (c.length ? [{ ...el, c }] : []) : el;
  }
  if (el.t !== 's' || !hitEl(el, x, y, r, m, 1)) return el;
  let p = el.p, base = el;
  // Geschnitten wird, was man sieht: geglättete Striche und Formen zuerst in ihre sichtbare Kurve umwandeln.
  // Sonst träfe der Radierer die unsichtbaren Rohpunkte und die Reste sprängen beim erneuten Glätten.
  if (el.fo) { const { fo, bm, ...rest } = el; base = rest; } // ein angeschnittenes Rechteck ist keines mehr
  if (el.fo ? el.fo === 'oval' : el.l !== 0 && !(el.l === 1 && !el.g)) { p = keep(pathCache, el.p, 'sichtbar|' + geoArt(el), () => sample(strokeGeo(el), 0.05, null, 4).flat().map((v) => Math.round(v * 1000) / 1000)); base = { ...base, l: 1, g: 0 }; }
  const br = brushOf(el.b), half = (i, d) => (br.kind === 'stamp' ? 0.5 : br.w(p[i + 2], ...d)) * (el.s / 2);
  // Berührt der Radierer wirklich Farbe? Bloßes Streifen der Kante zählt noch nicht.
  let hit = p.length === 3 && gap(M, x, y, p[0], p[1], p[0], p[1], half(0, [1, 0])) < r;
  for (let i = 3; i < p.length && !hit; i += 3) hit = gap(M, x, y, p[i - 3], p[i - 2], p[i], p[i + 1], 0.9 * half(i, dirAt(p, i))) < r;
  if (!hit) return el; if (p.length === 3) return [];
  // Schnittradius je Punkt = Radierer + halbe Strichbreite in Strichrichtung, damit die runden Enden nicht in die Lücke ragen
  const hw = (i) => { const d = dirAt(p, i); return half(i, d) * Math.hypot(M[0] * d[0] + M[2] * d[1], M[1] * d[0] + M[3] * d[1]); };
  const P = (i) => apply(M, p[i], p[i + 1]), inC = (i) => { const [X, Y] = P(i); return Math.hypot(X - x, Y - y) < r + hw(i); };
  const out = []; let cur = [], any = false;
  const flush = () => { if (cur.length >= 6) out.push(cur); cur = []; };
  if (!inC(0)) cur.push(p[0], p[1], p[2]); else any = true;
  for (let i = 3; i < p.length; i += 3) {
    const [ax, ay] = P(i - 3), [bx, by] = P(i), dx = bx - ax, dy = by - ay, R = r + (hw(i - 3) + hw(i)) / 2;
    const A = dx * dx + dy * dy, B = 2 * ((ax - x) * dx + (ay - y) * dy), C = (ax - x) ** 2 + (ay - y) ** 2 - R * R, D = B * B - 4 * A * C, was = inC(i - 3), is = inC(i);
    const at = (t) => { const q = clamp(t, 0, 1), o = []; for (let j = 0; j < 3; j++) o.push(p[i - 3 + j] + (p[i + j] - p[i - 3 + j]) * q); return o; };
    if (A > 0 && D > 0) {
      const q = Math.sqrt(D), t0 = (-B - q) / (2 * A), t1 = (-B + q) / (2 * A);
      if (!was && (is || (t0 > 0 && t1 < 1))) { cur.push(...at(t0)); flush(); any = true; }
      if (!is && (was || (t0 > 0 && t1 < 1))) { flush(); cur.push(...at(t1)); any = true; }
    }
    if (!is) cur.push(p[i], p[i + 1], p[i + 2]); else { flush(); any = true; }
  }
  flush();
  if (!any) return el;
  return out.map((q, i) => ({ ...base, id: i ? el.id + 'x' + i + Math.random().toString(36).slice(2, 5) : el.id, p: q }));
}
function dirAt(p, i) {
  const a = Math.max(0, i - 3), b = Math.min(p.length - 3, i + 3), x = p[b] - p[a], y = p[b + 1] - p[a + 1], l = Math.hypot(x, y) || 1; return [x / l, y / l];
}
