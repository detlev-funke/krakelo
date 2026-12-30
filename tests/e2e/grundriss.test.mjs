// Grundrisse: gerade Linien, Formen, Drehen in Stufen, dauerndes Markieren, Maße und Bemaßung
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { mitApp } from './helfer.mjs';

const mit = (f, o) => mitApp(async (a) => {
  const { app, page } = a; await app(() => { const k = window.krakelo; Object.assign(window, { K: k, V: k.view, S: k.store }); k.set('brush', 'fine'); k.set('finger', 'ja'); S.setPaper({ k: 'blank', c: '#ffffff' }); V.setCam({ x: innerWidth / 2, y: innerHeight / 2, z: 1 }, false); });
  a.zug = async (von, bis, taste, davor) => { await page.mouse.move(...von); if (taste) await page.keyboard.down(taste); await page.mouse.down(); for (const p of [[(von[0] + bis[0]) / 2, (von[1] + bis[1]) / 2 + 3], bis]) await page.mouse.move(...p); await davor?.(); await page.mouse.up(); if (taste) await page.keyboard.up(taste); };
  a.letztes = () => app(() => { const e = S.layer.items.at(-1); return e && { fo: e.fo, bm: e.bm, m: e.m, p: e.p, s: e.s, n: S.layer.items.length }; });
  a.masse = () => app(async () => { const m = (await import('/js/mass.js')).massVon(S.selected()); return m && [m.w, m.h ?? null, m.winkel == null ? null : (m.winkel * 180) / Math.PI]; });
  await f(a); assert.deepEqual(a.errors, []);
}, o);
const nah = (a, b, t = 0.01, was = '') => assert.ok(Math.abs(a - b) <= t, `${was} ${a} statt ${b}`);

