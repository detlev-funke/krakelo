// Größere Dialoge: Galerie, Teilen, Vektorisieren, Transkribieren, Fehlerbericht, Einstellungen, Text.
import { h, fill, btn, tbtn, icon, slider, seg, toggle, select, dialog, ask, askText } from './dom.js';
import { app } from './app.js';
import { ui } from './ui.js';
import { storage } from './storage.js';
import { FORMAT, parse, stringify, toLink } from './format.js';
import { ablegen, fuerDatei } from './verlauf.js';
import { KINDS, makeFile, makeDruck, toPNG, shareable, download, fileName } from './export.js';
import { BLAETTER, planDruck, abgebrochen } from './druck.js';
import { masstab } from './mass.js';
import { leaves, mapLeaves } from './model.js';
import { mul, apply, uid, scaling, I, scaleOf } from './geom.js';
import { recognize, recognizeNative, makeSample } from './recognize.js';
import { boxOfAll, FONTS } from './scene.js';
import { drawLayers } from './view.js';
import { pretty } from './commands.js';
import { neutral, zeile, alsDatei } from './debugrec.js';
import { VERSION, BUILT, REPO } from './version.js';

/** Fehler aus Knöpfen melden statt sie still verschwinden zu lassen */
const safe = (f) => async (...a) => { try { return await f(...a); } catch (e) { app.cmd.fail(e); } };
/** Ein- und ausblenden; das Attribut "hidden" allein verliert gegen die display-Angaben im CSS */
const vis = (el, on) => { el.hidden = !on; el.style.display = on ? '' : 'none'; };
const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const when = (t) => new Date(t).toLocaleString('de', { dateStyle: 'medium', timeStyle: 'short' });

// ---------- Galerie ----------
export async function gallery() {
  await app.saveNow(); const st = await storage(), grid = h('div', { class: 'cards' }), q = h('input', { type: 'search', placeholder: 'Scribbles durchsuchen', 'aria-label': 'Scribbles durchsuchen', style: 'flex:1;min-width:140px' });
  const d = dialog('Meine Scribbles', 'gal', h('div', { class: 'row' }, q, tbtn('Datei öffnen', () => { d.close(); app.cmd.run('oeffnen'); }, { icon: 'ordner' }), tbtn('Alle sichern', safe(backup), { icon: 'datei' })), grid);
  const act = (f) => safe(async () => { await f(); await draw(); });
  const draw = async () => {
    const all = (await st.list()).sort((a, b) => b.modified - a.modified), t = q.value.trim().toLowerCase(), hit = all.filter((m) => m.name.toLowerCase().includes(t));
    if (t && !hit.length) { fill(grid, h('p', { class: 'note' }, 'Kein Scribble mit diesem Namen.')); return; }
    fill(grid, !t && h('button', { type: 'button', class: 'card neu', onclick: safe(async () => { d.close(); await app.newDoc(); }) }, icon('plus'), 'Neues Gekrakel'), hit.map((m) => {
      const im = m.thumb && h('img', { src: m.thumb, alt: '', loading: 'lazy' });
      return h('div', { class: 'card' + (m.id === app.store.doc.id ? ' cur' : '') }, h('button', { type: 'button', class: 'bild', 'aria-label': `${m.name} öffnen`, onclick: safe(async () => { d.close(); await app.openId(m.id); }) }, im),
        h('div', { class: 'fuss' }, h('div', {}, h('b', { title: m.name }, m.name), h('small', {}, when(m.modified))), btn('mehr', `Aktionen für ${m.name}`, (e) => { const r = e.currentTarget.getBoundingClientRect(); ui.menu(r.right - 220, r.bottom, [
          ['stift', act(async () => { const n = await askText('Scribble umbenennen', m.name); if (n?.trim()) await rename(st, m.id, n.trim()); }), 'Umbenennen'],
          ['doppelt', act(async () => { const r = await st.load(m.id), [x] = parse(r.json); x.verlauf = r.verlauf; x.id = uid(); x.name = `${x.name.slice(0, 114)} Kopie`; x.created = x.modified = Date.now(); await ablegen(st, { id: x.id, name: x.name, created: x.created, modified: x.modified, thumb: m.thumb }, x); }), 'Duplizieren'],
          ['datei', safe(async () => { download(new Blob([alsText(fuerDatei(await st.load(m.id)))], { type: 'application/json' }), fileName(m.name) + '.krakelo'); }), 'Als .krakelo speichern'], null,
          ['weg', act(async () => { if (await ask('Scribble löschen?', `„${m.name}“ wird von diesem Gerät gelöscht. Das lässt sich nicht rückgängig machen.`, 'Löschen', true)) await app.deleteId(m.id); }), 'Löschen', 'red'],
        ]); })));
    }));
  };
  q.addEventListener('input', safe(draw)); await draw();
}
async function rename(st, id, name) {
  if (id === app.store.doc.id) { app.renameDoc(name); await app.saveNow(); return; }
  const [x] = parse(await st.get(id)); x.name = name; const m = (await st.list()).find((q) => q.id === id); await st.put({ ...m, name }, stringify([x], { bilder: true }));
}
const alsText = (docs) => JSON.stringify({ format: 'krakelo', version: FORMAT, docs });
export async function backup() {
  await app.saveNow(); const st = await storage(), docs = []; for (const m of await st.list()) { const r = await st.load(m.id); if (r) docs.push(...fuerDatei(r)); }
  if (!docs.length) { app.toast('Es gibt noch keine Scribbles zum Sichern.'); return; }
  download(new Blob([alsText(docs)], { type: 'application/json' }), `krakelo-sicherung-${new Date().toISOString().slice(0, 10)}.krakelo`); app.toast(`${count(docs.length, 'Scribble', 'Scribbles')} gesichert.`);
}

