// Mischteller: Pigmentmasse und K/S-Werte je Zelle, der Pinsel nimmt auf und gibt ab.
import { toKS, ksToRgb, rgbToHex } from './color.js';
import { clamp, rng } from './geom.js';

const KEY = 'krakelo.teller2';
export class Plate {
  constructor(n = 160) {
    this.n = n; this.mass = new Float32Array(n * n); this.ks = [0, 1, 2].map(() => new Float32Array(n * n)); this.wet = new Float32Array(n * n);
    this.load = { m: 0, ks: [0, 0, 0], w: 0.5 }; this.clean = false; this.r = n / 15; this.rand = n / 2 - 3;
    const z = rng(4711); this.korn = Float32Array.from({ length: n * n }, () => 0.93 + z() * 0.14); this.weich = new Float32Array(n * n);
    this.restore();
  }
  /** Pinsel mit reinem Pigment laden */
  dip(hex, water = 0.4) { this.load = { m: 1, ks: toKS(hex), w: water }; this.clean = false; }
  rinse() { this.load = { m: 0, ks: [0, 0, 0], w: 1 }; this.clean = true; }
  wash() { this.mass.fill(0); this.wet.fill(0); this.ks.forEach((k) => k.fill(0)); this.store(); }
  innen(x, y) { return Math.hypot(x - this.n / 2 + 0.5, y - this.n / 2 + 0.5) < this.rand; }
  /** Strich von (x0,y0) nach (x1,y1) in Zellkoordinaten */
  drag(x0, y0, x1, y1) {
    const d = Math.hypot(x1 - x0, y1 - y0), n = Math.max(1, Math.round(d / 2)), k = Math.min(1, d / 2 / n);
    for (let i = 1; i <= n; i++) this.dab(x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n, k);
  }
  /** Ein Tupfer; k = Anteil eines vollen Schritts, damit langsames Ziehen nicht mehr Farbe abgibt */
  dab(cx, cy, k = 1) {
    const { n, r, load: L } = this, g = [0, 0, 0]; let gm = 0, given = 0;
    // Wasser verdünnt: ein nasser Pinsel trägt weniger Pigment auf, nimmt aber mehr mit
    const gab = 0.062 * (1 - 0.72 * L.w) * L.m * k, nahm = 0.062 * k;
    for (let y = Math.max(0, Math.floor(cy - r)); y <= Math.min(n - 1, cy + r); y++) for (let x = Math.max(0, Math.floor(cx - r)); x <= Math.min(n - 1, cx + r); x++) {
      const d = Math.hypot(x - cx, y - cy) / r; if (d >= 1 || !this.innen(x, y)) continue;
      const i = y * n + x, f = Math.min(1, (1 - d) * 2.4), m = this.mass[i], give = gab * f, take = m * nahm * f, q = m - take + give;
      for (let c = 0; c < 3; c++) { const v = m > 1e-6 ? this.ks[c][i] : 0; this.ks[c][i] = q > 1e-6 ? (v * (m - take) + L.ks[c] * give) / q : 0; g[c] += v * take; }
      this.mass[i] = q; gm += take; given += give; this.wet[i] = Math.max(this.wet[i], f * (0.3 + 0.7 * L.w));
    }
    // Vorrat des Pinsels in Zellmassen: reicht für einige Züge, übernimmt unterwegs die Mischung
    const V = r * r * 9, keep = Math.max(0, L.m * V - given), t = keep + gm;
    if (t > 1e-6) { for (let c = 0; c < 3; c++) L.ks[c] = (L.ks[c] * keep + g[c]) / t; L.m = Math.min(1, t / V); if (L.m > 0.01) this.clean = false; }
  }
  /** Farbe vom Teller aufnehmen (Antippen) */
  pick(cx, cy) {
    const { n } = this; let m = 0, z = 0; const s = [0, 0, 0];
    for (let y = Math.max(0, Math.round(cy) - 3); y <= Math.min(n - 1, cy + 3); y++) for (let x = Math.max(0, Math.round(cx) - 3); x <= Math.min(n - 1, cx + 3); x++) { const i = y * n + x, w = this.mass[i]; m += w; z++; for (let c = 0; c < 3; c++) s[c] += this.ks[c][i] * w; }
    if (!z || m / z < 0.06) return false;
    this.load = { m: 1, ks: s.map((v) => v / m), w: this.load.w }; this.clean = false; return true;
  }
  /** Feuchte Farbe verläuft; liefert false, wenn alles trocken ist */
  flow() {
    const { n, mass, wet } = this; let any = false;
    for (let pass = 0; pass < 2; pass++) for (let y = 1; y < n - 1; y++) for (let x = 1; x < n - 1; x++) {
      const i = y * n + x, w = wet[i], j = i + (pass ? n : 1); if (w < 0.05 && wet[j] < 0.05) continue; any = true;
      if (!this.innen(j % n, (j / n) | 0) || !this.innen(x, y)) continue;
      // Auf Trockenes läuft Farbe kaum: so bleiben die Ränder einer Pfütze stehen
      const v = Math.min(w, wet[j] + 0.05, w + 0.05) * 0.2, a = mass[i], b = mass[j], ab = a * v, ba = b * v, na = a - ab + ba, nb = b - ba + ab;
      for (const k of this.ks) { const p = k[i], q = k[j]; if (na > 1e-6) k[i] = (p * (a - ab) + q * ba) / na; if (nb > 1e-6) k[j] = (q * (b - ba) + p * ab) / nb; }
      mass[i] = na; mass[j] = nb;
    }
    for (let i = 0; i < wet.length; i++) wet[i] *= 0.965;
    return any;
  }
  get color() { return this.load.m > 0.01 ? rgbToHex(...ksToRgb(this.load.ks)) : null; }
  /** Lasierend auf weißem Porzellan: dünne Farbe leuchtet hell, am Pfützenrand sammelt sich Pigment */
  render(ctx) {
    const { n, mass, weich: W } = this, d = ctx.createImageData(n, n), o = d.data;
    for (let y = 2; y < n - 2; y++) for (let x = 2; x < n - 2; x++) { const i = y * n + x; W[i] = (mass[i - 2] + mass[i + 2] + mass[i - 2 * n] + mass[i + 2 * n]) / 4; }
    for (let i = 0; i < n * n; i++) {
      const m = mass[i]; if (m < 0.006) continue;
      const t = Math.min(1.35, (m * 1.5 + Math.max(0, m - W[i]) * 4) * this.korn[i]), c = ksToRgb([this.ks[0][i], this.ks[1][i], this.ks[2][i]]);
      for (let k = 0; k < 3; k++) o[i * 4 + k] = 255 * (Math.max(6, c[k]) / 255) ** t;
      o[i * 4 + 3] = Math.min(255, m * 5000);
    }
    ctx.putImageData(d, 0, 0);
  }
  store() {
    const { n } = this, o = new Uint8Array(n * n * 4);
    // Vierte Wurzel: feine Stufen auch bei hellen Pigmenten; gerundet, damit wiederholtes Laden nichts verändert
    for (let i = 0; i < n * n; i++) { o[i * 4] = clamp(Math.round(this.mass[i] * 200), 0, 255); for (let c = 0; c < 3; c++) o[i * 4 + 1 + c] = clamp(Math.round(this.ks[c][i] ** 0.25 * 76), 0, 255); }
    let s = ''; for (let i = 0; i < o.length; i += 8192) s += String.fromCharCode(...o.subarray(i, i + 8192));
    try { localStorage.setItem(KEY, btoa(s)); } catch { /* egal */ }
  }
  restore() {
    try {
      localStorage.removeItem('krakelo.teller'); const s = atob(localStorage.getItem(KEY) || ''); if (s.length !== this.n * this.n * 4) return;
      for (let i = 0; i < this.mass.length; i++) { this.mass[i] = s.charCodeAt(i * 4) / 200; for (let c = 0; c < 3; c++) this.ks[c][i] = (s.charCodeAt(i * 4 + 1 + c) / 76) ** 4; }
    } catch { /* leerer Teller */ }
  }
}
