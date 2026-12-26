// Spirograph für Acryl: ein gespeicherter Handgriff, aufgelöst in Fadenstücke und Züge.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loese, flach, stufe, reinRad, radKreis, fadenRadius, RADWERK, FAEDEN, ZUEGE, RADGRENZE } from '../js/radwerk.js';
import { acrylFarbe, acrylBox, Handgriff } from '../js/acryl.js';
import { defaults, spiroAt, genOf } from '../js/generators.js';
import { parse, stringify } from '../js/format.js';
import { isHex } from '../js/color.js';
import { newDoc } from '../js/model.js';
import { bereit } from '../js/kern.js';
await bereit;

const R = '#e6401f', G = '#f7e017', B = '#1488c4', I = [1, 0, 0, 1, 0, 0];
const rad = (o = {}, g = {}) => [6, { ...RADWERK, m: I, farben: [R], ...o, gen: { kind: 'spiro', ...defaults('spiro'), ...g } }];
const flaeche = (op) => loese(op).reduce((s, o) => s + (o[0] === 5 ? Math.hypot(o[3] - o[1], o[4] - o[2]) * (o[5] + o[6]) ** 2 : 0), 0);

test('Der Faden folgt genau der Linie des Spirographen', () => {
  for (const g of [{}, { art: 'aussen', R: 90, r: 24, d: 1 }, { lagen: 3 }]) {
    const op = rad({}, g), f = loese(op), u = 100 / genOf('spiro').unit(op[1].gen), abstand = (x, y) => Math.min(...f.map((o) => { const dx = o[3] - o[1], dy = o[4] - o[2], t = Math.min(1, Math.max(0, ((x - o[1]) * dx + (y - o[2]) * dy) / (dx * dx + dy * dy))), h = (4 * o[7] * t * (1 - t)) / Math.hypot(dx, dy); return Math.hypot(o[1] + dx * t - dy * h - x, o[2] + dy * t + dx * h - y); }));
    for (let t = 0.013; t < 1; t += 0.037) { const s = spiroAt({ ...op[1].gen, t }), c = Math.cos(s.rot), n = Math.sin(s.rot); assert.ok(abstand((s.x * c - s.y * n) * u, (s.x * n + s.y * c) * u) < 0.25, `${JSON.stringify(g)} bei ${t}`); }
  }
});
test('Weiterkurbeln ändert nur das letzte Stück, der Anfang bleibt Zahl für Zahl gleich', () => {
  for (const art of ['giessen', 'ziehen', 'beides']) { let vor = []; for (let t = 0.02; t <= 1; t += 0.049) { const f = loese(rad({ art, farben: [R, G], wechsel: 3, leer: 0.4 }, { t, lagen: 2 })); assert.ok(f.length >= vor.length - 1, `${art} ${t}`); for (let i = 0; i < vor.length - 1; i++) if (vor[i + 1][0] === vor[i][0]) assert.deepEqual(f[i], vor[i], `${art} ${t} ${i}`); vor = f; } }
});
test('Ausflussrate: doppelte Rate, doppelte Farbe. Langsam wird der Faden dicker, ein leerer Becher dünner', () => {
  const a = flaeche(rad({ rate: 50 })), b = flaeche(rad({ rate: 100 })); assert.ok(Math.abs(b / a - 2) < 0.02, String(b / a)); assert.ok(Math.abs(fadenRadius(400) / fadenRadius(100) - 2) < 1e-9);
  const f = loese(rad({}, { d: 0.95 })), aussen = f.reduce((m, o) => (Math.hypot(o[1], o[2]) > Math.hypot(m[1], m[2]) ? o : m)), innen = f.reduce((m, o) => (Math.hypot(o[1], o[2]) < Math.hypot(m[1], m[2]) ? o : m)); assert.ok(aussen[5] > innen[5] * 1.3, 'an der Umkehr liegt mehr Farbe');
  const l = loese(rad({ leer: 0.9 })), v = loese(rad()); assert.equal(l[0][5], v[0][5]); assert.ok(l.at(-1)[6] < v.at(-1)[6] * 0.4);
});
test('Farbfolge und Lage gelten, Maße wachsen mit der Figur', () => {
  const f = loese(rad({ farben: [R, G, B], wechsel: 2 })), folge = f.map((o) => o[8]).filter((c, i, a) => c !== a[i - 1]); assert.deepEqual(folge, [R, G, B, R, G, B]);
  const k = loese(rad({ m: [0, 3, -3, 0, 50, 70] })), e = loese(rad()); assert.equal(k.length, e.length); k.forEach((o, i) => { assert.ok(Math.abs(o[1] - (50 - 3 * e[i][2])) < 1e-6); assert.ok(Math.abs(o[5] - 3 * e[i][5]) < 1e-9); });
});
test('Dichte Figuren bleiben begrenzt, gezogen werden dann nur ganze Umläufe', () => {
  for (const g of [{ R: 149, r: 113, lagen: 12 }, { R: 105, r: 41 }, { R: 150, r: 5, art: 'aussen' }, { R: 24, r: 119, d: 1.6 }]) for (const art of ['giessen', 'ziehen', 'beides']) { const op = rad({ art, r2: 113, b: 8 }, g), f = loese(op), z = f.filter((o) => o[0] === 1).length; assert.ok(f.length - z <= FAEDEN * 1.05 && z <= ZUEGE * 1.05, `${art} ${JSON.stringify(g)}: ${f.length - z} und ${z}`); assert.ok(f.flat().every((v) => typeof v === 'string' || Number.isFinite(v))); if (f.umlaeufe) { const [u, alle] = f.umlaeufe; assert.ok(u >= 1 && u <= alle && Number.isInteger(u)); } }
  const [u, alle] = loese(rad({ art: 'ziehen' }, { R: 105, r: 41 })).umlaeufe; assert.ok(u < alle);
});
test('Zahnräder stehen, wo Becher oder Stäbchen gerade sind', () => {
  for (const art of ['giessen', 'ziehen', 'beides']) for (const t of [0.21, 0.4, 0.77]) { const op = rad({ art }, { t }), g = stufe(op), s = spiroAt(g), u = 100 / genOf('spiro').unit(op[1].gen), l = loese(op).at(-1), c = Math.cos(s.rot), n = Math.sin(s.rot), X = (s.x * c - s.y * n) * u, Y = (s.x * n + s.y * c) * u, E = l[0] === 5 ? [l[3], l[4]] : [l[1], l[2]]; assert.ok(Math.hypot(X - E[0], Y - E[1]) < (l[0] === 5 ? 0.3 : 6), `${art} ${t}: ${Math.hypot(X - E[0], Y - E[1])}`); }
});
test('Gegossene Fäden liegen deckend obenauf, und alles bleibt im Umriss', () => {
  const op = rad({ farben: [G] }), ops = [[0, 0, 0, 130, B], op], f = loese(op); for (let i = 0; i < f.length; i += 9) { const o = f[i], L = Math.hypot(o[3] - o[1], o[4] - o[2]); assert.equal(acrylFarbe({ ops }, (o[1] + o[3]) / 2 - ((o[4] - o[2]) / L) * o[7], (o[2] + o[4]) / 2 + ((o[3] - o[1]) / L) * o[7]), G); } assert.equal(acrylFarbe({ ops }, 0, 0), B);
  const b = acrylBox({ ops: [op] }), [x, y, r] = radKreis(op); for (const o of f) { assert.ok(o[1] - o[5] >= b[0] - 0.01 && o[1] + o[5] <= b[2] + 0.01 && o[2] - o[5] >= b[1] - 0.01 && o[2] + o[5] <= b[3] + 0.01); assert.ok(Math.hypot(o[1] - x, o[2] - y) + o[5] <= r + 1e-6); }
});
test('In der Datei steht ein einziger Handgriff, Unsinn wird verworfen', () => {
  const guss = (ops) => ({ id: 'a', t: 'a', m: I, mi: 0, kr: 0.6, ops }), hin = (ops) => { const d = newDoc('x'); d.layers = [{ ...d.layers[0], items: [guss(ops)] }]; return parse(stringify([d]))[0].layers[0].items[0]; };
  const op = rad({ art: 'beides', farben: [R, G], rate: 240, leer: 0.3 }, { t: 0.8 }), e = hin([[0, 0, 0, 100, B], op]); assert.equal(e.ops.length, 2); assert.deepEqual(loese(e.ops[1]), loese(op)); assert.equal(hin([op]).ops.length, 1, 'gegossen auch ohne Klecks');
  assert.equal(hin([rad({ art: 'ziehen' })]), undefined, 'Ziehen allein hat keine Farbe'); assert.equal(hin([[0, 0, 0, 10, B], [5, 0, 0, 5, 5, 1, 1, 0, R]]).ops.length, 1, 'Fadenstücke stehen nie in der Datei');
  for (const q of [null, {}, { ...op[1], art: 'x' }, { ...op[1], art: 'constructor' }, { ...op[1], m: [0, 0, 0, 0, 0, 0] }, { ...op[1], m: [1, 0, 0, 1, NaN, 0] }, { ...op[1], farben: ['rot'] }, { ...op[1], gen: { kind: 'baum' } }]) assert.equal(reinRad(q, isHex), null); const w = reinRad({ ...op[1], rate: 1e9, b: -3, wechsel: 2.4, farben: Array(40).fill(R) }, isHex); assert.deepEqual([w.rate, w.b, w.wechsel, w.farben.length], [1000, 0.5, 2, 8]);
  const viele = hin([[0, 0, 0, 100, B], ...Array.from({ length: 40 }, () => rad({ art: 'beides' }, { R: 149, r: 113 }))]); assert.ok(flach(viele.ops).length <= RADGRENZE + 1);
});
test('Ein Guss mit Spirograph lässt sich weiter bearbeiten, ohne dass er aufgelöst wird', () => {
  const P = { menge: 40, breite: 12, mi: 0, kr: 0.6, becher: [R] }, alt = { id: 'a', t: 'a', m: I, mi: 0, kr: 0.6, ops: [[0, 0, 0, 120, B], rad()] }, h = new Handgriff(alt, P, I); h.ziehe(-50, 0, 50, 0); const e = h.fertig(); assert.equal(e.ops[1], alt.ops[1]); assert.ok(e.ops.length > 2 && e.ops.slice(2).every((o) => o[0] === 1));
  const s = new Handgriff({ ...alt, weg: [1, 2, 3] }, P, I).fertig('a', rad({ art: 'ziehen' })); assert.deepEqual(s.ops.map((o) => o[0]), [0, 6, 4, 6]); assert.equal(s.weg, undefined);
});
