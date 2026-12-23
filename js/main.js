// Einstieg: verbindet Zustand, Ansicht, Eingabe, Oberfläche und Befehle.
import { app } from './app.js';
import { h, ask, askText } from './dom.js';
import { Store, newDoc, reId, leaves, mapLeaves } from './model.js';
import { View, renderTo, docBox } from './view.js';
import { Tools } from './tools.js';
import { Commands } from './commands.js';
import { ui } from './ui.js';
import * as D from './dialogs.js';
import { DebugRec } from './debugrec.js';
import { Updater } from './update.js';
import { storage, channel } from './storage.js';
import { parse, stringify, fromLink } from './format.js';
import { makeFile, download } from './export.js';
import { boxOfAll, subsOf } from './scene.js';
import { mul, translate, scaling, grow, isEmpty, uid, apply } from './geom.js';
import { rdp } from './vectorize.js';
import { GENERATORS, defaults } from './generators.js';
import { VERSION } from './version.js';

// ---------- Meldungen ----------
app.toast = (text, action) => {
  const box = document.getElementById('toasts'), t = h('div', { class: 'toast' }, h('span', {}, text), action && h('button', { type: 'button', onclick: () => { t.remove(); action[1](); } }, action[0]));
  // Oberste Ebene, damit Meldungen auch über offenen Dialogen stehen
  if (box.showPopover) { box.popover = 'manual'; try { if (box.matches(':popover-open')) box.hidePopover(); box.showPopover(); } catch { /* egal */ } }
  while (box.children.length > 2) box.firstChild.remove(); box.append(t); if (!action?.[2]) setTimeout(() => t.remove(), action ? 8000 : 3600); return t;
};
const theme = () => { const t = app.prefs.theme, d = t === 'dark' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches); document.documentElement.dataset.theme = d ? 'dark' : 'light'; document.querySelector('meta[name=theme-color]').content = d ? '#131725' : '#e9edf5'; };

// ---------- Speichern und Laden ----------
let timer, saving = Promise.resolve();
const thumb = async (doc) => {
  let b = docBox(doc.layers); if (isEmpty(b)) return null; b = grow(b, Math.max(b[2] - b[0], b[3] - b[1]) * 0.05);
  // Auf 4:3 bringen, damit die Vorschau in der Galerie nichts abschneidet
  const w = b[2] - b[0], q = b[3] - b[1], W = Math.max(w, (q * 4) / 3), H = (W * 3) / 4; b = [b[0] - (W - w) / 2, b[1] - (H - q) / 2, b[2] + (W - w) / 2, b[3] + (H - q) / 2];
  return renderTo(doc.layers, doc.paper, b, 400 / W, (i) => app.image(i)).toDataURL('image/jpeg', 0.8);
};
app.saveNow = () => (saving = saving.catch(() => {}).then(async () => {
  clearTimeout(timer); const S = app.store, doc = S.doc; if (!S.dirty) return;
  // Leere, nie benutzte Blätter nicht ablegen
  if (!doc.saved && doc.layers.every((l) => !l.items.length)) return;
  S.dirty = false;
  try { const st = await storage(); await st.put({ id: doc.id, name: doc.name, created: doc.created, modified: doc.modified, thumb: await thumb(doc) }, stringify([doc])); doc.saved = true; app.prefs.lastDoc = doc.id; app.save(); channel?.postMessage({ saved: doc.id, tab }); }
  catch (e) { S.dirty = true; app.debug.add('FEHLER', 'Speichern: ' + e); app.toast('Speichern fehlgeschlagen. Sichere das Scribble als Datei.', ['Sichern', () => app.cmd.run('speichern')]); }
}));
const later = () => { clearTimeout(timer); timer = setTimeout(app.saveNow, 1200); };
const tab = uid();
const show = (doc) => { app.preview?.cancel(); app.assets.clear(); app.store.load(doc); app.view.cam = { ...doc.cam }; app.view.live = null; app.view.hidden = null; app.view.redraw(); ui.syncZoom(); };
app.newDoc = async (skip) => { if (!skip) await app.saveNow(); const d = newDoc('Gekrakel ' + new Date().toLocaleDateString('de', { day: 'numeric', month: 'long' })); d.paper = { ...app.store.doc.paper }; show(d); };
app.openId = async (id) => { if (id === app.store.doc.id) return; await app.saveNow(); const j = await (await storage()).get(id); if (!j) throw new Error('Dieses Scribble wurde nicht gefunden.'); const [d] = parse(j); d.saved = true; show(d); app.prefs.lastDoc = id; app.save(); };
/** Öffnet importierte Dokumente als eigene Kopien, wenn die ID schon vergeben ist */
app.importDocs = async (docs) => {
  if (!docs.length) throw new Error('Die Datei enthält keine Scribbles.');
  await app.saveNow(); const st = await storage(), have = new Set((await st.list()).map((m) => m.id));
  for (const d of docs) { if (have.has(d.id) || d.id === app.store.doc.id) d.id = uid(); have.add(d.id); }
  for (const d of docs.slice(1)) await st.put({ id: d.id, name: d.name, created: d.created, modified: d.modified, thumb: null }, stringify([d]));
  show(docs[0]); app.store.dirty = true; await app.saveNow(); app.toast(docs.length > 1 ? `${docs.length} Scribbles importiert.` : `„${docs[0].name}“ geöffnet.`);
};
app.openFiles = async (files) => {
  for (const f of files) {
    if (f.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|svg|avif|heic)$/i.test(f.name)) await app.insertImage(f);
    else if (f.size > 3e8) throw new Error('Die Datei ist zu groß.'); else await app.importDocs(parse(await f.text()));
  }
};
const pickFile = (accept, multiple) => new Promise((ok) => { const i = h('input', { type: 'file', accept, multiple, style: 'display:none' }); i.addEventListener('change', () => { ok([...i.files]); i.remove(); }); i.addEventListener('cancel', () => { ok([]); i.remove(); }); document.body.append(i); i.click(); });

