import test from 'node:test';
import assert from 'node:assert/strict';
import { pack, unpack, parse, stringify, toLink, fromLink } from '../js/format.js';
import { newDoc, newLayer } from '../js/model.js';
import { GENERATORS, defaults } from '../js/generators.js';
import { BRUSHES, strokePolys } from '../js/brushes.js';
import { vectorize, sample } from '../js/vectorize.js';

const M = [1.5, 0.25, -0.25, 1.5, 12.123456789, -7e5], PNG = 'data:image/png;base64,iVBORw0KGgo=';
const full = () => {
  const d = newDoc('Ünï „Test“ <b>'), p = [0, 0, 0.5, 10.25, 3, 0.75, 20, 9, 0.123]; d.paper = { k: 'punkte', c: '#fbf7ea' }; d.cam = { x: 1.5, y: -2, z: 1e-6 }; d.assets = { bild: { src: PNG, w: 4, h: 3 }, ungenutzt: { src: PNG, w: 1, h: 1 } };
  d.layers = [{ ...newLayer('Unten'), o: 0.4, b: 'multiply', lock: true, items: BRUSHES.map((b, i) => ({ id: 's' + i, t: 's', m: M, p, b: b.id, c: '#1f2a6b', s: 3.5, l: [0, 1, 2, 3, 4, 5, 'auto'][i % 7], g: 0.2, ...(b.id === 'aqua' ? { w: 0.7, c2: '#ff0000' } : {}), ...(i % 2 ? { o: 0.5 } : {}) })) },
    { ...newLayer('Oben'), v: false, items: [{ id: 'p', t: 'p', m: M, subs: [{ c: [0, 0, 1, 1, 2, 2, 3, 3], z: true }], f: '#ff0000', k: null, s: 0 }, { id: 'i', t: 'i', m: M, a: 'bild', w: 4, h: 3 }, { id: 't', t: 't', m: M, tx: 'Zeile\n\t<script>alert(1)</script>', c: '#000000', s: 20, f: 'mono' },
      ...GENERATORS.map((g) => ({ id: 'f' + g.id, t: 'f', m: M, gen: { kind: g.id, ...defaults(g.id) }, f: null, k: '#00ff00', s: 1 })), { id: 'g', t: 'g', m: M, o: 0.3, c: [{ id: 'g2', t: 'g', m: M, c: [{ id: 'x', t: 's', m: M, p, b: 'fine', c: '#123456', s: 2, l: 1, g: 0 }] }] }] }];
  return d;
};
/** Ohne IDs vergleichen: die werden beim Lesen neu vergeben */
const plain = (d) => JSON.parse(JSON.stringify({ ...pack(d), layers: pack(d).layers.map(({ id, ...l }) => l) }));

