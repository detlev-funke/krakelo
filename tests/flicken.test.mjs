// Flicken in trockener Farbe: inhaltsbasiertes Füllen für Aquarell.
import test from 'node:test';
import assert from 'node:assert/strict';
import { gleichung, loese, setzeFlicken, FLICKEN, FLICKZAHLEN } from '../js/flicken.js';
import { flicke, flickbar, flickenVon, nassBox, nassRoh, trockne, beckenVon, rechenbar } from '../js/aquarell.js';
import { hitEl, localBox, sichtBox } from '../js/scene.js';
import { Nass } from '../js/nass.js';
import { stoff } from '../js/color.js';
import { bereit } from '../js/kern.js';
import { stringify, parse, pack, unpack } from '../js/format.js';
import { newDoc, Store } from '../js/model.js';
import { apply, mul, rotation, scaling } from '../js/geom.js';

await bereit;
const I = [1, 0, 0, 1, 0, 0], ende = (g) => { let r; do r = g.next(); while (!r.done); return r.value; };
const vieleck = (p) => [{ c: [...p, p[0]].flatMap(([x, y], i, a) => (i ? [...a[i - 1], x, y, x, y] : [x, y])), z: true }], recht = (a, b, c, d) => vieleck([[a, b], [c, b], [c, d], [a, d]]), rund = (x, y, r) => vieleck(Array.from({ length: 24 }, (_, i) => [x + r * Math.cos((i * Math.PI) / 12), y + r * Math.sin((i * Math.PI) / 12)]));
const strich = (p, o) => ({ id: 's', t: 's', m: I, b: 'aqua', c: '#2456a6', s: 24, l: 'auto', g: 0.35, w: 0.7, n: 1, p: p.flatMap(([x, y]) => [x, y, 0.5]), ...o });
const gruppe = () => ({ id: 'g', t: 'g', m: I, n: 1, c: [strich([[-50, 0], [50, 0]]), strich([[-50, 15], [50, 15]], { n: 8 }), strich([[-50, 30], [50, 30]], { n: 16, c: '#c8322b' })] });
const flaeche = (o) => ({ id: 'p', t: 'p', m: I, subs: rund(0, 0, 60), f: '#1f7a4d', k: null, s: 1, fu: { a: 'aqua', w: 0.6, o: 1, u: 0.4, c2: '#d9a13a', wi: 30, nr: 2 }, ...o });
/** Pigmentmenge an einem Ort */
const menge = (s, x, y) => { const u = Math.floor(x / s.zelle) - s.x0, v = Math.floor(y / s.zelle) - s.y0; return u < 0 || v < 0 || u >= s.nx || v >= s.ny ? 0 : s.d.reduce((a, d) => a + d[v * s.nx + u], 0); };
/** Trockenes Gitter mit vorgegebenen Mengen */
const blatt = (n, ...f) => { const s = new Nass(-n / 2, -n / 2, n, n, f.map(() => stoff('#2456a6'))); f.forEach((g, k) => { for (let y = 1; y < n - 1; y++) for (let x = 1; x < n - 1; x++) { const i = y * n + x; s.d[k][i] = g(x - n / 2 + 0.5, y - n / 2 + 0.5, i, s); if (!s.on[i]) { s.on[i] = 1; s.liste[s.zahl++] = i; } } }); return s; };
const abstand = (a, b) => { let m = 0; for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i] - b[i])); return m; };

