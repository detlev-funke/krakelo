// Speichern, Galerie, Export, Teilen, Zwischenablage, Bilder, Handschrift und Dialoge
import { test as einzeln, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { mitApp } from './helfer.mjs';
import { lies } from '../pnglesen.mjs';

/** Kurzform im Browser: T(id) fügt ein Textelement ein */
const start = (f, o) => mitApp(async (a) => {
  a.page.setDefaultTimeout(8000);
  const helfer = () => { window.T = (id, x = 0) => window.krakelo.store.add([{ id, t: 't', m: [1, 0, 0, 1, x, 0], tx: id, c: '#d23c32', s: 40, f: 'sans' }]); window.texte = () => window.krakelo.store.layers.flatMap((l) => l.items).map((e) => e.tx); };
  await a.ctx.addInitScript(helfer); await a.app(helfer);
  const toast = async (re) => a.page.waitForFunction((q) => [...document.querySelectorAll('.toast')].some((t) => new RegExp(q).test(t.textContent)), re.source);
  const file = async (tun) => { const w = a.page.waitForEvent('download'); await tun(); const d = await w; return { name: d.suggestedFilename(), text: await readFile(await d.path(), 'utf8') }; };
  await f({ ...a, toast, file, knopf: (n) => a.page.getByRole('button', { name: n, exact: true }) });
}, o);
/** Jeder Test hat seinen eigenen Browser; je zwei laufen nebeneinander */
const reihe = [], test = (n, f) => reihe.push([n, f]);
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
  const n = await page.context().newPage(); await n.goto(u); await n.waitForSelector('html[data-bereit]'); assert.equal(await n.evaluate(() => window.krakelo.store.layers.length), 2); assert.deepEqual(await n.evaluate(() => [texte(), location.hash]), [['links', 'rechts', 'oben'], '']);
  await n.evaluate(() => { location.hash = '#k=kaputt'; }); await n.waitForSelector('.toast:has-text("unvollständig oder beschädigt")'); assert.deepEqual(errors, []);
}, { context: { permissions: ['clipboard-read', 'clipboard-write'] } }));
test('Teilen-Dialog mit Teilenmenü, das .krakelo nur als .txt annimmt', () => start(async ({ page, app }) => {
  await app(() => { window.weg = []; navigator.canShare = ({ files }) => files.every((f) => !f.name.endsWith('.krakelo')); navigator.share = async (d) => { if (window.nein) throw Object.assign(new Error('x'), { name: window.nein }); window.weg.push(d.files[0].name); }; T('a'); window.krakelo.renameDoc('Mein: Bild/1'); window.krakelo.run('teilen'); });
  const teilen = page.getByRole('button', { name: 'Teilen …' }); await teilen.waitFor(); await app(() => { window.nein = 'AbortError'; }); await teilen.click(); assert.equal(await page.locator('dialog').count(), 1, 'Abbrechen lässt den Dialog offen');
  await app(() => { window.nein = 'NotAllowedError'; }); await teilen.click(); await page.waitForSelector('text=Das Teilenmenü hat die Datei abgelehnt'); await app(() => { window.nein = ''; }); await page.getByRole('radio', { name: 'Krakelo-Datei' }).click(); await page.waitForSelector('text=/\\.krakelo · /'); await teilen.click(); await page.waitForFunction(() => !document.querySelector('dialog'));
  assert.deepEqual(await app(() => window.weg), ['Mein- Bild-1.krakelo.txt']);
}));
/** Testbild im Browser: Logo aus Kreis und Rechteck. Danach window.logo(w, typ) -> File */
const logo = () => { window.logo = async (w = 200, typ = 'image/png', name = 'logo.png') => { const c = document.createElement('canvas'); c.width = w; c.height = w * 0.6; const x = c.getContext('2d'); x.scale(w / 200, w / 200); x.fillStyle = '#ffffff'; x.fillRect(0, 0, 200, 120); x.fillStyle = '#d23c32'; x.beginPath(); x.arc(55, 60, 38, 0, 7); x.fill(); x.fillStyle = '#1e3ca0'; x.fillRect(115, 25, 65, 70); return new File([await new Promise((r) => c.toBlob(r, typ))], name, { type: typ }); }; };
const lagen = () => window.krakelo.store.layers.flatMap((l) => l.items).map((e) => [e.tx ?? e.t, Math.round(e.m[4]), Math.round(e.m[5])]);

