// Kamera, Ebenen-Zusammensetzung und Bildaufbau.
import { mul, inv, clamp, boxOf, grow, isEmpty, hits, union } from './geom.js';
import { drawEl, boxOfAll, worldBox, zuSehen } from './scene.js';
import { trenne } from './livestrich.js';
import { gilt } from './standbild.js';
import { bildAnfang, bildEnde } from './werk.js';
import { brushOf } from './brushes.js';
import { leaves } from './model.js';
import { bewegt } from './form.js';
import { strecken, maleMasse } from './mass.js';
import { lum, rgba } from './color.js';
import { stufe, papierFein } from './korn.js';

export const ZMIN = 1e-7, ZMAX = 1e10;
const BLEND = new Set(['normal', 'multiply', 'screen', 'overlay', 'darken', 'lighten']);
export const blendOf = (b) => (b === 'normal' || !BLEND.has(b) ? 'source-over' : b);

/** stueck: nur diesen Teil [x, y, Breite, Höhe] des Blatts zeichnen, in ganzen Gerätepixeln. Das Muster hängt am Blatt, Teile passen also nahtlos aneinander */
export function drawPaper(ctx, paper, cam, W, H, dpr, stueck = null) {
  const [ox, oy, bw, bh] = stueck || [0, 0, W * dpr, H * dpr]; ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = paper.c; ctx.fillRect(0, 0, bw, bh);
  if (paper.k === 'blank') return;
  const dark = lum(paper.c) < 0.4, z = cam.z;
  if (paper.k === 'aquarell') {
    const q = dpr * 1.2, f = stueck ? stufe(q, 8) : 1, p = ctx.createPattern(f > 1 ? papierFein(rauschen(), 256, dark, f) : paperTile(dark), 'repeat');
    p.setTransform(new DOMMatrix([q / f, 0, 0, q / f, ((W / 2 - cam.x * z) * dpr - ox) % (256 * q), ((H / 2 - cam.y * z) * dpr - oy) % (256 * q)]));
    ctx.fillStyle = p; ctx.fillRect(0, 0, bw, bh); return;
  }
  // Raster verfeinert sich mit dem Zoom: Feinlinien blenden weich ein, jede fünfte bleibt kräftig
  const F = 5; let step = 20; while (step * z < 9) step *= F; while (step * z >= 9 * F) step /= F;
  const ink = dark ? '#ffffff' : paper.k === 'liniert' ? '#5b7fb8' : '#4f86c6';
  const l = ox / dpr, o = oy / dpr, w = bw / dpr, h = bh / dpr; ctx.setTransform(dpr, 0, 0, dpr, -ox, -oy);
  for (const [s, a] of [[step, clamp((step * z - 9) / 14, 0, 1) * 0.34], [step * F, 0.34]]) {
    if (a < 0.01) continue;
    const px = s * z, i0 = Math.floor((cam.x + (l - W / 2) / z) / s), j0 = Math.floor((cam.y + (o - H / 2) / z) / s);
    const nx = Math.ceil(w / px) + 1, ny = Math.ceil(h / px) + 1;
    const X = (i) => ((i0 + i) * s - cam.x) * z + W / 2, Y = (j) => ((j0 + j) * s - cam.y) * z + H / 2;
    ctx.beginPath(); ctx.strokeStyle = ctx.fillStyle = rgba(ink, dark ? a * 0.6 : a); ctx.lineWidth = 1;
    const snap = (v) => Math.round(v * dpr) / dpr + 0.5 / dpr;
    if (paper.k === 'punkte') { for (let i = 0; i <= nx; i++) for (let j = 0; j <= ny; j++) { ctx.moveTo(X(i) + 1.2, Y(j)); ctx.arc(X(i), Y(j), 1.2, 0, 7); } ctx.fill(); continue; }
    for (let j = 0; j <= ny; j++) { ctx.moveTo(l, snap(Y(j))); ctx.lineTo(l + w, snap(Y(j))); }
    if (paper.k === 'kariert') for (let i = 0; i <= nx; i++) { ctx.moveTo(snap(X(i)), o); ctx.lineTo(snap(X(i)), o + h); }
    ctx.stroke();
  }
}
const pt = {}; let stufen;
/** Rauschen des Aquarellpapiers: [Zellen je Kachel, Werte, Stärke]. Die beiden feinsten sieht man erst im Druck */
const rauschen = () => { let s = 99; const r = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff); return (stufen ||= [[32, 0.5], [64, 1], [128, 2], [256, 0.6], [512, 0.35]].map(([g, a]) => [g, Float32Array.from({ length: g * g }, r), a])); };
function paperTile(dark) {
  if (pt[dark]) return pt[dark];
  const n = 256, c = document.createElement('canvas'); c.width = c.height = n;
  const x = c.getContext('2d'), d = x.createImageData(n, n), a = new Float32Array(n * n);
  for (const [g, v] of rauschen().slice(0, 3)) {
    const f = n / g;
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

export const isPlain = (l) => l.o >= 1 && blendOf(l.b) === 'source-over';
export const visible = (l) => l.v && l.o > 0 && l.items.length > 0;
/** Mischt ein Element mit dem, was unter ihm liegt? Dann darf seine Ebene nicht vorab getrennt gerendert werden. */
const mixes = new WeakMap();
const mixing = (l) => {
  if (blendOf(l.b) !== 'source-over') return true; if (!isPlain(l)) return false;
  let v = mixes.get(l.items); if (v === undefined) { v = l.items.some((e) => { for (const [x] of leaves(e)) if (x.t === 's' && brushOf(x.b).comp) return true; return false; }); mixes.set(l.items, v); }
  return v;
};
const clear = (c, q) => { c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(q[0], q[1], q[2] - q[0], q[3] - q[1]); };
const copy = (ctx, src, q) => { const w = q[2] - q[0], h = q[3] - q[1]; if (w > 0 && h > 0) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(src, q[0], q[1], w, h, q[0], q[1], w, h); } };
/** Elemente einer Ebene. xf: {ids, M, dup} verschiebt Ausgewähltes an Ort und Stelle (beim Ziehen) */
function drawItems(c, l, S, env, skip, xf) {
  const r = env.clip || [0, 0, env.w, env.h], put = (el, T) => { if (zuSehen(el, T, r) && (!env.clip || hits(boxOf(T, worldBox(el)), r))) drawEl(c, el, T, env); }, X = xf && mul(S, xf.M), lage = (el) => (xf.els.length === 1 && el.fo ? [bewegt(el, xf.M), S] : [el, X]);
  for (const el of l.items) { if (skip?.has(el.id)) continue; if (xf && !xf.dup && xf.ids.has(el.id)) put(...lage(el)); else put(el, S); }
  if (xf?.dup) for (const el of l.items) if (xf.ids.has(el.id)) put(...lage(el));
}
/** Zeichnet Ebenen auf ctx. */
export function drawLayers(ctx, layers, S, env, skip, tmp, xf = null) {
  for (const l of layers) {
    if (!visible(l)) continue;
    const plain = isPlain(l);
    let c = ctx;
    if (!plain) {
      const t = tmp(); c = t.getContext('2d'); c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
      if (env.clip) { const [x, y, X, Y] = env.clip; c.save(); c.beginPath(); c.rect(x, y, X - x, Y - y); c.clip(); }
      c.clearRect(0, 0, env.w, env.h);
    }
    drawItems(c, l, S, plain ? env : { ...env, leer: true }, skip, l.lock ? null : xf);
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
    this.below = document.createElement('canvas'); this.extra = {};
    this.cam = { x: 0, y: 0, z: 1 }; this.live = null; this.hidden = null; this.overlay = null; this.W = this.H = 1; this.dpr = 1;
    this.dirty = true; this.cost = 0; this.at = 0; this.moving = 0; this.raf = 0; this.clip = null; this.xf = null;
    // Größe ändern leert die Zeichenfläche: im selben Bild neu zeichnen, sonst blitzt es
    new ResizeObserver(() => { if (this.resize()) this.frame(); }).observe(canvas); this.resize();
  }
  resize() {
    const r = this.canvas.getBoundingClientRect(); if (!r.width) return false;
    this.W = r.width; this.H = r.height; this.left = r.left; this.top = r.top;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const w = Math.round(this.W * this.dpr), h = Math.round(this.H * this.dpr), same = this.canvas.width === w && this.canvas.height === h && this.below.width === w && this.below.height === h;
    if (same) return false;
    for (const c of [this.canvas, this.below]) { c.width = w; c.height = h; }
    this.extra = {}; this.moving = 0; this.redraw(); return true;
  }
  /** Zusätzliche Zeichenflächen entstehen erst bei Bedarf (Speicher auf Tablets) */
  layerCanvas(k) { return (this.extra[k] ||= Object.assign(document.createElement('canvas'), { width: this.below.width, height: this.below.height })); }
  tmpCanvas = () => this.layerCanvas('tmp');
  matrix(d = 1) { const { x, y, z } = this.cam; return [z * d, 0, 0, z * d, (this.W / 2 - x * z) * d, (this.H / 2 - y * z) * d]; }
  toWorld(sx, sy) { const { x, y, z } = this.cam; return [x + (sx - this.W / 2) / z, y + (sy - this.H / 2) / z]; }
  toScreen(x, y) { const c = this.cam; return [(x - c.x) * c.z + this.W / 2, (y - c.y) * c.z + this.H / 2]; }
  redraw() { this.dirty = true; this.clip = null; this.request(); }
  /** Nur ein Weltrechteck neu zeichnen */
  redrawBox(b, teil = false) {
    if (this.dirty && !this.clip) return;
    const s = grow(boxOf(this.matrix(this.dpr), b), 3 * this.dpr).map((v, i) => (i < 2 ? Math.floor(v) : Math.ceil(v)));
    const c = [Math.max(0, s[0]), Math.max(0, s[1]), Math.min(this.below.width, s[2]), Math.min(this.below.height, s[3])];
    if (isEmpty(c)) return;
    this.clip = this.clip ? union(this.clip, c) : c; this.dirty = true; this.request(teil);
  }
  /** Nur ein Rechteck in Gerätepixeln neu zeichnen (laufende nasse Farbe) */
  redrawRect(r) { const M = inv(this.matrix(this.dpr)); this.redrawBox(boxOf(M, r), true); }
  /** Bald ganz neu zeichnen, mehrere Anlässe zusammengefasst */
  redrawSoon() { this.bald ||= setTimeout(() => { this.bald = 0; this.redraw(); }, clamp(this.cost * 6, 180, 1500)); }
  drawnKey() { const c = this.cam; return `${c.x},${c.y},${c.z},${this.W},${this.H}`; }
  /** Ein Rechteck in Bildschirmpunkten neu zusammensetzen, ohne Elemente neu zu zeichnen (etwa für den Ring des Radierers) */
  erneuere(b) { (this.auch ||= []).push(b.map((v) => v * this.dpr)); this.request(true); }
  /** teil: Es ändert sich nur, was der Live-Strich oder this.clip meldet. Alles andere braucht ein volles Bild */
  request(teil = false) { if (!teil) this.voll = true; if (!this.raf && !this.vorher) this.raf = requestAnimationFrame(() => { this.raf = 0; this.frame(); }); }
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
  env(extra) { return { w: this.below.width, h: this.below.height, dpr: this.dpr, assets: (id) => this.app.image(id), dark: lum(this.app.store.doc.paper.c) < 0.4, spaet: true, ...extra }; }
  /**
   * Zwischenbilder: below = Papier und alles bis zur aktiven Ebene. own = aktive Ebene, falls sie Deckkraft oder Mischmodus hat.
   * above = Ebenen darüber, sofern sie sich nicht mit dem Untergrund mischen. whole = fertiges Bild ohne Live-Strich, falls nötig.
   */
  renderScene() { if (this.clip) { this.male(); return; } bildAnfang(); try { this.male(); } finally { bildEnde(); } }
  male() {
    this.spur = null;
    const t = performance.now(), { store } = this.app, S = this.matrix(this.dpr), env = this.env({ clip: this.clip, grob: !!this.moving, fein: { ms: this.moving || this.steht ? 14 : 70, zahl: 1.2e7 }, ...(this.steht && { acryl: { ms: 8 }, skizze: 0, wasch: 0 }) }), full = [0, 0, env.w, env.h], q = this.clip || full;
    const i = store.layers.indexOf(store.layer), act = store.layer, top = store.layers.slice(i + 1).filter(visible), skip = this.hidden, xf = this.xf?.lift ? null : this.xf;
    const hide = this.xf?.lift && !this.xf.dup ? new Set([...(skip || []), ...this.xf.ids]) : skip;
    this.own = !isPlain(act) && act.v && act.o > 0; this.hasAbove = top.length > 0; this.pure = this.hasAbove && !top.some(mixing); this.split = this.own || (this.hasAbove && !this.pure);
    const open = (cv) => { const c = cv.getContext('2d'); c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; c.save(); if (this.clip) { c.beginPath(); c.rect(q[0], q[1], q[2] - q[0], q[3] - q[1]); c.clip(); } return c; };
    const b = open(this.below); drawPaper(b, store.doc.paper, this.cam, this.W, this.H, this.dpr);
    drawLayers(b, store.layers.slice(0, this.own ? i : i + 1), S, env, hide, this.tmpCanvas, xf); b.restore();
    if (this.own) { const c = open(this.layerCanvas('own')); clear(c, q); drawItems(c, act, S, { ...env, leer: true }, hide, act.lock ? null : xf); c.restore(); }
    if (this.pure) { const c = open(this.layerCanvas('above')); clear(c, q); drawLayers(c, top, S, env, hide, this.tmpCanvas, xf); c.restore(); }
    if (this.split) { const c = open(this.layerCanvas('whole')); copy(c, this.below, q); if (this.own) this.mixOwn(c, this.extra.own, q); this.putAbove(c, q, S, hide, xf); c.restore(); }
    if (!this.clip) this.cost = performance.now() - t;
    this.drawn = { ...this.cam }; this.dirty = false; this.clip = null; this.at = performance.now();
  }
  /** Zeichenflächen, die übereinander die fertige Ansicht ohne Rahmen und Griffe ergeben */
  bilder() { return this.split ? [this.extra.whole] : this.pure ? [this.below, this.extra.above] : [this.below]; }
  mixOwn(ctx, src, q) { const l = this.app.store.layer; ctx.globalAlpha = l.o; ctx.globalCompositeOperation = blendOf(l.b); copy(ctx, src, q); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; }
  putAbove(ctx, q, S, skip = this.hidden, xf = null) {
    if (this.pure) copy(ctx, this.extra.above, q);
    else if (this.hasAbove) { const L = this.app.store.layers; drawLayers(ctx, L.slice(L.indexOf(this.app.store.layer) + 1), S, this.env({ clip: q }), skip, this.tmpCanvas, xf); }
  }
  /** Hängt neue Elemente direkt an den Zwischenspeicher an, statt alles neu zu zeichnen */
  append(items) {
    const l = this.app.store.layer;
    if (this.dirty && !this.clip) { this.request(); return; }
    if (this.dirty || this.split || !isPlain(l) || !l.v) { this.redrawBox(boxOfAll(items)); return; }
    const b = this.below.getContext('2d'), S = this.matrix(this.dpr), env = this.env();
    for (const el of items) drawEl(b, el, S, env);
    this.request();
  }
  /** Beginnt, ändert oder beendet (null) das Ziehen ausgewählter Elemente. Exakt an Ort und Stelle; nur wenn das zu langsam ist, als angehobenes Bild. */
  drag(els, M, dup = false) {
    const form = (this.xf?.els || els || [])[0], box = (m) => (form.fo && this.xf.els.length === 1 ? worldBox(bewegt(form, m)) : boxOf(m, this.dragBox));
    if (!els) { const d = this.xf; this.xf = null; clearTimeout(this.settleXf); if (d) { delete this.extra.lift; this.redraw(); } return; }
    if (!this.xf) { this.dragBox = boxOfAll(els); this.xf = { ids: new Set(els.map((e) => e.id)), els, M, dup, lift: null, slow: 0 }; this.redrawBox(this.dragBox); this.redrawBox(box(M)); return; }
    const old = this.xf.M; this.xf.M = M;
    const ruhe = () => { clearTimeout(this.settleXf); this.settleXf = setTimeout(() => { if (this.xf) { this.xf.lift = null; this.redraw(); } }, 160); };
    if (this.xf.lift) { ruhe(); this.request(); return; }
    // Erst anhaltend langsame Bilder zählen: ein einzelner Hänger darf Reihenfolge und Mischmodus nicht umwerfen
    if (this.xf.slow >= 4 || this.xf.els.length > 200) { this.xf.lift = M; this.lift(M); ruhe(); this.redraw(); return; }
    this.redrawBox(box(old)); this.redrawBox(box(M));
  }
  lift(M) {
    const c = this.layerCanvas('lift').getContext('2d'), env = this.env(), S = mul(this.matrix(this.dpr), M); clear(c, [0, 0, env.w, env.h]);
    const { els } = this.xf; if (els.length === 1 && els[0].fo) drawEl(c, bewegt(els[0], M), this.matrix(this.dpr), env); else for (const el of els) drawEl(c, el, S, env);
  }
  /** Zeigt den Live-Strich. anders: geänderter Bereich in Strichkoordinaten, null = alles */
  zeige(items, anders) {
    const alt = this.live; this.live = { items, anders: !alt || (alt.offen && !alt.anders) || !anders ? null : alt.offen ? union(alt.anders, anders) : anders, offen: true }; this.request(true);
  }
  frame() {
    this.vorher = true; this.vor?.(); this.vorher = false; const { ctx } = this, now = performance.now(), d = this.dpr, teil = !this.voll && !this.steht && !this.xf && (!this.dirty || (this.clip && !this.moving)) && !(this.live?.offen && !this.live.anders), stelle = this.dirty ? this.clip : null; this.voll = false;
    if (this.dirty && !(this.moving && this.cost > 5 && now - this.at < Math.min(600, this.cost * 20))) { this.renderScene(); if (this.xf && !this.xf.lift) this.xf.slow = performance.now() - now > 12 ? this.xf.slow + 1 : 0; }
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    if (!teil) this.auch = null; if (teil && !this.dirty) { this.stueck(stelle); this.dispatchEvent(new Event('frame')); return; }
    const D = this.drawn, c = this.cam, same = !this.dirty || (D && D.x === c.x && D.y === c.y && D.z === c.z), full = [0, 0, this.below.width, this.below.height];
    const put = (cv) => {
      if (same) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(cv, 0, 0); return; }
      const s = c.z / D.z; ctx.setTransform(s, 0, 0, s, (((D.x - c.x) * c.z + this.W / 2) - (this.W / 2) * s) * d, (((D.y - c.y) * c.z + this.H / 2) - (this.H / 2) * s) * d);
      ctx.drawImage(cv, 0, 0);
    };
    if (!same) { ctx.fillStyle = this.app.store.doc.paper.c; ctx.fillRect(0, 0, this.canvas.width, this.canvas.height); this.request(); }
    put(this.split ? this.extra.whole : this.below); if (this.steht && !gilt(this.steht, this.app.store.doc, this)) { this.steht.bild.close(); this.steht = null; } if (this.steht) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(this.steht.bild, 0, 0); }
    if (this.live) this.drawLive(ctx, full, same && !this.dirty);
    if (this.pure && !this.split && !this.steht && !(this.live && same && !this.dirty)) put(this.extra.above);
    if (this.xf?.lift && this.extra.lift) { const S = this.matrix(d), T = mul(mul(S, mul(this.xf.M, inv(this.xf.lift))), inv(S)); ctx.setTransform(...T); ctx.drawImage(this.extra.lift, 0, 0); }
    if (this.live) this.live.offen = false;
    if (this.overlay) { ctx.setTransform(d, 0, 0, d, 0, 0); this.masse(ctx); ctx.save(); this.overlay(ctx); ctx.restore(); }
    this.dispatchEvent(new Event('frame'));
  }
  /** Bemaßung über allem Gezeichneten, auch während etwas entsteht oder gezogen wird. ctx rechnet in Bildschirmpunkten */
  masse(ctx) {
    const { xf, app: { store: { layers, layer, doc: { paper } } } } = this, S = this.matrix(), o = { w: this.W, h: this.H, dunkel: lum(paper.c) < 0.4 }, weg = xf && !xf.dup ? xf.ids : null;
    for (const l of layers) {
      if (!l.v || !(l.o > 0)) continue; let s = strecken(l.items); if (s.length && (weg || this.hidden)) s = s.filter((q) => !weg?.has(q.id) && !this.hidden?.has(q.id));
      if (xf) { const hier = xf.els.filter((e) => l.items.some((x) => x.id === e.id)); if (hier.length) s = s.concat(strecken(hier.map((e) => (xf.els.length === 1 ? bewegt(e, xf.M) : { ...e, m: mul(xf.M, e.m) })))); }
      if (l === layer && this.live) s = s.concat(strecken(this.live.items.map(([e, M]) => (M ? { ...e, m: mul(M, e.m) } : e)))); maleMasse(ctx, s, S, paper, { ...o, alpha: l.o });
    }
  }
  /** Erneuert nur die Stellen, an denen sich etwas geändert hat; alles andere steht noch vom vorigen Bild da */
  stueck(stelle) {
    const { ctx, live, dpr: d } = this, w = this.below.width, h = this.below.height, S = this.matrix(d), rs = [...(this.auch || []), ...(stelle ? [stelle] : [])]; this.auch = null;
    if (live?.offen && !isEmpty(live.anders)) for (const [el, M] of live.items) rs.push(boxOf(mul(M ? mul(S, M) : S, el.m), live.anders));
    if (live) live.offen = false;
    const nur = trenne(rs.map((r) => [Math.max(0, Math.floor(r[0]) - 2), Math.max(0, Math.floor(r[1]) - 2), Math.min(w, Math.ceil(r[2]) + 2), Math.min(h, Math.ceil(r[3]) + 2)])); if (!nur.length) return;
    ctx.save(); ctx.beginPath(); for (const r of nur) ctx.rect(r[0], r[1], r[2] - r[0], r[3] - r[1]); ctx.clip();
    const spur = this.sprueh(S); for (const r of nur) copy(ctx, spur ? this.extra.spur : this.split ? this.extra.whole : this.below, r);
    if (live) this.drawLive(ctx, [0, 0, w, h], true, nur, spur && { orte: [spur] }); else if (this.pure && !this.split) for (const r of nur) copy(ctx, this.extra.above, r);
    if (this.overlay) { ctx.setTransform(d, 0, 0, d, 0, 0); this.masse(ctx); ctx.save(); this.overlay(ctx); ctx.restore(); }
    ctx.restore();
  }
  /** Airbrush: Hunderte Sprühpunkte liegen übereinander. Was feststeht, kommt auf eine Kopie des Untergrunds. Ergebnis: Zahl der Punkte dort */
  sprueh(S) {
    const { live } = this, W = live?.items[0]?.[0].wuchs; if (!W?.fest || W.blatt.length || !W.st.length || this.split) return 0;
    if (!this.spur || this.spur.W !== W || this.spur.n > W.k) { const c = this.layerCanvas('spur').getContext('2d'); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; copy(c, this.below, [0, 0, this.below.width, this.below.height]); this.spur = { W, n: 0 }; }
    const { n } = this.spur; if (W.fest > n) { const c = this.extra.spur.getContext('2d'), env = this.env({ orte: [n, W.fest] }); for (const [el, M] of live.items) drawEl(c, el, M ? mul(S, M) : S, env); this.spur.n = W.fest; }
    return this.spur.n;
  }
  /** Live-Strich genau so, wie er nach dem Loslassen aussieht: in seiner Ebene, mit Deckkraft, Mischmodus und allem, was darüber liegt. */
  drawLive(ctx, full, exact, nur = null, mehr = null) {
    const S = this.matrix(this.dpr), env = this.env(nur && { nur, ...mehr }), oben = () => { if (this.pure && !this.split) for (const r of nur || [full]) copy(ctx, this.extra.above, r); }, items = this.live.items.map(([el, M]) => [el, M ? mul(S, M) : S]), l = this.app.store.layer;
    const one = (c, e = env) => { for (const [el, T] of items) { const B = (nur || e.clip) && boxOf(T, worldBox(el)); if ((!e.clip || hits(B, e.clip)) && (!nur || nur.some((r) => hits(B, r)))) drawEl(c, el, T, e); } };
    const b = items.reduce((r, [el, T]) => union(r, boxOf(T, worldBox(el))), [Infinity, Infinity, -Infinity, -Infinity]);
    const n = nur ? nur.reduce(union) : full, q = [Math.max(n[0], Math.floor(b[0]) - 3), Math.max(n[1], Math.floor(b[1]) - 3), Math.min(n[2], Math.ceil(b[2]) + 3), Math.min(n[3], Math.ceil(b[3]) + 3)];
    if (isEmpty(q) || !exact) { if (!isEmpty(q)) one(ctx); if (exact) oben(); return; }
    if (!this.split) { one(ctx); oben(); return; }
    ctx.save(); ctx.beginPath(); ctx.rect(q[0], q[1], q[2] - q[0], q[3] - q[1]); ctx.clip();
    copy(ctx, this.below, q);
    if (this.own) {
      const t = this.tmpCanvas(), x = t.getContext('2d'); x.save(); x.setTransform(1, 0, 0, 1, 0, 0); x.beginPath(); x.rect(q[0], q[1], q[2] - q[0], q[3] - q[1]); x.clip();
      x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; clear(x, q); copy(x, this.extra.own, q); one(x, { ...env, clip: q, leer: true }); x.restore(); this.mixOwn(ctx, t, q);
    } else if (l.v && l.o > 0) one(ctx, { ...env, clip: q });
    this.putAbove(ctx, q, S); ctx.restore();
  }
}

