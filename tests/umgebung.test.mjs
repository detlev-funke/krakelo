// Inhaltsbasiertes Füllen ohne Browser: Muster, Linien und Flächen ringsum setzen sich in der Lücke fort. Verglichen wird mit dem heilen Bild.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ergaenze } from '../js/umgebung.js';
import { strokeGeo } from '../js/scene.js';
import { sample } from '../js/vectorize.js';
import { mul, inv, apply, scaleOf, segDist } from '../js/geom.js';
import { parse, stringify, MOTIVTEILE } from '../js/format.js';
import { newDoc, leaves } from '../js/model.js';

const I = [1, 0, 0, 1, 0, 0], ROT = '#d23c32', BLAU = '#3a78c8', GELB = '#f6cf2d', GRUEN = '#5fa83b', TINTE = '#1f2a6b';
let nr = 0; const zufall = (a) => () => { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296; };
const strich = (q, o) => ({ id: 'q' + nr++, t: 's', m: I, p: q.flatMap(([x, y, p = 0.5]) => [x, y, p]), b: 'fine', c: TINTE, s: 3, l: 1, g: 0, ...o }), kurve = (f, o, n = 80) => strich(Array.from({ length: n + 1 }, (_, i) => f(i / n)), o);
const eck = (p) => { const c = p[0].slice(); for (let i = 1; i <= p.length; i++) { const [a, b] = p[i - 1], [x, y] = p[i % p.length]; c.push(a + (x - a) / 3, b + (y - b) / 3, x - (x - a) / 3, y - (y - b) / 3, x, y); } return { c, z: true }; };
const flaeche = (p, f, o) => ({ id: 'q' + nr++, t: 'p', m: I, subs: [eck(p)], f, k: null, s: 0, ...o }), kasten = (x, y, X, Y, f, o) => flaeche([[x, y], [X, y], [X, Y], [x, Y]], f, o);
const rund = (r, x = 0, y = 0, n = 40) => Array.from({ length: n }, (_, i) => { const a = (i / n) * 2 * Math.PI; return [x + Math.cos(a) * r, y + Math.sin(a) * r]; }), punkt = (x, y, r, f = ROT) => ({ ...flaeche(rund(r, 0, 0, 16), f), m: [1, 0, 0, 1, x, y] });
const loch = (r, x = 0, y = 0) => [eck(rund(r, x, y))], R = 50, drin = (x, y, r = R) => Math.hypot(x, y) < r;
/** Striche an der Lücke wirklich durchtrennen */
const trenne = (items, r = R) => items.flatMap((e) => { if (e.t !== 's') return [e]; const o = []; let q = []; for (let i = 0; i < e.p.length; i += 3) { const n = i ? 12 : 1; for (let k = 1; k <= n; k++) { const v = [0, 1, 2].map((c) => (i ? e.p[i - 3 + c] + ((e.p[i + c] - e.p[i - 3 + c]) * k) / n : e.p[c])); if (drin(v[0], v[1], r)) { if (q.length > 1) o.push(q); q = []; } else q.push(v); } } if (q.length > 1) o.push(q); return o.map((v) => strich(v, { b: e.b, c: e.c, s: e.s, l: e.l, g: e.g })); });
const radiert = (items, r = R - 4) => items.map((e) => ({ ...e, rad: [{ r, p: apply(inv(e.m), 0, 0) }] }));
/** Einfacher Rasterer: je Bildpunkt 2 × 2 Proben, Striche als Kapseln, Flächen gerade/ungerade, Radierspuren als Kreise */
function male(items, S, w, h, papier) {
  const N = 2, data = new Uint8ClampedArray(w * h * 4), f = new Float32Array(w * h * N * N * 4); if (papier) f.fill(1);
  const gib = (e, S) => {
    const M = mul(S, e.m), k = scaleOf(M); if (e.t === 'g') { for (const c of e.c) gib(c, M); return; } if (e.t !== 's' && e.t !== 'p') return;
    const zuege = e.t === 's' ? [strokeGeo(e)].map((g) => { const q = sample(g, 0.3 / k, null, 4)[0], o = []; for (let i = 0; i < q.length; i += 3) o.push(...apply(M, q[i], q[i + 1])); return o; }) : e.subs.map(({ c }) => { const o = [...apply(M, c[0], c[1])]; for (let i = 2; i + 5 < c.length; i += 6) for (let t = 1; t <= 6; t++) { const v = t / 6, u = 1 - v, a = u * u * u, b = 3 * u * u * v, d = 3 * u * v * v, g = v * v * v; o.push(...apply(M, a * c[i - 2] + b * c[i] + d * c[i + 2] + g * c[i + 4], a * c[i - 1] + b * c[i + 1] + d * c[i + 3] + g * c[i + 5])); } return o; });
    const c = e.c || e.f, farbe = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255), o = e.o ?? 1, rad = (e.rad || []).map(({ r, p }) => [...apply(M, p[0], p[1]), r * k]);
    const setze = (i, j) => { const x = (i + 0.5) / N, y = (j + 0.5) / N; if (rad.some(([a, b, r]) => Math.hypot(x - a, y - b) < r)) return; const z = (j * w * N + i) * 4; for (let q = 0; q < 3; q++) f[z + q] = f[z + q] * (1 - o) + farbe[q] * o; f[z + 3] = f[z + 3] * (1 - o) + o; };
    const spanne = (a, b, m) => [Math.max(0, Math.ceil(a * N - 0.5)), Math.min(m * N - 1, Math.floor(b * N - 0.5))];
    if (e.t === 's') { const r = (e.s * k) / 2, da = new Set(); for (const q of zuege) for (let i = 2; i < q.length; i += 2) { const [a, b, x, y] = [q[i - 2], q[i - 1], q[i], q[i + 1]], [i0, i1] = spanne(Math.min(a, x) - r, Math.max(a, x) + r, w), [j0, j1] = spanne(Math.min(b, y) - r, Math.max(b, y) + r, h); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const n = j * w * N + i; if (!da.has(n) && segDist((i + 0.5) / N, (j + 0.5) / N, a, b, x, y) <= r) { da.add(n); setze(i, j); } } } return; }
    for (let j = 0; j < h * N; j++) { const y = (j + 0.5) / N, s = []; for (const q of zuege) for (let i = 0, l = q.length - 2; i < q.length; l = i, i += 2) if (q[i + 1] > y !== q[l + 1] > y) s.push(q[i] + ((q[l] - q[i]) * (y - q[i + 1])) / (q[l + 1] - q[i + 1])); s.sort((a, b) => a - b); for (let i = 0; i + 1 < s.length; i += 2) { const [a, b] = spanne(s[i], s[i + 1], w); for (let x = a; x <= b; x++) setze(x, j); } }
  };
  for (const e of items) gib(e, S);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let r = 0, g = 0, b = 0, a = 0; for (let v = 0; v < N; v++) for (let u = 0; u < N; u++) { const z = ((y * N + v) * w * N + x * N + u) * 4; r += f[z]; g += f[z + 1]; b += f[z + 2]; a += f[z + 3]; } data.set(a ? [(r / a) * 255, (g / a) * 255, (b / a) * 255, (a / N / N) * 255] : [0, 0, 0, 0], (y * w + x) * 4); }
  return { data, width: w, height: h };
}
const alle = (r) => [...r.teile, ...r.ganz], blaetter = (r) => alle(r).flatMap((e) => [...leaves(e)].map(([b]) => b));
/** Was für jedes Ergebnis gilt: nur Vektoren, eigene Kennungen, endliche Zahlen, und Speichern und Laden ändert nichts */
function pruefe(r, items) {
  assert.ok(!r.leer, r.leer); assert.ok(alle(r).length > 0); assert.ok(blaetter(r).every((e) => ['s', 'p', 'f', 't'].includes(e.t)), 'nur Vektorelemente'); assert.ok(blaetter(r).length <= MOTIVTEILE);
  const ids = [...items, ...alle(r)].map((e) => e.id); assert.equal(new Set(ids).size, ids.length, 'jede Kennung nur einmal'); assert.ok(!/null|NaN/.test(JSON.stringify(alle(r).map(({ k, f, ...e }) => e))));
  const d = newDoc(); d.layers[0].items = alle(r); const ohne = (e) => JSON.parse(JSON.stringify(e, (k, v) => (k === 'id' ? undefined : v))), zurueck = parse(stringify([d]))[0].layers[0].items; assert.deepEqual(ohne(zurueck), ohne(alle(r)), 'übersteht Speichern und Laden');
}
/** Größter mittlerer Farbabstand (0–1) zum heilen Bild auf Kacheln von 4 × 4 Punkten in und um die Lücke. Beschnitten wird wie in der App */
function abstand(heil, items, r, m = I, rand = 12) {
  const w = 2 * (R + rand), S = [1, 0, 0, 1, w / 2, w / 2], W = mul(S, inv(m)), clip = (a, b) => { for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) if (!drin(x + 0.5 - w / 2, y + 0.5 - w / 2, R + 0.75)) for (let i = 0; i < 4; i++) b.data[(y * w + x) * 4 + i] = a.data[(y * w + x) * 4 + i]; return b; };
  const n = r.unter ? items.findIndex((e) => e.id === r.unter) : items.length, lok = (e) => ({ ...e, m: mul(m, e.m) }), unten = items.slice(0, n), t = r.teile.map(lok), g = r.ganz.map(lok), oben = items.slice(n); assert.ok(n >= 0);
  const soll = male(heil, W, w, w, 1).data, ist = oben.length || !t.length ? male([...unten, ...t, ...g, ...oben], W, w, w, 1).data : clip(male([...unten, ...g], W, w, w, 1), male([...unten, ...t, ...g], W, w, w, 1)).data; let s = 0;
  for (let y = 0; y < w; y += 4) for (let x = 0; x < w; x += 4) { let d = 0; for (let v = 0; v < 4; v++) for (let u = 0; u < 4; u++) for (let c = 0; c < 3; c++) d += Math.abs(soll[((y + v) * w + x + u) * 4 + c] - ist[((y + v) * w + x + u) * 4 + c]); s = Math.max(s, d / 48 / 255); } return s;
}
const lauf = (items, o = {}, m = I, subs = loch(R)) => ergaenze(items, { m, subs }, { art: 'auto', nr: 0, male, ...o });
/** Heil zeichnen, Lücke hineinmachen, ergänzen, vergleichen */
async function fall(heil, items, grenze, o, m) { const r = await lauf(items, o, m); pruefe(r, items); const a = abstand(heil, items, r, m), vorher = abstand(heil, items, { teile: [], ganz: [] }, m); assert.ok(vorher > 2 * grenze, `ohne Füllung ${vorher}`); assert.ok(a < grenze, `Abstand ${a.toFixed(3)} statt unter ${grenze}`); return r; }