// ---------- Bilder ----------
app.insertImage = async (blob, at) => {
  const url = URL.createObjectURL(blob), im = new Image(); im.src = url;
  try { await im.decode(); } catch { URL.revokeObjectURL(url); throw new Error('Dieses Bildformat kann der Browser nicht lesen.'); }
  const iw = im.naturalWidth || 800, ih = im.naturalHeight || 800, k = Math.min(1, 2400 / Math.max(iw, ih)), c = h('canvas', { width: Math.max(1, Math.round(iw * k)), height: Math.max(1, Math.round(ih * k)) }), x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
  const px = x.getImageData(0, 0, c.width, c.height).data; let alpha = false; for (let i = 3; i < px.length; i += 4 * 7) if (px[i] < 250) { alpha = true; break; }
  const src = c.toDataURL(alpha ? 'image/png' : 'image/jpeg', 0.9), id = uid(), v = app.view, z = v.cam.z, s = Math.min((v.W * 0.7) / c.width, (v.H * 0.6) / c.height, 1.5) / z, [wx, wy] = at || [v.cam.x, v.cam.y];
  app.store.doc.assets[id] = { src, w: c.width, h: c.height }; await app.imageReady(id);
  const el = { id: uid(), t: 'i', a: id, w: c.width, h: c.height, m: [s, 0, 0, s, wx - (c.width * s) / 2, wy - (c.height * s) / 2] };
  app.store.add([el], 'Bild einfügen'); app.store.select([el.id]); app.set('tool', 'auswahl'); app.toast('Bild eingefügt.', ['Vektorisieren', () => D.traceDialog(el)]); return el;
};