// ---------- Teilen ----------
const komma = (v, n = 1) => v.toLocaleString('de', { maximumFractionDigits: n }), groesse = (n) => (n > 1e6 ? komma(n / 1e6) + ' MB' : Math.ceil(n / 1000) + ' KB');
export function share() {
  let kind = 'png', bg = true, only = false, schritte = false, file = null, n = 0, format = 'schirm', dpi = 300, breite = 50, halt = null, uhr = 0; const hasSel = app.store.sel.size > 0;
  const info = h('p', { class: 'note', role: 'status' }), img = h('img', { class: 'vorschau', alt: 'Vorschau', style: 'max-height:34dvh;background:none' }), sys = tbtn('Teilen …', go, { icon: 'teilen', class: 'pri' }), cop = tbtn('Kopieren', copy, { icon: 'kopie' }), dl = tbtn('Herunterladen', () => file && download(file), { icon: 'datei' });
  const layers = () => { if (!only) return app.store.layers; const s = app.store.sel; return app.store.layers.map((l) => ({ ...l, items: l.items.filter((e) => s.has(e.id)) })); };
  // Druckgrößen entstehen erst auf Knopfdruck, denn das dauert. Bis dahin stehen hier die Maße und eine kleine Vorschau des Blatts
  const druck = () => kind === 'png' && format !== 'schirm', mass = () => ({ ...(format === 'frei' ? { breite } : format === 'wahr' ? { wahr: true } : { blatt: format }), dpi });
  const bar = h('progress', { max: '1', 'aria-label': 'Fortschritt' }), wieweit = h('span', { class: 'prozent' }), mach = tbtn('Druckbild erstellen', erstelle, { icon: 'papier', class: 'pri' }), lauf = h('div', { class: 'lauf' }, bar, wieweit, tbtn('Abbrechen', () => prep()));
  const weite = h('input', { type: 'text', inputmode: 'decimal', value: String(breite), maxlength: '6', 'aria-label': 'Breite in cm', oninput: () => { breite = +weite.value.replace(',', '.') || 0; prep(300); } }), weiteZeile = h('label', { class: 'fld' }, h('span', {}, 'Breite in cm'), weite);
  const wahl = select('Größe', { schirm: 'Bildschirm (schnell)', ...Object.fromEntries(Object.entries(BLAETTER).map(([k, [a, b]]) => [k, `Druck ${k.toUpperCase()} · ${komma(a / 10)} × ${komma(b / 10)} cm`])), frei: 'Druck mit eigener Breite', wahr: `Druck maßstabsgetreu 1 : ${masstab(app.store.doc.paper).n.toLocaleString('de', { maximumFractionDigits: 2 })}` }, format, (v) => { format = v; prep(); });
  const fein = h('div', { class: 'fld' }, h('span', {}, 'Auflösung'), seg('Auflösung', [[150, '150 dpi'], [300, '300 dpi'], [600, '600 dpi']], dpi, (v) => { dpi = v; prep(); }));
  const zeige = (f) => { URL.revokeObjectURL(img.src); img.src = URL.createObjectURL(f); vis(img, true); };
  const da = (f) => { file = f; const s = shareable(f); vis(sys, s); sys.file = s; vis(dl, true); dl.className = 'tb' + (s ? '' : ' pri'); vis(cop, kind !== 'krakelo' && !druck()); sys.disabled = cop.disabled = dl.disabled = false; return s; };
  const prep = async (warte = 0) => { // Datei vorab erzeugen: iOS erlaubt das Teilen nur unmittelbar nach dem Tippen
    const k = ++n, D = druck(); file = null; halt?.abort(); halt = new AbortController(); clearTimeout(uhr); sys.disabled = cop.disabled = dl.disabled = true; vis(lauf, false); vis(link, true); vis(mach, D); vis(wahl, kind === 'png'); vis(fein, D); vis(weiteZeile, D && format === 'frei'); img.classList.toggle('blatt', D); if (D) for (const b of [sys, cop, dl]) vis(b, false);
    const opt = { layers: layers(), bg, signal: halt.signal, verlauf: schritte && !only };
    try {
      if (D) {
        const { w, h: H, cm, fehler } = planDruck(opt.layers, mass()), M = (w * H) / 1e6; mach.disabled = !!fehler; info.textContent = fehler || `${komma(cm[0])}\u00a0×\u00a0${komma(cm[1])}\u00a0cm · ${w}\u00a0×\u00a0${H}\u00a0Bildpunkte (${komma(M, M < 10 ? 1 : 0)} Millionen)${M > 60 ? ' · Das kann auf dem Handy einige Minuten dauern.' : ''}`; if (!(cm[0] > 0)) return;
        await new Promise((r) => { uhr = setTimeout(r, warte); }); if (k !== n) return; const f = await toPNG(app, opt.layers, { ...opt, plan: planDruck(opt.layers, { ...mass(), px: 800 }) }); if (k === n) zeige(f); return;
      }
      info.textContent = 'Datei wird vorbereitet …'; vis(dl, true); const f = await makeFile(app, kind, opt); if (k !== n) return; const s = da(f);
      info.textContent = `${f.name} · ${groesse(f.size)}${s ? '' : navigator.share ? ' · Dieses Format nimmt das Teilenmenü hier nicht an, bitte herunterladen.' : ' · Dieser Browser hat kein Teilenmenü. Kopieren und Herunterladen gehen trotzdem.'}`;
      if (kind !== 'krakelo') zeige(f); else vis(img, false);
    } catch (e) { if (k === n && !abgebrochen(e)) info.textContent = e.message; }
  };
  async function erstelle() {
    const k = n, vorher = info.textContent, fort = (v) => { if (k !== n) return; bar.value = v; wieweit.textContent = `${Math.floor(v * 100)} %`; }; fort(0); vis(mach, false); vis(link, false); vis(lauf, true);
    try { const f = await makeDruck(app, mass(), { layers: layers(), bg, signal: halt.signal, fort }); if (k !== n) return; vis(lauf, false); vis(link, true); const s = da(f); info.textContent = `${f.name} · ${groesse(f.size)} · ${vorher.split(' · ').slice(0, 2).join(' · ')}`; (s ? sys : dl).focus(); }
    catch (e) { if (k !== n) return; vis(lauf, false); vis(link, true); vis(mach, true); if (!abgebrochen(e)) info.textContent = `Das Druckbild ist nicht gelungen: ${e.message}`; }
  }
  const paper = toggle('Papier mit ausgeben', bg, (v) => { bg = v; prep(); });
  const mitV = toggle('Verlauf mitgeben', schritte, (v) => { schritte = v; prep(); }, 'Auch Gelöschtes lässt sich dann wieder hervorholen'); vis(mitV, false);
  async function go() { try { await navigator.share({ files: [sys.file], title: app.store.doc.name }); d.close(); } catch (e) { if (e.name !== 'AbortError') { info.textContent = 'Das Teilenmenü hat die Datei abgelehnt. Bitte herunterladen.'; } } }
  async function copy() { try { if (kind === 'svg') await navigator.clipboard.writeText(await file.text()); else await navigator.clipboard.write([new ClipboardItem({ 'image/png': file })]); app.toast(kind === 'svg' ? 'SVG-Code kopiert.' : 'Bild kopiert.'); } catch { info.textContent = 'Der Browser erlaubt das Kopieren hier nicht. Bitte herunterladen.'; } }
  const link = tbtn('Als Link teilen', async () => {
    let u; try { u = await toLink({ ...app.store.doc, layers: layers() }, location.origin + location.pathname); } catch (e) { info.textContent = e.message; return; }
    if (u.length > 60000) { info.textContent = `Zu groß für einen Link (${Math.round(u.length / 1000)} KB, höchstens 60). Bitte als Krakelo-Datei teilen.`; return; }
    if (navigator.share && matchMedia('(pointer: coarse)').matches) { try { await navigator.share({ title: app.store.doc.name, url: u }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    try { await navigator.clipboard.writeText(u); app.toast('Link kopiert. Die Zeichnung steckt komplett im Link.'); } catch { await askText('Link zum Kopieren', u, 'Fertig'); }
  }, { icon: 'link' });
  const d = dialog('Teilen', '', seg('Format', Object.entries(KINDS), kind, (v) => { kind = v; vis(paper, v !== 'krakelo'); vis(mitV, v === 'krakelo' && !only && app.store.verlauf.zahl > 0); prep(); }), img, h('div', { class: 'wahl' }, wahl, weiteZeile, fein, paper, mitV, hasSel && toggle('Nur die Auswahl', only, (v) => { only = v; vis(mitV, kind === 'krakelo' && !v); prep(); })), info, lauf, h('div', { class: 'row' }, mach, sys, cop, dl, link)); vis(sys, false); d.addEventListener('close', () => { n++; halt?.abort(); URL.revokeObjectURL(img.src); }); prep();
}

// ---------- Bild vektorisieren ----------
let worker;
const traceAsync = (img, opt, prog) => new Promise((ok, no) => {
  worker?.terminate();
  try { worker = new Worker(new URL('./trace-worker.js', import.meta.url), { type: 'module' }); } catch { import('./trace.js').then((m) => ok(m.trace(img, opt, prog))).catch(no); return; }
  worker.onmessage = ({ data }) => { if (data.progress != null) prog(data.progress); else if (data.error) no(new Error(data.error)); else ok(data.done); };
  worker.onerror = () => { worker?.terminate(); import('./trace.js').then((m) => ok(m.trace(img, opt, prog))).catch(no); }; worker.postMessage({ img, opt });
});
export async function traceDialog(el, M = el.m) {
  const im = await app.imageReady(el.a), k = Math.min(1, 1000 / Math.max(im.width, im.height)), w = Math.max(2, Math.round(im.width * k)), hh = Math.max(2, Math.round(im.height * k));
  const src = h('canvas', { width: w, height: hh }), sx = src.getContext('2d', { willReadFrequently: true }); sx.drawImage(im, 0, 0, w, hh); const img = sx.getImageData(0, 0, w, hh);
  const o = { mode: 'farben', colors: 8, detail: 2, smooth: 0.3, speckle: 12, sens: 0.5, minLen: 6, color: app.prefs.color, keepColor: true, level: 2, dropBg: false };
  const cv = h('canvas', { class: 'vorschau', width: w, height: hh }), pg = h('progress', { max: 1, value: 0 }), info = h('p', { class: 'note' }), ctl = h('div', { class: 'ctl' }); let res = null, t, run = 0;
  const go = () => { clearTimeout(t); run++; res = null; b1.disabled = b2.disabled = true; vis(pg, true); pg.value = 0; t = setTimeout(async () => {
    const n = ++run; info.textContent = 'Wird vektorisiert …';
    try { const r = await traceAsync(img, { ...o }, (p) => { if (n === run) pg.value = p; }); if (n !== run || !d.open) return; res = r; b1.disabled = b2.disabled = !r.length; const x = cv.getContext('2d'); x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, w, hh); drawLayers(x, [{ v: true, o: 1, b: 'normal', items: r }], I, { w, h: hh, dpr: 1, assets: () => null }, null, () => null);
      info.textContent = o.mode === 'linien' ? `${count(r.length, 'Strich', 'Striche')}, jeder einzeln bearbeitbar` : `${count(r.length, 'Farbfläche', 'Farbflächen')}, ${count(r.reduce((a, e) => a + e.subs.length, 0), 'Kontur', 'Konturen')}`; } catch (e) { if (n !== run) return; info.textContent = 'Das Vektorisieren ist fehlgeschlagen: ' + e.message; }
    vis(pg, false);
  }, 220); };
  const R = (key, n, a, b, f = 1, fmt) => slider(n, { min: a, max: b, value: Math.round(o[key] * f), fmt, on: (v) => { o[key] = v / f; go(); } });
  const draw = () => fill(ctl, seg('Verfahren', [['farben', 'Farbflächen'], ['linien', 'Linien']], o.mode, (v) => { o.mode = v; o.colors = 8; draw(); go(); }), o.mode === 'farben' ? [h('p', { class: 'note' }, 'Für Fotos, Logos und Gemaltes.'), R('colors', 'Farben', 2, 32), R('detail', 'Vektorstufe', 1, 4), R('smooth', 'Glätte', 0, 100, 100), R('speckle', 'Flecken entfernen', 1, 200), toggle('Hintergrund weglassen', o.dropBg, (v) => { o.dropBg = v; go(); })] : [h('p', { class: 'note' }, 'Für abfotografierte Zeichnungen: jede Linie wird zu einem Strich mit eigener Breite.'), R('sens', 'Empfindlichkeit', 0, 100, 100), R('level', 'Vektorstufe', 1, 4), R('smooth', 'Glätte', 0, 100, 100), R('speckle', 'Flecken entfernen', 1, 200), R('minLen', 'Kurze Striche weglassen', 2, 60), toggle('Farben übernehmen', o.keepColor, (v) => { o.keepColor = v; go(); })]);
  const put = (rep) => {
    if (!res?.length) { app.toast('Es wurde nichts zum Einfügen gefunden.'); return; }
    const S = app.store, g = (m) => ({ id: uid(), t: 'g', m: mul(m, scaling(el.w / w, el.h / hh)), c: res, ...(el.o != null ? { o: el.o } : {}) }); let id = null;
    // Das Bild kann in einer Gruppe stecken: dann genau dort ersetzen
    if (rep) S.edit('Bild vektorisieren', (e) => mapLeaves(e, (x) => { if (x.id !== el.id) return x; id = e.id; const n = g(x.m); if (e === x) id = n.id; return n; }));
    if (!id) { if (!app.canAdd()) return; const n = g(M); id = n.id; S.add([n], 'Bild vektorisieren'); }
    app.set('tool', 'auswahl'); S.select([id]); d.close();
  };
  const b1 = tbtn('Bild ersetzen', () => put(true), { class: 'pri' }), b2 = tbtn('Zusätzlich einfügen', () => put(false));
  const d = dialog('Bild vektorisieren', 'big', h('div', { class: 'zwei' }, h('div', { style: 'display:grid;gap:8px' }, cv, pg, info), h('div', { class: 'ctl' }, ctl, b1, b2)));
  cv.getContext('2d').drawImage(src, 0, 0); d.addEventListener('close', () => { run++; clearTimeout(t); worker?.terminate(); worker = null; }); draw(); go();
}

// ---------- Handschrift ----------
const readable = (e) => e.t === 's' && e.b !== 'aqua' && e.b !== 'spray';
export async function transcribe() {
  const S = app.store, sel = S.sel.size ? S.selected() : S.layer.items, st = []; let color = null, ids = new Set();
  for (const e of sel) for (const [l, m] of leaves(e)) if (readable(l)) { const p = []; for (let i = 0; i < l.p.length; i += 3) { const [x, y] = apply(m, l.p[i], l.p[i + 1]); p.push(x, y, l.p[i + 2]); } st.push(p); color ||= l.c; ids.add(e.id); }
  if (!st.length) { app.toast('Hier gibt es keine Striche zum Transkribieren.'); return; }
  if (st.length > 700) { app.toast('Das sind sehr viele Striche. Bitte einen Teil auswählen.'); return; }
  const area = h('textarea', { rows: '4', 'aria-label': 'Erkannter Text', spellcheck: 'false' }), strip = h('div', { class: 'chars' }), info = h('p', { class: 'note' }, 'Schrift wird gelesen …'), box = boxOfAll(sel.filter((e) => ids.has(e.id)));
  let res; const text = () => area.value;
  const ins = (rep) => { const lines = text().split('\n').length, k = app.view.cam.z, H = (box[3] - box[1]) || 40 / k, s = Math.max(8, Math.min(400, ((H * k) / lines) * 0.75)); const el = { id: uid(), t: 't', m: [1 / k, 0, 0, 1 / k, box[0], rep ? box[1] : box[3] + 12 / k], tx: text(), c: color, s, f: 'hand' }; if (!text().trim()) { app.toast('Es gibt noch keinen Text zum Einfügen.'); return; }
    if (rep) {
      // Aus gemischten Gruppen verschwinden nur die Striche; Bilder, Texte und Muster darin bleiben
      const rest = (e) => { if (e.t !== 'g') return readable(e) ? null : e; const c = e.c.map(rest).filter(Boolean); return c.length ? { ...e, c } : null; }; let done = false;
      if (!S.edit('Handschrift in Text', (e) => { if (!ids.has(e.id)) return e; const k = [rest(e), !done && el].filter(Boolean); done = true; return k; })) { app.toast('Die Striche liegen auf einer gesperrten oder ausgeblendeten Ebene.'); return; }
    } else { if (!app.canAdd()) return; S.add([el], 'Text'); } app.set('tool', 'auswahl'); S.select([el.id]); d.close(); };
  const train = tbtn('Korrigierte Zeichen merken', () => { const t = app.prefs.trainer.slice(); let n = 0; for (const c of res.chars) if (c.fix && c.fix !== c.ch) { t.push(makeSample(c.fix, c.norm, c.u, c.b)); n++; } if (!n) { app.toast('Erst unter einem Zeichen den richtigen Buchstaben eintragen.'); return; } app.set('trainer', t.slice(-300)); app.toast(`${n} Zeichen gelernt.`); read(); }, { icon: 'ok' });
  const read = () => { res = recognize(st, app.prefs.trainer); area.value = res.text; info.textContent = `${res.chars.length} Zeichen gelesen. Am besten klappt Druckschrift mit etwas Abstand; verbundene Schreibschrift wird nicht erkannt.`;
    fill(strip, res.chars.map((c, i) => { const cv = h('canvas', { width: 92, height: 108 }), x = cv.getContext('2d'), b = c.box, k = Math.min(76 / Math.max(b[2] - b[0], 1e-9), 92 / Math.max(b[3] - b[1], 1e-9), 6 / c.u); x.lineWidth = 4; x.lineCap = x.lineJoin = 'round'; x.strokeStyle = '#1f2a6b'; for (const s of c.strokes) { x.beginPath(); for (let j = 0; j < s.length; j += 3) x.lineTo((s[j] - (b[0] + b[2]) / 2) * k + 46, (s[j + 1] - (b[1] + b[3]) / 2) * k + 54); x.stroke(); }
      return [(c.space || c.nl) && h('span', { class: 'br' }), h('div', {}, cv, h('input', { type: 'text', maxlength: '1', value: c.ch, 'aria-label': `Zeichen ${i + 1}`, onfocus: (e) => e.target.select(), oninput: (e) => { c.fix = e.target.value; area.value = join(); } }))]; })); };
  const join = () => res.chars.map((c) => (c.nl ? '\n' : c.space ? ' ' : '') + (c.fix ?? c.ch)).join('');
  const d = dialog('Handschrift in Text', '', info, area, strip, h('div', { class: 'row' }, tbtn('Striche ersetzen', () => ins(true), { class: 'pri' }), tbtn('Darunter einfügen', () => ins(false)), tbtn('Kopieren', async () => { try { await navigator.clipboard.writeText(text()); app.toast('Text kopiert.'); } catch { area.select(); document.execCommand('copy'); } }), train),
    app.prefs.trainer.length ? tbtn(`Gelernte Zeichen vergessen (${app.prefs.trainer.length})`, () => { app.set('trainer', []); read(); }) : null);
  await new Promise((r) => setTimeout(r, 30)); read();
  const n = await recognizeNative(st); if (n && d.open) { area.value = n; info.textContent = 'Gelesen mit der Handschrifterkennung deines Geräts.'; }
}

// ---------- Text ----------
export function textDialog(world, el) {
  if (!el && !app.canAdd()) return;
  const a = h('textarea', { rows: '4', maxlength: '20000', 'aria-label': 'Text' }); a.value = el?.tx || ''; const z = app.view.cam.z; let f = el?.f || 'hand', s = el ? el.s * scaleOf(el.m) * z : 32;
  const look = () => { a.style.fontFamily = FONTS[f]; }; look();
  const d = dialog(el ? 'Text ändern' : 'Text setzen', 'small', a, seg('Schrift', [['hand', 'Hand'], ['sans', 'Klar'], ['serif', 'Buch'], ['mono', 'Fest']], f, (v) => { f = v; look(); }), slider('Größe', { min: 6, max: 300, value: s, log: true, fmt: Math.round, on: (v) => { s = v; } }), h('footer', {}, tbtn('Abbrechen', () => d.close()), tbtn(el ? 'Übernehmen' : 'Einfügen', () => done(), { class: 'pri' })));
  const done = () => {
    const tx = a.value.replace(/\s+$/, ''); d.close(); if (!tx.trim()) { if (el) app.store.edit('Text löschen', (e) => (e.id === el.id ? null : e)); return; }
    if (el) app.store.edit('Text ändern', (e) => (e.id === el.id ? { ...e, tx, f, s: s / scaleOf(e.m) / z } : e)); else { const n = { id: uid(), t: 't', m: [1 / z, 0, 0, 1 / z, world[0], world[1] - s / z / 1.5], tx, c: app.prefs.color, s, f }; app.store.add([n], 'Text'); app.set('tool', 'auswahl'); app.store.select([n.id]); }
  };
  a.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); done(); } }); a.focus();
}

