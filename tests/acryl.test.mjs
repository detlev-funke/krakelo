// Acrylguss: Die Verformungen müssen Flächen erhalten und sich genau umkehren lassen.
import test from 'node:test';
import assert from 'node:assert/strict';
import { acrylBox, acrylFarbe, Handgriff, HOECHSTENS } from '../js/acryl.js';
import { acrylstoff, schicht, kodiert, hexToRgb } from '../js/color.js';
import { hitEl, eraseAt, localBox } from '../js/scene.js';
import { parse, stringify } from '../js/format.js';
import { rng } from '../js/geom.js';

const R = '#e6401f', G = '#f7e017', B = '#1488c4', I = [1, 0, 0, 1, 0, 0], el = (ops) => ({ id: 'a', t: 'a', m: I, ops, mi: 0.1 });
/** Fläche je Farbe, auf einem Raster gezählt */
const flaeche = (ops, s = 1) => { const f = {}; for (let y = -200; y < 200; y += s) for (let x = -200; x < 200; x += s) { const c = acrylFarbe({ ops }, x + s / 2, y + s / 2); if (c) f[c] = (f[c] || 0) + s * s; } return f; };
const fast = (a, b, t, m) => assert.ok(Math.abs(a - b) < b * t, `${m}: ${a} statt ${b}`);
const GUSS = [[0, 0, 0, 60, R], [0, 10, 5, 40, G], [0, -20, 0, 30, B]], SOLL = { [R]: Math.PI * 3600, [G]: Math.PI * 1600, [B]: Math.PI * 900 };