// ---------- Zwischenablage ----------
let clip = null;
const CLIP = '{"format":"krakelo"';
const clipText = () => { const S = app.store, d = { ...S.doc, name: 'Zwischenablage', layers: [{ ...S.layer, items: S.selected() }] }; return stringify([d]); };
app.copy = () => { clip = clipText(); navigator.clipboard?.writeText(clip).catch(() => {}); };
app.pasteText = (t, at) => {
  const S = app.store, v = app.view;
  if (!t.startsWith(CLIP)) { const z = v.cam.z, el = { id: uid(), t: 't', m: [1 / z, 0, 0, 1 / z, ...(at || [v.cam.x - 150 / z, v.cam.y])], tx: t.slice(0, 20000), c: app.prefs.color, s: 24, f: 'hand' }; S.add([el], 'Text einfügen'); S.select([el.id]); app.set('tool', 'auswahl'); return; }
  const [d] = parse(t); Object.assign(S.doc.assets, d.assets); let els = d.layers.flatMap((l) => l.items).map(reId); if (!els.length) return;
  const b = boxOfAll(els), z = v.cam.z, cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2, [sx, sy] = v.toScreen(cx, cy), size = Math.max(b[2] - b[0], b[3] - b[1]) * z;
  // Liegt das Original im Blick, leicht versetzt einfügen, sonst mittig
  const visible = sx > 0 && sy > 0 && sx < v.W && sy < v.H && size > 8 && size < v.W * 4; let M = at ? translate(at[0] - cx, at[1] - cy) : visible ? translate(22 / z, 22 / z) : translate(v.cam.x - cx, v.cam.y - cy);
  if (!at && !visible && (size < 8 || size > v.W * 4)) { const k = Math.min(v.W, v.H) / 2 / size; M = mul(M, scaling(k, k, cx, cy)); }
  els = els.map((e) => ({ ...e, m: mul(M, e.m) })); S.add(els, 'Einfügen'); S.select(els.map((e) => e.id)); app.set('tool', 'auswahl'); clip = clipText();
};
app.duplicate = (M) => {
  const S = app.store, o = 22 / app.view.cam.z; M ||= translate(o, o); const ids = [], src = new Set(S.sel);
  const layers = S.layers.map((l) => (l.lock || !l.v ? l : { ...l, items: l.items.concat(l.items.filter((e) => src.has(e.id)).map((e) => { const n = reId({ ...e, m: mul(M, e.m) }); ids.push(n.id); return n; })) })); S.commit('Duplizieren', { layers }); S.select(ids);
};
app.recolor = (c, key) => app.store.setProps('Farbe', (e) => (e.t === 's' ? { c, c2: undefined } : e.t === 't' ? { c } : e.t === 'p' || e.t === 'f' ? { ...(e.k ? { k: c } : {}), ...(e.f ? { f: c } : {}) } : {}), key);
app.applyUpdate = async () => { await app.saveNow(); app.flush(); app.updater.apply(); };
app.run = (id, a) => app.cmd.run(id, a);

/** Pfade, Muster in Striche umwandeln, damit Glätte und Radierer greifen */
const toStrokes = (e) => mapLeaves(e, (x) => {
  if (x.t !== 'p' && x.t !== 'f') return x; if (!x.k && x.f) return x; const subs = subsOf(x); if (subs.length > 4000) return x;
  const c = subs.map((s) => { const src = s.pts || s.curves, p = []; if (s.pts) for (let i = 0; i < src.length; i += 2) p.push(src[i], src[i + 1], 0.5); else { p.push(src[0], src[1], 0.5); for (let i = 0; i < src.length; i += 8) for (let k = 1; k <= 8; k++) { const t = k / 8, u = 1 - t, B = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t]; p.push(...[0, 1].map((o) => B[0] * src[i + o] + B[1] * src[i + 2 + o] + B[2] * src[i + 4 + o] + B[3] * src[i + 6 + o]), 0.5); } } if (s.closed) p.push(p[0], p[1], 0.5); return { id: uid(), t: 's', m: [1, 0, 0, 1, 0, 0], p, b: 'fine', c: x.k, s: x.s, l: 0, g: 0 }; });
  return { id: x.id, t: 'g', m: x.m, c, ...(x.o != null ? { o: x.o } : {}) };
});

