// Kleinster Krümmungsradius für Acryl. Beim Ziehen und Rühren werden Farbfäden sonst beliebig dünn; echte Farbe lässt das
// nicht zu, denn ihre Oberflächenspannung rundet alles ab, was enger ist als ein bestimmter Radius (el.kr, lokale Einheiten).
// Gerechnet wird ein Schritt des Schwellwertverfahrens von Merriman, Bence und Osher (Bewegung nach mittlerer Krümmung):
// Je Farbe, Papier eingeschlossen, wird die Zugehörigkeit mit einer Glockenkurve verwischt, dann gewinnt überall der größte Anteil.
// Abgetastet wird auf einem festen Raster, das am Guss hängt. Darum passen Kacheln und Zoomstufen zusammen, und tief
// hineingezoomt kostet ein Bild kaum mehr als die Bildpunkte selbst.
import { clamp } from './geom.js';
import { acrylstoff, schicht, kodiert } from './color.js';
import { baue, Sieb } from './spur.js';
import { zellen, verwischeKern, rundeKern } from './kern.js';
import { SPALT, quadrate, freiraum, uebergang, ton } from './acryl.js';

/** So groß muss der Anteil in der Mitte sein, damit ein freier Fleck stehen bleibt. Das ist genau ab dem Radius FLECK · Breite der Glocke der Fall */
const KLAR = 0.68, FLECK = Math.sqrt(-2 * Math.log(1 - KLAR)), glocke = (el) => (el.kr || 0) / FLECK, WULST = 1.8;
/** Sind die Rundungen bei k Bildpunkten je Einheit zu sehen? Sonst rechnet acryl.js jeden Bildpunkt für sich */
export const rundet = (el, k) => glocke(el) * k >= 0.6;
/** So weit reicht der Einfluss der Umgebung, in lokalen Einheiten */
export const reichweite = (el, k) => { const g = glocke(el), s = schritt(g, k); return 2 * SPALT + innen(el, g, s); };
const innen = (el, g, s) => 2.6 * WULST + 3 * g + (4 + halt(g, s)) * s + 2.5 * uebergang(el);
/** So viele Zellen weit darf ein dünner Ausläufer über eine kräftige Stelle hinausreichen */
const halt = (g, s) => Math.round((5 * g) / s) + 1;
/** Rasterzellen für eine Kachel mit w × h Bildpunkten: zum Schätzen der Dauer */
export const rundZellen = (el, k, w, h) => { const s = schritt(glocke(el), k), m = 2 * reichweite(el, k); return ((w / k + m) / s) * ((h / k + m) / s); };
const schritt = (g, k) => { let s = Math.min(g, 0.5); while (s * 2 <= g && s * 2 * k <= 1) s *= 2; return s; };

/** Glockenkurve der Breite r Zellen: Gewichte ab der Mitte */
const gewichte = (r) => { const g = Float64Array.from({ length: Math.ceil(3 * r) + 1 }, (_, i) => Math.exp((-i * i) / (2 * r * r))); let s = 0; for (let i = 0; i < g.length; i++) s += i ? 2 * g[i] : g[i]; return g.map((v) => v / s); };
/** Verwischt f erst längs, dann quer. Rand: Wert der letzten Zelle */
function verwische(f, W, H, r, t) {
  const G = gewichte(r), K = verwischeKern(f, W, H, G); if (K) { f.set(K); return f; }
  const m = G.length - 1, g = Float64Array.from({ length: 2 * m + 1 }, (_, i) => G[Math.abs(i - m)]);
  const gang = (a, b, n, dn, l, dl) => { for (let q = 0; q < l; q++) { const o = q * dl; let gleich = m, alt = a[o]; for (let i = 1; i < m && i < n; i++) if (a[o + i * dn] !== alt) gleich = 0;
    for (let i = 0; i < n; i++) { const neu = a[o + Math.min(n - 1, i + m) * dn]; gleich = neu === alt ? gleich + 1 : 0; alt = neu; if (gleich > 2 * m) { b[o + i * dn] = neu; continue; } let v = 0; if (i >= m && i < n - m) for (let e = 0, j = o + (i - m) * dn; e < g.length; e++, j += dn) v += g[e] * a[j]; else for (let e = -m; e <= m; e++) v += g[e + m] * a[o + clamp(i + e, 0, n - 1) * dn]; b[o + i * dn] = v; } } };
  gang(f, t, W, 1, H, W); gang(t, f, H, W, W, 1); return f;
}
/** Kubische B-Splines an der Stelle t zwischen zwei Zellen: vier Gewichte, danach vier Steigungen */
function spline(t, o, i) {
  const q = t * t, c = q * t, u = 1 - t; o[i] = (u * u * u) / 6; o[i + 1] = (3 * c - 6 * q + 4) / 6; o[i + 2] = (-3 * c + 3 * q + 3 * t + 1) / 6; o[i + 3] = c / 6;
  o[i + 4] = (-u * u) / 2; o[i + 5] = (3 * q - 4 * t) / 2; o[i + 6] = (-3 * q + 2 * t + 1) / 2; o[i + 7] = q / 2;
}
/**
 * Schritt 3 ohne Rechenkern (sonst rundeKern() in kern.js). F: Anteile der Farben, P bekommt den des Papiers, alle verwischt.
 * Ergebnis je Zelle: wulst (gehört sie Farbe, verwischt), rein (Nummer + 1 des Feldes, dem sie so gut wie ganz gehört), klasse (Farbe fürs Vermengen oder -1)
 */
