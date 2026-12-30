// Tafeln, Dock, Menüs, Mischteller, Ornamente und Ebenen – bedient wie von Hand.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mitApp } from './helfer.mjs';
import { GENERATORS, LSYS, SYMMETRIES, defaults, generate, cleanGen, spiroAt, symmetry } from '../../js/generators.js';

const GROESSEN = { Schreibtisch: [1280, 800], iPhone: [390, 844], quer: [844, 390], Tablet: [820, 1180], klein: [360, 640], winzig: [320, 568] };
const TAFELN = ['pinsel', 'farbe', 'glaette', 'ebenen', 'papier', 'verlauf', 'masse', 'w-ornament', 'w-teller', 'gen-spiro'];
const DOCKS = ['stift', 'form', 'radierer', 'auswahl', 'alles', 'hand', 'text', 'pipette', 'symmetrie'];
const befehl = (app, id) => app((q) => window.krakelo.run(q), id);

/** Prüft im Browser, ob sich feste Teile überdecken, herausragen oder Knöpfe verdeckt sind */
const pruefe = ({ finger }) => {
  const K = window.krakelo, W = innerWidth, H = innerHeight, f = [], teile = ['kopf', 'aktion', 'zoom', 'werkzeug', 'dock', 'panel'].map((i) => document.getElementById(i)).filter((e) => e.getClientRects().length).map((e) => [e, e.getBoundingClientRect()]);
  for (const [e, r] of teile) {
    if (r.left < -0.5 || r.top < -0.5 || r.right > W + 0.5 || r.bottom > H + 0.5) f.push(`${e.id} ragt hinaus: ${[r.left, r.top, r.right, r.bottom].map(Math.round)}`);
    if (e.scrollWidth > e.clientWidth + 1) f.push(`${e.id} ist seitlich abgeschnitten`);
    for (const [g, s] of teile) if (e.id < g.id && r.left < s.right - 0.5 && s.left < r.right - 0.5 && r.top < s.bottom - 0.5 && s.top < r.bottom - 0.5) f.push(`${e.id} und ${g.id} überdecken sich`);
  }
  const body = document.querySelector('#panel:not([hidden]) .body');
  if (body && body.scrollWidth > body.clientWidth + 1) f.push('Inhalt der Tafel ist seitlich abgeschnitten');
  for (const b of document.querySelectorAll('#ui .bar button, #ui .bar input, #panel header button')) {
    const r = b.getBoundingClientRect(); if (!r.width) continue; const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    if (!b.contains(t)) f.push(`„${b.getAttribute('aria-label') || b.textContent}“ ist verdeckt`);
  }
  if (finger) for (const b of document.querySelectorAll('#ui button')) { const r = b.getBoundingClientRect(); if (r.width && (r.width < 30 || r.height < 30)) f.push(`„${b.getAttribute('aria-label') || b.textContent}“ ist mit ${Math.round(r.width)}×${Math.round(r.height)} zu klein`); }
  if (body) {
    // Größtes freies Rechteck neben oder über der Tafel
    const p = document.getElementById('panel').getBoundingClientRect(), d = document.getElementById('dock').getBoundingClientRect(), o = document.getElementById('aktion').getBoundingClientRect().bottom;
    const frei = p.left < W * 0.4 ? (p.top - o) / H : ((p.left / W) * (d.top - o)) / H; if (frei < 0.2) f.push(`nur ${Math.round(frei * 100)} % Blatt frei`);
  }
  if (K.preview) { const m = K.preview.el.m, [x, y] = K.view.toScreen(m[4], m[5]), t = document.elementFromPoint(x, y); if (t?.id !== 'blatt') f.push('Die Vorschau liegt unter der Oberfläche'); }
  return f;
};