// ---------- Befehle ----------
function commands() {
  const C = (app.cmd = new Commands(app)), S = app.store, v = app.view, has = { when: () => S.sel.size > 0 }, many = { when: () => S.sel.size > 1, need: 'Dafür mindestens zwei Elemente auswählen.' };
  const tool = (t) => () => { if (app.preview) app.preview.cancel(); if (['ornament', 'teller'].includes(ui.open) && t !== 'stift') ui.close(); app.set('tool', t); };
  C.add('palette', 'Befehlspalette', 'Allgemein', ['Mod+K', 'Mod+Shift+P'], () => C.palette(), { hidden: true });
  C.add('undo', 'Rückgängig', 'Bearbeiten', 'Mod+Z', () => { const l = S.undo(); if (!l) app.toast('Nichts mehr rückgängig zu machen.'); }, { repeat: true });
  C.add('redo', 'Wiederholen', 'Bearbeiten', ['Mod+Shift+Z', 'Mod+Y'], () => S.redo(), { repeat: true });
  C.add('w-stift', 'Zeichnen', 'Werkzeug', ['P', 'B'], tool('stift'), { words: 'stift pinsel' }); C.add('w-radierer', 'Radieren', 'Werkzeug', 'E', tool('radierer'), { words: 'löschen' });
  C.add('w-auswahl', 'Auswählen', 'Werkzeug', 'V', tool('auswahl'), { words: 'lasso markieren selektieren' }); C.add('w-hand', 'Blatt verschieben', 'Werkzeug', 'H', tool('hand'));
  C.add('w-text', 'Text setzen', 'Werkzeug', 'T', tool('text')); C.add('pipette', 'Farbe aufnehmen', 'Werkzeug', 'I', () => { app.tools.prevTool = app.prefs.tool === 'pipette' ? 'stift' : app.prefs.tool; app.set('tool', 'pipette'); }, { words: 'pipette' });
  C.add('w-bild', 'Bild einfügen', 'Einfügen', 'Mod+Shift+I', async () => { const f = await pickFile('image/*', true); for (const x of f) await app.insertImage(x); }, { words: 'foto' });
  C.add('w-ornament', 'Ornamente und Fraktale', 'Werkzeug', 'O', () => ui.toggle('ornament'), { words: 'symmetrie kaleidoskop spirograph' }); C.add('w-teller', 'Mischteller', 'Aquarell', 'M', () => ui.toggle('teller'), { words: 'farben mischen palette' });
  C.add('aquarell', 'Aquarellumgebung', 'Aquarell', 'Shift+A', () => { app.prefs.brush = 'aqua'; app.set('tool', 'stift'); app.set('brush', 'aqua'); if (S.doc.paper.k !== 'aquarell') S.setPaper({ k: 'aquarell', c: '#fdfbf5' }); ui.panel('teller'); }, { words: 'wasserfarbe malen' });
  C.add('pinsel', 'Stifte und Pinsel', 'Ansicht', 'Shift+P', () => ui.toggle('pinsel')); C.add('farbe', 'Farbe', 'Ansicht', 'C', () => ui.toggle('farbe')); C.add('glaette', 'Vektorstufe und Glätte', 'Ansicht', 'G', () => ui.toggle('glaette')); C.add('ebenen', 'Ebenen', 'Ansicht', 'L', () => ui.toggle('ebenen')); C.add('papier', 'Papier', 'Ansicht', null, () => ui.toggle('papier'), { words: 'kariert liniert hintergrund' });
  C.add('dicker', 'Stift dicker', 'Stift', ']', () => app.setSize(Math.min(300, Math.round(app.size * 1.15 * 10) / 10 + 0.1)), { repeat: true }); C.add('duenner', 'Stift dünner', 'Stift', '[', () => app.setSize(Math.max(0.5, Math.round((app.size / 1.15) * 10) / 10)), { repeat: true });
  C.add('glatter', 'Glätte erhöhen', 'Stift', 'Shift+ArrowUp', () => app.set('smooth', Math.min(1, app.prefs.smooth + 0.05)), { repeat: true }); C.add('rauer', 'Glätte verringern', 'Stift', 'Shift+ArrowDown', () => app.set('smooth', Math.max(0, app.prefs.smooth - 0.05)), { repeat: true });
  C.add('alles', 'Alles auswählen', 'Auswahl', 'Mod+A', () => { app.set('tool', 'auswahl'); S.select(S.layers.filter((l) => l.v && !l.lock).flatMap((l) => l.items.map((e) => e.id))); });
  C.add('nichts', 'Auswahl aufheben', 'Auswahl', 'Escape', () => { if (app.preview) app.preview.cancel(); else if (app.tools.mode) app.tools.cancel(); else if (S.sel.size) S.select([]); else if (ui.open) ui.close(); });
  C.add('kopieren', 'Kopieren', 'Bearbeiten', 'Mod+C', () => { app.copy(); app.toast('Kopiert.'); }, has); C.add('ausschneiden', 'Ausschneiden', 'Bearbeiten', 'Mod+X', () => { app.copy(); S.removeSel(); }, has);
  C.add('einfuegen', 'Einfügen', 'Bearbeiten', 'Mod+V', async (at) => {
    try { for (const it of await navigator.clipboard.read()) { const im = it.types.find((t) => t.startsWith('image/')); if (im) { await app.insertImage(await it.getType(im), at); return; } if (it.types.includes('text/plain')) { const t = await (await it.getType('text/plain')).text(); if (t.trim()) { app.pasteText(t, at); return; } } } } catch { /* kein Zugriff: interne Ablage */ }
    if (clip) app.pasteText(clip, at); else app.toast('Die Zwischenablage ist leer.');
  }, { native: (e) => (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'v' });
  C.add('duplizieren', 'Duplizieren', 'Bearbeiten', 'Mod+D', () => app.duplicate(), has); C.add('loeschen', 'Auswahl löschen', 'Bearbeiten', ['Delete', 'Backspace'], () => S.removeSel(), has);
  C.add('gruppieren', 'Gruppieren', 'Auswahl', 'Mod+G', () => S.group(), many); C.add('aufloesen', 'Gruppe auflösen', 'Auswahl', 'Mod+Shift+G', () => S.ungroup(), { when: () => S.selected().some((e) => e.t === 'g'), need: 'Dafür zuerst eine Gruppe auswählen.' });
  C.add('skalieren', 'Auf Prozent skalieren …', 'Auswahl', 'Mod+Shift+S', async () => { const t = await askText('Skalieren auf wie viel Prozent?', '200', 'Skalieren'); const k = parseFloat((t || '').replace(',', '.')) / 100; if (!t) return; if (!(k > 0.0001 && k < 10000)) { app.toast('Bitte eine Zahl größer als 0 eingeben.'); return; } const b = boxOfAll(S.selected()); S.transformSel(scaling(k, k, (b[0] + b[2]) / 2, (b[1] + b[3]) / 2), 'Skalieren'); }, has);
  C.add('spiegelnx', 'Waagerecht spiegeln', 'Auswahl', 'Shift+H', () => { const b = boxOfAll(S.selected()); S.transformSel(scaling(-1, 1, (b[0] + b[2]) / 2, 0), 'Spiegeln'); }, has); C.add('spiegelny', 'Senkrecht spiegeln', 'Auswahl', 'Shift+V', () => { const b = boxOfAll(S.selected()); S.transformSel(scaling(1, -1, 0, (b[1] + b[3]) / 2), 'Spiegeln'); }, has);
  C.add('vorn', 'Ganz nach vorn', 'Auswahl', 'Mod+Shift+ArrowUp', () => S.order('top'), has); C.add('hinten', 'Ganz nach hinten', 'Auswahl', 'Mod+Shift+ArrowDown', () => S.order('bottom'), has); C.add('hoeher', 'Eins nach vorn', 'Auswahl', 'Mod+ArrowUp', () => S.order('up'), has); C.add('tiefer', 'Eins nach hinten', 'Auswahl', 'Mod+ArrowDown', () => S.order('down'), has);
  for (const [k, n, x, y] of [['ArrowLeft', 'links', -1, 0], ['ArrowRight', 'rechts', 1, 0], ['ArrowUp', 'oben', 0, -1], ['ArrowDown', 'unten', 0, 1]]) C.add('schub-' + n, `Nach ${n} schieben`, 'Auswahl', k, () => { if (S.sel.size) S.transformSel(translate((x * 4) / v.cam.z, (y * 4) / v.cam.z), 'Schieben', 'schub'); else v.pan(-x * 60, -y * 60); }, { repeat: true });
  C.add('formen', 'Formen erkennen', 'Transkribieren', 'Shift+F', () => S.setProps('Formen erkennen', { l: 5 }, null, (e) => e.t === 's'), { ...has, words: 'kreis rechteck begradigen' }); C.add('transkribieren', 'Handschrift in Text', 'Transkribieren', 'Mod+Shift+H', () => D.transcribe(), { words: 'schrift erkennen ocr' });
  C.add('ebeneglaetten', 'Glätte auf Ebene anwenden', 'Transkribieren', null, () => { const id = S.layer.id, { level: l, smooth: g } = app.prefs; if (!S.edit('Ebene glätten', (e, L) => (L.id === id ? mapLeaves(e, (x) => (x.t === 's' ? { ...x, l, g } : x)) : e))) app.toast('Auf dieser Ebene sind keine Striche.'); });
  const image = () => { for (const e of S.sel.size ? S.selected() : S.layers.flatMap((l) => (l.v && !l.lock ? l.items : []))) for (const [x, m] of leaves(e)) if (x.t === 'i') return [x, m]; return null; };
  C.add('vektorisieren', 'Bild vektorisieren', 'Transkribieren', 'Mod+Shift+V', async () => { const i = image(); if (i) return D.traceDialog(...i); const [f] = await pickFile('image/*'); if (f) await D.traceDialog(await app.insertImage(f)); }, { words: 'trace nachzeichnen foto' });
  C.add('instriche', 'In Striche umwandeln', 'Transkribieren', null, () => S.editSel('In Striche umwandeln', toStrokes), has);
  for (const g of GENERATORS) C.add('gen-' + g.id, g.name + ' erzeugen', 'Ornament', g.id === 'spiro' ? 'Shift+S' : null, () => ui.startGen({ kind: g.id, ...defaults(g.id) }), { words: 'muster fraktal' });
  C.add('motiv', 'Auswahl als Fraktal-Motiv', 'Ornament', null, () => {
    let pts = null; for (const e of S.selected()) { for (const [l, m] of leaves(e)) if (l.t === 's' && l.p.length > 6) { pts = []; for (let i = 0; i < l.p.length; i += 3) pts.push(...apply(m, l.p[i], l.p[i + 1])); break; } if (pts) break; }
    if (!pts) { app.toast('Zuerst einen gezeichneten Strich auswählen.'); return; }
    const n = pts.length, L = Math.hypot(pts[n - 2] - pts[0], pts[n - 1] - pts[1]); let ext = 0; for (let i = 0; i < n; i += 2) ext = Math.max(ext, Math.hypot(pts[i] - pts[0], pts[i + 1] - pts[1]));
    if (L < ext * 0.15) { app.toast('Anfang und Ende des Strichs liegen zu nah beieinander. Zeichne das Motiv von links nach rechts.'); return; }
    let t = ext * 0.03, r = rdp(pts, t); while (r.length > 24) r = rdp(pts, (t *= 1.4)); const dx = (pts[n - 2] - pts[0]) / L, dy = (pts[n - 1] - pts[1]) / L, motiv = []; for (let i = 0; i < r.length; i += 2) { const x = (r[i] - pts[0]) / L, y = (r[i + 1] - pts[1]) / L; motiv.push(x * dx + y * dy, -x * dy + y * dx); }
    motiv[0] = motiv[1] = 0; motiv[motiv.length - 2] = 1; motiv[motiv.length - 1] = 0; ui.startGen({ kind: 'motiv', ...defaults('motiv'), motiv });
  }, { words: 'koch generator eigenes' });
  C.add('ebeneneu', 'Neue Ebene', 'Ebenen', 'Mod+Shift+L', () => S.addLayer()); C.add('ebenedoppelt', 'Ebene duplizieren', 'Ebenen', null, () => S.duplicateLayer(S.layer.id)); C.add('ebeneweg', 'Ebene löschen', 'Ebenen', null, () => { if (!S.removeLayer(S.layer.id)) app.toast('Die letzte Ebene bleibt.'); }); C.add('ebenevereinen', 'Ebene nach unten vereinen', 'Ebenen', null, () => { if (!S.mergeDown(S.layer.id)) app.toast('Darunter ist keine freie Ebene.'); });
  const mv = (d) => () => S.moveLayer(S.layer.id, S.layers.indexOf(S.layer) + d); C.add('ebenehoch', 'Ebene nach oben', 'Ebenen', 'Alt+ArrowUp', mv(1)); C.add('ebenerunter', 'Ebene nach unten', 'Ebenen', 'Alt+ArrowDown', mv(-1)); C.add('ebenesicht', 'Ebene ein- oder ausblenden', 'Ebenen', 'Alt+H', () => S.patchLayer(S.layer.id, { v: !S.layer.v })); C.add('aufebene', 'Auswahl auf aktive Ebene', 'Ebenen', null, () => { if (!S.moveToLayer(S.layer.id)) app.toast('Die aktive Ebene ist gesperrt.'); }, has);
  C.add('zoomrein', 'Vergrößern', 'Ansicht', ['Mod++', '+'], () => v.zoomAt(1.4), { repeat: true }); C.add('zoomraus', 'Verkleinern', 'Ansicht', ['Mod+-', '-'], () => v.zoomAt(1 / 1.4), { repeat: true }); C.add('zoom100', 'Zoom 100 %', 'Ansicht', ['Mod+0', '0'], () => v.setCam({ z: 1 })); C.add('zoomalles', 'Alles zeigen', 'Ansicht', '1', () => v.fit(docBox(S.layers))); C.add('zoomauswahl', 'Auswahl zeigen', 'Ansicht', '2', () => v.fit(boxOfAll(S.selected())), has);
  C.add('zen', 'Oberfläche ausblenden', 'Ansicht', 'Tab', () => document.body.classList.toggle('zen'), { words: 'vollbild zen' }); C.add('vollbild', 'Vollbild', 'Ansicht', 'F', () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()), { when: () => !!document.documentElement.requestFullscreen, need: 'Dieser Browser erlaubt kein Vollbild.' });
  C.add('neu', 'Neues Gekrakel', 'Datei', 'Mod+Alt+N', () => app.newDoc()); C.add('galerie', 'Alle Scribbles', 'Datei', 'Mod+Shift+O', () => D.gallery()); C.add('umbenennen', 'Umbenennen', 'Datei', 'F2', async () => { const n = await askText('Scribble umbenennen', S.doc.name); if (n?.trim()) { S.doc.name = n.trim(); S.touch(); ui.syncHead(); later(); } });
  C.add('oeffnen', 'Datei öffnen …', 'Datei', 'Mod+O', async () => { const f = await pickFile('', true); if (f.length) await app.openFiles(f); }, { words: 'import krakelo laden' });
  C.add('speichern', 'Als .krakelo speichern', 'Datei', 'Mod+S', async () => { await app.saveNow(); const f = await makeFile(app, 'krakelo'); if (window.showSaveFilePicker) { try { const q = await showSaveFilePicker({ suggestedName: f.name, types: [{ description: 'Krakelo-Datei', accept: { 'application/x-krakelo+json': ['.krakelo'] } }] }), w = await q.createWritable(); await w.write(f); await w.close(); app.toast('Gespeichert.'); return; } catch (e) { if (e.name === 'AbortError') return; } } download(f); }, { words: 'export json sichern' });
  C.add('exportpng', 'Als PNG exportieren', 'Datei', null, async () => download(await makeFile(app, 'png'))); C.add('exportsvg', 'Als SVG exportieren', 'Datei', null, async () => download(await makeFile(app, 'svg'))); C.add('teilen', 'Teilen', 'Datei', 'Mod+E', () => D.share(), { words: 'export senden' }); C.add('sicherung', 'Alle Scribbles sichern', 'Datei', null, () => D.backup());
  C.add('einstellungen', 'Einstellungen', 'Allgemein', 'Mod+,', () => D.settings(), { words: 'tastenkürzel shortcuts' }); C.add('fehlerbericht', 'Fehler melden', 'Allgemein', 'Mod+Shift+B', () => D.bugReport(), { words: 'bug debug video' });
  C.add('update', 'Nach Updates suchen', 'Allgemein', null, async () => { const s = await app.updater.check(); if (s !== 'bereit') app.toast(D.updateText(s) || 'Fertig.'); });
  C.add('installieren', 'Krakelo installieren', 'Allgemein', null, async () => { if (install) { install.prompt(); install = null; } else await ask('Krakelo installieren', /iP(hone|ad|od)|Mac.*Safari(?!.*Chrome)/.test(navigator.userAgent) && !/Chrome/.test(navigator.userAgent) ? 'Tippe in Safari auf „Teilen“ und dann auf „Zum Home-Bildschirm“ (iPhone, iPad) oder „Zum Dock hinzufügen“ (Mac).' : 'Öffne das Menü deines Browsers und wähle „App installieren“ oder „Zum Startbildschirm hinzufügen“.', 'Verstanden'); }, { when: () => !matchMedia('(display-mode: standalone)').matches, need: 'Krakelo ist schon installiert.' });
}
let install = null; addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); install = e; });

