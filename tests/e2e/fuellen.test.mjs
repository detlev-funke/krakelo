// Füllwerkzeug: Grenzarten, Lücken, große und offene Flächen, dichte Ränder, Nachregeln, Inhalte, Motive und Export.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mitApp, devices } from './helfer.mjs';

const ROT = '#d23c32', BLAU = '#1f2a6b', GELB = '#f6cf2d', GRUEN = '#5fa83b', rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const nah = (a, h, t = 14) => rgb(h).every((v, i) => Math.abs(v - a[i]) <= t);
const mit = (f, o) => () => mitApp(async (q) => {
  const { page, app, set, draw } = q; await app(() => { const K = window.krakelo; window.S = K.store; window.V = K.view; window.F = K.tools.fuellen; S.setPaper({ k: 'blank', c: '#ffffff' }); K.prefs.level = 0; K.prefs.holdShape = false; });
  const ruhig = () => page.waitForFunction(() => window.F.zahl === 0 && !document.querySelector('#arbeit:not([hidden])'), null, { timeout: 60000 });
  const wahl = (o) => app((o) => { const K = window.krakelo, { schwelle, ...r } = o; Object.assign(K.prefs.fuellen, r); Object.assign(K.prefs.fuellen.schwelle, schwelle); K.set('fuellen', K.prefs.fuellen); }, o);
  // Ringe entstehen aus Punkten statt mit der Maus: gleich auf jedem Rechner und schnell
  const ring = (x, y, r, { luecke = 0, c = BLAU, s = 6, o, b = 'fine' } = {}) => app(([x, y, r, l, c, s, o, b]) => { const z = V.cam.z, p = []; for (let i = 0; i <= 120; i++) { const a = l / 2 / r + (i / 120) * (2 * Math.PI - l / r); p.push(Math.cos(a) * r, Math.sin(a) * r, 0.5); } const e = { id: 'r' + Math.random().toString(36).slice(2), t: 's', m: [1 / z, 0, 0, 1 / z, ...V.toWorld(x, y)], p, b, c, s, l: 0, g: 0, ...(o && { o }) }; S.add([e]); return e.id; }, [x, y, r, luecke, c, s, o, b]);
  const fuell = async (x, y, c) => { await set({ tool: 'fuellen', ...(c && { color: c }) }); await page.mouse.click(x, y); await ruhig(); };
  const px = (...p) => app((p) => { V.redraw(); V.frame(); return p.map(([x, y]) => [...V.ctx.getImageData(Math.round(x * V.dpr), Math.round(y * V.dpr), 1, 1).data].slice(0, 3)); }, p);
  const cam = (o) => app((o) => { V.setCam(o); V.redraw(); V.frame(); }, o), flaechen = () => app(() => S.layers.flatMap((l) => l.items).filter((e) => e.fu).map((e) => e.fu.a)), meldung = () => app(() => document.getElementById('toasts').textContent);
  await f({ ...q, ruhig, wahl, ring, fuell, px, cam, flaechen, meldung }); assert.deepEqual(q.errors, []);
}, o);