/** Rendert Elemente/Dokument in eine eigene Zeichenfläche (Export, Vorschau). eilig: nicht auf nasse Farbe warten, die noch gerechnet wird */
export function renderTo(layers, ...wie) { const { c, x, S, env, tmp } = aufbau(...wie); drawLayers(x, layers, S, env, null, tmp); return c; }
/** Wie renderTo, aber in kurzen Häppchen, damit dazwischen gezeichnet werden kann. darf: null als Ergebnis, sobald es false liefert */
export async function renderRuhig(darf, layers, ...wie) {
  const { c, x, S, env, tmp } = aufbau(...wie); let t = performance.now();
  for (const l of layers.filter(visible)) for (const teil of isPlain(l) ? l.items.map((e) => ({ ...l, items: [e] })) : [l]) {
    drawLayers(x, [teil], S, env, null, tmp); if (performance.now() - t < 6) continue;
    await new Promise((r) => setTimeout(r)); if (!darf()) return null; t = performance.now();
  }
  return c;
}
function aufbau(paper, box, scale, assets, { bg = true, maxPx = 8192, eilig = false } = {}) {
  const w = box[2] - box[0], h = box[3] - box[1], k = Math.min(scale, maxPx / w, maxPx / h);
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
  const x = c.getContext('2d'), cam = { x: (box[0] + box[2]) / 2, y: (box[1] + box[3]) / 2, z: k };
  if (bg) drawPaper(x, paper, cam, c.width, c.height, 1);
  let t; const tmp = () => { if (!t) { t = document.createElement('canvas'); t.width = c.width; t.height = c.height; } return t; };
  const S = [k, 0, 0, k, -box[0] * k, -box[1] * k];
  return { c, x, S, tmp, env: { w: c.width, h: c.height, dpr: 1, assets, dark: bg && lum(paper.c) < 0.4, leer: !bg, spaet: eilig, probe: eilig } };
}
export const docBox = (layers) => layers.filter((l) => l.v).reduce((b, l) => union(b, boxOfAll(l.items)), [Infinity, Infinity, -Infinity, -Infinity]);
