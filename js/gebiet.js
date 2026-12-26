// Gebietssuche für das Füllwerkzeug: Welche Bildpunkte gehören zur angetippten Fläche, und wie verläuft ihr Umriss?
// Rechnet nur auf Zahlenfeldern, läuft also in js/fuell-werker.js und in den Tests ohne Browser.
import { contours, loopSub } from './trace.js';

/** Wachsende Liste ganzer Zahlen */
class Liste { constructor(n = 4096) { this.a = new Int32Array(n); this.n = 0; } push(v) { if (this.n === this.a.length) { const b = new Int32Array(this.n * 2); b.set(this.a); this.a = b; } this.a[this.n++] = v; } pop() { return this.a[--this.n]; } }

/** Legt die durchsichtige Zeichnung auf die Papierfarbe [r, g, b]. Die Deckung bleibt im vierten Wert stehen */
export function aufPapier(d, [r, g, b]) {
  for (let i = 0; i < d.length; i += 4) { const a = d[i + 3]; if (a === 255) continue; const q = 255 - a; d[i] = (d[i] * a + r * q + 127) / 255; d[i + 1] = (d[i + 1] * a + g * q + 127) / 255; d[i + 2] = (d[i + 2] * a + b * q + 127) / 255; } return d;
}
/** Farbabstand 0–255, gewichtet nach der Empfindlichkeit des Auges */
const abstand = (d, i, r, g, b) => { const x = d[i] - r, y = d[i + 1] - g, z = d[i + 2] - b; return Math.sqrt((2 * x * x + 4 * y * y + 3 * z * z) / 9); };
/** Steilster Farbsprung um einen Bildpunkt, gemessen über 2k Bildpunkte auf geglättetem Bild */
function sprung(d, w, h, k) {
  const N = w * h, E = new Uint8Array(N);
  for (let c = 0; c < 3; c++) {
    const g = new Uint8Array(N); // 3 × 3 gemittelt, damit Körnung nicht als Kante zählt
    for (let y = 0; y < h; y++) { const o = (y ? y - 1 : 0) * w, u = (y < h - 1 ? y + 1 : y) * w, m = y * w; for (let x = 0; x < w; x++) { const l = x ? x - 1 : 0, r = x < w - 1 ? x + 1 : x; g[m + x] = (d[(o + l) * 4 + c] + d[(o + x) * 4 + c] + d[(o + r) * 4 + c] + d[(m + l) * 4 + c] + d[(m + x) * 4 + c] + d[(m + r) * 4 + c] + d[(u + l) * 4 + c] + d[(u + x) * 4 + c] + d[(u + r) * 4 + c]) / 9; } }
    for (let y = 0; y < h; y++) { const o = Math.max(0, y - k) * w, u = Math.min(h - 1, y + k) * w, m = y * w; for (let x = 0; x < w; x++) { const a = Math.abs(g[m + Math.max(0, x - k)] - g[m + Math.min(w - 1, x + k)]), b = Math.abs(g[o + x] - g[u + x]), v = a > b ? a : b; if (v > E[m + x]) E[m + x] = v; } }
  } return E;
}
/** Füllt ab s alles, was in frei zusammenhängt (über Kanten, nicht über Ecken), nach M */
export function flute(frei, M, w, h, s) {
  const st = new Liste(); st.push(s);
  while (st.n) {
    const i = st.pop(); if (M[i] || !frei[i]) continue; const a = i - (i % w), b = a + w - 1; let l = i, r = i; while (l > a && frei[l - 1] && !M[l - 1]) l--; while (r < b && frei[r + 1] && !M[r + 1]) r++; for (let j = l; j <= r; j++) M[j] = 1;
    for (const o of [-w, w]) { if (l + o < 0 || r + o >= w * h) continue; let in_ = false; for (let j = l + o; j <= r + o; j++) { const f = frei[j] && !M[j]; if (f && !in_) st.push(j); in_ = f; } }
  } return M;
}
/** Abstand jedes freien Bildpunkts zur nächsten Grenze, in Fünfteln eines Bildpunkts (Schritte 5 und 7) */
export function weite(frei, w, h) {
  const D = new Uint16Array(w * h), B = 65000;
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) { if (!frei[i]) continue; let v = B; if (x) v = Math.min(v, D[i - 1] + 5); if (y) { v = Math.min(v, D[i - w] + 5); if (x) v = Math.min(v, D[i - w - 1] + 7); if (x < w - 1) v = Math.min(v, D[i - w + 1] + 7); } D[i] = v; }
  for (let y = h - 1, i = w * h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--, i--) { let v = D[i]; if (!v) continue; if (x < w - 1) v = Math.min(v, D[i + 1] + 5); if (y < h - 1) { v = Math.min(v, D[i + w] + 5); if (x < w - 1) v = Math.min(v, D[i + w + 1] + 7); if (x) v = Math.min(v, D[i + w - 1] + 7); } D[i] = v; }
  return D;
}
/** Alle Bildpunkte aus M mit einem Nachbarn außerhalb */
const saum = (M, w, h) => { const o = new Liste(); for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) if (M[i] && ((x && !M[i - 1]) || (x < w - 1 && !M[i + 1]) || (y && !M[i - w]) || (y < h - 1 && !M[i + w]))) o.push(i); return o; };
/**
 * Lässt M ringweise um n Bildpunkte wachsen, abwechselnd über 4 und 8 Nachbarn (Achteck statt Raute).
 * darf(q, p): Darf q von p aus dazukommen?
 */