// ---------- Start ----------
async function boot() {
  theme(); matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { theme(); ui.dock(); });
  app.store = new Store(newDoc()); const S = app.store; app.view = new View(document.getElementById('blatt'), app); app.debug = new DebugRec(app); app.updater = new Updater(); app.tools = new Tools(app); commands(); ui.init();
  if (['pipette', 'symmetrie'].includes(app.prefs.tool)) app.set('tool', 'stift'); app.tools.updateCursor();
  S.addEventListener('change', ({ detail: d }) => { if (d.added) app.view.append(d.added); else if (!app.quiet) app.view.redraw(); app.debug.add('änderung', d.label); later(); });
  S.addEventListener('layers', () => app.view.redraw()); S.addEventListener('select', () => app.view.request()); app.view.addEventListener('cam', later);
  app.addEventListener('pref', ({ detail: k }) => { if (k === 'theme') { theme(); ui.dock(); } if (k === 'debug') app.prefs.debug ? app.debug.start() : app.debug.stop(); if (k === 'tool') { app.debug.add('werkzeug', app.prefs.tool); if (app.prefs.tool !== 'auswahl' && S.sel.size) S.select([]); } });
  app.addEventListener('text', (e) => D.textDialog(e.detail.world));
  app.addEventListener('editel', (e) => { const el = e.detail; if (el.t === 't') D.textDialog(null, el); else if (el.t === 'f') ui.startGen(null, el); });
  app.addEventListener('menu', (e) => { const { x, y } = e.detail, t = app.tools, v = app.view; if (app.prefs.tool === 'auswahl' && !S.sel.size) { const q = t.topHit(x - v.left, y - v.top, 6); if (q) S.select([q.id]); } ui.contextMenu(x, y); });
  app.addEventListener('pen', () => { if (app.prefs.finger === 'auto') app.toast('Stift erkannt: Finger verschieben jetzt das Blatt.'); });
  addEventListener('keydown', (e) => { if (e.key === ' ' && !e.repeat && !document.querySelector('dialog[open]') && !e.target.closest?.('button,input,textarea')) { app.tools.space = true; app.tools.updateCursor(); } app.cmd.onKey(e); });
  addEventListener('keyup', (e) => { if (e.key === ' ') { app.tools.space = false; app.tools.updateCursor(); } }); addEventListener('blur', () => { app.tools.space = false; });
  addEventListener('paste', async (e) => { if (e.target.closest?.('input,textarea') || document.querySelector('dialog[open]')) return; const f = [...(e.clipboardData?.files || [])], t = e.clipboardData?.getData('text/plain'); if (!f.length && !t && !clip) return; e.preventDefault(); try { if (f.length) await app.openFiles(f); else app.pasteText(t || clip); } catch (x) { app.cmd.fail(x); } });
  const drag = (on) => document.body.classList.toggle('drop', on); addEventListener('dragover', (e) => { if ([...(e.dataTransfer?.types || [])].includes('Files')) { e.preventDefault(); drag(true); } }); addEventListener('dragleave', (e) => { if (!e.relatedTarget) drag(false); }); addEventListener('drop', (e) => { drag(false); if (!e.dataTransfer?.files.length) return; e.preventDefault(); app.openFiles([...e.dataTransfer.files]).catch((x) => app.cmd.fail(x)); });
  const leave = () => { if (document.hidden) { app.flush(); app.saveNow(); } }; document.addEventListener('visibilitychange', leave); addEventListener('pagehide', () => { app.flush(); app.saveNow(); });
  if (channel) channel.onmessage = ({ data }) => { if (data.saved === S.doc.id && data.tab !== tab) app.toast('Dieses Scribble wurde in einem anderen Fenster geändert.', ['Neu laden', async () => { const j = await (await storage()).get(S.doc.id); const [d] = parse(j); d.saved = true; show(d); }]); };
  app.updater.addEventListener('state', () => { if (app.updater.state === 'bereit' && !app.asked) { app.asked = true; app.toast('Eine neue Version von Krakelo ist bereit.', ['Aktualisieren', () => app.applyUpdate(), true]); } });

  // Zuletzt geöffnetes Scribble, danach Dateien aus Link, Teilenmenü oder Dateiverknüpfung
  const q = new URLSearchParams(location.search), link = location.hash.includes('k=') ? location.hash : null; let greet = false;
  try { const st = await storage(), id = app.prefs.lastDoc, j = id && !q.has('neu') && (await st.get(id)); if (j) { const [d] = parse(j); d.saved = true; show(d); } else greet = !(await st.list()).length && !link; } catch (e) { app.cmd.fail(e); }
  if (q.has('neu')) S.doc.name = 'Gekrakel ' + new Date().toLocaleDateString('de', { day: 'numeric', month: 'long' });
  if (link || location.search) history.replaceState(null, '', location.pathname);
  try { if (link) await app.importDocs(await fromLink(link) || []); } catch (e) { app.cmd.fail(new Error('Der Link konnte nicht gelesen werden. ' + (e.message || ''))); }
  if (q.has('geteilt')) try { const c = await caches.open('krakelo-geteilt'), f = []; for (const r of await c.keys()) { const x = await c.match(r); f.push(new File([await x.blob()], decodeURIComponent(x.headers.get('X-Name') || 'datei'), { type: x.headers.get('Content-Type') })); await c.delete(r); } await app.openFiles(f); } catch (e) { app.cmd.fail(e); }
  window.launchQueue?.setConsumer(async (p) => { if (!p.files?.length) return; try { await app.openFiles(await Promise.all(p.files.map((x) => x.getFile()))); } catch (e) { app.cmd.fail(e); } });
  addEventListener('hashchange', async () => { if (!location.hash.includes('k=')) return; const x = location.hash; history.replaceState(null, '', location.pathname); try { await app.importDocs(await fromLink(x)); } catch (e) { app.cmd.fail(e); } });
  if (greet) app.toast('Einfach loskritzeln. Zwei Finger oder Mausrad zoomen.');
  app.debug.add('start', VERSION); if (app.prefs.debug) app.debug.start(); navigator.storage?.persist?.().catch(() => {}); app.updater.init(); document.documentElement.dataset.bereit = '1';
}
if (VERSION === 'dev') window.krakelo = app;
boot();
