import test from 'node:test';
import assert from 'node:assert/strict';
import { mul, inv, apply, clipPoly, rng, mirror } from '../js/geom.js';
import { Wuchs, Abtastung, vectorize, recognizeShape, sample, LEVELS } from '../js/vectorize.js';
import { BRUSHES, strokePolys } from '../js/brushes.js';
import { GENERATORS, defaults, generate, cleanGen, symmetry, SYMMETRIES, LSYS } from '../js/generators.js';
import { mixPigments, hexToRgb } from '../js/color.js';
import { recognize, GLYPHS, glyphStrokes } from '../js/recognize.js';
import { traceColors, traceLines } from '../js/trace.js';

const r = rng(5), noise = (a) => (r() - 0.5) * 2 * a;
const curve = (f, n, j = 0) => { const p = []; for (let i = 0; i <= n; i++) { const [x, y] = f(i / n); p.push(x + noise(j), y + noise(j), 0.5); } return p; };
const finite = (a) => a.every(Number.isFinite);

test('Matrizen', () => {
  const m = [2, 1, -1, 3, 5, 7], [x, y] = apply(mul(inv(m), m), 3, 4);
  assert.ok(Math.abs(x - 3) < 1e-12 && Math.abs(y - 4) < 1e-12);
  const s = mirror(Math.PI / 2, 10, 0), q = apply(s, 12, 5); assert.ok(Math.abs(q[0] - 8) < 1e-9 && Math.abs(q[1] - 5) < 1e-9);
  assert.equal(clipPoly([-5, -5, 5, -5, 5, 5, -5, 5], [0, 0, 10, 10]).length, 8);
});
test('Höhere Stufen brauchen weniger Kurven, alle bleiben nah am Original', () => {
  const p = curve((t) => [t * 400, 80 * Math.sin(t * 9)], 220, 0.8), n = {};
  for (const { id } of LEVELS) {
    const g = vectorize(p, id, 0.3); n[id] = g.curves.length / 8; assert.ok(finite(g.curves), 'Stufe ' + id);
    for (const run of sample(g, 0.2)) for (let i = 0; i < run.length; i += 3) assert.ok(Math.abs(run[i + 1] - 80 * Math.sin((run[i] / 400) * 9)) < 30, `Stufe ${id}`);
  }
  assert.ok(n[1] >= n[2] && n[2] >= n[3] && n[3] >= n[4], JSON.stringify(n)); assert.ok(n.auto < 30);
});
test('Glätte senkt das Zittern', () => {
  const p = curve((t) => [t * 300, 0], 150, 2), dev = (s) => Math.max(...sample(vectorize(p, 1, s), 0.1)[0].filter((_, i) => i % 3 === 1).map(Math.abs));
  assert.ok(dev(1) < dev(0) * 0.6, `${dev(1)} ${dev(0)}`);
});
test('Ecken bleiben beim Glätten erhalten', () => {
  const p = curve((t) => (t < 0.5 ? [t * 400, 0] : [200, (t - 0.5) * 400]), 200);
  const s = sample(vectorize(p, 2, 0.5), 0.1)[0]; let d = Infinity; for (let i = 0; i < s.length; i += 3) d = Math.min(d, Math.hypot(s[i] - 200, s[i + 1])); assert.ok(d < 3, String(d));
});
test('Formen werden erkannt', () => {
  const name = (f, n = 90, j = 1.2) => recognizeShape(curve(f, n, j))?.name, T = 2 * Math.PI;
  assert.equal(name((t) => [t * 200, t * 30]), 'Linie');
  assert.equal(name((t) => [100 * Math.cos(t * T), 100 * Math.sin(t * T)]), 'Kreis');
  assert.equal(name((t) => [160 * Math.cos(t * T), 70 * Math.sin(t * T)]), 'Ellipse');
  const poly = (v) => (t) => { const k = v.length, i = Math.min(k - 1, Math.floor(t * k)), f = t * k - i, a = v[i], b = v[(i + 1) % k]; return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]; };
  assert.equal(name(poly([[0, 0], [200, 5], [198, 120], [3, 118]])), 'Rechteck');
  assert.equal(name(poly([[0, 0], [120, 0], [120, 120], [0, 120]])), 'Rechteck');
  assert.equal(name(poly([[0, 100], [100, 100], [50, 10]])), 'Dreieck');
  assert.equal(name((t) => [t * 300, 60 * Math.sin(t * 20)]), undefined);
});
test('Sonderfälle: Punkt, doppelte Punkte, winzige Striche', () => {
  for (const p of [[5, 5, 0.5], [5, 5, 0.5, 5, 5, 0.6], [0, 0, 0.5, 1, 0, 0.5]]) for (const { id } of LEVELS) for (const b of BRUSHES) {
    const polys = strokePolys(b, 10, sample(vectorize(p, id, 1), 0.2), 0.2); assert.ok(polys.length && polys.every(finite), b.id + id);
  }
});
test('Deckender Umriss ohne Löcher: Umlaufrichtung ist einheitlich', () => {
  const p = curve((t) => [60 * Math.cos(t * 25) * t, 60 * Math.sin(t * 25) * t], 200);
  const area = (q) => { let s = 0; for (let i = 0, j = q.length - 2; i < q.length; j = i, i += 2) s += q[j] * q[i + 1] - q[i] * q[j + 1]; return s; };
  for (const b of BRUSHES.filter((b) => b.kind !== 'spray')) { const a = strokePolys(b, 12, sample(vectorize(p, 2, 0.3), 0.2, null, 6), 0.2).map(area); assert.ok(a.every((v) => v > -1), b.id + ' ' + Math.min(...a)); }
});
test('Tiefer Zoom tastet nur Sichtbares ab', () => {
  const g = vectorize(curve((t) => [t * 400, 80 * Math.sin(t * 9)], 200), 2, 0.3), q = sample(g, 1e-7, [100, -100, 100.0001, 100]);
  assert.ok(q.length >= 1 && q.flat().length < 3000);
});
test('Generatoren liefern gültige Linien', () => {
  for (const g of GENERATORS) { const l = generate({ kind: g.id, ...defaults(g.id) }); assert.ok(l.length && l.every((x) => finite(x.pts)), g.id); }
  for (const k of Object.keys(LSYS)) assert.ok(generate({ kind: 'lsys', ...defaults('lsys'), regel: k, tiefe: LSYS[k].depth, winkel: LSYS[k].angle }).length, k);
  for (const muster of ['maeander', 'welle', 'flecht', 'bogen', 'zacken']) for (const lage of ['gerade', 'kreis']) assert.ok(generate({ ...cleanGen({ kind: 'fries' }), muster, lage }).every((x) => finite(x.pts)));
  assert.equal(cleanGen({ kind: 'spiro', R: 1e99, art: '__proto__' }).R, 150); assert.equal(cleanGen({ kind: 'nix' }), null);
  assert.ok(generate({ ...cleanGen({ kind: 'lsys', regel: 'eigen', axiom: 'F', regeln: 'F=' + 'F+'.repeat(90), tiefe: 14 }) }).length);
});
test('Symmetrien beginnen mit der Identität', () => {
  for (const art of Object.keys(SYMMETRIES)) { const l = symmetry({ art, n: 6, tiefe: 2, faktor: 0.7, dreh: 20, weite: 50 }, 30, -20); l[0].forEach((v, i) => assert.ok(Math.abs(v - [1, 0, 0, 1, 0, 0][i]) < 1e-9, art)); }
  assert.equal(symmetry({ art: 'kaleido', n: 6 }, 0, 0).length, 12);
  // Spiegelachse: senkrecht als Vorgabe, sonst durch den Punkt in Richtung w (gegen den Uhrzeigersinn, y zeigt nach unten)
  const spiegle = (w, x, y) => apply(symmetry({ art: 'spiegel', w }, 10, 20)[1], x, y).map((v) => Math.round(v * 1e6) / 1e6); assert.deepEqual(spiegle(undefined, 13, 25), [7, 25]); assert.deepEqual(spiegle(0, 13, 25), [13, 15]); assert.deepEqual(spiegle(45, 13, 20), [10, 17]);
});
test('Gelb und Blau ergeben Grün', () => { const [R, G, B] = hexToRgb(mixPigments([['#f7e017', 1], ['#1488c4', 1]])); assert.ok(G > R + 20 && G > B + 20, [R, G, B].join()); });