export function wachse(M, w, h, n, darf) {
  let ring = saum(M, w, h);
  for (let k = 0; k < n && ring.n; k++) {
    const neu = new Liste(); for (let j = 0; j < ring.n; j++) {
      const p = ring.a[j], x = p % w, L = x > 0, R = x < w - 1, O = p >= w, U = p < w * (h - 1), z = (q) => { if (!M[q] && darf(q, p)) { M[q] = 1; neu.push(q); } };
      if (L) z(p - 1); if (R) z(p + 1); if (O) z(p - w); if (U) z(p + w); if (k & 1) { if (L && O) z(p - w - 1); if (R && O) z(p - w + 1); if (L && U) z(p + w - 1); if (R && U) z(p + w + 1); }
    }
    // Beim nächsten Schritt über Ecken zählen auch die Punkte mit, die schon vorher am Rand lagen
    if (k & 1) ring = neu; else { const a = new Liste(ring.n + neu.n + 1); for (let j = 0; j < ring.n; j++) a.push(ring.a[j]); for (let j = 0; j < neu.n; j++) a.push(neu.a[j]); ring = a; }
  } return M;
}
/** Zusammenhängende Stücke mit wert, je Stück f(Liste der Bildpunkte, berührt den Bildrand) */
function stuecke(M, w, h, wert, f) {
  const da = new Uint8Array(w * h), l = new Liste();
  for (let s = 0; s < M.length; s++) {
    if (da[s] || M[s] !== wert) continue; l.n = 0; l.push(s); da[s] = 1; let rand = false;
    for (let t = 0; t < l.n; t++) { const i = l.a[t], x = i % w; if (x) { if (!da[i - 1] && M[i - 1] === wert) { da[i - 1] = 1; l.push(i - 1); } } else rand = true; if (x < w - 1) { if (!da[i + 1] && M[i + 1] === wert) { da[i + 1] = 1; l.push(i + 1); } } else rand = true; if (i >= w) { if (!da[i - w] && M[i - w] === wert) { da[i - w] = 1; l.push(i - w); } } else rand = true; if (i < w * (h - 1)) { if (!da[i + w] && M[i + w] === wert) { da[i + w] = 1; l.push(i + w); } } else rand = true; }
    f(l, rand);
  }
}
/** Löcher unter min Bildpunkten schließen, auf Wunsch auch kleine Inseln entfernen */
export function putze(M, w, h, min, inseln = false) {
  stuecke(M, w, h, 0, (l, rand) => { if (!rand && l.n < min) for (let j = 0; j < l.n; j++) M[l.a[j]] = 1; });
  if (inseln) stuecke(M, w, h, 1, (l) => { if (l.n < min) for (let j = 0; j < l.n; j++) M[l.a[j]] = 0; }); return M;
}
/**
 * Gebiet, dessen Grenze Lücken bis 2r Bildpunkte haben darf: Die Grenze wird um r verdickt, vom Startpunkt aus gefüllt und das Ergebnis
 * auf dem Weg durchs Freie um r zurückgelassen. Zuletzt kommen Zipfel dazu, die nirgends weiter als r von der Grenze weg sind, sonst fehlten die Ecken.
 */
