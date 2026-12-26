// Der Rechenkern (Rust) muss dasselbe liefern wie die Rechnung in JavaScript.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as K from '../js/kern.js';
import { acrylBox, acrylRoh, proben, quadrate, zurueck } from '../js/acryl.js';
import { baue } from '../js/spur.js';
import { Nass, PAPIER, PORZELLAN } from '../js/nass.js';
import { prepare } from '../js/trace.js';
import { rng } from '../js/geom.js';
import { stand } from '../tools/kern.mjs';

assert.equal(await K.bereit, true, 'Der Rechenkern lädt');
const beide = (f) => { K.ohneKern(true); const js = f(); K.ohneKern(false); return [js, f()]; }, F = ['#e6401f', '#f7e017', '#1488c4'], fertig = (g) => { let r; do r = g.next(); while (!r.done); return r.value; };
/** Zufälliger Guss aus allen Arten von Handgriffen */
const wild = (z, n) => Array.from({ length: n }, (_, i) => { const a = z(), x = z() * 300, y = z() * 300; return i % 9 === 4 ? (() => { const L = 1 + z() * 40, w = z() * 7; return [5, x, y, x + L * Math.cos(w), y + L * Math.sin(w), 0.5 + z() * 9, 0.5 + z() * 9, (z() - 0.5) * 0.6 * L, F[i % 3]]; })() : !i || a < 0.25 ? [0, x, y, 5 + z() * 50, F[i % 3]] : a < 0.8 ? [1, x, y, z() * 30 - 15, z() * 30 - 15, 4 + z() * 20] : a < 0.9 ? [2, x, y, 10 + z() * 40, z() * 12 - 6] : a < 0.95 ? [3, z() * 20 - 10, z() * 20 - 10, x, y, 40 + z() * 80] : [4, x, y, 3 + z() * 20]; });