test('Laplace-Gleichung: harmonische Funktionen kommen heraus, auch an zerklüfteten und gesperrten Rändern', () => {
  const n = 220, formen = { voll: () => 1, kreis: (x, y) => Math.hypot(x - 110, y - 110) < 104, kamm: (x, y) => x % 17 < 9 || y < 20, ring: (x, y) => Math.abs(Math.hypot(x - 110, y - 110) - 80) < 7 };
  for (const [name, form] of Object.entries(formen)) for (const f of [(x) => x / n, (x, y) => (x * x - y * y) / n / n, () => 0.7]) {
    const Z = Uint8Array.from({ length: n * n }, (_, i) => { const x = i % n, y = (i / n) | 0; return x && y && x < n - 1 && y < n - 1 && form(x, y) ? 1 : 2; }), b = new Float32Array(n * n); for (let i = n; i < b.length - n; i++) if (Z[i] === 1) for (const j of [i - 1, i + 1, i - n, i + n]) if (Z[j] === 2) b[i] += f(j % n, (j / n) | 0);
    const u = ende(loese(gleichung(Z, n, n), b)); let m = 0; for (let i = 0; i < b.length; i++) if (Z[i] === 1) m = Math.max(m, Math.abs(u[i] - f(i % n, (i / n) | 0))); assert.ok(m < 0.01, `${name}: ${m}`);
  }
  // Wo gesperrt ist, fließt nichts: Eine Seite 0, die andere 1 ergibt eine gerade Rampe
  const Z = Uint8Array.from({ length: n * n }, (_, i) => { const x = i % n, y = (i / n) | 0; return y === 0 || y === n - 1 ? 0 : x === 0 || x === n - 1 ? 2 : 1; }), b = new Float32Array(n * n); for (let y = 1; y < n - 1; y++) b[y * n + n - 2] = 1; const u = ende(loese(gleichung(Z, n, n), b, 6)); for (let y = 1; y < n - 1; y += 9) for (let x = 1; x < n - 1; x += 9) assert.ok(Math.abs(u[y * n + x] - x / (n - 1)) < 0.02);
});

test('Im glatten Verlauf ist ein Flicken nicht zu sehen, mit und ohne Quelle, bei jedem Bruchteil einer Zelle', () => {
  const f = (x, y) => 0.5 + x / 400 + y / 700, g = (x) => 0.3 - x / 500;
  for (const d of [[40, 0], [-31.37, 22.81], [0.5, -0.5], null]) for (const s of [rund(3, -4, 30), recht(-20.3, -30, 35, 11.7)]) { const a = blatt(160, f, g), b = ende(setzeFlicken(a.kopie(), [{ s, d }])); a.d.forEach((v, k) => assert.ok(abstand(v, b.d[k]) < 0.002, `${d}: ${abstand(v, b.d[k])}`)); }
});

test('Ohne Quelle läuft die Papierkörnung weiter wie ringsum, und ein Fleck verschwindet', () => {
  for (const c of ['#2456a6', '#1f7a4d']) {
    const e = { t: 'g', m: I, n: 1, c: Array.from({ length: 6 }, (_, i) => strich([[-90, -40 + i * 16], [90, -40 + i * 16]], { n: 1 + i * 8, c })) }, a = trockne(e), s = rund(0, 0, 24), roh = a.kopie(); for (let i = 0; i < roh.on.length; i++) { const x = ((i % a.nx) + a.x0 + 0.5) * a.zelle, y = (((i / a.nx) | 0) + a.y0 + 0.5) * a.zelle; if (Math.hypot(x, y) < 20) roh.d[0][i] = 3; } const b = ende(setzeFlicken(roh, [{ s, d: null }]));
    let n = 0, sa = 0, sb = 0, aa = 0, bb = 0, ab = 0; for (let i = 0; i < a.on.length; i++) { const x = ((i % a.nx) + a.x0 + 0.5) * a.zelle, y = (((i / a.nx) | 0) + a.y0 + 0.5) * a.zelle; if (Math.hypot(x, y) > 20) continue; const u = a.d[0][i], v = b.d[0][i]; n++; sa += u; sb += v; aa += u * u; bb += v * v; ab += u * v; }
    const va = aa / n - (sa / n) ** 2, vb = bb / n - (sb / n) ** 2, r = (ab / n - (sa * sb) / n / n) / Math.sqrt(va * vb); assert.ok(Math.abs(sb / sa - 1) < 0.12, `Menge ${sb / sa}`); assert.ok(Math.sqrt(vb / va) > 0.7 && Math.sqrt(vb / va) < 1.3, `Stärke ${Math.sqrt(vb / va)}`); assert.ok(r > 0.75, `Lage ${r}`);
  }
});