export function mitLuecken(frei, w, h, s, r) {
  const D = weite(frei, w, h); let R = Math.round(r * 5);
  // Bergauf zur weitesten Stelle: Dort liegt der Startpunkt sicher außerhalb der verdickten Grenze. Ist die Fläche selbst enger als die Lücke, zählt ihr eigenes Maß
  for (let k = 0; k < 300 && D[s] <= R; k++) { let best = s; const t = Math.max(1, (D[s] / 5) * 0.8), x = s % w, y = (s / w) | 0; for (let e = 0; e < 16; e++) { const X = Math.round(x + Math.cos((e * Math.PI) / 8) * t), Y = Math.round(y + Math.sin((e * Math.PI) / 8) * t); if (X >= 0 && Y >= 0 && X < w && Y < h && D[Y * w + X] > D[best]) best = Y * w + X; } if (best === s) break; s = best; }
  if (D[s] <= R) R = Math.floor(D[s] * 0.85); if (R < 5) return flute(frei, new Uint8Array(w * h), w, h, s);
  const weit = new Uint8Array(w * h); for (let i = 0; i < weit.length; i++) weit[i] = D[i] > R ? 1 : 0;
  const M = flute(weit, new Uint8Array(w * h), w, h, s); wachse(M, w, h, Math.ceil(R / 5), (q) => frei[q]);
  const rest = weit; for (let i = 0; i < rest.length; i++) rest[i] = frei[i] && !M[i] ? 1 : 0;
  stuecke(rest, w, h, 1, (l) => { let an = false; for (let j = 0; j < l.n; j++) { const i = l.a[j], x = i % w; if (D[i] > R) return; an ||= (x > 0 && M[i - 1]) || (x < w - 1 && M[i + 1]) || (i >= w && M[i - w]) || (i + w < M.length && M[i + w]); } if (an) for (let j = 0; j < l.n; j++) M[l.a[j]] = 1; });
  return M;
}
/** Nächster Bildpunkt um s (höchstens R entfernt), für den gut(i) gilt, sonst −1 */
function naechster(w, h, s, R, gut) {
  if (gut(s)) return s; const x = s % w, y = (s / w) | 0; let b = -1, m = R * R + 1;
  for (let r = 1; r <= R && r * r < m; r++) for (let k = -r; k <= r; k++) for (const [u, v] of [[k, -r], [k, r], [-r, k], [r, k]]) { const X = x + u, Y = y + v, d = u * u + v * v; if (d < m && X >= 0 && Y >= 0 && X < w && Y < h && gut(Y * w + X)) { m = d; b = Y * w + X; } } return b;
}
/** Sicher Inneres eines Gebiets als grobes Bild {x, y, k, w, h, M}, Feld k × k Bildpunkte: Was dort etwas zeichnet, liegt auf der Fläche und nicht an ihrem Rand */
export function kern(M, w, h, e) {
  let x0 = w, y0 = h, x1 = 0, y1 = 0; for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) if (M[i]) { if (x < x0) x0 = x; if (x >= x1) x1 = x + 1; if (y < y0) y0 = y; y1 = y + 1; } if (x1 <= x0) return null;
  const k = Math.max(1, Math.ceil(Math.max(x1 - x0, y1 - y0) / 400)), W = Math.ceil((x1 - x0) / k), H = Math.ceil((y1 - y0) / k), K = new Uint8Array(W * H).fill(1);
  for (let y = y0; y < y1; y++) for (let x = x0, i = y * w + x0, z = Math.floor((y - y0) / k) * W; x < x1; x++, i++) if (!M[i]) K[z + Math.floor((x - x0) / k)] = 0;
  for (let n = Math.ceil(e / k); n > 0; n--) { const A = K.slice(); for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) if (!x || !y || x === W - 1 || y === H - 1 || !A[i - 1] || !A[i + 1] || !A[i - W] || !A[i + W]) K[i] = 0; }
  return { x: x0, y: y0, k, w: W, h: H, M: K };
}
/**
 * Sucht die Fläche um einen Startpunkt.
 * bild: {data, width, height}, schon aufPapier() gelegt.
 * o: {grenze: 'farbe' | 'kanten' | 'linien', schwelle: 0–1, saat: [x, y], q: Bildpunkte je Bildschirmpunkt, luecke, rand (beides in Bildschirmpunkten),
 *     alle: auch nicht Zusammenhängendes, rampe: am Rand nur bis zur vollen Linienfarbe wachsen, fest: Bildränder [links, oben, rechts, unten], hinter denen nichts mehr kommt}
 * Ergebnis: {M, kern, saat, an: Bildränder, an die die Fläche stößt, box, zahl, umfang} oder {leer: true}
 */
