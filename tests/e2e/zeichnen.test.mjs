// Zeichnen, Gesten, Auswahl, Radieren, Ebenen und tiefer Zoom in der laufenden App.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { mitApp } from './helfer.mjs';

/** App mit Helfern in der Seite: zeig (Zeigerereignis), leer, strich, bild, diff (abweichende Pixel) */
const mit = (f, o) => mitApp(async (a) => {
  await a.app(() => {
    const k = window.krakelo, V = k.view, S = k.store; document.body.classList.add('zen'); V.canvas.setPointerCapture = () => {}; V.overlay = null; let zeit = 1e6;
    const w = window; w.K = k; w.V = V; w.S = S;
    w.warte = (ms) => { zeit += ms; };
    w.zeig = (typ, x, y, q = {}) => { const e = new PointerEvent('pointer' + typ, { pointerId: 9, pointerType: 'mouse', clientX: x, clientY: y, button: 0, buttons: 1, bubbles: true, cancelable: true, ...q }); Object.defineProperty(e, 'timeStamp', { value: (zeit += 8) }); V.canvas.dispatchEvent(e); };
    w.zieh = (pts, q) => { zeig('down', ...pts[0], q); for (const p of pts.slice(1)) zeig('move', ...p, q); zeig('up', ...pts[pts.length - 1], q); };
    w.weg = (x, y, X, Y, n = 20) => Array.from({ length: n + 1 }, (_, i) => [x + ((X - x) * i) / n, y + ((Y - y) * i) / n]);
    w.strich = (id, p, q = {}) => ({ id, t: 's', m: [1, 0, 0, 1, 0, 0], p, b: 'fine', c: '#1f5ab0', s: 6, l: 'auto', g: 0.35, ...q });
    w.linie = (x, y, X, Y, n = 40) => weg(x, y, X, Y, n).flatMap(([a, b]) => [a, b, 0.6]);
    w.ebenen = (l, aktiv = 0) => { S.select([]); S.commit('Test', { layers: l.map((x, i) => ({ id: 'L' + i, n: 'E' + i, v: true, o: 1, lock: false, b: 'normal', items: [], ...x })) }); S.setActive('L' + aktiv); V.setCam({ x: 0, y: 0, z: 1 }, false); V.frame(); };
    w.leer = (...items) => ebenen([{ items }]);
    w.bild = () => { V.frame(); return V.ctx.getImageData(0, 0, V.canvas.width, V.canvas.height).data; };
    w.voll = () => { V.redraw(); return bild(); };
    w.diff = (a, b, t = 40) => { let n = 0; for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > t) n++; return n; };
    w.farbe = (x, y) => { const d = V.dpr, q = V.ctx.getImageData(Math.round(x * d), Math.round(y * d), 1, 1).data; return [q[0], q[1], q[2]]; };
    w.blau = (x, y) => { const [r, , b] = farbe(x, y); return b - r > 60; };
    k.set('tool', 'stift'); k.set('brush', 'feder'); S.setPaper({ k: 'blank', c: '#ffffff' });
  });
  await f(a); assert.deepEqual(a.errors, []);
}, o);