test('js/kern.wasm passt zum Quelltext in wasm/ (sonst: npm run kern)', async () => assert.equal(stand(), (await readFile(new URL('../wasm/stand.txt', import.meta.url), 'utf8')).trim()));
test('Acryl: jede Probe trifft dieselbe Farbe wie in JavaScript', () => {
  const z = rng(3), art = new Int32Array(64);
  for (let t = 0; t < 12; t++) {
    const { z: l, n } = baue(wild(z, 3 + Math.floor(z() * 200))), r = K.raster(l, n, 0, 0, 2.1, 143, 0, 143); let falsch = 0; for (let i = 0; i < r.length; i++) if (r[i] !== zurueck(l, n, (i % 143) * 2.1, ((i / 143) | 0) * 2.1)) falsch++; assert.equal(falsch, 0, 'raster');
    const xy = Int32Array.from({ length: 600 }, () => z() * 300), p = K.vieleProben(l, n, 0, 0, 1, xy); for (let i = 0; i < 300; i++) { const b = proben(l, n, xy[2 * i], xy[2 * i + 1], 1, art); assert.equal(!!p.bunt[i], !!b); for (let q = 0; q < 16; q++) if ((b ? art[q] : art[0]) !== p.art[i * 16 + q]) falsch++; } assert.equal(falsch, 0, 'proben');
    const W = 203, H = 96, viel = [8, 16, 64][t % 3], Z = K.zellen(l, n, -2, -2, 1.3, W, H, 0, 208, 0, H, 0, false, viel); let zahl = 0;
    const soll = (x, y, q, f) => { if (x >= W || y >= H) return; const v = Z.id[y * W + x]; zahl++; if ((v > -10 ? v : Z.mix[(-10 - v) * viel + q]) !== f) falsch++; };
    for (let y = 0; y < H; y += 8) for (let x = 0; x < W; x += 8) quadrate(l, n, -2 + x * 1.3, -2 + y * 1.3, 1.3, x, y, 8, viel, art, (x, y, m, f) => { for (let v = y; v < y + m; v++) for (let u = x; u < x + m; u++) soll(u, v, 0, f); }, (x, y, a) => { for (let q = 0; q < viel; q++) soll(x, y, q, a[q]); });
    assert.ok(zahl >= W * H); assert.equal(falsch, 0, 'zellen');
  }
});
test('Acryl: fertige Bilder mit und ohne Krümmungsradius sind gleich, auch vermengt und an krummen Größen', () => {
  const z = rng(8); for (const [kr, k, mi, d] of [[0.6, 2.6, 0.12, 70], [2, 1.37, 0.12, 200], [2, 1.9, 0.5, 90], [0, 1.9, 0.12, 101], [0, 0.4, 0.3, 300], [0.6, 12, 0.12, 13]]) {
    const el = { ops: wild(z, 60), kr, mi }, b = [80, 90, 80 + d, 90 + d * 0.83], [js, wa] = beide(() => fertig(acrylRoh({ ...el, voll: acrylBox(el) }, b, k))); assert.deepEqual([js.w, js.h], [wa.w, wa.h]);
    let viel = 0, max = 0; js.o.forEach((v, i) => { const e = Math.abs(v - wa.o[i]); if (e) viel++; max = Math.max(max, e); }); assert.ok(js.o.some((v) => v), 'nicht leer'); assert.ok(viel < js.o.length * 2e-4 && max <= 3, `kr ${kr}, k ${k}: ${viel} von ${js.o.length} verschieden, höchstens ${max}`);
  }
});
test('Aquarell und Mischteller: gleiche Pfütze, gleiche Farbmenge, mehrere Schritte auf einmal wie einzeln', () => {
  const S = [{ korn: 0.8, haft: 0.3, fein: 0.2 }, { korn: 0, haft: 0.8, fein: 0.9 }], sum = (f) => f.reduce((a, b) => a + b, 0);
  for (const art of [PAPIER, PORZELLAN]) for (const nx of [90, 93]) {
    const neu = () => { const s = new Nass(3, 5, nx, 80, S, art); for (let y = 0; y < 80; y++) for (let x = 0; x < nx; x++) if (Math.hypot(x - 60, y - 40) < 18) { const i = y * nx + x; s.w[i] = 0.8; s.q[0][i] = 0.6; s.q[1][i] = x / 90; s.wach(i); } s.neigung = 0.05; return s; };
    const [a, b] = beide(() => { const s = neu(); for (let i = 0; i < 420 && s.schritt(); i++); return s; }), c = neu(); while (c.takt < b.takt) c.schritte(Math.min(17, b.takt - c.takt)); for (const s of [a, b, c]) s.absetzen(); assert.deepEqual(c.d, b.d);
    // An den Schwellen (Wasser tritt über oder nicht) genügt die letzte Stelle für kleine Unterschiede
    assert.ok(Math.abs(a.takt - b.takt) < 6 && Math.abs(a.zahl - b.zahl) < a.zahl * 0.01); a.d.forEach((f, k) => { let e = 0; f.forEach((v, i) => { e += Math.abs(v - b.d[k][i]); }); assert.ok(e < sum(f) * 0.006, `${e} von ${sum(f)}`); assert.ok(Math.abs(sum(f) - sum(b.d[k])) < sum(f) * 1e-3); });
  }
});
test('Bilder vorbereiten: gleiche Bildpunkte wie in JavaScript', () => {
  const z = rng(4); for (const [w, h] of [[101, 63], [7, 40], [16, 5]]) { const d = new Uint8ClampedArray(w * h * 4); for (let i = 0; i < w * h; i++) { const x = i % w, y = (i / w) | 0, n = (z() - 0.5) * 30, q = Math.hypot(x - 50, y - 30) < 20; d.set([q ? 220 + n : 60 + n, 90 + x + n, q ? 40 : 180 + n, i % 37 ? 255 : 0], i * 4); } const [a, b] = beide(() => prepare({ data: d, width: w, height: h }).data); let viel = 0; a.forEach((v, i) => { if (v !== b[i]) viel++; assert.ok(Math.abs(v - b[i]) <= 1); }); assert.ok(viel < 5); }
});