test('Quelle: Muster wandert um d mit, der Rand schließt an, nichts wird negativ, außerhalb bleibt alles gleich', () => {
  const muster = (x, y) => 0.2 * Math.sin(x * 0.7) * Math.cos(y * 0.6), f = (x, y) => (x < -5 ? 0.6 + muster(x, y) : 0.4), s = rund(35, 0, 25), a = blatt(160, f), b = ende(setzeFlicken(a.kopie(), [{ s, d: [-70.4, 3.3] }])); let xx = 0, xy = 0;
  for (let y = -79; y < 79; y++) for (let x = -79; x < 79; x++) { const r = Math.hypot(x + 0.5 - 35, y + 0.5), i = (y + 80) * 160 + x + 80, v = b.d[0][i]; assert.ok(v >= 0); if (r > 26) assert.equal(v, a.d[0][i]); if (r < 15) { const w = muster(x + 0.5 - 70.4, y + 0.5 + 3.3); xx += w * w; xy += w * (v - 0.4); } }
  assert.ok(Math.abs(xy / xx - 1) < 0.08, `Muster ${xy / xx}`); const zelle = (S, x, y) => S.d[0][(y + 80) * 160 + x + 80]; let sprung = 0; for (let y = -8; y < 8; y++) for (const x of [9, 10, 11, 58, 59, 60]) sprung = Math.max(sprung, Math.abs(zelle(b, x, y) - zelle(b, x + 1, y))); assert.ok(sprung < 0.2, `Sprung ${sprung}`);
});

test('Mehrere Flicken gelten der Reihe nach', () => {
  const a = blatt(160, (x) => (x < -40 ? 0.8 : 0.2)), l = [{ s: rund(0, 0, 14), d: [-60, 0] }, { s: rund(45, 0, 14), d: [-45, 0] }], b = ende(setzeFlicken(a.kopie(), l)), c = ende(setzeFlicken(ende(setzeFlicken(a.kopie(), l.slice(0, 1))), l.slice(1))); assert.equal(abstand(b.d[0], c.d[0]), 0);
});

test('Ohne wirksamen Flicken entsteht exakt dasselbe Bild, für Strich, Pfütze und Fläche', () => {
  const p = flaeche(), leer = [{ s: rund(4000, 4000, 9), d: [5, 5] }];
  for (const [ohne, mit] of [[strich([[0, 0], [70, 10]]), null], [gruppe(), null], [beckenVon(p, p.subs), beckenVon({ ...p, fl: [{ s: rund(500, 0, 9), d: null }] }, p.subs)]]) for (const q of [1, 1 / 4, 1 / 16]) assert.deepEqual(ende(nassRoh(mit || { ...ohne, fl: leer }, q)), ende(nassRoh(ohne, q)));
});

test('Flicken vergrößern Rahmen und Gitter, ohne die übrige Farbe zu ändern', () => {
  const e = gruppe(), a = trockne(e), z = flicke(e, recht(30, -8, 100, 38), [-45, 0]), b = trockne(z); assert.notEqual(z, e); assert.equal(e.fl, undefined); assert.equal(a.zelle, b.zelle); assert.ok(nassBox(z)[2] > 100 && nassBox(e)[2] < 100 && localBox(z)[2] > 100 && sichtBox(z)[2] > 100);
  for (let y = -30; y < 60; y += 1.7) for (let x = -75; x < 28; x += 1.7) assert.equal(menge(b, x, y), menge(a, x, y)); let alt = 0, neu = 0; for (let y = 0; y < 30; y += 2) { alt += menge(a, 80, y); neu += menge(b, 80, y); } assert.equal(alt, 0); assert.ok(neu > 0.5, `neue Farbe ${neu}`);
  // Farbe wegnehmen: Quelle ist leeres Papier außerhalb des Gitters
  const w = trockne(flicke(e, recht(20, -40, 100, 70), [900, 0])); const l = [24, 32, 40, 48, 56, 64, 80].map((x) => menge(w, x, 15)); assert.ok(l.every((v, i) => !i || v < l[i - 1]), `klingt aus: ${l}`); assert.ok(menge(w, 60, 15) < 0.25 * menge(a, 60, 15));
});

