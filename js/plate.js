// Mischteller aus Porzellan: derselbe Rechenkern wie auf dem Blatt (nass.js), nur ohne Saugen und Relief.
// Je Zelle fließen fünf Größen mit dem Wasser: Pigmentmenge, Absorption je Farbkanal und Streuung.
import { stoff, schicht, kodiert, rgbToHex } from './color.js';
import { felder, kannGL, schnell, langsam } from './nassbild.js';
import { clamp } from './geom.js';
import { Nass, PORZELLAN } from './nass.js';

const KEY = 'krakelo.teller4', ALT = 160, FELDER = Array.from({ length: 5 }, () => ({ korn: 0, haft: 0, fein: 0.5 })), LEER = [0, 0, 0, 0];
export class Plate {
  constructor(n = 240) {
    this.n = n; this.r = n / 15; this.rand = n / 2 - 3; this.load = { m: 0, v: LEER.slice(), w: 0.5 }; this.clean = false;
    this.wash(false); this.restore();
  }
  /** Pinsel mit reinem Pigment laden */
  dip(hex, water = 0.4) { const f = stoff(hex); this.load = { m: 1, v: [...f.K, f.S], w: water, hex, voll: true }; this.clean = false; }
  rinse() { this.load = { m: 0, v: LEER.slice(), w: 1 }; this.clean = true; }
  wash(merken = true) {
    const { n } = this, g = (this.g = new Nass(0, 0, n, n, FELDER, PORZELLAN)); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!this.innen(x, y)) g.on[y * n + x] = 255;
    if (merken) this.store();
  }
  innen(x, y) { return Math.hypot(x - this.n / 2 + 0.5, y - this.n / 2 + 0.5) < this.rand; }
  /** Strich von (x0,y0) nach (x1,y1) in Zellkoordinaten */
  drag(x0, y0, x1, y1) {
    const d = Math.hypot(x1 - x0, y1 - y0), s = this.n / 80, n = Math.max(1, Math.round(d / s)), k = Math.min(1, d / s / n);
    for (let i = 1; i <= n; i++) this.dab(x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n, k);
  }
  /** Ein Tupfer; k = Anteil eines vollen Schritts, damit langsames Ziehen nicht mehr Farbe abgibt */
  dab(cx, cy, k = 1) {
    const { n, r, load: L, g: { w, q, d } } = this, auf = LEER.slice(); let gm = 0, given = 0;
    // Wasser verdünnt: ein nasser Pinsel trägt weniger Pigment auf, ein leerer saugt sich zuerst voll
    const gab = 0.062 * (1 - 0.72 * L.w) * L.m * k, nahm = k * (0.036 + 0.19 * (1 - Math.min(1, L.m * 3)));
    for (let y = Math.max(0, Math.floor(cy - r)); y <= Math.min(n - 1, cy + r); y++) for (let x = Math.max(0, Math.floor(cx - r)); x <= Math.min(n - 1, cx + r); x++) {
      const e = Math.hypot(x - cx, y - cy) / r; if (e >= 1 || !this.innen(x, y)) continue;
      const i = y * n + x, f = Math.min(1, (1 - e) * 2.4), give = gab * f, bleibt = 1 - nahm * f;
      // Der nasse Pinsel löst auch Angetrocknetes: alles unter ihm schwebt wieder
      for (let c = 0; c < 5; c++) { const v = q[c][i] + d[c][i], t = v * (1 - bleibt); d[c][i] = 0; q[c][i] = v - t + (c ? L.v[c - 1] : 1) * give; if (c) auf[c - 1] += t; else gm += t; }
      given += give; w[i] = Math.min(0.9, Math.max(w[i], f * (0.2 + 0.5 * L.w)) + 0.02 * L.w * f * k); this.g.wach(i);
    }
    // Vorrat des Pinsels in Zellmassen: Geladen hält er seine Farbe einige Züge lang und übernimmt erst nach und nach die Mischung, ausgewaschen saugt er schnell auf
    const V = r * r * (L.voll ? 24 : 9), keep = Math.max(0, L.m * V - given), t = keep + gm;
    if (t > 1e-6) { for (let c = 0; c < 4; c++) L.v[c] = (L.v[c] * keep + auf[c]) / t; L.m = Math.min(1, t / V); if (gm > 1e-4 * V && auf.some((v, c) => Math.abs(v / gm - L.v[c]) > 1e-3 * (1 + L.v[c]))) L.hex = null; if (L.m > 0.01) this.clean = false; }
  }
  /** Farbe vom Teller aufnehmen (Antippen) */
  pick(cx, cy) {
    const { n, g: { q, d } } = this, s = LEER.slice(); let m = 0, z = 0;
    for (let y = Math.max(0, Math.round(cy) - 3); y <= Math.min(n - 1, cy + 3); y++) for (let x = Math.max(0, Math.round(cx) - 3); x <= Math.min(n - 1, cx + 3); x++) { const i = y * n + x; m += q[0][i] + d[0][i]; z++; for (let c = 0; c < 4; c++) s[c] += q[c + 1][i] + d[c + 1][i]; }
    if (!z || m / z < 0.06) return false;
    this.load = { m: 1, v: s.map((v) => v / m), w: this.load.w, voll: true }; this.clean = false; return true;
  }
  /** Feuchte Farbe verläuft; liefert false, wenn alles trocken ist */
  flow() { return this.g.schritt(); }
  get color() { const L = this.load; return L.m <= 0.01 ? null : L.hex || rgbToHex(...[0, 1, 2].map((c) => 255 * kodiert(schicht(L.v[c], L.v[3])[0]))); }
  /** Auf weißem Porzellan: dünne Farbe leuchtet, dicke deckt. Gemischt wird für jeden Bildpunkt; fliesst: ohne Grafikeinheit derweil gröber */
  render(ctx, fliesst = false) {
    const { n, g: { q, d } } = this, w = ctx.canvas.width, f = (this.f ||= felder(n, n)), { A, M } = f, t = 1.5; f.v++;
    for (let i = 0; i < n * n; i++) { M[i] = q[0][i] + d[0][i]; const j = 4 * i; for (let c = 0; c < 4; c++) A[j + c] = (q[c + 1][i] + d[c + 1][i]) * t; }
    const gl = kannGL(f), k = gl || !fliesst ? w : Math.min(w, n), L = [n / k, 0, 0, n / k], o = { papier: false, arten: ['teller'], alt: this.alt }; let b;
    if (gl) b = this.alt = schnell(f, L, [0, 0], k, k, o); else { const z = langsam(f, L, [0, 0], k, k, o); let r; do r = z.next(); while (!r.done); b = r.value; }
    ctx.globalCompositeOperation = 'copy'; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(b.teller, 0, 0, w, w); ctx.globalCompositeOperation = 'source-over';
  }
  store() {
    const { n, g: { q, d } } = this, N = n * n, o = new Uint8Array(N * 5);
    // Menge und Verhältnisse je Zelle, vierte Wurzel für feine Stufen; gerundet, damit wiederholtes Laden nichts verändert
    for (let i = 0; i < N; i++) { const m = q[0][i] + d[0][i]; o[i] = clamp(Math.round(m * 200), 0, 255); if (o[i]) for (let c = 1; c < 5; c++) o[c * N + i] = clamp(Math.round((Math.max(0, q[c][i] + d[c][i]) / m) ** 0.25 * 91), 0, 255); }
    let s = ''; for (let i = 0; i < o.length; i += 8192) s += String.fromCharCode(...o.subarray(i, i + 8192));
    try { localStorage.setItem(KEY, btoa(s)); } catch { /* egal */ }
  }
  restore() {
    try {
      for (const k of ['krakelo.teller', 'krakelo.teller2']) localStorage.removeItem(k); const alt = localStorage.getItem(KEY) ? '' : localStorage.getItem('krakelo.teller3'), m = alt ? ALT : this.n, N = m * m, { n } = this, { d } = this.g, s = atob(alt || localStorage.getItem(KEY) || ''); if (s.length !== N * 5) return;
      const o = LEER.concat(0).map(() => new Float32Array(N)); for (let i = 0; i < N; i++) { const v = (o[0][i] = s.charCodeAt(i) / 200); for (let c = 1; c < 5; c++) o[c][i] = (s.charCodeAt(c * N + i) / 91) ** 4 * v; }
      if (!alt) { o.forEach((f, c) => d[c].set(f)); return; }
      // Teller aus einer früheren Fassung mit gröberem Gitter übernehmen
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { if (!this.innen(x, y)) continue; const u = clamp(((x + 0.5) * m) / n - 0.5, 0, m - 1.001), v = clamp(((y + 0.5) * m) / n - 0.5, 0, m - 1.001), i = u | 0, j = v | 0, a = u - i, b = v - j, p = j * m + i; o.forEach((f, c) => { d[c][y * n + x] = (f[p] * (1 - a) + f[p + 1] * a) * (1 - b) + (f[p + m] * (1 - a) + f[p + m + 1] * a) * b; }); }
      this.store(); localStorage.removeItem('krakelo.teller3');
    } catch { /* leerer Teller */ }
  }
}
