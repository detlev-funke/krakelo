// PNG-Leser für die Tests, unabhängig vom Schreiber in js/png.js
import assert from 'node:assert/strict';
import { inflateSync, crc32 as pruef } from 'node:zlib';

/** Liest ein PNG und prüft dabei jedes Stück. Ergebnis: {w, h, p, dpi, roh, arten, stuecke} */
export function lies(b) {
  assert.deepEqual([...b.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]); const teile = [], o = { stuecke: [], arten: new Set() }; let i = 8;
  while (i < b.length) { const n = b.readUInt32BE(i), typ = b.toString('latin1', i + 4, i + 8), d = b.subarray(i + 8, i + 8 + n); assert.equal(b.readUInt32BE(i + 8 + n), pruef(b.subarray(i + 4, i + 8 + n)), 'Prüfsumme ' + typ); o.stuecke.push(typ); i += 12 + n; if (typ === 'IDAT') teile.push(d); if (typ === 'IHDR') { o.w = d.readUInt32BE(0); o.h = d.readUInt32BE(4); assert.equal(d[8], 8); o.p = { 2: 3, 6: 4 }[d[9]]; } if (typ === 'pHYs') { assert.equal(d.readUInt32BE(0), d.readUInt32BE(4)); assert.equal(d[8], 1); o.dpi = d.readUInt32BE(0) * 0.0254; } }
  assert.equal(o.stuecke[0], 'IHDR'); assert.equal(o.stuecke.at(-1), 'IEND'); const z = inflateSync(Buffer.concat(teile)), n = o.w * o.p, r = (o.roh = new Uint8Array(n * o.h)); assert.equal(z.length, (n + 1) * o.h);
  for (let y = 0; y < o.h; y++) { const art = z[y * (n + 1)]; o.arten.add(art); for (let x = 0; x < n; x++) {
    const a = x >= o.p ? r[y * n + x - o.p] : 0, c = y ? r[(y - 1) * n + x] : 0, d = x >= o.p && y ? r[(y - 1) * n + x - o.p] : 0, q = a + c - d, A = Math.abs(q - a), C = Math.abs(q - c), D = Math.abs(q - d);
    r[y * n + x] = z[y * (n + 1) + 1 + x] + [0, a, c, (a + c) >> 1, A <= C && A <= D ? a : C <= D ? c : d][art]; } }
  return o;
}
