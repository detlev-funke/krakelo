// PNG-Schreiber und Körnung der Druckausgabe
import test from 'node:test';
import assert from 'node:assert/strict';
import { crc32 as pruef } from 'node:zlib';
import { PNGStrom, crc32, filtere } from '../js/png.js';
import { stufe } from '../js/korn.js';
import { lies } from './pnglesen.mjs';

/** Verlauf, Rauschen, glatte Fläche und Wiederholung: Jeder Filter kommt einmal dran */
const muster = (w, h, p) => { const o = new Uint8Array(w * h * p); let s = 7; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let e = 0; e < p; e++) { s = (s * 1103515245 + 12345) & 0x7fffffff; const t = Math.floor((y / h) * 6); o[(y * w + x) * p + e] = t === 0 ? 200 : t === 1 ? x * 2 + e : t === 2 ? y * 5 + e * 40 : t === 3 ? s >> 16 : t === 4 ? (x * x + y * y) >> 5 : ((x + y) >> 1) + ((s >> 16) & 3); } return o; };
const schreibe = async (w, h, p, dpi, band, roh = muster(w, h, p)) => { const s = new PNGStrom(w, h, { alpha: p === 4, dpi }); for (let y = 0; y < h; y += band) await s.schreibe(roh.subarray(y * w * p, Math.min(h, y + band) * w * p)); return [roh, lies(Buffer.from(await (await s.ende()).arrayBuffer()))]; };

test('PNG-Schreiber: Bildpunkte, Prüfsummen, Maße und dpi stimmen, egal wie die Bänder liegen', async () => {
  const arten = new Set(); for (const [w, h, p, dpi, band] of [[301, 240, 3, 300, 64], [301, 240, 4, 150, 17], [1, 1, 4, 0, 1], [7, 200, 3, 600, 200]]) {
    const [roh, r] = await schreibe(w, h, p, dpi, band); assert.deepEqual([r.w, r.h, r.p], [w, h, p]); assert.ok(Buffer.compare(Buffer.from(roh), Buffer.from(r.roh)) === 0, `${w}×${h}×${p}`);
    if (dpi) assert.ok(Math.abs(r.dpi - dpi) < 0.02, String(r.dpi)); else assert.ok(!r.stuecke.includes('pHYs')); for (const a of r.arten) arten.add(a);
  } assert.ok(arten.size >= 4, 'Filter: ' + [...arten]);
});
test('PNG-Schreiber: Große Daten landen in mehreren Stücken, fehlende Zeilen fallen auf', async () => {
  const w = 1500, h = 900, roh = new Uint8Array(w * h * 3); let s = 1; for (let i = 0; i < roh.length; i++) { s = (s * 1103515245 + 12345) & 0x7fffffff; roh[i] = s >> 16; }
  const [, r] = await schreibe(w, h, 3, 300, 256, roh); assert.ok(r.stuecke.filter((t) => t === 'IDAT').length > 1); assert.ok(Buffer.compare(Buffer.from(roh), Buffer.from(r.roh)) === 0);
  const t = new PNGStrom(4, 4); await t.schreibe(new Uint8Array(4 * 3 * 2)); await assert.rejects(t.ende(), /fehlen Zeilen/); t.abbruch();
});
test('PNG-Schreiber: Prüfsumme lässt sich in Teilen rechnen, gleiche Zeilen kosten nichts', () => {
  const b = Uint8Array.from({ length: 999 }, (_, i) => i * 31); assert.equal(crc32(b.subarray(400), crc32(b.subarray(0, 400))), pruef(b));
  const z = Uint8Array.from({ length: 30 }, (_, i) => i * 9), aus = new Uint8Array(62); filtere(new Uint8Array([...z, ...z]), z, 30, 3, aus); assert.deepEqual([...aus], [2, ...Array(30).fill(0), 2, ...Array(30).fill(0)]);
});
test('Ohne CompressionStream sagt der Schreiber, woran es liegt', () => {
  const C = globalThis.CompressionStream; try { delete globalThis.CompressionStream; assert.throws(() => new PNGStrom(4, 4), /aktualisieren/); } finally { globalThis.CompressionStream = C; }
});
test('Körnung: So viele Punkte je Zelle, wie das Bild auflöst', () => { assert.deepEqual([0.4, 1, 1.5, 2, 3.7, 9, 40].map((s) => stufe(s)), [1, 1, 2, 2, 4, 16, 16]); assert.equal(stufe(40, 8), 8); });
