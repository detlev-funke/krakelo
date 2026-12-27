// Acryl gießen und mischen: Handgriffe auf dem Blatt, Tafel, Rückgängig, Radieren und Export.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mitApp, devices } from './helfer.mjs';

const ROT = '#e6401f', GELB = '#f7e017', BLAU = '#1488c4';
const mit = (f, o) => () => mitApp(async (q) => {
  const { page, app, set } = q; await app(async () => { window.A = await import('/js/acryl.js'); window.GL = await import('/js/acrylgl.js'); window.S = window.krakelo.store; document.getElementById('toasts').style.visibility = 'hidden'; S.setPaper({ k: 'blank', c: '#ffffff' }); }); await set({ tool: 'acryl' });
  const art = (o) => app((o) => { Object.assign(window.krakelo.prefs.acryl, o); window.krakelo.save(); }, o);
  const halt = async (x, y, ms, c) => { if (c) await set({ color: c }); await art({ art: 'giessen' }); await page.mouse.move(x, y); await page.mouse.down(); await page.waitForTimeout(ms); await page.mouse.up(); };
  const fertig = async () => { await app(() => { const V = window.krakelo.view; V.redraw(); V.frame(); }); await page.waitForFunction(() => !window.A.acrylLaeuft(), null, { timeout: 30000 }); };
  const px = (x, y) => app(([x, y]) => { const V = window.krakelo.view; V.redraw(); V.frame(); return [...V.ctx.getImageData(Math.round(x * V.dpr), Math.round(y * V.dpr), 1, 1).data].slice(0, 3); }, [x, y]);
  await f({ ...q, art, halt, fertig, px, items: () => app(() => S.layer.items.map((e) => [e.t, e.ops?.length])) }); assert.deepEqual(q.errors, []);
}, o);
const nah = (a, hex, t = 26) => { const n = parseInt(hex.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255].every((v, i) => Math.abs(v - a[i]) < t); };

