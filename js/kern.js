// Rechenkern in Rust (wasm/src), übersetzt nach js/kern.wasm: SIMD rechnet zwei bis vier Zahlen zugleich.
// Ist er noch nicht geladen oder kennt der Browser kein SIMD, liefern alle Funktionen hier null, und die Aufrufer rechnen
// dasselbe in JavaScript. Jeder Aufruf legt seine Eingaben neu ab und holt das Ergebnis sofort heraus, denn halbfertige Bilder
// dürfen sich abwechseln.
let K = null, B = null, ab = 0;
const holen = async () => {
  const u = new URL('./kern.wasm', import.meta.url); if (u.protocol !== 'file:') { const r = await fetch(u); if (!r.ok) throw new Error('kern.wasm ' + r.status); return r.arrayBuffer(); }
  return (await import('node:fs/promises')).readFile(u);
};
let geladen = null;
/** Fertig geladen (oder endgültig nicht zu haben): true, wenn der Kern rechnet */
export const bereit = holen().then((b) => WebAssembly.instantiate(b, {})).then(({ instance: { exports: e } }) => { ab = (e.__heap_base.value + 15) & ~15; geladen = e; if (!gesperrt) K = e; return true; }).catch((e) => { console.info('Rechnen ohne WebAssembly:', e?.message || e); return false; });
let gesperrt = false;
/** Nur für Tests und Vergleiche: Rechenkern abschalten oder wieder erlauben */
export const ohneKern = (aus) => { gesperrt = aus; K = aus ? null : geladen; };
export const kannKern = () => !!K;

/** Legt Felder hintereinander ab. teile: je Feld ein Array zum Hineinkopieren oder die Größe in Bytes. Ergebnis: Adressen */
function lege(teile) {
  let o = ab; const p = teile.map((t) => { const a = o; o = (o + (typeof t === 'number' ? t : t.byteLength) + 15) & ~15; return a; }), fehlt = o + 64 - K.memory.buffer.byteLength;
  if (fehlt > 0) try { K.memory.grow(Math.ceil(fehlt / 65536)); } catch { return null; } B = K.memory.buffer;
  teile.forEach((t, i) => { if (typeof t !== 'number') new t.constructor(B, p[i], t.length).set(t); }); return p;
}
const f32 = (p, n) => new Float32Array(B, p, n);

/**
 * Farbe aller Zellen des Rasters in den Zeilen y1 … y2, siehe quadrate() in acryl.js. e: Der Block von e bis be, he wird gerechnet,
 * mit aussen gerade alles andere. Ergebnis: {id: Farbe je Zelle, -1 Papier, ab -10 abwärts -10 - Nummer in mix, mix: viel Proben je Nummer}
 */
export function zellen(z, n, x0, y0, s, W, H, ax, bx, y1, y2, e, aussen, viel) {
  if (!K) return null; const h = Math.min(y2, H) - y1, p = lege([z, W * h * 4, W * h * viel * 2, K.platzbedarf(n)]); if (!p) return null;
  const m = K.zellen(p[0], n, x0, y0, s, W, H, ax, bx, y1, y2, e, W - e, H - e, +aussen, viel, p[1], p[2], p[3]); return { id: new Int32Array(B, p[1], W * h), mix: new Int16Array(B, p[2], m * viel) };
}
/** Farbe an den Punkten (x0 + x·d, y0 + y·d), Zeilen y1 … y2 zu je w Punkten: Nummer oder negativ */
export function raster(z, n, x0, y0, d, w, y1, y2) {
  if (!K) return null; const m = w * (y2 - y1), p = lege([z, m * 2, K.platzbedarf(n)]); if (!p) return null; K.raster(p[0], n, x0, y0, d, w, y1, y2, p[1], p[2]); return new Int16Array(B, p[1], m);
}
/** 16 Proben für jeden Bildpunkt in liste (Paare x, y als Int32Array), Kante h. Ergebnis: {art, bunt} */
export function vieleProben(z, n, x0, y0, h, liste) {
  if (!K) return null; const m = liste.length / 2, p = lege([z, liste, m * 32, m, K.platzbedarf(n)]); if (!p) return null; K.proben(p[0], n, x0, y0, h, p[1], m, p[2], p[3], p[4]); return { art: new Int16Array(B, p[2], m * 16), bunt: new Uint8Array(B, p[3], m) };
}
/** Trennbarer Filter mit den Gewichten g (ab der Mitte) auf dem Feld f, W × H. Das Ergebnis gilt nur bis zum nächsten Aufruf */
export function verwischeKern(f, W, H, g) {
  if (!K) return null; const m = g.length - 1, p = lege([f, Float32Array.from(g), f.length * 4, (W + 2 * m + 16) * 4]); if (!p) return null; K.verwische(p[0], W, H, p[1], m, p[2], p[3]); return f32(p[0], f.length);
}
/**
 * Schritt 3 in rund.js: F Farbfelder und die Deckung, g und g2 Glockenkurven ab der Mitte. Schreibt die fertigen Anteile nach F und P.
 * Ergebnis: {wulst, rein, klasse}
 */
