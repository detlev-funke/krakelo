// Speichern, Galerie, Export, Teilen, Zwischenablage, Bilder, Handschrift und Dialoge
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { mitApp } from './helfer.mjs';

/** Kurzform im Browser: T(id) fügt ein Textelement ein */
const start = (f, o) => mitApp(async (a) => {
  a.page.setDefaultTimeout(8000);
  const helfer = () => { window.T = (id, x = 0) => window.krakelo.store.add([{ id, t: 't', m: [1, 0, 0, 1, x, 0], tx: id, c: '#d23c32', s: 40, f: 'sans' }]); window.texte = () => window.krakelo.store.layers.flatMap((l) => l.items).map((e) => e.tx); };
  await a.ctx.addInitScript(helfer); await a.app(helfer);
  const toast = async (re) => a.page.waitForFunction((q) => [...document.querySelectorAll('.toast')].some((t) => new RegExp(q).test(t.textContent)), re.source);
  const file = async (tun) => { const w = a.page.waitForEvent('download'); await tun(); const d = await w; return { name: d.suggestedFilename(), text: await readFile(await d.path(), 'utf8') }; };
  await f({ ...a, toast, file, knopf: (n) => a.page.getByRole('button', { name: n, exact: true }) });
}, o);
const neuLaden = async (page) => { await page.reload(); await page.waitForSelector('html[data-bereit]'); };