describe('Oberfläche', { concurrency: 4 }, () => {
  for (const [name, [width, height]] of Object.entries(GROESSEN)) for (const theme of ['light', 'dark']) it(`Nichts überdeckt sich: ${name}, ${theme === 'dark' ? 'dunkel' : 'hell'}`, () => mitApp(async ({ page, app, set, draw, errors }) => {
    await set({ theme, finger: 'ja' }); const f = [], finger = name !== 'Schreibtisch';
    await draw((t) => [width * (0.3 + 0.3 * t), height * 0.35 + Math.sin(t * 9) * 20]); await draw((t) => [width * (0.3 + 0.3 * t), height * 0.35 + 25]);
    const check = async (wo) => { await app(() => document.getElementById('toasts').replaceChildren()); await page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)))); for (const x of await app(pruefe, { finger })) f.push(`${wo}: ${x}`); };
    for (const d of DOCKS) { if (d === 'alles') await befehl(app, 'alles'); else await set({ tool: d }); await check(d); }
    await befehl(app, 'alles'); for (const t of ['farbe', 'glaette', 'ebenen']) { await befehl(app, t); await check(t + ' mit Auswahl'); }
    await set({ tool: 'stift' }); await page.click('#panel header button');
    for (const t of TAFELN) { await befehl(app, t); await check(t); await page.click('#panel header button'); }
    await page.click('[aria-label=Menü]'); f.push(...await app(() => { const r = document.querySelector('.menu').getBoundingClientRect(); return r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight ? ['Menü ragt hinaus'] : []; }));
    assert.deepEqual(f, []); assert.deepEqual(errors, []);
  }, { context: { viewport: { width, height }, hasTouch: name !== 'Schreibtisch', isMobile: name !== 'Schreibtisch' } }));

  it('Strichproben zeigen Stufen und Glätte', () => mitApp(async ({ page, app }) => {
    await befehl(app, 'glaette');
    // Länge des gezeichneten Umrisses: zittrig = mehr Randpixel
    const rand = () => app(() => [...document.querySelectorAll('.lvl canvas')].map((c) => {
      const { width: w, height: h } = c, d = c.getContext('2d').getImageData(0, 0, w, h).data, a = (x, y) => d[(y * w + x) * 4 + 3] / 255; let s = 0, x0 = w, x1 = 0, y0 = h, y1 = 0;
      for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { s += Math.hypot(a(x + 1, y) - a(x - 1, y), a(x, y + 1) - a(x, y - 1)); if (a(x, y) > 0.8) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } }
      return { s, q: (x1 - x0) / (y1 - y0), sum: d.reduce((p, v) => p + v, 0) };
    }));
    const [, roh, , , , minimal, form] = await rand();
    assert.ok(roh.s > minimal.s * 1.06, `Roh ${roh.s} muss zittriger sein als Minimal ${minimal.s}`); assert.ok(Math.abs(form.q - 1) < 0.08, 'Form zeigt einen Kreis');
    const vor = await rand(); await page.locator('#panel input[aria-label=Glätte]').fill('100'); const nach = await rand();
    for (const i of [0, 1, 2, 3, 4, 5]) assert.notEqual(vor[i].sum, nach[i].sum, `Glätte wirkt auf Probe ${i}`);
    assert.ok(nach[1].s < vor[1].s);
  }));

  it('Tafeln folgen Auswahl und Rückgängig', () => mitApp(async ({ page, app, set, draw }) => {
    await draw((t) => [300 + t * 200, 300]); await set({ color: '#d23c32' }); await draw((t) => [300 + t * 200, 400]); const ids = await app(() => window.krakelo.store.layer.items.map((e) => e.id));
    await befehl(app, 'glaette'); await set({ tool: 'auswahl' }); await app((i) => window.krakelo.store.select([i]), ids[0]);
    // Vor der Korrektur änderte die offene Tafel weiter die Voreinstellung statt der Auswahl
    await page.locator('#panel input[aria-label=Glätte]').fill('90'); const g = () => app(() => window.krakelo.store.layer.items.map((e) => e.g)); assert.deepEqual(await g(), [0.9, 0.35]); assert.equal(await app(() => window.krakelo.prefs.smooth), 0.35);
    await page.keyboard.press('Escape'); await befehl(app, 'glaette'); await app((i) => window.krakelo.store.select([i]), ids[1]);
    if (!(await page.isVisible('#panel .sw'))) await befehl(app, 'farbe');
    assert.equal(await page.inputValue('#panel input[aria-label=Hexwert]'), '#d23c32'); await app((i) => window.krakelo.store.select([i]), ids[0]); assert.equal(await page.inputValue('#panel input[aria-label=Hexwert]'), '#1f2a6b');
    await page.click('#panel .sw [aria-label="Farbe Grün"]'); assert.equal(await page.getAttribute('#panel .sw [aria-label="Farbe Grün"]', 'aria-pressed'), 'true');
    await befehl(app, 'undo'); assert.equal(await page.inputValue('#panel input[aria-label=Hexwert]'), '#1f2a6b');
  }));

  it('Mischteller: Gelb und Blau geben Grün, Wasser verdünnt, Zustand bleibt', () => mitApp(async ({ page, app, draw, errors }) => {
    await befehl(app, 'w-teller'); const b = await page.locator('#teller').boundingBox(), P = (x, y) => [b.x + b.width * x, b.y + b.height * y];
    const nimm = (n) => page.click(`.napf [aria-label="${n}"]`), farbe = () => app(() => window.krakelo.prefs.color), rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
    const feld = (x, y) => app(([u, v]) => [...document.getElementById('teller').getContext('2d').getImageData(Math.round(u * document.getElementById('teller').width), Math.round(v * document.getElementById('teller').width), 1, 1).data], [x, y]);
    const gruen = ([r, g, bl], was) => assert.ok(g > r * 1.15 && g > bl * 1.15, `${was} ist nicht grün: ${[r, g, bl]}`), hin = (y) => draw((t) => P(0.45 - 0.2 * Math.cos(t * 5 * Math.PI), y), 40);
    for (const [blau, y] of [['Coelinblau', 0.3], ['Ultramarin', 0.55]]) { await nimm('Zitronengelb'); await hin(y); await nimm(blau); await hin(y); await page.waitForTimeout(60); gruen(await feld(0.45, y), blau + ' auf dem Teller'); gruen(rgb(await farbe()), blau + ' auf dem Pinsel'); }
    assert.equal(await app(() => window.krakelo.prefs.brush), 'aqua'); assert.ok(await app(() => window.krakelo.prefs.recent.length) <= 5, 'Zwischenstände füllen die Merkliste nicht');
    const zug = async (wasser, y) => { await page.locator('#panel input[aria-label=Wasser]').fill(String(wasser)); await nimm('Karmin'); await draw((t) => P(0.35 + 0.3 * t, y), 20); await page.waitForTimeout(60); return (await feld(0.5, y))[1]; };
    const satt = await zug(0, 0.72), duenn = await zug(100, 0.87); assert.ok(duenn > satt + 25, `Wasser verdünnt: ${satt} -> ${duenn}`);
    await page.click('text=Pinsel auswaschen'); const vorher = await feld(0.45, 0.3), leer = await feld(0.8, 0.3); assert.equal(leer[3], 0); await draw((t) => P(0.45 + 0.35 * t, 0.3), 30); await page.waitForTimeout(60); const hell = (v) => v[0] + v[1] + v[2]; assert.ok(hell(await feld(0.45, 0.3)) > hell(vorher) + 15, 'Sauberer Pinsel hellt auf'); assert.ok((await feld(0.68, 0.3))[3] > 0, 'und verzieht die Farbe');
    // Trocknen lassen, dann muss der Teller zwei Neuladungen unverändert überstehen
    const bild = () => app(() => [...document.getElementById('teller').getContext('2d').getImageData(0, 0, 160, 160).data]), neu = async () => { await app(() => window.krakelo.flush()); await page.reload(); await page.waitForSelector('html[data-bereit]'); await befehl(app, 'w-teller'); return bild(); };
    await page.waitForTimeout(2200); const a = await bild(), c = await neu(), e = await neu(); const diff = (p, q) => p.reduce((m, v, i) => Math.max(m, i % 4 < 3 && p[i | 3] === 255 && q[i | 3] === 255 ? Math.abs(v - q[i]) : 0), 0);
    assert.ok(diff(a, c) < 16, `Abweichung nach Neuladen ${diff(a, c)}`); assert.equal(diff(c, e), 0);
    await page.click('text=Teller abwaschen'); assert.ok((await bild()).every((v) => v === 0)); assert.deepEqual(errors, []);
  }));

  it('Ein frisch geöffneter Teller malt mit der eingestellten Farbe', () => mitApp(async ({ page, app, set, draw }) => {
    await set({ color: '#d23c32' }); await befehl(app, 'w-teller'); const b = await page.locator('#teller').boundingBox(); await draw((t) => [b.x + b.width * (0.3 + 0.4 * t), b.y + b.height / 2], 20); await page.waitForTimeout(60);
    const [r, g, , a] = await app(() => [...document.getElementById('teller').getContext('2d').getImageData(document.getElementById('teller').width / 2, document.getElementById('teller').width / 2, 1, 1).data]); assert.ok(a === 255 && r > g + 40);
  }));

  it('Jede Symmetrieart vervielfacht den Strich', () => mitApp(async ({ page, app, set, draw, errors }) => {
    for (const art of Object.keys(SYMMETRIES)) {
      await set({ tool: 'stift' }); await befehl(app, 'w-ornament'); if (!(await page.isVisible('#panel select'))) await befehl(app, 'w-ornament');
      await page.selectOption('#panel select', art); await page.click('#panel header button'); await draw((t) => [660 + t * 90, 340 - Math.sin(t * 3) * 60], 12);
      const [n, soll] = await app(async () => { const K = window.krakelo, S = K.prefs.sym, G = await import('/js/generators.js'), e = K.store.layer.items.at(-1); return [e.t === 'g' ? e.c.length : 1, G.symmetry(S, S.x, S.y).length]; });
      assert.equal(n, soll, art); if (art !== 'aus') assert.ok(n > 1, art);
    }
    assert.deepEqual(errors, []);
  }));

  it('Symmetrie: Achse durch zwei Punkte, ausschalten über die Leiste, alles lässt sich zurücknehmen', () => mitApp(async ({ page, app, draw, errors }) => {
    const sym = () => app(() => { const { art, w } = window.krakelo.prefs.sym; return [art, w]; }), n = () => app(() => window.krakelo.store.layer.items.length);
    await befehl(app, 'w-ornament'); await page.selectOption('#panel select', 'spiegel'); assert.deepEqual(await sym(), ['spiegel', 90]);
    await page.click('text=Achse auf dem Blatt ziehen'); await draw((t) => [500 + 200 * t, 500 - 200 * t], 10); assert.deepEqual(await sym(), ['spiegel', 45]); assert.equal(await app(() => window.krakelo.prefs.tool), 'stift');
    // Gezeichnetes liegt gespiegelt auf der anderen Seite der Linie
    await draw((t) => [500 + 60 * t, 300], 8); const [a, b] = await app(async () => { const K = window.krakelo, { apply, mul } = await import('/js/geom.js'), G = K.store.layer.items[0]; return G.c.map((e) => { const M = mul(G.m, e.m); return K.view.toScreen(...apply(M, e.p[0], e.p[1])).map(Math.round); }); });
    assert.deepEqual(a, [500, 300]); assert.deepEqual(b, [700, 500]);
    // Tippen verschiebt nur, die Richtung bleibt
    await befehl(app, 'symachse'); await page.mouse.click(600, 300); assert.deepEqual(await sym(), ['spiegel', 45]); await page.click('#panel header button');
    await page.click('#dock button[aria-label^="Symmetrie"]'); await page.click('.menu >> text=Symmetrie ausschalten'); assert.equal((await sym())[0], 'aus'); assert.equal(await page.locator('#dock button[aria-label^="Symmetrie"]').count(), 0);
    await befehl(app, 'undo'); assert.equal((await sym())[0], 'spiegel'); await befehl(app, 'undo'); await befehl(app, 'undo'); assert.equal(await n(), 0); await befehl(app, 'undo'); assert.deepEqual(await sym(), ['spiegel', 90]); await befehl(app, 'undo'); assert.equal((await sym())[0], 'aus');
    for (let i = 0; i < 5; i++) await befehl(app, 'redo'); assert.deepEqual([...(await sym()), await n()], ['aus', 45, 1]); assert.deepEqual(errors, []);
  }));

  it('Fraktale und Muster: Rückgängig nimmt die letzte Änderung am Regler zurück, nicht den letzten Strich', () => mitApp(async ({ page, app, draw, errors }) => {
    await draw((t) => [400 + 100 * t, 300], 6); await befehl(app, 'gen-rosette'); const gen = () => app(() => window.krakelo.preview?.el.gen.n), n = () => app(() => window.krakelo.store.layer.items.length), start = await gen(), box = await page.locator('#panel input[aria-label=Blätter]').boundingBox(), zieh = (a, b) => draw((t) => [box.x + box.width * (a + (b - a) * t), box.y + box.height / 2], 8);
    await zieh(0.3, 0.6); const eins = await gen(); await zieh(0.6, 0.9); const zwei = await gen(); assert.ok(start !== eins && eins !== zwei);
    await page.click('#aktion button[aria-label^="Rückgängig"]'); assert.equal(await gen(), eins); assert.equal(await page.locator('#panel input[aria-label=Blätter]').inputValue(), String(eins)); await befehl(app, 'undo'); assert.equal(await gen(), start); await page.click('#aktion button[aria-label^="Wiederholen"]'); assert.equal(await gen(), eins); assert.equal(await n(), 1);
    await befehl(app, 'undo'); await befehl(app, 'undo'); assert.equal(await app(() => window.krakelo.preview), null, 'ganz am Anfang wird das Muster verworfen'); assert.equal(await n(), 1); await befehl(app, 'undo'); assert.equal(await n(), 0); assert.deepEqual(errors, []);
  }));

  it('Mischteller: Die Malfarbe hält beim Mischen vor und lässt sich zurückholen', () => mitApp(async ({ page, app, set, draw, errors }) => {
    await set({ color: '#2746b8' }); await befehl(app, 'w-teller'); const b = await page.locator('#teller').boundingBox(), hin = () => draw((t) => [b.x + b.width * (0.25 + 0.5 * t), b.y + b.height / 2], 20), farbe = () => app(() => window.krakelo.prefs.color), rgb = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
    for (let i = 0; i < 3; i++) { await page.click('button[aria-label=Zitronengelb]'); await hin(); } await page.click('text=Malfarbe'); assert.equal(await farbe(), '#2746b8');
    await hin(); const [r, , bl] = rgb(await farbe()); assert.ok(bl > r + 20, 'nach einem Zug durch dickes Gelb noch nicht gelb: ' + (await farbe())); for (let i = 0; i < 6; i++) await hin(); assert.notEqual(await farbe(), '#2746b8'); await page.click('text=Malfarbe'); assert.equal(await farbe(), '#2746b8'); assert.deepEqual(errors, []);
  }));

  it('Muster verschieben, einfügen und per Doppelklick nachbearbeiten', () => mitApp(async ({ page, app, set, draw, errors }) => {
    const items = () => app(() => window.krakelo.store.layers.flatMap((l) => l.items).map((e) => ({ id: e.id, t: e.t, n: e.gen?.n, m: e.m })));
    await befehl(app, 'gen-rosette'); const m0 = await app(() => window.krakelo.preview.el.m); await draw((t) => [400 + t * 80, 400 + t * 30], 6); const m1 = await app(() => window.krakelo.preview.el.m);
    assert.ok(Math.abs(m1[4] - m0[4] - 80) < 0.01 && Math.abs(m1[5] - m0[5] - 30) < 0.01); await page.click('#dock .pri'); const [a] = await items(); assert.equal(a.t, 'f'); assert.equal(await app(() => window.krakelo.preview), null);
    await page.click('#panel header button'); const [x, y] = await app((m) => window.krakelo.view.toScreen(m[4] + 100 * m[0], m[5]), a.m); await page.mouse.dblclick(x, y); assert.ok(await app(() => !!window.krakelo.preview?.edit), 'Doppelklick öffnet das Muster');
    await page.locator('#panel input[aria-label=Blätter]').fill('13'); await page.click('#dock .pri'); const n = await items(); assert.equal(n.length, 1); assert.equal(n[0].id, a.id); assert.equal(n[0].n, 13);
    // Leeres Muster und gesperrte Ebene dürfen nichts Unsichtbares hinterlassen
    await befehl(app, 'gen-spiro'); await page.locator('#panel input[aria-label=Gezeichnet]').fill('0'); await page.click('#dock .pri'); assert.equal((await items()).length, 1); await page.locator('#panel input[aria-label=Gezeichnet]').fill('1');
    await app(() => { const S = window.krakelo.store; S.patchLayer(S.layer.id, { lock: true }); }); await page.click('#dock .pri'); assert.equal((await items()).length, 1); assert.ok(await app(() => !!window.krakelo.preview)); assert.deepEqual(errors, []);
  }));

  it('Spirograph kurbeln und abspielen, Motiv aus Strich', () => mitApp(async ({ page, app, set, draw, errors }) => {
    await befehl(app, 'gen-spiro'); await page.click('text=Von Hand kurbeln'); const [cx, cy] = await app(() => { const K = window.krakelo, m = K.preview.el.m; return K.view.toScreen(m[4], m[5]); });
    await draw((t) => [cx + 120 * Math.cos(t * 6.5), cy + 120 * Math.sin(t * 6.5)], 40);
    const t = await app(() => window.krakelo.preview.el.gen.t); assert.ok(Math.abs(t - 6.5 / (2 * Math.PI * 13)) < 0.002, 'Eine Handumdrehung ist ein Umlauf: ' + t);
    // Roter Stiftpunkt am Ende der Linie
    const rot = await app(async () => { const K = window.krakelo, G = await import('/js/generators.js'), p = G.generate(K.preview.el.gen).at(-1).pts, m = K.preview.el.m, d = K.view.dpr; await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))); const [x, y] = K.view.toScreen(m[4] + m[0] * p.at(-2), m[5] + m[3] * p.at(-1)); return [...K.view.ctx.getImageData(Math.round(x * d), Math.round(y * d), 1, 1).data]; });
    assert.ok(rot[0] > 180 && rot[1] < 100, 'Stiftpunkt sitzt auf der Linie: ' + rot);
    await page.click('text=Kurbeln beenden'); await page.click('text=Abspielen'); await page.waitForTimeout(300); const l = await app(() => window.krakelo.preview.el.gen.t); assert.ok(l > 0 && l < 1); await page.keyboard.press('Escape');
    await set({ tool: 'stift' }); await draw((q) => [300 + q * 200, 300 - 60 * Math.sin(q * Math.PI)], 30); await befehl(app, 'alles'); await befehl(app, 'motiv'); assert.equal(await app(() => window.krakelo.preview.el.gen.kind), 'motiv'); await page.click('#dock .pri'); assert.equal(await app(() => window.krakelo.store.layer.items.length), 2); assert.deepEqual(errors, []);
  }));

  it('Ebenentafel: ziehen, umbenennen, sperren, ausblenden, Deckkraft', () => mitApp(async ({ page, app, errors }) => {
    await app(() => { const S = window.krakelo.store; S.addLayer(); S.addLayer(); }); await befehl(app, 'ebenen');
    const namen = () => app(() => window.krakelo.store.layers.map((l) => l.n)).then((a) => a.reverse()), griff = async (i) => { const r = await page.locator('.griff').nth(i).boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2]; };
    const zieh = async (von, x, y) => { const [a, b] = await griff(von); await page.mouse.move(a, b); await page.mouse.down(); await page.mouse.move(a, (b + y) / 2); await page.mouse.move(x ?? a, y); const m = await app(() => !!document.querySelector('.lay .ziel, .lay .ende')); await page.mouse.up(); return m; };
    assert.ok(await zieh(0, null, (await griff(2))[1] + 30), 'Einfügestelle wird auch am Ende gezeigt'); assert.deepEqual(await namen(), ['Ebene 2', 'Ebene 1', 'Ebene 3']); await zieh(2, null, (await griff(0))[1] - 15); assert.deepEqual(await namen(), ['Ebene 3', 'Ebene 2', 'Ebene 1']);
    await page.dblclick('.lay .nm >> nth=1'); await page.fill('dialog input', 'Himmel'); await page.keyboard.press('Enter'); await page.waitForFunction(() => !document.querySelector('dialog') && window.krakelo.store.layers.some((l) => l.n === 'Himmel')); assert.deepEqual(await namen(), ['Ebene 3', 'Himmel', 'Ebene 1']);
    await page.click('[aria-label="Ebene umbenennen"]'); assert.equal(await page.inputValue('dialog input'), 'Himmel'); await page.keyboard.press('Escape'); await page.waitForSelector('dialog', { state: 'detached' });
    const L = () => app(() => { const l = window.krakelo.store.layer; return [l.lock, l.v, l.o]; }); await page.click('[aria-current=true] [aria-label=Sperren]'); await page.click('[aria-current=true] [aria-label=Ausblenden]'); assert.deepEqual(await L(), [true, false, 1]);
    const vor = await app(() => window.krakelo.store.undoStack.length), s = page.locator('#panel input[aria-label=Deckkraft]'), r = await s.boundingBox(); await page.mouse.move(r.x + r.width - 9, r.y + r.height / 2); await page.mouse.down(); await page.mouse.move(r.x + r.width * 0.7, r.y + 12, { steps: 4 }); await page.mouse.move(r.x + r.width / 2, r.y + 12, { steps: 4 }); await page.mouse.up();
    assert.ok(Math.abs((await L())[2] - 0.5) < 0.04, 'Regler lässt sich durchziehen'); assert.equal(await app(() => window.krakelo.store.undoStack.length), vor + 1); assert.deepEqual(errors, []);
  }));

  it('Tastatur: Tabulator, Pfeile, Fokus und Menü', () => mitApp(async ({ page, app, draw }) => {
    const wo = () => app(() => { const a = document.activeElement; return a.getAttribute('aria-label') || a.textContent; }), zen = () => app(() => document.body.classList.contains('zen'));
    await draw((t) => [300 + t * 200, 300]); await page.keyboard.press('l'); assert.ok(await app(() => document.activeElement.id === 'panel'), 'Fokus geht in die Tafel'); await page.keyboard.press('Tab'); assert.equal(await wo(), 'Tafel schließen'); assert.equal(await zen(), false);
    assert.notEqual(await app(() => getComputedStyle(document.activeElement).outlineStyle), 'none', 'Fokus ist sichtbar');
    await page.focus('.lay [aria-label=Sperren]'); await page.keyboard.press('Enter'); assert.equal(await wo(), 'Entsperren'); await page.keyboard.press('Escape');
    await page.focus('#t-auswahl'); await page.keyboard.press('Enter'); await page.focus('#dock [role=radio][aria-checked=true]'); await page.keyboard.press('ArrowRight'); assert.equal(await app(() => window.krakelo.prefs.selMode), 'lasso'); assert.equal(await wo(), 'Lasso');
    await page.focus('#t-stift'); await page.keyboard.press('ArrowDown'); assert.equal(await app(() => document.activeElement.id), 't-form');
    const M = '#aktion [aria-label=Menü]'; await page.focus(M); await page.keyboard.press('Enter'); assert.equal(await page.getAttribute(M, 'aria-expanded'), 'true'); await page.keyboard.press('ArrowUp'); assert.match(await wo(), /Fehler melden/); await page.keyboard.press('Tab'); assert.equal(await page.locator('.menu').count(), 0); assert.equal(await wo(), 'Menü'); assert.equal(await zen(), false);
    await page.click(M); assert.equal(await page.locator('.menu').count(), 1); await page.click(M); assert.equal(await page.locator('.menu').count(), 0, 'Zweiter Klick schließt');
    // Namen aller Bedienelemente und verständliche Ansage logarithmischer Regler
    for (const t of TAFELN) { await befehl(app, t); assert.deepEqual(await app(() => [...document.querySelectorAll('#ui button, #ui input, #ui select')].filter((e) => !(e.getAttribute('aria-label') || e.textContent.trim() || e.closest('label')?.textContent.trim())).map((e) => e.outerHTML)), [], t); await page.click('#panel header button'); }
    await page.click('#t-stift'); assert.equal(await page.getAttribute('#dock input[aria-label=Dicke]', 'aria-valuetext'), '4');
  }));

  it('Tooltips zeigen geänderte Tastenkürzel sofort', () => mitApp(async ({ page, app, errors }) => {
    const ORTE = { palette: '#aktion button >> nth=2', ebenen: '#b-ebenen', teilen: '#aktion button >> nth=4', galerie: '.marke', 'w-stift': '#t-stift', 'w-radierer': '#t-radierer', zoom100: '#zoomwert', farbe: '#dock .dot', ebeneneu: '#panel .leiste button >> nth=0' };
    const lies = async () => { const r = {}; for (const [id, q] of Object.entries(ORTE)) r[id] = await page.locator(q).evaluate((b) => [b.title, b.classList.contains('ib') ? b.getAttribute('aria-label') : b.title]); return r; };
    const soll = () => app((ids) => Object.fromEntries(ids.map((id) => [id, Array(2).fill(window.krakelo.cmd.hint(id))])), Object.keys(ORTE));
    await befehl(app, 'ebenen'); const vor = await lies(); assert.deepEqual(vor, await soll());
    await app((ids) => ids.forEach((id, i) => window.krakelo.cmd.setKeys(id, ['Alt+' + (i + 1)])), Object.keys(ORTE));
    const nach = await lies(); assert.deepEqual(nach, await soll()); for (const id in ORTE) assert.match(nach[id][0], /\(.*\d\)$/, id);
    assert.equal(await page.getAttribute('.marke', 'aria-label'), 'Krakelo: alle Scribbles');
    await app(() => window.krakelo.cmd.setKeys('ebenen', [])); assert.equal(await page.getAttribute('#b-ebenen', 'title'), 'Ebenen', 'ohne Kürzel keine leere Klammer');
    await app(() => window.krakelo.set('keys', {})); assert.deepEqual(await lies(), vor, 'Zurücksetzen wirkt ebenso');
    await befehl(app, 'farbe'); await app(() => window.krakelo.cmd.setKeys('pipette', ['Alt+9'])); assert.match(await page.getAttribute('#panel .farbe button', 'title'), /9\)$/); assert.deepEqual(errors, []);
  }));

  it('Tafeln, Dialoge und Menüs sind durchscheinend und seitlich nicht abgeschnitten', async () => {
    const lauf = (theme, viewport) => mitApp(async ({ page, app, set, errors }) => {
      await set({ theme }); const f = [];
      const check = async (wo, sel) => f.push(...await app(([wo, sel]) => {
        const e = [...document.querySelectorAll(sel)].at(-1); if (!e) return [wo + ' fehlt'];
        const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true }); c.fillStyle = getComputedStyle(e).backgroundColor; c.fillRect(0, 0, 1, 1);
        const a = c.getImageData(0, 0, 1, 1).data[3] / 255, b = e.querySelector('.body') || e;
        return [(a < 0.5 || a > 0.9) && `${wo}: Deckkraft ${a}`, b.scrollWidth > b.clientWidth + 1 && `${wo}: seitlich abgeschnitten`].filter(Boolean);
      }, [wo, sel]));
      for (const id of TAFELN) { await befehl(app, id); await check(id, '#panel:not([hidden])'); }
      await page.keyboard.press('Escape');
      for (const id of ['palette', 'einstellungen', 'teilen', 'galerie', 'fehlerbericht']) { await befehl(app, id); await page.waitForSelector('dialog[open]'); await check(id, 'dialog[open]'); await page.keyboard.press('Escape'); await page.waitForSelector('dialog[open]', { state: 'detached' }); }
      await app(() => window.krakelo.dispatchEvent(new CustomEvent('menu', { detail: { x: 90, y: 200, world: [0, 0] } }))); await check('Menü', '.menu');
      assert.deepEqual([theme, viewport.width, f, errors], [theme, viewport.width, [], []]);
    }, { context: { viewport } });
    await Promise.all([lauf('light', { width: 1280, height: 800 }), lauf('dark', { width: 390, height: 844 }), lauf('light', { width: 320, height: 568 })]);
  });

  it('hidden versteckt jedes Bedienelement, und nur das', () => mitApp(async ({ page, app, draw, errors }) => {
    const f = [], versteckt = {};
    const check = async (wo) => {
      const r = await app(() => {
        const f = [], da = [], name = (e) => e.id || `${e.tagName.toLowerCase()}.${e.className}`;
        for (const e of document.body.querySelectorAll('*:not(svg *, script, style, option)')) {
          if (e.hidden) { da.push(name(e)); if (e.getClientRects().length) f.push(`${name(e)} ist trotz hidden sichtbar`); continue; }
          const vor = getComputedStyle(e).display; e.setAttribute('hidden', ''); if (getComputedStyle(e).display !== 'none') f.push(`${name(e)} lässt sich nicht verstecken`);
          e.removeAttribute('hidden'); if (getComputedStyle(e).display !== vor) f.push(`${name(e)} kommt nicht wieder`);
        }
        return [[...new Set(f)], da];
      });
      versteckt[wo] = r[1]; f.push(...r[0].map((x) => `${wo}: ${x}`));
    };
    await check('Blatt'); await draw((t) => [300 + t * 200, 300 + Math.sin(t * 6) * 30]);
    for (const t of TAFELN) { await befehl(app, t); await check(t); await page.click('#panel header button'); }
    await page.click('[aria-label=Menü]'); await check('Menü'); await page.keyboard.press('Escape');
    for (const d of ['palette', 'galerie', 'teilen', 'einstellungen', 'fehlerbericht', 'umbenennen']) { await befehl(app, d); await page.waitForSelector('dialog[open]'); await check(d); await page.keyboard.press('Escape'); await page.waitForSelector('dialog', { state: 'detached' }); }
    assert.deepEqual(f, []); assert.deepEqual(errors, []);
    // Ausgeblendet ist nur, was es sein soll: ohne offene Tafel die Tafel, mit offener Tafel nichts
    assert.deepEqual(versteckt.Blatt, ['panel']); for (const t of TAFELN) assert.deepEqual(versteckt[t], [], t);
  }));

  it('Schrift hebt sich in beiden Themen ab', () => mitApp(async ({ app, set }) => {
    for (const theme of ['light', 'dark']) {
      await set({ theme }); const v = await app(() => Object.fromEntries(['panel', 'raise', 'soft', 'ink', 'muted', 'accent', 'on', 'red'].map((k) => [k, getComputedStyle(document.documentElement).getPropertyValue('--' + k).trim()])));
      const L = (h) => { const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; }, k = (a, b) => { const [x, y] = [L(v[a]), L(v[b])].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
      for (const [a, b] of [['ink', 'panel'], ['ink', 'raise'], ['ink', 'soft'], ['muted', 'panel'], ['muted', 'raise'], ['muted', 'soft'], ['on', 'accent'], ['accent', 'panel'], ['red', 'panel']]) assert.ok(k(a, b) >= 4.5, `${theme}: ${a} auf ${b} nur ${k(a, b).toFixed(2)}`);
    }
  }));
});