test('Gefüllte Fläche: Der Flicken bleibt im Umriss, der dunkle Saum behält seine Form', () => {
  const p = flaeche(), q = flicke(p, recht(25, -30, 90, 30), [-45, 5]), A = trockne(beckenVon(p, p.subs)), B = trockne(beckenVon(q, q.subs)); assert.equal(A.nx, B.nx); let anders = 0;
  for (let i = 0; i < A.on.length; i++) { const x = ((i % A.nx) + A.x0 + 0.5) * A.zelle, a = A.d.reduce((s, d) => s + d[i], 0), b = B.d.reduce((s, d) => s + d[i], 0); if (x < 24) assert.equal(a, b); else if (Math.abs(a - b) > 0.02) anders++; assert.equal(A.on[i], B.on[i]); } assert.ok(anders > 100, `${anders}`);
  // Saum gegen die Farbe weiter innen, über den Bogen gemittelt
  const bogen = (S, r) => { let s = 0; for (let w = -0.4; w <= 0.4; w += 0.02) s += menge(S, r * Math.cos(w), r * Math.sin(w)); return s; }, stark = (S) => bogen(S, 59) / bogen(S, 50); assert.ok(stark(A) > 1.2, `Saum ${stark(A)}`); assert.ok(Math.abs(stark(B) / stark(A) - 1) < 0.25, `${stark(A)} / ${stark(B)}`);
  // Ganz bedeckt ohne Quelle gibt es nichts fortzusetzen: Die Farbe bleibt
  const g = flicke(p, recht(-99, -99, 99, 99), null), G = trockne(beckenVon(g, g.subs)); assert.equal(abstand(A.d[0], G.d[0]), 0); assert.notEqual(beckenVon(p, p.subs), beckenVon(q, q.subs)); assert.equal(beckenVon(q, q.subs), beckenVon({ ...q }, q.subs));
});

test('flickbar: nur nasse Farbe und mit Aquarell Gefülltes, mit Grenzen für Zahl, Punkte und Größe', () => {
  const s = rund(0, 0, 9), { n, ...ohne } = strich([[0, 0], [50, 0]]), e = gruppe(); assert.ok(flickbar(e) && flickbar(strich([[0, 0], [50, 0]])) && flickbar(flaeche())); for (const x of [ohne, flaeche({ fu: undefined }), { t: 'g', m: I, c: [flaeche()] }, { t: 't', tx: 'a', m: I }]) { assert.equal(flickbar(x), false); assert.equal(flicke(x, s, null), x); }
  let v = e; for (let i = 0; i < FLICKEN + 5; i++) v = flicke(v, s, [i + 1, 0]); assert.equal(v.fl.length, FLICKEN); assert.equal(flickbar(v), false); assert.equal(flickbar(e, recht(-1e6, -1e6, 1e6, 1e6), [3, 0]), false); assert.equal(flickbar(e, rund(900, 900, 5), [1, 1]), false); assert.equal(flickbar(e, [{ c: new Array(FLICKZAHLEN + 8).fill(0), z: true }]), false);
  // Nicht rechenbar: Flicken bleiben ohne Wirkung, nichts stürzt ab
  const duenn = strich([[0, 0], [9000, 0], [9000, 9000]], { s: 2, fl: [{ s, d: null }] }); assert.equal(rechenbar(duenn), false); assert.deepEqual(flickenVon(duenn).l, []); assert.ok(localBox(duenn)[2] >= 9000); assert.equal(hitEl(duenn, 500, 0, 2), true);
});

test('Treffertest folgt den Flicken, auch gedreht und gespiegelt', () => {
  for (const m of [I, mul(rotation(0.7), scaling(2, -2))]) {
    const e = { ...gruppe(), m }, dazu = flicke(e, recht(40, 0, 110, 30), [-60, 0]), weg = flicke(e, rund(0, 15, 14), [500, 0]), glatt = flicke(weg, rund(0, 15, 25), null), t = (el, x, y) => hitEl(el, ...apply(m, x, y), 0.5);
    assert.deepEqual([t(e, 90, 15), t(dazu, 90, 15), t(e, 0, 15), t(weg, 0, 15), t(glatt, 0, 15), t(dazu, 90, 60)], [false, true, true, false, true, false]);
  }
});

