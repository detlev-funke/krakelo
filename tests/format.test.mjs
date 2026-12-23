import test from 'node:test';
import assert from 'node:assert/strict';
import { pack, unpack, parse, stringify, toLink, fromLink } from '../js/format.js';
import { newDoc, newLayer } from '../js/model.js';
import { GENERATORS, defaults } from '../js/generators.js';
import { BRUSHES, strokePolys } from '../js/brushes.js';
import { vectorize, sample } from '../js/vectorize.js';
import { traceColors } from '../js/trace.js';
import { recognize, makeSample } from '../js/recognize.js';
import { hexToRgb } from '../js/color.js';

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

// ---------- Bilder nachzeichnen ----------
const bild = (w, h, f) => { const data = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set([...f(x, y), 255], (y * w + x) * 4); return { data, width: w, height: h }; };
/** Geglättete Kante: s < 0 innen, s > 1 außen */
const misch = (a, b, s) => { const t = Math.max(0, Math.min(1, s)); return a.map((v, i) => Math.round(v + (b[i] - v) * t)); };
/** Punkte auf einer Kurvenkette [x0, y0, c1, c2, p1, …] */
const bezier = (c) => { const o = []; for (let i = 0; i + 7 < c.length; i += 6) for (let k = 0; k < 20; k++) { const t = k / 20, u = 1 - t; for (const j of [0, 1]) o.push(u ** 3 * c[i + j] + 3 * u * u * t * c[i + 2 + j] + 3 * u * t * t * c[i + 4 + j] + t ** 3 * c[i + 6 + j]); } return o; };
const OPT = { mode: 'farben', colors: 6, detail: 2, smooth: 0.4, speckle: 8 };
test('Nachzeichnen: Kreis bleibt rund, Rechteck gerade und eckig, geglättete Kanten geben keine Zusatzfarben', () => {
  const W = [255, 255, 255], R = [210, 60, 50], B = [30, 60, 160], o = traceColors(bild(240, 160, (x, y) => (x < 125 ? misch(R, W, Math.hypot(x - 65, y - 80) - 44.3 + 0.5) : misch(B, W, Math.max(150.4 - x, x - 219.4, 40.4 - y, y - 119.4) + 0.5))), OPT);
  assert.equal(o.length, 3, 'Papier, Kreis, Rechteck'); const punkte = (f) => o.find((s) => f(...hexToRgb(s.f))).subs.flatMap((s) => bezier(s.c));
  const kreis = punkte((r, g, b) => r > 180 && b < 100), eck = punkte((r, g, b) => b > 130 && r < 100); let k = 0, e = 0;
  for (let i = 0; i < kreis.length; i += 2) k = Math.max(k, Math.abs(Math.hypot(kreis[i] - 65.5, kreis[i + 1] - 80.5) - 44.3));
  for (let i = 0; i < eck.length; i += 2) e = Math.max(e, Math.abs(Math.max(150.9 - eck[i], eck[i] - 219.9, 40.9 - eck[i + 1], eck[i + 1] - 119.9)));
  console.log('Abweichung in Bildpunkten: Kreis', k.toFixed(2), 'Rechteck', e.toFixed(2)); assert.ok(k < 0.9, 'Kreis ' + k); assert.ok(e < 0.9, 'Rechteck ' + e);
});
test('Nachzeichnen: Verlauf mit Rauschen zerfällt nicht in Krümel', () => {
  const r = zufall(3), o = traceColors(bild(300, 200, (x, y) => misch([90, 140, 200], [240, 220, 180], y / 200).map((v) => v + (r() - 0.5) * 30)), OPT), n = o.reduce((a, s) => a + s.subs.length, 0);
  console.log('Konturen', n); assert.ok(n <= 20, 'Konturen: ' + n);
});