test('Neue Farbe verdrängt vorhandene, ohne dass Farbe verschwindet', () => {
  const f = flaeche(GUSS); for (const c of [R, G, B]) fast(f[c], SOLL[c], 0.02, c);
  assert.equal(acrylFarbe({ ops: GUSS }, -20, 0), B); assert.equal(acrylFarbe({ ops: GUSS }, 150, 150), null);
});
test('Ziehen, Rühren und Kippen erhalten die Menge jeder Farbe', () => {
  const zug = []; for (let i = 0; i < 40; i++) zug.push([1, -80 + i * 4, 3, 4, 0, 10]);
  for (const [n, mehr] of [['Ziehen', zug], ['Rühren', [[2, 10, 0, 35, 4]]], ['Kippen', [[3, 0, 50, 0, 0, 90]]]]) { const f = flaeche([...GUSS, ...mehr]); for (const c of [R, G, B]) fast(f[c], SOLL[c], 0.05, `${n} ${c}`); }
  const weit = []; for (let i = 0; i < 50; i++) weit.push([1, -60 + i * 4, 3, 4, 0, 10]); assert.equal(acrylFarbe({ ops: GUSS }, 130, 3), null); assert.ok(acrylFarbe({ ops: [...GUSS, ...weit] }, 130, 3), 'das Stäbchen nimmt Farbe mit');
});
test('Die Begrenzung umschließt alle Farbe, auch dünne Zungen', () => {
  const z = rng(5); for (let v = 0; v < 25; v++) {
    const ops = []; for (let i = 0; i < 25; i++) { const a = z(), x = z() * 160 - 80, y = z() * 160 - 80; if (i < 4 || a < 0.3) ops.push([0, x, y, 8 + z() * 35, [R, G, B][i % 3]]); else if (a < 0.7) { const u = z() * 2 - 1, w = z() * 2 - 1; for (let k = 0; k < 8; k++) ops.push([1, x + k * u * 5, y + k * w * 5, u * 5, w * 5, 8]); } else if (a < 0.9) ops.push([2, x, y, 10 + z() * 40, z() * 6]); else ops.push([3, z() * 40 - 20, z() * 40 - 20, 0, 0, 120]); }
    const b = acrylBox({ ops }), w = b[2] - b[0], h = b[3] - b[1]; for (let i = 0; i < 160; i++) { const t = i / 160; for (const [x, y] of [[b[0] - 0.5, b[1] + h * t], [b[2] + 0.5, b[1] + h * t], [b[0] + w * t, b[1] - 0.5], [b[0] + w * t, b[3] + 0.5]]) assert.equal(acrylFarbe({ ops }, x, y), null, `Lauf ${v}`); }
  }
});
test('Handgriff: Halten gießt weiter, Schichtbecher wechselt die Farbe, Obergrenze hält', () => {
  const P = { menge: 40, breite: 12, mi: 0.1, kamm: false, schicht: false, becher: [R, G, B] }, g = new Handgriff(null, P, I); for (let i = 0; i < 60; i++) g.giesse(0, 0, 0.016, R); assert.equal(g.ops.length, 1); assert.ok(g.ops[0][3] > 40);
  const s = new Handgriff(null, { ...P, schicht: true }, I); for (let i = 0; i < 120; i++) s.giesse(0, 0, 0.016, R); assert.ok(new Set(s.ops.map((o) => o[4])).size === 3, 'alle drei Farben');
  const alt = s.fertig('x'), davor = alt.ops.length, k = new Handgriff({ ...alt, weg: [5, 5, 10] }, { ...P, kamm: true }, I); k.ziehe(-50, 0, 50, 0); const e = k.fertig(); assert.equal(e.id, 'x'); assert.equal(e.weg, undefined); assert.deepEqual(e.ops[davor], [4, 5, 5, 10]); assert.equal(alt.ops.length, davor, 'der alte Stand bleibt für Rückgängig');
  for (let i = 0; i < 400; i++) k.ziehe(-50, i, 50, i); assert.ok(k.ops.length <= HOECHSTENS);
  assert.ok(new Handgriff(alt, P, I).zellen(20, 3) > 5);
});
test('Radierte Stellen sind leer, fließen mit und lassen sich wieder zugießen', () => {
  const a = el(GUSS), [r] = eraseAt(a, 0, 0, 10); assert.equal(hitEl(a, 0, 0, 1), true); assert.equal(hitEl(r, 0, 0, 1), false); assert.equal(hitEl(r, 30, 0, 1), true); assert.equal(eraseAt(a, 180, 180, 5), a); assert.deepEqual(eraseAt(a, 0, 0, 400), []);
  const loch = [...GUSS, [4, 0, 0, 10]]; assert.equal(acrylFarbe({ ops: loch }, 0, 0), null); assert.equal(acrylFarbe({ ops: [...loch, [3, 0, 30, 0, 0, 90]] }, 0, 30), null); assert.equal(acrylFarbe({ ops: [...loch, [0, 0, 0, 15, G]] }, 0, 0), G);
  assert.ok(localBox(a)[2] > 60);
});
test('Deckende Farben behalten ihren Ton, Blau und Gelb mischen sich zu Grün', () => {
  for (const c of [R, G, B, '#ffffff', '#14161c']) { const f = acrylstoff(c); f.K.forEach((k, i) => assert.ok(Math.abs(255 * kodiert(schicht(k, f.S)[0]) - hexToRgb(c)[i]) < 4, c)); }
  const a = acrylstoff(G), b = acrylstoff(B), m = [0, 1, 2].map((i) => kodiert(schicht((a.K[i] + b.K[i]) / 2, (a.S + b.S) / 2)[0])); assert.ok(m[1] > m[0] * 1.3 && m[1] > m[2] * 1.1, String(m));
});
test('Datei: Handgriffe überstehen Speichern und Laden, Kaputtes fällt weg', () => {
  const doc = (items) => ({ id: 'd', name: 'x', layers: [{ id: 'l', n: 'E', v: true, o: 1, b: 'normal', items }], paper: { k: 'blank', c: '#ffffff' }, assets: {}, cam: { x: 0, y: 0, z: 1 } }), lade = (e) => parse(stringify([doc([e])]))[0].layers[0].items[0];
  const a = { ...el([...GUSS, [1, 0, 0, 4, 0, 9], [2, 1, 2, 30, -2], [3, 5, 5, 0, 0, 80], [4, 1, 1, 6]]), weg: [1, 2, 3] }, n = lade(a); assert.deepEqual([n.t, n.ops, n.weg, n.mi], ['a', a.ops, a.weg, 0.1]);
  assert.deepEqual(lade(el([...GUSS, [0, 1, 1, -5, R], [0, 1, 1, 5, 'rot'], [7, 1], [1, 0, 0, 1], null, [2, null, 0, 3, 1]])).ops, GUSS); assert.equal(lade(el([[1, 0, 0, 1, 1, 5]])), undefined);
});
