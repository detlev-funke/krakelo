// Kamera, Ebenen-Zusammensetzung und Bildaufbau.
import { mul, apply, clamp, scaling, translate, boxOf, grow, isEmpty, hits, union } from './geom.js';
import { drawEl, boxOfAll, worldBox } from './scene.js';
import { lum, rgba } from './color.js';

export const ZMIN = 1e-7, ZMAX = 1e10;
const BLEND = new Set(['normal', 'multiply', 'screen', 'overlay', 'darken', 'lighten']);
export const blendOf = (b) => (b === 'normal' || !BLEND.has(b) ? 'source-over' : b);

export function drawPaper(ctx, paper, cam, W, H, dpr) {
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = paper.c; ctx.fillRect(0, 0, W * dpr, H * dpr);
  if (paper.k === 'blank') return;
  const dark = lum(paper.c) < 0.4, z = cam.z;
  if (paper.k === 'aquarell') {
    const p = ctx.createPattern(paperTile(dark), 'repeat'), q = dpr * 1.2;
    p.setTransform(new DOMMatrix([q, 0, 0, q, ((W / 2 - cam.x * z) * dpr) % (256 * q), ((H / 2 - cam.y * z) * dpr) % (256 * q)]));
    ctx.fillStyle = p; ctx.fillRect(0, 0, W * dpr, H * dpr); return;
  }
  // Raster verfeinert sich mit dem Zoom: Feinlinien blenden weich ein, jede fünfte bleibt kräftig
  const F = 5; let step = 20; while (step * z < 9) step *= F; while (step * z >= 9 * F) step /= F;
  const ink = dark ? '#ffffff' : paper.k === 'liniert' ? '#5b7fb8' : '#4f86c6';
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  for (const [s, a] of [[step, clamp((step * z - 9) / 14, 0, 1) * 0.34], [step * F, 0.34]]) {
    if (a < 0.01) continue;
    const px = s * z, i0 = Math.floor((cam.x - W / 2 / z) / s), j0 = Math.floor((cam.y - H / 2 / z) / s);
    const nx = Math.ceil(W / px) + 1, ny = Math.ceil(H / px) + 1;
    const X = (i) => ((i0 + i) * s - cam.x) * z + W / 2, Y = (j) => ((j0 + j) * s - cam.y) * z + H / 2;
    ctx.beginPath(); ctx.strokeStyle = ctx.fillStyle = rgba(ink, dark ? a * 0.6 : a); ctx.lineWidth = 1;
    const snap = (v) => Math.round(v * dpr) / dpr + 0.5 / dpr;
    if (paper.k === 'punkte') { for (let i = 0; i <= nx; i++) for (let j = 0; j <= ny; j++) { ctx.moveTo(X(i) + 1.2, Y(j)); ctx.arc(X(i), Y(j), 1.2, 0, 7); } ctx.fill(); continue; }
    for (let j = 0; j <= ny; j++) { ctx.moveTo(0, snap(Y(j))); ctx.lineTo(W, snap(Y(j))); }
    if (paper.k === 'kariert') for (let i = 0; i <= nx; i++) { ctx.moveTo(snap(X(i)), 0); ctx.lineTo(snap(X(i)), H); }
    ctx.stroke();
  }
}
const pt = {};
function paperTile(dark) {
  if (pt[dark]) return pt[dark];
  const n = 256, c = document.createElement('canvas'); c.width = c.height = n;
  const x = c.getContext('2d'), d = x.createImageData(n, n), a = new Float32Array(n * n);
  let s = 99; const r = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  for (const g of [32, 64, 128]) {
    const v = Float32Array.from({ length: g * g }, r), f = n / g;
    for (let i = 0; i < n * n; i++) {
      const X = (i % n) / f, Y = Math.floor(i / n) / f, xi = X | 0, yi = Y | 0, u = X - xi, w = Y - yi;
      const q = (p, o) => v[((yi + o) % g) * g + ((xi + p) % g)];
      a[i] += ((q(0, 0) * (1 - u) + q(1, 0) * u) * (1 - w) + (q(0, 1) * (1 - u) + q(1, 1) * u) * w - 0.5) * (g / 64);
    }
  }
  for (let y = 0; y < n; y++) for (let X = 0; X < n; X++) {
    const h = a[y * n + X] - a[((y + 1) % n) * n + ((X + 1) % n)], i = (y * n + X) * 4, v = h > 0 ? 255 : 40;
    d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = Math.min(60, Math.abs(h) * (dark ? 30 : 46));
  }
  x.putImageData(d, 0, 0); return (pt[dark] = c);
}

