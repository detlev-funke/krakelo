// Füllen ohne Browser: Gebietssuche, Lückenschluss, Umriss, Muster, Laden und Speichern, SVG.
import test from 'node:test';
import assert from 'node:assert/strict';
import { gebiet, suche, umriss, kern, weite, flute } from '../js/gebiet.js';
import { INHALTE, istMuster, musterKurven, deckung, mittel } from '../js/muster.js';
import { parse, stringify } from '../js/format.js';
import { toSVG } from '../js/export.js';
import { newDoc } from '../js/model.js';

const W = 200, klemm = (v) => Math.max(0, Math.min(1, v));
/** Bild aus f(x, y) → [r, g, b, a 0–1] */
const bild = (f, w = W, h = W) => { const data = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const c = f(x + 0.5, y + 0.5); data.set([c[0], c[1], c[2], Math.round(c[3] * 255)], (y * w + x) * 4); } return { data, width: w, height: h }; };
const ring = (luecke = 0, breit = 4, r = 60) => (x, y) => { const a = Math.atan2(y - 100, x - 100), q = Math.hypot(x - 100, y - 100); return [20, 30, 90, Math.abs(a) * r < luecke / 2 ? 0 : klemm(breit / 2 + 0.5 - Math.abs(q - r))]; };
const O = { grenze: 'farbe', schwelle: 0.12, saat: [100, 100], q: 1, luecke: 0, rand: 1.5, fest: [1, 1, 1, 1], weiter: 30 }, los = (f, o) => suche({ roh: bild(f), papier: null }, [255, 255, 255], { ...O, ...o });
const radien = (s) => { const r = []; for (let i = 0; i < s.c.length; i += 6) r.push(Math.hypot(s.c[i] - 100, s.c[i + 1] - 100)); return [Math.min(...r), Math.max(...r)]; };

