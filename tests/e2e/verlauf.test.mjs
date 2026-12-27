// Verlauf im Browser: Ablage, Tafel, Dateien. Dazu Pipette und Linienstärke beim Spirographen.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { mitApp } from './helfer.mjs';

const mit = (f, o) => () => mitApp(async (q) => {
  const { page, app, draw } = q; q.striche = async (n, y = 200) => { for (let i = 0; i < n; i++) await draw((t) => [250 + 300 * t, y + 30 * i], 6); }; q.zahl = () => app(() => { const S = window.krakelo.store; return [S.layer.items.length, S.undoStack.length, S.redoStack.length]; }); q.lauf = (id) => app((id) => window.krakelo.run(id), id);
  q.lade = async () => { await page.reload(); await page.waitForSelector('html[data-bereit]'); }; await f(q); assert.deepEqual(q.errors, []);
}, o);
const hex = (a) => '#' + a.slice(0, 3).map((v) => v.toString(16).padStart(2, '0')).join('');

describe('Verlauf', { concurrency: 2 }, () => {
  it('bleibt nach dem Neuladen und in anderen Scribbles vollständig, auch rückgängig Gemachtes', mit(async ({ app, striche, zahl, lauf, lade }) => {
    await striche(6); await lauf('undo'); await lauf('undo'); await app(() => window.krakelo.saveNow()); await lade(); assert.deepEqual(await zahl(), [4, 4, 2]);
    await lauf('redo'); assert.deepEqual(await zahl(), [5, 5, 1]); for (let i = 0; i < 5; i++) await lauf('undo'); assert.deepEqual(await zahl(), [0, 0, 6]);
    const id = await app(async () => { const K = window.krakelo; for (let i = 0; i < 6; i++) K.store.redo(); await K.newDoc(); return K.prefs.lastDoc; }); assert.deepEqual(await zahl(), [0, 0, 0]); await app((id) => window.krakelo.openId(id), id); assert.deepEqual(await zahl(), [6, 6, 0]);
    // Es gibt keine Obergrenze mehr
    await app(async () => { const K = window.krakelo, e = K.store.layer.items[0]; for (let i = 0; i < 1200; i++) K.store.add([{ ...e, id: 'x' + i, m: [1, 0, 0, 1, i, 0] }]); await K.saveNow(); }); await lade(); assert.deepEqual(await zahl(), [1206, 1206, 0]); assert.ok(await app(() => { const S = window.krakelo.store, t = performance.now(); S.gehe(3); return performance.now() - t; }) < 1500); assert.deepEqual(await zahl(), [3, 3, 1203]);
  }));
  it('übersteht plötzliches Schließen, auch wenn die Sofortsicherung nur das Bild fasst', mit(async ({ page, app, striche, zahl, lauf, lade }) => {
    await striche(3); await app(() => window.krakelo.saveNow()); await striche(2, 400); await app(() => { window.krakelo.saveNow = () => {}; }); await lade(); assert.deepEqual(await zahl(), [5, 5, 0]); await lauf('undo'); await lauf('undo'); await lauf('undo'); assert.deepEqual(await zahl(), [2, 2, 3]); await lauf('redo'); await lauf('redo'); await lauf('redo'); await app(() => window.krakelo.saveNow());
    await striche(2, 500); await app(() => dispatchEvent(new PageTransitionEvent('pagehide'))); const roh = await app(() => { const n = JSON.parse(localStorage.getItem('krakelo.notfall')); return n && Object.keys(n); }); assert.ok(roh === null || roh.includes('v'));
    await page.waitForTimeout(100); await app(() => window.krakelo.saveNow()); await lade(); assert.deepEqual(await zahl(), [7, 7, 0]);
    await app(async () => { const K = window.krakelo, d = K.store.doc, { stringify } = await import('/js/format.js'); const l = [{ ...d.layers[0], items: d.layers[0].items.slice(0, 1) }]; const n = JSON.stringify({ id: d.id, rev: d.rev, json: stringify([{ ...d, modified: d.modified + 5, layers: l }]) }); addEventListener('pagehide', () => localStorage.setItem('krakelo.notfall', n)); }); await lade();
    assert.deepEqual(await zahl(), [1, 8, 0], 'ohne die Schritte wird daraus einer'); await lauf('undo'); assert.deepEqual(await zahl(), [7, 7, 1]);
  }));
  it('Tafel: viele Schritte auf einmal zurück, Zeitleiste, andere Fassung', mit(async ({ page, app, striche, zahl, lauf, draw }) => {
    await striche(8); await lauf('verlauf'); await page.waitForSelector('.vl [aria-current]'); assert.match(await page.textContent('#panel [role=status]'), /Schritt 8 von 8/); const z = (id) => page.locator(`.vl [data-z="${id}"]`);
    await z('3').click(); assert.deepEqual(await zahl(), [3, 3, 5]); assert.equal(await page.locator('.vl [aria-current]').getAttribute('data-z'), '3'); await z('7').click(); assert.deepEqual(await zahl(), [7, 7, 1]);
    const r = await page.getByRole('slider', { name: 'Zeitleiste' }).boundingBox(); await page.mouse.move(r.x + r.width * 0.86, r.y + r.height / 2); await page.mouse.down(); await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2, { steps: 6 }); await page.mouse.up(); assert.deepEqual(await zahl(), [4, 4, 4], 'Regler lässt sich durchziehen');
    await draw((t) => [250 + 300 * t, 600], 6); assert.deepEqual(await zahl(), [5, 5, 0]); await page.getByRole('button', { name: /Andere Fassung mit 4 Schritte/ }).click(); assert.deepEqual(await zahl(), [8, 8, 0]); await app(() => window.krakelo.saveNow()); await page.reload(); await page.waitForSelector('html[data-bereit]');
    await lauf('verlauf'); await page.getByRole('button', { name: /Andere Fassung mit 1 Schritt/ }).click(); assert.deepEqual(await zahl(), [5, 5, 0]);
    await app(() => { const S = window.krakelo.store, e = S.layer.items[0]; for (let i = 0; i < 3000; i++) S.add([{ ...e, id: 'y' + i }]); }); await page.waitForTimeout(200); assert.ok(await page.locator('.vl button').count() < 60, 'nur sichtbare Zeilen'); await page.locator('.vl').evaluate((e) => { e.scrollTop = e.scrollHeight; }); await z('0').click(); assert.deepEqual(await zahl(), [0, 0, 3005]);
    await page.click('#panel button:has-text("Verlauf löschen")'); await page.locator('dialog button', { hasText: 'Löschen' }).click(); await page.waitForFunction(() => !window.krakelo.store.verlauf.zahl); assert.match(await page.textContent('#panel [role=status]'), /Noch keine/);
  }));
  it('Ist der Speicher voll, geht die Zeichnung vor', mit(async ({ page, app, striche, zahl, lade }) => {
    await striche(3); await app(() => window.krakelo.saveNow()); await striche(1, 400);
    // Kein Platz für Schritte: Die Ablage bricht wie der Browser ab und nennt den Grund
    assert.deepEqual(await app(async () => { const P = IDBObjectStore.prototype, put = P.put, T = IDBTransaction.prototype, voll = new WeakSet(); Object.defineProperty(T, 'error', { get() { return voll.has(this) ? new DOMException('voll', 'QuotaExceededError') : null; } }); P.put = function (v, k) { const r = put.call(this, v, k); if (Array.isArray(k)) { voll.add(this.transaction); try { this.transaction.abort(); } catch { /* schon */ } } return r; }; const { doc } = window.krakelo.store; return [await window.krakelo.saveNow(), doc.stand === doc.modified]; }), [true, true]);
    assert.match(await page.locator('.toast').last().textContent(), /Speicherplatz ist voll/); assert.deepEqual(await zahl(), [4, 4, 0], 'bis zum Schließen geht es weiter zurück'); await lade(); assert.deepEqual(await zahl(), [4, 0, 0]);
  }));
  it('steckt in gespeicherten Dateien, beim Teilen nur auf Wunsch', mit(async ({ page, app, striche, zahl, lauf }) => {
    await striche(4); await lauf('undo'); await app(() => { delete window.showSaveFilePicker; }); const w = page.waitForEvent('download'); await lauf('speichern'); const j = await readFile(await (await w).path(), 'utf8'); assert.equal(JSON.parse(j).docs[0].verlauf.s.length, 5);
    await app(async (j) => { const { parse } = await import('/js/format.js'); await window.krakelo.importDocs(parse(j)); }, j); assert.deepEqual(await zahl(), [3, 3, 1]); await lauf('undo'); assert.deepEqual(await zahl(), [2, 2, 2]);
    await lauf('teilen'); await page.getByRole('radio', { name: 'Krakelo-Datei' }).click(); const hol = async () => { await page.waitForFunction(() => /krakelo ·/.test(document.querySelector('dialog .note').textContent)); const w = page.waitForEvent('download'); await page.locator('dialog button', { hasText: 'Herunterladen' }).click(); return JSON.parse(await readFile(await (await w).path(), 'utf8')).docs[0].verlauf?.s.length; };
    assert.equal(await hol(), undefined); await page.getByRole('switch', { name: /Verlauf mitgeben/ }).check(); assert.equal(await hol(), 5); await page.keyboard.press('Escape');
    await lauf('galerie'); await page.locator('dialog .card .fuss button').first().click(); await page.getByRole('menuitem', { name: 'Duplizieren' }).click(); await page.locator('dialog .card .bild[aria-label*="Kopie"]').click(); await page.waitForFunction(() => / Kopie/.test(window.krakelo.store.doc.name)); assert.deepEqual(await zahl(), [2, 2, 2]);
  }));
});

