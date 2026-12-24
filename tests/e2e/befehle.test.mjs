// Befehlspalette, Tastenkürzel, Einstellungen über mehrere Tabs und Aufzeichnung für Fehlerberichte.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { mitApp } from './helfer.mjs';
/** Tastendruck mit frei gewählten Feldern, um andere Tastaturen nachzustellen. mods: 'AltGraph' … */
const taste = (app, o) => app((q) => { const e = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...q, modifierAltGraph: !!q.gr }); (document.activeElement || document.body).dispatchEvent(e); return e.defaultPrevented; }, o);
const pref = (app, k) => app((q) => window.krakelo.prefs[q], k), groesse = (app) => app(() => window.krakelo.size);
const kuerzel = (app, id) => app((q) => window.krakelo.cmd.keysOf(window.krakelo.cmd.map.get(q)), id);
const aendern = async (page, app, id, f) => { await app((q) => { window.krakelo.cmd.record(q); }, id); await f(); await page.waitForFunction(() => !document.querySelector('dialog[open]')); };
const klick = (page, name) => page.getByRole('button', { name, exact: true }).click();

describe('Befehle', { concurrency: 3 }, () => {
test('Palette: suchen, mit Tastatur wählen, zuletzt benutzte zuerst', () => mitApp(async ({ page, app, errors }) => {
  const erste = () => page.locator('#pal li').first().locator('.ti').textContent();
  await page.keyboard.press('Control+k'); await page.locator('.pal input').fill('radier'); assert.equal(await erste(), 'Radieren'); await page.keyboard.press('Enter'); assert.equal(await pref(app, 'tool'), 'radierer');
  await page.keyboard.press('Control+Shift+p'); assert.equal(await erste(), 'Radieren');
  for (const [q, t] of [['ebene neu', 'Neue Ebene'], ['foto', 'Bild einfügen'], ['glätte erh', 'Glätte erhöhen'], ['RÜCK', 'Rückgängig'], ['einstel', 'Einstellungen']]) { await page.locator('.pal input').fill(q); assert.equal(await erste(), t, q); }
  await page.locator('.pal input').fill('xqzxq'); assert.match(await page.locator('#pal').textContent(), /Kein Befehl/); await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter'); assert.ok(await page.locator('dialog.pal[open]').isVisible());
  await page.locator('.pal input').fill(''); await page.keyboard.press('ArrowDown'); assert.equal(await page.locator('.pal input').getAttribute('aria-activedescendant'), await page.locator('#pal li[aria-selected=true]').getAttribute('id'));
  await page.keyboard.press('ArrowUp'); await page.keyboard.press('ArrowUp'); assert.equal(await page.locator('#pal li[aria-selected=true]').count(), 1); await page.keyboard.press('Escape');
  await page.reload(); await page.waitForSelector('html[data-bereit]'); await page.keyboard.press('Control+k'); assert.equal(await erste(), 'Radieren'); assert.deepEqual(errors, []);
}));

test('Kürzel ändern, Konflikt lösen, entfernen, Standard, über Neuladen hinweg', () => mitApp(async ({ page, app }) => {
  await aendern(page, app, 'papier', async () => { await page.keyboard.press('e'); assert.match(await page.locator('dialog[open]').textContent(), /Bisher belegt mit „Radieren“/); await klick(page, 'Übernehmen'); });
  assert.deepEqual(await kuerzel(app, 'papier'), ['E']); assert.deepEqual(await kuerzel(app, 'w-radierer'), []);
  await page.reload(); await page.waitForSelector('html[data-bereit]'); assert.deepEqual(await kuerzel(app, 'papier'), ['E']);
  // Standard holt das Kürzel zurück, statt es doppelt zu vergeben
  await aendern(page, app, 'w-radierer', () => klick(page, 'Standard')); assert.deepEqual(await kuerzel(app, 'w-radierer'), ['E']); assert.deepEqual(await kuerzel(app, 'papier'), []); await page.keyboard.press('e'); assert.equal(await pref(app, 'tool'), 'radierer');
  // Entfernen allein mit der Tastatur: Enter betätigt die Schaltfläche und wird nicht aufgenommen
  await aendern(page, app, 'w-text', async () => { await page.getByRole('button', { name: 'Entfernen' }).focus(); await page.keyboard.press('Enter'); }); assert.deepEqual(await kuerzel(app, 'w-text'), []);
  await page.keyboard.press('t'); assert.equal(await pref(app, 'tool'), 'radierer');
}));

test('Standardkürzel sind eindeutig', () => mitApp(async ({ app }) => {
  assert.deepEqual(await app(() => { const n = {}; for (const c of window.krakelo.cmd.list) for (const k of c.def) (n[k] ||= []).push(c.id); return Object.entries(n).filter(([, v]) => v.length > 1); }), []);
}));

test('Kürzel auf deutscher Tastatur unter Windows, Linux und Mac', () => mitApp(async ({ page, app }) => {
  const z = () => app(() => window.krakelo.view.cam.z), g0 = await groesse(app);
  await page.keyboard.press('.'); const g1 = await groesse(app); assert.ok(g1 > g0); await page.keyboard.press(','); assert.ok(await groesse(app) < g1);
  let g = await groesse(app); const waechst = async (o, t) => { assert.equal(await taste(app, o), true, t); const n = await groesse(app); assert.ok(n > g, t); g = n; };
  await waechst({ key: ']', code: 'Digit9', gr: true }, 'AltGr unter Linux'); await waechst({ key: ']', code: 'Digit9', gr: true, ctrlKey: true, altKey: true }, 'AltGr unter Windows'); await waechst({ key: ']', code: 'Digit6', altKey: true }, '⌥6 auf dem Mac');
  await taste(app, { key: '+', code: 'BracketRight' }); assert.ok(Math.abs(await z() - 1.4) < 1e-6); await taste(app, { key: '-', code: 'Slash', metaKey: true }); assert.ok(Math.abs(await z() - 1) < 1e-6);
  const id = () => app(() => window.krakelo.store.doc.id), alt = await id(); await taste(app, { key: 'Dead', code: 'KeyN', metaKey: true, altKey: true }); await page.waitForFunction((a) => window.krakelo.store.doc.id !== a, alt);
  const neu = await id(); await taste(app, { key: 'n', code: 'KeyN', ctrlKey: true, altKey: true, gr: true }); await page.waitForFunction((a) => window.krakelo.store.doc.id !== a, neu);
  const c = (o) => app(async (q) => (await import('/js/commands.js')).chord(new KeyboardEvent('keydown', { ...q, modifierAltGraph: !!q.gr })), o);
  assert.equal(await c({ key: 'ß', code: 'Minus' }), 'ß'); assert.equal(await c({ key: 'Z', code: 'KeyY', shiftKey: true, ctrlKey: true }), 'Mod+Shift+Z'); assert.equal(await c({ key: 'y', code: 'KeyZ', altKey: true }), 'Alt+Y');
  assert.equal(await c({ key: '˙', code: 'KeyH', altKey: true }), 'Alt+H'); assert.equal(await c({ key: 'Dead', code: 'Equal' }), null); assert.equal(await c({ key: 'AltGraph', code: 'AltRight' }), null); assert.equal(await c({ key: ',', code: 'Comma', metaKey: true }), 'Mod+,');
}));

test('Kürzel ruhen in Textfeldern und Dialogen', () => mitApp(async ({ page, app }) => {
  const vorher = await pref(app, 'tool'); await page.keyboard.press('Control+k'); await page.keyboard.type('ev'); await page.keyboard.press('Escape'); assert.equal(await pref(app, 'tool'), vorher);
  await page.keyboard.press('Control+,'); await page.keyboard.press('e'); assert.equal(await pref(app, 'tool'), vorher); await page.keyboard.press('Escape');
  for (const art of ['input', 'textarea', 'select']) { await app((t) => { document.querySelector('#probe')?.remove(); const i = document.createElement(t); i.id = 'probe'; document.querySelector('#ui').append(i); i.focus(); }, art); await page.keyboard.press('e'); assert.equal(await pref(app, 'tool'), vorher, art); }
  await app(() => document.querySelector('#probe').remove()); await page.keyboard.press('e'); assert.equal(await pref(app, 'tool'), 'radierer');
}));

test('Mehrere Tabs drehen sich gegenseitig keine Einstellungen zurück', () => mitApp(async ({ page, ctx, base, app, set }) => {
  const b = await ctx.newPage(); await b.goto(base); await b.waitForSelector('html[data-bereit]');
  await set({ theme: 'dark' }); await app(() => { window.krakelo.cmd.setKeys('w-radierer', ['Q']); window.krakelo.flush(); });
  await b.waitForFunction(() => window.krakelo.prefs.keys['w-radierer']?.[0] === 'Q');
  await b.evaluate(() => { window.krakelo.set('smooth', 0.9); window.krakelo.flush(); });
  await page.reload(); await page.waitForSelector('html[data-bereit]'); assert.equal(await pref(app, 'theme'), 'dark'); assert.equal(await pref(app, 'smooth'), 0.9); assert.deepEqual(await kuerzel(app, 'w-radierer'), ['Q']);
}));
});

