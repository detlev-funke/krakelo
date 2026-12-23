// Mischteller: Pigmentmasse und K/S-Werte je Zelle, der Pinsel nimmt auf und gibt ab.
import { toKS, ksToRgb, rgbToHex } from './color.js';
import { clamp } from './geom.js';

const KEY = 'krakelo.teller';
export class Plate {
  constructor(n = 112) {
    this.n = n; this.mass = new Float32Array(n * n); this.ks = [0, 1, 2].map(() => new Float32Array(n * n)); this.wet = new Float32Array(n * n);
    this.load = { m: 0, ks: [0, 0, 0], w: 0.5 }; this.r = 7; this.restore();
  }
  /** Pinsel mit reinem Pigment laden */
  dip(hex, water = 0.4) { const k = toKS(hex); this.load = { m: 1, ks: k, w: water }; }
  rinse() { this.load = { m: 0, ks: [0, 0, 0], w: 1 }; }
  wash() { this.mass.fill(0); this.wet.fill(0); this.ks.forEach((k) => k.fill(0)); this.store(); }
  /** Strich von (x0,y0) nach (x1,y1) in Zellkoordinaten */
  drag(x0, y0, x1, y1) {
    const d = Math.hypot(x1 - x0, y1 - y0), n = Math.max(1, Math.ceil(d / 1.5));
    for (let i = 1; i <= n; i++) this.dab(x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n);
  }
  dab(cx, cy) {
    const { n, r, load: L } = this; let gm = 0; const g = [0, 0, 0]; let given = 0;
    for (let y = Math.max(0, Math.floor(cy - r)); y <= Math.min(n - 1, cy + r); y++) for (let x = Math.max(0, Math.floor(cx - r)); x <= Math.min(n - 1, cx + r); x++) {
      const d = Math.hypot(x - cx, y - cy) / r; if (d >= 1 || Math.hypot(x - n / 2 + 0.5, y - n / 2 + 0.5) > n / 2 - 2) continue;
      const i = y * n + x, f = (1 - d * d) ** 2, m = this.mass[i];
      const give = L.m * 0.055 * f, take = m * 0.075 * f;
      const q = m - take + give;
      for (let c = 0; c < 3; c++) { const v = this.ks[c][i]; const k = m > 1e-6 ? v : 0; this.ks[c][i] = q > 1e-6 ? (k * (m - take) + L.ks[c] * give) / q : 0; g[c] += k * take; }
      this.mass[i] = q; gm += take; given += give; this.wet[i] = Math.max(this.wet[i], f * (0.35 + 0.65 * L.w));
    }
    const keep = Math.max(0, L.m - given * 0.012), add = gm * 0.03, t = keep + add;
    if (t > 1e-6) { for (let c = 0; c < 3; c++) L.ks[c] = (L.ks[c] * keep + g[c] * 0.03) / t; L.m = Math.min(1, t); }
  }
  /** Farbe vom Teller aufnehmen (Antippen) */
  pick(cx, cy) {
    const { n } = this; let m = 0; const s = [0, 0, 0];
    for (let y = Math.max(0, Math.round(cy) - 3); y <= Math.min(n - 1, cy + 3); y++) for (let x = Math.max(0, Math.round(cx) - 3); x <= Math.min(n - 1, cx + 3); x++) { const i = y * n + x, w = this.mass[i]; m += w; for (let c = 0; c < 3; c++) s[c] += this.ks[c][i] * w; }
    if (m < 0.35) return false;
    this.load = { m: 1, ks: s.map((v) => v / m), w: 0.4 }; return true;
  }
  /** Feuchte Farbe verläuft; liefert false, wenn alles trocken ist */
  flow() {
    const { n, mass, wet } = this; let any = false;
    for (let pass = 0; pass < 2; pass++) for (let y = 1; y < n - 1; y++) for (let x = 1; x < n - 1; x++) {
      const i = y * n + x, w = wet[i]; if (w < 0.05) continue; any = true;
      const j = i + (pass ? n : 1), v = Math.min(w, wet[j] + 0.25) * 0.16;
      if (Math.hypot((j % n) - n / 2 + 0.5, ((j / n) | 0) - n / 2 + 0.5) > n / 2 - 2) continue;
      const a = mass[i], b = mass[j], ab = a * v, ba = b * v, na = a - ab + ba, nb = b - ba + ab;
      for (const k of this.ks) { const p = k[i], q = k[j]; if (na > 1e-6) k[i] = (p * (a - ab) + q * ba) / na; if (nb > 1e-6) k[j] = (q * (b - ba) + p * ab) / nb; }
      mass[i] = na; mass[j] = nb;
    }
    for (let i = 0; i < wet.length; i++) wet[i] *= 0.965;
    return any;
  }
  get color() { return this.load.m > 0.01 ? rgbToHex(...ksToRgb(this.load.ks)) : null; }
  render(ctx) {
    const { n } = this, d = ctx.createImageData(n, n);
    for (let i = 0; i < n * n; i++) {
      const m = this.mass[i]; if (m < 0.004) continue;
      const [r, g, b] = ksToRgb([this.ks[0][i], this.ks[1][i], this.ks[2][i]]);
      d.data[i * 4] = r; d.data[i * 4 + 1] = g; d.data[i * 4 + 2] = b; d.data[i * 4 + 3] = 255 * (1 - Math.exp(-m * 3.4));
    }
    ctx.clearRect(0, 0, n, n); ctx.putImageData(d, 0, 0);
  }
  store() {
    const { n } = this, o = new Uint8Array(n * n * 4);
    for (let i = 0; i < n * n; i++) { o[i * 4] = clamp(this.mass[i] * 60, 0, 255); for (let c = 0; c < 3; c++) o[i * 4 + 1 + c] = clamp(Math.sqrt(this.ks[c][i]) * 22, 0, 255); }
    let s = ''; for (let i = 0; i < o.length; i += 8192) s += String.fromCharCode(...o.subarray(i, i + 8192));
    try { localStorage.setItem(KEY, btoa(s)); } catch { /* egal */ }
  }
  restore() {
    try {
      const s = atob(localStorage.getItem(KEY) || ''); if (s.length !== this.n * this.n * 4) return;
      for (let i = 0; i < this.mass.length; i++) { this.mass[i] = s.charCodeAt(i * 4) / 60; for (let c = 0; c < 3; c++) this.ks[c][i] = (s.charCodeAt(i * 4 + 1 + c) / 22) ** 2; }
    } catch { /* leerer Teller */ }
  }
}