describe('Zeichnen', { concurrency: 4 }, () => {
  test('Langer wilder Strich zittert beim Weiterzeichnen nicht: alle Pinsel', () => mit(async ({ app }) => {
    const r = await app(async () => {
      const { BRUSHES } = await import('/js/brushes.js'), out = {}; let s = 7; const z = () => (s = (s * 16807) % 2147483647) / 2147483647 - 0.5;
      // links ein wilder Krakel, danach rechts weiter: links darf sich nichts mehr rühren
      const p = Array.from({ length: 420 }, (_, i) => { const t = i / 60, k = i < 300 ? 0 : 1; return [330 + k * 640 + 150 * Math.sin(t * 5.1) + 90 * Math.sin(t * 13.7) + z(), 400 + 200 * Math.cos(t * 6.3) + 100 * Math.sin(t * 17.1) + z()]; });
      const links = () => { V.frame(); return V.ctx.getImageData(0, 0, Math.round(600 * V.dpr), V.canvas.height).data; };
      for (const b of BRUSHES.filter((b) => b.id !== 'aqua')) { // Aquarell verläuft beim Malen absichtlich weiter
        leer(); K.set('brush', b.id); zeig('down', ...p[0]); let a = null, m = 0;
        p.slice(1).forEach((q, i) => { zeig('move', ...q); if (i > 330 && i % 8 === 0) { const n = links(); if (a) m = Math.max(m, diff(a, n)); a = n; } }); zeig('up', ...p.at(-1)); out[b.id] = m;
      }
      return out;
    });
    // Einzelne Kantenpixel schwanken durch die Kantenglättung des Browsers; vor der Korrektur waren es rund 55000
    assert.deepEqual(Object.entries(r).filter(([, v]) => v > 20), []);
  }));

  test('Live-Strich und Ergebnis sind gleich: alle Pinsel, Stufen, lange Striche', () => mit(async ({ app }) => {
    const r = await app(async () => {
      const { BRUSHES } = await import('/js/brushes.js'), out = {}, g = (t) => [640 + Math.cos(t * 9) * (120 + t * 150) + 3 * Math.sin(t * 190), 400 + Math.sin(t * 11) * (90 + t * 130)];
      const lauf = (name, n) => { leer(); zeig('down', ...g(0)); for (let i = 1; i <= n; i++) zeig('move', ...g(i / n)); const a = bild(); zeig('up', ...g(1)); const b = bild(); out[name] = [diff(a, b), diff(b, voll())]; };
      for (const b of BRUSHES) { K.set('brush', b.id); lauf(b.id, 120); }
      K.set('brush', 'feder'); for (const l of ['auto', 0, 1, 2, 3, 4]) for (const s of [0, 1]) { K.set('level', l); K.set('smooth', s); lauf(`Stufe ${l}/${s}`, 1000); }
      return out;
    });
    for (const [k, v] of Object.entries(r)) assert.deepEqual(v, [0, 0], k);
  }));

  test('Beim Zeichnen wird nur die Spitze erneuert, und das Bild ist in jedem Augenblick dasselbe wie ganz neu gemalt', () => mit(async ({ app }) => {
    const r = await app(async () => {
      const { BRUSHES } = await import('/js/brushes.js'), out = {}, g = (t) => [640 + Math.cos(t * 9) * (120 + t * 150) + 3 * Math.sin(t * 190), 400 + Math.sin(t * 11) * (90 + t * 130)], stueck = V.stueck; let teile = 0; V.stueck = function (q) { teile++; stueck.call(this, q); };
      const grund = strich('a', linie(-300, -60, 300, 60), { b: 'marker', s: 60, c: '#2255dd' }), oben = strich('b', linie(-300, 80, 300, -40), { b: 'marker', s: 60, c: '#22aa44' });
      const lauf = (name, l, sym) => {
        ebenen(l); K.prefs.sym = { ...K.prefs.sym, art: sym || 'aus', n: 6, x: 0, y: 0 }; voll(); teile = 0; let max = 0; zeig('down', ...g(0)); V.frame();
        for (let i = 1; i <= 90; i++) { zeig('move', ...g(i / 90 - 0.005)); zeig('move', ...g(i / 90)); V.frame(); if (i % 15) continue; const a = V.ctx.getImageData(0, 0, V.canvas.width, V.canvas.height).data; V.request(); V.frame(); max = Math.max(max, diff(a, V.ctx.getImageData(0, 0, V.canvas.width, V.canvas.height).data, 60)); }
        zeig('up', ...g(1)); out[name] = [max, teile > 60];
      };
      for (const b of BRUSHES) if (b.kind !== 'wash') { K.set('brush', b.id); lauf(b.id, [{ items: [grund] }]); lauf(b.id + ' gespiegelt', [{ items: [grund] }], 'dreh'); }
      K.set('brush', 'feder'); for (const [m, o, m2, o2] of [['normal', 0.5], ['multiply', 1], ['normal', 1, 'normal', 1], ['normal', 1, 'multiply', 0.7]]) { const l = [{ b: m, o, items: [grund] }]; if (m2) l.push({ b: m2, o: o2, items: [oben] }); lauf([m, o, m2, o2].join(' '), l); }
      return out;
    });
    // Einzelne Kantenpixel rundet der Browser je nach Pfadlänge anders; ein vergessenes Stück wären Hunderte
    for (const [k, [max, teilweise]] of Object.entries(r)) { assert.ok(max <= 12, `${k}: ${max} Farbwerte anders`); assert.ok(teilweise, k + ' malt ganze Bilder'); }
  }));

  test('Speichern und Vorschaubild warten, bis der Stift ruht; dauert es zu lange, wird ohne neues Vorschaubild gespeichert', () => mit(async ({ page, app }) => {
    await app(() => { zieh(weg(300, 300, 500, 300)); zeig('down', 300, 400); }); await page.waitForTimeout(1900); assert.equal(await app(() => !!S.doc.saved), false, 'nicht mitten im Strich');
    await app(() => zeig('up', 500, 420)); await page.waitForFunction(() => window.krakelo.store.doc.thumb && window.krakelo.store.doc.saved && !window.krakelo.store.dirty, null, { timeout: 6000 });
    await app(() => { const alt = Date.now; window.alt = S.doc.thumb; zieh(weg(300, 500, 700, 500)); zeig('down', 300, 550); Date.now = () => alt() + 20000; zeig('move', 340, 560); S.dirty = true; S.dispatchEvent(new CustomEvent('change', { detail: { label: 'x' } })); });
    await page.waitForFunction(() => window.krakelo.store.doc.altesBild, null, { timeout: 6000 }); assert.equal(await app(() => S.doc.thumb === window.alt), true);
    await app(() => zeig('up', 500, 560)); await page.waitForFunction(() => window.krakelo.store.doc.altesBild === false && window.krakelo.store.doc.thumb !== window.alt, null, { timeout: 8000 });
  }));

  test('Ebenen mit Deckkraft, Mischmodus und Ebenen darüber: nichts springt, die aktive Ebene ändert das Bild nicht', () => mit(async ({ app }) => {
    const r = await app(() => {
      const a = strich('a', linie(-300, -60, 300, 60), { b: 'marker', s: 60, c: '#2255dd' }), b = strich('b', linie(-300, 80, 300, -40), { b: 'marker', s: 60, c: '#22aa44' }), out = {};
      K.set('brush', 'marker'); K.set('color', '#cc3322'); K.setSize(30);
      for (const [m, o, m2, o2] of [['normal', 0.5], ['multiply', 1], ['screen', 0.7], ['normal', 1, 'normal', 1], ['normal', 1, 'multiply', 1], ['multiply', 0.6, 'multiply', 0.8], ['normal', 0.5, 'overlay', 0.8]]) {
        const l = [{ b: m, o, items: [a] }]; if (m2) l.push({ b: m2, o: o2, items: [b] }); const n = [m, o, m2, o2].join(' ');
        ebenen(l); const p = weg(400, 300, 900, 520); zeig('down', ...p[0]); for (const q of p) zeig('move', ...q); const x = bild(); zeig('up', ...p[20]); const y = bild(); out[n] = [diff(x, y), diff(y, voll())];
        if (m2) { S.setActive('L1'); out[n + ' Wechsel'] = [diff(y, voll()), 0]; }
      }
      return out;
    });
    for (const [k, v] of Object.entries(r)) assert.deepEqual(v, [0, 0], k);
  }));

  test('Stift mit Druck, Handballen, Finger-Modi', () => mit(async ({ app }) => {
    const r = await app(() => {
      const n = () => S.layer.items.length, f = { pointerType: 'touch', pointerId: 3 }, s = { pointerType: 'pen', pointerId: 0 }, o = {};
      K.set('finger', 'auto'); leer(); zieh(weg(200, 200, 400, 200), f); o.fingerMalt = n();
      const p = weg(200, 300, 500, 300); zeig('down', 900, 700, f); // Handballen zuerst
      zeig('down', ...p[0], { ...s, pressure: 0.1 }); p.forEach((q, i) => zeig('move', ...q, { ...s, pressure: 0.1 + i / 25 })); zeig('move', 905, 640, f); zeig('down', 910, 700, { ...f, pointerId: 4 }); const cam = { ...V.cam }; zeig('up', ...p[20], s); zeig('up', 905, 640, f); zeig('up', 910, 700, { ...f, pointerId: 4 });
      o.stift = n(); const q = S.layer.items.at(-1).p; o.druck = q[2] < 0.25 && q.at(-1) > 0.7; o.still = cam.x === V.cam.x && cam.z === V.cam.z;
      warte(1000); const x = V.cam.x; zieh(weg(200, 200, 300, 200), f); o.fingerSchiebt = n() === o.stift && Math.abs(V.cam.x - x + 100) < 1;
      K.set('finger', 'ja'); warte(1000); zieh(weg(200, 500, 400, 500), f); o.ja = n(); K.set('finger', 'nein'); zieh(weg(200, 520, 400, 520), f); o.nein = n(); return o;
    });
    assert.deepEqual(r, { fingerMalt: 1, stift: 2, druck: true, still: true, fingerSchiebt: true, ja: 3, nein: 3 });
  }));

  test('Zwei-Finger-Zoom, Tippgesten, zweiter Finger beim Zeichnen und Radieren', () => mit(async ({ app }) => {
    const r = await app(() => {
      const o = {}, n = () => S.layer.items.length, F = (i) => ({ pointerType: 'touch', pointerId: i }); K.set('finger', 'ja');
      leer(); zieh(weg(200, 200, 400, 200)); zieh(weg(200, 300, 400, 300));
      const tipp = (k) => { warte(500); for (let i = 1; i <= k; i++) zeig('down', 300 + i * 60, 400, F(i)); for (let i = 1; i <= k; i++) zeig('up', 300 + i * 60, 400, F(i)); };
      tipp(2); o.zurueck = n(); tipp(3); o.vor = n();
      zeig('down', 500, 400, F(1)); zeig('down', 700, 400, F(2)); const w0 = V.toWorld(600, 400); for (let i = 1; i <= 20; i++) { zeig('move', 500 - i * 10, 400, F(1)); zeig('move', 700 + i * 10, 400, F(2)); } zeig('up', 300, 400, F(1)); zeig('up', 900, 400, F(2));
      const w1 = V.toWorld(600, 400); o.zoom = V.cam.z > 2.5 && V.cam.z < 3.1; o.mitte = Math.hypot(w0[0] - w1[0], w0[1] - w1[1]) < 8; o.nachZoom = n();
      V.setCam({ x: 0, y: 0, z: 1 }, false);
      // Langer Fingerstrich geht durch einen zweiten Finger nicht verloren, ein kurzer Ansatz schon
      zeig('down', 200, 600, F(1)); weg(200, 600, 700, 600, 80).forEach((p) => zeig('move', ...p, F(1))); zeig('down', 800, 300, F(2)); zeig('up', 700, 600, F(1)); warte(500); zeig('up', 800, 300, F(2)); o.lang = n();
      // Rückgängig-Tippen mit Radierer: nimmt die letzte Handlung zurück, nicht das eigene Antippen
      K.set('tool', 'radierer'); K.set('eraser', 'objekt'); leer(strich('u', linie(-300, 0, -100, 0))); S.add([strich('v', linie(-300, 100, -100, 100))]); warte(500);
      zeig('down', 400, 400, F(1)); zeig('down', 500, 700, F(2)); zeig('up', 400, 400, F(1)); zeig('up', 500, 700, F(2)); o.radierTipp = S.layer.items.map((e) => e.id).join(); return o;
    });
    assert.deepEqual(r, { zurueck: 1, vor: 2, zoom: true, mitte: true, nachZoom: 2, lang: 3, radierTipp: 'u' });
  }));

  test('Mausrad scrollt senkrecht, mit Umschalt waagerecht, mit Strg zoomt es auf den Zeiger', () => mit(async ({ app, page }) => {
    const rad = async (taste, dx, dy) => { await app(() => V.setCam({ x: 0, y: 0, z: 2 }, false)); await page.mouse.move(900, 300); if (taste) await page.keyboard.down(taste); const vor = await app(() => V.toWorld(900, 300)); await page.mouse.wheel(dx, dy); await page.waitForFunction(() => V.cam.x || V.cam.y || V.cam.z !== 2); if (taste) await page.keyboard.up(taste); return app((v) => { const w = V.toWorld(900, 300); return { x: V.cam.x, y: V.cam.y, z: V.cam.z, fest: Math.hypot(w[0] - v[0], w[1] - v[1]) < 1e-6 }; }, vor); };
    const nur = ({ x, y, z }) => [x, y, z]; assert.deepEqual(nur(await rad(null, 0, 120)), [0, 60, 2], 'runter'); assert.deepEqual(nur(await rad(null, 0, -120)), [0, -60, 2], 'hoch'); assert.deepEqual(nur(await rad('Shift', 0, 120)), [60, 0, 2], 'Umschalt'); assert.deepEqual(nur(await rad(null, 30, 40)), [15, 20, 2], 'Trackpad');
    for (const t of ['Control', 'Meta']) { const rein = await rad(t, 0, -120), raus = await rad(t, 0, 120); assert.ok(rein.z > 2.3 && rein.z < 3 && rein.fest, t); assert.ok(raus.z < 1.7 && raus.z > 1.3 && raus.fest, t); }
    // Manche Browser melden Zeilen statt Pixel, andere tauschen die Richtung bei Umschalt schon selbst
    const roh = (o) => app((q) => { V.setCam({ x: 0, y: 0, z: 1 }, false); V.canvas.dispatchEvent(new WheelEvent('wheel', { clientX: 640, clientY: 400, cancelable: true, ...q })); return [V.cam.x, V.cam.y, V.cam.z]; }, o); assert.deepEqual(await roh({ deltaMode: 1, deltaY: 3 }), [0, 96, 1]); assert.deepEqual(await roh({ deltaX: 120, shiftKey: true }), [120, 0, 1]);
  }));

  test('Halten rastet eine Form ein, Mausrad stört den laufenden Strich nicht', () => mit(async ({ app, page }) => {
    await app(() => { leer(); K.set('level', 'auto'); K.set('brush', 'fine'); zeig('down', 740, 400); for (let i = 1; i <= 60; i++) zeig('move', 640 + 100 * Math.cos(i / 9.55) + (i % 2), 400 + 100 * Math.sin(i / 9.55)); V.canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: 120, clientX: 10, clientY: 10, cancelable: true })); });
    await page.waitForTimeout(700);
    const r = await app(async () => { const { strokeGeo } = await import('/js/scene.js'); zeig('move', 760, 420); zeig('up', 760, 420); const e = S.layer.items[0]; return [V.cam.z, e.l, strokeGeo(e).shape]; });
    assert.deepEqual(r, [1, 5, 'Kreis']);
  }));

  test('Langes Drücken mit dem Finger öffnet das Kontextmenü, stört aber keine andere Geste', () => mit(async ({ app, page }) => {
    await app(() => { K.set('finger', 'ja'); window.menue = 0; K.addEventListener('menu', () => menue++); window.F = (i = 1) => ({ pointerType: 'touch', pointerId: i }); window.neu = () => leer(strich('a', linie(-200, 0, 200, 0))); });
    // vor() beginnt eine Geste, nach() beendet sie nach 650 ms; Ergebnis: geöffnete Menüs und Zustand
    const fall = async (vor, nach) => { await app(vor); await page.waitForTimeout(650); return app(nach); }, ende = () => { zeig('up', 640, 400, F()); const n = menue; menue = 0; return [n, [...S.sel].join(), S.layer.items[0].m[4], S.layer.items.length, K.tools.mode]; };
    for (const art of ['lasso', 'rect']) {
      await app((a) => { K.set('tool', 'auswahl'); K.set('selMode', a); }, art);
      assert.deepEqual(await fall(() => { neu(); zeig('down', 640, 410, F()); zeig('move', 645, 412, F()); }, ende), [1, 'a', 0, 1, null], art + ': Element');
      assert.equal(await page.locator('.menu').count(), 1, 'Menü bleibt nach dem Loslassen offen'); await page.keyboard.press('Escape');
      assert.deepEqual(await fall(() => { neu(); S.select(['a']); zeig('down', 640, 400, F()); }, ende), [1, 'a', 0, 1, null], art + ': Auswahl');
      assert.deepEqual(await fall(() => { neu(); zeig('down', 640, 650, F()); }, ende), [1, '', 0, 1, null], art + ': leeres Blatt');
      assert.deepEqual(await fall(() => { neu(); S.select(['a']); zeig('down', 600, 400, F()); weg(600, 400, 640, 400).forEach((q) => zeig('move', ...q, F())); }, ende), [0, 'a', 40, 1, null], art + ': Ziehen');
      assert.deepEqual(await fall(() => { neu(); zeig('down', 400, 300, F()); for (const q of [[900, 300], [900, 500], [400, 500], [400, 310]]) zeig('move', ...q, F()); if (K.prefs.selMode === 'rect') zeig('move', 900, 500, F()); }, () => { const q = K.prefs.selMode === 'rect' ? [900, 500] : [400, 310]; zeig('up', ...q, F()); const n = menue; menue = 0; return [n, [...S.sel].join()]; }), [0, 'a'], art + ': Umranden');
      assert.equal(await fall(() => { neu(); zeig('down', 500, 600, F(1)); zeig('down', 700, 600, F(2)); }, () => { zeig('up', 500, 600, F(1)); zeig('up', 700, 600, F(2)); const n = menue; menue = 0; return n; }), 0, art + ': zwei Finger');
      assert.equal(await fall(() => { neu(); zeig('down', 640, 650, F()); zeig('up', 640, 650, F()); }, () => menue), 0, art + ': Tippen');
      assert.equal(await fall(() => { neu(); zeig('down', 640, 650); }, () => { zeig('up', 640, 650); return menue; }), 0, art + ': Maus');
    }
    assert.deepEqual(await fall(() => { neu(); K.set('tool', 'stift'); zeig('down', 640, 650, F()); }, ende).then((r) => [r[0], r[3]]), [0, 2], 'Zeichnen');
  }));

  test('Letzter Strich ist mit einer Taste ausgewählt, jeder weitere geht einen zurück', () => mit(async ({ app, page }) => {
    const wahl = () => app(() => [K.prefs.tool, [...S.sel].map((i) => namen[i] || i).join()]), knopf = page.locator('#b-letzter'), taste = () => page.keyboard.press('a');
    await app(() => { document.body.classList.remove('zen'); leer(); window.namen = {}; window.neu = (n, y) => { zieh(weg(300, y, 700, y)); namen[S.layer.items.at(-1).id] = n; }; });
    await app(() => K.set('tool', 'auswahl')); assert.equal(await knopf.isDisabled(), true, 'leeres Blatt'); await app(() => K.set('tool', 'stift')); await taste(); assert.deepEqual(await wahl(), ['stift', '']);
    await app(() => { neu('a', 250); neu('b', 350); neu('c', 450); });
    await taste(); assert.equal(await knopf.isEnabled(), true); assert.deepEqual(await wahl(), ['auswahl', 'c']); await knopf.click(); assert.deepEqual(await wahl(), ['auswahl', 'b']); await taste(); assert.deepEqual(await wahl(), ['auswahl', 'a']); await taste(); assert.deepEqual(await wahl(), ['auswahl', 'c']);
    // Direkt verschieben, dann weiterzeichnen: der neue ist der letzte
    await app(() => { const m = S.selected()[0].m[5]; zieh(weg(500, 450, 500, 500)); window.weit = S.selected()[0].m[5] - m; }); assert.equal(await app(() => weit), 50);
    await app(() => { K.set('tool', 'stift'); neu('d', 550); }); await taste(); assert.deepEqual(await wahl(), ['auswahl', 'd']);
    // Reihenfolge des Zeichnens zählt, nicht die Lage; Rückgängig und Gesperrtes zählen nicht
    await app(() => { S.order('bottom'); S.select([]); }); await taste(); assert.deepEqual(await wahl(), ['auswahl', 'd'], 'nach hinten gelegt');
    await app(() => { S.undo(); S.undo(); S.select([]); }); await taste(); assert.deepEqual(await wahl(), ['auswahl', 'c'], 'zurückgenommen');
    await app(() => { S.select([]); S.addLayer(); K.set('tool', 'stift'); neu('e', 300); S.patchLayer(S.layer.id, { lock: true }); }); await taste(); assert.deepEqual(await wahl(), ['auswahl', 'c'], 'gesperrt');
    await app(() => { S.patchLayer(S.layer.id, { lock: false }); S.select([]); }); await taste(); assert.deepEqual(await wahl(), ['auswahl', 'e']);
    // Nach dem Laden fehlt die Reihenfolge, dann entscheidet die Lage; außerhalb des Bildes wird hingeblättert
    await app(() => { S.load(S.doc); V.setCam({ x: 9000, y: 9000, z: 1 }, false); }); await taste(); assert.deepEqual(await wahl(), ['auswahl', 'e']); assert.ok(await app(() => Math.abs(V.cam.x) < 1000));
    // Nasse Farbe, die zu einer Pfütze verschmilzt, und das Kontextmenü
    await app(() => { leer(); K.set('tool', 'stift'); K.set('brush', 'aqua'); zieh(weg(300, 300, 600, 300)); zieh(weg(450, 200, 450, 400)); K.set('tool', 'auswahl'); K.dispatchEvent(new CustomEvent('menu', { detail: { x: 900, y: 600, world: [0, 0] } })); });
    await page.getByRole('menuitem', { name: /Letzten Strich auswählen/ }).click(); assert.equal(await app(() => S.selected()[0].t), 'g');
  }));

  test('Stufe und Glätte nachträglich auf Auswahl, Rohdaten bleiben', () => mit(async ({ app }) => {
    const r = await app(async () => {
      const { strokeGeo } = await import('/js/scene.js'), p = []; for (let i = 0; i < 200; i++) p.push(i * 2 - 200, 60 * Math.sin(i / 14) + 2 * Math.sin(i * 1.7), 0.5); leer(strich('a', p)); S.select(['a']); const n = {};
      for (const l of [1, 2, 3, 4]) { S.setProps('Stufe', { l, g: 0.2 }); n[l] = strokeGeo(S.layer.items[0]).curves.length; const b = bild(); if (diff(b, voll())) n.rest = l; } if (!n.rest) n.rest = 0;
      return { fallend: n[1] >= n[2] && n[2] >= n[3] && n[3] >= n[4] && n[4] < n[1], roh: S.layer.items[0].p === p, rest: n.rest };
    });
    assert.deepEqual(r, { fallend: true, roh: true, rest: 0 });
  }));

  test('Auswahl: Tippen, Lasso, Rahmen; Verschieben, Skalieren, Drehen, Alt-Ziehen, Gruppen', () => mit(async ({ app }) => {
    const r = await app(async () => {
      const { boxOfAll } = await import('/js/scene.js'), o = {}, ids = () => [...S.sel].join(), sel = () => S.selected(), box = () => boxOfAll(sel()).map(Math.round), reset = () => { leer(strich('a', linie(-200, -100, 0, 0)), strich('b', linie(100, -100, 200, 100)), strich('p', [-300, 200, 0.5])); K.set('tool', 'auswahl'); };
      K.set('selMode', 'lasso'); reset(); zieh([[540, 350], [540, 350]]); o.tipp = ids(); zieh([[790, 400], [790, 400]], { shiftKey: true }); o.dazu = ids(); zieh([[1100, 700], [1100, 700]]); o.leer = ids();
      zieh([[400, 270], [660, 270], [660, 420], [400, 420], [400, 275]]); o.lasso = ids();
      K.set('selMode', 'rect'); S.select([]); zieh(weg(700, 250, 900, 560)); o.rahmen = ids();
      reset(); S.select(['a']); let b = box(); zeig('down', 540, 350); weg(540, 350, 600, 390).forEach((q) => zeig('move', ...q)); const live = bild(); zeig('up', 600, 390); const fertig = bild(); o.ziehen = box().map((v, i) => v - b[i]).join(); o.ziehSprung = diff(live, fertig) + diff(fertig, voll());
      const griff = (i, dx, dy, q) => { const s = K.tools.screenBox(), H = [[0, 0], [0.5, 0], [1, 0], [1, 0.5], [1, 1]][i], x = s[0] + (s[2] - s[0]) * H[0], y = s[1] + (s[3] - s[1]) * H[1]; zieh(weg(x, y, x + dx, y + dy), q); }, mass = () => { const c = box(); return [(c[2] - c[0]) / (b[2] - b[0]), (c[3] - c[1]) / (b[3] - b[1])]; };
      reset(); S.select(['a']); b = box(); griff(4, 206, 106); o.prop = mass().map((v) => v.toFixed(1)).join();
      reset(); S.select(['a']); griff(4, 206, 0, { shiftKey: true }); o.frei = mass().map((v) => v.toFixed(1)).join();
      reset(); S.select(['a']); griff(3, -309, 0); o.spiegel = S.layer.items[0].m[0] < 0;
      reset(); S.select(['a']); griff(4, 103, 53, { altKey: true }); o.altMitte = [S.layer.items.length, ...mass().map((v) => v.toFixed(1))].join();
      reset(); S.select(['a']); { const s = K.tools.screenBox(), cx = (s[0] + s[2]) / 2, cy = (s[1] + s[3]) / 2; zieh([[cx, s[1] - 28], [cx + 60, cy - 60], [cx + 200, cy]]); } o.dreh = S.layer.items[0].m.slice(0, 4).map((v) => Math.round(v)).join();
      reset(); S.select(['a']); zieh(weg(540, 350, 600, 390), { altKey: true }); o.altZiehen = [S.layer.items.length, sel().length, S.layer.items[0].m[4], sel()[0].m[4]].join();
      reset(); zieh(weg(540, 350, 600, 390), { altKey: true }); o.altDirekt = S.layer.items.length;
      reset(); S.select(['p']); zieh(weg(340, 600, 400, 640)); o.punkt = S.layer.items[2].m.map(Math.round).join();
      reset(); S.select(['a', 'b']); const v = voll(); S.group(); o.gruppe = [S.layer.items.length, sel()[0].t, diff(v, bild())].join(); S.transformSel([0, 2, 1, 0, 5, 5]); const w = bild(); S.ungroup(); o.loesen = [S.layer.items.length, sel().length, diff(w, bild())].join(); return o;
    });
    assert.deepEqual(r, { tipp: 'a', dazu: 'a,b', leer: '', lasso: 'a', rahmen: 'b', ziehen: '60,40,60,40', ziehSprung: 0, prop: '2.0,2.0', frei: '2.0,1.0', spiegel: true, altMitte: '3,2.0,2.0', dreh: '0,1,-1,0', altZiehen: '4,1,0,60', altDirekt: 4, punkt: '1,0,0,1,60,40', gruppe: '2,g,0', loesen: '3,2,0' });
  }));

  test('Rahmen um Striche: eng, aber kein Pinsel malt darüber hinaus', () => mit(async ({ app }) => {
    const r = await app(async () => {
      const { BRUSHES } = await import('/js/brushes.js'), { worldBox } = await import('/js/scene.js'), out = {}, W = V.canvas.width;
      for (const b of BRUSHES) for (const druck of [0.1, 0.6, 1]) {
        const p = []; for (let i = 0; i <= 60; i++) { const t = i / 60; p.push(Math.cos(t * 12) * 110 * (0.3 + t), Math.sin(t * 10) * 110, druck); }
        const e = strich('a', p, { b: b.id, s: b.size, w: 1 }); leer(e); const d = bild(), q = worldBox(e), k = [640, 400, 640, 400]; let aus = 0;
        for (let y = 0; y < 800; y++) for (let x = 0; x < W; x++) if (d[(y * W + x) * 4] < 250) { k[0] = Math.min(k[0], x); k[1] = Math.min(k[1], y); k[2] = Math.max(k[2], x); k[3] = Math.max(k[3], y); if (x + 1 < q[0] + 640 || x > q[2] + 641 || y + 1 < q[1] + 400 || y > q[3] + 401) aus++; }
        const luft = Math.max(k[0] - q[0] - 640, k[1] - q[1] - 400, q[2] + 640 - k[2], q[3] + 400 - k[3]); out[b.id + ' ' + druck] = [aus, luft > 6 + b.size * (b.id === 'ranke' ? 2.4 : 1.1) ? Math.round(luft) : 0];
      }
      return out;
    });
    for (const [k, v] of Object.entries(r)) assert.deepEqual(v, [0, 0], k);
  }));

  test('Ziehen zeigt Elemente in ihrer Reihenfolge und Ebene, auch bei vielen Elementen am Ende richtig', () => mit(async ({ app }) => {
    const r = await app(() => {
      const viele = Array.from({ length: 260 }, (_, i) => strich('v' + i, linie(-400 + i * 3, -200, -380 + i * 3, 200, 6))), o = {}; K.set('tool', 'auswahl');
      const zug = (n, s) => { S.select(s); const m = K.tools.screenBox(), x = (m[0] + m[2]) / 2, y = (m[1] + m[3]) / 2; zeig('down', x, y); weg(x, y, x + 80, y + 30).forEach((q) => { zeig('move', ...q); V.frame(); }); const a = bild(); zeig('up', x + 80, y + 30); const b = bild(); o[n] = [n === 'viele' ? 0 : diff(a, b), diff(b, voll())]; };
      ebenen([{ o: 0.5, items: [strich('u', linie(-200, 0, 200, 0), { s: 60 })] }, { b: 'multiply', items: [strich('w', linie(0, -200, 0, 200), { s: 40, c: '#dd3311' }), strich('x', linie(-200, 60, 200, 60), { s: 30, c: '#33aa22' })] }], 1); zug('unten', ['u']); zug('mitte', ['w']);
      // Ein einzelner Hänger beim Ziehen ändert die Darstellung nicht
      const echt = V.renderScene; let n = 0; V.renderScene = function () { echt.call(this); if (++n === 2) { const t = performance.now(); while (performance.now() - t < 40); } }; zug('hänger', ['u']); V.renderScene = echt; leer(...viele); zug('viele', viele.map((e) => e.id)); return o;
    });
    assert.deepEqual(r, { unten: [0, 0], mitte: [0, 0], hänger: [0, 0], viele: [0, 0] });
  }));
});

