// Acrylguss: Die Verformungen müssen Flächen erhalten und sich genau umkehren lassen.
import test from 'node:test';
import assert from 'node:assert/strict';
import { acrylBox, acrylFarbe, acrylRoh, proben, zurueck, Handgriff, HOECHSTENS } from '../js/acryl.js';
import { acrylstoff, schicht, kodiert, hexToRgb } from '../js/color.js';
import { hitEl, eraseAt, localBox, sichtBox } from '../js/scene.js';
import { rundet } from '../js/rund.js';
import { baue, Sieb, kacheln, grobBox, JE } from '../js/spur.js';
import { BRUSHES } from '../js/brushes.js';
import { parse, stringify } from '../js/format.js';
import { rng } from '../js/geom.js';
import { bereit } from '../js/kern.js';
await bereit;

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
  assert.deepEqual([n.kr, lade({ ...a, kr: 0 }).kr, lade({ ...a, kr: 2.5 }).kr, lade({ ...a, kr: -3 }).kr], [0.6, 0, 2.5, 0], 'ältere Dateien bekommen die Voreinstellung');
  assert.deepEqual(lade(el([...GUSS, [0, 1, 1, -5, R], [0, 1, 1, 5, 'rot'], [7, 1], [1, 0, 0, 1], null, [2, null, 0, 3, 1]])).ops, GUSS); assert.equal(lade(el([[1, 0, 0, 1, 1, 5]])), undefined);
});