describe('Füllen', { concurrency: 2 }, () => {
  it('Antippen füllt bis zur Linie, liegt unter ihr und ist ein Schritt', mit(async ({ app, ring, fuell, px, flaechen }) => {
    await ring(500, 400, 120); await fuell(500, 400, ROT);
    const [mitte, linie, aussen] = await px([540, 430], [620, 400], [660, 400]); assert.ok(nah(mitte, ROT)); assert.ok(nah(linie, BLAU)); assert.deepEqual(aussen, [255, 255, 255]); assert.deepEqual(await app(() => S.layer.items.map((e) => e.t)), ['p', 's']);
    await app(() => S.undo()); assert.deepEqual((await px([540, 430]))[0], [255, 255, 255]); await app(() => S.redo()); assert.ok(nah((await px([540, 430]))[0], ROT));
    await fuell(460, 380, GELB); assert.equal((await flaechen()).length, 1, 'noch einmal gefüllt: umgefärbt statt gestapelt'); assert.ok(nah((await px([540, 430]))[0], GELB)); await app(() => S.undo()); assert.ok(nah((await px([540, 430]))[0], ROT));
  }));

  it('Zwischen Füllung und Linie bleibt bei keinem Zoom Papier stehen', mit(async ({ app, ring, fuell }) => {
    for (const [i, art] of [{}, { b: 'feder' }, { s: 1.2 }, { b: 'feder', s: 2.5, c: '#5b6275' }].entries()) { await ring(200 + i * 230, 400, 90, art); await fuell(200 + i * 230, 400, ROT); }
    // Verglichen wird mit einer vollkommenen Scheibe, die genau bis zur Mitte der Linie reicht: Heller als dort darf es innen nirgends sein, und außen nirgends farbiger
    const r = await app(async () => {
      const { drawEl } = await import('/js/scene.js'), echt = S.layers, K = 0.5522847498 * 90, scheibe = (x, y) => [{ c: [90, 0, 90, K, K, 90, 0, 90, 0, 90, -K, 90, -90, K, -90, 0, -90, 0, -90, -K, -K, -90, 0, -90, 0, -90, K, -90, 90, -K, 90, 0].map((v, i) => v + (i % 2 ? y : x)), z: true }];
      const ideal = echt.map((l) => ({ ...l, items: l.items.map((e) => (e.fu ? { ...e, m: [1, 0, 0, 1, 0, 0], subs: scheibe(Math.round((e.m[4] + 440) / 230) * 230 - 440, 0) } : e)) })), out = [];
      // Mit drawEl statt über die Ansicht: Die zeichnet unter Last vorübergehend gröber
      const c = Object.assign(document.createElement('canvas'), { width: 620, height: 620 }), g = c.getContext('2d', { willReadFrequently: true });
      const bild = (layers, x, y, z, w) => { g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#fff'; g.fillRect(0, 0, 620, 620); for (const e of layers[0].items) drawEl(g, e, [z, 0, 0, z, 310 - x * z, 310 - y * z], { w: 620, h: 620, dpr: 1, assets: () => null }); const L = [], R = Math.min(300, Math.max(6, 14 * z)); for (let q = -R; q <= R; q += 0.5) L.push(g.getImageData(Math.round(310 + Math.cos(w) * q), Math.round(310 + Math.sin(w) * q), 1, 1).data[1]); return L; };
      for (const z of [0.3, 1, 2.7, 9, 60]) for (let i = 0; i < 4; i++) for (const w of [0.2, 0.7, 1.9, 3.3, 5]) { const x = i * 230 - 440 + Math.cos(w) * 90, y = Math.sin(w) * 90, a = bild(echt, x, y, z, w), b = bild(ideal, x, y, z, w), n = a.length >> 1; let spalt = 0, schatten = 0; for (let k = 0; k < a.length; k++) if (k <= n) spalt = Math.max(spalt, a[k] - b[k]); else schatten = Math.max(schatten, b[k] - a[k]); out.push([z, i, w, spalt, schatten]); }
      return out;
    }); for (const [z, i, w, spalt, schatten] of r) { assert.ok(spalt < 26, `Spalt bei Zoom ${z}, Ring ${i}, Winkel ${w}: ${spalt}`); assert.ok(schatten < 70, `Schatten bei Zoom ${z}, Ring ${i}, Winkel ${w}: ${schatten}`); }
  }));

  it('Grenze Farbe: Schwellwert entscheidet, ob ähnliche Farben dazugehören', mit(async ({ app, page, ruhig, wahl, fuell, px }) => {
    await app(() => { const R = (x, c, i) => ({ id: 'f' + i, t: 'p', m: [1, 0, 0, 1, x, -100], subs: [{ c: [0, 0, 0, 0, 100, 0, 100, 0, 100, 0, 100, 200, 100, 200, 100, 200, 0, 200, 0, 200], z: true }], f: c, k: null, s: 0 }); S.add([R(-200, '#4080c0', 1), R(-100, '#4c8cc8', 2), R(0, '#c08040', 3), R(160, '#4080c0', 4)]); });
    await wahl({ schwelle: { farbe: 2 } }); await fuell(490, 400, GRUEN); let p = await px([490, 400], [590, 400], [690, 400], [850, 400]); assert.ok(nah(p[0], GRUEN)); assert.ok(nah(p[1], '#4c8cc8')); assert.ok(nah(p[2], '#c08040')); assert.ok(nah(p[3], '#4080c0'));
    // Nachregeln: der Regler im Dock ändert dieselbe Füllung, ein Zug ist ein Schritt
    const n = await app(() => S.undoStack.length), regler = page.locator('#dock input[type=range]'); await regler.evaluate((i) => { for (const v of [5, 8, 12]) { i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); } }); await ruhig();
    p = await px([490, 400], [590, 400], [690, 400], [850, 400]); assert.ok(nah(p[0], GRUEN)); assert.ok(nah(p[1], GRUEN), 'jetzt gehört das ähnliche Blau dazu'); assert.ok(nah(p[2], '#c08040')); assert.equal(await app(() => S.undoStack.length), n + 1);
    await wahl({ alle: true }); await app(() => F.regle('alle')); await ruhig(); p = await px([490, 400], [850, 400]); assert.ok(nah(p[1], GRUEN), 'alle gleichen Farben, auch getrennt'); await app(() => { S.undo(); S.undo(); }); assert.ok(nah((await px([590, 400]))[0], '#4c8cc8')); assert.ok(nah((await px([490, 400]))[0], GRUEN));
  }));

  it('Grenze Kanten läuft über weiche Übergänge und hält an harten', mit(async ({ app, wahl, fuell, px }) => {
    // Als Bild, denn eigene Füllungen zählen als eine Farbe
    await app(async () => { const c = document.createElement('canvas'); c.width = 600; c.height = 200; const x = c.getContext('2d'), g = x.createLinearGradient(0, 0, 600, 0); g.addColorStop(0, '#203080'); g.addColorStop(1, '#e0f0ff'); x.fillStyle = g; x.fillRect(0, 0, 600, 200); x.fillStyle = '#d23c32'; x.fillRect(400, 0, 30, 200); const src = c.toDataURL(); S.doc.assets.b = { src, w: 600, h: 200 }; await window.krakelo.imageReady('b'); S.commit('x', { layers: S.layers.map((l) => ({ ...l, items: [{ id: 'b', t: 'i', a: 'b', w: 600, h: 200, m: [1, 0, 0, 1, -300, -100] }] })) }); });
    await wahl({ grenze: 'farbe' }); await fuell(500, 400, GRUEN); let p = await px([500, 400], [360, 400], [700, 400]); assert.ok(nah(p[0], GRUEN)); assert.ok(!nah(p[1], GRUEN) && !nah(p[2], GRUEN), 'Farbe endet im Verlauf'); await app(() => S.undo());
    await wahl({ grenze: 'kanten' }); await fuell(500, 400, GRUEN); p = await px([360, 400], [500, 330], [725, 400], [755, 400], [900, 400], [500, 250]); assert.ok(nah(p[0], GRUEN)); assert.ok(nah(p[1], GRUEN)); assert.ok(nah(p[2], GRUEN), 'über den ganzen Verlauf'); assert.ok(nah(p[3], ROT), 'die harte Kante hält'); assert.ok(!nah(p[4], GRUEN)); assert.deepEqual(p[5], [255, 255, 255]);
  }));

  it('Grenze Linien hält an allem Gezeichneten, dessen Deckkraft über dem Schwellwert liegt', mit(async ({ ring, wahl, fuell, px, app }) => {
    await ring(500, 400, 180, { c: GRUEN }); await ring(500, 400, 90, { c: '#aaaaaa', o: 0.25 }); await wahl({ grenze: 'linien', schwelle: { linien: 40 } }); await fuell(500, 400, ROT); let p = await px([500, 400], [630, 400], [680, 400], [720, 400]);
    assert.ok(nah(p[0], ROT)); assert.ok(nah(p[1], ROT), 'die blasse Linie hält nicht'); assert.ok(nah(p[2], GRUEN)); assert.deepEqual(p[3], [255, 255, 255]); await app(() => S.undo());
    await wahl({ schwelle: { linien: 10 } }); await fuell(500, 400, ROT); p = await px([500, 400], [630, 400]); assert.ok(nah(p[0], ROT)); assert.deepEqual(p[1], [255, 255, 255], 'jetzt hält sie');
  }));

  it('Lücken schließen: erst offen mit Hinweis, dann nachträglich dicht', mit(async ({ ring, fuell, px, app, page, ruhig, meldung }) => {
    await ring(500, 400, 120, { luecke: 26 }); await fuell(500, 400, ROT); let p = await px([500, 400], [800, 400], [500, 100]); assert.ok(p.every((v) => nah(v, ROT))); assert.match(await meldung(), /nach außen offen/);
    await page.click('#t-fuellen'); await page.locator('#panel').getByRole('slider', { name: 'Lücken schließen' }).evaluate((i) => { i.value = 30; i.dispatchEvent(new Event('input', { bubbles: true })); }); await ruhig();
    p = await px([500, 400], [600, 440], [410, 330], [700, 400], [500, 100]); assert.ok(p.slice(0, 3).every((v) => nah(v, ROT))); assert.deepEqual(p.slice(3), [[255, 255, 255], [255, 255, 255]]); assert.deepEqual(await app(() => S.layer.items.map((e) => e.t)), ['p', 's']);
    await app(() => S.undo()); assert.ok(nah((await px([800, 400]))[0], ROT)); await app(() => S.undo()); assert.deepEqual((await px([500, 400]))[0], [255, 255, 255]);
  }));

  it('Die Füllung geht über den Bildschirmrand hinaus weiter, eng wie weit', mit(async ({ app, ring, fuell, px, cam }) => {
    await ring(640, 400, 3000, { s: 20 }); await ring(900, 400, 60); await fuell(640, 400, ROT); await cam({ x: 0, y: 0, z: 0.1 }); let p = await px([640, 400], [640, 150], [900, 400], [380, 400], [640, 60]); assert.ok(p.slice(0, 4).every((v) => nah(v, ROT)), JSON.stringify(p)); assert.deepEqual(p[4], [255, 255, 255]);
    await cam({ x: 260, y: 0, z: 1 }); assert.deepEqual((await px([640, 400]))[0], [255, 255, 255], 'der kleine Ring bleibt frei');
    // Offene Zeichnung bei starkem Zoom: über Sichtbares und Rahmen hinaus
    await app(() => { while (S.undoStack.length) S.undo(); }); await cam({ x: 0, y: 0, z: 1 }); await fuell(640, 400, GELB); const b = await app(() => { const s = S.layer.items[0].subs[0].c; return [Math.min(...s.filter((_, i) => !(i % 2))), Math.max(...s.filter((_, i) => !(i % 2)))]; }); assert.ok(b[0] < -800 && b[1] > 800, String(b));
  }));

  it('Tief hineingezoomt bleibt der Umriss genau und das Muster scharf', mit(async ({ app, ring, fuell, wahl, px, cam }) => {
    await cam({ x: 1234.5, y: -987.25, z: 2e6 }); await ring(500, 400, 120); await wahl({ inhalt: 'schraffur', w: 0, g: 40, d: 0.5 }); await fuell(500, 400, ROT); const reihe = await px(...Array.from({ length: 80 }, (_, i) => [500, 360 + i])), rot = reihe.filter((v) => nah(v, ROT)).length; assert.ok(rot > 34 && rot < 46, `halb gedeckt: ${rot}`); assert.ok(reihe.filter((v) => !nah(v, ROT) && !nah(v, '#ffffff')).length < 8, 'harte Kanten');
    // Zehntausendfach näher: eine Streifenkante läuft als einziger, sauberer Übergang durchs Bild
    const y = await app(() => V.toWorld(500, 400 + 10)[1] - 0); await cam({ x: 1234.5 - 140 / 2e6, y, z: 2e10 }); const tief = await px([300, 100], [300, 395], [900, 395], [300, 700]); assert.ok(tief.every((v) => nah(v, ROT) || nah(v, '#ffffff'))); assert.deepEqual(tief[1], tief[2]);
  }));

  it('Inhalte: Regler ändern die letzte Füllung, Muster überstehen Speichern, PNG, Druck und SVG', mit(async ({ app, page, ring, fuell, wahl, ruhig }) => {
    const arten = ['voll', 'lin', 'rad', 'schraffur', 'kreuz', 'punkte', 'wellen', 'karo', 'ziegel', 'waben']; let i = 0;
    for (const a of arten) { const x = 180 + (i % 5) * 200, y = 230 + Math.floor(i / 5) * 200; await ring(x, y, 80); await wahl({ inhalt: a, g: 24, w: 30, d: 0.3, grund: i % 2 === 0, h: '#fff3c4' }); await fuell(x, y, ROT); i++; }
    const vorher = await app(() => S.layer.items.filter((e) => e.fu).map((e) => [e.fu.a, e.fu.g ?? null])); assert.equal(vorher.length, 10); await page.click('#t-fuellen'); const g = page.locator('#panel').getByRole('slider', { name: 'Größe' }), n = await app(() => S.undoStack.length);
    await g.evaluate((r) => { for (const v of [600, 640]) { r.value = v; r.dispatchEvent(new Event('input', { bubbles: true })); } }); const nachher = await app(() => S.layer.items.filter((e) => e.fu).map((e) => [e.fu.a, e.fu.g ?? null])); assert.ok(nachher.find((v) => v[0] === 'waben')[1] > 40); assert.deepEqual(nachher.filter((v) => v[0] !== 'waben'), vorher.filter((v) => v[0] !== 'waben')); assert.equal(await app(() => S.undoStack.length), n + 1); await ruhig();
    const r = await app(async () => {
      const F = await import('/js/format.js'), X = await import('/js/export.js'), K = window.krakelo, rund = F.parse(F.stringify([S.doc]))[0], gleich = JSON.stringify(rund.layers[0].items.map((e) => [e.t, e.fu, e.f])) === JSON.stringify(S.layer.items.map((e) => [e.t, e.fu, e.f]));
      const png = await createImageBitmap(await X.makeFile(K, 'png')), druck = await createImageBitmap(await X.makeDruck(K, { breite: 15, dpi: 300 })), svg = await (await X.makeFile(K, 'svg')).text(), im = new Image(); im.src = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' })); await im.decode();
      const daten = (q) => { const c = document.createElement('canvas'); c.width = 1000; c.height = Math.round((1000 * png.height) / png.width); const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(q, 0, 0, c.width, c.height); return x.getImageData(0, 0, c.width, c.height).data; }, a = daten(png), b = daten(im), d = daten(druck); let anders = 0, gedruckt = 0, rot = 0; for (let i = 0; i < a.length; i += 4) { if (Math.abs(a[i + 1] - b[i + 1]) > 70) anders++; if (Math.abs(a[i + 1] - d[i + 1]) > 70) gedruckt++; if (a[i] > 180 && a[i + 1] < 90) rot++; }
      return { gleich, anders: anders / (a.length / 4), gedruckt: gedruckt / (a.length / 4), rot: rot / (a.length / 4), klar: !/NaN|undefined/.test(svg), clip: /clipPath/.test(svg) && /linearGradient/.test(svg) && /radialGradient/.test(svg) };
    }); assert.ok(r.gleich, 'Speichern und Laden'); assert.ok(r.klar && r.clip); assert.ok(r.rot > 0.05, `rot ${r.rot}`); assert.ok(r.anders < 0.02, `PNG und SVG unterscheiden sich in ${(r.anders * 100).toFixed(1)} %`); assert.ok(r.gedruckt < 0.02, `Druck weicht in ${(r.gedruckt * 100).toFixed(1)} % ab`);
  }));

  it('Motiv: Auswahl samt Bild wird Kachel, lässt sich einpassen und bleibt erhalten', mit(async ({ app, page, ring, fuell, px, ruhig, flaechen }) => {
    await app(async () => { const c = document.createElement('canvas'); c.width = c.height = 40; const x = c.getContext('2d'); x.fillStyle = '#5fa83b'; x.fillRect(0, 0, 40, 40); x.fillStyle = '#d23c32'; x.fillRect(20, 0, 20, 40); S.doc.assets.k = { src: c.toDataURL(), w: 40, h: 40 }; await window.krakelo.imageReady('k'); S.add([{ id: 'k', t: 'i', a: 'k', w: 40, h: 40, m: [1, 0, 0, 1, -600, 250] }]); window.krakelo.set('tool', 'auswahl'); S.select(['k']); });
    await page.locator('#dock').getByLabel('Als Füllmotiv nehmen').click(); await page.locator('#panel').getByText('Auswahl als Motiv nehmen').click(); await page.waitForFunction(() => window.krakelo.prefs.tool === 'fuellen'); await ring(600, 300, 150); await app(() => { window.krakelo.prefs.fuellen.ab = 0; }); await fuell(600, 300);
    const reihe = await px(...Array.from({ length: 160 }, (_, i) => [520 + i, 300])), g = reihe.filter((v) => nah(v, GRUEN)).length, r = reihe.filter((v) => nah(v, ROT)).length; assert.ok(g > 60 && g < 90 && r > 60 && r < 90, `${g} grün, ${r} rot`); const wechsel = reihe.filter((v, i) => i && (v[0] > 150) !== (reihe[i - 1][0] > 150)).length; assert.ok(wechsel >= 6 && wechsel <= 9, `${wechsel} Wechsel`);
    await page.locator('#panel').isVisible() || await page.click('#t-fuellen'); await page.locator('#panel').getByText('Einpassen').click(); await ruhig(); const p = await px([480, 300], [580, 300], [620, 300], [720, 300]); assert.ok(nah(p[0], GRUEN) && nah(p[1], GRUEN) && nah(p[2], ROT) && nah(p[3], ROT));
    // Das Original ist weg, das Motiv samt Bild bleibt in der Datei und im SVG
    const da = await app(async () => { S.edit('Weg', (e) => (e.id === 'k' ? null : e)); const F = await import('/js/format.js'), X = await import('/js/export.js'), d = F.parse(F.stringify([S.doc]))[0], svg = await (await X.makeFile(window.krakelo, 'svg')).text(); return [Object.keys(d.assets), d.layers[0].items.find((e) => e.fu).fu.c[0].t, /<image /.test(svg)]; }); assert.deepEqual(da, [['k'], 'i', true]); assert.deepEqual(await flaechen(), ['motiv']);
  }));

  it('Aquarell und Acryl: füllen bis unter die Linie, lassen sich verstellen, weiterbearbeiten und umwandeln', mit(async ({ app, page, ring, fuell, wahl, ruhig, px, draw, set }) => {
    const fertig = async () => { await ruhig(); await app(async () => { const { rechnet } = await import('/js/standbild.js'); for (let still = 0; still < 4; ) { await new Promise((ok) => setTimeout(ok, 60)); still = rechnet() || V.dirty || V.bald ? 0 : still + 1; } }); }, sorten = () => app(() => S.layer.items.filter((e) => e.t !== 's').map((e) => e.fu?.a || `${e.ops[0][1].art} ${e.ops.length} ${e.form ? 'fest' : 'frei'}`));
    await ring(350, 300, 110); await ring(700, 300, 110); await wahl({ inhalt: 'aqua', nass: 0.6, wolken: 0 }); await fuell(350, 300, ROT); await wahl({ inhalt: 'acryl', gart: 'marmor', gfarben: ['#ffffff', '#1488c4'], gg: 50 }); await fuell(700, 300, '#0c3a5c'); await fertig(); assert.deepEqual((await sorten()).sort(), ['aqua', 'marmor 1 fest']);
    // Rundum bis an die Linie bunt und dahinter leer
    const um = (x, r) => Array.from({ length: 24 }, (_, i) => [x + Math.cos(i * 0.2618) * r, 300 + Math.sin(i * 0.2618) * r]); for (const v of await px(...um(350, 104))) assert.ok(v[0] - v[1] > 60, `Aquarell am Rand: ${v}`); for (const x of [350, 700]) for (const v of await px(...um(x, 117))) assert.deepEqual(v, [255, 255, 255]);
    const innen = await px(...um(700, 60), ...um(700, 90)); assert.ok(innen.some((v) => nah(v, '#0c3a5c')) && innen.some((v) => !nah(v, '#0c3a5c')));
    // Der Regler ändert die letzte Füllung, das Aquarell bleibt
    await page.locator('#panel').isVisible() || await page.click('#t-fuellen'); await page.locator('#panel').getByText('Ringe', { exact: true }).click(); assert.deepEqual((await sorten()).sort(), ['aqua', 'schicht 1 fest']); await page.locator('#panel').getByText('Neu mischen').click(); await page.locator('#panel').getByText('Am Rand abschneiden').click(); assert.ok((await sorten()).includes('schicht 1 frei')); await page.locator('#panel').getByText('Am Rand abschneiden').click();
    // Weiter ziehen: Der Umriss hält auch dabei dicht. Daneben entsteht ein eigener Guss
    await page.keyboard.press('Escape'); await set({ tool: 'acryl' }); await app(() => { window.krakelo.prefs.acryl.art = 'ziehen'; }); await draw((t) => [660 + 130 * t, 300]); await fertig(); const nach = (await sorten()).find((v) => v.startsWith('schicht')); assert.ok(+nach.split(' ')[1] > 1 && nach.endsWith('fest'), nach); for (const v of await px(...um(700, 117))) assert.deepEqual(v, [255, 255, 255]);
    const vor = +nach.split(' ')[1]; await app(() => { const T = window.krakelo.tools.fuellen; T.aendere({ ...T.P, gart: 'zellen' }, null, ['gart']); }); assert.ok((await sorten()).includes(`zellen ${vor} fest`), 'spätere Züge bleiben erhalten'); await app(() => { window.krakelo.prefs.acryl.art = 'giessen'; }); await page.mouse.move(700, 450); await page.mouse.down(); await page.waitForTimeout(150); await page.mouse.up(); await fertig(); assert.equal((await app(() => S.layer.items.filter((e) => e.t === 'a').length)), 2);
    // Umwandeln, umfärben, zurücknehmen
    await app(() => { const K = window.krakelo; K.set('tool', 'auswahl'); S.select(S.layer.items.filter((e) => e.fu || e.form).map((e) => e.id)); const T = K.tools.fuellen, W = T.liesAus(...T.gewaehlt()[0]); T.aendere({ ...W, inhalt: 'acryl', gart: 'voll', ab_rand: true }, null); K.recolor('#5fa83b'); }); await fertig(); for (const v of await px([350, 300], [700, 250])) assert.ok(nah(v, GRUEN), `${v}`); await app(() => { const T = window.krakelo.tools.fuellen; T.aendere({ ...T.P, inhalt: 'voll' }, null); }); assert.equal(await app(() => S.layer.items.filter((e) => e.fu?.a === 'voll').length), 2); await app(() => { S.undo(); S.undo(); S.undo(); }); assert.ok((await sorten()).includes('aqua'));
  }));

  it('Aquarell und Acryl: Radieren, PNG, Druck und SVG stimmen überein, beim Hineinzoomen bleibt der Rand scharf', mit(async ({ app, ring, fuell, wahl, ruhig, set, draw, px, page }) => {
    await ring(350, 300, 110); await ring(700, 300, 110); await wahl({ inhalt: 'aqua', nass: 0.7 }); await fuell(350, 300, ROT); await wahl({ inhalt: 'acryl', gart: 'zellen', gfarben: ['#ffffff', '#1488c4'], gg: 50 }); await fuell(700, 300, '#0c3a5c'); await ruhig(); await app(() => { window.krakelo.prefs.eraser = 'spur'; }); await set({ tool: 'radierer' }); await draw((t) => [200 + 650 * t, 300]); await ruhig();
    assert.deepEqual(await px([350, 300], [700, 300]), [[255, 255, 255], [255, 255, 255]]);
    const r = await app(async () => {
      const X = await import('/js/export.js'), K = window.krakelo, png = await createImageBitmap(await X.makeFile(K, 'png')), druck = await createImageBitmap(await X.makeDruck(K, { breite: 15, dpi: 200 })), im = new Image(); im.src = URL.createObjectURL(await X.makeFile(K, 'svg')); await im.decode();
      const daten = (q) => { const c = document.createElement('canvas'); c.width = 600; c.height = Math.round((600 * png.height) / png.width); const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(q, 0, 0, c.width, c.height); return x.getImageData(0, 0, c.width, c.height).data; }, a = daten(png), anders = (b) => { let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) > 60 || Math.abs(a[i + 1] - b[i + 1]) > 60) n++; return n / (a.length / 4); }; let bunt = 0; for (let i = 0; i < a.length; i += 4) if (a[i + 1] < 200) bunt++; return { svg: anders(daten(im)), druck: anders(daten(druck)), bunt: bunt / (a.length / 4) };
    }); assert.ok(r.bunt > 0.3, `bunt ${r.bunt}`); assert.ok(r.svg < 0.02, `SVG weicht in ${(r.svg * 100).toFixed(1)} % ab`); assert.ok(r.druck < 0.02, `Druck weicht in ${(r.druck * 100).toFixed(1)} % ab`);
    // Ohne Linie liegt der Umriss offen: Quer dazu wechselt die Farbe bei jedem Zoom innerhalb von drei Gerätepixeln
    const breit = await app(async () => { const { drawEl } = await import('/js/scene.js'), out = []; for (const e of S.layer.items.filter((x) => x.fu || x.form)) for (const z of [1, 6, 40, 900]) { const c = Object.assign(document.createElement('canvas'), { width: 60, height: 60 }), g = c.getContext('2d', { willReadFrequently: true }), subs = e.form || e.subs, b = (await import('/js/flaeche.js')).ringe(subs), y = b.b[1]; let x = 0; for (const p of b.r) for (let i = 0; i < p.length; i += 2) if (p[i + 1] === y) x = p[i]; const [wx, wy] = [e.m[0] * x + e.m[4], e.m[3] * y + e.m[5]]; g.fillStyle = '#fff'; g.fillRect(0, 0, 60, 60); drawEl(g, e, [z, 0, 0, z, 30.5 - wx * z, 30 - wy * z], { w: 60, h: 60, dpr: 1, assets: () => null }); const s = []; for (let q = 0; q < 60; q++) s.push(g.getImageData(30, q, 1, 1).data[1]); out.push([e.t, z, s.slice(0, 28).every((v) => v === 255), s.slice(32).every((v) => v < 254) || e.t === 'a']); } return out; }); for (const [t, z, aussen, innen] of breit) assert.ok(aussen && innen, `${t} bei Zoom ${z}: außen leer ${aussen}, innen gefüllt ${innen}`); void page;
  }));

  const kringel = async (page, x, y, r) => { await page.mouse.move(x + r, y); await page.mouse.down(); for (let i = 1; i <= 30; i++) await page.mouse.move(x + Math.cos((i * Math.PI) / 15) * r, y + Math.sin((i * Math.PI) / 15) * r); await page.mouse.up(); };
  it('Umgebung mit Acryl: Radiertes schließt sich, ein weggenommener Fleck bleibt weg, alles ist ein Schritt', mit(async ({ app, page, set, ruhig, px, wahl }) => {
    const da = () => app(() => S.layer.items.map((e) => [e.t, e.weg?.length || 0, !!e.form])), giess = (ops, weg) => app(([ops, weg]) => { S.edit('leer', () => []); const z = V.cam.z; S.add([{ id: 'guss', t: 'a', m: [1 / z, 0, 0, 1 / z, ...V.toWorld(600, 400)], ops, mi: 0, kr: 0.6, weg }]); }, [ops, weg]);
    await wahl({ inhalt: 'umgebung', umart: 'auto', umraum: true }); await set({ tool: 'fuellen' });
    // Grenze zwischen Rot und Blau bei x = 600, dort wurde radiert
    const zwei = [[0, 0, 0, 3000, BLAU], [0, 1000, 0, 1000, ROT]]; await giess(zwei, [0, 0, 20]); await kringel(page, 600, 400, 45); await ruhig(); assert.deepEqual(await da(), [['a', 0, false]]); await page.mouse.move(5, 300);
    await page.waitForTimeout(600); let [l, r] = await px([585, 400], [618, 400]); assert.ok(nah(l, BLAU) && nah(r, ROT), `${l} ${r}`); await app(() => S.undo()); assert.deepEqual(await da(), [['a', 3, false]]); await app(() => S.redo()); assert.deepEqual(await da(), [['a', 0, false]]);
    // Zweite Lösung: neue Farbe in der Lücke statt der alten. Zurück geht es wieder in einem Schritt
    await app(() => S.undo()); await kringel(page, 600, 400, 45); await ruhig(); await app(() => F.variante()); await ruhig(); let d = await da(); assert.ok(d.length > 1 && d[0][1] === 3 && d.slice(1).every((e) => e[0] === 'a' && e[2]), JSON.stringify(d)); await page.waitForTimeout(600);
    for (const p of await px([600, 385], [600, 400], [600, 415], [588, 400], [612, 400])) assert.ok(nah(p, BLAU, 60) || nah(p, ROT, 60) || (p[0] < 235 && p[1] < 80), `Papier: ${p}`); await app(() => S.undo()); assert.deepEqual(await da(), [['a', 3, false]]);
    // Ein gelber Fleck, der wegradiert wurde, kommt nicht zurück
    await giess([[0, 0, 0, 200, BLAU], [0, 0, 0, 16, GELB]], [0, 0, 22]); await kringel(page, 600, 400, 45); await ruhig(); await page.waitForTimeout(600); [l, r] = await px([600, 400], [612, 400]); assert.ok(nah(l, BLAU) && nah(r, BLAU), `${l} ${r}`);
    // Unversehrt: Der Fleck darin wird durch die Umgebung ersetzt
    await giess([[0, 0, 0, 200, BLAU], [0, 0, 0, 16, GELB]]); await kringel(page, 600, 400, 45); await ruhig(); await page.waitForTimeout(600); [l] = await px([600, 400]); assert.ok(nah(l, BLAU), `${l}`);
  }));
  it('Umgebung mit Aquarell: Die Lücke schließt sich im Element selbst, in einem Schritt', mit(async ({ app, page, set, ruhig, px, wahl }) => {
    await wahl({ inhalt: 'umgebung', umart: 'auto', umraum: true }); await set({ tool: 'fuellen' });
    await app(() => { const z = V.cam.z, p = []; for (let i = 0; i <= 40; i++) p.push(-160 + i * 8, 0, 0.6); S.add([{ id: 'wasser', t: 's', m: [1 / z, 0, 0, 1 / z, ...V.toWorld(600, 400)], p, b: 'aqua', c: '#2a6fb0', s: 150, l: 1, g: 0, w: 0.5, n: 7, weg: [0, 0, 16] }]); });
    await page.waitForFunction(() => { V.redraw(); V.frame(); const d = V.ctx.getImageData(560 * V.dpr, 400 * V.dpr, 1, 1).data; return d[0] < 200; }); const papier = (await px([600, 400]))[0]; assert.ok(papier.every((v) => v > 245), `${papier}`);
    const el = () => app(() => S.layer.items.map((e) => [e.id, e.weg?.length || 0, e.fl?.length || 0])); await kringel(page, 600, 400, 36); await ruhig(); const erste = await el(); assert.equal(erste.length, 1); assert.equal(erste[0][1], 0); await page.mouse.move(5, 300);
    await app(() => F.variante()); await ruhig(); const zweite = await el(); assert.deepEqual(zweite, [['wasser', 0, 1]]); await page.waitForTimeout(1500); const [m, aussen] = await px([600, 400], [540, 400]); assert.ok(m.every((v, i) => Math.abs(v - aussen[i]) < 60) && m[0] < 200, `${m} ${aussen}`);
    await app(() => S.undo()); assert.deepEqual(await el(), [['wasser', 3, 0]]); await app(() => S.redo()); assert.deepEqual(await el(), zweite);
  }));
  it('Umgebung: umfahrene Lücke wird fortgesetzt, ist ein Schritt, bleibt Vektor und ersetzt den Inhalt', mit(async ({ app, page, set, ruhig, px, wahl }) => {
    await app(() => { const z = V.cam.z, els = []; for (let j = 0; j < 14; j++) { const p = []; for (let i = 0; i <= 60; i++) p.push(200 + i * 14, 160 + j * 30, 0.5); els.push({ id: 'l' + j, t: 's', m: [1 / z, 0, 0, 1 / z, ...V.toWorld(0, 0)], p, b: 'fine', c: j % 2 ? '#d23c32' : '#1f2a6b', s: 8, l: 0, g: 0 }); } S.add(els); window.krakelo.prefs.eraser = 'spur'; window.krakelo.prefs.eraserSize = 80; });
    const zug = async (f, n = 30) => { await page.mouse.move(...f(0)); await page.mouse.down(); for (let i = 1; i <= n; i++) await page.mouse.move(...f(i / n)); await page.mouse.up(); }, kreis = (x, y, r) => (t) => [x + Math.cos(t * 6.283) * r, y + Math.sin(t * 6.283) * r]; await set({ tool: 'radierer' }); await zug((t) => [580 + 80 * t, 310]); await page.mouse.move(100, 700); const proben = [310, 340, 280].map((y) => [620, y]), leer = await px(...proben); assert.deepEqual(leer, proben.map(() => [255, 255, 255]));
    // Etwas Kleines in der Lücke verschwindet dabei
    await app(() => { const z = V.cam.z; S.add([{ id: 'klein', t: 's', m: [1 / z, 0, 0, 1 / z, ...V.toWorld(620, 325)], p: [-5, 0, 0.5, 5, 0, 0.5], b: 'fine', c: '#5fa83b', s: 4, l: 0, g: 0 }]); }); await wahl({ inhalt: 'umgebung', umart: 'auto', umraum: true }); await set({ tool: 'fuellen' }); const n = await app(() => S.undoStack.length); await zug(kreis(620, 310, 105)); await ruhig();
    const fertig = await px(...proben); for (const [i, f] of ['#d23c32', '#1f2a6b', '#1f2a6b'].entries()) assert.ok(nah(fertig[i], f, 30), `${fertig[i]} statt ${f}`); assert.deepEqual((await px([620, 325]))[0], [255, 255, 255]); assert.equal(await app(() => S.undoStack.length), n + 1); assert.ok(await app(() => { const o = []; const geh = (e) => { o.push(e.t); (e.c?.forEach ? e.c : e.fu?.c || []).forEach(geh); }; S.layer.items.forEach(geh); return !o.includes('i') && !S.layer.items.some((e) => e.id === 'klein'); }), 'nur Vektoren');
    const r = await app(async () => { const F = await import('/js/format.js'), X = await import('/js/export.js'), t = JSON.stringify(F.parse(F.stringify([S.doc]))[0].layers[0].items.map((e) => e.t)), svg = await (await X.makeFile(window.krakelo, 'svg')).text(); return [t === JSON.stringify(S.layer.items.map((e) => e.t)), /<image|NaN/.test(svg)]; }); assert.deepEqual(r, [true, false]);
    await app(() => S.undo()); assert.deepEqual(await px(...proben), leer); assert.ok(await app(() => S.layer.items.some((e) => e.id === 'klein')));
    // Offen: antippen sagt, was zu tun ist. Kaum bewegt ist kein Umfahren
    await page.mouse.click(620, 60 + 60); await ruhig(); assert.equal(await app(() => S.layer.items.length), 15);
  }));

  it('Auswahl: Inhalt und Farbe einer Fläche ändern', mit(async ({ app, page, ring, fuell, px }) => {
    await ring(500, 300, 100); await fuell(500, 300, ROT); await app(() => { window.krakelo.set('tool', 'auswahl'); S.select([S.layer.items.find((e) => e.fu).id]); }); await page.locator('#dock').getByLabel('Inhalt der Fläche').click(); await page.locator('#panel .inhalt button', { hasText: 'Karo' }).click(); assert.equal(await app(() => S.selected()[0].fu.a), 'karo'); assert.equal(await app(() => window.krakelo.prefs.fuellen.inhalt), 'voll', 'Vorgabe bleibt');
    await app(() => window.krakelo.recolor('#5fa83b')); const p = await px(...Array.from({ length: 60 }, (_, i) => [470 + i, 307])); assert.ok(p.some((v) => nah(v, GRUEN)) && p.some((v) => nah(v, "#ffffff")), JSON.stringify(p)); assert.ok(!p.some((v) => nah(v, ROT)));
  }));

  it('Gesperrte Ebene, Zeichnung wechselt während der Suche, zwei schnelle Tipps', mit(async ({ app, page, ring, set, ruhig, meldung, flaechen }) => {
    await ring(400, 300, 90); await ring(700, 300, 90); await set({ tool: 'fuellen', color: ROT }); await app(() => S.patchLayer(S.layer.id, { lock: true })); await page.mouse.click(400, 300); await ruhig(); assert.match(await meldung(), /gesperrt/); assert.deepEqual(await flaechen(), []); await app(() => S.patchLayer(S.layer.id, { lock: false }));
    await page.mouse.click(400, 300); await page.mouse.click(700, 300); await ruhig(); assert.equal((await flaechen()).length, 2); await app(() => { S.undo(); S.undo(); }); await page.mouse.click(400, 300); await app(() => window.krakelo.newDoc()); await ruhig(); assert.deepEqual(await flaechen(), []);
  }));

  it('2000 Elemente: Die Suche hält den Hauptthread nicht auf', mit(async ({ app, ring, fuell, page, ruhig, px }) => {
    await app(() => { const els = []; for (let i = 0; i < 2000; i++) { const p = []; for (let k = 0; k <= 20; k++) p.push(k * 1.5, Math.sin(k) * 6, 0.5); els.push({ id: 'q' + i, t: 's', m: [1, 0, 0, 1, -900 + (i % 50) * 36, -900 + Math.floor(i / 50) * 45 - (i % 50 > 20 && i % 50 < 32 && i >= 700 && i < 1100 ? 4000 : 0)], p, b: 'fine', c: '#5b6275', s: 2, l: 0, g: 0 }); } S.add(els); });
    await ring(640, 400, 120); await page.waitForTimeout(500); await app(() => { let t = performance.now(); window.laengste = 0; const f = () => { const n = performance.now(); window.laengste = Math.max(window.laengste, n - t); t = n; window.uhr = setTimeout(f, 0); }; f(); }); const t0 = Date.now(); await fuell(640, 400, ROT); const dauer = Date.now() - t0, l = await app(() => { clearTimeout(window.uhr); return window.laengste; });
    assert.ok(nah((await px([640, 400]))[0], ROT)); assert.ok(dauer < 8000, `${dauer} ms`); assert.ok(l < 1200, `längste Pause ${Math.round(l)} ms`); await ruhig();
  }));

  it('Handy: Tippen mit dem Finger füllt, Ziehen verschiebt, die Tafel passt', mit(async ({ app, page, ring, ruhig, px }) => {
    await ring(200, 250, 80); await app(() => { window.krakelo.penSeen = true; window.krakelo.set('tool', 'fuellen'); window.krakelo.set('color', '#d23c32'); }); await page.touchscreen.tap(200, 250); await ruhig(); assert.ok(nah((await px([200, 250]))[0], ROT));
    const c = await page.context().newCDPSession(page), T = (type, x, y) => c.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] }), x0 = await app(() => V.cam.x); await T('touchStart', 100, 400); for (let i = 1; i <= 6; i++) await T('touchMove', 100 + i * 10, 400); await T('touchEnd'); await ruhig(); assert.ok(Math.abs((await app(() => V.cam.x)) - x0 + 60) < 2); assert.equal(await app(() => S.layer.items.filter((e) => e.fu).length), 1);
    await page.tap('#t-fuellen'); const r = await page.locator('#panel').boundingBox(), d = await page.locator('#dock').boundingBox(); assert.ok(r.x >= 0 && r.x + r.width <= 414 && r.y > 60 && r.y + r.height <= d.y + 1 && d.x >= 0 && d.x + d.width <= 414); const breit = await app(() => { const b = document.querySelector('#panel .body'); return b.scrollWidth - b.clientWidth; }); assert.ok(breit <= 0, `Tafel läuft ${breit} px über`);
  }, { context: { ...devices['Pixel 5'], viewport: { width: 414, height: 729 } } }));
});