describe('Radieren', { concurrency: 4 }, () => {
  test('Teilweise: schneidet das Sichtbare, Reste springen nicht, keine Bildreste', () => mit(async ({ app }) => {
    const r = await app(async () => {
      const { BRUSHES } = await import('/js/brushes.js'), out = {}; K.set('tool', 'radierer'); K.set('eraser', 'teil');
      const well = () => { const p = []; for (let i = 0; i <= 160; i++) p.push(i * 3 - 240, 70 * Math.sin(i / 14) + 2.5 * Math.sin(i * 1.9), 0.6); return p; };
      const probe = (n, q, pts) => { leer(strich('a', well(), q)); const v = bild(); zieh(pts || weg(640, 200, 640, 600)); const b = bild(), W = V.canvas.width; let fern = 0, mitte = 0; for (let y = 0; y < V.canvas.height; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 4, d = Math.abs(b[i] - v[i]); if (Math.abs(x - 640) > 110 && d > 60) fern++; if (Math.abs(x - 640) < 9 && y > 150 && y < 650 && b[i] < 200) mitte++; } out[n] = { fern, mitte, rest: diff(b, voll()), n: S.layer.items.length }; };
      for (const b of BRUSHES) if (b.kind !== 'stamp') probe(b.id, { b: b.id, s: b.kind === 'wash' || b.kind === 'spray' ? 20 : b.size }); for (const l of [0, 1, 2, 3, 4]) probe('Stufe ' + l, { l, g: 0.8 }); probe('breit', { s: 60 }); return out;
    });
    for (const [k, v] of Object.entries(r)) { assert.ok(v.fern < 100, `${k}: Rest springt (${v.fern} Pixel)`); assert.ok(v.mitte < 10, `${k}: ${v.mitte} Pixel in der Radierspur`); assert.deepEqual([v.rest, v.n], [0, 2], k); }
  }));

  test('In Gruppen, Ornamenten, gedreht, gespiegelt und verzerrt', () => mit(async ({ app }) => {
    const r = await app(async () => {
      const { mul, rotation, scaling } = await import('/js/geom.js'), out = {}; K.set('tool', 'radierer');
      const M = { gedreht: rotation(0.7), gespiegelt: scaling(-1, 1), verzerrt: [4, 0, 0, 0.5, 0, 0], schraeg: mul(rotation(0.5), mul([3, 0, 0, 0.4, 0, 0], rotation(0.9))) };
      const punkt = () => { let n = 0; for (let y = -6; y <= 6; y += 3) for (let x = -6; x <= 6; x += 3) if (blau(640 + x, 400 + y)) n++; return n; };
      for (const [k, m] of Object.entries(M)) for (const gruppe of [false, true]) {
        const a = strich('a', linie(-60, 0, 60, 0)), b = strich('b', linie(-60, 60, 60, 60)); a.m = b.m = gruppe ? [1, 0, 0, 1, 0, 0] : m; const G = { id: 'g', t: 'g', m, c: [a, b] };
        K.set('eraser', 'teil'); leer(...(gruppe ? [G] : [a, b])); const vor = bild(); let da = punkt(); zieh([[640, 400], [641, 400]]); const c = bild(); out[k + gruppe] = [da > 0, punkt(), diff(c, voll())];
        K.set('eraser', 'objekt'); leer(...(gruppe ? [G] : [a, b])); zieh([[640, 400], [641, 400]]); const e = S.layer.items; out[k + gruppe + ' ganz'] = [e.length === 1, gruppe ? e[0].c.length - 1 : 0, diff(bild(), voll())];
      }
      return out;
    });
    for (const [k, v] of Object.entries(r)) assert.deepEqual(v, [true, 0, 0], k);
  }));
});

