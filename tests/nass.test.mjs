import test from 'node:test';
import assert from 'node:assert/strict';
import { Nass, PAPIER, PORZELLAN } from '../js/nass.js';
import { stoff, schicht, hexToRgb, kodiert, PIGMENTS } from '../js/color.js';
import { bereit } from '../js/kern.js';
await bereit;

const N = 90, sum = (f) => f.reduce((a, b) => a + b, 0);
/** Runder Tropfen in der Mitte */
const tropfen = (stoffe, { art = PAPIER, r = 18, w = 0.8, n = N } = {}) => {
  const s = new Nass(0, 0, n, n, stoffe, art); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (Math.hypot(x - n / 2, y - n / 2) < r) { const i = y * n + x; s.w[i] = w; for (const q of s.q) q[i] = 0.6; s.wach(i); } return s;
};
const ring = (s, k, a, b) => { let m = 0, z = 0; for (let y = 0; y < s.ny; y++) for (let x = 0; x < s.nx; x++) { const e = Math.hypot(x - s.nx / 2, y - s.ny / 2); if (e >= a && e < b) { m += s.q[k][y * s.nx + x] + s.d[k][y * s.nx + x]; z++; } } return m / z; };
const [ULTRA, KARMIN] = ['Ultramarin', 'Karmin'].map((n) => stoff(PIGMENTS.find((p) => p[0] === n)[1]));

