// Inhaltsbasiertes Füllen für Acryl und Aquarell ohne Browser. Gemalt wird hier mit einem einfachen Rasterer aus acrylFarbe().
import test from 'node:test';
import assert from 'node:assert/strict';
import { flickeFarbe, heile, tausche, naht, istAcryl, istWasser } from '../js/farbflicken.js';
import { acrylFarbe } from '../js/acryl.js';
import { drin } from '../js/flaeche.js';
import { mul, inv, apply } from '../js/geom.js';
import { parse, stringify } from '../js/format.js';
import { newDoc } from '../js/model.js';

const I = [1, 0, 0, 1, 0, 0], ROT = '#c8322b', BLAU = '#1f2a6b', GELB = '#f6cf2d', WEISS = '#f3efe6'; let nr = 0;
const guss = (ops, o) => ({ id: 'g' + nr++, t: 'a', m: I, ops, mi: 0, kr: 0, ...o }), kreis = (r, x = 0, y = 0) => { const k = 0.5522847 * r; return [{ c: [x + r, y, x + r, y + k, x + k, y + r, x, y + r, x - k, y + r, x - r, y + k, x - r, y, x - r, y - k, x - k, y - r, x, y - r, x + k, y - r, x + r, y - k, x + r, y], z: true }]; };
const farbeAn = (items, x, y) => { for (let i = items.length - 1; i >= 0; i--) { const e = items[i], [u, v] = apply(inv(e.m), x, y); if (e.form && !drin(e.form, u, v)) continue; let weg = false; for (let k = 0; k < (e.weg?.length || 0); k += 3) weg ||= Math.hypot(u - e.weg[k], v - e.weg[k + 1]) < e.weg[k + 2]; const c = !weg && acrylFarbe(e, u, v); if (c) return c; } return null; };
let gemalt = 0; const male = async (items, S, w, h) => { gemalt++; const J = inv(S), data = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const c = farbeAn(items, ...apply(J, x + 0.5, y + 0.5)); if (c) { const o = (y * w + x) * 4; for (let k = 0; k < 3; k++) data[o + k] = parseInt(c.slice(1 + 2 * k, 3 + 2 * k), 16); data[o + 3] = 255; } } return { data, width: w, height: h }; };
const loese = (els, subs, o = {}, m = I) => flickeFarbe(els.map((el) => ({ el, frei: true })), { m, subs }, o.f || istAcryl, { male, ...o });
const an = (els, l, m = I) => [...els.map((e) => (l.tausch ? tausche(e, l.tausch) : e)), ...(l.neu || []).map((e) => ({ ...e, m: mul(m, e.m) }))];
const raster = (r, st = 2) => { const o = []; for (let y = -r; y <= r; y += st) for (let x = -r; x <= r; x += st) if (Math.hypot(x, y) < r) o.push([x + 0.13, y + 0.29]); return o; };
/** Zwei Farben, Grenze waagrecht durch die Mitte: ein großer Klecks, dessen Rand dort fast gerade ist */
const halb = (o) => guss([[0, 0, 0, 3000, BLAU], [0, 0, 1000, 1000, ROT]], o);