test('Beim Wechseln geht nichts verloren, auch nicht bei Speicherfehlern', () => start(async ({ app }) => {
  const r = await app(async () => {
    const k = window.krakelo, id = k.store.doc.id, put = IDBObjectStore.prototype.put, o = {}; T('a');
    // Genau während des Schreibens kommt noch ein Strich dazu
    let once = true; IDBObjectStore.prototype.put = function (...a) { if (once) { once = false; T('b'); } return put.apply(this, a); };
    await k.newDoc(); IDBObjectStore.prototype.put = put; o.neu = texte(); await k.openId(id); o.zurueck = texte();
    T('c'); IDBObjectStore.prototype.put = () => { throw new Error('voll'); }; o.fehler = await k.newDoc().catch((e) => e.message); IDBObjectStore.prototype.put = put; o.offen = [k.store.doc.id === id, texte()];
    // Schnell hintereinander: der letzte Klick gewinnt
    await k.newDoc(); T('zwei'); await k.saveNow(); const z = k.store.doc.id; await k.openId(id); await Promise.all([k.openId(z), k.openId(id), k.openId(z), k.openId(id)]); o.letzter = k.store.doc.id === id; return o;
  });
  assert.deepEqual(r, { neu: [], zurueck: ['a', 'b'], fehler: 'Das Scribble bleibt offen, weil es sich nicht speichern ließ.', offen: [true, ['a', 'b', 'c']], letzter: true });
}));
test('Autospeichern kommt auch bei stetigem Zeichnen dran, umbenannte leere Blätter bleiben', () => start(async ({ app, page }) => {
  await app(async () => { T('a'); const now = Date.now; Date.now = () => now() + 11000; T('b'); await new Promise((r) => setTimeout(r, 300)); Date.now = now; });
  assert.equal(await app(() => window.krakelo.store.doc.saved), true);
  await app(async () => { await window.krakelo.newDoc(); window.krakelo.renameDoc('Leer, aber benannt'); await window.krakelo.saveNow(); }); await neuLaden(page); assert.equal(await app(() => window.krakelo.store.doc.name), 'Leer, aber benannt');
}));
test('Zwei Fenster überschreiben sich nicht', () => start(async ({ page, ctx, base, app, errors }) => {
  await app(async () => { T('a'); await window.krakelo.saveNow(); window.krakelo.flush(); }); const B = await ctx.newPage(); await B.goto(base); await B.waitForSelector('html[data-bereit]'); assert.deepEqual(await B.evaluate(() => texte()), ['a']);
  // B zeichnet: A übernimmt es von selbst und zerstört es auch durch Verschieben nicht
  await B.evaluate(() => { T('b'); return window.krakelo.saveNow(); }); await page.waitForFunction(() => texte().length === 2); await app(() => { window.krakelo.view.pan(9, 9); return window.krakelo.saveNow(); });
  // Beide zeichnen gleichzeitig: beide Fassungen bleiben erhalten
  await app(() => T('c-A')); await B.evaluate(() => { T('c-B'); return window.krakelo.saveNow(); }); await app(() => window.krakelo.saveNow());
  assert.deepEqual([await app(() => texte()), await B.evaluate(() => texte())], [['a', 'b', 'c-A'], ['a', 'b', 'c-B']]); assert.match(await app(() => window.krakelo.store.doc.name), /2\. Fenster/);
  const all = await app(async () => { const s = await (await import('/js/storage.js')).storage(), l = await s.list(); return (await Promise.all(l.map((m) => s.get(m.id)))).map((j) => JSON.parse(j).docs[0].layers[0].items.map((e) => e.tx).join()).sort(); }); assert.deepEqual(all, ['a,b,c-A', 'a,b,c-B']); assert.deepEqual(errors, []);
}));
test('Galerie: suchen, umbenennen, duplizieren, löschen, sichern und wieder einlesen', () => start(async ({ page, app, knopf, toast, file, errors }) => {
  await app(async () => { for (const n of ['Haus', '<img src=x onerror=alert(1)>', 'Baum']) { await window.krakelo.newDoc(); T(n); window.krakelo.renameDoc(n); await window.krakelo.saveNow(); } await window.krakelo.run('galerie'); });
  const namen = () => page.locator('.card b').allTextContents(), menu = async (n, was) => { await page.getByRole('button', { name: 'Aktionen für ' + n, exact: true }).click(); await page.getByRole('menuitem', { name: was }).click(); };
  await page.waitForSelector('.card b'); assert.deepEqual((await namen()).sort(), ['<img src=x onerror=alert(1)>', 'Baum', 'Haus']); assert.equal(await page.locator('.card .bild img').count(), 3, 'Vorschaubilder');
  await page.getByLabel('Scribbles durchsuchen').fill('hau'); await page.waitForFunction(() => document.querySelectorAll('.card b').length === 1); await page.getByLabel('Scribbles durchsuchen').fill('gibtsnicht'); await page.waitForSelector('text=Kein Scribble mit diesem Namen.'); await page.getByLabel('Scribbles durchsuchen').fill('');
  await menu('Haus', 'Umbenennen'); await page.locator('dialog input[type=text]').fill('Villa'); await page.keyboard.press('Enter'); await page.waitForSelector('b:text-is("Villa")');
  await menu('Villa', 'Duplizieren'); await page.waitForSelector('b:text-is("Villa Kopie")');
  const f = await file(() => knopf('Alle sichern').click()); assert.match(f.name, /^krakelo-sicherung-.*\.krakelo$/); assert.equal(JSON.parse(f.text).docs.length, 4);
  // „Baum“ ist offen: auch ein noch laufendes Speichern darf ihn nicht zurückholen
  await app(() => { window.krakelo.view.pan(3, 3); window.krakelo.saveNow(); }); await menu('Baum', 'Löschen'); await knopf('Löschen').click(); await page.waitForFunction(() => document.querySelectorAll('.card b').length === 3); assert.deepEqual(await app(() => texte()), []);
  await page.getByRole('button', { name: 'Villa öffnen', exact: true }).click(); await page.waitForFunction(() => texte()[0] === 'Haus'); assert.equal(await page.locator('dialog').count(), 0);
  await app((t) => window.krakelo.openFiles([new File([t], 'x.krakelo')]), f.text); await toast(/4 Scribbles importiert/);
  assert.equal(await app(async () => { await window.krakelo.saveNow(); const l = await (await (await import('/js/storage.js')).storage()).list(); return l.filter((m) => m.thumb).length; }), 7, 'Importierte haben eine Vorschau, Vorhandene bleiben'); assert.deepEqual(errors, []);
}));
test('Bösartige Datei lädt nichts nach und führt nichts aus', () => start(async ({ page, app, base }) => {
  const fremd = []; page.on('request', (r) => { if (!r.url().startsWith(base) && !/^(blob|data):/.test(r.url())) fremd.push(r.url()); }); page.on('dialog', (d) => { fremd.push('alert'); d.dismiss(); });
  const x = '"><img src=http://boese.test/a onerror=alert(1)><script>alert(2)</script>', P = [0, 0, 0.5, 90, 40, 0.5];
  await app((d) => window.krakelo.openFiles([new File([JSON.stringify({ format: 'krakelo', version: 1, docs: [d] })], 'böse.krakelo')]), { name: x, paper: { k: x, c: 'url(http://boese.test/p)' }, assets: { a: { src: 'http://boese.test/b.png', w: 9, h: 9 }, k: { src: 'data:image/png;base64,AAAA', w: 9, h: 9 } }, layers: [{ n: x, items: [{ t: 's', p: P, b: x, c: x, s: 1e300 }, { t: 't', tx: x + '\u0000\u001b\ud800', c: x, s: 20 }, { t: 'i', a: 'a', w: 9, h: 9 }, { t: 'i', a: 'k', w: 9, h: 9 }, { t: 's', p: P, m: [1e12, 0, 0, 1e12, 1e18, 0], b: 'aqua', c: '#ff0000', s: 9 }, { t: 's', p: P, m: [1e18, 0, 0, 1e18, 0, 0], b: 'feder', c: '#ff0000', s: 9 }, { t: 's', p: P, m: [0, 0, 0, 0, 0, 0], b: 'feder', c: '#ff0000', s: 9 }] }] });
  await app(() => { window.krakelo.run('ebenen'); window.krakelo.run('zoomalles'); }); await page.waitForTimeout(150);
  const svg = await app(async () => { const X = await import('/js/export.js'); await X.toPNG(window.krakelo); await window.krakelo.saveNow(); return X.toSVG(window.krakelo.store.doc); });
  assert.equal(await app((s) => { const d = new DOMParser().parseFromString(s, 'image/svg+xml'); return [d.querySelector('parsererror')?.textContent, d.querySelectorAll('script,img').length].join(); }, svg), ',0'); assert.ok(!/href="http|url\(http/.test(svg));
  await app(() => window.krakelo.run('galerie')); await page.waitForSelector('.card b'); assert.deepEqual(fremd, []); assert.equal(await app(() => window.krakelo.store.doc.saved), true);
}));

/** Ein Element je Pinsel und Typ */
const alles = async () => {
  const k = window.krakelo, S = k.store, { BRUSHES } = await import('/js/brushes.js'), c = document.createElement('canvas'); c.width = c.height = 8; const x = c.getContext('2d'); x.fillStyle = '#0f7f6d'; x.fillRect(0, 0, 8, 8); S.doc.assets.b = { src: c.toDataURL(), w: 8, h: 8 };
  const e = BRUSHES.map((b, i) => { const p = []; for (let j = 0; j <= 40; j++) p.push(j * 5, b.id === 'spray' ? 0 : Math.sin(j / 5) * 22, 0.3 + 0.01 * j); return { id: 's' + i, t: 's', m: [1, 0, 0, 1, (i % 3) * 270, Math.floor(i / 3) * 85], p, b: b.id, c: ['#1f2a6b', '#d23c32', '#0f7f6d', '#f08a24'][i % 4], s: b.size, l: 2, g: 0.3, ...(b.id === 'aqua' ? { w: 0.5, c2: '#f6cf2d' } : {}) }; });
  e.push({ id: 't', t: 't', m: [1, 0, 0, 1, 0, 430], tx: 'Äpfel & <Birnen>\nZeile 2', c: '#7a45c2', s: 30, f: 'sans' }, { id: 'i', t: 'i', m: [1, 0, 0, 1, 300, 430], a: 'b', w: 60, h: 60 }, { id: 'p', t: 's', m: [1, 0, 0, 1, 400, 450], p: [0, 0, 0.5], b: 'fine', c: '#000000', s: 20, l: 0, g: 0 },
    { id: 'g', t: 'g', m: [0.9, 0.2, -0.2, 0.9, 480, 420], o: 0.5, c: [{ id: 'g1', t: 'p', m: [1, 0, 0, 1, 0, 0], subs: [{ c: [0, 0, 30, -30, 70, -30, 100, 0, 100, 40, 60, 80, 0, 80], z: true }], f: '#5fa83b', k: '#000000', s: 3 }, { id: 'g2', t: 's', m: [100, 0, 0, 100, 0, 20], p: [0, 0, 0.5, 0.505, 0.105, 0.5, 1.2, 0, 0.5], b: 'feder', c: '#d23c32', s: 0.121, l: 1, g: 0 }] });
  S.add(e); S.addLayer(); S.patchLayer(S.layer.id, { o: 0.4, b: 'multiply' }); S.add([{ id: 'z', t: 's', m: [1, 0, 0, 1, 0, 60], p: [0, 0, 0.5, 300, 150, 0.5, 600, 100, 0.5], b: 'fine', c: '#2f8fd6', s: 60, l: 1, g: 0 }]);
};
test('SVG ist gültig und sieht aus wie das PNG', () => start(async ({ app }) => {
  await app(alles);
  for (const art of ['normal', 'dunkel ohne Papier', 'dunkel', 'winzig', 'riesig', 'leer']) {
    const r = await app(async (art) => {
      const S = window.krakelo.store, X = await import('/js/export.js'), bg = !art.includes('ohne'); let n = 0;
      if (art.startsWith('dunkel')) { S.setPaper({ c: '#26304a', k: 'punkte' }); n++; } if (art === 'winzig' || art === 'riesig') { const k = art === 'winzig' ? 1e-7 : 1e6; S.edit('x', (e) => ({ ...e, m: e.m.map((v, i) => v * k + (i === 4 ? 7000 : 0)) })); n++; } if (art === 'leer') { S.edit('x', () => null); n++; }
      const svg = X.toSVG(S.doc, undefined, { bg }), png = await createImageBitmap(await X.toPNG(window.krakelo, undefined, { bg })); while (n--) S.undo();
      const im = new Image(); im.src = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' })); await im.decode(); const W = 800, H = Math.round((800 * png.height) / png.width);
      const [a, b] = [png, im].map((q) => { const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.drawImage(q, 0, 0, W, H); return x.getImageData(0, 0, W, H).data; }); let big = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 180) big++;
      return { err: new DOMParser().parseFromString(svg, 'image/svg+xml').querySelector('parsererror')?.textContent, grob: (100 * big) / (W * H), max: Math.max(png.width, png.height) };
    }, art);
    assert.equal(r.err, undefined, art); assert.ok(r.grob < 0.6, `${art}: ${r.grob.toFixed(2)} % der Pixel weichen stark ab`); assert.ok(r.max >= 2390 && r.max <= 2400, `${art}: ${r.max} px`);
  }
}));
test('Teilen-Dialog ohne Teilenmenü: Format, Papier, nur Auswahl, Link', () => start(async ({ page, app, knopf, file, toast, base, errors }) => {
  await app(async () => { T('links', -300); T('rechts', 200); const S = window.krakelo.store; S.addLayer(); T('oben', 0); window.krakelo.set('tool', 'auswahl'); S.select([S.layers[0].items[0].id]); window.krakelo.run('teilen'); });
  const fertig = (re) => page.waitForFunction((q) => new RegExp(q).test(document.querySelector('dialog .note').textContent), re.source); await fertig(/\.png · /);
  assert.equal(await page.getByRole('button', { name: 'Teilen …' }).isVisible(), false); assert.equal(await knopf('Kopieren').isVisible(), true);
  await page.getByRole('switch', { name: 'Nur die Auswahl' }).check(); await page.getByRole('radio', { name: 'Krakelo-Datei' }).click(); await fertig(/\.krakelo · /); assert.equal(await knopf('Kopieren').isVisible(), false); assert.equal(await page.locator('img.vorschau').isVisible(), false);
  const f = await file(() => knopf('Herunterladen').click()); assert.deepEqual(JSON.parse(f.text).docs[0].layers.map((l) => l.items.map((e) => e.tx)), [['links'], []]);
  await page.getByRole('radio', { name: 'Vektor (SVG)' }).click(); await fertig(/\.svg · /); const s = await file(() => knopf('Herunterladen').click()); assert.ok(s.text.includes('links') && !s.text.includes('rechts'));
  await knopf('Kopieren').click(); await toast(/SVG-Code kopiert/); assert.match(await app(() => navigator.clipboard.readText()), /^<svg/);
  await page.getByRole('switch', { name: 'Nur die Auswahl' }).uncheck(); await fertig(/\.svg · /); await knopf('Als Link teilen').click(); await toast(/Link kopiert/); const u = await app(() => navigator.clipboard.readText()); assert.ok(u.startsWith(base + '#k='));
  const n = await page.context().newPage(); await n.goto(u); await n.waitForFunction(() => window.krakelo?.store.layers.length === 2); assert.deepEqual(await n.evaluate(() => [texte(), location.hash]), [['links', 'rechts', 'oben'], '']);
  await n.evaluate(() => { location.hash = '#k=kaputt'; }); await n.waitForSelector('.toast:has-text("unvollständig oder beschädigt")'); assert.deepEqual(errors, []);
}, { context: { permissions: ['clipboard-read', 'clipboard-write'] } }));
test('Teilen-Dialog mit Teilenmenü, das .krakelo nur als .txt annimmt', () => start(async ({ page, app }) => {
  await app(() => { window.weg = []; navigator.canShare = ({ files }) => files.every((f) => !f.name.endsWith('.krakelo')); navigator.share = async (d) => { if (window.nein) throw Object.assign(new Error('x'), { name: window.nein }); window.weg.push(d.files[0].name); }; T('a'); window.krakelo.renameDoc('Mein: Bild/1'); window.krakelo.run('teilen'); });
  const teilen = page.getByRole('button', { name: 'Teilen …' }); await teilen.waitFor(); await app(() => { window.nein = 'AbortError'; }); await teilen.click(); assert.equal(await page.locator('dialog').count(), 1, 'Abbrechen lässt den Dialog offen');
  await app(() => { window.nein = 'NotAllowedError'; }); await teilen.click(); await page.waitForSelector('text=Das Teilenmenü hat die Datei abgelehnt'); await app(() => { window.nein = ''; }); await page.getByRole('radio', { name: 'Krakelo-Datei' }).click(); await page.waitForSelector('text=/\\.krakelo · /'); await teilen.click(); await page.waitForFunction(() => !document.querySelector('dialog'));
  assert.deepEqual(await app(() => window.weg), ['Mein- Bild-1.krakelo.txt']);
}));