// ---------- Fehlerbericht ----------
export async function bugReport() {
  const rec = app.debug, mit = rec.bericht(), txt = h('textarea', { rows: '3', placeholder: 'Was ist passiert? Was hast du erwartet?', 'aria-label': 'Beschreibung' }); let withDoc = false, withRec = !!mit;
  const log = rec.log.slice(), S = app.store; let count = 0, strokes = 0; for (const l of S.layers) for (const e of l.items) for (const [x] of leaves(e)) { count++; if (x.t === 's') strokes++; }
  const meta = () => { const { trainer, recent, lastDoc, ...prefs } = app.prefs; return { krakelo: VERSION, gebaut: BUILT, zeit: new Date().toISOString(), beschreibung: txt.value, browser: navigator.userAgent, bildschirm: [innerWidth, innerHeight, devicePixelRatio], installiert: matchMedia('(display-mode: standalone)').matches, dokument: { ebenen: S.layers.length, elemente: count, striche: strokes, zoom: app.view.cam.z, bildaufbau_ms: Math.round(app.view.cost) }, einstellungen: prefs, protokoll: log }; };
  const datei = () => new File([alsDatei({ format: 'krakelo-bericht', version: 1, ...meta(), aufzeichnung: withRec ? (withDoc ? mit : neutral(mit)) : null, zeichnung: withDoc ? JSON.parse(stringify([S.doc])) : null })], `krakelo-bericht-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.json.txt`, { type: 'text/plain' });
  const can = (() => { try { return navigator.canShare?.({ files: [datei()] }); } catch { return false; } })();
  dialog('Fehler melden', '', h('p', { class: 'note' }, mit ? 'Die Aufzeichnung enthält die Striche auf dem Blatt und was du zuletzt getan hast, aber keine Texte, Bilder und Namen. Sie liegt nur auf deinem Gerät, bis du sie selbst weitergibst.' : 'Die Aufzeichnung ist aus. Du kannst sie in den Einstellungen einschalten. Das Protokoll ist trotzdem dabei.'),
    mit && h('details', {}, h('summary', {}, `Aktionsliste ansehen (${mit.aktionen.length})`), h('pre', { tabindex: '0', style: 'max-height:30dvh;overflow:auto;white-space:pre-wrap;font-size:12px;margin:8px 0 0' }, mit.aktionen.map(zeile).join('\n'))), txt, mit && toggle('Aufzeichnung beilegen', true, (v) => { withRec = v; }, 'Damit lässt sich der Fehler Schritt für Schritt nachstellen'), toggle('Zeichnung beilegen', false, (v) => { withDoc = v; }, 'Hilft, wenn der Fehler nur bei diesem Scribble auftritt. Dann stehen auch Texte, Bilder und Namen in der Aufzeichnung.'),
    h('div', { class: 'row' }, can && tbtn('Teilen …', async () => { try { await navigator.share({ files: [datei()], title: 'Krakelo-Fehlerbericht' }); } catch (e) { if (e.name !== 'AbortError') download(datei()); } }, { icon: 'teilen', class: 'pri' }), tbtn('Datei speichern', () => download(datei()), { icon: 'datei', class: can ? '' : 'pri' }),
      tbtn('GitHub-Issue öffnen', () => { download(datei()); const b = `${txt.value.slice(0, 3000) || '(Beschreibung)'}\n\n---\nKrakelo ${VERSION}\n${navigator.userAgent}\n\nBitte den Bericht aus den Downloads hier hineinziehen.`; open(`${REPO}/issues/new?title=${encodeURIComponent((txt.value.split('\n')[0] || 'Fehlerbericht').slice(0, 80))}&body=${encodeURIComponent(b)}`, '_blank', 'noopener'); }, { icon: 'link' })), h('p', { class: 'note' }, 'GitHub-Issues sind öffentlich. Der Bericht wird als eine Datei heruntergeladen, du hängst ihn dort selbst an.'));
}