describe('Radierspur', { concurrency: 3 }, () => {
  test('Radiert genau die überfahrene Stelle, auch nur die halbe Breite: Striche, Flächen, Bilder, Text, Gruppen, Verzerrtes', () => mit(async ({ app }) => {
    const r = await app(async () => {
      const F = await import('/js/format.js'), X = await import('/js/export.js'), out = {}, bilder = {}; K.set('eraser', 'spur'); K.set('eraserSize', 40);
      const c = document.createElement('canvas'); c.width = c.height = 8; const q = c.getContext('2d'); q.fillStyle = '#1f5ab0'; q.fillRect(0, 0, 8, 8); const im = new Image(); im.src = c.toDataURL(); await im.decode(); K.assets.set('b1', im);
      const dick = strich('d', linie(-300, 0, 300, 0), { s: 60 }), flaeche = { id: 'p', t: 'p', m: [1, 0, 0, 1, 0, 0], subs: [{ c: [-300, -30, -300, -30, 300, -30, 300, -30, 300, -30, 300, 30, 300, 30, 300, 30, -300, 30, -300, 30], z: true }], f: '#1f5ab0', k: null, s: 1 };
      const faelle = { fein: dick, marker: { ...dick, b: 'marker' }, flaeche, bild: { id: 'i', t: 'i', m: [1, 0, 0, 1, -300, -30], a: 'b1', w: 600, h: 60 }, gruppe: { id: 'g', t: 'g', m: [2, 0, 0, 2, 0, 0], c: [strich('k', linie(-150, 0, 150, 0), { s: 30 })] }, verzerrt: { ...dick, m: [4, 0, 0, 1, 0, 0], p: linie(-75, 0, 75, 0) } };
      for (const [k, el] of Object.entries(faelle)) {
        S.doc.assets.b1 = { src: c.toDataURL(), w: 8, h: 8 }; K.assets.set('b1', im); leer(el); voll(); K.set('tool', 'radierer'); zieh(weg(500, 385, 780, 385)); K.set('tool', 'stift'); const a = bild(), l = S.layer.items; // Radierer deckt y 365 … 405, der Strich 370 … 430
        out[k] = { oben: blau(640, 390), unten: blau(640, 418), links: blau(460, 385), rund: [blau(484, 385), blau(476, 385)], eins: l.length === 1, neu: diff(a, voll()) };
        // SVG und PNG zeigen dasselbe
        const lies = async (href) => { const m = new Image(); m.src = href; await m.decode(); const t = document.createElement('canvas'); t.width = 330; t.height = 60; const u = t.getContext('2d'); u.fillStyle = '#fff'; u.fillRect(0, 0, 330, 60); u.drawImage(m, 0, 0, 330, (330 * m.height) / m.width); return u.getImageData(0, 0, 330, 60).data; }, png = await X.toPNG(K, S.layers, { px: 660 });
        const x1 = await lies('data:image/svg+xml,' + encodeURIComponent(X.toSVG(S.doc))), x2 = await lies(URL.createObjectURL(png)); out[k].svg = diff(x1, x2, 90);
        const d = F.parse(F.stringify([S.doc]))[0]; S.load(d); if (k === 'bild') await K.image('b1')?.decode?.(); V.setCam({ x: 0, y: 0, z: 1 }, false); await new Promise((o) => setTimeout(o, 80)); out[k].datei = diff(a, voll()); }
      // Alles wegradiert: Das Element verschwindet, und ein Schritt zurück holt es ganz wieder
      leer(strich('w', linie(-60, 0, 60, 0), { s: 10 })); const vor = voll(); K.set('tool', 'radierer'); zieh(weg(540, 400, 740, 400)); out.leer = S.layer.items.length; S.undo(); K.set('tool', 'stift'); out.zurueck = diff(vor, voll());
      return out;
    });
    assert.equal(r.leer, 0); assert.equal(r.zurueck, 0); delete r.leer; delete r.zurueck;
    for (const [k, v] of Object.entries(r)) { assert.ok(v.svg < 200, `${k}: SVG weicht um ${v.svg} ab`); delete v.svg; assert.deepEqual(v, { oben: false, unten: true, links: true, rund: [false, true], eins: true, neu: 0, datei: 0 }, k); }
  }));

  test('Knopf am Stift radiert, egal wie der Browser ihn meldet, auch mitten im Strich', () => mit(async ({ app }) => {
    const r = await app(() => {
      const out = {}, st = { pointerType: 'pen', pointerId: 3, pressure: 0.5 }; K.set('eraser', 'spur'); K.set('eraserSize', 40); K.set('brush', 'fine');
      for (const [k, q] of Object.entries({ rechts: { button: 2, buttons: 2 }, rechtsMitSpitze: { button: 0, buttons: 3 }, mitte: { button: 1, buttons: 4 }, ende: { button: 5, buttons: 32 } })) for (const w of ['stift', 'hand', 'acryl']) {
        leer(strich('d', linie(-300, 0, 300, 0), { s: 60 })); K.set('tool', w); zieh(weg(500, 385, 780, 385), { ...st, ...q }); K.set('tool', 'stift'); voll(); out[`${k} ${w}`] = [S.layer.items.length, blau(640, 390), blau(640, 418)]; }
      leer(); K.setColor('#1f5ab0'); K.setSize(20); K.set('tool', 'stift'); zeig('down', 300, 300, st); for (const [x, y] of weg(300, 300, 500, 300)) zeig('move', x, y, st); // Strich, dann mit Knopf darüber zurück, dann weiter zeichnen
      const mitKnopf = { ...st, buttons: 3, button: -1 }; for (const [x, y] of weg(500, 300, 400, 300)) zeig('move', x, y, mitKnopf); for (const [x, y] of weg(400, 300, 400, 500)) zeig('move', x, y, { ...st, button: -1 }); zeig('up', 400, 500, { ...st, buttons: 0 }); voll();
      out.wechsel = [S.layer.items.length, blau(320, 300), blau(450, 300), blau(400, 450)]; return out;
    });
    assert.deepEqual(r.wechsel, [2, true, false, true]); delete r.wechsel; for (const [k, v] of Object.entries(r)) assert.deepEqual(v, [1, false, true], k);
  }));
});

