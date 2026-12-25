// Rechenkern für nasse Farbe auf einem Gitter, gemeinsam für Aquarellblatt und Mischteller.
//   w   Wasser auf der Oberfläche      s   Kapillarwasser in den Papierfasern
//   q[] im Wasser schwebendes Pigment  d[] abgelagertes Pigment (je Farbstoff ein Feld)
// Ein Schritt rechnet Strömung, Diffusion, Kapillarwirkung, Verdunstung, Ablagern und Anlösen.
// Alles ist wiederholbar: gleiche Eingaben ergeben dasselbe Bild, es gibt keinen Zufall zur Laufzeit.
import { rng, clamp } from './geom.js';
import { nassSchritte, kannKern } from './kern.js';

const N = 256; let papier;
/** Papierrelief H (0 Tal, 1 Kuppe) und Saugfähigkeit F der Fasern als nahtlose Kachel */
export function relief() {
  if (papier) return papier;
  const z = rng(90210), H = new Float32Array(N * N), F = new Float32Array(N * N);
  const rausch = (o, gx, gy, a) => {
    const v = Float32Array.from({ length: gx * gy }, z), fx = gx / N, fy = gy / N, S = (t) => t * t * (3 - 2 * t);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const X = x * fx, Y = y * fy, i = X | 0, j = Y | 0, u = S(X - i), t = S(Y - j), I = (i + 1) % gx, J = (j + 1) % gy;
      o[y * N + x] += a * ((v[j * gx + i] * (1 - u) + v[j * gx + I] * u) * (1 - t) + (v[J * gx + i] * (1 - u) + v[J * gx + I] * u) * t - 0.5);
    }
  };
  rausch(H, 57, 53, 1); rausch(H, 71, 79, 0.6); rausch(H, 37, 41, 0.8); rausch(H, 19, 17, 0.35);
  // Fasern liegen längs und quer, dadurch kriecht Wasser ungleichmäßig
  rausch(F, 23, 79, 0.7); rausch(F, 83, 19, 0.7); rausch(F, 13, 11, 0.8); rausch(F, 47, 43, 0.6);
  for (const f of [H, F]) { let a = Infinity, b = -Infinity; for (const v of f) { if (v < a) a = v; if (v > b) b = v; } for (let i = 0; i < f.length; i++) f[i] = Math.min(1, Math.max(0, ((f[i] - a) / (b - a) - 0.5) * 1.5 + 0.5)); }
  return (papier = { H, F, N });
}
/** Verhalten der Unterlage. Porzellan saugt nicht, hat kein Relief und hält Farbe nicht fest. */
export const PAPIER = { saugt: 0.25, kapillar: 0.42, faser: 3.4, relief: 0.07, haftet: 1, fluss: 0.21, diffusion: 0.075, rand: 0.3, film: 0.2, saum: 9, verdunstung: 0.0042, trocken: 0.0019 };
export const PORZELLAN = { saugt: 0, kapillar: 0, faser: 0, relief: 0, haftet: 0, fluss: 0.16, diffusion: 0.1, rand: 0.34, film: 0.5, saum: 1, verdunstung: 0.0075, trocken: 0 };
const EPS = 1e-4, BLOCK = 255;