const write = (txt, j) => { const o = []; let x = 0; for (const c of txt) { if (c === ' ') { x += 6; continue; } const g = glyphStrokes(GLYPHS[c][0]); let m = 0; for (const s of g) { const d = []; for (let i = 0; i < s.length; i += 3) { d.push((x + s[i] + noise(j)) * 6 + 100, (s[i + 1] + noise(j)) * 6 + 50, 0.5); m = Math.max(m, s[i]); } o.push(d); } x += m + 1.8; } return o; };
test('Handschrift: Druckschrift mit Verzerrung', () => {
  let ok = 0, all = 0;
  for (const w of ['Hallo Welt', 'Krakelo', 'Quark 42', 'schön', 'Test', 'Banane', 'Zug um 17', 'grün']) { const g = recognize(write(w, 0.22)).text; all += w.length; for (let i = 0; i < w.length; i++) if (g[i] === w[i]) ok++; console.log(w, '->', g); }
  assert.ok(ok / all > 0.85, `${ok}/${all}`);
});
test('Zwei Zeilen', () => { const a = write('Kuh', 0.1), b = write('Hut', 0.1).map((s) => s.map((v, i) => (i % 3 === 1 ? v + 130 : v))); assert.equal(recognize([...a, ...b]).text, 'Kuh\nHut'); });