function* entscheide(F, deck, P, W, H, r, r2, HALT, FREI, steil, t) {
  const N = W * H, C = F.length, A = [...F, P]; for (let j = 0; j < N; j++) P[j] = 1 - deck[j]; for (const f of A) { verwische(f, W, H, r, t); yield; }
  // Ein Faden an der Grenze des Erlaubten zerfiele in einzelne Striche. Knappe Mehrheiten gelten deshalb nur in der Nähe
  // einer klaren derselben Farbe, wenn beide zusammenhängen. Mit dem Abstand e laufen sie spitz aus. Was eine Farbe abgibt,
  // bekommen die anderen im Verhältnis ihrer Anteile: So verschiebt sich keine Grenze zwischen ihnen. Gewöhnliche Kanten
  // liegen näher als FREI Zellen an einer klaren Stelle und bleiben unberührt
  const ab = (f, j, a) => { a = Math.min(a, f[j]); if (!(a > 0)) return; let r = 0; for (const q of A) if (q !== f) r += q[j]; if (r < 1e-6) return; f[j] -= a; for (const q of A) if (q !== f) q[j] += (a * q[j]) / r; };
  for (const f of A) {
    const m = new Uint8Array(N); let rand = [], knapp = 0; for (let j = 0; j < N; j++) if (f[j] > KLAR) m[j] = 2; else if (f[j] > 0.38) { m[j] = 1; knapp++; } if (!knapp) continue;
    for (let y = 1; y < H - 1; y++) for (let x = 1, j = y * W + 1; x < W - 1; x++, j++) if (m[j] === 1 && (m[j - 1] === 2 || m[j + 1] === 2 || m[j - W] === 2 || m[j + W] === 2 || m[j - W - 1] === 2 || m[j - W + 1] === 2 || m[j + W - 1] === 2 || m[j + W + 1] === 2)) rand.push(j);
    for (const j of rand) m[j] = 3; for (let e = 1; e < HALT && rand.length; e++) { const neu = [], a = 0.3 * clamp((e + 1 - FREI) / (HALT - FREI), 0, 1); for (const j of rand) for (const q of [j - 1, j + 1, j - W, j + W, j - W - 1, j - W + 1, j + W - 1, j + W + 1]) if (m[q] === 1) { m[q] = 3; neu.push(q); ab(f, q, a * clamp((f[q] - 0.38) / 0.08, 0, 1)); } rand = neu; }
    for (let j = 0; j < N; j++) if (m[j] === 1) ab(f, j, f[j] * clamp((f[j] - 0.38) / 0.08, 0, 1)); yield;
  }
  // Zuordnung nach dem Schwellwert: für den Wulst am Rand und für breites Vermengen
  const wulst = new Float32Array(N), klasse = new Int16Array(N).fill(-1), rein = new Int16Array(N);
  for (let j = 0; j < N; j++) {
    let m = -1, e = -1, q = 0, i = 0; for (let l = 0; l <= C; l++) { const v = A[l][j]; if (v > m) { e = m; m = v; q = l; if (l < C) i = l; } else if (v > e) e = v; if (v > 0.999) rein[j] = l + 1; }
    const p = P[j], a = clamp(0.5 - (q === C ? p - e : p - m) * steil, 0, 1); wulst[j] = a; if (a > 0) klasse[j] = i;
  } yield;
  verwische(wulst, W, H, r2, t); return { wulst, rein, klasse };
}
const art = new Int32Array(64);