export class Nass {
  /** x0,y0: Gitterursprung, nx,ny: Größe, stoffe: [{korn, haft, fein}], zelle: Papierpunkte je Zelle */
  constructor(x0, y0, nx, ny, stoffe, art = PAPIER, zelle = 1) {
    Object.assign(this, { x0, y0, nx, ny, stoffe, art, zelle, takt: 0, neigung: 0, zahl: 0 });
    const n = nx * ny, f = () => new Float32Array(n); this.w = f(); this.s = f(); this.q = stoffe.map(f); this.d = stoffe.map(f); this.on = new Uint8Array(n); this.liste = new Int32Array(n);
    this.#rahmen(); this.#blatt();
  }
  #rahmen() { const { nx, ny, on } = this; for (let x = 0; x < nx; x++) on[x] = on[(ny - 1) * nx + x] = BLOCK; for (let y = 0; y < ny; y++) on[y * nx] = on[y * nx + nx - 1] = BLOCK; }
  #blatt() {
    const { nx, ny, x0, y0, zelle } = this, n = nx * ny, h = (this.h = new Float32Array(n)), c = (this.c = new Float32Array(n)); if (!this.art.saugt) return;
    // Das Relief hängt am Ort und nicht am Gitterausschnitt, sonst sähe ein vergrößertes Gitter anders aus
    const { H, F } = relief(), M = N - 1;
    for (let y = 0; y < ny; y++) {
      const Y = (y + y0) * zelle, j = Math.floor(Y), v = Y - j, a = (j & M) * N, b = ((j + 1) & M) * N;
      for (let x = 0; x < nx; x++) {
        const X = (x + x0) * zelle, i = Math.floor(X), u = X - i, k = i & M, l = (i + 1) & M, g = (f) => (f[a + k] * (1 - u) + f[a + l] * u) * (1 - v) + (f[b + k] * (1 - u) + f[b + l] * u) * v;
        h[y * nx + x] = g(H); c[y * nx + x] = 0.07 + 0.5 * g(F) ** 1.7;
      }
    }
  }
  /** Kopie, auf Wunsch mit größerem Ausschnitt und weiteren Farbstoffen */
  kopie(x0 = this.x0, y0 = this.y0, x1 = this.x0 + this.nx, y1 = this.y0 + this.ny, stoffe = this.stoffe) {
    x0 = Math.min(x0, this.x0); y0 = Math.min(y0, this.y0); x1 = Math.max(x1, this.x0 + this.nx); y1 = Math.max(y1, this.y0 + this.ny);
    const o = new Nass(x0, y0, x1 - x0, y1 - y0, stoffe, this.art, this.zelle), { nx, ny } = this, dx = this.x0 - x0, dy = this.y0 - y0; o.takt = this.takt; o.neigung = this.neigung;
    const paare = [[this.w, o.w], [this.s, o.s], ...this.q.map((f, k) => [f, o.q[k]]), ...this.d.map((f, k) => [f, o.d[k]])];
    for (const [a, b] of paare) for (let y = 1; y < ny - 1; y++) b.set(a.subarray(y * nx + 1, y * nx + nx - 1), (y + dy) * o.nx + dx + 1);
    for (let k = 0; k < this.zahl; k++) { const i = this.liste[k], j = (((i / nx) | 0) + dy) * o.nx + (i % nx) + dx; o.on[j] = this.on[i]; o.liste[o.zahl++] = j; }
    return o;
  }
  /** Zelle als nass melden: sie und ihre Nachbarn werden ab jetzt gerechnet */
  wach(i) {
    const { on, liste, nx } = this; if (on[i] >= 2) return; if (!on[i]) liste[this.zahl++] = i; on[i] = 2;
    if (!on[i - 1]) { on[i - 1] = 1; liste[this.zahl++] = i - 1; } if (!on[i + 1]) { on[i + 1] = 1; liste[this.zahl++] = i + 1; }
    if (!on[i - nx]) { on[i - nx] = 1; liste[this.zahl++] = i - nx; } if (!on[i + nx]) { on[i + nx] = 1; liste[this.zahl++] = i + nx; }
  }
  /** Ein Zeitschritt. false = alles trocken */
  schritt() { return this.schritte(1); }
  /** Bis zu n Zeitschritte. false = alles trocken */
  schritte(n) { const r = nassSchritte(this, n); if (r) { this.takt += r[0]; return r[1]; } while (n-- > 0) if (!this.#einer()) return false; return true; }
  /** So viele Schritte dauern nur ein paar Millisekunden */
  happen() { return kannKern() ? clamp(Math.round(1e6 / (this.zahl + 1)), 1, 24) : 1; }
  #einer() {
    const { w, s, q, d, h, c, on, liste, nx, art: A, stoffe, neigung } = this, Z = this.zahl, K = q.length, n = w.length;
    if (this.dw?.length !== n || this.dq.length !== K) { this.dw = new Float32Array(n); this.ds = new Float32Array(n); this.dq = q.map(() => new Float32Array(n)); this.fluss = new Float32Array(n * 2); this.saug = new Float32Array(n * 2); }
    const { dw, ds, dq, fluss: F, saug: G } = this, { fluss, diffusion, kapillar, faser, relief: R, rand, film, haftet, saugt, saum, verdunstung, trocken } = A; this.takt++;
    // 1. Wasser zwischen Nachbarn: auf der Oberfläche strömt es, in den Fasern wird es gesaugt.
    //    Gemerkt wird je Kante der Anteil (positiv: von i nach j), mit dem das Pigment gleich mitzieht.
    for (let z = 0; z < Z; z++) {
      const i = liste[z], wi = w[i], si = s[i];
      for (let r = 0; r < 2; r++) {
        const j = r ? i + nx : i + 1, e = 2 * i + r, wj = w[j], sj = s[j]; F[e] = G[e] = 0; if ((wi < EPS && wj < EPS && si < EPS && sj < EPS) || on[j] === BLOCK) continue;
        if (wi > EPS || wj > EPS) {
          const D = wi - wj + (h[i] - h[j]) * R + (r ? neigung : 0), vor = D > 0, a = vor ? i : j, b = vor ? j : i, wa = w[a];
          if (wa > EPS) {
            // Dünne Wasserfilme sind zäh und strömen kaum noch.
            // Haftrand: Auf Trockenes tritt Wasser erst über, wenn es hoch genug steht; feuchtes Papier lässt es laufen
            const halt = w[b] > 0.012 ? 0 : rand * (1 - Math.min(1, (s[b] / (c[b] || 1)) * 1.25)), f = Math.min((vor ? D : -D) * fluss * (wa < film ? wa / film : 1), (wa - halt) * 0.2);
            if (f > 0) { dw[a] -= f; dw[b] += f; const t = f / (wa + s[a] * 0.3); F[e] = vor ? t : -t; }
          }
        }
        if (kapillar) {
          const D = si - sj, vor = D > 0, a = vor ? i : j, b = vor ? j : i, sa = s[a], rest = c[a] * 0.3;
          // Fasern geben erst ab einer Restfeuchte weiter: die Front bleibt irgendwann stehen
          if (sa > rest) {
            const f = Math.min((vor ? D : -D) * kapillar * (0.12 + faser * c[a] * c[b] * 4), (sa - rest) * 0.24, c[b] - s[b]);
            if (f > 0) { ds[a] -= f; ds[b] += f; const t = Math.min(0.1, (f / (w[a] + sa)) * 1.1); G[e] = vor ? t : -t; }
          }
        }
      }
    }
    // 2. Pigment zieht mit und diffundiert, dann lagert es sich ab oder löst sich wieder
    for (let k = 0; k < K; k++) {
      const Q = q[k], P = dq[k], fein = stoffe[k].fein ?? 0.5, m = diffusion * (0.5 + fein);
      for (let z = 0; z < Z; z++) {
        const i = liste[z], a = Q[i];
        for (let r = 0; r < 2; r++) {
          const j = r ? i + nx : i + 1, b = Q[j]; if (a === 0 && b === 0) continue;
          const f = F[2 * i + r], g = G[2 * i + r] * fein, x = Math.min(w[i], w[j]);
          const p = (f > 0 ? f * a : f * b) + (g > 0 ? g * a : g * b) + (x > 0.01 ? (a - b) * m * Math.min(1, x * 8) : 0); if (p) { P[i] -= p; P[j] += p; }
        }
      }
    }
    // 3. Wasser je Zelle: einsickern und verdunsten. Offene Ränder zählen nach dem Stand vor diesem Schritt, dann ist die Reihenfolge egal
    let nass = false; const O = (this.offen ||= new Uint8Array(n));
    for (let z = 0; z < Z; z++) { const i = liste[z], t = c[i] * 0.55; O[i] = (w[i - 1] < EPS && s[i - 1] <= t) + (w[i + 1] < EPS && s[i + 1] <= t) + (w[i - nx] < EPS && s[i - nx] <= t) + (w[i + nx] < EPS && s[i + nx] <= t); }
    for (let z = 0; z < Z; z++) {
      const i = liste[z]; let W = w[i] + dw[i], S = s[i] + ds[i]; dw[i] = 0; ds[i] = 0; if (W < 0) W = 0;
      if (W > EPS) {
        if (saugt) { const a = Math.min(W, saugt * (c[i] - S) * 0.5); if (a > 0) { W -= a; S += a; } }
        // Am Rand der Pfütze verdunstet mehr: das nachströmende Wasser trägt Pigment dorthin (dunkler Saum)
        // Als Rand zählt nur trockene Umgebung, nicht was innerhalb der Pfütze gerade abtrocknet
        W -= verdunstung * (1 + saum * O[i]); if (W < 0) W = 0;
      } else if (S > 0) { S -= trocken; if (S < 0) S = 0; }
      w[i] = W; s[i] = S; if (W + S > EPS) { if (W > EPS || S > c[i] * 0.36) nass = true; if (on[i] === 1) this.wach(i); } // unter dieser Restfeuchte bewegt sich nichts mehr
    }
    for (let k = 0; k < K; k++) {
      const Q = q[k], P = dq[k], E = d[k], { haft, korn } = stoffe[k];
      for (let z = 0; z < Z; z++) {
        const i = liste[z], e = E[i], p = Q[i] + P[i]; P[i] = 0; if (p < 1e-7 && e <= 0) { Q[i] = 0; continue; } // verschwindend kleine Zahlen rechnen Prozessoren sehr langsam
        const W = w[i]; if (W + s[i] <= EPS) { E[i] = e + p; Q[i] = 0; continue; }
        // Schwere, körnige Pigmente sinken in die Täler, feine haften sofort an der Faser
        const tal = 1 - 2 * h[i], ab = haftet ? p * Math.min(0.5, (0.0035 + 0.005 * haft + 0.011 * korn * Math.max(0, 0.1 + 1.5 * tal)) * (W > 0.02 ? 1 : 5)) : W > 0.02 ? 0 : p * 0.3;
        const auf = W > 0.02 ? e * (haftet ? 0.03 * (1 - haft) * Math.min(1, W * 1.6) * (1 - 0.8 * korn * Math.max(0, tal)) : 0.35) : 0;
        Q[i] = p - ab + auf; E[i] = e + ab - auf;
      }
    }
    return nass;
  }
  /** Rechnet, bis alles trocken ist */
  trocknen(max = 420) { for (let i = 0, n; i < max; i += n) { n = Math.min(24, max - i); if (!this.schritte(n)) break; } this.absetzen(); return this; }
  absetzen() { for (let k = 0; k < this.q.length; k++) for (let z = 0; z < this.zahl; z++) { const i = this.liste[z]; this.d[k][i] += this.q[k][i]; this.q[k][i] = 0; this.w[i] = this.s[i] = 0; } }
  /** Steht an dieser Gitterstelle noch Feuchtigkeit? */
  feucht(x, y) { x = Math.round(x) - this.x0; y = Math.round(y) - this.y0; if (x < 1 || y < 1 || x >= this.nx - 1 || y >= this.ny - 1) return false; const i = y * this.nx + x; return this.w[i] > 0.01 || this.s[i] > this.c[i] * 0.45; }
}