test('Zwischenablage: kopieren, versetzt einfügen, ausschneiden, duplizieren, auch in ein anderes Scribble', () => start(async ({ page, app, toast, errors }) => {
  await app(() => { T('a'); T('b', 100); window.krakelo.set('tool', 'auswahl'); const S = window.krakelo.store; S.select([S.layers[0].items[0].id]); }); await page.keyboard.press('Control+c'); await page.waitForTimeout(100); await page.keyboard.press('Control+v'); await page.waitForFunction(() => texte().length === 3); await page.keyboard.press('Control+v'); await page.waitForFunction(() => texte().length === 4);
  const l = await app(lagen); assert.deepEqual(l.map((x) => x[0]), ['a', 'b', 'a', 'a']); assert.equal(new Set(l.map(String)).size, 4, 'jede Kopie liegt woanders: ' + l); assert.equal(await app(() => new Set(window.krakelo.store.layers[0].items.map((e) => e.id)).size), 4);
  await app(() => window.krakelo.run('duplizieren')); assert.equal((await app(() => texte())).length, 5); await app(() => window.krakelo.run('undo')); assert.equal((await app(() => texte())).length, 4);
  await app(() => { const S = window.krakelo.store; S.select([S.layers[0].items[1].id]); }); await page.keyboard.press('Control+x'); await page.waitForFunction(() => !texte().includes('b')); await page.waitForTimeout(100); await page.keyboard.press('Control+v'); await page.waitForFunction(() => texte().includes('b'));
  assert.deepEqual((await app(lagen)).find((x) => x[0] === 'b'), ['b', 100, 0], 'Ausgeschnittenes kommt an seine Stelle zurück');
  await app(() => window.krakelo.newDoc()); await page.keyboard.press('Control+v'); await page.waitForFunction(() => texte().join() === 'b');
  // Gesperrte Ebene: nichts verschwindet, nichts kommt dazu
  await app(() => { const S = window.krakelo.store; S.patchLayer(S.layer.id, { lock: true }); }); await page.keyboard.press('Control+v'); await toast(/gesperrt/); assert.deepEqual(await app(() => texte()), ['b']); assert.deepEqual(errors, []);
}, { context: { permissions: ['clipboard-read', 'clipboard-write'] } }));
test('Bild und Text aus der Zwischenablage, Ablegen mehrerer Dateien, empfangene Dateien', () => start(async ({ page, app, base, toast }) => {
  await app(logo); await app(async () => { const f = await window.logo(); await navigator.clipboard.write([new ClipboardItem({ 'image/png': f })]); }); await page.keyboard.press('Control+v'); await page.waitForFunction(() => window.krakelo.store.layers[0].items[0]?.t === 'i');
  await app(() => navigator.clipboard.writeText('Zeile eins\r\nZeile zwei')); await page.keyboard.press('Control+v'); await page.waitForFunction(() => texte().includes('Zeile eins\nZeile zwei'));
  // Dasselbe Bild in ein anderes Scribble kopieren: das Bild muss mitkommen
  await app(() => { const S = window.krakelo.store; S.select([S.layers[0].items[0].id]); }); await page.keyboard.press('Control+c'); await page.waitForTimeout(100); await app(() => window.krakelo.newDoc()); await page.keyboard.press('Control+v'); await page.waitForFunction(() => { const d = window.krakelo.store, e = d.layers[0].items[0]; return e?.t === 'i' && d.doc.assets[e.a]?.src.startsWith('data:image/'); });
  // Ablegen: gutes Bild, kaputtes Bild, Text und eine .krakelo-Datei mit zwei Scribbles zugleich
  await app(async () => { await window.krakelo.newDoc(); const leer = (n) => ({ name: n, layers: [{ n: 'E', items: [{ t: 't', m: [1, 0, 0, 1, 0, 0], tx: n, c: '#000000', s: 20, f: 'sans' }] }] }), d = new DataTransfer(); d.items.add(await window.logo()); d.items.add(new File(['kein Bild'], 'kaputt.png', { type: 'image/png' })); d.items.add(new File(['Notiz'], 'n.txt', { type: 'text/plain' }));
    const o = { bubbles: true, cancelable: true, dataTransfer: d, clientX: 300, clientY: 300 }; document.querySelector('canvas').dispatchEvent(new DragEvent('dragover', o)); window.drin = document.body.classList.contains('drop'); document.querySelector('canvas').dispatchEvent(new DragEvent('drop', o)); window.zwei = new File([JSON.stringify({ format: 'krakelo', version: 1, docs: [leer('eins'), leer('zwei')] })], 'zwei.krakelo'); });
  await toast(/kaputt\.png/); await page.waitForFunction(() => { const t = window.krakelo.store.layers[0].items; return t.length === 2 && t[0].t === 'i' && t[1].tx === 'Notiz'; }); assert.deepEqual(await app(() => [window.drin, document.body.classList.contains('drop')]), [true, false]);
  await app(async () => { const c = await caches.open('krakelo-geteilt'); await c.put('geteilt-1', new Response(window.zwei, { headers: { 'Content-Type': 'application/octet-stream', 'X-Name': encodeURIComponent('zwei ä.krakelo') } })); await window.krakelo.saveNow(); });
  await page.goto(base + '?geteilt=1'); await page.waitForSelector('html[data-bereit]'); assert.match(await app(() => texte().join()), /eins|zwei/); assert.equal(await app(async () => (await (await caches.open('krakelo-geteilt')).keys()).length), 0); assert.equal(await app(() => location.search), '');
}, { context: { permissions: ['clipboard-read', 'clipboard-write'] } }));
test('Bild vektorisieren: Farbflächen und Linien, ersetzen (auch in Gruppe) und zusätzlich', () => start(async ({ page, app, knopf, errors }) => {
  await app(logo); await app(async () => { const a = window.krakelo; await a.insertImage(await window.logo()); a.store.select([a.store.layers[0].items[0].id]); }); const rahmen = () => app(async () => { const { boxOfAll } = await import('./js/scene.js'); return boxOfAll(window.krakelo.store.layers[0].items.slice(-1)).map(Math.round); }), vor = await rahmen();
  await app(() => window.krakelo.run('vektorisieren')); await page.waitForSelector('text=/3 Farbflächen/'); await knopf('Zusätzlich einfügen').click(); assert.deepEqual(await app(() => window.krakelo.store.layers[0].items.map((e) => e.t)), ['i', 'g']); (await rahmen()).forEach((v, i) => assert.ok(Math.abs(v - vor[i]) <= 2, 'liegt genau auf dem Bild'));
  const farben = await app(() => { const l = []; (function f(e) { if (e.c?.map) e.c.forEach(f); else l.push(e.f); })(window.krakelo.store.layers[0].items[1]); return l; }); assert.deepEqual(farben.sort(), ['#1e3ca0', '#d23c32', '#ffffff']);
  await app(() => { const a = window.krakelo; a.run('undo'); T('daneben', 500); a.store.select(a.store.layers[0].items.map((e) => e.id)); a.run('gruppieren'); a.run('vektorisieren'); }); await page.waitForSelector('text=/3 Farbflächen/'); await page.getByRole('radio', { name: 'Linien' }).click(); await page.waitForSelector('text=/einzeln bearbeitbar/'); await page.getByRole('radio', { name: 'Farbflächen' }).click(); await page.waitForSelector('text=/3 Farbflächen/'); await knopf('Bild ersetzen').click();
  assert.deepEqual(await app(() => { const [g, ...r] = window.krakelo.store.layers[0].items; return [r.length, g.t, g.c.map((e) => e.t)]; }), [0, 'g', ['g', 't']]); await app(() => window.krakelo.run('undo')); assert.deepEqual(await app(() => window.krakelo.store.layers[0].items[0].c.map((e) => e.t)), ['i', 't']); assert.deepEqual(errors, []);
}));
test('Handschrift in Text: ersetzen, darunter einfügen, Zeichen anlernen', () => start(async ({ page, app, knopf, toast, errors }) => {
  await app(async () => { const { glyphStrokes, GLYPHS } = await import('./js/recognize.js'), a = window.krakelo, el = []; let x = 0; for (const c of 'Hut') { const g = glyphStrokes(GLYPHS[c][0]).map((s) => s.map((v, i) => (i % 3 === 2 ? v : v * 8))), w = Math.max(...g.flatMap((s) => s.filter((_, i) => i % 3 === 0))); for (const s of g) el.push({ id: 's' + el.length, t: 's', m: [1, 0, 0, 1, x, 0], p: s, b: 'fine', c: '#1f2a6b', s: 3, l: 2, g: 0.2 }); x += w + 20; }
    window.n = el.length; a.store.add(el); T('bleibt', 400); a.set('tool', 'auswahl'); a.store.select(a.store.layers[0].items.map((e) => e.id)); a.run('gruppieren'); });
  const auf = async () => { await app(() => { const S = window.krakelo.store; S.select(S.layers[0].items.map((e) => e.id)); window.krakelo.run('transkribieren'); }); await page.waitForSelector('text=/Zeichen gelesen/'); return page.getByLabel('Erkannter Text').inputValue(); };
  assert.equal(await auf(), 'Hut'); await knopf('Darunter einfügen').click(); assert.ok((await app(() => texte())).includes('Hut')); await app(() => window.krakelo.run('undo')); assert.equal(await auf(), 'Hut');
  await page.getByLabel('Zeichen 1').fill('N'); assert.equal(await page.getByLabel('Erkannter Text').inputValue(), 'Nut'); await knopf('Korrigierte Zeichen merken').click(); await toast(/1 Zeichen gelernt/); assert.equal(await page.getByLabel('Erkannter Text').inputValue(), 'Nut', 'Gelerntes gilt sofort'); await knopf('Striche ersetzen').click();
  const r = await app(() => { const l = []; for (const e of window.krakelo.store.layers[0].items) (function f(x) { if (x.t === 'g') x.c.forEach(f); else l.push(x.tx ?? x.t); })(e); return l.sort(); }); assert.deepEqual(r, ['Nut', 'bleibt'], 'Der Text in der Gruppe bleibt, die Striche sind weg'); await app(() => window.krakelo.run('undo'));
  await app(() => window.krakelo.saveNow()); await neuLaden(page); assert.equal(await auf(), 'Nut', 'Gelerntes übersteht den Neustart'); await page.getByRole('button', { name: /Gelernte Zeichen vergessen/ }).click(); assert.equal(await page.getByLabel('Erkannter Text').inputValue(), 'Hut'); assert.deepEqual(errors, []);
}));
test('Texte setzen, ändern und leeren; Einstellungen', () => start(async ({ page, app, knopf, errors }) => {
  await app(() => window.krakelo.set('tool', 'text')); await page.mouse.click(600, 400); const feld = page.locator('dialog[open]').getByLabel('Text', { exact: true }); await feld.fill('Erste Zeile\nzweite <b>'); await page.getByRole('radio', { name: 'Buch' }).click(); await feld.press('Control+Enter'); await page.waitForFunction(() => texte().join() === 'Erste Zeile\nzweite <b>'); assert.equal(await app(() => window.krakelo.store.layers[0].items[0].f), 'serif');
  await page.mouse.dblclick(620, 405); await feld.waitFor(); assert.equal(await feld.inputValue(), 'Erste Zeile\nzweite <b>'); await feld.fill('neu'); await knopf('Übernehmen').click(); await page.waitForFunction(() => texte().join() === 'neu');
  await page.mouse.dblclick(615, 400); await feld.fill('  '); await knopf('Übernehmen').click(); await page.waitForFunction(() => texte().length === 0); await app(() => window.krakelo.run('undo')); assert.deepEqual(await app(() => texte()), ['neu']);
  await app(() => window.krakelo.run('einstellungen')); await page.waitForSelector('dialog[open]'); await page.getByLabel('Aussehen').selectOption({ label: 'Dunkel' }); await app(() => window.krakelo.saveNow()); await neuLaden(page); assert.equal(await app(() => window.krakelo.prefs.theme), 'dark'); assert.deepEqual(errors, []);
}));
test('Sofort nach dem Zeichnen neu geladen geht nichts verloren, und es entstehen keine Kopien', () => start(async ({ page, app, draw, errors }) => {
  const stand = () => app(async () => { const { storage } = await import('/js/storage.js'); return [window.krakelo.store.doc.id, window.krakelo.store.layer.items.length, (await (await storage()).list()).length]; }); let id;
  for (let i = 1; i <= 6; i++) { await draw((t) => [300 + 400 * t, 200 + 50 * i]); id ??= (await stand())[0]; await neuLaden(page); assert.deepEqual(await stand(), [id, i, 1], `Strich ${i}`); }
  assert.equal(await app(() => localStorage.getItem('krakelo.notfall')), null, 'aufgeräumt'); assert.deepEqual(errors, []);
}));
test('Fehlerbericht: Aufzeichnung dabei, keine Zeichnungsinhalte ohne Zustimmung', () => start(async ({ page, app, draw, knopf, errors }) => {
  await app(() => { T('GEHEIM'); window.krakelo.renameDoc('STRENGVERTRAULICH'); }); for (let i = 0; i < 4; i++) { await draw((t) => [300 + 400 * t, 300 + 60 * i + 40 * Math.sin(9 * t)]); await page.waitForTimeout(400); }
  const dateien = async (tun) => { const l = [], f = (d) => l.push(d); page.on('download', f); await tun(); await page.waitForTimeout(1500); page.off('download', f); return Promise.all(l.map(async (d) => ({ name: d.suggestedFilename(), buf: await readFile(await d.path()) }))); };
  await app(() => { const k = window.krakelo; k.debug.stop(); k.debug.start(); k.run('fehlerbericht'); }); await page.getByText(/Aktionsliste ansehen/).waitFor(); // Neustart: der Ausgangszustand enthält jetzt den Text
  const eine = async () => { const l = await dateien(() => knopf('Datei speichern').click()); assert.deepEqual(l.map((f) => f.name.replace(/-[\d-]+\./, '.')), ['krakelo-bericht.json.txt']); const t = l[0].buf.toString(); return { t, j: JSON.parse(t) }; };
  const a = await eine(), z = a.j.aufzeichnung.zustand.dokument.docs[0]; assert.ok(z.layers[0].items.some((e) => e.t === 't' && e.tx === 'xxxxxx') && z.layers[0].items.length === 5); assert.ok(a.j.protokoll && !a.j.zeichnung); assert.ok(!/GEHEIM|STRENGVERTRAULICH/.test(a.t), 'Der Bericht enthält Zeichnungsinhalte');
  await page.getByRole('switch', { name: /^Zeichnung beilegen/ }).check(); const b = await eine(); assert.match(JSON.stringify(b.j.aufzeichnung), /GEHEIM/); assert.match(JSON.stringify(b.j.zeichnung), /GEHEIM/);
  await page.getByRole('switch', { name: /Aufzeichnung beilegen/ }).uncheck(); const c = await eine(); assert.equal(c.j.aufzeichnung, undefined); assert.equal(c.j.zeichnung.format, 'krakelo'); assert.deepEqual(errors, []);
}));
test('Tab bewegt nur den Fokus, Umschalt+Z blendet die Oberfläche aus', () => start(async ({ page, app, draw }) => {
  await draw((t) => [400 + 200 * t, 400]); const zen = () => app(() => document.body.classList.contains('zen')); assert.equal(await app(() => !!document.activeElement.closest('button')), false, 'Fokus liegt noch auf dem Blatt');
  await page.keyboard.press('Tab'); assert.deepEqual([await zen(), await app(() => !!document.activeElement.closest('button,a,input'))], [false, true]); await app(() => document.activeElement.blur());
  await page.keyboard.press('Shift+Z'); assert.equal(await zen(), true); await page.keyboard.press('Shift+Z'); assert.equal(await zen(), false);
  const doppelt = await app(() => { const k = window.krakelo.cmd.list.flatMap((c) => c.def); return k.filter((x, i) => k.indexOf(x) !== i); }); assert.deepEqual(doppelt, [], 'Standardkürzel sind eindeutig');
}));
test('Aktualisieren lädt nur nach geglücktem Speichern neu, die Updatemeldung lässt sich zurückholen', () => start(async ({ page, app, knopf, toast }) => {
  const da = () => page.locator('.toast', { hasText: 'neue Version von Krakelo ist bereit' }).count();
  await app(async () => { const a = window.krakelo, U = a.updater; window.geladen = 0; U.apply = () => { window.geladen++; }; U.check = async () => { U.set('bereit'); return 'bereit'; }; a.run('update'); }); await toast(/neue Version/); assert.equal(await da(), 1);
  await app(() => { for (let i = 0; i < 4; i++) window.krakelo.toast('neuer ' + i); }); assert.equal(await da(), 0); await app(() => window.krakelo.run('update')); await toast(/neue Version/); await app(() => window.krakelo.run('update')); await page.waitForTimeout(100); assert.equal(await da(), 1, 'genau eine Meldung');
  // Speichern scheitert: nicht neu laden, Sichern anbieten; danach klappt es
  await app(async () => { T('a'); const st = await (await import('/js/storage.js')).storage(); window.put = st.put; st.put = async () => { throw new Error('voll'); }; }); await knopf('Aktualisieren').click(); await toast(/erst geladen, wenn das Scribble gespeichert ist/); assert.equal(await app(() => window.geladen), 0); assert.ok(await knopf('Sichern').isVisible());
  await app(async () => { (await (await import('/js/storage.js')).storage()).put = window.put; await window.krakelo.applyUpdate(); }); assert.deepEqual(await app(() => [window.geladen, window.krakelo.store.dirty]), [1, false]);
}));
test('Nach unten vereinen ändert das Bild nicht oder nennt den Grund', () => start(async ({ app, toast }) => {
  const r = await app(async () => {
    const { renderTo } = await import('/js/view.js'), { BRUSHES } = await import('/js/brushes.js'), S = window.krakelo.store, out = { schlecht: [], geht: {}, nein: {} };
    const strich = (b, y, o = {}) => ({ id: b + y + Math.random(), t: 's', m: [1, 0, 0, 1, 0, 0], p: Array.from({ length: 30 }, (_, i) => [i * 9 - 130, y + 18 * Math.sin(i / 3), 0.6]).flat(), b, c: '#2255aa', s: 16, l: 2, g: 0.2, ...o }), text = (y) => ({ id: 't' + y, t: 't', m: [1, 0, 0, 1, -80, y], tx: 'Text', c: '#aa2200', s: 40, f: 'sans' });
    const bild = () => { const c = renderTo(S.layers, S.doc.paper, [-200, -150, 200, 150], 1, () => null); return c.getContext('2d').getImageData(0, 0, 400, 300).data; };
    const probe = (name, unten, oben) => { S.commit('x', { layers: [[unten, 'u'], [oben, 'o']].map(([l, id]) => ({ id, n: id, v: true, o: 1, lock: false, b: 'normal', items: [], ...l })) }); S.setActive('o'); const a = bild(), g = S.mergeBlock('o'), ok = S.mergeDown('o'), b = bild(); let n = 0; for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > 3) n++; if (n || ok === !!g || S.layers.length !== (ok ? 1 : 2)) out.schlecht.push([name, n]); out[ok ? 'geht' : 'nein'][name] = g; };
    for (const { id } of BRUSHES) { const u = { items: [strich('fine', -10, { c: '#cc3311' }), text(20)] }, o = [strich(id, 0)]; probe(id, u, { items: o }); probe(id + ' halb', u, { items: o, o: 0.5 }); probe(id + ' unten halb', { items: o, o: 0.5 }, u); }
    const A = [strich('fine', 0)], B = [text(-20)], X = [strich('fine', 0), strich('fine', 8)], Y = [strich('fine', -70), strich('fine', 70)];
    probe('überlappt halb', { items: B }, { items: X, o: 0.5 }); probe('beide halb', { items: [...X, ...B], o: 0.6 }, { items: [...Y, ...X, strich('marker', 5)], o: 0.5 }); for (const b of ['multiply', 'screen', 'overlay', 'darken', 'lighten']) { probe(b + ' oben', { items: A }, { items: B, b }); probe(b + ' unten', { items: A, b }, { items: B }); probe(b + ' auf leer', {}, { items: X, b, o: 0.4 }); probe('leer auf ' + b, { items: X, b, o: 0.4 }, {}); }
    probe('oben aus', { items: A }, { items: B, v: false }); probe('unten aus', { items: A, v: false }, { items: B }); probe('gesperrt', { items: A, lock: true }, { items: B }); S.setActive('u'); out.allein = S.mergeBlock('u'); window.krakelo.run('ebenevereinen'); return out;
  });
  assert.deepEqual(r.schlecht, []); await toast(/Darunter ist keine Ebene/);
  for (const k of ['fine', 'fine halb', 'fine unten halb', 'überlappt halb', 'beide halb', 'spray halb', 'marker unten halb', 'multiply auf leer', 'leer auf screen']) assert.ok(k in r.geht, k + ' sollte gehen: ' + r.nein[k]);
  for (const [k, re] of [['multiply oben', /Mischen dieser Ebene/], ['screen unten', /Mischen der Ebene darunter/], ['oben aus', /Diese Ebene ist ausgeblendet/], ['unten aus', /darunter ist ausgeblendet/], ['gesperrt', /darunter ist gesperrt/]]) assert.match(r.nein[k] || '', re, k);
}));
test('Halbdurchsichtige Gruppen sind auf Leinwand, PNG und SVG ein Ganzes', () => start(async ({ app }) => {
  const r = await app(async () => {
    const k = window.krakelo, S = k.store, V = k.view, X = await import('/js/export.js'), s = (id, p, o = {}) => ({ id, t: 's', m: [1, 0, 0, 1, 0, 0], p, b: 'fine', c: '#000000', s: 60, l: 0, g: 0, ...o }), quer = (id, y, o) => s(id, [-100, y, 0.5, 100, y, 0.5], o), hoch = (id, x, o) => s(id, [x, -100, 0.5, x, 100, 0.5], o);
    const g = (id, o, c, m = [1, 0, 0, 1, 0, 0]) => ({ id, t: 'g', m, o, c }), aus = {}; S.setPaper({ k: 'blank', c: '#ffffff' }); document.body.classList.add('zen');
    const faelle = { kreuz: [g('g', 0.5, [quer('a', 0), hoch('b', 0)])], verschachtelt: [quer('u', 30, { c: '#ffcc00' }), g('g', 0.5, [quer('a', 0), g('h', 0.5, [hoch('b', 0), quer('c', 20)])])], pinsel: [quer('u', 0, { c: '#ffcc00' }), g('g', 0.6, [quer('a', 0, { b: 'marker', c: '#d23c32' }), hoch('b', 0, { b: 'text', c: '#2255aa' }), hoch('d', 40, { b: 'spray', c: '#0f7f6d' })], [0.8, 0.3, -0.3, 0.8, 0, 0])], einzeln: [{ id: 'p', t: 'p', m: [1, 0, 0, 1, 0, 0], o: 0.5, subs: [{ c: [-80, -80, -80, -80, 80, -80, 80, -80, 80, -80, 80, 80, 80, 80, 80, 80, -80, 80, -80, 80], z: true }], f: '#5fa83b', k: '#000000', s: 20 }, quer('q', 0, { b: 'spray', o: 0.5 })] };
    for (const [n, items] of Object.entries(faelle)) {
      S.edit('x', () => null); S.add(items); V.cam = { x: 0, y: 0, z: 1 }; V.redraw(); V.frame(); const d = V.dpr, L = 240 * d, lw = document.createElement('canvas'); lw.width = lw.height = 240; lw.getContext('2d').drawImage(V.canvas, V.canvas.width / 2 - L / 2, V.canvas.height / 2 - L / 2, L, L, 0, 0, 240, 240);
      const { docBox } = await import('/js/view.js'), b = docBox(S.layers), e = Math.max(b[2] - b[0], b[3] - b[1]) * 0.03, q = [b[0] - e, b[1] - e, b[2] + e, b[3] + e], png = await createImageBitmap(await X.toPNG(k)), im = new Image(); im.src = URL.createObjectURL(new Blob([X.toSVG(S.doc)], { type: 'image/svg+xml' })); await im.decode();
      const [A, B, C] = [lw, png, im].map((i, j) => { const c = document.createElement('canvas'); c.width = c.height = 240; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 240, 240); if (j) x.drawImage(i, q[0] + 120, q[1] + 120, q[2] - q[0], q[3] - q[1]); else x.drawImage(i, 0, 0); return x.getImageData(0, 0, 240, 240).data; });
      const diff = (u, v) => { let z = 0; for (let i = 0; i < u.length; i += 4) if (Math.max(Math.abs(u[i] - v[i]), Math.abs(u[i + 1] - v[i + 1]), Math.abs(u[i + 2] - v[i + 2])) > 24) z++; return +((100 * z) / 57600).toFixed(2); }; aus[n] = { png: diff(A, B), svg: diff(A, C), mitte: A[(120 * 240 + 120) * 4], arm: A[(120 * 240 + 60) * 4] };
    }
    return aus;
  });
  console.log(JSON.stringify(r)); assert.ok(Math.abs(r.kreuz.mitte - 128) <= 2 && Math.abs(r.kreuz.arm - 128) <= 2, 'Kreuzung so hell wie die Arme'); for (const [n, x] of Object.entries(r)) assert.ok(x.png < 1 && x.svg < 1, `${n}: PNG ${x.png} %, SVG ${x.svg} %`);
}));
test('Links, die während des Starts dazukommen, gehen nicht verloren', () => start(async ({ app, ctx, base, errors }) => {
  const link = (n) => app(async (n) => { const { toLink } = await import('/js/format.js'), { newDoc } = await import('/js/model.js'), d = newDoc(n); d.layers[0].items = [{ id: 'a', t: 't', m: [1, 0, 0, 1, 0, 0], tx: n, c: '#000000', s: 20, f: 'sans' }]; return toLink(d, location.origin + '/'); }, n);
  for (const wann of ['DecompressionStream', 'Ablage']) {
    const a = await link('A ' + wann), b = await link('B ' + wann), n = await ctx.newPage();
    await n.addInitScript(([wann, h]) => { let da = false; const jetzt = () => { if (!da) { da = true; location.hash = h; } }; if (wann === 'Ablage') { const o = IDBFactory.prototype.open; IDBFactory.prototype.open = function (...x) { jetzt(); return o.apply(this, x); }; } else window[wann] = new Proxy(window[wann], { construct: (T, x) => { jetzt(); return new T(...x); } }); }, [wann, new URL(b).hash]);
    await n.goto(a); await n.waitForSelector('html[data-bereit]'); await n.waitForFunction((t) => texte().join() === t, 'B ' + wann); await n.waitForTimeout(200);
    const l = await n.evaluate(async () => { await window.krakelo.saveNow(); return (await (await (await import('/js/storage.js')).storage()).list()).map((m) => m.name); }); assert.deepEqual(l.filter((x) => x.endsWith(wann)).sort(), ['A ' + wann, 'B ' + wann], 'beide genau einmal'); assert.equal(await n.evaluate(() => location.hash), ''); await n.close();
  }
  assert.deepEqual(errors, []);
}));
/** Zeichnung mit allem, was an Kachelgrenzen springen könnte. art: Papier */
const buntes = () => { window.buntes = async (art = 'kariert') => {
  const k = window.krakelo, S = k.store, W = (x, y, n = 40, a = 60, l = 260) => Array.from({ length: n }, (_, i) => [x + (i * l) / n, y + Math.sin(i / 5) * a, 0.3 + 0.4 * Math.abs(Math.sin(i / 9))]).flat(), I = [1, 0, 0, 1, 0, 0], s = (b, x, y, c, g, m = {}) => ({ id: b + x + y, t: 's', m: I, p: W(x, y), l: 1, g: 0, b, c, s: g, ...m });
  const guss = { id: 'guss', t: 'a', m: [0.9, 0, 0, 0.9, 31.3, 12.7], mi: 0.12, kr: 0.6, ops: [[0, 0, 0, 60, '#2b59d6'], [0, 20, 10, 34, '#f6d02c'], [0, -26, -12, 20, '#d23c32'], ...Array.from({ length: 9 }, (_, i) => [1, -60 + i * 14, i * 5 - 20, 14, 5, 11])] }, g2 = { ...guss, id: 'guss2', kr: 0, m: [0.5, 0.2, -0.2, 0.5, 190, 60] };
  S.doc.paper = { k: art, c: '#ffffff' }; S.add([s('kreide', -180, -90, '#d23c32', 26), s('blei', -180, -40, '#222222', 6), { ...s('aqua', -170, 60, '#2746b8', 40, { n: 1, w: 0.6 }) }, s('aqua', -40, -110, '#5b8a1d', 34), guss, g2, s('spray', -190, 130, '#c22a86', 46), { id: 'txt', t: 't', m: I, tx: 'Krakelo', c: '#1e3ca0', s: 40, f: 'sans' }]);
  const halb = S.addLayer() || S.layer; S.add([s('kreide', -100, 0, '#1488c4', 40), s('tusche', -150, 20, '#0b7d62', 20)]); const mal = S.addLayer() || S.layer; S.add([s('aqua', -90, -20, '#e6401f', 44, { n: 1, w: 0.4 }), s('marker', -160, 90, '#f7e017', 30), { id: 'gr', t: 'g', o: 0.5, m: I, c: [s('kreide', 0, -140, '#54371f', 30), { ...guss, id: 'guss3', m: [0.3, 0, 0, 0.3, 90, -130] }] }]);
  const L = S.layers, o = [1, 0.5, 1], b = ['normal', 'normal', 'multiply']; return L.map((l, i) => ({ ...l, o: o[i], b: b[i] }));
};
window.punkte = async (blob) => { const b = await createImageBitmap(blob), c = document.createElement('canvas'); c.width = b.width; c.height = b.height; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(b, 0, 0); return x.getImageData(0, 0, c.width, c.height); }; };
test('Druckbild aus Kacheln gleicht dem Bild am Stück, mit und ohne Papier', () => start(async ({ app, errors }) => {
  await app(buntes); const r = await app(async () => {
    const aus = {}, k = window.krakelo, { planDruck, druckPNG, maleGanz } = await import('/js/druck.js');
    for (const [art, bg, dpi] of [['kariert', true, 200], ['aquarell', true, 150], ['punkte', false, 150]]) {
      const l = await window.buntes(art), p = planDruck(l, { blatt: 'a5', dpi }), c = await maleGanz(k, p, l, { bg }), A = c.getContext('2d').getImageData(0, 0, p.w, p.h), B = await window.punkte(await druckPNG(k, p, l, { bg, kachel: [331, 277] })); let max = 0, viel = 0, naht = 0, bunt = 0;
      for (let i = 0; i < A.data.length; i += 4) { const x = (i / 4) % p.w, y = (i / 4 / p.w) | 0, a = A.data[i + 3] / 255, b = B.data[i + 3] / 255; let d = 255 * Math.abs(a - b); for (let e = 0; e < 3; e++) d = Math.max(d, Math.abs(A.data[i + e] * a - B.data[i + e] * b)); if (d > max) max = d; if (d > 6) { viel++; if (Math.min(x % 331, 331 - (x % 331)) < 3 || Math.min(y % 277, 277 - (y % 277)) < 3) naht++; } if (a && Math.max(...A.data.subarray(i, i + 3)) - Math.min(...A.data.subarray(i, i + 3)) > 60) bunt++; }
      aus[art] = { max: Math.round(max), viel, naht, bunt, gleich: A.width === B.width && A.height === B.height, mass: [p.w, p.h] }; while (k.store.layers.some((e) => e.items.length)) k.store.undo();
    } return aus;
  });
  for (const [n, x] of Object.entries(r)) { assert.ok(x.gleich && x.bunt > 1e5, n + ': ' + JSON.stringify(x)); assert.ok(x.viel < 40 && x.naht < 4, `${n}: ${x.viel} abweichende Bildpunkte, ${x.naht} davon an Kachelgrenzen, größte Abweichung ${x.max}`); } assert.deepEqual(errors, []);
}));
test('Teilen-Dialog erzeugt Druckgrößen: Maße und dpi stimmen, Abbrechen geht, Zuviel wird abgelehnt', () => start(async ({ page, app, knopf, errors }) => {
  await app(buntes); await app(async () => { await window.buntes('kariert'); window.krakelo.renameDoc('Plakat'); window.krakelo.run('teilen'); });
  page.setDefaultTimeout(30000); const text = (re) => page.waitForFunction((q) => new RegExp(q).test(document.querySelector('dialog .note').textContent), re.source).catch(async (e) => { throw new Error(`${re}: ${await page.textContent('dialog .note')} (${e.message})`); }), wahl = page.getByRole('combobox', { name: 'Größe' }), hol = async () => { const w = page.waitForEvent('download'); await knopf('Herunterladen').click(); const d = await w; return [d.suggestedFilename(), lies(await readFile(await d.path()))]; };
  await text(/Plakat\.png · /); assert.equal(await wahl.inputValue(), 'schirm'); let [n, b] = await hol(); assert.equal(n, 'Plakat.png'); assert.equal(Math.max(b.w, b.h), 2400); assert.equal(b.dpi, undefined, 'Ein Bildschirmbild hat keine Druckgröße');
  // Erst Maße zeigen, rechnen nur auf Knopfdruck
  await wahl.selectOption('a4'); await text(/29,7.×.21.cm · 3508.×.2480.Bildpunkte/); assert.equal(await knopf('Herunterladen').isVisible(), false); assert.equal(await page.locator('dialog').getByRole('progressbar').isVisible(), false);
  await page.getByRole('radio', { name: '150 dpi' }).click(); await text(/1754.×.1240/); await knopf('Druckbild erstellen').click(); await text(/Plakat A4 150 dpi\.png · /); assert.equal(await knopf('Kopieren').isVisible(), false); [n, b] = await hol(); assert.equal(n, 'Plakat A4 150 dpi.png'); assert.deepEqual([b.w, b.h, b.p, Math.round(b.dpi)], [1754, 1240, 3, 150]);
  // Ohne Papier durchsichtig, eigene Breite mit Komma
  await wahl.selectOption('frei'); await page.getByRole('textbox', { name: 'Breite in cm' }).fill('12,5'); await page.getByRole('switch', { name: 'Papier mit ausgeben' }).uncheck(); await text(/12,5.×.[\d,]+.cm · 738.×/); await knopf('Druckbild erstellen').click(); await text(/Plakat 12,5 cm 150 dpi\.png/); [, b] = await hol(); assert.deepEqual([b.w, b.p, Math.round(b.dpi)], [738, 4, 150]); assert.equal(b.roh[3], 0, 'Ecke ist durchsichtig');
  await page.getByRole('textbox', { name: 'Breite in cm' }).fill(''); await text(/Bitte eine Breite/); assert.equal(await knopf('Druckbild erstellen').isDisabled(), true);
  // Zu groß: ehrliche Meldung statt Absturz
  await wahl.selectOption('a0'); await page.getByRole('radio', { name: '600 dpi' }).click(); await text(/Millionen Bildpunkte, mehr als/); assert.equal(await knopf('Druckbild erstellen').isDisabled(), true); await page.getByRole('radio', { name: '300 dpi' }).click(); await text(/118,9.×.84,1.cm · 14043.×.9933/); assert.equal(await knopf('Druckbild erstellen').isDisabled(), false);
  // Abbrechen: gleich wieder bereit, nichts rechnet weiter
  await knopf('Druckbild erstellen').click(); await page.waitForFunction(() => document.querySelector('dialog progress').value > 0.01); await knopf('Abbrechen').click(); await knopf('Druckbild erstellen').waitFor(); assert.equal(await page.locator('dialog').getByRole('progressbar').isVisible(), false); await page.waitForTimeout(500); assert.equal(await knopf('Herunterladen').isVisible(), false);
  assert.equal(await app(async () => (await import('/js/werk.js')).offen('druck')), 0); assert.ok(await app(() => { const i = document.querySelector('dialog img'); return Math.max(i.naturalWidth, i.naturalHeight); }) <= 800, 'Vorschau bleibt klein');
  await wahl.selectOption('a5'); await page.getByRole('radio', { name: '150 dpi' }).click(); await knopf('Druckbild erstellen').click(); await text(/Plakat A5 150 dpi\.png/); await page.keyboard.press('Escape'); await page.waitForSelector('dialog', { state: 'detached' }); assert.deepEqual(errors, []);
}));

describe('Dateien', { concurrency: 2 }, () => reihe.forEach(([n, f]) => einzeln(n, f)));