/** Rechnet den Ausschnitt b mit k Bildpunkten je Einheit, in Happen. Ergebnis wie acrylRoh() */
export function* rundRoh(el, b, k) {
  const { z, n, farben } = el.spur || baue(el.ops), w = Math.max(1, Math.ceil((b[2] - b[0]) * k - 1e-6)), h = Math.max(1, Math.ceil((b[3] - b[1]) * k - 1e-6)), g = glocke(el), s = schritt(g, k), u = uebergang(el), M = reichweite(el, k);
  // Auch die Blöcke unten liegen für alle Ausschnitte gleich, sonst fänden benachbarte Kacheln an haarfeinen Stellen Verschiedenes
  const i0 = Math.floor((b[0] - M) / s / 8) * 8, j0 = Math.floor((b[1] - M) / s / 8) * 8, W = Math.ceil((b[2] + M) / s) - i0, H = Math.ceil((b[3] + M) / s) - j0, N = W * H, X0 = i0 * s, Y0 = j0 * s, o = new Uint8ClampedArray(w * h * 4), aus = { o, w, h, x: b[0], y: b[1], k, b };
  // 1. Welche Farbe liegt wo? Erst Blöcke von 8 × 8 Zellen, bei Grenzen immer kleinere, zuletzt einzelne Proben je Zelle.
  //    feld[l]: Anteil der Farbe l an jeder Zelle, der Rest ist Papier. Außerhalb des Gusses ist nichts zu suchen
  const voll = el.voll, a0 = voll ? clamp(Math.floor((voll[0] - X0) / s), 0, W) : 0, a1 = voll ? clamp(Math.ceil((voll[2] - X0) / s), 0, W) : W, c0 = voll ? clamp(Math.floor((voll[1] - Y0) / s), 0, H) : 0, c1 = voll ? clamp(Math.ceil((voll[3] - Y0) / s), 0, H) : H, nur = new Sieb(z, n, X0, Y0, 1 / s, W, H);
  const feld = new Map(), von = (l) => { let f = feld.get(l); if (!f) feld.set(l, (f = new Float32Array(N))); return f; }, deck = new Float32Array(N), viel = s * k > 3 ? 64 : s * k > 2 ? 16 : 8;
  const fuell = (x, y, m, f) => { if (f < 0) return; const F = von(f), x1 = Math.min(W, x + m); for (let v = y; v < Math.min(H, y + m); v++) for (let j = v * W + x; j < v * W + x1; j++) F[j] = deck[j] = 1; };
  const mische = (x, y) => { if (x >= W || y >= H) return; const j = y * W + x; for (let e = 0; e < viel; e++) if (art[e] >= 0) { von(art[e])[j] += 1 / viel; deck[j] += 1 / viel; } };
  /** Ergebnis des Rechenkerns ab Zelle o in die Felder eintragen */
  const verbuche = ({ id, mix }, o) => {
    let l = -1, F = null; for (let i = 0, j = o; i < id.length; i++, j++) {
      const f = id[i]; if (f >= 0) { if (f !== l) F = von((l = f)); F[j] = deck[j] = 1; }
      else if (f <= -10) for (let e = 0, q = (-10 - f) * viel; e < viel; e++, q++) if (mix[q] >= 0) { von(mix[q])[j] += 1 / viel; deck[j] += 1 / viel; }
    }
  };
  // Papier wirkt am weitesten: Es bestimmt, wo Spalte zulaufen und wo ein Wulst liegt. Ist in der Nähe keins, bleibt der äußere Rand ungerechnet
  const e = Math.floor((M - innen(el, g, s)) / s / 8) * 8, nah = (x, y) => x >= e && y >= e && x < W - e && y < H - e; let papier = false;
  for (let lauf = 0; lauf < 2; lauf++) {
    for (let y0 = c0 & ~7; y0 < c1; y0 += 24) {
      const y1 = Math.min(y0 + 24, (c1 + 7) & ~7), Z = zellen(z, n, X0, Y0, s, W, H, a0 & ~7, (a1 + 7) & ~7, y0, y1, e, !!lauf, viel);
      if (Z) verbuche(Z, y0 * W); else for (let y = y0; y < y1; y += 8) for (let x = a0 & ~7; x < a1; x += 8) if (nah(x, y) !== !!lauf) { const q = nur.bei(x, y); quadrate(q.z, q.n, X0 + x * s, Y0 + y * s, s, x, y, 8, viel, art, fuell, mische); }
      yield;
    }
    if (!lauf) { for (let y = e; y < H - e && !papier; y++) for (let x = e, j = y * W + e; x < W - e; x++, j++) if (deck[j] < 0.99) { papier = true; break; } if (!papier) break; }
  }
  if (!feld.size) return aus;
  const L = [...feld.keys()].sort((p, q) => p - q), F = L.map((l) => feld.get(l)), C = L.length, t = new Float32Array(N);
  // 2. Enge Papierspalte laufen zu, siehe SPALT in acryl.js
  if (papier) {
    const R = Math.max(1.5, SPALT / s), f = freiraum(deck.map((v) => (v >= 0.5 ? 1 : 0)), W, H, R), zu = []; yield;
    for (let j = 0; j < N; j++) if (deck[j] < 0.999 && f[j] > R + 1) zu.push(j);
    // Der Spalt gehört den Farben daneben, jeder nach ihrer Nähe. Weich gemessen, sonst bekäme die neue Grenze die Stufen des Rasters
    if (zu.length) {
      const teil = function* (r) { const l = []; const g = gewichte(r); for (const v of F) { const q = verwischeKern(v, W, H, g) || verwische(v.slice(), W, H, r, t), o = new Float32Array(zu.length); for (let e = 0; e < o.length; e++) o[e] = q[zu[e]]; l.push(o); yield; } return l; }, fern = (l) => zu.some((_, e) => l.reduce((a, v) => a + v[e], 0) < 1e-3), eng = yield* teil(Math.max(0.8, g / s)), weit = fern(eng) ? yield* teil(Math.max(1, R / 2.5)) : null;
      zu.forEach((j, e) => { const a = eng.map((v, l) => v[e] + (weit ? weit[l][e] * 1e-4 : 0)), m = a.reduce((p, q) => p + q, 0); if (m < 1e-12) return; const v = (1 - deck[j]) * clamp(f[j] - R - 1, 0, 1); F.forEach((f, l) => { f[j] += (a[l] / m) * v; }); deck[j] += v; }); yield;
    }
  }
  // 3. Verwischen und je Zelle entscheiden, welche Fläche sie bekommt. Zelle und Spline verwischen selbst schon ein wenig, das wird abgezogen
  const P = new Float32Array(N), A = [...F, P], r = Math.sqrt(Math.max(0.09, (g / s) ** 2 - 5 / 12)), r2 = Math.sqrt(Math.max(0.09, (WULST / s) ** 2 - 1 / 3)), HALT = halt(g, s), FREI = Math.ceil((1.6 * g) / s) + 1, steil = 1.2533 * (g / s);
  const { wulst, rein, klasse } = rundeKern(F, deck, P, W, H, gewichte(r), gewichte(r2), HALT, FREI, steil) || (yield* entscheide(F, deck, P, W, H, r, r2, HALT, FREI, steil, t)); yield;
  const breit = u > s * 0.4, misch = breit ? F.map(() => new Float32Array(N)) : null;
  if (breit) { for (let j = 0; j < N; j++) if (klasse[j] >= 0) misch[klasse[j]][j] = 1; for (const f of misch) { verwische(f, W, H, Math.sqrt(Math.max(0.09, ((0.816 * u) / s) ** 2 - 1 / 3)), t); yield; } }
  // 4. Bildpunkte. Je Rasterfeld wird erst geprüft, ob dort überhaupt eine Grenze liegen kann
  const T = [...L.map((l) => ton(farben[l])), [0, 0, 0]], S = L.map((l) => acrylstoff(farben[l])), px = u * k, hart = 1 - clamp((px - 0.4) / 1.2, 0, 1), rampe = breit ? 1 : Math.max(1, 2.5 * px), nenn = 1.2533 * g * k, rand = rampe * 0.75, ci = new Int32Array(w), wx = new Float64Array(w * 8), wy = new Float64Array(8);
  for (let x = 0; x < w; x++) { const q = (b[0] + (x + 0.5) / k) / s - i0 - 0.5, i = Math.floor(q); ci[x] = i; spline(q - i, wx, x * 8); }
  const V = new Float64Array(C + 1), da = new Int32Array(C + 1), zeile = new Float64Array((C + 1) * 8), licht = new Float64Array(8), gew = new Float64Array(C * 8), mit = new Int32Array(C), farbe = new Float64Array(3), hoehe = 1.4 / s;
  /** Je Spalte der vier Stützwerte: Wert (a … a+3) und Steigung quer dazu (a+4 … a+7) in dieser Zeile */
  const reihe = (f, q, o, a) => { for (let c = 0; c < 4; c++) { const p = q + c, A = f[p], B = f[p + W], C = f[p + 2 * W], D = f[p + 3 * W]; o[a + c] = wy[0] * A + wy[1] * B + wy[2] * C + wy[3] * D; o[a + 4 + c] = wy[4] * A + wy[5] * B + wy[6] * C + wy[7] * D; } };
  const wert = (o, a, p) => o[a] * wx[p] + o[a + 1] * wx[p + 1] + o[a + 2] * wx[p + 2] + o[a + 3] * wx[p + 3], hoch = (f, E) => { let v = -1; for (let e = 0; e < 4; e++) for (let c = 0, q = E + e * W; c < 4; c++, q++) if (f[q] > v) v = f[q]; return v; };
  const pigmente = (n, anteil) => { let g = 0, st = 0, a = 0, b = 0, c = 0; for (let e = 0; e < n; e++) { const m = anteil(e), f = S[mit[e]]; g += m; st += f.S * m; a += f.K[0] * m; b += f.K[1] * m; c += f.K[2] * m; } st /= g; farbe[0] = kodiert(schicht(a / g, st)[0]); farbe[1] = kodiert(schicht(b / g, st)[0]); farbe[2] = kodiert(schicht(c / g, st)[0]); return farbe; };
  // Wo drei Flächen zusammenstoßen, entscheiden 16 Proben im Bildpunkt
  const sx = new Float64Array(8), sy = new Float64Array(8), eck = (x, y, zahl) => {
    let r = 0, g = 0, l = 0, m = 0; for (let e = 0; e < 16; e++) {
      const X = (b[0] + (x + ((e & 3) + 0.5) / 4) / k) / s - i0 - 0.5, Y = (b[1] + (y + ((e >> 2) + 0.5) / 4) / k) / s - j0 - 0.5, I = Math.floor(X), J = Math.floor(Y); spline(X - I, sx, 0); spline(Y - J, sy, 0); let v1 = -1, i = C;
      for (let q = 0; q < zahl; q++) { const f = A[da[q]]; let v = 0; for (let c = 0; c < 4; c++) { const p = (J - 1 + c) * W + I - 1; v += sy[c] * (sx[0] * f[p] + sx[1] * f[p + 1] + sx[2] * f[p + 2] + sx[3] * f[p + 3]); } if (v > v1) { v1 = v; i = da[q]; } } if (i < C) { m++; r += T[i][0]; g += T[i][1]; l += T[i][2]; }
    } if (m) { farbe[0] = r / m; farbe[1] = g / m; farbe[2] = l / m; } return m / 16;
  };
  for (let y = 0; y < h; y++) {
    const q = (b[1] + (y + 0.5) / k) / s - j0 - 0.5; spline(q - Math.floor(q), wy, 0); const zeil = (Math.floor(q) - 1) * W - 1;
    for (let x = 0; x < w;) {
      const E = zeil + ci[x]; let ende = x + 1; while (ende < w && ci[ende] === ci[x]) ende++;
      // Zwischen dem kleinsten und größten der 16 Stützwerte liegt der Spline immer
      let zahl = 0, best = rein[E] - 1, unten = -1, klar = best >= 0; for (let e = 0; e < 4 && klar; e++) for (let c = 0, p = E + e * W; c < 4; c++) if (rein[p + c] !== best + 1) { klar = false; break; }
      if (!klar) { best = -1; for (let l = 0; l <= C; l++) { const f = A[l]; let lo = 2, hi = -1; for (let e = 0; e < 4; e++) for (let c = 0, p = E + e * W; c < 4; c++, p++) { const v = f[p]; if (v < lo) lo = v; if (v > hi) hi = v; } if (hi > 1e-6) { da[zahl++] = l; V[l] = hi; if (lo > unten) { unten = lo; best = l; } } }
      klar = true; for (let e = 0; e < zahl && klar; e++) if (da[e] !== best && V[da[e]] >= unten - 1e-6) klar = false; }
      if (klar && best === C) { x = ende; continue; }
      let hell = false; for (let e = 0; e < 4 && !hell; e++) for (let c = 0; c < 4; c++) if (Math.abs(wulst[E + e * W + c] - wulst[E]) > 1e-4) { hell = true; break; } if (hell) reihe(wulst, E, licht, 0);
      if (!klar) for (let e = 0; e < zahl; e++) reihe(A[da[e]], E, zeile, da[e] * 8);
      let nm = 0; if (breit) for (let l = 0; l < C; l++) if (hoch(misch[l], E) > 1e-4) { reihe(misch[l], E, gew, nm * 8); mit[nm++] = l; }
      for (; x < ende; x++) {
        const p = x * 8; let l1 = best, l2 = -1, a = 1, d = 0, alpha = 1, c = null; // a: Anteil der Fläche l1 am Bildpunkt, der Rest gehört l2. d: Abstand zur Grenze
        if (!klar) {
          let v1 = -1, v2 = -1, v3 = -1; for (let e = 0; e < zahl; e++) { const l = da[e], v = wert(zeile, l * 8, p); if (v > v1) { v3 = v2; v2 = v1; l2 = l1; v1 = v; l1 = l; } else if (v > v2) { v3 = v2; v2 = v; l2 = l; } else if (v > v3) v3 = v; }
          if (v2 >= 0 && (v1 - v2) * nenn < rand) {
            const p1 = l1 * 8, p2 = l2 * 8; d = ((v1 - v2) * s * k) / Math.max(1e-9, Math.hypot(wert(zeile, p1, p + 4) - wert(zeile, p2, p + 4), wert(zeile, p1 + 4, p) - wert(zeile, p2 + 4, p))); a = Math.min(1, 0.5 + d);
            if (a < 1 && v3 >= 0 && (v1 - v3) * nenn < 0.75) { alpha = eck(x, y, zahl); c = farbe; l2 = -1; } else if (l1 === C) { alpha = 1 - a; l1 = l2; l2 = -1; } else if (l2 === C) { alpha = a; l2 = -1; }
          } else { l2 = -1; if (l1 === C) alpha = 0; }
          if (alpha <= 0) continue;
        }
        if (breit && nm) c = pigmente(nm, (e) => wert(gew, e * 8, p) + 1e-9);
        else if (l2 >= 0 && !c) { c = farbe; if (hart < 1) { const m = Math.min(1, 0.5 + d / rampe); mit[0] = l1; mit[1] = l2; pigmente(2, (e) => (e ? 1 - m : m)); } for (let e = 0; e < 3; e++) { const v = T[l1][e] * a + T[l2][e] * (1 - a); farbe[e] = hart < 1 ? farbe[e] + (v - farbe[e]) * hart : v; } }
        c ||= T[l1]; const l = hell ? clamp((wert(licht, 0, p + 4) + wert(licht, 4, p)) * hoehe, -0.3, 0.3) : 0, j = (y * w + x) * 4;
        for (let e = 0; e < 3; e++) { const v = c[e]; o[j + e] = 255 * (l > 0 ? v + (1 - v) * l : v * (1 + l)); } o[j + 3] = 255 * alpha;
      }
    }
    if (y % 8 === 7) yield;
  }
  return aus;
}
