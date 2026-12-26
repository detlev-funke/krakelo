// Aquarell auf dem Blatt: Fließen, Trocknen, Verlaufen, Radieren, Speichern und Export.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mitApp } from './helfer.mjs';

const mit = (f, o) => () => mitApp(async (q) => {
  const { page, app, set } = q;
  await app(async () => { window.A = await import('/js/aquarell.js'); window.S = window.krakelo.store; window.A.stelleUhr(4); document.getElementById('toasts').remove(); S.setPaper({ k: 'blank', c: '#ffffff' }); });
  await set({ brush: 'aqua', tool: 'stift', wet: 0.7, holdShape: false });
  const trocken = () => page.waitForFunction(() => !window.A.laeuft(), null, { timeout: 25000 }), farbe = (c) => app((k) => window.krakelo.setColor(k), c);
  /** Mittlere Farbe um einen Bildschirmpunkt */
  const px = (x, y, r = 3) => app(([x, y, r]) => { const V = window.krakelo.view; V.frame(); const d = V.ctx.getImageData((x - r) * V.dpr, (y - r) * V.dpr, 2 * r * V.dpr, 2 * r * V.dpr).data, s = [0, 0, 0]; for (let i = 0; i < d.length; i += 4) for (let c = 0; c < 3; c++) s[c] += d[i + c]; return s.map((v) => v / (d.length / 4)); }, [x, y, r]);
  const bild = () => app(() => { const V = window.krakelo.view; V.redraw(); V.frame(); return [...V.ctx.getImageData(150, 100, 700, 500).data]; });
  const anders = (a, b, t = 12) => { let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > t) n++; return n; };
  await f({ ...q, trocken, farbe, px, bild, anders }); assert.deepEqual(q.errors, []);
}, o);
const waagrecht = (y, a = 250, b = 600) => (t) => [a + (b - a) * t, y];