// ---------- Handschrift ----------
const c=(cx,cy,rx,ry,a,b)=>{const o=[],n=Math.max(5,Math.ceil(Math.abs(b-a)/15));for(let i=0;i<=n;i++){const w=(a+(b-a)*i/n)*Math.PI/180;o.push([cx+rx*Math.cos(w),cy+ry*Math.sin(w)]);}return o;}, L=(...v)=>{const o=[];for(let i=0;i<v.length;i+=2)o.push([v[i],v[i+1]]);return o;};
const pk=(x,y)=>L(x,y,x+1,y-3);
const G={
a:[[[...c(22,24,20,24,60,320),...L(40,20)],L(42,48,41,10,47,0)],[c(21,23,21,23,30,390),L(43,47,43,0)]],
b:[[L(3,100,3,2),c(22,24,21,24,150,-160)],[[...L(2,98,2,0,2,30),...c(20,24,19,24,150,-170)]]],
c:[[c(24,25,23,25,45,315)],[L(40,42,28,50,12,44,2,26,8,7,22,0,40,6)]],
d:[[c(20,24,20,24,40,400),L(42,100,42,0)],[[...c(21,24,20,24,50,330),...L(41,60,41,100,41,0)]]],
e:[[[...L(3,26,42,28),...c(23,26,21,25,10,300)]],[L(4,22,36,32,34,46,20,50,5,38,3,18,14,1,38,6)]],
f:[[L(38,92,28,100,17,92,15,70,15,0),L(0,50,32,50)],[[...c(30,80,14,20,60,180),...L(16,0)],L(2,48,33,50)]],
g:[[c(20,26,20,24,40,400),[...L(42,50,42,-20),...c(24,-20,18,15,0,-150)]],[[...c(21,25,20,24,50,330),...L(42,48,41,-25,26,-36,8,-28)]]],
h:[[[...L(3,100,3,0,3,30),...c(20,30,17,19,160,0),...L(38,0)]],[L(4,100,4,0),L(4,34,14,48,28,50,37,38,38,0)]],
i:[[L(3,50,3,0),pk(3,72)],[L(2,50,4,4,10,0),pk(4,70)]],
j:[[[...L(14,50,14,-22),...c(2,-22,12,13,0,-120)],pk(14,73)]],
k:[[L(3,100,3,0),L(34,52,4,22,36,0)],[L(2,100,2,0),L(33,50,3,24),L(12,30,35,0)]],
l:[[L(3,100,3,0)],[L(3,100,3,10,8,1,16,0)]],
m:[[[...L(3,50,3,0,3,32),...c(18,32,14,17,160,0),...L(32,0,32,32),...c(46,32,14,17,160,0),...L(60,0)]],[L(2,50,2,0),L(2,36,12,49,25,48,29,36,29,0),L(29,36,40,50,53,48,58,34,58,0)]],
n:[[[...L(3,50,3,0,3,32),...c(20,31,17,18,160,0),...L(37,0)]],[L(2,49,2,0),L(3,34,14,48,30,49,37,36,37,0)]],
o:[[c(23,25,22,25,100,455)],[c(22,24,21,24,60,-300)]],
p:[[L(3,50,3,-36),c(22,25,20,24,160,-160)],[[...L(2,50,2,-35,2,28),...c(21,26,19,23,160,-170)]]],
q:[[c(20,25,20,24,40,400),L(42,50,42,-36)]],
r:[[[...L(3,50,3,0,3,28),...c(20,28,17,21,165,50)]],[L(2,50,2,0),L(3,30,12,46,27,49)]],
s:[[L(34,42,22,50,8,46,6,34,18,26,32,18,34,7,20,0,3,6)],[[...c(19,37,14,12,40,250),...c(19,13,15,13,80,-140)]]],
t:[[L(14,82,14,10,22,0,34,4),L(0,52,32,52)],[L(12,80,12,0),L(0,50,26,50)]],
u:[[[...L(3,50,3,18),...c(20,18,17,18,180,360),...L(38,50,38,0)]],[L(2,50,4,12,16,0,32,8,37,50),L(37,50,38,0)]],
v:[[L(0,50,20,0,40,50)]],w:[[L(0,50,14,0,28,44,42,0,56,50)],[L(0,50,10,2,20,0,29,40,38,0,48,3,56,50)]],
x:[[L(0,50,38,0),L(38,50,0,0)]],y:[[L(0,50,20,4),L(42,50,8,-36)],[[...L(2,50,4,14,18,2,36,12,40,50,38,-20),...c(22,-20,16,15,0,-150)]]],
z:[[L(0,50,38,50,0,0,40,0)],[L(0,50,38,50,2,0,40,0),L(6,25,32,25)]],
'ß':[[[...L(3,0,3,75),...c(20,78,17,22,180,-60),...L(16,55),...c(20,28,20,27,80,-140)]]],
A:[[L(0,0,34,100,68,0),L(12,36,56,36)],[L(34,100,0,0),L(34,100,66,0),L(14,34,54,34)]],
B:[[L(3,100,3,0),[...L(3,100),...c(18,76,26,24,90,-90),...L(3,52),...c(20,26,32,26,90,-90),...L(3,0)]],[L(3,0,3,100,36,98,46,78,36,54,6,52,44,48,56,26,44,3,3,0)]],
C:[[c(40,50,38,50,50,310)]],D:[[L(3,100,3,0),L(3,100,40,94,64,68,64,32,40,5,3,0)]],
E:[[L(3,100,3,0),L(3,100,46,100),L(3,52,40,52),L(3,0,48,0)],[L(48,100,3,100,3,0,48,0),L(3,50,40,50)]],
F:[[L(3,100,3,0),L(3,100,48,100),L(3,52,40,52)]],G:[[[...c(38,50,37,50,50,330),...L(72,42,44,42)]],[L(70,86,48,100,20,92,3,60,6,24,30,1,60,6,72,26,72,44,46,44)]],
H:[[L(3,100,3,0),L(58,100,58,0),L(3,50,58,50)]],I:[[L(3,100,3,0)]],J:[[[...L(44,100,44,24),...c(24,24,20,24,0,-160)]]],
K:[[L(3,100,3,0),L(54,100,4,46,58,0)],[L(3,100,3,0),L(52,100,4,42),L(20,58,56,0)]],L:[[L(3,100,3,0,48,0)]],
M:[[L(0,0,6,100,40,36,74,100,80,0)],[L(3,100,3,0),L(3,100,38,40,73,100,73,0)]],N:[[L(3,0,3,100,58,0,58,100)],[L(3,100,3,0),L(3,100,58,0,58,100)]],
O:[[c(42,50,41,50,95,460)]],P:[[L(3,100,3,0),[...L(3,100),...c(22,73,30,27,90,-90),...L(3,46)]]],Q:[[c(42,50,41,50,95,460),L(54,26,86,-6)]],
R:[[L(3,100,3,0),[...L(3,100),...c(22,75,30,25,90,-90),...L(5,50,56,0)]]],S:[[L(50,86,36,99,16,97,5,82,10,62,30,50,48,36,50,15,34,0,14,2,0,16)]],
T:[[L(0,100,66,100),L(33,100,33,0)]],U:[[[...L(3,100,3,34),...c(32,34,29,34,180,360),...L(61,100)]]],V:[[L(0,100,34,0,68,100)]],W:[[L(0,100,22,0,46,84,70,0,92,100)]],
X:[[L(0,100,60,0),L(60,100,0,0)]],Y:[[L(0,100,30,50),L(62,100,30,50,30,0)]],Z:[[L(0,100,60,100,0,0,62,0)]],
0:[[c(28,50,27,50,95,460)]],1:[[L(0,72,24,100,24,0)]],2:[[[...c(26,74,25,26,160,-30),...L(0,0,54,0)]]],3:[[L(4,92,24,100,44,90,44,66,22,54,46,46,52,24,36,2,14,0,0,12)]],
4:[[L(38,100,0,34,58,34),L(40,60,40,0)],[L(12,100,4,44,52,44),L(38,72,36,0)]],5:[[L(50,100,8,100,4,56,28,62,50,48,52,22,34,2,10,0,0,10)],[L(8,100,4,58,28,62,50,46,50,20,34,2,2,4),L(8,100,50,100)]],
6:[[[...L(44,98,18,72,3,34),...c(27,28,25,28,170,-180)]]],7:[[L(0,100,54,100,18,0)],[L(0,100,54,100,18,0),L(12,50,46,50)]],8:[[[...c(26,76,21,24,60,270),...c(26,26,26,26,90,-270),...c(26,76,21,24,270,60+360)]]],9:[[[...c(26,72,24,27,20,380),...L(50,40,38,0)]],[c(24,74,23,25,0,360),L(48,76,46,0)]],
'.':[[pk(2,3)]],',':[[L(6,4,0,-14)]],'!':[[L(3,100,3,28),pk(3,3)]],'?':[[[...c(24,76,22,24,160,-50),...L(24,40,24,26)],pk(24,3)]],'-':[[L(0,34,36,34)]],'+':[[L(0,40,56,40),L(28,68,28,12)]],'=':[[L(0,50,48,50),L(0,26,48,26)]],':':[[pk(3,48),pk(3,3)]],
};
for (const [u,b,y] of [['ä','a',72],['ö','o',72],['ü','u',72],['Ä','A',118],['Ö','O',118],['Ü','U',118]]) { const w=b<'a'?[24,48]:[12,32]; G[u]=G[b].map(s=>[...s,pk(w[0],y),pk(w[1],y)]); }
const zufall=(s)=>()=>{s=(s+0x6d2b79f5)|0;let t=Math.imul(s^(s>>>15),1|s);t=(t+Math.imul(t^(t>>>7),61|t))^t;return((t^(t>>>14))>>>0)/4294967296;};
/** Text -> Striche. Neigung, Größe, Zittern, Strichreihenfolge und -richtung sowie Abstand schwanken */
function schreibe(text,o,r){ const R=(a)=>(r()*2-1)*a, st=[]; const px=o.px||.6; let y0=0; const sl=Math.tan((o.slant||0)*Math.PI/180); const form={};
 for (const line of text.split('\n')) { let x=0; const drift=R(o.jit*.04);
  for (const ch of line) { if (ch===' '){x+=o.space||62;continue;} const vs=G[ch]; if(!vs) throw new Error('fehlt '+ch); const v=vs[form[ch]??=(r()*vs.length)|0], kx=1+R(o.size||0), ky=1+R((o.size||0)*.7), ph=[r()*6,r()*6,r()*6,r()*6], rot=R(o.jit*.05), base=R(o.jit*4);
   let q=v.map(s=>{ const d=[]; for(let i=0;i+1<s.length;i++){const n=Math.max(1,Math.ceil(Math.hypot(s[i+1][0]-s[i][0],s[i+1][1]-s[i][1])/6)); for(let k=0;k<n;k++)d.push([s[i][0]+(s[i+1][0]-s[i][0])*k/n,s[i][1]+(s[i+1][1]-s[i][1])*k/n]);} d.push(s[s.length-1]);
     const ox=R(o.jit*3),oy=R(o.jit*3); return d.map(([X,Y])=>{ X=X*kx+ox;Y=Y*ky+oy; X+=o.jit*2.6*Math.sin(Y/21+ph[0])+o.jit*1.3*Math.sin(X/9+ph[1]); Y+=o.jit*2.6*Math.sin(X/19+ph[2])+o.jit*1.3*Math.sin(Y/8+ph[3]); return [X+Y*(sl+rot),Y-X*rot+base]; }); });
   if(o.dir) q=q.map(s=>r()<.5?s.slice().reverse():s); if(o.order) q=q.sort(()=>r()-.5);
   const w=Math.max(...v.flat().map(p=>p[0]))*kx; const adv=w+(o.gap??16)*(1+R(.35)); for(const s of q) st.push(s.flatMap(([X,Y])=>[(x+X+R(.5))*px,(y0-Y-x*drift*.3+R(.5))*px,.5])); x+=adv; }
  y0+=175; } return st; }