/** Zufälliger Guss aus allen Arten von Handgriffen */
const wild = (z, n) => Array.from({ length: n }, (_, i) => { const a = z(), x = z() * 300, y = z() * 300; return i % 9 === 4 ? (() => { const L = 1 + z() * 40, w = z() * 7; return [5, x, y, x + L * Math.cos(w), y + L * Math.sin(w), 0.5 + z() * 9, 0.5 + z() * 9, (z() - 0.5) * 0.6 * L, [R, G, B][i % 3]]; })() : !i || a < 0.25 ? [0, x, y, 5 + z() * 50, [R, G, B][i % 3]] : a < 0.8 ? [1, x, y, z() * 30 - 15, z() * 30 - 15, 4 + z() * 20] : a < 0.92 ? [2, x, y, 10 + z() * 40, z() * 8 - 4] : a < 0.96 ? [4, x, y, 3 + z() * 20] : [3, z() * 60 - 30, z() * 60 - 30, 150, 150, 150]; });
test('Je Kachel genügen die Handgriffe, die dort wirken: gleiche Farbe an jedem Punkt, viel weniger Arbeit', () => {
  const z = rng(11);
  for (let t = 0; t < 40; t++) {
    const ops = wild(z, 5 + Math.floor(z() * 200)), n = ops.length, l = baue(ops).z, k = 0.7 + z() * 2, w = Math.floor(400 * k), S = new Sieb(l, n, -50, -50, k, w, w), K = kacheln(l, n, -50, -50, k, [0, 0, w, w], 2e5).teile, g = grobBox(ops), a = acrylBox({ ops });
    assert.ok(a[0] >= g[0] - 0.01 && a[1] >= g[1] - 0.01 && a[2] <= g[2] + 0.01 && a[3] <= g[3] + 0.01, 'der grobe Rahmen enthält den Guss');
    for (let i = 0; i < 400; i++) {
      const x = z() * w, y = z() * w, X = x / k - 50, Y = y / k - 50, soll = zurueck(l, n, X, Y), s = S.bei(x, y); assert.equal(zurueck(s.z, s.n, X, Y), soll);
      const c = K.find((q) => x >= q.x && x < q.x + q.w && y >= q.y && y < q.y + q.h), m = c.l.length, o = new Float64Array(m * JE); for (let e = 0; e < m; e++) o.set(l.subarray(c.l[m - 1 - e] * JE, c.l[m - 1 - e] * JE + JE), e * JE); assert.equal(zurueck(o, m, X, Y), soll);
      if (soll >= 0) assert.ok(X > g[0] && X < g[2] && Y > g[1] && Y < g[3]);
    }
  }
  const viele = Array.from({ length: 800 }, (_, k) => (k % 4 ? [1, z() * 500 - 250, z() * 400 - 200, z() * 20 - 10, z() * 20 - 10, 14] : [0, z() * 300 - 150, z() * 300 - 150, 20, R])); assert.ok(kacheln(baue(viele).z, 800, -600, -400, 2, [0, 0, 2400, 1600]).arbeit < 2400 * 1600 * 800 * 0.55);
});
test('Der Rahmen zum Aussortieren enthält jedes Element ganz', () => {
  const z = rng(5);
  for (let t = 0; t < 400; t++) {
    const p = []; let x = 0, y = 0, a = z() * 6; for (let i = 0; i < 2 + z() * 60; i++) { a += (z() - 0.5) * 2.5; x += Math.cos(a) * z() * 20; y += Math.sin(a) * z() * 20; p.push(x, y, z()); }
    const b = BRUSHES[t % BRUSHES.length].id, e = { id: 's', t: 's', b, s: 1 + z() * 40, l: t % 5, g: z(), c: R, m: I, p, ...(b === 'aqua' && t % 2 ? { n: 1, w: z() } : {}) }, g = sichtBox(t % 3 ? e : { id: 'g', t: 'g', m: I, c: [e] }), l = localBox(e); assert.ok(l[0] >= g[0] && l[1] >= g[1] && l[2] <= g[2] && l[3] <= g[3], JSON.stringify([b, e.l, e.s, l, g]));
  }
});
test('Sechzehn Proben auf einmal treffen dieselben Farben wie einzeln verfolgt', () => {
  const z = rng(11), art = new Int32Array(16); let alle = 0, falsch = 0;
  for (let t = 0; t < 25; t++) { const ops = wild(z, 5 + Math.floor(z() * 120)), n = ops.length, l = baue(ops).z, h = 0.4 + z(); for (let i = 0; i < 1500; i++) { const X = z() * 300, Y = z() * 300; proben(l, n, X, Y, h, art); for (let q = 0; q < 16; q++) { alle++; if (art[q] !== zurueck(l, n, X + (((q & 3) + 0.5) / 4) * h, Y + (((q >> 2) + 0.5) / 4) * h)) falsch++; } } }
  assert.ok(falsch < alle * 0.002, `${falsch} von ${alle}`);
});
test('Aus Kacheln zusammengesetzt sieht der Guss aus wie am Stück', () => {
  const z = rng(3), ops = []; for (let i = 0; i < 12; i++) ops.push([0, z() * 160, z() * 160, 15 + z() * 25, [R, G, B][i % 3]]); for (let i = 0; i < 60; i++) ops.push([1, 20 + i * 2, 60 + 20 * Math.sin(i / 9), 4, 1, 12]);
  const lauf = (g) => { let r; do r = g.next(); while (!r.done); return r.value; }, k = 1.5, n = 240, ganz = lauf(acrylRoh(el(ops), [0, 0, 160, 160], k, 24)); assert.deepEqual([ganz.w, ganz.h], [n, n]); let anders = 0;
  for (let Y = 0; Y < n; Y += 80) for (let X = 0; X < n; X += 80) { const t = lauf(acrylRoh(el(ops), [X / k, Y / k, (X + 80) / k, (Y + 80) / k], k, 24)); for (let y = 0; y < 80; y++) for (let x = 0; x < 80; x++) { const a = (y * 80 + x) * 4, b = ((Y + y) * n + X + x) * 4; if ([0, 1, 2, 3].some((c) => Math.abs(t.o[a + c] - ganz.o[b + c]) > 12)) anders++; } }
  assert.ok(anders < n * n * 0.002, `${anders} Bildpunkte`);
});