const image = (w, h, f) => { const d = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const c = f(x, y); d.set([...c, 255].slice(0, 4), (y * w + x) * 4); } return { data: d, width: w, height: h }; };
test('Farbflächen vektorisieren', () => {
  const o = traceColors(image(80, 60, (x, y) => (Math.hypot(x - 40, y - 30) < 18 ? (Math.hypot(x - 40, y - 30) < 7 ? [20, 20, 200] : [220, 30, 30]) : [250, 250, 250])), { colors: 3, detail: 2, smooth: 0.3, speckle: 6 });
  assert.equal(o.length, 3); assert.equal(o[1].subs.length, 2, 'Ring hat ein Loch'); assert.ok(o.every((e) => e.subs.every((s) => finite(s.c) && (s.c.length - 2) % 6 === 0)));
});
test('Linien vektorisieren: Kreuz wird zu zwei Strichen', () => {
  const o = traceLines(image(100, 100, (x, y) => (Math.abs(x - y) < 3 && x > 12 && x < 88) || (Math.abs(x + y - 99) < 3 && x > 12 && x < 88) ? [10, 10, 10] : [240, 238, 230]), { sens: 0.5, color: '#000000' });
  assert.equal(o.length, 2); assert.ok(o.every((s) => s.p.length > 150 && s.s > 2 && s.s < 7), JSON.stringify(o.map((s) => [s.p.length, s.s])));
});
// Wilder Krakel: schnelle Schleifen und Zacken mit etwas Zittern
const krakel = (n) => { const p = []; for (let i = 0; i < n; i++) { const t = i / 60; p.push(260 * Math.sin(t * 5.1) + 120 * Math.sin(t * 13.7 + 1) + t * 12 + noise(0.7), 190 * Math.cos(t * 6.3) + 90 * Math.sin(t * 17.1) + noise(0.7), 0.5 + 0.2 * Math.sin(t * 4)); } return p; };
test('Beim Weiterzeichnen steht der fertige Teil still', () => {
  const p = krakel(420);
  for (const lv of LEVELS.map((l) => l.id).filter((l) => l !== 5)) for (const gl of [0, 0.35, 1]) {
    let alt = null;
    for (let n = 300; n <= 420; n += 5) {
      const g = vectorize(p.slice(0, n * 3), lv, gl);
      if (alt) { const m = g.cum.findIndex((v) => v > alt.cum.at(-1) * 0.8); assert.ok(m > 3); assert.deepEqual(g.curves.slice(0, m * 8 - 8), alt.curves.slice(0, m * 8 - 8), `Stufe ${lv}, Glätte ${gl}, ${n} Punkte`); assert.deepEqual(g.press.slice(0, g.cum[m - 1] | 0), alt.press.slice(0, g.cum[m - 1] | 0)); }
      alt = g;
    }
  }
});
test('Stück für Stück gezeichnet ergibt genau dasselbe wie auf einmal', () => {
  for (const f of [krakel(300), curve((t) => [t * 500, 60 * Math.sin(t * 30)], 200, 0.8), curve((t) => [Math.abs(((t * 8) % 2) - 1) * 200, t * 200], 240, 0.3)]) for (const lv of ['auto', 2, 4]) for (const gl of [0, 0.35, 1])
    for (let n = 3; n <= f.length / 3; n += 7) { const q = f.slice(0, n * 3), a = vectorize(q, lv, gl); vectorize([0, 0, 0.5, 900, 10, 0.5, 30, 700, 0.5], lv, gl); const b = vectorize(q, lv, gl); assert.deepEqual([a.curves, a.cum, a.press], [b.curves, b.cum, b.press], `${lv} ${gl} ${n}`); if (n > 10) vectorize(f.slice(0, (n - 5) * 3), lv, gl); }
});
test('Schnelle Schwünge gelten nicht als Zittern', () => {
  const p = curve((t) => [150 * Math.cos(t * 40), 150 * Math.sin(t * 40)], 160), s = sample(vectorize(p, 'auto', 0.35), 0.1).flat(); let d = 0;
  for (let i = 60; i < s.length - 60; i += 3) d = Math.max(d, Math.abs(Math.hypot(s[i], s[i + 1]) - 150)); assert.ok(d < 4, String(d));
});