describe('Generatoren', () => {
  const punkte = (l) => l.reduce((s, x) => s + x.pts.length / 2, 0);
  it('Standard- und Extremwerte: endlich, im Rahmen, ohne Einfrieren', () => {
    const t0 = performance.now();
    for (const G of GENERATORS) {
      const D = { kind: G.id, ...defaults(G.id) }, zahl = G.params.filter((p) => p.min != null), wahl = G.params.filter((p) => p.options), alle = (k) => Object.fromEntries(zahl.map((p) => [p.key, p[k]]));
      const faelle = [D, { ...D, ...alle('max') }, { ...D, ...alle('min') }, ...zahl.flatMap((p) => [p.min, p.max].map((v) => ({ ...D, [p.key]: v }))), ...wahl.flatMap((p) => Object.keys(p.options).flatMap((v) => [{ ...D, [p.key]: v }, { ...D, ...alle('max'), [p.key]: v }]))];
      for (const q of faelle) { const l = generate(q), n = JSON.stringify(q).slice(0, 160); assert.ok(punkte(l) < 200000, n); for (const x of l) for (const v of x.pts) if (!(Math.abs(v) <= 100.01)) assert.fail(`${v} außerhalb: ${n}`); if (q.t !== 0) assert.ok(l.length, n); }
    }
    assert.ok(performance.now() - t0 < 15000);
  });
  it('Eigene L-System-Regeln bleiben beherrschbar', () => {
    for (const [axiom, regeln] of [['F', 'F=' + 'F'.repeat(400)], ['F', 'F=' + 'F[+F]'.repeat(80)], ['', ''], ['XYZ', 'X=Y,Y=Z'], [']]]F[[[', 'F=[F]F'], ['F', '=F,F=,=,F'], ['F', '__proto__=F,constructor=F,F=_F'], ['F'.repeat(900), 'F=f[F']]) {
      const t = performance.now(), l = generate(cleanGen({ kind: 'lsys', ...defaults('lsys'), regel: 'eigen', tiefe: 14, axiom, regeln })); assert.ok(punkte(l) < 200000 && performance.now() - t < 1500, axiom.slice(0, 9) + '|' + regeln.slice(0, 20)); assert.ok(l.every((x) => x.pts.every(Number.isFinite)));
    }
    for (const p of GENERATORS.flatMap((g) => g.params.filter((x) => x.grenze))) assert.ok(Object.keys(LSYS).every((regel) => p.grenze({ regel, aeste: 5 }) <= p.max));
  });
  it('Zahnräder: Stiftpunkt endet genau auf der Linie, Schlaufen bleiben rund', () => {
    for (const art of ['innen', 'aussen']) for (const [R, r, lagen, d] of [[96, 52, 1, 0.72], [150, 5, 1, 1.6], [24, 120, 3, 0.5], [105, 30, 4, 1]]) for (const t of [0.013, 0.25, 0.5, 0.777, 1]) {
      const q = { kind: 'spiro', art, R, r, d, lagen, versatz: 0.06, t }, l = generate(q), p = l.at(-1).pts, s = spiroAt(q), k = 100 / GENERATORS[0].unit(q), x = (s.x * Math.cos(s.rot) - s.y * Math.sin(s.rot)) * k, y = (s.x * Math.sin(s.rot) + s.y * Math.cos(s.rot)) * k;
      assert.ok(Math.hypot(x - p.at(-2), y - p.at(-1)) < 1e-6, JSON.stringify(q));
      // Richtungsänderung je Schritt: vorher bekam ein kleines Rad nur drei Punkte je Schlaufe
      if (d <= 1 && lagen === 1) for (let i = 4; i < p.length; i += 2) { const a = Math.atan2(p[i - 1] - p[i - 3], p[i - 2] - p[i - 4]), b = Math.atan2(p[i + 1] - p[i - 1], p[i] - p[i - 2]), w = Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a))); if (i < p.length - 2) assert.ok(w < 0.5, `${JSON.stringify(q)} knickt um ${w}`); }
    }
  });
  it('Symmetrien beginnen mit dem gezeichneten Strich', () => { for (const art of Object.keys(SYMMETRIES)) assert.ok(symmetry({ art, n: 8, tiefe: 4, faktor: 0.72, dreh: 30, weite: 160 }, 12, -7)[0].every((v, i) => Math.abs(v - [1, 0, 0, 1, 0, 0][i]) < 1e-9), art); });
});
