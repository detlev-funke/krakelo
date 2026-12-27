// Gebaute Fassung unter einem Unterpfad wie auf GitHub Pages: Offline-Betrieb, Updates, Teilen, Manifest.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { appendFile, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { serve } from '../../tools/serve.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const bauen = (dir, sha) => execFileSync('node', ['tools/build.mjs', dir], { env: { ...process.env, KRAKELO_SHA: sha } }).toString();

/** Baut Version „eins“, liefert sie unter /krakelo/ aus und startet den Browser. www darf der Test verändern. */
async function mitPwa(f, opt) {
  const tmp = await mkdtemp(join(tmpdir(), 'krakelo-')), www = join(tmp, 'www'); bauen(www, 'eins');
  let s = await serve(www, 0, '/krakelo/'); const port = s.address().port, base = `http://localhost:${port}/krakelo/`, b = await chromium.launch(opt);
  try {
    const ctx = await b.newContext({ viewport: { width: 1000, height: 700 } }), errors = [];
    const tab = async (path = '') => { const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(base + path); await bereit(p); return p; };
    // Server wirklich abschalten: das trifft Seite und Service Worker gleichermaßen
    const aus = async () => { await new Promise((ok) => { s.close(ok); s.closeAllConnections(); }); }, an = async () => { s = await serve(www, port, '/krakelo/'); };
    await f({ ctx, tab, base, www, errors, aus, an, neu: (sha) => bauen(www, sha) });
  } finally { await b.close(); s.close(); await rm(tmp, { recursive: true, force: true }); }
}
const bereit = (p) => p.waitForSelector('html[data-bereit]');
/** Wartet, bis der Service Worker die Seite steuert */
const gesteuert = (p) => p.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated');
const caches_ = (p) => p.evaluate(async () => (await caches.keys()).filter((k) => k.startsWith('krakelo-')));
const meldungen = (p) => p.locator('.toast').allTextContents();
const befehl = async (p, name) => { await p.keyboard.press('Control+k'); await p.locator('.pal[open] input').fill(name); await p.keyboard.press('Enter'); };
/** „Nach Updates suchen“ über die Palette; liefert die Meldung */
const suchen = async (p) => { await p.evaluate(() => document.querySelectorAll('.toast').forEach((t) => t.remove())); await befehl(p, 'Nach Updates suchen'); await p.locator('.toast').first().waitFor(); return (await meldungen(p)).at(-1); };
const version = async (p) => { await befehl(p, 'Einstellungen'); const t = await p.locator('dialog[open] .note', { hasText: 'Version' }).first().textContent(); await p.keyboard.press('Escape'); return t; };
const strich = async (p, y = 300) => { await p.mouse.move(300, y); await p.mouse.down(); for (let i = 1; i < 12; i++) await p.mouse.move(300 + i * 20, y + (i % 3) * 9); await p.mouse.up(); };
/** Zahl der Elemente im zuletzt gespeicherten Scribble */
const gespeichert = (p) => p.evaluate(() => new Promise((ok) => { const r = indexedDB.open('krakelo'); r.onsuccess = () => { const q = r.result.transaction('data').objectStore('data').getAll(); q.onsuccess = () => { r.result.close(); ok(q.result.map((j) => JSON.parse(j)).filter((j) => j.docs).map((j) => j.docs[0].layers.reduce((n, l) => n + l.items.length, 0))); }; }; }));
const BEREIT = /neue Version.*bereit/i;