describe('Tiefer Zoom', { concurrency: 4 }, () => {
  test('Alle Pinsel von 1e-5 bis 1e10: schnell, deckend, gleiches Bild beim Zeichnen', () => mit(async ({ app }) => {
    const r = await app(async () => {
      const { BRUSHES } = await import('/js/brushes.js'), { strokeGeo } = await import('/js/scene.js'), { sample } = await import('/js/vectorize.js'), fehler = [], p = [], ref = {};
      for (let i = 0; i <= 160; i++) { const t = i / 160, a = t * 14; p.push(t * 150 + 22 * Math.cos(a), 26 * Math.sin(a) + t * 20, 0.6); }
      for (const b of BRUSHES) {
        for (const z of [1, 1e-5, 1e3, 1e9]) { leer(strich('a', p, { b: b.id, s: b.size, m: [1 / z, 0, 0, 1 / z, 3, 4] })); V.setCam({ x: 3, y: 4, z }, false); const c = bild(); if (z === 1) ref[b.id] = c; else if (diff(c, ref[b.id], 60) > 400) fehler.push(`${b.id}: bei ${z} gezeichnet sieht es anders aus (${diff(c, ref[b.id], 60)})`); }
        const e = strich('a', p, { b: b.id, s: b.size }); leer(e); const g = sample(strokeGeo(e), 0.001)[0], i = Math.floor(g.length / 6) * 3;
        for (const z of [50, 1e3, 1e5, 1e9, 1e10]) { V.setCam({ x: g[i], y: g[i + 1], z }, false); const t = performance.now(); const c = bild(), dt = performance.now() - t; if (dt > 900) fehler.push(`${b.id}: ${z} dauert ${Math.round(dt)} ms`); if (['fill', 'wash'].includes(b.kind) && c[(400 * V.canvas.width + 640) * 4] > 235) fehler.push(`${b.id}: Loch bei ${z}`); }
      }
      // Winzig gezeichnet und riesig betrachtet: Rechengenauigkeit darf die Abtastung nicht aufblähen
      const e = strich('a', p, { b: 'kalli', s: 10, m: [1e5, 0, 0, 1e5, 0, 0] }); leer(e); const g = sample(strokeGeo(e), 0.001)[0]; V.setCam({ x: g[300] * 1e5, y: g[301] * 1e5, z: 1e10 }, false); const t = performance.now(); bild(); if (performance.now() - t > 900) fehler.push('Übertiefe'); return fehler;
    });
    assert.deepEqual(r, []);
  }));

  test('Perlen, Blätter und Aquarellrand wandern beim Verschieben nicht', () => mit(async ({ app }) => {
    const r = await app(() => {
      const out = {}, p = linie(-2000, 0, 2000, 30, 300);
      for (const b of ['perlen', 'ranke', 'aqua', 'kreide', 'spray']) { leer(strich('a', p, { b, s: 12 })); const at = (x) => { V.setCam({ x, y: 0, z: 20 }, false); return bild(); }, a = at(0), c = at(10), W = V.canvas.width; let n = 0; for (let y = 0; y < 800; y += 2) for (let x = 0; x < W - 200; x += 2) if (Math.abs(a[(y * W + x + 200) * 4] - c[(y * W + x) * 4]) > 40) n++; out[b] = n; } return out;
    });
    for (const [k, n] of Object.entries(r)) assert.ok(n < 60, `${k}: ${n} Pixel gewandert`);
  }));

  test('Zeichnen, Treffen und Radieren bei extremem Zoom', () => mit(async ({ app }) => {
    const r = await app(() => {
      const out = {}; for (const z of [1e-6, 1e-3, 1e4, 1e9]) { leer(); V.setCam({ x: 12.5, y: -7.25, z }, false); K.set('tool', 'stift'); K.set('brush', 'fine'); zieh(weg(400, 300, 800, 500)); const n = [S.layer.items.length, blau(600, 400) || (bild(), blau(600, 400))]; K.set('tool', 'auswahl'); K.set('selMode', 'lasso'); zieh([[600, 400], [600, 400]]); n.push(S.sel.size); K.set('tool', 'radierer'); K.set('eraser', 'teil'); zieh([[600, 400], [601, 400]]); bild(); n.push(S.layer.items.length, blau(600, 400), blau(500, 350)); out[z] = n.join(); } return out;
    });
    for (const [z, v] of Object.entries(r)) assert.equal(v, '1,true,1,2,false,true', z);
  }));

  test('Gefüllte Pfade: am Bildrand abgeschnittene Kurven ziehen keine Sehnen durchs Bild', () => mit(async ({ app }) => {
    const r = await app(async () => {
      const { ellipseCurves } = await import('/js/vectorize.js'), q = ellipseCurves(0, 0, 100, 100), c = [q[0], q[1]]; for (let i = 0; i < q.length; i += 8) c.push(...q.slice(i + 2, i + 8));
      leer({ id: 'k', t: 'p', m: [1, 0, 0, 1, 0, 0], subs: [{ c, z: true }], f: '#1f5ab0', k: null, s: 0 }); const out = [];
      for (const z of [300, 3000, 1e6]) for (const w of z > 1e5 ? [Math.PI / 4, Math.PI * 1.25] : [0.2, 0.9, 2.2, 4.1]) { // die Bézierkurve trifft den Kreis nur dort genau
        const h = 200 / z; for (const [s, soll] of [[-1, true], [1, false]]) { V.setCam({ x: Math.cos(w) * (100 + s * h), y: Math.sin(w) * (100 + s * h), z }, false); bild(); if (blau(640, 400) !== soll) out.push([z, w, s]); } } return out;
    });
    assert.deepEqual(r, []);
  }));

  test('Lange Airbrush-Striche werden nicht abgeschnitten, Aquarell nimmt nur Farbe auf, kein Kästchen', () => mit(async ({ app }) => {
    const r = await app(() => {
      const p = []; for (let i = 0; i <= 2000; i++) p.push(500 * Math.sin(i / 60), i * 0.3 - 300, 0.8); leer(strich('a', p, { b: 'spray', s: 3, l: 0, g: 0 })); bild(); const e = p.length - 3; const ende = farbe(640 + p[e], 400 + p[e + 1])[0] < 235;
      S.setPaper({ k: 'kariert', c: '#ffffff' }); K.set('brush', 'aqua'); K.set('color', '#f7e017'); const c2 = []; leer(); for (let x = 600; x < 625; x++) { zeig('down', x, 407); c2.push(K.tools.mode.el.c2); K.tools.cancel(); zeig('up', x, 407); } leer(strich('b', linie(-100, 0, 100, 0), { s: 40 })); zeig('down', 640, 400); const nass = K.tools.mode.el.c2; K.tools.cancel(); return { ende, kaestchen: c2.filter(Boolean).length, nass: !!nass };
    });
    assert.deepEqual(r, { ende: true, kaestchen: 0, nass: true });
  }));
});