test('Rundlauf aller Elementtypen ist verlustfrei, auch über den Link', async () => {
  const d = full(), [q] = parse(stringify([d])); assert.deepEqual(plain(q), plain(d)); assert.deepEqual(Object.keys(q.assets), ['bild']);
  assert.equal(q.layers[0].items[0].p, q.layers[1].items.at(-1).c[0].c[0].p, 'geteilte Geometrie bleibt geteilt');
  const [r] = await fromLink(await toLink(d, 'http://x/')); assert.deepEqual(plain(r), plain(d));
});
test('Tiefe Gruppen gehen nicht verloren', () => {
  let e = { id: 'a', t: 't', m: [1, 0, 0, 1, 0, 0], tx: 'x', c: '#000000', s: 9, f: 'sans' }; for (let i = 0; i < 60; i++) e = { id: 'g' + i, t: 'g', m: [1, 0, 0, 1, 0, 0], c: [e] };
  const d = newDoc(); d.layers[0].items = [e]; assert.equal(unpack(pack(d)).layers[0].items.length, 1);
});
test('Beschädigte Links melden sich auf Deutsch', async () => {
  const u = await toLink(full(), 'http://x/'); assert.equal(await fromLink('#andereseite=1'), null);
  for (const x of [u.slice(0, -40), '#k=%%%', '#k=AAAA', '#k=']) await assert.rejects(fromLink(x), /unvollständig|JSON|Krakelo/, x.slice(0, 20));
});
test('Ein beschädigtes Scribble macht die übrige Sicherung nicht unlesbar', () => {
  const j = JSON.parse(stringify([newDoc('gut'), newDoc('auch gut')])); j.docs.splice(1, 0, { layers: 'kaputt' }, null);
  assert.deepEqual(parse(JSON.stringify(j)).map((d) => d.name), ['gut', 'auch gut']); assert.throws(() => parse('{"format":"krakelo","docs":[{"layers":5}]}'), /gültige/);
});
test('Bösartige und kaputte Dateien', () => {
  const file = (items, more = '') => `{"format":"krakelo","version":1,"docs":[{"id":"../x","name":["a"],"layers":[null,{"n":{},"o":"1","b":"url(x)","items":${items}}],"paper":{"k":"x","c":"url(http://boese)"},"cam":{"x":"1","z":1e999}${more}}]}`, s = (o) => JSON.stringify([{ t: 's', p: [0, 0, 0.5, 9, 9, 0.5], b: 'fine', c: '#000000', s: 3, l: 2, g: 0.3, ...o }]);
  for (const x of ['', 'x', '[]', 'null', '{"format":"krakelo","version":99}']) assert.throws(() => parse(x), Error);
  const [d] = parse(file('[null,5,"x",[],{"t":"s","p":7},{"t":"p"},{"t":"g","c":{}},{"t":"i","a":"constructor"},{"t":"i","a":"__proto__"},{"t":"f","gen":{"kind":"x"}},{"t":"<script>"}]', ',"assets":{"__proto__":{"src":"data:image/png;base64,AA==","boese":1},"a":{"src":"http://boese/x.png"},"b":{"src":"data:image/svg+xml;base64,AA=="},"c":{"src":"data:image/png;base64,AA==\\" onload=x"}}'));
  assert.match(d.id, /^[\w-]+$/); assert.equal(d.name, 'Ohne Titel'); assert.equal(d.paper.c, '#ffffff'); assert.equal(d.cam.z, 1); assert.deepEqual(d.layers.map((l) => l.items.length), [0, 0]); assert.equal(d.layers[1].b, 'normal');
  assert.deepEqual(Object.keys(d.assets), []); assert.equal(Object.getPrototypeOf(d.assets), Object.prototype); assert.equal({}.boese, undefined);
  assert.equal(parse(file(s({ p: [0, 0, 0.5, 1e300, 0, 0.5] })))[0].layers[1].items.length, 0, 'unrechenbar weit');
  const [q] = parse(file(s({ p: [0, 0, -9, 9, 9, 1e6], c2: 'red', o: -3, m: [1e999, 0, 0, 1, 0, 0] })))[0].layers[1].items; assert.deepEqual([q.p, q.c2, q.o, q.m], [[0, 0, 0, 9, 9, 1], undefined, 0, [1, 0, 0, 1, 0, 0]]);
  assert.equal(parse(file('[' + '{"t":"g","c":['.repeat(5000) + ']}'.repeat(5000) + ']'))[0].layers[1].items.length, 0);
});
test('Haarfeiner Riesenstrich hält die App nicht an', () => {
  const [d] = parse(JSON.stringify({ format: 'krakelo', docs: [{ layers: [{ items: [{ t: 's', p: [0, 0, 0.5, 9e8, 0, 0.5], b: 'feder', s: 0.01, l: 1, g: 0 }] }] }] })), e = d.layers[0].items[0], t = Date.now();
  strokePolys(BRUSHES[2], e.s, sample(vectorize(e.p, e.l, e.g), 0.1, null, e.s * 0.8), 0.1); assert.ok(Date.now() - t < 5000, `${Date.now() - t} ms`);
});