const PUNKTE = []; for (let j = -8; j <= 8; j++) for (let i = -10; i <= 10; i++) PUNKTE.push(punkt(i * 24 + (j & 1) * 12, j * 21, 5));
const SCHRAFFUR = Array.from({ length: 41 }, (_, j) => kurve((t) => [-260 + 520 * t, (j - 20) * 11 - 30 + 60 * t], { s: 2.5 }, 30)), BOGEN = [kurve((t) => [-260 + 520 * t, 60 * Math.sin(t * 5.5) - 10], { s: 6, c: ROT })];
const grenze = Array.from({ length: 33 }, (_, i) => [20 * Math.sin(i / 7), -160 + i * 10]), ZWEI = [flaeche([[-200, -160], ...grenze, [-200, 160]], GELB), flaeche([...grenze, [200, 160], [200, -160]], BLAU)];

test('Umgebung: Punktraster geht auf, angeschnitten wird nichts', async () => {
  const weg = PUNKTE.filter((e) => !drin(e.m[4], e.m[5])), r = await fall(PUNKTE, weg, 0.1); assert.equal(r.art, 'muster'); assert.equal(r.ganz.length, PUNKTE.length - weg.length); assert.equal(r.teile.length, 0);
  await fall(PUNKTE, radiert(PUNKTE), 0.12);
});
test('Umgebung: Schraffur aus Einzelstrichen fluchtet, als Muster wie als Linien', async () => {
  const items = trenne(SCHRAFFUR); for (const art of ['auto', 'muster', 'linien']) { const r = await fall(SCHRAFFUR, items, 0.12, { art }); assert.ok(alle(r).every((e) => e.t === 's' && e.c === TINTE && e.b === 'fine' && e.s === 2.5)); }
  await fall(SCHRAFFUR, radiert(SCHRAFFUR), 0.12);
});
test('Umgebung: Eine lange Kurve und zwei sich kreuzende Linien verbinden sich glatt', async () => {
  const r = await fall(BOGEN, trenne(BOGEN), 0.12); assert.equal(r.art, 'linien'); assert.equal(r.ganz.length, 1); const e = r.ganz[0]; assert.deepEqual([e.t, e.b, e.c, e.s], ['s', 'fine', ROT, 6]);
  const kreuz = [strich([[-200, -80], [-60, -24], [60, 24], [200, 80]], { s: 5 }), strich([[-200, 90], [-60, 27], [60, -27], [200, -90]], { s: 5, c: ROT })]; const k = await fall(kreuz, trenne(kreuz), 0.1); assert.equal(k.ganz.length, 2);
  const gleich = kreuz.map((e) => ({ ...e, c: TINTE })); await fall(gleich, trenne(gleich), 0.1);
});
test('Umgebung: Der Druck läuft von einem Ende zum anderen', async () => {
  const l = [kurve((t) => [-200 + 400 * t, 0, 0.2 + 0.6 * t], { s: 8, b: 'feder' })], r = await lauf(trenne(l)); pruefe(r, l); const { p } = r.ganz[0], d = p.filter((_, i) => i % 3 === 2), [a, b] = p[0] < p.at(-3) ? [d[0], d.at(-1)] : [d.at(-1), d[0]]; assert.ok(Math.abs(a - 0.425) < 0.03 && Math.abs(b - 0.575) < 0.03, `${a} ${b}`);
});
test('Umgebung: Linien, die nicht unterbrochen sind, kommen nicht doppelt', async () => {
  const boden = kasten(-200, -150, 200, 150, GELB), l = strich([[-180, 10], [0, 0], [180, -10]], { s: 5 }), items = [radiert([boden])[0], l], r = await fall([boden, l], items, 0.05); assert.deepEqual(alle(r).map((e) => e.t), ['p']); assert.equal(r.unter, l.id);
  const nichts = await lauf([l]); assert.ok(nichts.leer || !alle(nichts).some((e) => e.t === 's' && Math.abs(e.p[1]) < 12), 'nur die heile Linie');
});
test('Umgebung: Loch in einfarbiger Fläche und Lücke über der Grenze zweier Flächen', async () => {
  const boden = [kasten(-200, -150, 200, 150, GRUEN)], r = await fall(boden, radiert(boden), 0.01); assert.equal(r.art, 'linien'); assert.deepEqual(alle(r).map((e) => [e.t, e.f]), [['p', GRUEN]]);
  const z = await fall(ZWEI, radiert(ZWEI), 0.16); assert.deepEqual(alle(z).map((e) => e.f), [GELB, BLAU]);
});
test('Umgebung: Durchscheinendes über Deckendem, Muster und Verläufe behalten ihre Lage', async () => {
  const s = [kasten(-200, -150, 200, 150, GELB), kasten(-200, -150, 10, 150, ROT), kasten(-200, 5, 200, 150, BLAU, { o: 0.5 })]; await fall(s, radiert(s), 0.12);
  const fu = { a: 'punkte', h: GELB, g: 1, w: 20, d: 0.3 }, q = [kasten(-200, -150, 200, 150, ROT, { fu, m: [1, 0, 0, 1, 7, 3] })], r = await lauf(radiert(q)); assert.deepEqual(alle(r)[0].fu, fu); assert.deepEqual(alle(r)[0].m, q[0].m);
});
test('Umgebung: Gestreute Kringel bleiben ganz, Varianten unterscheiden sich', async () => {
  const z = zufall(5), alleK = []; for (let j = -5; j <= 5; j++) for (let i = -7; i <= 7; i++) { const x = i * 30 + z() * 14, y = j * 28 + z() * 14, d = z() * 6; alleK.push({ ...kurve((t) => [Math.cos(d + t * 9) * (2 + 6 * t), Math.sin(d + t * 9) * (2 + 6 * t)], { s: 2, c: [ROT, BLAU, TINTE][Math.floor(z() * 3)] }, 24), m: [1, 0, 0, 1, x, y] }); }
  const items = alleK.filter((e) => !drin(e.m[4], e.m[5], R + 4)), r = await lauf(items); pruefe(r, items); assert.equal(r.art, 'muster'); assert.equal(r.teile.length, 0, 'nichts angeschnitten'); assert.ok(r.ganz.length >= 5 && r.ganz.length <= 16, String(r.ganz.length)); assert.ok(r.ganz.every((e) => alleK.some((k) => k.p.length === e.p.length && k.c === e.c)));
  assert.ok(r.varianten > 1); const lage = (r) => JSON.stringify(r.ganz.map((e) => e.m)), g = { m: I, subs: loch(R) }, o = { art: 'auto', male }, eins = await ergaenze(items, g, { ...o, nr: 1 }); assert.notEqual(lage(await ergaenze(items, g, { ...o, nr: 0 })), lage(eins)); assert.equal(lage(await ergaenze(items, g, { ...o, nr: 1 + r.varianten })), lage(eins), 'nr geht im Kreis');
});
test('Umgebung: Nur angekratzte Linien bekommen ihre volle Breite zurück, Varianten ohne Anschluss fallen weg', async () => {
  const l = Array.from({ length: 7 }, (_, j) => strich(Array.from({ length: 21 }, (_, i) => [-190 + i * 19, (j - 3) * 22 - 20 + i * 2]), { s: 6, c: GRUEN })), items = l.map((e) => ({ ...e, rad: [{ r: 27, p: [-18, -4, -12, 6, -4, -5, 4, 6, 14, 0] }] })), eins = await fall(l, items, 0.08); assert.equal(eins.art, 'linien', 'alle Enden finden Anschluss');
  for (let nr = 1; nr < eins.varianten; nr++) await fall(l, items, 0.12, { nr });
  const p = radiert(PUNKTE, 41); await fall(PUNKTE, p, 0.1); // angebissene Punkte werden wieder rund
});
test('Umgebung: Kleine Formen in der Nähe reißen durchgehende Linien nicht auf', async () => {
  // Die Linien beginnen links nicht weit von der Lücke: Von dort kopiert, endeten sie mitten darin
  const linien = [-2, -1, 0, 1, 2].map((j) => kurve((t) => [-120 + 300 * t, j * 22 - 20 + 40 * t], { s: 6, c: GRUEN }, 20)), ringe = Array.from({ length: 28 }, (_, i) => kurve((t) => [-195 + (i % 14) * 28 + Math.cos(t * 6.283) * 7, -101 + (i > 13) * 24 + Math.sin(t * 6.283) * 7], { s: 2, c: ROT }, 12)), heil = [...ringe, ...linien], items = radiert(heil, 40), subs = loch(R);
  let n = 1; for (let nr = 0; nr < n; nr++) { const r = await ergaenze(items, { m: I, subs }, { nr, male }); n = r.varianten; pruefe(r, items); const a = abstand(heil, items, r, I, 0); assert.ok(a < 0.12, `Lösung ${nr + 1} von ${n} (${r.art}) weicht um ${a} ab`); }
});
test('Umgebung: Wo nichts abreißt und kein Muster liegt, kommt nichts dazu', async () => {
  const items = [strich([[-180, -15], [-60, -25], [60, 25], [190, 5]], { s: 16, b: 'pinsel', c: ROT })]; assert.equal(typeof (await lauf(items)).leer, 'string'); assert.equal(typeof (await lauf([kasten(-200, -150, 200, 150, GELB), ...items])).leer, 'string');
});
test('Umgebung: Gruppen, Übergangenes und leere Umgebung', async () => {
  const bild = { id: 'b', t: 'i', m: I, a: 'x', w: 100, h: 100 }, nass = strich([[-200, 0], [200, 0]], { b: 'aqua' }), acryl = strich([[-200, 9], [200, 9]], { t: 'a' }); for (const items of [[], [bild], [bild, nass], [acryl]]) for (const art of ['auto', 'muster', 'linien']) assert.equal(typeof (await lauf(items, { art })).leer, 'string');
  assert.ok((await lauf([punkt(5000, 0, 5)])).leer, 'weit weg'); assert.ok((await ergaenze(PUNKTE, { m: I, subs: [] }, { art: 'auto', nr: 0, male })).leer);
  const items = [{ id: 'g', t: 'g', m: [2, 0, 0, 2, 40, 0], c: PUNKTE.filter((e) => !drin(e.m[4], e.m[5])).map((e) => ({ ...e, m: mul(inv([2, 0, 0, 2, 40, 0]), e.m) })) }, bild]; const r = await lauf(items); pruefe(r, items); assert.ok(abstand(PUNKTE, items, r) < 0.1);
});
test('Umgebung: Ein Gebiet mit Loch lässt frei, was darin steht', async () => {
  const boden = [kasten(-200, -150, 200, 150, GRUEN)], mitte = punkt(0, 0, 12), items = [...radiert(boden), mitte], r = await lauf(items, {}, I, [...loch(R), ...loch(16)]); pruefe(r, items); assert.ok(r.teile.length && r.teile.every((e) => e.f === GRUEN), 'wird am Gebiet beschnitten');
});
test('Umgebung: Tief gezoomt und weit weg kommt dasselbe heraus', async () => {
  for (const k of [1e-6, 1e6]) {
    const m = [k, 0, 0, k, 300 * k, -200 * k], gross = (l) => l.map((e) => ({ ...e, m: mul(m, e.m) })); let r = await fall(gross(PUNKTE), gross(PUNKTE.filter((e) => !drin(e.m[4], e.m[5]))), 0.1, {}, m); assert.equal(r.art, 'muster');
    r = await fall(gross(BOGEN), gross(trenne(BOGEN)), 0.12, {}, m); assert.equal(r.ganz[0].s, 6 * 1); r = await fall(gross(ZWEI), gross(radiert(ZWEI)), 0.16, {}, m); assert.equal(alle(r).length, 2);
  }
});
test('Umgebung: 3000 Elemente dauern nicht zu lange und halten die Seite nicht an', async () => {
  const z = zufall(9), items = []; while (items.length < 3000) { const x = (z() - 0.5) * 900, y = (z() - 0.5) * 700; if (!drin(x, y, R + 4)) items.push({ ...kurve((t) => [t * 12 - 6, 4 * Math.sin(t * 3)], { s: 1.5, c: GRUEN }, 8), m: [1, 0, 0, 1, x, y] }); }
  let malen = 0, laengste = 0, vor = performance.now(); const uhr = setInterval(() => { const t = performance.now(); laengste = Math.max(laengste, t - vor); vor = t; }, 1), t = performance.now(), r = await lauf(items, { male: (...a) => { const t = performance.now(), b = male(...a); malen += performance.now() - t; return b; } }), ganz = performance.now() - t; clearInterval(uhr);
  pruefe(r, items); assert.equal(r.art, 'muster'); assert.ok(ganz - malen < 4000, `${Math.round(ganz - malen)} ms ohne Zeichnen`); assert.ok(laengste > 0); console.log(`# 3000 Elemente: ${Math.round(ganz - malen)} ms rechnen, ${Math.round(malen)} ms zeichnen (Rasterer des Tests), längste Pause ${Math.round(laengste)} ms`);
});