describe('Aufzeichnung', { concurrency: 3 }, () => {
const bericht = (app) => app(() => window.krakelo.debug.bericht()), elemente = (app) => app(() => window.krakelo.store.layers.map((l) => l.items.map((e) => [e.t, e.p?.length])));
const span = (app, ms) => app((s) => { const k = window.krakelo; k.set('debug', false); k.debug.span = s; k.set('debug', true); }, ms);

test('Aus Zustand und Aktionsliste lässt sich die Sitzung nachstellen', () => mitApp(async ({ page, app, draw, set, ctx, base, errors }) => {
  await draw((t) => [300 + t * 200, 250]); await page.keyboard.press('Control+a'); await set({ debug: false }); await set({ debug: true }); assert.deepEqual((await bericht(app)).zustand.auswahl, [[0, 0]]);
  await page.keyboard.press('Escape'); await set({ tool: 'stift', debug: false }); await set({ debug: true });
  await draw((t) => [300 + t * 300, 400 + Math.sin(t * 9) * 60]); await page.keyboard.press('Control+z'); await page.keyboard.press('Control+Shift+z'); await set({ smooth: 0.8 }); await page.keyboard.press('+'); await draw((t) => [500, 300 + t * 200]);
  const b = await bericht(app), soll = await elemente(app); assert.equal(b.zustand.dokument.docs[0].layers[0].items.length, 1); assert.equal(soll[0].length, 3);
  assert.deepEqual(b.aktionen.filter((a) => a.art === 'befehl').map((a) => a.wert), ['undo', 'redo', 'zoomrein']); assert.ok(b.aktionen.some((a) => a.name === 'smooth' && a.wert === 0.8));
  const p = await ctx.newPage(); await p.goto(base); await p.waitForSelector('html[data-bereit]');
  await p.evaluate(async (r) => {
    const k = window.krakelo, { parse } = await import('/js/format.js'), [d] = parse(JSON.stringify(r.zustand.dokument)); for (const [n, v] of Object.entries(r.zustand.einstellungen)) k.set(n, v); k.store.load(d); k.view.setCam(d.cam);
    for (const a of r.aktionen) {
      if (a.art === 'befehl') k.run(a.wert); else if (a.art === 'einstellung') k.set(a.name, a.wert); else if (a.art === 'blick') k.view.setCam({ x: a.x, y: a.y, z: a.z });
      if (a.art === 'zeiger' && a.ziel === 'blatt') for (let i = 0, n = a.punkte.length; i < n; i += 4) { const [, clientX, clientY, pressure] = a.punkte.slice(i, i + 4); document.querySelector('#blatt').dispatchEvent(new PointerEvent(i === 0 ? 'pointerdown' : i + 4 < n ? 'pointermove' : 'pointer' + a.ende, { bubbles: true, pointerId: 1, pointerType: a.typ, isPrimary: true, button: a.taste, buttons: 1, clientX, clientY, pressure })); }
    }
  }, b);
  assert.deepEqual(await p.evaluate(() => window.krakelo.store.layers.map((l) => l.items.map((e) => [e.t, e.p?.length]))), soll); assert.deepEqual(errors, []);
}));

test('Reicht immer weit genug zurück und bleibt begrenzt, Stillstand verdrängt nichts', () => mitApp(async ({ page, app }) => {
  await span(app, 600); for (let i = 0; i < 14; i++) { await app((n) => window.krakelo.debug.add('probe', n), i); await page.waitForTimeout(150); }
  let n = (await bericht(app)).aktionen.filter((a) => a.art === 'probe').map((a) => +a.wert); assert.equal(n.at(-1), 13); assert.ok(n.length >= 4 && n.length < 13, String(n)); assert.ok(await app(() => window.krakelo.debug.teile.length) <= 3);
  // Zweimal abrufen liefert dasselbe; nach langer Pause sind die letzten Aktionen noch da
  await page.waitForTimeout(1500); const m = (await bericht(app)).aktionen.filter((a) => a.art === 'probe').map((a) => +a.wert); assert.deepEqual(m, n);
  await app(() => { for (let i = 0; i < 200; i++) window.krakelo.view.zoomAt(1.001); }); n = (await bericht(app)).aktionen.filter((a) => a.art === 'blick'); assert.equal(n.length, 1);
}));

test('Öffnen eines anderen Scribbles legt dessen Zustand in die Liste', () => mitApp(async ({ app, draw }) => {
  await draw((t) => [300 + t * 200, 250]); const alt = await app(() => window.krakelo.store.doc.id); await app(() => window.krakelo.newDoc()); await draw((t) => [300 + t * 200, 350]);
  const b = await bericht(app), i = b.aktionen.findIndex((a) => a.art === 'geladen'); assert.ok(i > 0); assert.notEqual(b.aktionen[i].zustand.dokument.docs[0].id, alt); assert.ok(b.aktionen.slice(i).some((a) => a.art === 'zeiger'));
}));

test('Fehlerbericht zeigt die Aktionsliste und legt sie nur auf Wunsch bei; aus heißt aus', () => mitApp(async ({ page, app, draw, errors }) => {
  await draw((t) => [300 + t * 200, 250]); const laden = async () => { const namen = [], f = (d) => namen.push(d); page.on('download', f); await page.getByRole('button', { name: 'Datei speichern' }).click(); await page.waitForTimeout(1300); page.off('download', f); return namen; };
  await page.keyboard.press('Control+Shift+b'); assert.equal(await page.locator('dialog[open] video').count(), 0); await page.getByText(/Aktionsliste ansehen/).click(); assert.match(await page.locator('dialog[open] pre').textContent(), /zeiger {2}mouse auf blatt/);
  const d = await laden(); assert.deepEqual(d.map((x) => x.suggestedFilename().split('-')[1]), ['bericht'], 'nur eine Datei'); const { readFile } = await import('node:fs/promises'), lies = async (x) => JSON.parse(await readFile(await x.path(), 'utf8'));
  const j = (await lies(d[0])).aufzeichnung; assert.equal(j.format, 'krakelo-aufzeichnung'); assert.ok(j.zustand.dokument.docs.length === 1 && j.aktionen.length > 0);
  await page.getByText('Aufzeichnung beilegen').click(); const ohne = await laden(); assert.equal(ohne.length, 1); assert.equal((await lies(ohne[0])).aufzeichnung, undefined); await page.keyboard.press('Escape');
  await app(() => window.krakelo.set('debug', false)); await draw((t) => [300 + t * 200, 450]); assert.equal(await bericht(app), null); await page.keyboard.press('Control+Shift+b'); assert.match(await page.locator('dialog[open]').textContent(), /Aufzeichnung ist aus/); assert.deepEqual(errors, []);
}));
});