describe('Grundriss', { concurrency: 3 }, () => {
  test('Strg beim Zeichnen: sofort eine gerade Linie, senkrecht, waagerecht oder in 5°-Schritten', () => mit(async ({ app, page, zug, letztes }) => {
    await zug([400, 200], [409, 400], 'Control', async () => assert.equal(await app(() => V.live?.items[0][0].fo), 'linie', 'schon beim Ziehen')); let e = await letztes(); assert.equal(e.fo, 'linie'); assert.deepEqual(e.p.slice(3, 5), [0, 200]);
    await zug([400, 200], [600, 190], 'Control'); e = await letztes(); assert.deepEqual(e.p.slice(3, 5), [200, 0]); await zug([400, 200], [500, 262], 'Control'); e = await letztes(); nah((Math.atan2(e.p[4], e.p[3]) * 180) / Math.PI, 30);
    // Erst mitten im Strich gedrückt und vor dem Absetzen losgelassen: bleibt gerade
    await page.mouse.move(300, 300); await page.mouse.down(); await page.mouse.move(320, 330); await page.mouse.move(350, 310); await page.keyboard.down('Control'); await page.mouse.move(420, 306); await page.keyboard.up('Control'); await page.mouse.move(500, 304); await page.mouse.up(); e = await letztes(); assert.equal(e.fo, 'linie'); assert.deepEqual(e.p.slice(3, 5), [200, 0]);
    await zug([300, 400], [500, 420]); e = await letztes(); assert.equal(e.fo, undefined, 'ohne Strg frei'); assert.equal(e.n, 5);
  }));
  test('Formwerkzeug: Rechteck, Oval, Kreis und Linie, dazu Quadrat und von der Mitte aus', () => mit(async ({ app, page, zug, letztes }) => {
    await page.keyboard.press('r'); assert.equal(await app(() => K.prefs.tool), 'form'); const box = () => app(async () => (await import('/js/scene.js')).boxOfAll([{ ...S.layer.items.at(-1), s: 0 }]).map(Math.round));
    await zug([500, 400], [300, 280]); assert.equal((await letztes()).fo, 'rect'); assert.deepEqual(await box(), [300, 280, 500, 400], 'nach links oben gezogen');
    await zug([300, 280], [400, 340], 'Control'); assert.deepEqual(await box(), [300, 280, 400, 380]); await zug([400, 300], [450, 320], 'Alt'); assert.deepEqual(await box(), [350, 280, 450, 320]);
    for (const [n, fo] of [['Oval', 'oval'], ['Kreis', 'oval'], ['Linie', 'linie']]) { await page.getByRole('button', { name: n, exact: true }).or(page.getByRole('radio', { name: n, exact: true })).first().click(); await zug([300, 300], [420, 360]); assert.equal((await letztes()).fo, fo, n); if (n === 'Kreis') assert.deepEqual(await box(), [300, 300, 420, 420]); if (n === 'Oval') assert.deepEqual(await box(), [300, 300, 420, 360]); }
    const n = (await letztes()).n; await page.mouse.click(700, 300); assert.equal((await letztes()).n, n, 'Tippen legt nichts an'); assert.equal(n, 6);
    await page.locator('#b-rast').click(); await zug([600, 300], [606, 420]); assert.deepEqual((await letztes()).p.slice(3, 5), [0, 120], 'Einrasten ersetzt Strg'); await app(() => { S.undo(); }); assert.equal((await letztes()).n, 6);
  }));
  test('Formen mit dem Finger auf dem Handy, alle Werkzeuge haben Platz', () => mit(async ({ app, page, letztes }) => {
    await page.locator('#t-form').tap(); const c = await page.context().newCDPSession(page), T = (type, x, y) => c.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
    await T('touchStart', 80, 200); await T('touchMove', 150, 260); await T('touchMove', 230, 300); await T('touchEnd'); const e = await letztes(); assert.equal(e.fo, 'rect'); assert.deepEqual([e.p[3] - e.p[0], e.p[7] - e.p[4]], [150, 100]);
    assert.deepEqual(await app(() => [...document.querySelectorAll('#werkzeug .ib, #dock button')].filter((b) => b.offsetParent).filter((b) => { const r = b.getBoundingClientRect(); return r.left < 0 || r.right > innerWidth || r.width < 28; }).map((b) => b.id || b.title)), []);
  }, { context: { viewport: { width: 360, height: 700 }, hasTouch: true, isMobile: true } }));
  test('Drehen mit Strg rastet in 5°-Schritten ein, Größe ziehen lässt die Strichstärke', () => mit(async ({ app, page, zug, masse, letztes }) => {
    await page.keyboard.press('r'); await zug([400, 300], [600, 400]); await page.keyboard.press('a'); const griff = () => app(() => { const b = K.tools.screenBox(); return [(b[0] + b[2]) / 2, b[1] - 28, (b[1] + b[3]) / 2]; });
    let [x, y, my] = await griff(); const r = my - y, w = 0.41; await zug([x, y], [x + r * Math.sin(w), my - r * Math.cos(w)], 'Control'); nah((await masse())[2], 25); await app(() => S.undo());
    await app(() => K.set('rast', true)); [x, y] = await griff(); await zug([x, y], [x + r * Math.sin(w), my - r * Math.cos(w)]); nah((await masse())[2], 25, 0.01, 'Schalter Einrasten'); await app(() => { S.undo(); K.set('rast', false); });
    [x, y] = await griff(); await zug([x, y], [x + r * Math.sin(w), my - r * Math.cos(w)]); const frei = (await masse())[2]; assert.ok(Math.abs(frei - 25) > 0.5 && Math.abs(frei - 23.5) < 1.5, `ohne Strg frei: ${frei}`); await app(() => S.undo());
    const b = await app(() => K.tools.screenBox()), vor = await app(() => { V.frame(); return S.selected()[0].s; }); await zug([b[2], b[3]], [b[2] + 120, b[3] + 60]); const m = await masse(), e = await letztes(); assert.ok(m[0] > 300 && m[1] > 150); assert.equal(e.s, vor); nah(Math.hypot(e.m[0], e.m[1]), 1);
  }));
  test('Zuletzt Gezeichnetes bleibt auf Wunsch immer markiert, das Werkzeug wechselt nicht', () => mit(async ({ app, page, zug }) => {
    const wahl = () => app(() => [K.prefs.tool, S.sel.size, S.sel.has(S.layer.items.at(-1)?.id)]), knopf = page.locator('#b-immer'); await zug([300, 200], [500, 210]); assert.deepEqual(await wahl(), ['stift', 0, false]);
    await knopf.click(); assert.equal(await knopf.getAttribute('aria-pressed'), 'true'); assert.deepEqual(await wahl(), ['stift', 1, true], 'gleich den letzten'); for (const y of [300, 400]) { await zug([300, y], [500, y + 10]); assert.deepEqual(await wahl(), ['stift', 1, true]); }
    await page.keyboard.press('r'); assert.deepEqual(await wahl(), ['form', 1, true]); await zug([600, 300], [700, 380]); assert.deepEqual(await wahl(), ['form', 1, true]); await zug([700, 380], [780, 440]); assert.equal(await app(() => S.layer.items.length), 5, 'an der Ecke des markierten weiterzeichnen');
    await app(() => K.saveNow()); await page.waitForTimeout(400); await page.reload(); await page.waitForSelector('html[data-bereit]'); await app(() => Object.assign(window, { K: krakelo, V: krakelo.view, S: krakelo.store })); assert.equal(await knopf.getAttribute('aria-pressed'), 'true', 'nach dem Neuladen'); await zug([300, 500], [500, 520]); assert.equal(await app(() => S.sel.size), 1);
    await page.keyboard.press('q'); assert.deepEqual((await wahl()).slice(0, 2), ['form', 0]); await zug([300, 550], [500, 580]); assert.equal(await app(() => S.sel.size), 0);
  }));
  test('Markiertes lässt sich beim Zeichnen am Griff verschieben, darin und daran wird weitergezeichnet', () => mit(async ({ app, page, zug }) => {
    const stand = () => app(() => [S.layer.items.length, S.sel.size, ...S.layer.items[0].m.slice(4)]), griff = () => app(() => K.tools.schiebOrt()); await app(() => { K.set('autosel', true); K.set('form', 'rect'); K.set('tool', 'form'); });
    await zug([500, 300], [700, 450]); let [n, , x, y] = await stand(); let g = await griff(); await zug(g, [g[0] + 60, g[1] + 40]); assert.deepEqual(await stand(), [1, 1, x + 60, y + 40]); assert.equal(await app(() => K.prefs.tool), 'form'); await app(() => S.undo()); assert.deepEqual(await stand(), [1, 1, x, y]);
    await page.mouse.click(...g); assert.deepEqual(await stand(), [1, 1, x, y], 'Tippen auf den Griff ändert nichts');
    // Genau so auch mit dem Stift, dort darf er weder auf der Linie noch im Rechteck stören
    await app(() => K.set('tool', 'stift')); g = await griff(); await zug(g, [g[0] - 30, g[1] + 20]); assert.deepEqual(await stand(), [1, 1, x - 30, y + 20]); await app(() => S.undo());
    await zug([500, 380], [600, 390]); assert.equal((await stand())[0], 2, 'an der Wand angesetzt'); await app(() => S.select([S.layer.items[0].id])); await zug([560, 350], [640, 400]); [n, , ...g] = await stand(); assert.equal(n, 3, 'im Rechteck'); assert.deepEqual(g, [x, y]);
    // Ragt die Auswahl aus dem Bild, bleibt der Griff erreichbar
    await app(() => { S.select([S.layer.items[0].id]); V.setCam({ ...V.cam, y: V.cam.y + 330 }, false); }); g = await griff(); assert.ok(g[1] >= 92 && g[1] < 800); await zug(g, [g[0] + 50, g[1]]); assert.deepEqual((await stand()).slice(2), [x + 50, y]);
    await app(() => V.setCam({ x: 9000, y: 9000, z: 1 }, false)); assert.equal(await griff(), null);
  }));
  test('Fluchten rasten beim Zeichnen, Verschieben und Skalieren ein, mit Hilfslinie und abschaltbar', () => mit(async ({ app, page, zug, letztes }) => {
    const box = () => app(async () => { const { kernWelt } = await import('/js/scene.js'), b = kernWelt(S.layer.items.at(-1)), p = V.toScreen(b[0], b[1]), q = V.toScreen(b[2], b[3]); return [...p, ...q].map((v) => +v.toFixed(3)); }), hilfen = () => app(() => K.tools.mode?.hilfen?.map((h) => h[0]).sort().join());
    await app(() => { K.set('form', 'rect'); K.set('tool', 'form'); }); await zug([300, 200], [500, 300]); await zug([505, 196], [650, 304], null, async () => assert.equal(await hilfen(), '0,1,1')); assert.deepEqual(await box(), [500, 200, 650, 300], 'Ansatz und Ende');
    await app(() => K.set('form', 'linie')); await zug([497, 303], [504, 450], 'Control'); assert.deepEqual(await box(), [500, 300, 500, 450]); await zug([300, 400], [494, 404], 'Control'); assert.deepEqual(await box(), [300, 400, 500, 400], 'waagerecht bis zur Flucht'); await app(() => K.set('tool', 'stift')); await zug([304, 304], [298, 396], 'Control'); assert.deepEqual(await box(), [300, 300, 300, 400], 'mit dem Stift und Strg');
    // Verschieben: linke Kante auf die Flucht bei 300, dann Skalieren bis zur Flucht bei 650
    await app(() => { K.set('form', 'rect'); K.set('flucht', false); K.set('tool', 'form'); }); await zug([330, 520], [430, 580]); assert.deepEqual(await box(), [330, 520, 430, 580]); await app(() => K.set('flucht', true)); await page.keyboard.press('a'); await zug([380, 550], [346, 557], null, async () => assert.match(await hilfen(), /0/)); assert.deepEqual(await box(), [300, 527, 400, 587]);
    const b = await app(() => K.tools.screenBox()), dick = (await letztes()).s; await zug([b[2], (b[1] + b[3]) / 2], [b[2] + 247, (b[1] + b[3]) / 2]); assert.deepEqual(await box(), [300, 527, 650, 587]); assert.equal((await letztes()).s, dick);
    await app(() => { S.undo(); K.set('flucht', false); }); await zug([350, 557], [345, 557]); const f = await box(); assert.equal(f[0], 295, 'ohne Fluchten frei');
  }));
  test('Pfeil: antippen wählt, ziehen verschiebt sofort, im Leeren entsteht ein Rahmen', () => mit(async ({ app, page, zug }) => {
    await app(() => { K.set('form', 'rect'); K.set('flucht', false); K.set('tool', 'form'); }); await zug([400, 200], [700, 500]); await zug([500, 300], [560, 340]); await zug([800, 200], [900, 260]);
    const wahl = () => app(() => S.layer.items.map((e, i) => (S.sel.has(e.id) ? i : '')).join('')), ort = (i) => app((k) => S.layer.items[k].m.slice(4), i); await page.locator('#t-auswahl').click(); assert.equal(await app(() => K.prefs.selMode), 'rect', 'Pfeil ist voreingestellt');
    await page.mouse.click(400, 350); assert.equal(await wahl(), '0'); await page.mouse.click(850, 202); assert.equal(await wahl(), '2'); await page.mouse.click(1000, 600); assert.equal(await wahl(), '');
    const [x, y] = await ort(0); await zug([400, 350], [430, 370]); assert.equal(await wahl(), '0'); assert.deepEqual(await ort(0), [x + 30, y + 20], 'ohne vorher auszuwählen'); await app(() => S.undo());
    // Das kleine Rechteck liegt im markierten großen und lässt sich trotzdem einzeln greifen; die leere Fläche darin zieht das große
    const [u, v] = await ort(1); await zug([500, 320], [520, 330]); assert.equal(await wahl(), '1'); assert.deepEqual(await ort(1), [u + 20, v + 10]); assert.deepEqual(await ort(0), [x, y]); await page.mouse.click(400, 350); await zug([620, 420], [630, 440]); assert.deepEqual(await ort(0), [x + 10, y + 20]);
    await page.mouse.click(1000, 600); await zug([380, 180], [950, 560]); assert.equal(await wahl(), '012', 'Rahmen'); await page.mouse.click(1000, 600); await page.mouse.click(850, 202); await page.keyboard.down('Shift'); await page.mouse.click(520, 311); await page.keyboard.up('Shift'); assert.equal(await wahl(), '12', 'Umschalt ergänzt');
    await page.getByRole('radio', { name: 'Lasso' }).click(); assert.equal(await app(() => K.prefs.selMode), 'lasso'); await page.keyboard.press('Escape');
  }));
  test('Position eingeben und Nullpunkt setzen', () => mit(async ({ app, page, zug }) => {
    await page.keyboard.press('r'); await zug([600, 300], [700, 380]); await page.keyboard.press('a'); await app(() => { S.setPaper({ ms: 100, me: 'm' }); K.run('masse'); }); const gib = async (id, t) => { await page.locator('#' + id).fill(t); await page.keyboard.press('Enter'); }, wert = (id) => page.locator('#' + id).inputValue(), m = 960 / 25.4;
    await gib('m-x', '2,5'); await gib('m-y', '-1'); const o = await app(() => S.layer.items[0].m.slice(4)); nah(o[0], 2.5 * m); nah(o[1], -m); assert.deepEqual([await wert('m-x'), await wert('m-y')], ['2,5', '-1']); await page.getByRole('button', { name: 'Nullpunkt an Auswahl' }).click(); assert.deepEqual([await wert('m-x'), await wert('m-y')], ['0', '0']); assert.deepEqual(await app(() => S.layer.items[0].m.slice(4)), o, 'das Blatt bleibt, wie es ist');
    await gib('m-x', '100 cm'); nah((await app(() => S.layer.items[0].m[4])), 3.5 * m); await gib('m-x', 'x'); assert.equal(await wert('m-x'), '1'); await page.getByRole('button', { name: 'Nullpunkt zurücksetzen' }).click(); assert.equal(await wert('m-x'), '3,5');
  }));
  test('Mit „Auswählen“ sind auch dünne Linien gut zu greifen', () => mit(async ({ app, page, zug, masse }) => {
    await app(() => { K.set('form', 'linie'); K.set('tool', 'form'); K.set('selMode', 'lasso'); }); await zug([400, 300], [700, 300]); await page.keyboard.press('a'); const m = () => app(() => S.layer.items[0].m.slice(4)), [x, y] = await m();
    await zug([550, 312], [570, 392]); assert.deepEqual(await m(), [x + 20, y + 80]); const w = (await masse())[0]; const b = await app(() => K.tools.screenBox()); await zug([b[2], b[3]], [b[2] + 90, b[3]]); assert.ok((await masse())[0] > w + 60, 'an der Ecke weiter skalieren');
  }));
  test('Maße eingeben, Maßstab umrechnen und eichen', () => mit(async ({ app, page, zug, masse }) => {
    await page.keyboard.press('r'); await zug([300, 250], [500, 350]); await page.keyboard.press('a'); await page.keyboard.press('Shift+M'); const gib = async (id, t) => { await page.locator('#' + id).fill(t); await page.keyboard.press('Enter'); }, wert = (id) => page.locator('#' + id).inputValue(), mm = 96 / 25.4;
    const schritte = () => app(() => S.undoStack.length), n0 = await schritte(); await gib('m-stab', '50'); assert.equal(await schritte(), n0 + 1, 'eine Eingabe, ein Schritt'); await gib('m-w', '4,2'); nah((await masse())[0], (4200 / 50) * mm); assert.equal(await wert('m-w'), '4,2'); await gib('m-h', '300 cm'); nah((await masse())[1], (3000 / 50) * mm); assert.equal(await wert('m-h'), '3'); await gib('m-winkel', '30'); nah((await masse())[2], 30);
    await gib('m-w', 'quatsch'); assert.equal(await wert('m-w'), '4,2'); nah((await masse())[0], (4200 / 50) * mm, 0.01, 'Unsinn ändert nichts');
    await page.getByLabel('Einheit', { exact: true }).selectOption('mm'); assert.equal(await wert('m-w'), '4200'); await page.getByText('Maßeinheit anzeigen').click(); assert.equal(await app(() => S.doc.paper.mo), true); await app(() => S.undo()); assert.ok(!(await app(() => S.doc.paper.mo)));
    await page.getByLabel('Einheit', { exact: true }).selectOption('cm'); assert.equal(await wert('m-w'), '420'); await page.getByText('Seitenverhältnis behalten').click(); await gib('m-w', '210'); assert.equal(await wert('m-h'), '150');
    const px = (await masse())[0]; await gib('m-echt', '1000'); nah((await masse())[0], px, 0.01, 'Eichen ändert nur den Maßstab'); assert.equal(await wert('m-w'), '1000'); await app(() => S.undo()); assert.equal(await wert('m-w'), '210');
  }));
  test('Bemaßung: beim Ziehen, auf dem Blatt, im Verlauf und im Export', () => mit(async ({ app, page, zug, letztes }) => {
    await app(() => { window.dunkel = (x, y, w, h) => { V.frame(); const d = V.dpr, q = V.ctx.getImageData(x * d, y * d, w * d, h * d).data; let n = 0; for (let i = 0; i < q.length; i += 4) if (q[i] < 160) n++; return n; }; V.overlay = () => {}; K.set('bemass', true); K.set('form', 'rect'); K.set('tool', 'form'); });
    const oben = () => app(() => dunkel(300, 270, 200, 24)); assert.equal(await oben(), 0); await zug([300, 300], [500, 420], null, async () => assert.ok((await oben()) > 100, 'schon beim Ziehen')); assert.ok((await letztes()).bm > 0); assert.ok((await oben()) > 100);
    await app(() => K.run('bemassung')); assert.equal(await oben(), 0); await app(() => S.undo()); assert.ok((await oben()) > 100);
    const r = await app(async () => { const { toSVG, toPNG } = await import('/js/export.js'), svg = toSVG(S.doc), b = await createImageBitmap(await toPNG(K)), c = new OffscreenCanvas(b.width, b.height).getContext('2d'); c.drawImage(b, 0, 0); const q = c.getImageData(0, 0, b.width, Math.round(b.height * 0.15)).data; let n = 0; for (let i = 0; i < q.length; i += 4) if (q[i + 3] > 200 && q[i] < 160) n++; return { t: svg.match(/>([^<]*\u00a0m)</g), xml: new DOMParser().parseFromString(svg, 'image/svg+xml').querySelector('parsererror') === null, w: b.width, n }; });
    assert.deepEqual(r.t, ['>5,29\u00a0m<', '>3,18\u00a0m<']); assert.ok(r.xml); assert.ok(r.w > 210); assert.ok(r.n > 50, `Maßlinie im PNG: ${r.n}`);
  }));
  test('2000 bemaßte Formen bleiben flüssig', () => mit(async ({ app }) => {
    const ms = await app(async () => { const { formPunkte } = await import('/js/form.js'); S.commit('Test', { layers: [{ ...S.layer, items: Array.from({ length: 2000 }, (_, i) => ({ id: 'x' + i, t: 's', m: [1, 0, 0, 1, (i % 50) * 90, Math.floor(i / 50) * 70], p: formPunkte('rect', 0, 0, 60, 40), b: 'fine', c: '#000000', s: 2, l: 0, g: 0, fo: 'rect', bm: 9 })) }] }); V.frame(); V.frame(); const z = []; for (let i = 0; i < 15; i++) { V.pan(-7, -5); const t = performance.now(); V.frame(); z.push(performance.now() - t); } return z.sort((a, b) => a - b)[7]; });
    console.log(`# 2000 bemaßte Formen: ${ms.toFixed(1)} ms je Bild`); assert.ok(ms < 60, `${ms} ms`);
  }));
});