// ---------- Kleinster Krümmungsradius ----------
const lauf = (g) => { let r; do r = g.next(); while (!r.done); return r.value; }, rund = (ops, kr, b, k) => lauf(acrylRoh({ ...el(ops), mi: 0, kr }, b, k)), gelb = (t, x, y) => t.o[(y * t.w + x) * 4] > 150;
test('Krümmungsradius: Kleinere Flecken verschwinden, größere bleiben, gerade Kanten bleiben stehen', () => {
  const k = 4, b = [-60, -60, 60, 60], zahl = (r, kr) => { const t = rund([[0, 0, 0, 50, B], [0, 0, 0, r, G]], kr, b, k); let n = 0; for (let j = 0; j < t.w * t.h; j++) if (t.o[j * 4] > 150 && t.o[j * 4 + 3] > 200 && t.o[j * 4 + 2] < 150) n++; return n / k / k; };
  for (const kr of [1.5, 3]) { assert.ok(rundet({ kr }, k)); assert.equal(zahl(kr * 0.9, kr), 0, `Fleck kleiner als ${kr}`); const n = zahl(kr * 1.5, kr); assert.ok(n > Math.PI * kr * kr, `Fleck größer als ${kr}: ${n}`); fast(zahl(kr * 5, kr), Math.PI * 25 * kr * kr, 0.06, 'große Fläche'); }
  assert.ok(zahl(1.2, 0) > 3, 'Mit 0 bleibt auch Kleines stehen');
});
test('Krümmungsradius: Ein dünner Faden zerfällt nicht in Striche', () => {
  // Ein flacher Spalt aus Gelb zwischen zwei blauen Kreisen, zur Mitte hin immer dünner
  const ops = [[0, 0, 0, 90, G], [0, -34, 0, 30, B], [0, 34, 0, 30, B], ...Array.from({ length: 14 }, (_, i) => [1, 0, -26 + i * 4, 0, 5, 9])], t = rund(ops, 0.6, [-40, -60, 40, 60], 5); let teile = 0; const da = new Uint8Array(t.w * t.h), geh = [];
  for (let j = 0; j < da.length; j++) { if (da[j] || !gelb(t, j % t.w, (j / t.w) | 0)) continue; let n = 0; geh.push(j); da[j] = 1; while (geh.length) { const q = geh.pop(), x = q % t.w, y = (q / t.w) | 0; n++; for (let v = y - 1; v <= y + 1; v++) for (let u = x - 1; u <= x + 1; u++) if (u >= 0 && v >= 0 && u < t.w && v < t.h && !da[v * t.w + u] && gelb(t, u, v)) { da[v * t.w + u] = 1; geh.push(v * t.w + u); } } if (n < 60) teile++; }
  assert.equal(teile, 0, `${teile} Krümel`);
});
test('Krümmungsradius: Kacheln ergeben dasselbe Bild wie am Stück, zwischen den Farben steht kein Papier', () => {
  const z = rng(3), ops = [[0, 80, 80, 140, R]]; for (let i = 0; i < 12; i++) ops.push([0, z() * 160, z() * 160, 15 + z() * 25, [R, G, B][i % 3]]); for (let i = 0; i < 60; i++) ops.push([1, 20 + i * 2, 60 + 20 * Math.sin(i / 9), 4, 1, 12]);
  for (const [k, kr] of [[1.5, 1.2], [6, 0.6]]) {
    const n = 240, s = n / k, ganz = rund(ops, kr, [0, 0, s, s], k); let anders = 0, leer = 0; for (let j = 3; j < ganz.o.length; j += 4) if (ganz.o[j] < 250) leer++; assert.equal(leer, 0);
    for (let Y = 0; Y < n; Y += 80) for (let X = 0; X < n; X += 80) { const t = rund(ops, kr, [X / k, Y / k, (X + 80) / k, (Y + 80) / k], k); for (let y = 0; y < 80; y++) for (let x = 0; x < 80; x++) { const a = (y * 80 + x) * 4, b = ((Y + y) * n + X + x) * 4; if ([0, 1, 2, 3].some((c) => Math.abs(t.o[a + c] - ganz.o[b + c]) > 12)) anders++; } }
    assert.ok(anders < n * n * 0.002, `${anders} Bildpunkte bei ${k}`);
  }
});
test('Krümmungsradius: Stark vergrößert bleibt die Rechenzeit klein', () => {
  const z = rng(9), ops = []; for (let i = 0; i < 24; i++) ops.push([0, z() * 300, z() * 300, 20 + z() * 35, [R, G, B][i % 3]]); for (let i = 0; i < 700; i++) ops.push([1, z() * 300, z() * 300, z() * 12 - 6, z() * 12 - 6, 12]);
  const zeit = (k) => { const t = performance.now(), s = 300 / k; rund(ops, 0.6, [150, 150, 150 + s, 150 + s], k); return performance.now() - t; }; zeit(3); const nah = zeit(3), tief = zeit(200); assert.ok(tief < nah * 1.5 + 100, `${tief} statt ${nah} ms`);
});