describe('PWA', { concurrency: 3 }, () => {
test('Erststart meldet kein Update, danach läuft alles offline', () => mitPwa(async ({ tab, aus, www, errors }) => {
  const p = await tab(); await gesteuert(p); await p.waitForTimeout(600);
  assert.ok(!(await meldungen(p)).some((t) => BEREIT.test(t)), 'Updatemeldung beim Erststart');
  await aus(); await p.reload(); await bereit(p);
  const dateien = (await readdir(www, { recursive: true, withFileTypes: true })).filter((f) => f.isFile() && !['LICENSE', '.nojekyll', 'sw.js', 'index.html'].includes(f.name)).map((f) => join(f.parentPath, f.name).slice(www.length + 1));
  assert.ok(dateien.length > 25);
  assert.deepEqual(await p.evaluate(async (l) => { const weg = []; for (const f of l) if (!(await fetch(f).catch(() => null))?.ok) weg.push(f); return weg; }, dateien), []);
  const worker = await p.evaluate(() => new Promise((ok) => { const w = new Worker('js/trace-worker.js', { type: 'module' }); w.onerror = () => ok('Fehler'); w.onmessage = (e) => { if (!('progress' in e.data)) ok(Object.keys(e.data)[0]); }; w.postMessage({ img: new ImageData(8, 8), opt: {} }); }));
  assert.ok(['done', 'error'].includes(worker), worker);
  assert.equal(await p.evaluate(async () => (await import('./js/kern.js')).bereit), true, 'Der Rechenkern läuft offline und trotz Content-Security-Policy');
  await strich(p); const t = await p.context().newPage(); await t.goto(new URL('theorie.html', p.url()).href); assert.match(await t.title(), /Theorie/); assert.equal(await t.locator('#kruemmung').count(), 1); await t.close(); assert.deepEqual(errors, []);
}));

test('Update wird gemeldet, sichert das Scribble und wartet auf Zustimmung', () => mitPwa(async ({ tab, neu, errors }) => {
  const p = await tab(); await gesteuert(p); const [alt] = await caches_(p);
  assert.match(await suchen(p), /neuesten Stand/);
  await p.evaluate(() => { window.alt = true; }); neu('zwei'); await befehl(p, 'Nach Updates suchen');
  await p.locator('.toast', { hasText: BEREIT }).waitFor(); await p.waitForTimeout(400);
  assert.equal(await p.evaluate(() => window.alt), true, 'Ohne Zustimmung neu geladen'); assert.match(await version(p), /\+eins/);
  await strich(p); await Promise.all([p.waitForEvent('load'), p.getByRole('button', { name: 'Aktualisieren' }).click()]); await bereit(p);
  assert.match(await version(p), /\+zwei/); assert.deepEqual(await gespeichert(p), [1]);
  const k = await caches_(p); assert.equal(k.length, 1); assert.notEqual(k[0], alt); assert.deepEqual(errors, []);
}));

test('Unvollständige Veröffentlichung schadet nicht und heilt beim nächsten Versuch', () => mitPwa(async ({ tab, neu, www, aus, an }) => {
  const p = await tab(); await gesteuert(p); const offline = async () => { await aus(); await p.reload(); await bereit(p); assert.match(await version(p), /\+eins/); await an(); };
  neu('zwei'); await appendFile(join(www, 'js/ui.js'), '\n// gemischt'); assert.match(await suchen(p), /fehlgeschlagen/); await offline();
  neu('drei'); await rm(join(www, 'js/trace.js')); assert.match(await suchen(p), /fehlgeschlagen/); await offline();
  // Derselbe Commit noch einmal gebaut (Workflow erneut gestartet), aber unvollständig ausgeliefert
  await p.waitForTimeout(5); neu('eins'); await rm(join(www, 'js/trace.js')); assert.match(await suchen(p), /fehlgeschlagen/); await offline();
  neu('vier'); await befehl(p, 'Nach Updates suchen'); await Promise.all([p.waitForEvent('load'), p.getByRole('button', { name: 'Aktualisieren' }).click()]); await bereit(p); assert.match(await version(p), /\+vier/);
}));

test('Scheitert schon die erste Installation, heilt „Nach Updates suchen“ ohne Neuladen', () => mitPwa(async ({ ctx, tab, neu, www, aus }) => {
  // Auf das Scheitern selbst warten: vor der Anmeldung gibt es ebenfalls noch keine Registrierung
  await ctx.addInitScript(() => { const c = navigator.serviceWorker, f = c.register.bind(c); c.register = async (...a) => (window.reg = await f(...a)); });
  await appendFile(join(www, 'js/ui.js'), '\n// gemischt'); const p = await tab(); await p.waitForFunction(() => window.reg && !(window.reg.installing || window.reg.waiting || window.reg.active));
  neu('eins'); assert.match(await suchen(p), /neuesten Stand/); await gesteuert(p); await aus(); await p.reload(); await bereit(p);
}));

test('Suche nach Updates: Meldungen für offline und Serverfehler', () => mitPwa(async ({ ctx, tab, www, aus }) => {
  const p = await tab(); await gesteuert(p); assert.match(await suchen(p), /neuesten Stand/);
  const sw = await readFile(join(www, 'sw.js')); await rm(join(www, 'sw.js')); assert.match(await suchen(p), /fehlgeschlagen/);
  await writeFile(join(www, 'sw.js'), sw); assert.match(await suchen(p), /neuesten Stand/);
  await aus(); await ctx.setOffline(true); assert.match(await suchen(p), /Offline/);
}));

test('Mehrere Tabs: nur der zustimmende lädt neu, der andere erfährt von der neuen Version', () => mitPwa(async ({ tab, neu, errors }) => {
  const a = await tab(); await gesteuert(a); const b = await tab(); await gesteuert(b); await b.evaluate(() => { window.alt = true; });
  neu('zwei'); await a.bringToFront(); await befehl(a, 'Nach Updates suchen'); await Promise.all([a.waitForEvent('load'), a.getByRole('button', { name: 'Aktualisieren' }).click()]); await bereit(a);
  await b.bringToFront(); assert.equal(await b.evaluate(() => window.alt), true, 'Tab ungefragt neu geladen');
  await b.locator('.toast', { hasText: BEREIT }).waitFor(); await befehl(b, 'Einstellungen'); assert.match(await b.locator('dialog[open]').textContent(), /\+eins.*Neue Version ist bereit/);
  await b.locator('dialog[open]').getByRole('button', { name: 'Nach Updates suchen' }).click(); await b.waitForTimeout(400); assert.match(await b.locator('dialog[open]').textContent(), /Neue Version ist bereit/);
  await Promise.all([b.waitForEvent('load'), b.getByRole('button', { name: 'Neu starten und aktualisieren' }).click()]); await bereit(b); assert.match(await version(b), /\+zwei/); assert.deepEqual(errors, []);
}));

test('Teilenmenü: gesendete Datei öffnet sich in der App, auch offline', () => mitPwa(async ({ tab, base, aus }) => {
  const p = await tab(); await gesteuert(p); await aus();
  const docs = [{ id: 'geteilt1', name: 'Vom Handy', created: 1, modified: 1, cam: { x: 0, y: 0, z: 1 }, paper: { k: 'blank', c: '#ffffff' }, assets: {}, geo: [], layers: [{ id: 'l1', name: 'Ebene 1', v: true, o: 1, b: 'normal', items: [] }] }];
  await p.evaluate((json) => {
    const f = document.createElement('form'), i = document.createElement('input'), d = new DataTransfer(); d.items.add(new File([json], 'Grüße & Kuß.krakelo', { type: 'application/json' }));
    f.method = 'POST'; f.enctype = 'multipart/form-data'; f.action = './teilen'; i.type = 'file'; i.name = 'dateien'; i.files = d.files; f.append(i); document.body.append(f); f.submit();
  }, JSON.stringify({ format: 'krakelo', version: 1, docs }));
  await p.waitForURL(base); await bereit(p); await p.locator('.toast', { hasText: '„Vom Handy“ geöffnet' }).waitFor();
  assert.equal(await p.evaluate(async () => (await (await caches.open('krakelo-geteilt')).keys()).length), 0);
}));

test('Manifest ist gültig, Krakelo installierbar', () => mitPwa(async ({ ctx, tab, www, base }) => {
  const p = await tab(); await gesteuert(p); const c = await ctx.newCDPSession(p), m = await c.send('Page.getAppManifest');
  assert.deepEqual(m.errors, []); assert.ok(m.url.endsWith('/krakelo/manifest.webmanifest'));
  // Ohne eigene id zählt start_url. „./“ würde gegen den Origin aufgelöst und mit anderen Apps unter github.io kollidieren.
  assert.equal((await c.send('Page.getAppId')).appId, base);
  const f = (await c.send('Page.getInstallabilityErrors')).installabilityErrors.map((e) => e.errorId).filter((e) => e !== 'in-incognito'); assert.deepEqual(f, []);
  const j = JSON.parse(await readFile(join(www, 'manifest.webmanifest'), 'utf8')), da = await readdir(join(www, 'icons'));
  // focus-existing würde Kurzbefehle und geteilte Dateien bei offener App verschlucken
  assert.equal(j.launch_handler.client_mode, 'navigate-existing');
  for (const i of [...j.icons, ...j.shortcuts.flatMap((s) => s.icons)]) {
    assert.ok(da.includes(i.src.split('/').pop()), i.src); if (i.type !== 'image/png') continue;
    const b = await readFile(join(www, i.src)); assert.equal(`${b.readUInt32BE(16)}x${b.readUInt32BE(20)}`, i.sizes, i.src);
  }
  // Der volle Browser prüft Installierbarkeit wirklich, die schlanke Headless-Fassung meldet nie etwas
}, { channel: 'chromium' }));

test('Zielordner darf ./ und Schrägstrich enthalten', async () => {
  const tmp = await mkdtemp(join(tmpdir(), 'krakelo-'));
  try { bauen(tmp + '/./x/', 'eins'); const s = await readFile(join(tmp, 'x/sw.js'), 'utf8'); for (const f of ['./', './js/main.js', './css/app.css', './manifest.webmanifest']) assert.ok(s.includes(`"${f}": "`), f); }
  finally { await rm(tmp, { recursive: true, force: true }); }
});
});