// ---------- Einstellungen ----------
const STATE = { idle: '', aus: 'Entwicklungsfassung ohne Updateprüfung', sucht: 'Suche nach Updates …', laedt: 'Neue Version wird geladen …', bereit: 'Neue Version ist bereit', aktuell: 'Krakelo ist auf dem neuesten Stand', offline: 'Offline: Prüfung gerade nicht möglich', fehler: 'Updateprüfung fehlgeschlagen, bitte später erneut versuchen' };
export const updateText = (s) => STATE[s] || '';
export async function settings() {
  const P = app.prefs, U = app.updater, up = h('p', { class: 'note' }), go = tbtn('Neu starten und aktualisieren', () => app.applyUpdate(), { class: 'pri' }), sync = () => { up.textContent = `Version ${VERSION}${BUILT ? ' vom ' + when(BUILT) : ''}. ${updateText(U.state)}`; vis(go, U.state === 'bereit'); };
  const kz = h('div', { class: 'kz' }), keys = () => fill(kz, app.cmd.list.filter((c) => !c.hidden).map((c) => [h('span', {}, c.title), h('span', {}, app.cmd.keysOf(c).map((k) => h('kbd', {}, pretty(k)))), btn('stift', `Kürzel für „${c.title}“ ändern`, () => app.cmd.record(c.id, keys))])); keys();
  const space = h('p', { class: 'note' }); navigator.storage?.estimate?.().then((e) => { space.textContent = `Belegter Speicher: ${(e.usage / 1e6).toFixed(1).replace('.', ',')} MB. Alles liegt nur in diesem Browser. Wer Browserdaten löscht, löscht auch die Scribbles, also gelegentlich sichern.`; }).catch(() => {});
  const d = dialog('Einstellungen', '',
    h('div', {}, select('Finger', { auto: 'Zeichnet, bis ein Stift benutzt wird', ja: 'Zeichnet immer', nein: 'Verschiebt immer das Blatt' }, P.finger, (v) => app.set('finger', v)), select('Aussehen', { auto: 'Wie das System', light: 'Hell', dark: 'Dunkel' }, P.theme, (v) => app.set('theme', v)), toggle('Tipp-Gesten', P.tapUndo, (v) => app.set('tapUndo', v), 'Zwei Finger: rückgängig, drei Finger: wiederholen'),
      toggle('Aktionen für Fehlerberichte mitschreiben', P.debug, (v) => app.set('debug', v), 'Merkt sich mindestens die letzten 20 Sekunden, nur auf diesem Gerät')),
    h('details', {}, h('summary', {}, 'Tastenkürzel'), kz, tbtn('Alle auf Standard zurücksetzen', () => { app.set('keys', {}); keys(); })), h('h3', {}, 'Updates'), up, h('div', { class: 'row' }, go, tbtn('Nach Updates suchen', () => U.check(), { icon: 'aktual' })), h('h3', {}, 'Speicher'), space, h('div', { class: 'row' }, tbtn('Alle Scribbles sichern', safe(backup), { icon: 'datei' }), tbtn('Fehler melden', () => { d.close(); app.cmd.run('fehlerbericht'); }, { icon: 'kaefer' })), h('p', { class: 'note' }, 'Krakelo ist freie Software (MIT-Lizenz). ', h('a', { href: REPO, target: '_blank', rel: 'noopener', style: 'color:var(--accent)' }, 'Quelltext')));
  U.addEventListener('state', sync); d.addEventListener('close', () => U.removeEventListener('state', sync)); sync();
}