describe('Spirograph', { concurrency: 2 }, () => {
  it('Pipette nimmt Farben für Linie, Füllung und Farbfaden auf, ohne die Figur zu verschieben', mit(async ({ page, app, lauf }) => {
    await app(() => { const K = window.krakelo; K.store.add([{ id: 'r', t: 'p', m: [1, 0, 0, 1, 0, 0], subs: [{ c: [-600, -300, -600, -300, -500, -300, -500, -300, -500, -300, -500, 300, -500, 300, -500, 300, -600, 300, -600, 300, -600, 300, -600, -300, -600, -300], z: true }], f: '#d23c32', k: null, s: 0 }]); });
    const [x, y] = await app(() => window.krakelo.view.toScreen(-550, 0)), el = () => app(() => { const { m, k, f, ac } = window.krakelo.preview.el; return { m, k, f, farben: ac?.farben }; });
    await lauf('gen-spiro'); const vor = await el(); await page.click('#b-pipette'); assert.match(await page.textContent('#dock'), /Linie/); await page.mouse.click(x, y); const n = await el(); assert.deepEqual([n.m, n.k], [vor.m, '#d23c32']); assert.equal(await page.locator('#dock .pri').count(), 1, 'danach geht es normal weiter');
    await page.getByRole('button', { name: 'Füllung: Farbe vom Blatt aufnehmen' }).click(); await page.mouse.click(x, y); assert.equal((await el()).f, '#d23c32'); await lauf('undo'); assert.equal((await el()).f, null); await page.keyboard.press('i'); await page.keyboard.press('Escape'); assert.ok(await app(() => window.krakelo.preview && !window.krakelo.preview.pick), 'Escape beendet nur die Pipette');
    await page.getByRole('radio', { name: 'Gießen', exact: true }).click(); await page.click('#b-pipette'); await page.mouse.click(x, y); assert.deepEqual((await el()).farben, ['#d23c32']); assert.deepEqual((await el()).m, vor.m);
    await page.getByRole('radio', { name: 'Ziehen', exact: true }).click(); assert.equal(await page.locator('#b-pipette').count(), 0);
  }));
  it('Linienstärke und Ausflussrate richten sich nach der Figur, bis man sie selbst einstellt', mit(async ({ page, app, lauf, set }) => {
    await set({ brush: 'marker' }); await app(() => window.krakelo.setSize(40)); await lauf('gen-spiro'); const s = () => app(() => { const e = window.krakelo.preview.el; return [e.s, e.ac?.rate]; }), gen = (g) => app((g) => window.krakelo.preview.set(g), g);
    const [a] = await s(); assert.ok(a < 1.5, `feine Linie trotz dickem Pinsel: ${a}`); await gen({ R: 105, r: 41 }); const [b] = await s(); assert.ok(b < a * 0.5, 'dichter heißt feiner'); await page.getByRole('radio', { name: 'Gießen', exact: true }).click(); const [, dicht] = await s(); await gen({ R: 96, r: 52 }); const [, locker] = await s(); assert.ok(dicht < locker && locker <= 100, `${dicht} ${locker}`);
    const regler = (n, v) => page.locator(`#panel input[aria-label="${n}"]`).evaluate((e, v) => { e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); }, String(v)); await regler('Ausflussrate', 700); const [, r] = await s(); await gen({ R: 105, r: 41 }); assert.equal((await s())[1], r, 'Eigenes bleibt'); await page.getByRole('radio', { name: 'Linie', exact: true }).click(); await regler('Linienstärke', 600); const [d] = await s(); await gen({ R: 96, r: 52 }); assert.equal((await s())[0], d);
  }));
});
