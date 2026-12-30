// Exakte Formen, Maßstab und Bemaßung
import test from 'node:test';
import assert from 'node:assert/strict';
import { formPunkte, einrasten, bewegt } from '../js/form.js';
import { massVon, massMatrix, alsForm, strecken, massBox, laenge, lies, blatt, wirklich, grad, MM, setzeMass, ortVon, setzeOrt } from '../js/mass.js';
import { strokeGeo, kernBox, localBox, eraseAt, hitEl } from '../js/scene.js';
import { rotation, scaling, translate, mul, apply } from '../js/geom.js';
import { Store, newDoc } from '../js/model.js';
import { stringify, parse } from '../js/format.js';
import { punkte, ziele, fang, linien, eigene } from '../js/flucht.js';
import { toSVG } from '../js/export.js';
import { planDruck } from '../js/druck.js';

let nr = 0; const form = (fo, x0, y0, x1, y1, mehr) => ({ id: 'f' + nr++, t: 's', m: [1, 0, 0, 1, 0, 0], p: formPunkte(fo, x0, y0, x1, y1), b: 'fine', c: '#1f2a6b', s: 4, l: 0, g: 0, fo, ...mehr });
const nah = (a, b, t = 1e-6) => assert.ok(Math.abs(a - b) < t, `${a} statt ${b}`), G = Math.PI / 180, mit = (...items) => { const d = newDoc(); d.layers[0].items = items; return d; };