describe('Acryl', { concurrency: 3 }, () => {
  it('Gießen verdrängt, Ziehen und Rühren verformen, jeder Handgriff ist einzeln rückgängig', mit(async ({ page, app, draw, art, halt, fertig, px, items }) => {
    await halt(450, 350, 900, ROT); await halt(450, 350, 500, GELB); await fertig(); assert.equal((await items()).length, 1, 'ein gemeinsamer Guss');
    const r = await app(() => S.layer.items[0].ops.map((o) => o[3])), aussen = Math.sqrt(r[0] ** 2 + r[1] ** 2); assert.ok(nah(await px(450, 350), GELB)); assert.ok(nah(await px(450 + (r[1] + aussen) / 2, 350), ROT), 'Rot liegt als Ring darum');
    assert.ok(nah(await px(450 + r[1] + 15, 350), ROT)); await art({ art: 'ziehen', breite: 16 }); const ende = 450 + aussen + 60; assert.deepEqual(await px(ende - 8, 350), [255, 255, 255]); await draw((t) => [450 + (ende - 450) * t, 350]); await fertig(); assert.ok(nah(await px(450 + r[1] + 15, 350), GELB, 40), 'Gelb wird mitgezogen'); const zunge = await px(ende - 22, 350); assert.ok(zunge[2] < 120, `Zunge über den Rand: ${zunge}`);
    const n = (await items())[0][1]; await art({ art: 'ruehren' }); await page.mouse.move(450, 350); await page.mouse.down(); await page.waitForTimeout(400); await page.mouse.up(); assert.equal((await items())[0][1], n + 1);
    await art({ art: 'kippen' }); await draw((t) => [450, 350 + 60 * t]); assert.equal((await items())[0][1], n + 2);
    await app(() => S.undo()); await app(() => S.undo()); assert.equal((await items())[0][1], n); await app(() => { S.undo(); S.undo(); S.undo(); }); assert.deepEqual(await items(), []); await app(() => S.redo()); assert.deepEqual(await items(), [['a', 1]]);
  }));

  // Aus einem Fehlerbericht: vier Farben nacheinander gegossen, [x, y, r, Farbe]
  const VIER = [[0, 0, 143, 0], [-32, -26, 138, 1], [19, 10, 76, 1], [47, 30, 50, 1], [68, 38, 51, 1], [91, 40, 53, 1], [116, 43, 51, 1], [138, 45, 48, 1], [160, 42, 75, 1], [193, 32, 57, 1], [310, 138, 79, 2], [280, 120, 47, 2], [265, 105, 50, 2], [250, 87, 48, 2], [234, 72, 30, 2], [224, 62, 47, 2], [210, 46, 46, 2], [194, 32, 58, 2], [172, 18, 56, 2], [148, 8, 64, 2], [122, -6, 55, 2], [100, -17, 59, 2], [14, 189, 54, 3], [34, 174, 46, 3], [53, 166, 48, 3], [70, 152, 53, 3], [88, 136, 69, 3], [111, 114, 72, 3], [134, 92, 92, 3], [166, 65, 51, 3]];
  it('Zwischen zusammengeschobenen Farben bleibt kein Papier stehen, breite Lücken schon', mit(async ({ app }) => {
    const r = await app(async (vier) => {
      const ops = vier.map(([x, y, r, f]) => [0, x, y, r, ['#d23c32', '#c22a86', '#2746b8', '#1488c4'][f]]), el = { id: 'a', t: 'a', m: [1, 0, 0, 1, 0, 0], mi: 0, ops }, out = {};
      // Nicht gedeckte Bildpunkte in einem Rechteck (Welt), das ganz im Guss liegt. x, y: linke obere Bildecke, k: Bildpunkte je Einheit
      const licht = (c, X, Y, k, [x0, y0, x1, y1]) => { const a = Math.max(0, Math.round((x0 - X) * k)), b = Math.max(0, Math.round((y0 - Y) * k)), d = c.getContext('2d').getImageData(a, b, Math.min(c.width, Math.round((x1 - X) * k)) - a, Math.min(c.height, Math.round((y1 - Y) * k)) - b).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] < 250) n++; return n; };
      const innen = [-30, -185, 280, 125];
      for (const z of [0.25, 0.5, 1, 2.5, 6]) { const [x, y] = z > 2 ? [230, -20] : [125, -30], w = 900, h = 700, c = Object.assign(document.createElement('canvas'), { width: w, height: h }); A.zeichneAcryl(c.getContext('2d'), { ...el, ops: ops.slice() }, [z, 0, 0, z, w / 2 - x * z, h / 2 - y * z], { w, h }, 1); out['Zoom ' + z] = licht(c, x - w / 2 / z, y - h / 2 / z, z, innen); }
      for (const punkte of [2e4, 6e4, 2e5, 0]) { GL.ohneGL(!!punkte); const h = new A.Handgriff({ ...el, ops: ops.slice(0, 10) }, window.krakelo.prefs.acryl, el.m); for (const o of ops.slice(10)) { h.ops.push(o); h.punkte = punkte; h.live('x', 2); } out['Vorschau ' + (punkte || 'Grafikeinheit')] = licht(h.bild.cv, h.bild.x, h.bild.y, h.bild.k, innen); }
      // Wo ein Spalt endet, liegt kein Schleier: Halbgedecktes ist überall nur ein, zwei Bildpunkte breit
      GL.ohneGL(false); GL.kannGL(); const it = GL.genauGL(ops, A.acrylBox({ ops }), 3, (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255), 3); let e; do e = it.next(); while (!e.done); { const { cv } = e.value, W = cv.width, H = cv.height, d = cv.getContext('2d').getImageData(0, 0, W, H).data, halb = (x, y) => { const a = d[(y * W + x) * 4 + 3]; return a > 12 && a < 243; }; let n = 0; for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) if (halb(x, y) && halb(x - 1, y) && halb(x + 1, y) && halb(x, y - 1) && halb(x, y + 1) && halb(x - 1, y - 1) && halb(x + 1, y + 1) && halb(x + 1, y - 1) && halb(x - 1, y + 1)) n++; out.Schleier = n; }
      const w = A.acrylBild({ ...el, ops: [[0, -60, 0, 40, '#d23c32'], [0, 60, 0, 40, '#2746b8']] }), im = new Image(); im.src = w.href; await im.decode(); const c = Object.assign(document.createElement('canvas'), { width: im.width, height: im.height }); c.getContext('2d').drawImage(im, 0, 0); return { ...out, weit: licht(c, w.x, w.y, c.width / w.w, [-8, -5, 8, 5]) };
    }, VIER);
    const { weit, ...eng } = r; assert.deepEqual(Object.entries(eng).filter(([, n]) => n), [], 'Papier zwischen den Farben'); assert.ok(weit > 100, 'getrennte Kleckse bleiben getrennt');
  }));

  it('Kanten sind geglättet, und die Grafikeinheit rechnet dasselbe Bild', mit(async ({ app }) => {
    const r = await app(async () => {
      const R = '#d23c32', B = '#2746b8', I = [1, 0, 0, 1, 0, 0], P = window.krakelo.prefs.acryl, zwei = [[0, 0, 0, 90, R], [0, 0, 0, 60, B]], out = { gl: GL.kannGL() };
      // Anteil der Zeilen, in denen eine Kante ohne Zwischenton umspringt. Bei Treppen sind es alle, geglättet nur die, in denen die Kante genau zwischen zwei Bildpunkte fällt
      const hart = (cv, k) => { const { width: w, height: h } = cv, d = cv.getContext('2d').getImageData(0, 0, w, h).data, m = h >> 1; let n = 0, alle = 0; const f = (x, y) => { const i = (y * w + x) * 4, a = d[i + 3] / 255; return [d[i] * a, d[i + 2] * a, 255 * a]; };
        for (let y = Math.round(m - 45 * k); y < m + 45 * k; y++) { let sprung = 0, da = 0; for (let x = 1; x < w / 2; x++) { const a = f(x - 1, y), b = f(x, y), e = Math.max(...a.map((v, i) => Math.abs(v - b[i]))); da = Math.max(da, e); if (e > (Math.abs(a[2] - b[2]) > 128 ? 235 : 160)) sprung++; } if (da > 20) { alle++; if (sprung) n++; } } return alle > 20 ? n / alle : 9; };
      const live = (ops, el, k, sicht) => { const h = new A.Handgriff(el, P, I); h.ops.push(...ops); h.live('x', k, sicht); return h.bild; };
      for (const mi of [0, 0.12]) { const c = Object.assign(document.createElement('canvas'), { width: 400, height: 400 }); A.zeichneAcryl(c.getContext('2d'), { id: 'a', t: 'a', m: I, mi, ops: zwei.slice() }, [1, 0, 0, 1, 200, 200], { w: 400, h: 400 }, 1); out['fertig ' + mi] = hart(c, 1); }
      GL.ohneGL(true); const cpu = live(zwei, null, 1); out.cpu = hart(cpu.cv, cpu.k); GL.ohneGL(false); const gl = live(zwei, null, 1); out.grafik = hart(gl.cv, gl.k);
      // Alle Arten von Handgriffen, auch über mehrere Durchgänge, gegen die Rechnung in acryl.js: ausgeglichene Stichproben abseits der Kanten
      const ops = [...zwei]; for (let i = 0; i < 40; i++) ops.push([1, -80 + i * 4, 5, 4, 1, 14]); ops.push([2, 20, 10, 40, 2.5], [3, 5, 40, 0, 0, 100], [4, -40, 20, 12], [0, 50, 20, 25, '#f7e017']); for (let i = 0; i < 20; i++) ops.push([2, i * 3, -i * 2, 30, 0.2]);
      const farbe = (hex) => { const n = parseInt(hex.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; }, vergleiche = (e) => { const d = e.cv.getContext('2d').getImageData(0, 0, e.cv.width, e.cv.height), el = { ops: ops.slice() }; let falsch = 0, n = 0; for (let y = -130; y < 170; y += 5) for (let x = -130; x < 150; x += 5) { const c = A.acrylFarbe(el, x, y); if ([[6, 0], [-6, 0], [0, 6], [0, -6], [4, 4], [-4, -4], [4, -4], [-4, 4], [2, 0], [0, 2]].some(([a, b]) => A.acrylFarbe(el, x + a, y + b) !== c)) continue; n++; const i = (Math.floor((y - e.y) * e.k) * d.width + Math.floor((x - e.x) * e.k)) * 4, drin = x > e.x && y > e.y && x < e.x + d.width / e.k && y < e.y + d.height / e.k, a = drin ? d.data[i + 3] : 0; if (c ? a < 250 || farbe(c).some((v, j) => Math.abs(v - d.data[i + j]) > 14) : a > 5) falsch++; } return [n > 500, falsch / n < 0.01, falsch]; };
      out.zug = vergleiche(live(ops, null, 1)); out.stufen = vergleiche(live(ops.slice(30), { id: 'a', t: 'a', m: I, mi: 0, ops: ops.slice(0, 30) }, 1));
      const hex = (c) => farbe(c).map((v) => v / 255), lauf = GL.genauGL(ops, A.acrylBox({ ops: ops.slice() }), 1, hex, 3); let g; do g = lauf.next(); while (!g.done); out.genau = vergleiche(g.value); return out;
    });
    assert.equal(r.gl, true); for (const k of ['fertig 0', 'fertig 0.12', 'cpu', 'grafik']) assert.ok(r[k] < 0.6, `${k}: ${r[k]} harte Zeilen`); for (const k of ['zug', 'stufen', 'genau']) assert.deepEqual(r[k].slice(0, 2), [true, true], `${k}: ${r[k]}`);
  }));

  it('Ränder bleiben scharf: im fertigen Bild, beim Handgriff und nach vielen Handgriffen', mit(async ({ app }) => {
    const r = await app(async () => {
      const R = '#d23c32', B = '#2746b8', I = [1, 0, 0, 1, 0, 0], zwei = [[0, 0, 0, 90, R], [0, 0, 0, 60, B]], out = {};
      // So viele Bildpunkte breit ist der Übergang von Rot nach Blau in der mittleren Zeile
      const breit = (cv, x, y, k) => { const d = cv.getContext('2d').getImageData(Math.round((-80 - x) * k), Math.round(-y * k), Math.round(35 * k), 1).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 185 && d[i] > 60) n++; return n; };
      const el = (ops) => ({ id: 'a', t: 'a', m: I, mi: 0.12, ops: ops.slice() });
      for (const gl of [true, false]) for (const z of [1, 3]) { GL.ohneGL(!gl); const c = Object.assign(document.createElement('canvas'), { width: 700, height: 500 }), e = el(zwei), env = { w: 700, h: 500, spaet: true }, male = () => A.zeichneAcryl(c.getContext('2d'), e, [z, 0, 0, z, 350.4, 250.3], env, 1); male(); while (A.acrylLaeuft()) await new Promise((o) => setTimeout(o, 20)); c.getContext('2d').clearRect(0, 0, 700, 500); male(); out[`fertig ${gl} ${z}`] = breit(c, -350.4 / z, -250.3 / z, z); }
      GL.ohneGL(false); for (const [name, tempo] of [['genau', 1e9], ['schnell genug', 2e6]]) {
        const lang = [...zwei]; for (let i = 0; i < 150; i++) lang.push([1, 60 - i * 0.2, 20, 0.1, 0.05, 8]); GL.tempoGL(tempo, 6e6); const h = new A.Handgriff(el(zwei), window.krakelo.prefs.acryl, I); for (let i = 2; i < lang.length; i++) { h.ops.push(lang[i]); if (i % 10 === 0) { GL.tempoGL(tempo, 6e6); h.live('a', 2); } } GL.tempoGL(tempo, 6e6); h.live('a', 2); out['Handgriff ' + name] = [h.bild.k, breit(h.bild.cv, h.bild.x, h.bild.y, h.bild.k)]; h.ende(); }
      GL.ohneGL(false); return out;
    });
    for (const [k, v] of Object.entries(r)) if (Array.isArray(v)) assert.ok(v[0] === 2 && v[1] <= 3, `${k}: ${v}`); else assert.ok(v <= 2, `${k}: ${v} Bildpunkte`);
  }));

  it('Farbe fließt außerhalb des Bildschirms weiter und fehlt beim Hinblättern nicht', mit(async ({ page, app, art }) => {
    for (const gl of [true, false]) {
      await app((gl) => { GL.ohneGL(!gl); const R = '#d23c32', B = '#2746b8'; S.load({ ...S.doc, layers: [{ ...S.doc.layers[0], items: [{ id: 'a', t: 'a', m: [1, 0, 0, 1, 0, 0], mi: 0.12, ops: [[0, 0, 0, 260, R], [0, 300, 0, 160, B], [0, 500, 40, 120, '#f7e017'], [0, -250, 60, 90, B]] }] }] }); window.krakelo.view.setCam({ x: -250, y: 0, z: 1.5 }, false); }, gl); await art({ art: 'kippen' });
      // Stichproben im ganzen sichtbaren Ausschnitt gegen die Rechnung in acryl.js, abseits der Kanten
      const falsch = () => app(() => { const V = window.krakelo.view, el = S.layer.items[0]; V.redraw(); V.frame(); const d = V.ctx.getImageData(0, 0, V.canvas.width, V.canvas.height), hex = (c) => { const n = parseInt((c || '#ffffff').slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; }; let f = 0, n = 0; for (let y = 10; y < V.H - 10; y += 15) for (let x = 10; x < V.W - 10; x += 15) { const [u, v] = V.toWorld(x, y), c = A.acrylFarbe(el, u, v), r = 14 / V.cam.z; if ([[r, 0], [-r, 0], [0, r], [0, -r], [r / 2, r / 2], [-r / 2, r / 2], [r / 2, -r / 2], [-r / 2, -r / 2]].some(([a, b]) => A.acrylFarbe(el, u + a, v + b) !== c)) continue; n++; const i = (Math.round(y * V.dpr) * d.width + Math.round(x * V.dpr)) * 4; if (hex(c).some((q, j) => Math.abs(q - d.data[i + j]) > 40)) f++; } return [n > 200, f]; });
      await page.mouse.move(500, 300); await page.mouse.down(); await page.mouse.move(450, 380, { steps: 4 }); await page.waitForTimeout(150); await page.mouse.up(); assert.equal(await app(() => S.layer.items[0].ops.length), 5);
      // Sofort nach dem Loslassen hinblättern, dann das fertige Bild
      for (const x of [500, 100]) { await app((x) => window.krakelo.view.setCam({ x, y: 0, z: 0.9 }, false), x); assert.deepEqual(await falsch(), [true, 0], `sofort, ${x}, ${gl}`); } await page.waitForFunction(() => !A.acrylLaeuft(), null, { timeout: 30000 }); assert.deepEqual(await falsch(), [true, 0], `fertig, ${gl}`);
    }
    await app(() => GL.ohneGL(false));
  }));

  it('Mit und ohne WebAssembly entsteht in den Threads dasselbe Bild', async () => {
    const bilder = []; for (const mitKern of [true, false]) await mitApp(async ({ page, app, errors }) => {
      if (!mitKern) { await page.route('**/kern.wasm', (r) => r.fulfill({ status: 200, contentType: 'application/wasm', body: 'kaputt' })); await page.reload(); await page.waitForSelector('html[data-bereit]'); }
      assert.equal(await app(async () => { window.A = await import('/js/acryl.js'); (await import('/js/acrylgl.js')).ohneGL(true); return (await import('/js/kern.js')).bereit; }), mitKern);
      await app(() => { const S = window.krakelo.store, V = window.krakelo.view, ops = [[0, 0, 0, 160, '#d23c32'], [0, 90, 0, 90, '#2746b8'], [0, -60, 40, 60, '#f7e017']]; for (let i = 0; i < 60; i++) ops.push([1, -150 + ((i * 53) % 300), -90 + ((i * 37) % 180), ((i * 7) % 19) - 9, ((i * 5) % 17) - 8, 14]); S.setPaper({ k: 'blank', c: '#ffffff' }); S.load({ ...S.doc, layers: [{ ...S.doc.layers[0], items: [{ id: 'a', t: 'a', m: [1, 0, 0, 1, 0, 0], mi: 0.12, kr: 0.6, ops }] }] }); V.setCam({ x: 0, y: 0, z: 2 }, false); V.redraw(); V.frame(); });
      await page.waitForFunction(() => !window.A.acrylLaeuft(), null, { timeout: 30000 }); bilder.push(await app(() => { const V = window.krakelo.view; V.redraw(); V.frame(); return Array.from(V.ctx.getImageData(200, 100, 880, 600).data); })); assert.deepEqual(errors, []);
    });
    let viel = 0; bilder[0].forEach((v, i) => { if (Math.abs(v - bilder[1][i]) > 1) viel++; }); assert.ok(new Set(bilder[0]).size > 20); assert.ok(viel < 40, `${viel} Werte verschieden`);
  });

  it('Abbrechen lässt den Guss unverändert, ohne Farbe gibt es nichts zu ziehen', mit(async ({ page, app, draw, art, halt, fertig, px, items }) => {
    await art({ art: 'ziehen' }); await draw((t) => [300 + 100 * t, 300]); assert.deepEqual(await items(), []);
    await halt(450, 350, 500, ROT); await fertig(); const vor = await app(() => JSON.stringify(S.layer.items)); await art({ art: 'ziehen' }); await page.mouse.move(450, 350); await page.mouse.down(); await page.mouse.move(520, 420, { steps: 6 }); assert.equal(await app(() => window.krakelo.view.hidden?.size), 1);
    await page.keyboard.press('Escape'); await page.mouse.up(); assert.deepEqual(await app(() => [window.krakelo.view.hidden, window.krakelo.view.live]), [null, null]); assert.equal(await app(() => JSON.stringify(S.layer.items)), vor); assert.ok(nah(await px(450, 350), ROT));
    // Gesperrte Ebene bleibt unberührt
    await app(() => { S.doc.layers = S.doc.layers.map((l) => ({ ...l, lock: true })); }); await halt(700, 200, 200); assert.equal((await items()).length, 1);
  }));

  it('Radieren macht Löcher, die mitfließen; Auswählen und Verschieben klappt', mit(async ({ app, set, draw, art, halt, fertig, px, items }) => {
    // Wie groß der Klecks beim Halten wird, hängt vom Tempo des Rechners ab: Danach hat er immer dieselbe Größe
    await halt(450, 350, 1400, BLAU); await app(() => S.edit('x', (e) => ({ ...e, ops: e.ops.map((o) => [o[0], o[1], o[2], 130, o[4]]) }))); await fertig(); await set({ tool: 'radierer', eraserSize: 30 }); await draw((t) => [430 + 40 * t, 350]); assert.deepEqual(await px(450, 350), [255, 255, 255]); assert.equal((await items()).length, 1);
    await set({ tool: 'acryl' }); await art({ art: 'kippen' }); await draw((t) => [450, 350 + 50 * t]); await fertig(); assert.ok(nah(await px(450, 350), BLAU)); assert.deepEqual(await px(450, 400), [255, 255, 255], 'das Loch ist mitgeflossen'); assert.equal(await app(() => S.layer.items[0].weg), undefined);
    await set({ tool: 'auswahl', selMode: 'rect' }); await draw((t) => [250 + 420 * t, 150 + 440 * t]); assert.equal(await app(() => S.sel.size), 1); await draw((t) => [450 + 200 * t, 340]); await fertig(); const neu = await px(650, 350); assert.ok(nah(neu, BLAU), `${neu}, ${await app(() => JSON.stringify([S.layer.items.map((e) => [e.m, e.weg, e.ops]), S.sel.size]))}`); assert.deepEqual(await px(400, 340), [255, 255, 255]);
    await app(() => window.krakelo.view.setCam({ z: 6 })); await fertig(); await app(() => window.krakelo.view.setCam({ z: 0.3 })); await fertig();
  }));

  it('Tafel: Schichtbecher, Zellen, Vermengen und Tastenkürzel', mit(async ({ page, app, halt, fertig, items }) => {
    await page.keyboard.press('y'); await page.waitForSelector('#panel .napf.acryl'); await page.getByRole('switch', { name: 'Schichtbecher' }).check(); const becher = page.getByRole('group', { name: 'Schichtbecher' }).getByRole('button'); assert.equal(await becher.count(), 4);
    await becher.first().click(); assert.equal(await becher.count(), 3); await page.getByRole('group', { name: 'Farben', exact: true }).getByRole('button', { name: 'Karmin' }).click(); assert.equal(await becher.count(), 4);
    await halt(400, 350, 1500); const farben = await app(() => new Set(S.layer.items[0].ops.map((o) => o[4])).size); assert.ok(farben >= 3, `${farben} Farben`);
    const n = (await items())[0][1]; await page.getByRole('button', { name: 'Zellen aufsteigen lassen' }).click(); assert.ok((await items())[0][1] > n + 20);
    const undo = await app(() => S.undoStack.length); await page.locator('#panel').getByRole('slider', { name: 'Vermengen' }).fill('80'); assert.ok(Math.abs(await app(() => S.layer.items[0].mi) - 0.824) < 1e-6); assert.equal(await app(() => S.undoStack.length), undo + 1); await fertig();
    await page.locator('#panel').getByRole('radio', { name: 'Rühren' }).click(); assert.equal(await app(() => window.krakelo.prefs.acryl.art), 'ruehren'); await page.reload(); await page.waitForSelector('html[data-bereit]'); assert.equal(await app(() => window.krakelo.prefs.acryl.art), 'ruehren'); assert.equal(await app(() => window.krakelo.store.layer.items[0]?.t), 'a', 'gespeichert');
  }));

  it('PNG, SVG und Datei enthalten den Guss', mit(async ({ app, halt, fertig, px }) => {
    await halt(450, 350, 700, ROT); await halt(450, 350, 700, BLAU); await fertig(); const da = await px(450, 350);
    const r = await app(async () => {
      const { toPNG, toSVG } = await import('/js/export.js'), { stringify, parse } = await import('/js/format.js'), mitte = async (src) => { const im = new Image(); im.src = src; await im.decode(); const c = document.createElement('canvas'); c.width = c.height = 200; const x = c.getContext('2d'); x.drawImage(im, 0, 0, 200, 200); return [...x.getImageData(100, 100, 1, 1).data].slice(0, 3); };
      const vor = JSON.stringify(S.layer.items[0].ops), nach = JSON.stringify(parse(stringify([S.doc]))[0].layers[0].items[0].ops); return { png: await mitte(URL.createObjectURL(await toPNG(window.krakelo, S.layers, { px: 600 }))), svg: await mitte('data:image/svg+xml,' + encodeURIComponent(toSVG(S.doc))), gleich: vor === nach };
    });
    assert.ok(nah(da, BLAU)); assert.ok(nah(r.png, BLAU), String(r.png)); assert.ok(nah(r.svg, BLAU), String(r.svg)); assert.ok(r.gleich);
  }));

  const { defaultBrowserType, ...handy } = devices['iPhone 13'];
  it('Handy: alle Werkzeuge und Bedienelemente der Tafel sind erreichbar', mit(async ({ page, app }) => {
    await page.locator('#t-acryl').tap(); await page.waitForSelector('#panel .napf.acryl'); const r = await app(() => { const g = [...document.querySelectorAll('#werkzeug button, #dock button, #dock input')].map((b) => b.getBoundingClientRect()), k = [...document.querySelector('#panel .body').children].map((b) => b.getBoundingClientRect()); return { aussen: g.filter((b) => b.left < 0 || b.right > innerWidth || b.bottom > innerHeight || b.width < 24).length, ueber: k.filter((b, i) => i && b.top < k[i - 1].bottom - 1).length }; });
    assert.deepEqual(r, { aussen: 0, ueber: 0 });
  }, { context: handy }));

  it('Krümmungsradius: Regler wirkt auf den letzten Guss, ist rückgängig, die Tafel führt zum Theorie-Handbuch', mit(async ({ page, ctx, app, halt, fertig }) => {
    await halt(450, 350, 500, ROT); await fertig(); const kr = () => app(() => S.layer.items[0].kr); assert.equal(await kr(), 0.6); await app(async () => (await import('/js/ui.js')).ui.toggle('acryl'));
    const regler = page.getByRole('slider', { name: 'Krümmungsradius' }); await regler.fill('3'); assert.equal(await kr(), 3); await app(() => S.undo()); assert.equal(await kr(), 0.6);
    const [t] = await Promise.all([ctx.waitForEvent('page'), page.locator('#panel a.theorie').click()]); await t.waitForLoadState(); assert.match(t.url(), /theorie\.html#acryl$/); assert.equal(await t.locator('#acryl').count(), 1); assert.equal(await t.locator('#kruemmung').count(), 1); await t.close();
  }));
  it('Ladestatus erscheint bei langem Rechnen, zählt nur vorwärts und verschwindet wieder', mit(async ({ page, app }) => {
    await app(() => {
      const F = ['#d23c32', '#2746b8', '#f7e017'], ops = []; let s = 5; const z = () => ((s = (s * 16807) % 2147483647) / 2147483647); for (let i = 0; i < 24; i++) ops.push([0, z() * 500 - 250, z() * 400 - 200, 25 + z() * 40, F[i % 3]]); for (let i = 0; i < 2000; i++) ops.push([1, z() * 500 - 250, z() * 400 - 200, z() * 10 - 5, z() * 10 - 5, 14]);
      window.werte = []; new MutationObserver(() => { const b = document.querySelector('#arbeit:not([hidden])'); if (b) werte.push([b.querySelector('progress').value, b.textContent]); }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true });
      S.load({ ...S.doc, layers: [{ ...S.doc.layers[0], items: [{ id: 'a', t: 'a', m: [1, 0, 0, 1, 0, 0], mi: 0, kr: 0.6, ops }] }] }); window.krakelo.view.setCam({ x: 0, y: 0, z: 2 }, false); window.krakelo.view.redraw();
    });
    await page.waitForSelector('#arbeit:not([hidden])', { timeout: 10000 }); await page.waitForFunction(() => !A.acrylLaeuft() && !document.querySelector('#arbeit'), null, { timeout: 60000 });
    const w = await app(() => werte); assert.ok(w.length > 2); assert.match(w[0][1], /^Acryl wird gerechnet/); assert.ok(w.every(([v], i) => !i || v >= w[i - 1][0]), JSON.stringify(w.map((q) => q[0])));
  }));
  it('Tief hineingezoomt bleibt die Vorschau beim Ziehen scharf, auch wenn das Gerät langsam ist', mit(async ({ page, app, art, fertig }) => {
    const lade = () => app(() => { S.load({ ...S.doc, layers: [{ ...S.doc.layers[0], items: [{ id: 'a', t: 'a', m: [1, 0, 0, 1, 0, 0], mi: 0, kr: 0.6, ops: [[0, 0, 0, 120, '#f7e017'], [0, 0, 0, 40, '#2746b8'], [0, 60, 0, 15, '#2746b8']] }] }] }); window.krakelo.view.setCam({ x: 0, y: 0, z: 5 }, false); });
    await lade(); await fertig(); await art({ art: 'ziehen', breite: 30 }); await app(() => GL.tempoGL(2e4, 1.2e5));
    await page.mouse.move(640, 400); await page.mouse.down(); for (let i = 1; i <= 30; i++) await page.mouse.move(640 + i * 7, 400 + 30 * Math.sin(i / 4)); await page.waitForTimeout(200);
    // Vorschau und genau gerechnetes Bild müssen bis auf Kantenpunkte übereinstimmen
    const lies = () => app(() => { const V = window.krakelo.view; V.redraw(); V.frame(); return [...V.ctx.getImageData(100, 100, 1080, 600).data]; }), vor = await lies(); await page.mouse.up(); await fertig(); const nach = await lies(); let anders = 0; for (let i = 0; i < vor.length; i += 4) if (Math.abs(vor[i] - nach[i]) + Math.abs(vor[i + 1] - nach[i + 1]) + Math.abs(vor[i + 2] - nach[i + 2]) > 150) anders++;
    console.log('Vorschau tief', anders); assert.ok(anders < 1500, `${anders} Bildpunkte anders`);
  }));

  it('Ein anderes Vermengen rechnet die Formen nicht neu und zeigt dasselbe Bild wie in der Ausgabe', mit(async ({ app, fertig }) => {
    await app(() => {
      const F = ['#d23c32', '#2746b8', '#f7e017', '#1488c4'], ops = []; for (let i = 0; i < 24; i++) ops.push([0, 150 * Math.sin(i * 2.1), 110 * Math.cos(i * 3.3), 34, F[i % 4]]); for (let i = 0; i < 160; i++) ops.push([1, 160 * Math.sin(i / 9), 120 * Math.cos(i / 13), 5, 4, 14]);
      S.load({ ...S.doc, layers: [{ ...S.doc.layers[0], items: [{ id: 'a', t: 'a', m: [1, 0, 0, 1, 0, 0], mi: 0.7, kr: 0.6, ops }] }] }); window.krakelo.view.setCam({ x: 0, y: 0, z: 2 }, false);
      window.auftraege = {}; const P = Worker.prototype, echt = P.postMessage; P.postMessage = function (d, ...a) { window.auftraege[d.art] = (window.auftraege[d.art] || 0) + 1; if (d.art === 'mengen' && !d.roh) window.auftraege.gemerkt = 1; return echt.call(this, d, ...a); };
    });
    // Fertig ist es, wenn auch nach dem nächsten Bild nichts mehr bestellt ist
    const ruhe = async () => { for (let i = 0; i < 3; i++) await fertig(); }; await ruhe(); assert.ok(await app(() => window.auftraege.acryl > 0));
    for (const [mi, z] of [[0.9, 2], [0.3, 2], [0.6, 2], [0.6, 6]]) {
      await app(() => { window.auftraege = {}; }); await app(([mi, z]) => { S.edit('Vermengen', (e) => (e.t === 'a' ? { ...e, mi } : e)); window.krakelo.view.setCam({ x: 0, y: 0, z }, false); }, [mi, z]); await ruhe();
      const r = await app(() => {
        const V = window.krakelo.view, el = S.layer.items[0]; V.redraw(); V.frame(); const { width: w, height: h } = V.canvas, a = V.ctx.getImageData(0, 0, w, h).data, c = Object.assign(document.createElement('canvas'), { width: w, height: h }), x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); A.zeichneAcryl(x, { ...el, ops: el.ops.slice() }, V.matrix(V.dpr), { w, h, dpr: V.dpr }, 1); const b = x.getImageData(0, 0, w, h).data;
        let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])) > 16) n++; return { anders: n / (w * h), ...window.auftraege };
      });
      console.log('Vermengen', mi, z, JSON.stringify(r)); if (z === 2) assert.ok(!r.acryl, 'Formen neu gerechnet'); assert.ok(r.anders < 0.004, `mi ${mi}, Zoom ${z}: ${r.anders}`);
    }
  }));

  it('Weit gezogene feine Fäden bleiben schon in der Vorschau durchgehend und zerfallen nicht zu Punkten', mit(async ({ app }) => {
    const r = await app(async () => {
      GL.ohneGL(false); GL.kannGL(); const F = ['#f7e017', '#d23c32', '#2746b8', '#f7e017', '#d23c32', '#2746b8', '#f7e017'], I = [1, 0, 0, 1, 0, 0], ringe = F.map((f, i) => [0, 0, 0, 170 - i * 24, f]), ops = ringe.slice(); const ort = (t) => [-60 + 95 * t, 60 - 200 * Math.sin(Math.PI * t) - 50 * t]; for (let i = 0; i < 80; i++) { const [x, y] = ort(i / 80), [u, v] = ort((i + 1) / 80); ops.push([1, x, y, u - x, v - y, 14]); }
      const h = new A.Handgriff({ id: 'a', t: 'a', m: I, mi: 0, kr: 0, ops: ringe }, { ...window.krakelo.prefs.acryl, kr: 0 }, I); for (let i = ringe.length; i < ops.length; i++) { h.ops.push(ops[i]); if (i % 2 === 0 || i === ops.length - 1) h.live('x', 2); }
      const zeig = (e) => { const c = Object.assign(document.createElement('canvas'), { width: 800, height: 800 }), x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 800, 800); x.setTransform(2 / e.k, 0, 0, 2 / e.k, 400 + e.x * 2, 400 + e.y * 2); x.drawImage(e.cv, 0, 0); return x.getImageData(0, 0, 800, 800).data; };
      const roh = A.acrylRoh({ t: 'a', m: I, mi: 0, kr: 0, ops }, [-200, -200, 200, 200], 2); let q; do q = roh.next(); while (!q.done); const cv = Object.assign(document.createElement('canvas'), { width: q.value.w, height: q.value.h }); cv.getContext('2d').putImageData(new ImageData(q.value.o, q.value.w, q.value.h), 0, 0);
      // Punkte: Entlang des Zugs springt die Farbe von Zeile zu Zeile hin und her
      const flimmern = (d) => { let n = 0; for (let y = 200; y < 700; y++) for (let x = 200; x < 600; x++) for (let e = 0; e < 3; e++) { const i = (y * 800 + x) * 4 + e, a = d[i] - d[i - 3200], b = d[i + 3200] - d[i]; if (a * b < 0 && Math.min(Math.abs(a), Math.abs(b)) > 25) n++; } return n; };
      return { vorschau: flimmern(zeig(h.bild)), fertig: flimmern(zeig({ cv, x: -200, y: -200, k: 2 })) };
    });
    console.log('Fäden beim Ziehen', JSON.stringify(r)); assert.ok(r.vorschau < 60 + 2 * r.fertig, `${r.vorschau} Sprünge, fertig ${r.fertig}`);
  }));
});