test('Pigment geht nicht verloren, Wasser wird nie negativ, alles trocknet', () => {
  for (const art of [PAPIER, PORZELLAN]) {
    const s = tropfen([ULTRA, KARMIN], { art }), vor = s.q.map(sum); let n = 0;
    while (s.schritt() && n++ < 600) { assert.ok(s.w.every((v) => v >= 0) && s.s.every((v) => v >= 0), 'Wasser'); assert.ok(s.q.every((q) => q.every((v) => v >= -1e-6 && Number.isFinite(v))), 'Pigment'); }
    assert.ok(n < 420, `trocken nach ${n}`); s.q.forEach((q, k) => assert.ok(Math.abs(sum(q) + sum(s.d[k]) - vor[k]) < vor[k] * 1e-3, 'Pigmentmenge bleibt'));
  }
});
test('Kapillarwirkung: Wasser kriecht in trockenes Papier und nimmt feines Pigment mit, auf Porzellan nicht', () => {
  const p = tropfen([KARMIN, ULTRA]), g = tropfen([KARMIN, ULTRA], { art: PORZELLAN, w: 0.3 }); let weit = 0;
  for (let i = 0; i < 160; i++) { p.schritt(); g.schritt(); p.s.forEach((v, j) => { if (v > 0.02) weit = Math.max(weit, Math.hypot((j % N) - 45, Math.floor(j / N) - 45)); }); }
  assert.ok(weit >= 21, `Front bei ${weit}`); assert.ok(ring(p, 0, 19, 22) > 0.02, 'Farbe in den Fasern'); assert.ok(ring(p, 0, 20, 23) > ring(p, 1, 20, 23) * 1.3, 'Feines Karmin wandert weiter als grobes Ultramarin');
  assert.equal(sum(g.s), 0); assert.equal(ring(g, 0, 20, 23), 0, 'Porzellan hält die Pfütze');
  // Die Front ist ausgefranst und kein Kreis
  const weiten = []; for (let a = 0; a < 48; a++) { let r = 10; const at = () => { const i = Math.round(45 + Math.sin(a / 48 * 6.283) * r) * N + Math.round(45 + Math.cos(a / 48 * 6.283) * r); return p.q[0][i] + p.d[0][i]; }; while (at() > 0.03) r += 0.5; weiten.push(r); }
  assert.ok(Math.max(...weiten) - Math.min(...weiten) >= 2, 'Fasern ziehen ungleich');
});
test('Verdunstung am Rand zieht Pigment in einen dunklen Saum', () => {
  // Der Saum folgt der ausgefransten Front: je Richtung zählt seine stärkste Stelle
  const s = tropfen([KARMIN]).trocknen(), saum = []; for (let a = 0; a < 6.28; a += 0.13) { let m = 0; for (let r = 13; r < 24; r += 0.5) m = Math.max(m, s.d[0][Math.round(45 + Math.sin(a) * r) * N + Math.round(45 + Math.cos(a) * r)]); saum.push(m); }
  const mitte = ring(s, 0, 0, 10), schnitt = sum(saum) / saum.length; assert.ok(schnitt > mitte * 1.3, `${schnitt} / ${mitte}`); assert.ok(ring(s, 0, 12, 15) < mitte, 'davor fehlt das Pigment');
});
test('Körnige Pigmente setzen sich in den Papiertälern ab, färbende nicht', () => {
  const s = tropfen([ULTRA, KARMIN], { r: 30 }).trocknen(), r = [0, 1].map((k) => { let a = 0, b = 0, m = 0, n = 0; for (let y = 25; y < 65; y++) for (let x = 25; x < 65; x++) { const i = y * N + x; if (s.h[i] < 0.35) { a += s.d[k][i]; m++; } else if (s.h[i] > 0.65) { b += s.d[k][i]; n++; } } return a / m / (b / n); });
  assert.ok(r[0] > 1.25, `Ultramarin ${r[0]}`); assert.ok(r[1] < 1.15, `Karmin ${r[1]}`);
});
test('Nass in nass verläuft weich, Neigung lässt Farbe laufen, Anlösen hängt vom Pigment ab', () => {
  const s = tropfen([KARMIN], { r: 34 }); s.q[0].fill(0); for (let y = 42; y < 48; y++) for (let x = 42; x < 48; x++) s.q[0][y * N + x] = 1; s.trocknen(); assert.ok(ring(s, 0, 7, 10) > 0.005, 'Diffusion');
  const t = tropfen([KARMIN]); t.neigung = 0.13; t.trocknen(); let y = 0, m = 0; t.d[0].forEach((v, i) => { y += v * Math.floor(i / N); m += v; }); assert.ok(y / m > 46.5, `Schwerpunkt ${y / m}`);
  const u = tropfen([ULTRA, KARMIN]).trocknen(), da = u.d.map(sum); for (let i = 0; i < u.w.length; i++) if (u.d[0][i] > 0) { u.w[i] = 0.8; u.wach(i); } for (let i = 0; i < 25; i++) u.schritt();
  const auf = u.q.map((q, k) => sum(q) / da[k]); assert.ok(auf[0] > auf[1] * 1.4, `Ultramarin ${auf[0]} löst sich leichter als Karmin ${auf[1]}`);
});
test('Vergrößertes Gitter rechnet dasselbe weiter', () => {
  const a = tropfen([ULTRA]); for (let i = 0; i < 30; i++) a.schritt(); const b = a.kopie(-12, -7, N + 9, N + 20); a.trocknen(); b.trocknen(); let d = 0;
  for (let y = 5; y < N - 5; y++) for (let x = 5; x < N - 5; x++) d = Math.max(d, Math.abs(a.d[0][y * N + x] - b.d[0][(y + 7) * b.nx + x + 12])); assert.ok(d < 1e-3, `Abweichung ${d}`);
});
test('Optik: volle Schicht trifft den Farbton, deckende Farbe deckt Schwarz, lasierende nicht', () => {
  for (const [name, hex] of PIGMENTS) { const f = stoff(hex); hexToRgb(hex).forEach((v, c) => assert.ok(Math.abs(kodiert(schicht(f.K[c], f.S)[0]) * 255 - v) <= 8, `${name} Kanal ${c}`)); }
  const schwarz = (h) => { const f = stoff(h); return kodiert(schicht(f.K[0], f.S)[1]); }; assert.ok(schwarz('#e6401f') > 0.5); assert.ok(schwarz('#b0123f') < 0.25);
  assert.ok(schicht(1, 0.5)[0] > schicht(2, 1)[0], 'dicker ist dunkler');
});