test('Gebiet: Ein Ring wird bis unter seine Linie gefüllt, nie bis auf deren andere Seite', () => {
  for (const breit of [1, 2, 4, 9]) for (const grenze of ['farbe', 'linien', 'kanten']) { const r = los(ring(0, breit), { grenze }), [a, b] = radien(r.subs[0]); assert.deepEqual(r.an, [false, false, false, false]); assert.ok(a > 60 - breit / 2 - 0.6, `${grenze} ${breit}: innen ${a}`); assert.ok(b < 60 + breit / 2 + 0.6, `${grenze} ${breit}: außen ${b}`); }
});
test('Gebiet: Schwellwert, nicht Zusammenhängendes und leere Stellen', () => {
  const f = (x) => (x < 50 ? [100, 100, 100, 1] : x < 100 ? [120, 100, 100, 1] : x < 150 ? [0, 200, 0, 1] : [100, 100, 100, 1]), z = (o) => gebiet(bild(f), { ...O, rand: 0, saat: [20, 100], ...o }).box;
  assert.deepEqual(z({ schwelle: 0.01 }), [0, 0, 50, 200]); assert.deepEqual(z({ schwelle: 0.2 }), [0, 0, 100, 200]); assert.deepEqual(z({ schwelle: 0.01, alle: true }), [0, 0, 200, 200]);
  assert.ok(los(f, { grenze: 'linien', saat: [20, 100] }).leer, 'alles bemalt');
});
test('Gebiet: Kanten läuft über einen Verlauf, Farbe bleibt darin stehen', () => {
  const f = (x) => (x > 170 ? [255, 0, 0, 1] : [x, x, 80, 1]), farbe = gebiet(bild(f), { ...O, saat: [60, 100] }), kanten = gebiet(bild(f), { ...O, grenze: 'kanten', saat: [60, 100] });
  assert.ok(farbe.box[2] < 120); assert.equal(kanten.box[0], 0); assert.ok(Math.abs(kanten.box[2] - 170) < 4, String(kanten.box));
});
test('Lücken: offen läuft es aus, geschlossen bleibt es in der Form und füllt auch die Ecken', () => {
  assert.deepEqual(los(ring(12)).an, [true, true, true, true]); const r = los(ring(12), { luecke: 16 }), [a, b] = radien(r.subs[0]); assert.deepEqual(r.an, [false, false, false, false]); assert.ok(a > 55 && b < 72, `${a} bis ${b}`); assert.deepEqual(los(ring(12), { luecke: 6 }).an, [true, true, true, true], 'zu klein eingestellt');
  const eck = (x, y) => [0, 0, 0, Math.max(Math.abs(x - 100), Math.abs(y - 100)) > 50 && Math.max(Math.abs(x - 100), Math.abs(y - 100)) < 53 && !(x > 100 && Math.abs(y - 100) < 6) ? 1 : 0], g = gebiet(bild(eck), { ...O, rand: 0, luecke: 20 }); for (const [x, y] of [[51, 51], [148, 51], [51, 148], [148, 148]]) assert.equal(g.M[y * W + x], 1, `Ecke ${x},${y}`);
  // Startpunkt dicht an der Linie und in einer Fläche, die enger ist als die Lücke
  const nah = los(ring(12), { luecke: 16, saat: [150, 125] }); assert.deepEqual(nah.an, [false, false, false, false]); const eng = los(ring(0, 4, 8), { luecke: 40 }); assert.deepEqual(eng.an, [false, false, false, false]); assert.ok(eng.zahl > 100);
});
test('Gebiet: Stößt es an eine Seite, hinter der noch etwas kommt, fehlt der Umriss; sonst reicht er weiter', () => {
  const leer = () => [0, 0, 0, 0], r = los(leer, { fest: [1, 1, 0, 1] }); assert.ok(r.fehlt); assert.equal(r.subs, null); const s = los(leer); assert.equal(s.fehlt, false); assert.deepEqual(s.subs[0].c.slice(0, 2), [-30, -30]);
});
test('Abstand, Fluten, Kern und Umriss mit Loch', () => {
  const frei = new Uint8Array(400).fill(1); frei[210] = 0; const D = weite(frei, 20, 20); assert.equal(D[210], 0); assert.equal(D[215], 25); assert.ok(Math.abs(D[210 + 4 * 21] - 28) <= 1);
  const M = flute(frei, new Uint8Array(400), 20, 20, 0); assert.equal(M.reduce((a, b) => a + b), 399); const g = new Uint8Array(W * W); for (let y = 20; y < 180; y++) for (let x = 20; x < 180; x++) if (Math.hypot(x - 100, y - 100) > 30) g[y * W + x] = 1;
  assert.equal(umriss(g, W, W).length, 2); const k = kern(g, W, W, 2); assert.deepEqual([k.x, k.y, k.k, k.w, k.h], [20, 20, 1, 160, 160]); assert.equal(k.M[80 * 160 + 80], 0); assert.equal(k.M[80 * 160 + 10], 1); assert.equal(k.M[0], 0); assert.equal(kern(new Uint8Array(100), 10, 10, 1), null);
});
test('Muster: Kurven sind endlich, schließen über Zellgrenzen an und decken so viel wie berechnet', () => {
  for (const a of Object.keys(INHALTE).filter(istMuster)) {
    const [B, H] = INHALTE[a].feld, E = [], z = { M: (x, y) => E.push([x, y]), L: (x, y) => E.push([x, y]), C: (...q) => { for (let i = 0; i < 6; i += 2) E.push([q[i], q[i + 1]]); }, Z() {} }; musterKurven(a, INHALTE[a].d, 3, 2, z); assert.ok(E.length > 2 && E.flat().every(Number.isFinite), a); assert.ok(E.every(([x, y]) => x > -1 && x < 3 * B + 1 && y > -1 && y < 2 * H + 1), a);
    for (const d of [0.02, 0.3, 1]) { const q = deckung({ a, d }); assert.ok(q > 0 && q <= 1, `${a} ${d}: ${q}`); }
  }
  assert.ok(Math.abs(deckung({ a: 'karo', d: 1 }) - 0.5) < 1e-9); assert.equal(mittel({ f: '#000000', fu: { a: 'lin', c2: '#ffffff', w: 0 } }), '#808080');
});