// Rechnet viel: für sich allein, damit die Handgriffe der anderen Tests nicht ins Stocken geraten
describe('Acryl, große Zeichnungen', { concurrency: 1 }, () => {
  it('Großer Guss: Threads rechnen in Kacheln, nach einem Zug wird nur die Stelle erneuert, das Bild ist dasselbe', mit(async ({ app }) => {
    const r = await app(async () => {
      const V = window.krakelo.view, F = ['#d23c32', '#2746b8', '#f7e017', '#1488c4'], ops = []; let s = 5; const z = () => ((s = (s * 16807) % 2147483647) / 2147483647), out = {}; for (let i = 0; i < 24; i++) ops.push([0, z() * 400 - 200, z() * 300 - 150, 20 + z() * 35, F[i % 4]]); for (let t = 0; t < 5; t++) { let x = z() * 300 - 150, y = z() * 200 - 100; const a = z() * 6; for (let i = 0; i < 40; i++) { ops.push([1, x, y, 5 * Math.cos(a + i / 30), 5 * Math.sin(a + i / 30), 13]); x += 5 * Math.cos(a + i / 30); y += 5 * Math.sin(a + i / 30); } }
      const lade = (o) => { S.load({ ...S.doc, layers: [{ ...S.doc.layers[0], items: [{ id: 'a', t: 'a', m: [1, 0, 0, 1, 0, 0], mi: 0.12, ops: o }] }] }); V.setCam({ x: 0, y: 0, z: 1.3 }, false); V.redraw(); }, bild = async () => { do { V.redraw(); V.frame(); await new Promise((o) => setTimeout(o, 10)); } while (A.acrylLaeuft()); V.redraw(); V.frame(); return V.ctx.getImageData(0, 0, V.canvas.width, V.canvas.height).data; };
      const anders = (a, b) => { let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 60) n++; return n; };
      for (const gl of [false, true]) {
        GL.ohneGL(!gl); if (gl) GL.tempoGL(1e8); lade(ops.map((o) => o.slice())); await bild(); let punkte = 0; const P = CanvasRenderingContext2D.prototype, echt = P.putImageData; P.putImageData = function (d, ...a) { punkte += d.width * d.height; return echt.call(this, d, ...a); };
        const alt = S.layer.items[0], h = new A.Handgriff(alt, window.krakelo.prefs.acryl, alt.m); h.ops.push([1, -40, 10, 6, 2, 12], [1, -34, 12, 6, 2, 12]); h.live('a', 1.3, [-500, -300, 500, 300]); const neu = h.fertig('a'); h.ende(); punkte = 0; S.edit('Ziehen', () => neu); const nach = await bild(); P.putImageData = echt; const erneuert = punkte;
        lade(neu.ops.map((o) => o.slice())); const frisch = await bild(); out[gl ? 'gl' : 'js'] = { erneuert, von: V.canvas.width * V.canvas.height, anders: anders(nach, frisch) };
      } GL.ohneGL(false); return out;
    });
    console.log('Großer Guss', JSON.stringify(r)); assert.ok(r.js.erneuert > 0 && r.js.erneuert < r.js.von * 0.25, 'nur die Stelle'); for (const k of ['js', 'gl']) assert.ok(r[k].anders < r[k].von * 0.0005, `${k}: ${r[k].anders} Bildpunkte anders`);
  }));

  it('Beim Neustart steht das fertige Bild sofort da und weicht, sobald sich etwas ändert', mit(async ({ page, app, fertig }) => {
    await app(async () => { const F = ['#d23c32', '#2746b8', '#f7e017', '#1488c4']; S.load({ ...S.doc, layers: [{ ...S.doc.layers[0], items: Array.from({ length: 60 }, (_, i) => ({ id: 'a' + i, t: 'a', m: [1, 0, 0, 1, (i % 10) * 110 - 500, Math.floor(i / 10) * 110 - 280], mi: 0.12, ops: [[0, 0, 0, 40, F[i % 4]], [0, 8, 5, 22, F[(i + 1) % 4]], [1, -20, 0, 9, 3, 10]] })) }] }); window.krakelo.view.setCam({ x: 0, y: 0, z: 1 }, false); S.touch(); });
    await fertig(); await app(() => { window.krakelo.view.redraw(); window.krakelo.view.frame(); return window.krakelo.saveNow(); }); await page.waitForFunction(async () => !!(await (await caches.open('standbild')).match('./standbild')), null, { timeout: 15000 });
    const lies = () => app(() => { const V = window.krakelo.view; V.frame(); return [...V.ctx.getImageData(0, 0, V.canvas.width, V.canvas.height).data]; }), vor = await lies();
    // Threads halten still: Zu sehen ist dann nur, was das Standbild zeigt
    await page.addInitScript(() => { Worker.prototype.postMessage = () => {}; }); await page.reload(); await page.waitForSelector('html[data-bereit]'); assert.equal(await app(() => !!window.krakelo.view.steht), true); const nach = await lies(); let anders = 0; assert.equal(nach.length, vor.length); for (let i = 0; i < vor.length; i += 4) if (Math.abs(vor[i] - nach[i]) + Math.abs(vor[i + 1] - nach[i + 1]) + Math.abs(vor[i + 2] - nach[i + 2]) > 90) anders++; assert.ok(anders < vor.length / 4 / 200, `${anders} Bildpunkte anders`);
    await app(() => { const K = window.krakelo; K.view.pan(30, 0); K.view.frame(); }); assert.equal(await app(() => !!window.krakelo.view.steht), false);
  }));

  // ---------- Spirograph ----------
  const rad = ({ page, app }) => ({ regler: (n, v) => page.locator(`#panel input[aria-label="${n}"]`).evaluate((e, v) => { e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); }, String(v)), art: (n) => page.getByRole('radio', { name: n, exact: true }).click(), ops: () => app(() => S.layer.items.map((e) => e.ops?.map((o) => o[0]))), grund: () => app(() => { const V = window.krakelo.view, z = V.cam; S.add([{ id: 'grund', t: 'a', m: [1, 0, 0, 1, z.x, z.y], mi: 0, kr: 0.6, ops: [[0, 0, 0, 260, '#1488c4'], [0, 0, 0, 150, '#f7e017']] }], 'x'); }) });
  it('Spirograph gießt, zieht und beides, als ein einziger Schritt', mit(async (q) => {
    const { page, app, set, fertig } = q, r = rad(q); await set({ color: ROT }); await app(() => window.krakelo.run('acrylspiro')); assert.equal(await page.getByRole('radio', { name: 'Gießen', exact: true }).getAttribute('aria-checked'), 'true', 'ohne Farbe wird gegossen');
    await page.click('#dock .pri'); assert.deepEqual(await r.ops(), [[6]]); assert.equal(await app(() => window.krakelo.view.hidden?.size || 0), 0); await fertig(); await app(() => S.undo()); assert.deepEqual(await r.ops(), []);
    await app(() => window.krakelo.run('acrylspiro')); await r.art('Ziehen'); await page.click('#dock .pri'); assert.deepEqual(await r.ops(), [], 'Ziehen braucht Farbe'); assert.ok(await app(() => !!window.krakelo.preview)); await page.locator('#dock button', { hasText: 'Abbrechen' }).click();
    await r.grund(); await app(() => window.krakelo.run('acrylspiro')); assert.equal(await page.getByRole('radio', { name: 'Beides', exact: true }).getAttribute('aria-checked'), 'true'); await r.art('Ziehen'); await page.click('#dock .pri'); assert.deepEqual(await r.ops(), [[0, 0, 6]]); assert.equal(await app(() => S.layer.items[0].ops[2][1].art), 'ziehen'); await app(() => S.undo()); assert.deepEqual(await r.ops(), [[0, 0]]); await app(() => S.redo()); assert.deepEqual(await r.ops(), [[0, 0, 6]]);
  }));
  it('Spirograph nachträglich verstellen ändert denselben Handgriff, spätere bleiben', mit(async (q) => {
    const { page, app, set, fertig } = q, r = rad(q); await r.grund(); await set({ color: ROT }); await app(() => window.krakelo.run('acrylspiro')); await r.art('Gießen'); await page.click('#dock .pri'); await fertig(); await app(() => S.edit('x', (e) => (e.t === 'a' ? { ...e, ops: [...e.ops, [2, 10, 10, 40, 2]] } : e)));
    const rate = await app(() => S.layer.items[0].ops[2][1].rate); await app(() => window.krakelo.run('acrylspironach')); assert.equal(await page.getByRole('radio', { name: 'Linie', exact: true }).count(), 0); await r.regler('Ausflussrate', 800); await page.waitForTimeout(250); await page.click('#dock .pri'); assert.deepEqual(await r.ops(), [[0, 0, 6, 2]]); assert.ok((await app(() => S.layer.items[0].ops[2][1].rate)) > 250); await app(() => S.undo()); assert.equal(await app(() => S.layer.items[0].ops[2][1].rate), rate);
    await app(() => window.krakelo.run('acrylspironach')); await r.regler('Ausflussrate', 200); await page.locator('#dock button', { hasText: 'Abbrechen' }).click(); assert.equal(await app(() => S.layer.items[0].ops[2][1].rate), rate, 'Abbrechen lässt alles, wie es war'); assert.equal(await app(() => window.krakelo.view.hidden?.size || 0), 0); await fertig();
  }));
  it('Kurbeln gießt und zieht live, zurückgedreht verschwindet es wieder', mit(async (q) => {
    const { page, app, set, px } = q, r = rad(q); await r.grund(); await set({ color: ROT }); await app(() => window.krakelo.run('acrylspiro')); await r.art('Gießen'); await page.click('text=Von Hand kurbeln');
    const stand = () => app(() => { const K = window.krakelo; K.view.frame(); return K.preview.el.gen.t; }), dreh = (n, d) => app(([n, d]) => { for (let i = 0; i < n; i++) window.krakelo.preview.crank(d); }, [n, d]); await dreh(1, -1000); const t0 = await stand(); await dreh(40, 0.4); const t1 = await stand(); assert.ok(t1 > t0);
    const spitze = () => app(async () => { const { stufe } = await import('/js/radwerk.js'), { spiroAt, genOf } = await import('/js/generators.js'), K = window.krakelo, e = K.preview.el, g = K.preview.rad.raeder(), s = spiroAt({ ...g, t: g.t * 0.98 }), u = 100 / genOf('spiro').unit(e.gen), c = Math.cos(s.rot), n = Math.sin(s.rot), x = (s.x * c - s.y * n) * u, y = (s.x * n + s.y * c) * u, m = e.m; return K.view.toScreen(m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]); });
    const [x, y] = await spitze(), farbe = await px(x, y); assert.ok(nah(farbe, ROT, 70), `hinter dem Becher liegt Farbe: ${farbe}`); await dreh(1, -1000); await stand(); assert.ok(!nah(await px(x, y), ROT, 70), 'zurückgedreht ist sie weg');
    await dreh(40, 0.4); await page.click('#dock .pri'); assert.deepEqual(await r.ops(), [[0, 0, 6]]); const t = await app(() => S.layer.items[0].ops[2][1].gen.t); assert.ok(t > 0 && t < 1);
  }));
  it('Fäden sind in Vorschau, Grafikeinheit und genauem Bild gleich und nie stufig oder verwaschen', mit(async ({ app }) => {
    const r = await app(async () => {
      const { defaults } = await import('/js/generators.js'), { RADWERK } = await import('/js/radwerk.js'), I = [1, 0, 0, 1, 0, 0], ops = [[0, 0, 0, 125, '#1488c4'], [6, { ...RADWERK, m: I, art: 'beides', farben: ['#ffffff', '#e6401f'], wechsel: 4, rate: 200, gen: { kind: 'spiro', ...defaults('spiro') } }]], out = {}, el = (kr) => ({ id: 'a', t: 'a', m: I, mi: 0, kr, ops: ops.slice() }), w = 700, bild = (k, e, x = 0, y = 0) => { const c = Object.assign(document.createElement('canvas'), { width: w, height: w }); A.zeichneAcryl(c.getContext('2d'), e, [k, 0, 0, k, w / 2 - x * k, w / 2 - y * k], { w, h: w }, 1); return c.getContext('2d').getImageData(0, 0, w, w).data; };
      const anders = (a, b) => { let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 160) n++; return n / (w * w); };
      const a = bild(2.4, el(0)); GL.ohneGL(true); const b = bild(2.4, el(0)); GL.ohneGL(false); out.gl = anders(a, b);
      // Mischtöne gibt es nur an Kanten: bei doppelter Vergrößerung halb so viele
      const misch = (d) => { let n = 0; for (let i = 0; i < d.length; i += 4) { let m = 1e9; for (const f of [[20, 136, 196], [255, 255, 255], [230, 64, 31]]) m = Math.min(m, Math.abs(f[0] - d[i]) + Math.abs(f[1] - d[i + 1]) + Math.abs(f[2] - d[i + 2])); if (d[i + 3] > 250 && m > 60) n++; } return n / (w * w); }; out.nah = misch(bild(20, el(0.4), 60, 20)); return out;
    }); assert.ok(r.gl < 0.004, `Grafikeinheit weicht ab: ${r.gl}`); assert.ok(r.nah > 0 && r.nah < 0.03, `Mischtöne bei starker Vergrößerung: ${r.nah}`);
  }));
});