test('Speichern und Laden: Flicken bleiben, gleiche Umrisse nur einmal, Kaputtes fällt weg', () => {
  const d = newDoc(), s = rund(5, 5, 9), z = flicke(flicke(gruppe(), s, [3.5, -2]), s, null), l = flicke(strich([[0, 0], [40, 0]]), s, [1, 1]), p = flicke(flaeche(), s, [4, 4]); d.layers[0].items = [z, l, p]; assert.equal(pack(d).geo.filter((g) => g === s).length, 1);
  const o = parse(stringify([d]))[0].layers[0].items; assert.deepEqual(o.map((e) => e.fl), [z.fl, l.fl, p.fl]); assert.equal(o[0].fl[0].s, o[2].fl[0].s); assert.deepEqual(ende(nassRoh(o[0], 1 / 4)), ende(nassRoh(z, 1 / 4)));
  const lies = (fl, e = strich([[0, 0], [40, 0]])) => unpack({ layers: [{ items: [{ ...e, fl }] }], geo: [s] }).layers[0].items[0].fl;
  assert.equal(lies('x'), undefined); assert.equal(lies([null, 7, {}, { s: 9 }, { s: [{ c: [1, 2] }] }, { s, d: [1] }, { s, d: [1, 'a'] }, { s, d: [1, 1e99] }, { s, d: 'xy' }]), undefined); assert.deepEqual(lies([{ s: 0 }, { s, d: [1, 2], mehr: 1 }]), [{ s, d: null }, { s, d: [1, 2] }]);
  assert.equal(lies(Array.from({ length: 500 }, () => ({ s: 0, d: null }))).length, FLICKEN); assert.equal(lies([{ s: 0, d: null }, { s: [{ c: new Array(FLICKZAHLEN + 2).fill(1), z: true }], d: null }]).length, 1); assert.equal(lies([{ s: 0, d: null }], flaeche({ fu: undefined })), undefined); assert.equal(lies([{ s: 0, d: null }], strich([[0, 0], [9, 0]], { b: 'feder' })), undefined);
  // Riesiges aus fremden Dateien wird geladen, aber nicht gerechnet
  const r = unpack({ layers: [{ items: [{ ...strich([[0, 0], [40, 0]]), fl: [{ s: recht(-9e8, -9e8, 9e8, 9e8), d: [3, 3] }] }] }] }).layers[0].items[0]; assert.equal(r.fl.length, 1); assert.deepEqual(flickenVon(r).l, []); assert.ok(trockne(r).nx < 200);
});

test('Gruppe auflösen: Die Striche tragen die Flicken weiter, wo sie Farbe haben', () => {
  const S = new Store(newDoc()), M = mul(rotation(0.4), scaling(1.5)), c = strich([[-50, 0], [50, 0]]), k = strich([[-25, 7], [25, 7]], { m: scaling(2, 2), s: 12 }), g = flicke({ id: 'g', t: 'g', m: M, n: 1, c: [c, k] }, rund(10, 8, 12), [-25, 3]); S.add([g]); S.select(['g']); S.ungroup(); const [a, b] = S.layer.items;
  assert.deepEqual(a.fl, g.fl); assert.deepEqual(b.fl[0].d, [-12.5, 1.5]); assert.ok(Math.abs(b.fl[0].s[0].c[0] - g.fl[0].s[0].c[0] / 2) < 1e-9);
  const fern = flicke({ id: 'h', t: 'g', m: I, n: 1, c: [strich([[0, 0], [40, 0]]), strich([[0, 300], [40, 300]])] }, rund(20, 0, 8), null); S.add([fern]); S.select(['h']); S.ungroup(); assert.deepEqual(S.layer.items.slice(-2).map((e) => !!e.fl), [true, false]);
});