test('Ein spitz zulaufender Spalt endet auch klein gezeigt an einem Stück und zerfällt nicht zu Punkten', () => {
  const k = 0.15, L = 150 / k, zahl = [];
  for (const w of [0.02, 0.05, 0.08, 0.12, 0.75, 1.52]) {
    const c = Math.cos(w), s = Math.sin(w), ops = [[0, 0, 0, 140 / k, '#d23c32']]; for (let i = 0; i <= 360; i++) ops.push([4, (c * (i / 2 - 90)) / k, (s * (i / 2 - 90)) / k, (4 * (1 - i / 360)) / k]);
    const it = acrylRoh({ t: 'a', m: [1, 0, 0, 1, 0, 0], mi: 0, kr: 0, ops }, [-L, -L, L, L], k); let r; do r = it.next(); while (!r.done);
    // Zusammenhängende Papierstücke zählen: ringsum eins und der Spalt
    const { o, w: B, h: H } = r.value, da = new Uint8Array(B * H), frei = (x, y) => x >= 0 && y >= 0 && x < B && y < H && !da[y * B + x] && o[(y * B + x) * 4 + 3] < 128; let n = 0;
    for (let i = 0; i < B * H; i++) { if (!frei(i % B, (i / B) | 0)) continue; n++; da[i] = 1; const l = [i]; while (l.length) { const j = l.pop(), x = j % B, y = (j / B) | 0; for (let v = y - 1; v <= y + 1; v++) for (let u = x - 1; u <= x + 1; u++) if (frei(u, v)) { da[v * B + u] = 1; l.push(v * B + u); } } }
    zahl.push(n);
  }
  assert.deepEqual(zahl, [2, 2, 2, 2, 2, 2]);
});

test('Vermengt passen Kacheln ohne Naht zusammen, auch wo der Übergang weiter reicht als die Kachel breit ist', () => {
  const z = rng(3), ops = []; for (let i = 0; i < 12; i++) ops.push([0, z() * 160, z() * 160, 15 + z() * 25, [R, G, B][i % 3]]); for (let i = 0; i < 40; i++) ops.push([1, 20 + i * 3, 60 + 20 * Math.sin(i / 9), 5, 1, 12]);
  const k = 1.5, n = 240, bild = (mi, kr, b) => { const g = acrylRoh({ ...el(ops), mi, kr }, b, k, 24); let r; do r = g.next(); while (!r.done); return r.value; };
  for (const [mi, kr] of [[0.2, 0], [0.45, 2], [0.7, 0], [1, 2]]) {
    const ganz = bild(mi, kr, [0, 0, 160, 160]), hart = bild(0.12, kr, [0, 0, 160, 160]); let max = 0, weich = 0;
    for (let Y = 0; Y < n; Y += 80) for (let X = 0; X < n; X += 80) { const t = bild(mi, kr, [X / k, Y / k, (X + 80) / k, (Y + 80) / k]); for (let y = 0; y < 80; y++) for (let x = 0; x < 80; x++) for (let c = 0; c < 4; c++) max = Math.max(max, Math.abs(t.o[(y * 80 + x) * 4 + c] - ganz.o[((Y + y) * n + X + x) * 4 + c])); }
    for (let i = 0; i < n * n; i++) { assert.equal(ganz.o[i * 4 + 3], hart.o[i * 4 + 3], 'Der Umriss bleibt'); if (Math.abs(ganz.o[i * 4] - hart.o[i * 4]) > 12) weich++; }
    assert.ok(max <= 4, `mi ${mi}: Naht mit ${max} Stufen`); assert.ok(weich > 500, `mi ${mi}: vermengt`);
  }
});