export function rundeKern(F, deck, P, W, H, g, g2, halt, frei, steil) {
  if (!K) return null; const N = W * H, C = F.length, p = lege([(C + 1) * N * 4, Float32Array.from(g), Float32Array.from(g2), N * 4, N * 2, N * 2, K.rundplatz(N, W)]); if (!p) return null;
  const A = [...F, P], sicht = (l) => f32(p[0] + l * N * 4, N); F.forEach((f, l) => sicht(l).set(f)); sicht(C).set(deck);
  K.runde(p[0], C, W, H, p[1], g.length - 1, p[2], g2.length - 1, halt, frei, steil, p[3], p[4], p[5], p[6]);
  A.forEach((f, l) => f.set(sicht(l))); return { wulst: f32(p[3], N).slice(), rein: new Int16Array(B, p[4], N).slice(), klasse: new Int16Array(B, p[5], N).slice() };
}
/** Gleitender Mittelwert über 2r + 1 Zellen, siehe weich() in acryl.js */
export function weichKern(f, W, H, r) {
  if (!K) return false; const p = lege([f, f.length * 4, W * 4]); if (!p) return false; K.weich(p[0], W, H, r, p[1], p[2]); f.set(f32(p[0], f.length)); return true;
}
/** Bis zu zahl Schritte für ein Gitter aus nass.js. Ergebnis: null oder [gerechnete Schritte, noch nass] */
export function nassSchritte(N, zahl) {
  if (!K) return null; const { nx, ny, w, s, h, c, q, d, on, liste, art: A, stoffe } = N, k = q.length; let y0 = ny, y1 = 0;
  for (let e = 0; e < N.zahl; e++) { const y = (liste[e] / nx) | 0; if (y < y0) y0 = y; if (y > y1) y1 = y; } if (y1 < y0) return [1, false];
  // Nur die Zeilen, die in diesen Schritten nass sein können: Die Front rückt je Schritt höchstens eine Zelle vor
  const r0 = Math.max(0, y0 - zahl - 2), r1 = Math.min(ny, y1 + zahl + 3), a = r0 * nx, b = r1 * nx, n = b - a, rand = (nx + 7) & ~3, weite = (n + 2 * rand + 3) & ~3, felder = [w, s, h, c]; for (let e = 0; e < k; e++) felder.push(q[e], d[e]);
  const p = lege([K.nassfelder(k) * weite * 4, on.subarray(a, b), new Float32Array(stoffe.flatMap((f) => [f.korn, f.haft, f.fein ?? 0.5])), new Float32Array([A.saugt, A.kapillar, A.faser, A.relief, A.haftet, A.fluss, A.diffusion, A.rand, A.film, A.saum, A.verdunstung, A.trocken, N.neigung]), n * 4, 16, K.nassplatz(n)]); if (!p) return null;
  const sicht = (e) => f32(p[0] + (e * weite + rand) * 4, n); felder.forEach((f, e) => sicht(e).set(f.subarray(a, b)));
  const m = K.nass(p[0], weite, rand, p[1], nx, n, k, p[2], p[3], zahl, p[4], p[5], p[6]);
  felder.forEach((f, e) => { if (e !== 2 && e !== 3) f.set(sicht(e), a); }); on.set(new Uint8Array(B, p[1], n), a);
  const neu = new Int32Array(B, p[4], new Int32Array(B, p[5], 1)[0]); for (let e = 0; e < neu.length; e++) liste[N.zahl++] = neu[e] + a; return [m & 65535, m > 65535];
}
/** Pinselabdrücke in ein Fenster b × h setzen, siehe abdruecke() in aquarell.js. Das Ergebnis gilt nur bis zum nächsten Aufruf */
export function auftragKern(T, b, h, rau, papier) {
  if (!K) return null; const m = b * h, p = lege([Float32Array.from(T), rau, papier, (m + 4) * 4, (m + 4) * 4]); if (!p) return null; new Float32Array(B, p[3], 2 * m + 12).fill(0);
  K.auftrag(p[0], T.length / 6, b, h, p[1], p[2], p[3], p[4]); return { deckung: f32(p[3], m), stand: f32(p[4], m) };
}
/** Rauschen glätten, siehe prepare() in trace.js */
export function glaette(bild, w, h, R) {
  if (!K) return null; const n = (w + 10) * (h + 6) * 16, p = lege([bild, n]); if (!p) return null; new Uint8Array(B, p[1], n).fill(0); K.glaette(p[0], w, h, R, p[1]); return new Uint8ClampedArray(B, p[0], w * h * 4).slice();
}
/** Kantenglättung in klare Grenzen auflösen, siehe prepare() in trace.js */
export function kante(bild, w, h, d) {
  if (!K || w < 2 * d + 4) return null; const p = lege([bild, bild]); if (!p) return null; K.kante(p[0], p[1], w, h, d); return new Uint8ClampedArray(B, p[1], w * h * 4).slice();
}