describe('Aquarell', { concurrency: 4 }, () => {
  it('Farbe läuft beim Trocknen aus und wird aus den Strichen genau gleich wieder berechnet', mit(async ({ app, draw, farbe, trocken, bild, anders }) => {
    // Langsame Uhr, damit der erste Strich auch auf einem ausgelasteten Rechner noch nass ist, wenn der zweite kommt
    await app(() => A.stelleUhr(300)); await farbe('#b0123f'); await draw(waagrecht(300)); const nass = await bild(); await farbe('#2746b8'); await draw((t) => [420, 240 + 130 * t]); await app(() => A.stelleUhr(4)); await trocken();
    const fertig = await bild(); assert.ok(anders(nass, fertig) > 3000, 'es bewegt sich etwas');
    assert.deepEqual(await app(() => [S.layer.items.length, S.layer.items[0].t, S.layer.items[0].c.length]), [1, 'g', 2], 'gemeinsame Pfütze');
    // Zwischenspeicher weg, dann speichern und neu laden: dasselbe Bild
    await app(() => A.vergiss()); assert.ok(anders(fertig, await bild()) < 40, 'neu gerechnet'); await trocken(); assert.ok(anders(fertig, await bild()) < 40, 'neu gerechnet');
    await app(async () => { const { stringify, parse } = await import('/js/format.js'); S.load(parse(stringify([S.doc]))[0]); A.vergiss(); }); await bild(); await trocken(); assert.ok(anders(fertig, await bild()) < 40, 'aus der Datei');
  }));

  it('Nass in nass verläuft, auf trockener Farbe entsteht eine Lasur mit scharfem Rand', mit(async ({ app, draw, farbe, trocken, px }) => {
    await app(() => A.stelleUhr(60)); await farbe('#f7e017'); await draw(waagrecht(250)); await farbe('#1488c4'); await draw(waagrecht(262, 350, 500)); await app(() => A.stelleUhr(4)); await trocken();
    await farbe('#f7e017'); await draw(waagrecht(420)); await trocken(); await farbe('#1488c4'); await app(() => { window.krakelo.prefs.wetMix = false; }); await draw(waagrecht(432, 350, 500)); await trocken();
    assert.deepEqual(await app(() => S.layer.items.map((e) => e.t)), ['g', 's', 's']);
    for (const y of [256, 426]) { const [r, g, b] = await px(425, y); assert.ok(g > r * 1.2 && g > b * 1.2, `grün bei ${y}: ${[r, g, b]}`); }
    // Breite des Übergangs am linken Ende des blauen Strichs, zwischen den Pixeln gerechnet: ganze Pixel zu zählen schwankt mit dem Maustempo
    const breite = async (y) => { const v = []; for (let x = 318; x < 350; x += 1) v.push((await px(x, y, 1))[0]); const a = Math.max(...v), b = Math.min(...v); const bei = (t) => { const g = b + (a - b) * t, i = v.findIndex((q) => q < g); return i - (g - v[i]) / (v[i - 1] - v[i]); }; return bei(0.2) - bei(0.8); };
    const [weich, hart] = [await breite(262), await breite(432)]; assert.ok(weich > hart * 1.4, `weich ${weich}, hart ${hart}`);
  }));

  it('Rückgängig trennt eine Pfütze wieder und sie trocknet zu Ende', mit(async ({ app, draw, farbe, trocken, bild, anders }) => {
    await app(() => A.stelleUhr(60)); await farbe('#b0123f'); await draw(waagrecht(300)); await farbe('#2746b8'); await draw(waagrecht(315)); const zwei = await app(() => S.layer.items[0].c?.length); assert.equal(zwei, 2);
    await app(() => { S.undo(); A.stelleUhr(4); }); assert.deepEqual(await app(() => S.layer.items.map((e) => e.t)), ['s']); await bild(); await trocken(); const a = await bild();
    await app(() => A.vergiss()); await bild(); await trocken(); assert.ok(anders(a, await bild()) < 40); await app(() => S.redo()); await bild(); await trocken(); assert.equal(await app(() => S.layer.items[0].c.length), 2);
  }));

  it('Abbrechen mitten im Strich lässt die nasse Farbe darunter unversehrt', mit(async ({ page, app, draw, farbe, trocken, px }) => {
    await app(() => A.stelleUhr(60)); await farbe('#b0123f'); await draw(waagrecht(300)); await page.mouse.move(300, 300); await page.mouse.down(); await page.mouse.move(400, 330, { steps: 4 }); assert.ok(await app(() => window.krakelo.view.hidden === null && window.krakelo.view.live.items.length === 1), 'die Pfütze bleibt beim Malen stehen');
    await page.keyboard.press('Escape'); await page.mouse.up(); assert.deepEqual(await app(() => [window.krakelo.view.hidden, S.layer.items.length, S.layer.items[0].t]), [null, 1, 's']); await app(() => A.stelleUhr(4)); await trocken(); const [r, g] = await px(400, 300); assert.ok(r > g + 40);
  }));

  it('Vorschau beim Malen: scharf wie das Ergebnis, auch lang, spitz, deckend und auf Ebenen mit Deckkraft', mit(async ({ app }) => {
    const r = await app(async () => {
      const K = window.krakelo, V = K.view, out = {}; K.penSeen = true; A.stelleUhr(5000); document.body.classList.add('zen'); V.overlay = null; V.canvas.setPointerCapture = () => {};
      const ev = (t, x, y) => V.canvas.dispatchEvent(new PointerEvent(t, { pointerId: 7, pointerType: 'pen', clientX: x, clientY: y, pressure: 0.5, buttons: 1, button: t === 'pointermove' ? -1 : 0, bubbles: true })), g = (t) => [600 + (80 + t * 230) * Math.cos(t * 23), 400 + (60 + t * 240) * Math.sin(t * 19)], bild = () => { V.frame(); return V.ctx.getImageData(0, 0, V.canvas.width, V.canvas.height).data; };
      for (const [name, farbe, wet, o] of [['lasierend', '#eaa553', 0.5, 1], ['deckend', '#e6401f', 0.5, 1], ['trocken', '#2746b8', 0, 1], ['Ebene', '#2746b8', 0.5, 0.5]]) {
        S.edit('weg', () => null); S.patchLayer(S.layer.id, { o }); K.setColor(farbe); K.prefs.wet = wet; ev('pointerdown', ...g(0)); for (let i = 1; i <= 150; i++) { ev('pointermove', ...g(i / 150)); if (i % 3 === 0) V.frame(); }
        const a = bild(); ev('pointerup', ...g(1)); const b = bild(); let n = 0, m = 0, s = 0; for (let i = 0; i < a.length; i += 4) { const d = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])); if (d > 60) n++; if (b[i] + b[i + 1] + b[i + 2] < 720) { m++; s += d; } } out[name] = [n / m, s / m, m];
      } return out;
    });
    // Das Ergebnis liegt bis zu einem halben Bildpunkt versetzt, deshalb weichen einzelne Kantenpunkte ab; ein trockener Pinsel hat fast nur Kanten
    for (const [k, [n, s, m]] of Object.entries(r)) assert.ok(m > 20000 && n < 0.02 && s < (k === 'trocken' ? 13 : 4), `${k}: ${n} / ${s} / ${m}`);
  }));

  it('Symmetrie: Nach dem Absetzen bleibt das Gemalte stehen, bis die gemeinsame Pfütze gerechnet ist', mit(async ({ app, page, trocken }) => {
    const r = await app(() => { const K = window.krakelo, V = K.view; K.penSeen = true; Object.assign(K.prefs.sym, { art: 'dreh', n: 5, x: 0, y: 0 }); K.setColor('#b0123f'); V.canvas.setPointerCapture = () => {}; const ev = (t, x, y) => V.canvas.dispatchEvent(new PointerEvent(t, { pointerId: 7, pointerType: 'pen', clientX: x, clientY: y, pressure: 0.5, buttons: 1, button: t === 'pointermove' ? -1 : 0, bubbles: true })), g = (t) => [640 + 260 * t * Math.cos(t * 8), 400 + 260 * t * Math.sin(t * 8)], bild = () => { V.frame(); return V.ctx.getImageData(0, 0, V.canvas.width, V.canvas.height).data; };
      ev('pointerdown', ...g(0.1)); for (let i = 1; i <= 60; i++) ev('pointermove', ...g(0.1 + i / 67)); const a = bild(); ev('pointerup', ...g(1)); V.redraw(); const b = bild(); let n = 0, m = 0; for (let i = 0; i < a.length; i += 4) { if (a[i + 1] < 200) m++; if (Math.abs(a[i + 1] - b[i + 1]) > 30) n++; } return [n, m, S.layer.items[0].c.length]; });
    assert.equal(r[2], 5); assert.ok(r[1] > 20000 && r[0] < r[1] * 0.01, String(r)); await page.waitForTimeout(700); await trocken(); assert.ok(await app(() => { const V = window.krakelo.view; V.redraw(); V.frame(); return !A.laeuft(); }));
  }));

  it('Radieren schneidet scharf, ohne dass der Rest neu ausläuft, und räumt leere Reste weg', mit(async ({ app, set, draw, farbe, trocken, px }) => {
    await farbe('#2746b8'); await draw(waagrecht(300)); await trocken(); const vor = await px(330, 300); await set({ tool: 'radierer', eraserSize: 30 }); await draw((t) => [425, 250 + 100 * t]);
    assert.deepEqual((await px(425, 300)).map(Math.round), [255, 255, 255]); assert.deepEqual(await px(330, 300), vor); assert.equal(await app(() => S.layer.items.length), 1);
    await set({ eraserSize: 110 }); await draw(waagrecht(300, 190, 660), 40); assert.equal(await app(() => S.layer.items.length), 0, 'nichts Unsichtbares bleibt zurück');
  }));

  it('Deckende Farbe deckt Dunkles, lasierende nicht; Wasser hellt auf; trockener Pinsel reißt auf', mit(async ({ app, set, draw, farbe, trocken, px }) => {
    await app(() => S.add([{ id: 'k', t: 'p', m: [1, 0, 0, 1, 0, 0], subs: [{ c: [-300, -300, -300, -300, 300, -300, 300, -300, 300, -300, 300, 0, 300, 0, 300, 0, -300, 0, -300, 0], z: true }], f: '#101830', k: null, s: 0 }]));
    await set({ wet: 0.2 }); await farbe('#e6401f'); await draw(waagrecht(200, 400, 600)); await farbe('#b0123f'); await draw(waagrecht(300, 400, 600));
    await app(() => { window.krakelo.prefs.wet = 0.3; }); await farbe('#2746b8'); await draw(waagrecht(460)); await app(() => { window.krakelo.prefs.wet = 1; }); await draw(waagrecht(560)); await app(() => { window.krakelo.prefs.wet = 0; }); await draw(waagrecht(660, 250, 900)); await trocken();
    const rot = await px(500, 200), karmin = await px(500, 300); assert.ok(rot[0] > 110, `Zinnober deckt: ${rot}`); assert.ok(karmin[0] < 70, `Karmin lasiert: ${karmin}`);
    const satt = await px(425, 460, 8), hell = await px(425, 560, 8); assert.ok(hell[0] > satt[0] + 50, `${satt} / ${hell}`);
    const weiss = await app(() => { const V = window.krakelo.view, d = V.ctx.getImageData(700, 655, 190, 10).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 245) n++; return n / (d.length / 4); }); assert.ok(weiss > 0.05 && weiss < 0.95, `Trockenpinsel ${weiss}`);
  }));

  it('Ausgabe als PNG und SVG enthält die getrocknete Farbe, Gruppe auflösen behält radierte Stellen', mit(async ({ app, set, draw, farbe, trocken }) => {
    await farbe('#b0123f'); await draw(waagrecht(300)); await draw(waagrecht(330));
    const r = await app(async () => {
      const { toPNG, toSVG } = await import('/js/export.js'), lade = async (src) => { const im = new Image(); im.src = src; await im.decode(); const c = document.createElement('canvas'); c.width = 400; c.height = Math.round(400 * im.height / im.width); const x = c.getContext('2d'); x.drawImage(im, 0, 0, c.width, c.height); return [...x.getImageData(200, c.height / 2, 1, 1).data]; };
      const svg = toSVG(S.doc); return { png: await lade(URL.createObjectURL(await toPNG(window.krakelo, S.layers, { px: 800 }))), svg: await lade('data:image/svg+xml,' + encodeURIComponent(svg)), bild: (svg.match(/<image/g) || []).length };
    });
    assert.equal(r.bild, 1); for (const k of ['png', 'svg']) assert.ok(r[k][0] > r[k][1] + 40, `${k}: ${r[k]}`); for (let i = 0; i < 3; i++) assert.ok(Math.abs(r.png[i] - r.svg[i]) < 30, `${r.png} / ${r.svg}`);
    await trocken(); await set({ tool: 'radierer' }); await draw((t) => [425, 250 + 130 * t]); await app(() => { window.krakelo.set('tool', 'auswahl'); S.select([S.layer.items[0].id]); S.ungroup(); });
    assert.deepEqual(await app(() => S.layer.items.map((e) => [e.t, e.weg?.length > 0])), [['s', true], ['s', true]]);
  }));

  it('Vergrößert bleibt die Farbe scharf und lückenlos, mit und ohne Grafikeinheit gleich', mit(async ({ app, draw, farbe, trocken }) => {
    await farbe('#2746b8'); await draw(waagrecht(300)); await farbe('#c09d0c'); await draw(waagrecht(330)); await trocken();
    const r = await app(async () => {
      const B = await import('/js/nassbild.js'), el = S.layer.items[0], b = A.nassBox(el), z = 6, W = 1300, H = 900, S0 = [z, 0, 0, z, 60 - b[0] * z, 60 - b[1] * z], aus = {};
      const male = (extra) => { const c = Object.assign(document.createElement('canvas'), { width: W, height: H }), x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); A.zeichneNass(x, el, S0, { w: W, h: H, spaet: false, ...extra }, 1); return x.getImageData(0, 0, W, H).data; };
      const grob = male({ probe: true }), gl = male({}); B.ohneGL(true); const js = male({}); B.ohneGL(false);
      const blau = (d, i) => 765 - d[i] - d[i + 1] - d[i + 2]; let anders = 0, luecke = 0, farbig = 0; for (let i = 0; i < gl.length; i += 4) { if (Math.max(...[0, 1, 2].map((c) => Math.abs(gl[i + c] - js[i + c]))) > 24) anders++; 
        // Lücke: Papier blitzt durch, wo ringsum Farbe liegt (der Außenrand selbst zählt nicht)
        if ([0, 56, -56, 56 * W, -56 * W, 40 * W + 40, 40 * W - 40, 40 - 40 * W, -40 * W - 40].every((o) => blau(grob, i + o) > 150)) { farbig++; if (blau(gl, i) < 40) luecke++; } }
      // Steilster Anstieg vom Papier in die Farbe, von oben kommend, je Spalte in Bildpunkten: so breit wirkt der Rand
      const breit = (d) => { const l = []; for (let x = 400; x < 1200; x += 20) { let a = -1, e = -1; for (let y = 0; y < H; y++) { const v = blau(d, (y * W + x) * 4); if (a < 0 && v > 25) a = y; if (v > 140) { e = y; break; } } if (e > 0) l.push(e - a); } return l.sort((a, b) => a - b)[l.length >> 1]; };
      return { anders: anders / (W * H), luecke, farbig, grob: breit(grob), gl: breit(gl), js: breit(js) };
    });
    console.log('Rand (Bildpunkte)', JSON.stringify(r)); assert.ok(r.farbig > 1e5); assert.ok(r.anders < 0.004, `Abweichung ${r.anders}`); assert.equal(r.luecke, 0, `Lücken ${r.luecke}`); assert.ok(r.gl <= 5 && r.js <= 5 && r.grob > r.gl * 2, `Rand ${r.grob} -> ${r.gl}, ${r.js}`);
  }));

  it('Symmetrie ergibt eine gemeinsame Pfütze, viele Lasuren blockieren die Bedienung nicht', mit(async ({ app, draw, farbe, trocken }) => {
    await app(() => { const P = window.krakelo.prefs; P.sym = { ...P.sym, art: 'dreh', n: 6, x: 0, y: 0 }; }); await farbe('#2746b8'); await draw((t) => [660 + 80 * t, 400 + 20 * t]); assert.deepEqual(await app(() => [S.layer.items.length, S.layer.items[0].n, S.layer.items[0].c.length > 3]), [1, 1, true]); await trocken();
    const r = await app(async () => {
      const it = Array.from({ length: 60 }, (_, i) => { const p = []; for (let j = 0; j < 30; j++) p.push(j * 8, Math.sin(j / 4 + i) * 20, 0.5); return { id: 'a' + i, t: 's', b: 'aqua', n: 1, w: 0.6, s: 34, l: 2, g: 0.3, c: ['#b0123f', '#2746b8', '#f7e017'][i % 3], m: [1, 0, 0, 1, (i % 6) * 190 - 580, Math.floor(i / 6) * 70 - 330], p }; });
      S.add(it); const V = window.krakelo.view, t = performance.now(); V.redraw(); V.frame(); const erst = performance.now() - t; let max = 0, l = performance.now(); while (A.laeuft() && performance.now() - t < 20000) { await new Promise((ok) => setTimeout(ok)); max = Math.max(max, performance.now() - l); l = performance.now(); } return { erst, max, rest: A.laeuft(), alle: performance.now() - t };
    });
    console.log('60 Lasuren (ms)', JSON.stringify(r)); assert.ok(r.erst < 900, `erstes Bild ${r.erst}`); assert.ok(r.max < 500, `längste Pause ${r.max}`); assert.equal(r.rest, 0);
  }));

  // Zwei übereinanderliegende Züge, ein Umriss und Hilfen zum Ausmessen
  const flicken = (app) => app(async () => {
    const rund = (x, y, r) => { const p = Array.from({ length: 25 }, (_, i) => [x + r * Math.cos((i * Math.PI) / 12), y + r * Math.sin((i * Math.PI) / 12)]); return [{ c: p.flatMap((q, i) => (i ? [...p[i - 1], ...q, ...q] : q)), z: true }]; };
    const zug = (i, c = '#2456a6') => ({ id: 'z' + i, t: 's', m: [1, 0, 0, 1, 0, 0], b: 'aqua', c, s: 34, l: 'auto', g: 0.35, w: 0.7, n: 1 + i * 14, p: [-120, -60 + i * 22, 0.5, 0, -56 + i * 22, 0.5, 120, -60 + i * 22, 0.5] });
    const male = (el, z, mx, my, W = 800, H = 800, extra = {}) => { const c = Object.assign(document.createElement('canvas'), { width: W, height: H }), x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); A.zeichneNass(x, el, [z, 0, 0, z, W / 2 - mx * z, H / 2 - my * z], { w: W, h: H, spaet: false, ...extra }, 1); return x.getImageData(0, 0, W, H).data; };
    window.F = { rund, zug, male, lache: (farbe) => ({ id: 'g', t: 'g', n: 1, m: [1, 0, 0, 1, 0, 0], c: Array.from({ length: 6 }, (_, i) => zug(i, farbe?.(i))) }) };
  });

  it('Flicken: keine Naht bei achtfacher Vergrößerung, ohne Grafikeinheit dasselbe, Threads und Hauptthread rechnen gleich', mit(async ({ app }) => {
    await flicken(app); const r = await app(async () => {
      const B = await import('/js/nassbild.js'), W = 800, z = 8, R = 40, aus = [], g = F.lache((i) => (i < 3 ? '#c8322b' : '#e0a020')), blau = F.lache(), grau = (d, i) => d[i] + d[i + 1] + d[i + 2];
      // Sprung quer über den Umriss gegen denselben Sprung etwas weiter innen und außen
      const sprung = (d, cx, cy, r) => { let s = 0, n = 0; for (let w = 0; w < 6.28; w += 0.004) { const at = (q) => { const x = Math.round(400 + (cx + q * Math.cos(w)) * z), y = Math.round(400 + (cy + q * Math.sin(w)) * z); return x > 0 && y > 0 && x < W && y < W ? (y * W + x) * 4 : -1; }, a = at(r - 0.4), b = at(r + 0.4); if (a < 0 || b < 0) continue; s += Math.abs(grau(d, a) - grau(d, b)); n++; } return s / n; };
      for (const [n, el, s, d] of [['Quelle', blau, F.rund(0, 0, R), [-60, 9.7]], ['glatt', blau, F.rund(0, 0, R), null], ['bunt', g, F.rund(0, 0, R), [-55.5, 0]], ['bunt glatt', g, F.rund(0, 0, R), null]]) { const q = A.flicke(el, s, d), D = F.male(q, z, 0, 0, W, W), roh = F.male(el, z, 0, 0, W, W); aus.push([n, sprung(D, 0, 0, R), (sprung(D, 0, 0, R - 6) + sprung(D, 0, 0, R + 5)) / 2, sprung(roh, 0, 0, R)]); }
      const q = A.flicke(blau, F.rund(100, 20, 40), [-60, 4]), gl = F.male(q, 6, 100, 20); B.ohneGL(true); const js = F.male(q, 6, 100, 20); B.ohneGL(false); let anders = 0; for (let i = 0; i < gl.length; i += 4) if (Math.max(...[0, 1, 2].map((c) => Math.abs(gl[i + c] - js[i + c]))) > 24) anders++;
      const { rechneAus, kannThreads } = await import('/js/werk.js'), ende = (g) => { let r; do r = g.next(); while (!r.done); return r.value; }, hier = ende(A.nassRoh(q)), dort = await rechneAus({ art: 'nass', el: q, q: 1 }, () => A.nassRoh(q), 60); return { aus, anders: anders / 640000, threads: kannThreads(), gleich: hier.cv.length === dort.cv.length && hier.cv.every((v, i) => Math.abs(v - dort.cv[i]) < 2) };
    });
    console.log('Sprung am Umriss, daneben, ohne Flicken', JSON.stringify(r.aus)); for (const [n, an, neben, roh] of r.aus) assert.ok(an < 1.35 * Math.max(neben, roh), `${n}: ${an} / ${neben} / ${roh}`); assert.ok(r.anders < 0.01, `${r.anders}`); assert.ok(r.threads && r.gleich);
  }));

  it('Flicken: neue Farbe auf leerem Papier in Ansicht, PNG und SVG, bis zur Rechnung bleibt das alte Bild stehen', mit(async ({ app, page, trocken, px }) => {
    await flicken(app); await app(() => { const V = window.krakelo.view; V.cam = { x: 0, y: 0, z: 2 }; S.add([F.lache()]); V.frame(); }); await trocken(); const mitte = await page.evaluate(() => window.krakelo.view.toScreen(0, 0)), rechts = await page.evaluate(() => window.krakelo.view.toScreen(152, 0)); const vor = await px(...rechts, 4), innen = await px(...mitte, 8); assert.ok(Math.min(...vor) > 250, `${vor}`);
    // Direkt nach dem Setzen: noch das alte Bild, kein weißes Loch
    const gleich = await app(([x, y]) => { S.edit('Füllen', (e) => A.flicke(e, F.rund(140, 0, 40), [-70, 0])); const V = window.krakelo.view; V.redraw(); V.frame(); const d = V.ctx.getImageData(x * V.dpr, y * V.dpr, 1, 1).data; return [d[0], d[1], d[2]]; }, mitte); assert.ok(gleich.every((v, i) => Math.abs(v - innen[i]) < 60), `${gleich} / ${innen}`);
    await trocken(); const nach = await px(...rechts, 4); assert.ok(nach[0] < 235, `Ansicht ${nach}`);
    const r = await app(async () => {
      const { toPNG, toSVG } = await import('/js/export.js'), lade = async (src) => { const im = new Image(); im.src = src; await im.decode(); const c = document.createElement('canvas'); c.width = 600; c.height = Math.round((600 * im.height) / im.width); const x = c.getContext('2d'); x.drawImage(im, 0, 0, c.width, c.height); return x.getImageData(0, 0, c.width, c.height); };
      const a = await lade(URL.createObjectURL(await toPNG(window.krakelo, S.layers, { px: 1200 }))), b = await lade('data:image/svg+xml,' + encodeURIComponent(toSVG(S.doc))); let s = 0; for (let i = 0; i < a.data.length; i += 4) s += Math.abs(a.data[i] - b.data[i]); return { gross: [a.width, a.height, b.width, b.height], ab: s / (a.data.length / 4) };
    }); assert.ok(Math.abs(r.gross[1] - r.gross[3]) <= 1, `${r.gross}`); assert.ok(r.ab < 6, `PNG gegen SVG ${r.ab}`);
    await app(() => { S.undo(); }); await trocken(); assert.ok(Math.min(...(await px(...rechts, 4))) > 250);
  }));

  it('Flicken: Neues läuft nicht mehr mit geflickter Farbe zusammen, mit ungeflickter schon', mit(async ({ app, draw, farbe }) => {
    await flicken(app); await app(() => A.stelleUhr(400)); await farbe('#b0123f'); await draw(waagrecht(300)); await draw(waagrecht(315)); assert.deepEqual(await app(() => S.layer.items.map((e) => e.t)), ['g']);
    await app(() => { S.edit('Füllen', (e) => { const b = A.nassBox(e); return A.flicke(e, F.rund((b[0] + b[2]) / 2, (b[1] + b[3]) / 2, 9), null); }); }); assert.ok(await app(() => S.layer.items[0].fl.length === 1)); await draw(waagrecht(308)); assert.deepEqual(await app(() => S.layer.items.map((e) => [e.t, !!e.fl])), [['g', true], ['s', false]]);
  }));
});