test('Radiertes wird geschlossen, wenn darunter Passendes liegt, und danach ist alles wie vorher', async () => {
  const heil = halb(), e = { ...heil, weg: [0, 0, 12, 60, 60, 5] }, l = await loese([e], kreis(24)); assert.ok(l[0].tausch); const [n] = an([e], l[0]);
  assert.deepEqual(n.weg, [60, 60, 5]); assert.equal(n.ops, e.ops); for (const [x, y] of raster(24)) assert.equal(farbeAn([n], x, y), farbeAn([heil], x, y));
  const nur = { ...heil, weg: [0, 0, 12] }, [m] = an([nur], (await loese([nur], kreis(24)))[0]); assert.ok(!('weg' in m)); assert.deepEqual(m, heil);
});
test('Weggenommener Fleck kommt nicht zurück: Die Farbe ringsum schließt sich', async () => {
  const e = guss([[0, 0, 0, 200, BLAU], [0, 0, 0, 10, GELB]], { weg: [0, 0, 13] }), l = await loese([e], kreis(24)); assert.ok(l[0].neu); const D = an([e], l[0]); for (const [x, y] of raster(24)) assert.equal(farbeAn(D, x, y), BLAU);
  assert.ok(l.at(-1).tausch, 'zurückholen bleibt die letzte Lösung');
});
test('Farbgrenzen laufen durch die Lücke weiter, ohne Papierspalt', async () => {
  const e = halb(); e.ops = [...e.ops, [4, 0, 0, 14]]; let grenze = 0; for (let y = -30; y < 30; y += 0.25) if (farbeAn([e], 40, y) === BLAU && farbeAn([e], 40, y + 0.25) === ROT) grenze = y; const l = await loese([e], kreis(30)), neu = l.find((x) => x.neu); assert.ok(neu);
  const D = an([e], neu); let falsch = 0, n = 0; for (const [x, y] of raster(29, 1)) { const c = farbeAn(D, x, y); assert.ok(c === BLAU || c === ROT, `Papier bei ${x}, ${y}`); n++; if (Math.abs(y - grenze) > 8 && c !== (y < grenze ? BLAU : ROT)) falsch++; } assert.ok(falsch < 0.03 * n, `${falsch} von ${n}`);
});
test('Zu knapp umfahren: Auch der Rest des Lochs schließt sich', async () => {
  const e = guss([[0, 0, 0, 200, BLAU], [4, 0, 0, 20]]), l = await loese([e], kreis(20, -6, 0)); assert.ok(l.some((x) => x.neu) && l.some((x) => x.tausch)); for (const q of l) { const D = an([e], q); for (const [x, y] of raster(30, 1)) assert.equal(farbeAn(D, x, y), BLAU, x + ', ' + y); }
});
test('Unversehrte Farbe bleibt, außer sie soll ersetzt werden', async () => {
  const e = guss([[0, 0, 0, 200, BLAU], [0, 0, 0, 12, GELB]]); assert.deepEqual(await loese([e], kreis(26)), []);
  const l = await loese([e], kreis(26), { ersetzen: true }), D = an([e], l[0]); for (const [x, y] of raster(24)) assert.equal(farbeAn(D, x, y), BLAU); assert.deepEqual(await loese([guss([[0, 300, 0, 30, ROT]])], kreis(26)), [], 'Farbe weit weg zählt nicht');
});
test('Gesperrtes wird nicht verändert, die Lücke trotzdem gefüllt', async () => {
  const e = { ...halb(), weg: [0, 0, 12] }, l = await flickeFarbe([{ el: e, frei: false }], { m: I, subs: kreis(24) }, istAcryl, { male }); assert.ok(l.length && l.every((x) => x.neu && !x.tausch));
});
test('Lage und Größe spielen keine Rolle, und das Ergebnis lässt sich speichern', async () => {
  const m = [0.02, 0.01, -0.01, 0.02, 700, -300], els = [{ ...guss([[0, 0, 0, 200, BLAU], [0, 0, 0, 10, GELB]], { weg: [0, 0, 13] }), m }], l = await loese(els, kreis(24), {}, m), D = an(els, l[0], m); for (const [x, y] of raster(23)) assert.equal(farbeAn(D, ...apply(m, x, y)), BLAU);
  const doc = newDoc(); doc.layers[0].items = D; const k = parse(stringify([doc]))[0].layers[0].items; assert.equal(k.length, D.length); for (const [x, y] of raster(23, 5)) assert.equal(farbeAn(k, ...apply(m, x, y)), BLAU);
});
test('Zweimal gefragt wird nur einmal gerechnet', async () => {
  const e = { ...halb(), weg: [0, 0, 12] }, subs = kreis(24), a = await loese([e], subs), n = gemalt, b = await loese([e], subs); assert.equal(a, b); assert.equal(gemalt, n);
});
test('Radierspuren von Aquarellfüllungen: Nur das Stück in der Lücke verschwindet', () => {
  const G = { drin: (x, y) => Math.hypot(x, y) < 20 }, e = { t: 'p', m: I, rad: [{ r: 6, p: [-80, 0, 80, 0] }, { r: 5, p: [0, 5] }, { r: 5, p: [0, 90] }] }, n = heile(e, I, G); assert.equal(n.rad.length, 3); const x = n.rad.slice(0, 2).map(({ p }) => p.filter((_, i) => !(i & 1)));
  assert.ok(x[0][0] === -80 && Math.max(...x[0]) < -17 && Math.max(...x[0]) > -23); assert.ok(x[1].at(-1) === 80 && Math.min(...x[1]) > 17 && Math.min(...x[1]) < 23); assert.deepEqual(n.rad[2].p, [0, 90]);
  assert.equal(heile({ t: 'p', m: I, rad: [{ r: 5, p: [0, 90] }] }, I, G).rad.length, 1);
});
test('Die Naht sucht den billigsten Weg', () => {
  const w = 21, h = 21, art = new Uint8Array(w * h), preis = new Float32Array(w * h).fill(1); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const d = Math.max(Math.abs(x - 10), Math.abs(y - 10)); art[y * w + x] = d < 3 ? 2 : d < 9 ? 1 : 0; if (d === 6 || d === 7) preis[y * w + x] = 0; }
  const M = naht(art, preis, w, h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const d = Math.max(Math.abs(x - 10), Math.abs(y - 10)); if (d === 6 && Math.abs(x - 10) === Math.abs(y - 10)) continue; /* an den Ecken gleich teuer */ if (d <= 6) assert.equal(M[y * w + x], 1); else if (d >= 7) assert.equal(M[y * w + x], 0); }
});
test('Aquarell: Der Flicken landet im Element selbst', async () => {
  const p = []; for (let i = 0; i <= 40; i++) p.push(-150 + i * 7.5, Math.sin(i) * 2, 0.6); const e = { id: 'w', t: 's', m: I, p, b: 'aqua', c: '#2a6fb0', s: 90, l: 1, g: 0, w: 0.5, n: 7, weg: [0, 0, 14] };
  const farbe = (r, g, b) => async (items, S, w, h) => { const J = inv(S), data = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const [u, v] = apply(J, x + 0.5, y + 0.5), o = (y * w + x) * 4; if (Math.abs(v) > 45 || Math.abs(u) > 150 || items[0].weg && Math.hypot(u, v) < 14) continue; const fremd = Math.hypot(u, v) < 14; data.set(fremd ? [200, 40, 40, 200] : [r, g, b, 200], o); } return { data, width: w, height: h }; };
  const l = await loese([e], kreis(28), { f: istWasser, male: farbe(40, 110, 176) }); const x = l.find((x) => { const n = tausche(e, x.tausch); return n.fl; }); assert.ok(x); const n = tausche(e, x.tausch); assert.ok(!n.weg && n.fl.length === 1 && n.p === e.p);
});