function dist(a,b){a=[...a];b=[...b];let p=b.map((_,i)=>i+1);p.unshift(0);for(let i=0;i<a.length;i++){const q=[i+1];for(let j=0;j<b.length;j++)q.push(Math.min(p[j+1]+1,q[j]+1,p[j]+(a[i]!==b[j])));p=q;}return p[b.length];}
/** Anteil richtiger Zeichen über mehrere Texte */
const quote = (o, texte) => { let e = 0, n = 0; texte.forEach((t, i) => { const g = recognize(schreibe(t, o, zufall(7000 + i))).text; e += dist(t, g); n += t.length; }); return 1 - e / n; };
const TEXTE = ['Notiz: Fenster putzen', 'Rechnung 1874 bezahlt', 'Gemüse waschen', 'Wir treffen uns um 9:45', 'Max kauft fünf Hefte', 'HEUTE GESCHLOSSEN', 'Zug fährt ab Gleis 6', 'Zimmer 205', 'Schöne Grüße', 'Einkaufsliste\nMilch und Butter\nBrot, Käse', 'DANKE FÜR ALLES', '12 + 7 = 19'];
test('Handschrift: fremde Buchstabenformen, geneigt, durcheinander und eng geschrieben', () => {
  for (const [n, o, min] of [['sauber', { jit: 0.3, size: 0.03 }, 0.95], ['normal', { jit: 1, size: 0.1, slant: 8, dir: 1 }, 0.87], ['stark geneigt', { jit: 1, size: 0.1, slant: 18 }, 0.87], ['Strichfolge gemischt', { jit: 1, size: 0.1, slant: 4, dir: 1, order: 1 }, 0.87], ['eng', { jit: 1, size: 0.1, slant: 5, gap: 9 }, 0.78]]) { const q = quote(o, TEXTE); console.log(n, (q * 100).toFixed(1) + ' %'); assert.ok(q >= min, `${n}: ${q}`); }
});
test('Handschrift: l und I am Wortanfang, angelernte Zeichen, Rand- und Riesenfälle', () => {
  assert.equal(recognize(schreibe('los lies Igel Insel', { jit: 0.2 }, zufall(2))).text, 'los lies Igel Insel');
  const eigen = [[0, 0, 0.5, 60, 90, 0.5], [60, 0, 0.5, 0, 90, 0.5], [30, 0, 0.5, 30, 90, 0.5]]; assert.equal(recognize(eigen, [makeSample('Ж', eigen, 9, 90)]).text, 'Ж');
  assert.equal(recognize([]).text, ''); for (const s of [[[5, 5, 0.5]], Array(9).fill([5, 5, 0.5, 5, 5, 0.5]), [[0, 0, 0.5, 1e-9, 1e-9, 0.5]], [[0, 0, 0.5, 1e9, 1e9, 0.5]]]) assert.equal(typeof recognize(s).text, 'string');
});
