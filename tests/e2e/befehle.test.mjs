// Befehlspalette, Tastenkürzel, Einstellungen über mehrere Tabs und Debugvideo.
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

describe('Debugvideo', { concurrency: 3 }, () => {
/** Fertigen Clip abspielen und vermessen */
const clip = (app) => app(async () => {
  const d = window.krakelo.debug, b = await d.clip(); if (!b) return null; const v = document.createElement('video'); v.muted = true; v.src = URL.createObjectURL(b);
  await new Promise((ok, no) => { v.onloadedmetadata = ok; v.onerror = () => no(new Error('Video nicht abspielbar: ' + v.error?.message)); });
  // Bis zum Ende abspielen: ohne Suchindex landet ein Sprung sonst auf dem ersten Bild
  await new Promise((ok, no) => { v.onended = ok; v.onerror = () => no(new Error('Video beschädigt: ' + v.error?.message)); v.playbackRate = 8; v.play().catch(no); });
  const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight; const x = c.getContext('2d'); x.drawImage(v, 0, 0);
  return { dauer: v.duration, bytes: b.size, w: c.width, h: c.height, links: [...x.getImageData(4, c.height / 2 - 10, 1, 1).data], mitte: [...x.getImageData(c.width / 2, c.height / 2 - 10, 1, 1).data], laeufe: d.rec.length };
});
const kurz = (app, span) => app((s) => { const k = window.krakelo; k.set('debug', false); k.debug.span = s; k.set('debug', true); }, span);

test('Rolliert, bleibt begrenzt und reicht auch beim zweiten Abruf weit genug zurück', () => mitApp(async ({ page, app, draw, errors }) => {
  await kurz(app, 2); await draw((t) => [300 + t * 300, 300]); await page.waitForTimeout(7000);
  for (let i = 0; i < 2; i++) { const c = await clip(app); assert.ok(c.dauer >= 1.8 && c.dauer < 5.5, `Dauer ${c.dauer}`); assert.ok(c.laeufe <= 2); assert.ok(c.bytes < 2e6); }
  await app(() => window.krakelo.set('debug', false)); assert.equal(await clip(app), null); assert.equal(await app(() => window.krakelo.debug.rec.length), 0);
  await app(() => window.krakelo.set('debug', true)); await page.waitForTimeout(600); assert.ok((await clip(app)).dauer > 0); assert.deepEqual(errors, []);
}));

test('Übersteht Größenänderung ohne Verzerrung', () => mitApp(async ({ page, app, errors }) => {
  await app(() => window.krakelo.store.setPaper({ k: 'blank', c: '#ffffff' })); await page.waitForTimeout(800); await page.setViewportSize({ width: 600, height: 900 }); await page.waitForTimeout(1200);
  const c = await clip(app); assert.deepEqual([c.w, c.h], [640, 420]); assert.ok(c.links[0] < 170, `Rand ${c.links}`); assert.ok(c.mitte[0] > 230, `Blatt ${c.mitte}`); assert.deepEqual(errors, []);
}));

test('Verborgene Zeit verdrängt nicht, was vor dem Tab-Wechsel war', () => mitApp(async ({ page, app }) => {
  await kurz(app, 3); await page.waitForTimeout(2300); const zeigen = (h) => app((v) => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => v }); document.dispatchEvent(new Event('visibilitychange')); }, h);
  const ids = () => app(() => { const d = window.krakelo.debug; window.erste ||= d.rec[0]; return [d.rec.length, d.rec[0] === window.erste, d.rec[0].mr.state]; });
  await ids(); await zeigen(true); await page.waitForTimeout(7000); assert.deepEqual(await ids(), [1, true, 'paused']); await zeigen(false); await page.waitForTimeout(400); assert.deepEqual(await ids(), [1, true, 'recording']);
  const c = await clip(app); assert.ok(c.dauer > 1.8 && c.dauer < 5, `Dauer ${c.dauer}`);
}));

test('Ohne MediaRecorder läuft alles außer dem Video', () => mitApp(async ({ ctx, base }) => {
  const p = await ctx.newPage(), f = []; p.on('pageerror', (e) => f.push(e.message)); await p.addInitScript(() => { delete window.MediaRecorder; }); await p.goto(base); await p.waitForSelector('html[data-bereit]');
  await p.keyboard.press('Control+Shift+b'); assert.match(await p.locator('dialog[open]').textContent(), /kann kein Video aufnehmen/); assert.deepEqual(f, []);
}));
});