test('Einrasten: senkrecht und waagerecht fangen weit, sonst gilt jede 5°-Stufe', () => {
  assert.deepEqual(einrasten(100, 9), [100, 0]); assert.deepEqual(einrasten(-7, -80), [0, -80]); const [x, y] = einrasten(100, 100 * Math.tan(33.4 * G)); nah(Math.atan2(y, x) / G, 35);
  for (let g = 0; g < 360; g += 1.7) { const [u, v] = einrasten(50 * Math.cos(g * G), 50 * Math.sin(g * G)), w = Math.atan2(v, u) / G; nah(w / 5, Math.round(w / 5)); assert.ok(Math.abs(((w - g + 540) % 360) - 180) <= 7.6, `${g} → ${w}`); }
});
test('Formen sind exakt und bleiben es in jeder Größe', () => {
  assert.deepEqual([...kernBox(form('rect', 10, 40, -30, 0))], [-30, 0, 10, 40]); const o = form('oval', 0, 0, 200, 80), { curves: c } = strokeGeo(o); assert.equal(c.length, 32); kernBox(o).forEach((v, i) => nah(v, [0, 0, 200, 80][i]));
  for (let i = 0; i < 32; i += 8) for (const t of [0, 0.2, 0.5, 0.7]) { const u = 1 - t, B = [u ** 3, 3 * u * u * t, 3 * u * t * t, t ** 3], q = [0, 1].map((k) => B.reduce((s, b, j) => s + b * c[i + j * 2 + k], 0)); nah(((q[0] - 100) / 100) ** 2 + ((q[1] - 40) / 40) ** 2, 1, 6e-4); }
});
test('Eine einzelne Form ändert ihre Maße, nicht ihre Strichstärke', () => {
  for (const fo of ['linie', 'rect', 'oval']) {
    const e = form(fo, 0, 0, 100, 50, { m: mul(translate(5, 7), scaling(2)) }), b = bewegt(e, scaling(3, 0.5)); nah(Math.hypot(b.m[0], b.m[1]), 2); nah(Math.hypot(b.m[2], b.m[3]), 2); assert.equal(b.s, 4);
    const a = [0, 1, 2, 3].map((i) => b.m[i]), k = kernBox(b), [x, y] = apply(b.m, k[0], k[1]), [X, Y] = apply(b.m, k[2], k[3]); assert.ok(a.every(Number.isFinite)); nah(x, 15); nah(y, 3.5); nah(X, 615); nah(Y, 53.5);
    const d = bewegt(e, rotation(0.3)); assert.equal(d.p, e.p, 'Drehen lässt die Punkte unberührt');
  }
  const S = new Store(mit(form('rect', 0, 0, 10, 10), form('rect', 20, 0, 30, 10))); S.select(S.layer.items.map((e) => e.id)); S.transformSel(scaling(2)); assert.deepEqual(S.layer.items[0].m.slice(0, 4), [2, 0, 0, 2], 'mehrere zusammen: Gesamtskalierung samt Strichstärke');
});
test('Maßstab, Einheiten und Eingaben', () => {
  const p = { ms: 50, me: 'm' }, cm = { ms: 50, me: 'cm' }; nah(wirklich(blatt(4.2, p), p), 4.2); assert.equal(laenge(blatt(4.2, p), p), '4,20\u00a0m'); assert.equal(laenge(blatt(4.2, p), cm), '420\u00a0cm'); assert.equal(laenge(96, { ms: 1, me: 'mm' }), '25\u00a0mm');
  nah(lies('4,2', p), blatt(4.2, p)); nah(lies(' 420 cm', p), blatt(4.2, p)); nah(lies('4.2m', cm), blatt(4.2, p)); for (const t of ['', 'x', '4,2,1', '-3', '3 km']) assert.ok(Number.isNaN(lies(t, p)), t);
  nah(grad(Math.PI, true), 0); nah(grad(-Math.PI / 2, true), 90); nah(grad(1.5 * Math.PI), -90);
});
test('Breite, Höhe, Länge und Winkel lassen sich genau setzen, auch gedreht', () => {
  const S = new Store(mit(form('rect', 0, 0, 100, 60, { m: rotation(0.5, 20, 9) }))); S.select([S.layer.items[0].id]); const m = () => massVon(S.selected());
  assert.ok(setzeMass(S, { w: 250 })); nah(m().w, 250); nah(m().h, 60); nah(m().winkel, 0.5); setzeMass(S, { h: 30 }, true); nah(m().h, 30); nah(m().w, 125); const mitte = m().mitte; setzeMass(S, { winkel: Math.PI / 6 }); nah(m().winkel, Math.PI / 6); m().mitte.forEach((v, i) => nah(v, mitte[i])); assert.equal(S.undoStack.length, 3); S.undo(); nah(m().winkel, 0.5);
  const L = new Store(mit(form('linie', 10, 10, 10, 70))); L.select([L.layer.items[0].id]); setzeMass(L, { w: 200 }); const l = massVon(L.selected()); nah(l.w, 200); assert.deepEqual(l.von, [10, 10]); nah(grad(l.winkel, true), 90); assert.equal(massMatrix(l, { w: 0 }), null);
  const V = new Store(mit(form('rect', 0, 0, 10, 10), form('rect', 90, 0, 100, 40))); V.select(V.layer.items.map((e) => e.id)); assert.equal(massVon(V.selected()).winkel, null); setzeMass(V, { w: 300 }); nah(massVon(V.selected()).w, 300); nah(massVon(V.selected()).h, 40);
});
test('Absolute Position: Ecke der Auswahl zum Nullpunkt, auch negativ, gedreht und für mehrere Elemente', () => {
  const S = new Store(mit(form('rect', 10, 20, 60, 50), form('oval', -30, -10, 30, 10, { m: rotation(0.7, 0, 0) }))), [r, o] = S.layer.items, ort = () => ortVon(S.selected(), S.doc.paper); S.select([r.id]); assert.deepEqual(ort(), [10, 20]); setzeOrt(S, { x: -5 }); assert.deepEqual(ort(), [-5, 20]); setzeOrt(S, { y: 0 }); assert.deepEqual(ort(), [-5, 0]);
  S.setPaper({ nx: -5, ny: -40 }); assert.deepEqual(ort(), [0, 40]); setzeOrt(S, { x: 100, y: 100 }); S.setPaper({ nx: 0, ny: 0 }); assert.deepEqual(ort(), [95, 60]); S.select([o.id]); nah(ort()[0], -Math.hypot(30 * Math.cos(0.7), 10 * Math.sin(0.7)), 0.02); S.select([r.id, o.id]); nah(ort()[1], -Math.hypot(30 * Math.sin(0.7), 10 * Math.cos(0.7)), 0.02); setzeOrt(S, { x: 0 }); nah(ort()[0], 0);
  const p = { ms: 50, me: 'm' }; nah(lies('-1,5', p, true), -blatt(1.5, p)); nah(lies('− 150 cm', p, true), -blatt(1.5, p)); assert.ok(Number.isNaN(lies('-1,5', p))); const d = mit(); d.paper = { ...d.paper, nx: 12, ny: -7 }; const f = parse(stringify([d]))[0].paper; assert.deepEqual([f.nx, f.ny], [12, -7]);
});
test('Fluchten: Ecken, Kanten und Mitten, mit Hilfslinie durch alle, die fluchten', () => {
  assert.deepEqual(punkte(form('rect', 0, 0, 100, 60)), [[0, 0], [100, 0], [100, 60], [0, 60], [50, 30]]); assert.deepEqual(punkte(form('linie', 0, 0, 40, 20)), [[0, 0], [40, 20], [20, 10]]); punkte(form('oval', 0, 0, 100, 60)).forEach((p, i) => p.forEach((v, k) => nah(v, [[0, 30], [100, 30], [50, 0], [50, 60], [50, 30]][i][k]))); assert.equal(punkte({ ...form('rect', 0, 0, 9, 9), fo: undefined, l: 2 }).length, 0, 'Gekritzel hat keine Fluchten');
  const a = form('rect', 0, 0, 100, 60), b = form('rect', 200, 0, 260, 90), L = mit(a, b).layers, Z = ziele(L, [-500, -500, 500, 500]); assert.equal(Z.length, 10); assert.equal(ziele(L, [-500, -500, 500, 500], new Set([a.id])).length, 5); assert.equal(ziele(L, [150, -10, 500, 500]).length, 5, 'nur Sichtbares');
  assert.equal(fang(Z, 0, [96, 203], 5), -3); assert.equal(fang(Z, 0, [96], 3), null); assert.equal(fang(Z, 1, [62], 5), -2); const l = linien(Z, [[300, 0], [300, 77]], 1e-6); assert.deepEqual(l, [[1, 0, 0, 300]]); assert.equal(eigene([a, b]).length, 5); assert.deepEqual(eigene([a, b])[4], [130, 45]);
});
test('Von Hand gezeichnete und erkannte Formen werden beim Messen exakt', () => {
  const zug = (P) => { const p = []; for (let i = 0; i + 1 < P.length; i++) for (let k = 0; k < 24; k++) p.push(P[i][0] + ((P[i + 1][0] - P[i][0]) * k) / 24, P[i][1] + ((P[i + 1][1] - P[i][1]) * k) / 24, 0.5); p.push(...P.at(-1), 0.5); return p; }, el = (p) => ({ id: 'h' + nr++, t: 's', m: rotation(0.2), p, b: 'fine', c: '#000000', s: 3, l: 5, g: 0.3 });
  for (const P of [[[0, 0], [160, 0], [160, 90], [0, 90], [0, 0]], [[0, 0], [0, 90], [160, 90], [160, 0], [0, 0]]]) { const r = alsForm(el(zug(P))); assert.equal(r.fo, 'rect'); const m = massVon([r]); nah(m.w, 160, 4); nah(m.h, 90, 4); assert.ok(Math.abs(grad(m.winkel) - 0.2 / G) < 2); assert.ok(m.mitte.every((v, i) => Math.abs(v - apply(rotation(0.2), 80, 45)[i]) < 4)); }
  const kreis = Array.from({ length: 60 }, (_, i) => [70 * Math.cos(2 + i / 9.4), 40 * Math.sin(2 + i / 9.4)]), e = el(zug(kreis)), o = alsForm(e); assert.equal(o.fo, 'oval'); const m = massVon([o]); nah(m.w, 140, 5); nah(m.h, 80, 5); kernBox(o); assert.equal(alsForm({ ...e, l: 2 }), null);
});
test('Bemaßung: Linie eine, Rechteck zwei Maßlinien außen, Kreis ein Durchmesser, auch in Gruppen', () => {
  const [a, b] = strecken([form('rect', 0, 0, 100, 60, { bm: 10 })]); nah(a.l, 100); assert.deepEqual(a.n.map((v) => v + 0), [0, -1]); nah(b.l, 60); assert.deepEqual(b.n.map((v) => v + 0), [-1, 0]); const k = strecken([form('oval', 0, 0, 50, 50, { bm: 10 })]); assert.equal(k.length, 1); assert.ok(k[0].kreis); assert.equal(strecken([form('rect', 0, 0, 9, 9)]).length, 0);
  const g = strecken([{ id: 'g', t: 'g', m: scaling(2), c: [form('linie', 0, 0, 30, 40, { bm: 10 })] }]); nah(g[0].l, 100); assert.equal(g[0].id, 'g');
  const d = mit(form('rect', 0, 0, 378, 189, { bm: 13 })); d.paper = { ...d.paper, ms: 50, me: 'm' }; const s = toSVG(d); assert.match(s, /data-ebene="Bemaßung"/); assert.match(s, />5,00\u00a0m</); assert.match(s, />2,50\u00a0m</); assert.ok(!/NaN|undefined/.test(s)); d.paper = { ...d.paper, me: 'mm', mo: true }; const o = toSVG(d); assert.match(o, />5001</); assert.match(o, />2500</); assert.ok(!/mm</.test(o), 'ohne Einheit'); assert.ok(massBox(d.layers)[1] < -13); assert.ok(!/Bemaßung/.test(toSVG(mit(form('rect', 0, 0, 9, 9)))));
});
test('Datei und Verlauf behalten Form, Bemaßung und Maßstab, Fremdes wird geprüft', () => {
  const S = new Store(mit(form('oval', 0, 0, 80, 40))); S.edit('Bemaßung', (e) => ({ ...e, bm: 12 })); S.setPaper({ ms: 20, me: 'cm', mo: true }); const d = parse(stringify([{ ...S.doc, verlauf: S.verlauf.mit() }]))[0]; assert.deepEqual([d.paper.ms, d.paper.me, d.paper.mo], [20, 'cm', true]); const e = d.layers[0].items[0]; assert.deepEqual([e.fo, e.bm], ['oval', 12]);
  const T = new Store(d); T.undo(); assert.equal(T.doc.paper.ms, undefined); T.undo(); assert.equal(T.layer.items[0].bm, undefined); T.redo(); T.redo(); assert.deepEqual([T.doc.paper.ms, T.layer.items[0].bm, T.layer.items[0].fo], [20, 12, 'oval']);
  const roh = JSON.parse(stringify([mit(form('rect', 0, 0, 9, 9))])); Object.assign(roh.docs[0].layers[0].items[0], { fo: 'oval', bm: 'x' }); Object.assign(roh.docs[0].paper, { ms: -4, me: 'km', mo: 'ja' }); const f = parse(JSON.stringify(roh))[0]; assert.deepEqual([f.layers[0].items[0].fo, f.layers[0].items[0].bm, f.paper.ms, f.paper.me, f.paper.mo], [undefined, undefined, undefined, undefined, undefined]);
});
test('Zerschnittene Formen sind gewöhnliche Striche und liegen genau, wo die Form lag', () => {
  for (const fo of ['rect', 'oval']) { const e = form(fo, 0, 0, 100, 100, { bm: 9 }), r = eraseAt(e, 50, 0, 8); assert.ok(r.length >= 1 && r !== e); for (const q of r) { assert.equal(q.fo, undefined); assert.equal(q.bm, undefined); const b = kernBox(q); assert.ok(b[0] > -0.1 && b[2] < 100.1 && b[3] < 100.1); } assert.ok(r.some((q) => hitEl(q, 100, 50, 1))); assert.ok(!r.some((q) => hitEl(q, 50, 0, 1))); assert.ok(hitEl(e, 0, 50, 1) && !hitEl(e, 50, 50, 1)); localBox(e); }
});
test('Maßstabsgetreuer Druck: Ein Meter bei 1 : 100 wird ein Zentimeter', () => {
  const d = mit(form('rect', 0, 0, blatt(5, { ms: 100 }), blatt(4, { ms: 100 }))), p = planDruck(d.layers, { wahr: true, dpi: 254 }); nah((5 / (MM * 100)) * 1000 * p.S[0], 500, 1); assert.ok(p.cm[0] > 5 && p.cm[0] < 5.6); assert.equal(p.fehler, '');
});