const eck = (s) => [{ c: [0, 0, 0, 0, s, 0, s, 0, s, 0, s, s, s, s, s, s, 0, s, 0, s], z: true }], PNG = 'data:image/png;base64,iVBORw0KGgo=', p = (fu, o) => ({ id: 'p', t: 'p', m: [1, 0, 0, 1, 0, 0], subs: eck(100), f: '#d23c32', k: null, s: 0, fu, ...o });
const mit = (items) => { const d = newDoc('Füllung'); d.layers[0].items = items; d.assets = { b: { src: PNG, w: 4, h: 4 }, frei: { src: PNG, w: 4, h: 4 } }; return d; }, rund = (items) => parse(stringify([mit(items)]))[0], motiv = (c, o) => ({ a: 'motiv', h: null, c, b: [40, 30], g: 40, w: 15, ab: 0.1, p: 'versetzt', ...o }), BILD = { id: 'i', t: 'i', a: 'b', w: 4, h: 4, m: [10, 0, 0, 7.5, 0, 0] };
test('Laden und Speichern: alle Inhalte, Motiv mit Bild und Verweisen', () => {
  const alle = [{ a: 'voll' }, { a: 'lin', c2: '#ffffff', w: 30 }, { a: 'rad', c2: '#000000', w: 0 }, ...Object.keys(INHALTE).filter(istMuster).map((a) => ({ a, h: '#fff3c4', g: 12.5, w: 45, d: 0.25 }))]; const r = rund(alle.map((fu) => p(fu))); assert.deepEqual(r.layers[0].items.map((e) => e.fu), alle);
  const s = { id: 's', t: 's', m: [1, 0, 0, 1, 0, 0], p: [0, 0, 0.5, 9, 9, 0.5], b: 'fine', c: '#1f2a6b', s: 3, l: 0, g: 0 }, m = rund([p(motiv([BILD, { id: 'g', t: 'g', m: [1, 0, 0, 1, 0, 0], c: [s] }])), s]); const fu = m.layers[0].items[0].fu;
  assert.deepEqual(fu.c.map((e) => e.t), ['i', 'g']); assert.deepEqual(fu.c[1].c[0].p, s.p); assert.deepEqual([fu.g, fu.w, fu.ab, fu.p, fu.b], [40, 15, 0.1, 'versetzt', [40, 30]]); assert.deepEqual(Object.keys(m.assets), ['b'], 'nur benutzte Bilder'); assert.equal(rund([p(undefined)]).layers[0].items[0].fu, undefined);
});
test('Laden: Kaputte und bösartige Inhalte werden einfarbig oder begrenzt', () => {
  const lies = (fu) => { const j = JSON.parse(stringify([mit([p({ a: 'voll' })])])); const el = j.docs[0].layers[0].items[0]; el.fu = fu; return parse(JSON.stringify(j))[0].layers[0].items[0]; };
  for (const fu of [null, 7, 'voll', [], { a: 'quatsch' }, { a: '__proto__' }, { a: 'constructor' }, { a: 'motiv' }, { a: 'motiv', c: [], b: [1, 1] }, { a: 'motiv', c: [{ t: 'a' }], b: [10, 10] }, { a: 'motiv', c: [{ t: 't', tx: 'x' }], b: [0, 1e99] }]) { const e = lies(fu); assert.equal(e.fu, undefined, JSON.stringify(fu)); assert.equal(e.f, '#d23c32'); }
  const w = lies({ a: 'punkte', h: 'javascript:1', g: 1e300, w: 'x', d: -4, böse: 1 }).fu; assert.equal(w.h, null); assert.ok(w.g > 0 && w.g <= 1e6); assert.ok(Number.isFinite(w.w)); assert.ok(w.d > 0 && w.d <= 1); assert.equal(w.böse, undefined);
  let tief = p(motiv([BILD])); for (let i = 0; i < 30; i++) tief = p(motiv([tief])); let e = rund([tief]).layers[0].items[0], n = 0; while (e?.fu?.a === 'motiv') { n++; e = e.fu.c[0]; } assert.ok(n <= 2, `${n} Stufen`);
});
test('SVG: Verläufe, Muster und Motive stehen als Kurven darin, auch bei riesigen Flächen bleibt es klein', () => {
  const alle = Object.keys(INHALTE).filter((a) => a !== 'motiv').map((a) => p(istMuster(a) ? { a, h: '#fff3c4', g: 10, w: 20, d: 0.2 } : a === 'voll' ? { a } : { a, c2: '#ffffff', w: 10 })), s = toSVG(mit([...alle, p(motiv([BILD])), p(motiv([BILD], { p: 'passt' }), { o: 0.5 })]));
  assert.ok(!/NaN|undefined|Infinity/.test(s)); assert.match(s, /<linearGradient/); assert.match(s, /<radialGradient/); assert.match(s, /<clipPath/); assert.match(s, /<use /); assert.match(s, /<image /); const ids = [...s.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]); assert.equal(new Set(ids).size, ids.length, 'Kennungen sind eindeutig'); for (const [, id] of s.matchAll(/url\(#([^)]+)\)/g)) assert.ok(ids.includes(id), id);
  const g = toSVG(mit(alle.map((e) => ({ ...e, subs: eck(1e5), fu: istMuster(e.fu.a) ? { ...e.fu, g: 3 } : e.fu })))); assert.ok(g.length < 60000, `${g.length} Zeichen`); assert.match(g, /<pattern/);
});