export function gebiet({ data: d, width: w, height: h }, o) {
  const N = w * h, q = o.q, X = Math.max(0, Math.min(w - 1, Math.round(o.saat[0] - 0.5))), Y = Math.max(0, Math.min(h - 1, Math.round(o.saat[1] - 0.5))), t = o.schwelle * 255, frei = new Uint8Array(N), linien = o.grenze === 'linien', kanten = o.grenze === 'kanten';
  let s = Y * w + X; const nah = (r) => Math.max(1, Math.round(r * q));
  if (linien) { for (let i = 0; i < N; i++) frei[i] = d[i * 4 + 3] <= t ? 1 : 0; s = naechster(w, h, s, nah(24), (i) => frei[i]); }
  else if (kanten) { const E = sprung(d, w, h, Math.max(1, Math.round(q * 0.8))); for (let i = 0; i < N; i++) frei[i] = E[i] <= t ? 1 : 0; s = naechster(w, h, s, nah(16), (i) => frei[i]); }
  else {
    // Auf dem Farbübergang am Rand einer Linie sagt der einzelne Bildpunkt nichts: Dann zählt die ruhige Stelle daneben
    const ruhig = (g) => (i) => { const x = i % w; let m = 0; for (const [j, da] of [[i - 1, x > 0], [i + 1, x < w - 1], [i - w, i >= w], [i + w, i + w < N]]) if (da) m = Math.max(m, abstand(d, i * 4, d[j * 4], d[j * 4 + 1], d[j * 4 + 2])); return m <= g; };
    if (!ruhig(24)(s)) { const n = naechster(w, h, s, nah(2.5), ruhig(8)); if (n >= 0) s = n; } const c = [0, 0, 0]; let n = 0, x = s % w, y = (s / w) | 0;
    const e = ruhig(8)(s) ? 0 : 1; for (let v = -e; v <= e; v++) for (let u = -e; u <= e; u++) if (x + u >= 0 && x + u < w && y + v >= 0 && y + v < h) { const j = (s + v * w + u) * 4; c[0] += d[j]; c[1] += d[j + 1]; c[2] += d[j + 2]; n++; } const [r, g, b] = c.map((v) => v / n);
    for (let i = 0; i < N; i++) frei[i] = abstand(d, i * 4, r, g, b) <= t + 0.5 ? 1 : 0; frei[s] = 1;
  }
  if (s < 0) return { leer: true };
  const alle = o.alle && !kanten, M = alle ? frei.slice() : o.luecke > 0 ? mitLuecken(frei, w, h, s, (o.luecke * q) / 2) : flute(frei, new Uint8Array(N), w, h, s);
  // Krümel, die kleiner sind als ein Punkt im Bild, gehören dazu
  const klein = Math.max(4, (o.rampe ? 1.5 : 9) * q * q); putze(M, w, h, klein, alle); const innen = kern(M, w, h, 1.5 * q);
  // Unter die Linie wachsen, aber nie über ihre Mitte hinaus: Eine haarfeine Linie bekäme sonst auf der anderen Seite einen farbigen Schatten.
  // Verglichen wird mit der Farbe, an der das Gebiet dort aufgehört hat (her)
  const vor = kanten ? Math.round(q * 0.8) + 1 : 0, rand = o.rand * q, steht = o.rampe ? 1 + Math.max(0, rand - 1.5 * q) : rand + vor, n = Math.round(o.rampe ? 6 * q + rand : steht), her = new Map(), kraft = new Map();
  if (rand > 0 || kanten) wachse(M, w, h, n, (i, p) => {
    if (frei[i]) return false; const v = her.get(p) ?? p, a = linien ? d[i * 4 + 3] : abstand(d, i * 4, d[v * 4], d[v * 4 + 1], d[v * 4 + 2]), b = linien ? d[p * 4 + 3] : abstand(d, p * 4, d[v * 4], d[v * 4 + 1], d[v * 4 + 2]); if (a < b - 8) return false;
    if (o.rampe) { let k = kraft.get(p) ?? steht; if (a > 20 && a < b + 6) { if (k < 1) return false; k--; } if (k !== steht) kraft.set(i, k); } if (!linien) her.set(i, v); return true;
  }); if (her.size || kraft.size || (linien && rand > 0)) putze(M, w, h, klein); // was mitten in der Linie übrig blieb
  const an = [false, false, false, false], box = [w, h, 0, 0]; let zahl = 0, umfang = 0;
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) if (M[i]) { zahl++; if (x < box[0]) box[0] = x; if (y < box[1]) box[1] = y; if (x >= box[2]) box[2] = x + 1; if (y >= box[3]) box[3] = y + 1; if ((x && !M[i - 1]) || (y && !M[i - w])) umfang++; if ((x < w - 1 && !M[i + 1]) || (y < h - 1 && !M[i + w])) umfang++; }
  an[0] = box[0] === 0; an[1] = box[1] === 0; an[2] = box[2] === w; an[3] = box[3] === h;
  return { M, kern: innen, saat: [(s % w) + 0.5, ((s / w) | 0) + 0.5], an, box, zahl, umfang };
}
/**
 * Umriss des Gebiets als Kurven in Bildpunkten. weiter: Stößt es ringsum an den Bildrand, endet es erst so viele Bildpunkte dahinter.
 */
