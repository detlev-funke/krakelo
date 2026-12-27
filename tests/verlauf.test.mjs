// Verlauf: beliebig viele Schritte, gespeichert als Unterschiede in beide Richtungen
import test from 'node:test';
import assert from 'node:assert/strict';
import { Store, newDoc, reId } from '../js/model.js';
import { parse, stringify } from '../js/format.js';
import { fuerDatei, zweige } from '../js/verlauf.js';
import { uid } from '../js/geom.js';

const rng = (s) => () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296), I = [1, 0, 0, 1, 0, 0], F = ['#d23c32', '#2746b8', '#f7e017'], PNG = 'data:image/png;base64,iVBORw0KGgo=';
const bild = (S) => JSON.stringify({ p: S.doc.paper, a: S.layers.indexOf(S.layer), l: S.layers.map(({ id, ...l }) => l) }, (k, v) => (k === 'id' ? undefined : v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v));
const strich = (z) => ({ id: uid(), t: 's', m: [1, 0, 0, 1, z() * 90, z() * 90], p: Array.from({ length: 12 }, (_, i) => (i % 3 === 2 ? 0.5 : z() * 50)), b: 'feder', c: F[Math.floor(z() * 3)], s: 3, l: 'auto', g: 0.35 });
const neu = (z) => { const a = Math.floor(z() * 5); return a < 3 ? strich(z) : a === 3 ? { id: uid(), t: 'a', m: I.slice(), mi: 0.12, kr: 0.6, ops: [[0, 5, 5, 30, F[0]], [1, 0, 0, 4, 1, 12]] } : { id: uid(), t: 'p', m: I.slice(), subs: [{ c: [0, 0, 1, 1, 2, 2, 3, 3], z: true }], f: F[1], k: null, s: 0 }; };
/** Eine zufällige Änderung, wie sie die App macht */
function tu(S, z) {
  const alle = S.layers.flatMap((l) => (l.v && !l.lock ? l.items : [])), wahl = (n) => S.select(alle.filter(() => z() < n / alle.length).map((e) => e.id));
  switch (Math.floor(z() * 16)) {
    case 0: case 1: case 2: S.add([neu(z)]); break;
    case 3: { const p = strich(z); S.add([p, reId(p), { ...reId(p), m: [2, 0, 0, 2, 1, 1] }], 'Kopien'); break; }
    case 4: wahl(3); S.transformSel([1, 0, 0, 1, 3, 4]); break;
    case 5: wahl(2); S.removeSel(); break;
    case 6: wahl(4); S.group(); break;
    case 7: wahl(5); S.ungroup(); break;
    case 8: S.edit('Acryl', (e) => (e.t === 'a' ? { ...e, ops: [...e.ops, [1, z() * 9, z() * 9, 4, 1, 12]] } : e)); break;
    case 9: wahl(3); S.order(['top', 'bottom', 'up', 'down'][Math.floor(z() * 4)]); break;
    case 10: S.addLayer(); break;
    case 11: if (S.layers.length > 1) { wahl(3); S.moveToLayer(S.layers[0].id); } else S.duplicateLayer(S.layer.id); break;
    case 12: if (z() < 0.5) S.mergeDown(S.layer.id); else S.removeLayer(S.layers[0].id); break;
    case 13: S.setPaper({ c: F[Math.floor(z() * 3)] }); break;
    case 14: for (let i = 0; i < 4; i++) S.patchLayer(S.layer.id, { o: 0.5 + z() / 2 }, 'Deckkraft', 'o'); break;
    default: S.edit('Radieren', (e) => (e.t === 's' && z() < 0.2 ? { ...e, rad: [...(e.rad || []), { r: 2, p: [z(), 1] }] } : e.t === 's' && e.p.length > 6 && z() < 0.1 ? [{ ...e, id: uid(), p: e.p.slice(0, 6) }, { ...e, id: uid(), p: e.p.slice(6) }] : e));
  }
}
const laden = (S) => new Store(parse(stringify([{ ...S.doc, verlauf: S.verlauf.mit() }]))[0]);