describe('Leistung', () => {
  test('2000 Striche: Ziehen und Zoomen bleiben bedienbar', () => mit(async ({ app }) => {
    const r = await app(() => {
      let s = 7; const z = () => ((s = (s * 16807) % 2147483647) / 2147483647), it = Array.from({ length: 2000 }, (_, i) => { const p = []; let x = z() * 1200 - 600, y = z() * 700 - 350, a = z() * 6; for (let j = 0; j < 40; j++) { a += (z() - 0.5) * 0.9; x += Math.cos(a) * 4; y += Math.sin(a) * 4; p.push(x, y, 0.5); } return strich('s' + i, p, { b: 'feder', s: 4 }); });
      leer(...it); bild(); const med = (f, n = 15) => { const t = []; for (let i = 0; i < n; i++) { const q = performance.now(); f(i); V.frame(); V.ctx.getImageData(0, 0, 1, 1); t.push(performance.now() - q); } return t.sort((a, b) => a - b)[n >> 1]; };
      const o = { voll: med(() => V.redraw(), 5) }; K.set('tool', 'auswahl'); S.select(it.map((e) => e.id)); zeig('down', 640, 400); zeig('move', 650, 400); V.frame(); o.ziehen = med((i) => zeig('move', 650 + i * 3, 400)); zeig('up', 700, 400); V.frame(); o.zoomen = med(() => V.zoomAt(1.03)); return o;
    });
    console.log('Leistung (ms je Bild)', JSON.stringify(r)); assert.ok(r.ziehen < r.voll * 0.7, 'Ziehen darf nicht jedes Bild alles neu zeichnen'); assert.ok(r.zoomen < r.voll * 0.7, 'Zoomen');
  }));

  test('2000 Aquarelle und Güsse: nur Sichtbares wird gerechnet, die Bedienung bleibt frei', () => mit(async ({ page, app }) => {
    const r = await app(async () => {
      const A = await import('/js/acryl.js'), Q = await import('/js/aquarell.js'), W = await import('/js/werk.js'), F = ['#b0123f', '#2746b8', '#f7e017', '#1488c4']; let s = 7; const z = () => ((s = (s * 16807) % 2147483647) / 2147483647);
      const it = Array.from({ length: 2000 }, (_, i) => { const m = [1, 0, 0, 1, z() * 12000 - 6000, z() * 8000 - 4000]; if (i % 2) return { id: 'g' + i, t: 'a', m, mi: 0.12, ops: Array.from({ length: 12 }, (_, k) => (k < 4 ? [0, z() * 30 - 15, z() * 30 - 15, 10 + z() * 20, F[(i + k) % 4]] : [1, z() * 60 - 30, z() * 60 - 30, z() * 12 - 6, z() * 12 - 6, 10])) }; const p = []; for (let j = 0; j < 20; j++) p.push(j * 6, Math.sin(j / 4 + i) * 20, 0.5); return strich('a' + i, p, { b: 'aqua', n: 1, w: 0.5, s: 20, m, c: F[i % 4] }); });
      K.saveNow = async () => {}; // Das Vorschaubild der Galerie zeigt alles und fiele sonst je nach Tempo des Rechners in die Zählung
      let gerechnet = 0; const echt = CanvasRenderingContext2D.prototype.putImageData; CanvasRenderingContext2D.prototype.putImageData = function (...a) { gerechnet++; return echt.apply(this, a); };
      leer(...it); V.setCam({ x: 0, y: 0, z: 1 }, false); const t0 = performance.now(); V.frame(); const erstes = performance.now() - t0, b = V.toWorld(0, 0), e = V.toWorld(V.W, V.H), sichtbar = it.filter(({ m }) => m[4] > b[0] - 200 && m[5] > b[1] - 200 && m[4] < e[0] + 200 && m[5] < e[1] + 200).length;
      const pausen = []; let l = performance.now(); while ((A.acrylLaeuft() || Q.laeuft()) && performance.now() - t0 < 20000) { await new Promise((o) => setTimeout(o)); pausen.push(performance.now() - l); l = performance.now(); } CanvasRenderingContext2D.prototype.putImageData = echt;
      const schieben = []; for (let i = 0; i < 15; i++) { const t = performance.now(); V.pan(-10, 4); V.frame(); V.ctx.getImageData(0, 0, 1, 1); schieben.push(performance.now() - t); } return { threads: W.kannThreads(), offen: A.acrylLaeuft() + Q.laeuft(), sichtbar, gerechnet, erstes: Math.round(erstes), pause: Math.round(Math.max(...pausen, 0)), schieben: Math.round(schieben.sort((a, b) => a - b)[7]) };
    });
    console.log('2000 Farbflächen', JSON.stringify(r)); assert.equal(r.threads, true); assert.equal(r.offen === 0 || r.offen < r.sichtbar, true); assert.ok(r.sichtbar > 10 && r.gerechnet > 5 && r.gerechnet < r.sichtbar * 5, `gerechnet ${r.gerechnet} bei ${r.sichtbar} sichtbaren`); assert.ok(r.erstes < 1500 && r.pause < 700 && r.schieben < 60, 'flüssig');
  }));
});