test('Ein wachsender Strich ergibt Zahl für Zahl dasselbe wie in einem Zug, auch wenn sich das Ende noch ändert', async () => {
  const { Wuchs, Abtastung } = await import('../js/vectorize.js'), { Stationen, stations, ribbon, widthFn } = await import('../js/brushes.js'), gleich = (a, b, n) => assert.deepEqual([...a], [...b], n);
  for (let s = 1; s <= 24; s++) {
    const z = rng(s), stufe = ['auto', 0, 1, 2, 3, 4][s % 6], glatt = [0.35, 0, 0.7, 1, 0.1][s % 5], W = new Wuchs(stufe, glatt), A = new Abtastung(0.05, 3), O = new Stationen(() => 7), p = []; let x = 0, y = 0, w = 0, marken = [null], stuecke = [];
    for (let i = 0; i < 160; i++) {
      if (s % 3 === 0) { if (i % 25 === 0) w += 2; } else w += (z() - 0.5) * 1.2; const v = s % 4 ? 2 + z() * 14 : z() < 0.3 ? 0.03 : 3; x += Math.cos(w) * v; y += Math.sin(w) * v; p.push(x, y, 0.2 + 0.6 * z()); if (z() < 0.6) continue;
      const r = p.slice(); if (s % 5 === 0 && r.length > 27) for (let k = 0; k < 9; k++) r[r.length - 1 - k * 3] *= k / 9; // auslaufendes Ende des Tuschepinsels
      const g = W.weiter(r), n = A.weiter(g), ganz = vectorize(r, stufe, glatt), wo = `${s}/${i}`; for (const k of ['curves', 'press', 'cum']) gleich(g[k], ganz[k], k + wo);
      const run = sample(ganz, 0.05, null, 3)[0]; gleich(A.run, run, 'Abtastung ' + wo); O.weiter(A.run, n); assert.deepEqual(O.orte, stations(run, () => 7), 'Orte ' + wo);
      const f = widthFn(BRUSHES[2], 6, A.run), alle = [], rest = []; ribbon(run, f, f, 0.05, alle); while (marken.length > 1 && marken.at(-1).naechst >= n) marken.pop(); stuecke.length = marken.length - 1;
      ribbon(A.run, f, f, 0.05, rest, null, { von: marken.at(-1), marke: (m) => { stuecke.push(rest.splice(0)); marken.push(m); } }); assert.deepEqual([...stuecke.flat(), ...rest], alle, 'Band ' + wo);
    }
  }
});