test('Jeder von vielen Schritten ist wieder da, auch nach dem Speichern und in beide Richtungen', () => {
  for (const samen of [1, 2, 3, 4, 5, 6]) {
    const z = rng(samen); let S = new Store(newDoc()); const soll = [bild(S)];
    while (S.undoStack.length < 420) { const n = S.undoStack.length; tu(S, z); if (S.undoStack.length > n) soll.push(bild(S)); else soll[n] = bild(S); if (z() < 0.02) S.verlauf.packe(); if (z() < 0.005) S = laden(S); }
    assert.equal(S.verlauf.zahl, 420); assert.ok(S.verlauf.packe().length === 421 && S.undoStack.filter((e) => e.layers).length <= 100, 'alte Stände liegen nur gepackt da');
    for (const T of [S, laden(S)]) {
      for (let i = 419; i >= 0; i--) { assert.ok(T.undo()); assert.equal(bild(T), soll[i], `Samen ${samen}, zurück zu ${i}`); } assert.equal(T.undo(), null);
      const U = laden(T); for (let i = 1; i <= 420; i++) { assert.ok(U.redo()); assert.equal(bild(U), soll[i], `Samen ${samen}, vor zu ${i}`); }
      for (const i of [7, 400, 123, 420, 0, 211]) { U.gehe(i); assert.equal(U.undoStack.length, i); assert.equal(bild(U), soll[i]); }
    }
  }
});
test('Wer zurückgeht und weiterzeichnet, behält das Bisherige als andere Fassung', () => {
  const z = rng(9); let S = new Store(newDoc()); const A = []; for (let i = 0; i < 6; i++) { S.add([strich(z)], 'A' + i); A.push(bild(S)); }
  S.gehe(2); S.add([strich(z)], 'B'); const B = bild(S); S.undo(); S.add([strich(z)], 'C'); const C = bild(S); assert.equal(S.redoStack.length, 0); S = laden(S);
  assert.deepEqual(zweige(S.verlauf.bei(2)).map((q) => q.length), [4, 1]); S.andereFassung(2, 0); assert.equal(bild(S), A[5]); assert.equal(S.undoStack.length, 6); assert.deepEqual(zweige(S.verlauf.bei(2)).map((q) => q.length), [1, 1]);
  S.gehe(0); S.add([strich(z)], 'D'); S = laden(S); S.andereFassung(0, 0); assert.equal(bild(S), A[5], 'auch mit Fassungen an Fassungen'); S = laden(S); const z2 = zweige(S.verlauf.bei(2)).length; assert.equal(z2, 2);
  S.andereFassung(2, 0); const eins = bild(S); S.andereFassung(2, 1); const zwei = bild(S); assert.deepEqual([eins, zwei].sort(), [B, C].sort());
});
test('Die Ablage bekommt nur neue Schritte und stimmt nach jedem Speichern', () => {
  const z = rng(4), S = new Store(newDoc()), ort = new Map(); let geschrieben = 0;
  const sichern = () => { const v = S.verlauf.offen(); for (const [i, j] of v.neu) { ort.set(i, j); geschrieben++; } for (const i of [...ort.keys()]) if (i >= v.n) ort.delete(i); v.fertig(); assert.equal(ort.size, v.n); assert.deepEqual([...ort.entries()].sort(([a], [b]) => a - b).map(([, j]) => j), S.verlauf.mit().s); };
  for (let i = 0; i < 200; i++) { const a = z(); if (a < 0.6) S.add([strich(z)]); else if (a < 0.7) S.undo(); else if (a < 0.75) S.redo(); else if (a < 0.8) S.gehe(Math.floor(z() * S.verlauf.zahl)); else if (a < 0.85) { const i = Math.floor(z() * (S.undoStack.length + 1)); if (zweige(S.verlauf.bei(i)).length) S.andereFassung(i, 0); } else tu(S, z); if (z() < 0.4) sichern(); }
  sichern(); geschrieben = 0; S.add([strich(z)]); sichern(); assert.ok(geschrieben <= 2); const v = S.verlauf.offen(); assert.equal(v.neu.length, 0);
});
test('Einstellungen sind Schritte und überstehen das Laden', () => {
  let wert = 1; const E = { x: { hol: () => wert, setz: (v) => { wert = v; } } }; let S = new Store(newDoc()); S.einsteller = E; S.einstellung('X', 'x', 1); wert = 2; S.einstellung('X', 'x', 2); wert = 3;
  S = laden(S); S.einsteller = E; S.undo(); assert.equal(wert, 2); S = laden(S); S.einsteller = E; S.undo(); assert.equal(wert, 1); S = laden(S); S.einsteller = E; S.redo(); S.redo(); assert.equal(wert, 3);
});
test('Gelöschte Bilder bleiben, solange der Verlauf sie braucht', () => {
  const S = new Store(newDoc()); S.doc.assets.b = { src: PNG, w: 4, h: 4 }; S.add([{ id: 'i', t: 'i', m: I, a: 'b', w: 4, h: 4 }]); S.select(['i']); S.removeSel(); assert.deepEqual(Object.keys(parse(stringify([S.doc]))[0].assets), []);
  const T = laden(S); T.undo(); assert.equal(T.layer.items[0].a, 'b'); T.redo(); T.ohneVerlauf(); assert.deepEqual([T.undo(), T.doc.assets, T.verlauf.zahl], [null, {}, 0]);
});
test('Ein beschädigter oder fremder Verlauf lässt die Zeichnung heil', () => {
  const z = rng(2), S = new Store(newDoc()); for (let i = 0; i < 5; i++) S.add([strich(z)]); const j = JSON.parse(stringify([{ ...S.doc, verlauf: S.verlauf.mit() }])), soll = bild(S);
  const lies = (f) => { const k = structuredClone(j); f(k.docs[0].verlauf); return new Store(parse(JSON.stringify(k))[0]); };
  for (const f of [(v) => { v.s[5].v = null; }, (v) => { v.s[5].v.l = [[0, {}, [[0, [0], 0, 9e9]]]]; }, (v) => { v.s[5].v.l = [[9, {}, 0]]; }, (v) => { v.s[5].v.l = [[0, {}, 0], [0, {}, 0]]; }, (v) => { v.s[5].v.z = [1]; }, (v) => { v.s[5].v.l = [[0, {}, [[2, { t: 'x' }]]]]; }, (v) => { v.s[5].v.l = [[0, {}, [[1, [0, 0, 'constructor'], {}]]]]; }, (v) => { v.s[5] = 7; }]) {
    const T = lies(f); let kaputt = 0; T.addEventListener('kaputt', () => kaputt++); assert.equal(T.undo(), ''); assert.equal(kaputt, 1); assert.equal(bild(T), soll); assert.equal(T.undo(), null); T.add([strich(z)]); assert.ok(T.undo());
  }
  for (const v of [5, {}, { s: 3 }, { s: [], pos: 2 }, { s: [null], pos: -4 }]) { const k = structuredClone(j); k.docs[0].verlauf = v; assert.equal(new Store(parse(JSON.stringify(k))[0]).undoStack.length, 0); }
  assert.equal(fuerDatei({ json: stringify([S.doc]), verlauf: { pos: 5, s: S.verlauf.mit().s } })[0].verlauf.s.length, 6);
});
test('Ein Schritt kostet nur, was sich geändert hat', () => {
  const z = rng(3), S = new Store(newDoc()); S.add(Array.from({ length: 2000 }, () => strich(z))); for (let i = 0; i < 300; i++) S.add([strich(z)]);
  S.add([{ id: 'g', t: 'a', m: I, mi: 0.12, kr: 0.6, ops: [[0, 0, 0, 90, F[0]]] }]); for (let i = 0; i < 400; i++) S.edit('Ziehen', (e) => (e.t === 'a' ? { ...e, ops: [...e.ops, [1, i, i, 4, 1, 12]] } : e));
  S.select(S.layer.items.slice(0, 1000).map((e) => e.id)); const vor = S.undoStack.length; S.group(); S.ungroup(); S.order('top'); const t = performance.now(), { s } = S.verlauf.mit(); console.log('packen', Math.round(performance.now() - t), 'ms, Schritt', s[2].length, 'Acryl', s.at(-5).length, 'Gruppe', s[vor + 1].length, 'Lösen', s[vor + 2].length);
  assert.ok(s[2].length < 600 && s[vor - 2].length < 400 && s[vor + 1].length < 500 && s[vor + 2].length < 2e5 && s[vor + 3].length < 500);
});