export function umriss(M, w, h, weiter = 0) {
  let l = contours(M, w, h, 1), min = 8; // Sehr körnige Flächen: Lieber kleine Löcher weglassen als eine Kontur aus Zehntausenden Stücken
  for (let k = 9; l.length > 1500 && k < 1e4; k *= 4) { putze(M, w, h, k, true); l = contours(M, w, h, 1); }
  let voll = weiter > 0; if (voll) { for (let x = 0; x < w && voll; x++) voll = !!M[x] && !!M[(h - 1) * w + x]; for (let y = 0; y < h && voll; y++) voll = !!M[y * w] && !!M[y * w + w - 1]; }
  const subs = []; for (const p of l) {
    if (p.length < min) continue;
    if (voll && p.length === 4 * (w + h) && p[1] === 0) { const e = weiter, a = [-e, -e, w + e, -e, w + e, h + e, -e, h + e], c = [a[0], a[1]]; for (let i = 0; i < 8; i += 2) c.push(a[i], a[i + 1], a[(i + 2) % 8], a[(i + 3) % 8], a[(i + 2) % 8], a[(i + 3) % 8]); subs.push({ c, z: true }); continue; }
    subs.push(loopSub(p, 2, 0.25));
  } return subs;
}
/**
 * Alles in einem Schritt, für den Werker. b: {roh: Bild auf durchsichtigem Grund, papier: Farbe, auf der es schon liegt}
 * opt wie gebiet(), dazu fest: Seiten, hinter denen nichts mehr kommt, und weiter für umriss().
 * Stößt das Gebiet an eine Seite, hinter der noch etwas kommt, fehlt der Umriss: Dann ist ein größerer Ausschnitt nötig.
 */
export function suche(b, papier, opt) {
  if (!b.papier) { aufPapier(b.roh.data, papier); b.papier = papier; }
  const { width: w, height: h } = b.roh, g = gebiet(b.roh, opt); if (g.leer || !g.zahl) return { leer: true };
  const { M, ...r } = g, fehlt = r.an.some((v, i) => v && !opt.fest[i]); return { ...r, fehlt, subs: fehlt ? null : umriss(M, w, h, opt.weiter) };
}