/** Zeichnet Ebenen auf ctx. */
export function drawLayers(ctx, layers, S, env, skip, tmp) {
  for (const l of layers) {
    if (!l.v || !l.items.length || l.o <= 0) continue;
    const plain = l.o >= 1 && blendOf(l.b) === 'source-over';
    let c = ctx;
    if (!plain) {
      const t = tmp(); c = t.getContext('2d'); c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
      if (env.clip) { const [x, y, X, Y] = env.clip; c.save(); c.beginPath(); c.rect(x, y, X - x, Y - y); c.clip(); }
      c.clearRect(0, 0, env.w, env.h);
    }
    for (const el of l.items) {
      if (skip?.has(el.id)) continue;
      if (env.clip && !hits(boxOf(S, worldBox(el)), env.clip)) continue;
      drawEl(c, el, S, env);
    }
    if (!plain) {
      if (env.clip) c.restore();
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = l.o; ctx.globalCompositeOperation = blendOf(l.b);
      const q = env.clip || [0, 0, env.w, env.h], w = q[2] - q[0], h = q[3] - q[1];
      ctx.drawImage(c.canvas, q[0], q[1], w, h, q[0], q[1], w, h);
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    }
  }
}

export class View extends EventTarget {
  constructor(canvas, app) {
    super(); this.canvas = canvas; this.app = app; this.ctx = canvas.getContext('2d', { alpha: false });
    this.below = document.createElement('canvas'); this.above = document.createElement('canvas');
    this.cam = { x: 0, y: 0, z: 1 }; this.live = null; this.hidden = null; this.overlay = null; this.W = this.H = 1; this.dpr = 1;
    this.dirty = true; this.cost = 0; this.at = 0; this.moving = 0; this.raf = 0; this.clip = null;
    new ResizeObserver(() => this.resize()).observe(canvas); this.resize();
  }
  resize() {
    const r = this.canvas.getBoundingClientRect(); if (!r.width) return;
    this.W = r.width; this.H = r.height; this.left = r.left; this.top = r.top;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const w = Math.round(this.W * this.dpr), h = Math.round(this.H * this.dpr);
    for (const c of [this.canvas, this.below, this.above]) { c.width = w; c.height = h; }
    if (this.tmp) { this.tmp.width = w; this.tmp.height = h; }
    this.redraw();
  }
  tmpCanvas = () => { if (!this.tmp) { this.tmp = document.createElement('canvas'); this.tmp.width = this.below.width; this.tmp.height = this.below.height; } return this.tmp; };
  matrix(d = 1) { const { x, y, z } = this.cam; return [z * d, 0, 0, z * d, (this.W / 2 - x * z) * d, (this.H / 2 - y * z) * d]; }
  toWorld(sx, sy) { const { x, y, z } = this.cam; return [x + (sx - this.W / 2) / z, y + (sy - this.H / 2) / z]; }
  toScreen(x, y) { const c = this.cam; return [(x - c.x) * c.z + this.W / 2, (y - c.y) * c.z + this.H / 2]; }
  redraw() { this.dirty = true; this.clip = null; this.request(); }
  /** Nur ein Weltrechteck neu zeichnen */
  redrawBox(b) {
    if (this.dirty && !this.clip) return;
    const s = grow(boxOf(this.matrix(this.dpr), b), 3 * this.dpr).map((v, i) => (i < 2 ? Math.floor(v) : Math.ceil(v)));
    const c = [Math.max(0, s[0]), Math.max(0, s[1]), Math.min(this.below.width, s[2]), Math.min(this.below.height, s[3])];
    if (isEmpty(c)) return;
    this.clip = this.clip ? union(this.clip, c) : c; this.dirty = true; this.request();
  }
  request() { if (!this.raf) this.raf = requestAnimationFrame(() => { this.raf = 0; this.frame(); }); }
  setCam(c, moving = true) {
    const z = clamp(c.z ?? this.cam.z, ZMIN, ZMAX);
    this.cam = { x: c.x ?? this.cam.x, y: c.y ?? this.cam.y, z };
    this.app.store.doc.cam = this.cam; this.app.store.dirty = true;
    this.clip = null; this.dirty = true;
    if (moving) { this.moving = performance.now(); clearTimeout(this.settle); this.settle = setTimeout(() => { this.moving = 0; this.redraw(); }, 140); }
    this.request(); this.dispatchEvent(new Event('cam'));
  }
  pan(dx, dy) { this.setCam({ x: this.cam.x - dx / this.cam.z, y: this.cam.y - dy / this.cam.z }); }
  zoomAt(f, sx = this.W / 2, sy = this.H / 2) {
    const z = clamp(this.cam.z * f, ZMIN, ZMAX), [wx, wy] = this.toWorld(sx, sy);
    this.setCam({ x: wx - (sx - this.W / 2) / z, y: wy - (sy - this.H / 2) / z, z });
  }
  fit(box, pad = 60) {
    if (isEmpty(box)) { this.setCam({ x: 0, y: 0, z: 1 }); return; }
    const w = Math.max(box[2] - box[0], 1e-12), h = Math.max(box[3] - box[1], 1e-12);
    this.setCam({ x: (box[0] + box[2]) / 2, y: (box[1] + box[3]) / 2, z: Math.min(Math.max(this.W - 2 * pad, 80) / w, Math.max(this.H - 2 * pad - 60, 80) / h) });
  }
  env(extra) { return { w: this.below.width, h: this.below.height, dpr: this.dpr, assets: (id) => this.app.image(id), dark: lum(this.app.store.doc.paper.c) < 0.4, ...extra }; }
  renderScene() {
    const t = performance.now(), { store } = this.app, S = this.matrix(this.dpr), env = this.env({ clip: this.clip });
    const i = store.layers.indexOf(store.layer), b = this.below.getContext('2d'), a = this.above.getContext('2d');
    for (const c of [b, a]) { c.setTransform(1, 0, 0, 1, 0, 0); c.save(); if (this.clip) { const [x, y, X, Y] = this.clip; c.beginPath(); c.rect(x, y, X - x, Y - y); c.clip(); } }
    drawPaper(b, store.doc.paper, this.cam, this.W, this.H, this.dpr);
    drawLayers(b, store.layers.slice(0, i + 1), S, env, this.hidden, this.tmpCanvas);
    a.clearRect(0, 0, env.w, env.h);
    const top = store.layers.slice(i + 1); this.hasAbove = top.some((l) => l.v && l.items.length);
    if (this.hasAbove) drawLayers(a, top, S, env, this.hidden, this.tmpCanvas);
    b.restore(); a.restore();
    if (!this.clip) this.cost = performance.now() - t;
    this.drawn = { ...this.cam }; this.dirty = false; this.clip = null; this.at = performance.now();
  }
  /** Hängt neue Elemente direkt an den Zwischenspeicher an, statt alles neu zu zeichnen */
  append(items) {
    const l = this.app.store.layer;
    if (this.dirty || !l.v || l.o < 1 || blendOf(l.b) !== 'source-over') { this.redraw(); return; }
    const b = this.below.getContext('2d'), S = this.matrix(this.dpr), env = this.env();
    for (const el of items) drawEl(b, el, S, env);
    this.request();
  }
  frame() {
    const { ctx } = this, now = performance.now(), d = this.dpr;
    if (this.dirty && !(this.moving && this.cost > 14 && now - this.at < Math.min(600, this.cost * 5))) this.renderScene();
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    const D = this.drawn, c = this.cam, same = !this.dirty || (D && D.x === c.x && D.y === c.y && D.z === c.z);
    const put = (cv) => {
      if (same) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(cv, 0, 0); return; }
      const s = c.z / D.z; ctx.setTransform(s, 0, 0, s, (((D.x - c.x) * c.z + this.W / 2) - (this.W / 2) * s) * d, (((D.y - c.y) * c.z + this.H / 2) - (this.H / 2) * s) * d);
      ctx.drawImage(cv, 0, 0);
    };
    if (!same) { ctx.fillStyle = this.app.store.doc.paper.c; ctx.fillRect(0, 0, this.canvas.width, this.canvas.height); this.request(); }
    put(this.below);
    if (this.live) {
      const l = this.app.store.layer, S = this.matrix(d), env = this.env({ fast: this.live.fast });
      const plain = l.o >= 1 && blendOf(l.b) === 'source-over', t = plain ? null : this.tmpCanvas(), x = plain ? ctx : t.getContext('2d');
      if (t) { x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, t.width, t.height); }
      for (const [el, M] of this.live.items) drawEl(x, el, M ? mul(S, M) : S, env);
      if (t) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = l.o; ctx.globalCompositeOperation = blendOf(l.b); ctx.drawImage(t, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; }
    }
    if (this.hasAbove) put(this.above);
    if (this.overlay) { ctx.setTransform(d, 0, 0, d, 0, 0); ctx.save(); this.overlay(ctx); ctx.restore(); }
    this.dispatchEvent(new Event('frame'));
  }
}

/** Rendert Elemente/Dokument in eine eigene Zeichenfläche (Export, Vorschau). */
export function renderTo(layers, paper, box, scale, assets, { bg = true, maxPx = 8192 } = {}) {
  const w = box[2] - box[0], h = box[3] - box[1], k = Math.min(scale, maxPx / w, maxPx / h);
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
  const x = c.getContext('2d'), cam = { x: (box[0] + box[2]) / 2, y: (box[1] + box[3]) / 2, z: k };
  if (bg) drawPaper(x, paper, cam, c.width, c.height, 1);
  let t; const tmp = () => { if (!t) { t = document.createElement('canvas'); t.width = c.width; t.height = c.height; } return t; };
  const S = [k, 0, 0, k, -box[0] * k, -box[1] * k];
  drawLayers(x, layers, S, { w: c.width, h: c.height, dpr: 1, assets, dark: bg && lum(paper.c) < 0.4 }, null, tmp);
  return c;
}
export const docBox = (layers) => layers.filter((l) => l.v).reduce((b, l) => union(b, boxOfAll(l.items)), [Infinity, Infinity, -Infinity, -Infinity]);
