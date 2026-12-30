// Einstieg: verbindet Zustand, Ansicht, Eingabe, Oberfläche und Befehle.
import { app } from './app.js';
import { h, ask, askText } from './dom.js';
import { Store, newDoc, reId, leaves, mapLeaves } from './model.js';
import { View, renderTo, renderRuhig, docBox } from './view.js';
import { Tools } from './tools.js';
import { Commands } from './commands.js';
import { ui } from './ui.js';
import * as D from './dialogs.js';
import { DebugRec } from './debugrec.js';
import { Updater } from './update.js';
import { storage, channel } from './storage.js';
import { parse, stringify, fromLink, bilderIn } from './format.js';
import { ablegen } from './verlauf.js';
import * as standbild from './standbild.js';
import { kannThreads, beiArbeit, arbeit } from './werk.js';
import { vorbereiten } from './acryl.js';
import { makeFile, download } from './export.js';
import { boxOfAll, subsOf } from './scene.js';
import { mul, translate, scaling, grow, isEmpty, uid, apply } from './geom.js';
import { rdp } from './vectorize.js';
import { GENERATORS, defaults } from './generators.js';
import { VERSION } from './version.js';
import { faerbe } from './fuellen.js';
import { radIn } from './radzeug.js';
import { FORMEN } from './form.js';
import { messbar } from './mass.js';

// ---------- Meldungen ----------
app.toast = (text, action) => {
  const box = document.getElementById('toasts'), t = h('div', { class: 'toast' }, h('span', {}, text), action && h('button', { type: 'button', onclick: () => { t.remove(); action[1](); } }, action[0]));
  // Oberste Ebene, damit Meldungen auch über offenen Dialogen stehen
  if (box.showPopover) { box.popover = 'manual'; try { if (box.matches(':popover-open')) box.hidePopover(); box.showPopover(); } catch { /* egal */ } }
  while (box.children.length > 2) box.firstChild.remove(); box.append(t); if (!action?.[2]) setTimeout(() => t.remove(), action ? 8000 : 3600); return t;
};
const theme = () => { const t = app.prefs.theme, d = t === 'dark' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches); document.documentElement.dataset.theme = d ? 'dark' : 'light'; document.querySelector('meta[name=theme-color]').content = d ? '#131725' : '#e9edf5'; };

// ---------- Ladestatus ----------
// Erscheint erst, wenn das Rechnen spürbar dauert, und läuft nie rückwärts
beiArbeit(() => {
  if (app.ladestatus) return; let weit = 0, ab = 0, aus = 0; const bar = h('progress', { max: '1', 'aria-label': 'Fortschritt' }), text = h('span'), box = h('div', { id: 'arbeit', hidden: true }, text, bar); (document.getElementById('ui') || document.body).append(box);
  const t = (app.ladestatus = setInterval(() => {
    const a = arbeit(), jetzt = performance.now(); if (!a) { aus ||= jetzt; if (jetzt - aus > 450) { clearInterval(t); app.ladestatus = null; box.remove(); } else if (weit) { bar.value = 1; } return; }
    aus = 0; if (a.ab !== ab) { ab = a.ab; weit = 0; bar.removeAttribute('value'); } if (a.anteil > 0) { weit = Math.max(weit, Math.min(0.99, a.anteil)); bar.value = weit; } if (jetzt - a.ab < 500) return; box.hidden = false;
    text.textContent = `${a.von.length > 1 ? 'Farben werden' : a.von[0] === 'acryl' ? 'Acryl wird' : 'Aquarell wird'} gerechnet${weit ? ` · ${Math.round(weit * 100)} %` : ' …'}`;
  }, 120));
});

// ---------- Speichern und Laden ----------
// doc.saved: liegt in der Ablage · doc.rev: Stand dort · doc.stand: Änderungszeit des zuletzt gespeicherten Inhalts
let timer, since = 0, saving = Promise.resolve(), switching = Promise.resolve();
const tab = uid(), S = () => app.store;
/** Bilder eines Dokuments laden, unabhängig davon, welches gerade offen ist */
const pictures = async (doc) => {
  const m = new Map();
  await Promise.all([...bilderIn(doc.layers)].filter((id) => doc.assets[id]).map(async (id) => { const a = doc.assets[id], c = app.assets.get(id); if (c?.width) { m.set(id, c); return; } const im = new Image(); im.src = a.src; try { await im.decode(); m.set(id, im); } catch { /* unlesbar: bleibt leer */ } }));
  return (id) => m.get(id) || null;
};
/** ruhig: in Häppchen, und undefined, falls derweil gezeichnet wird */
const thumb = async (doc, ruhig) => {
  try {
    const pics = await pictures(doc); let b = docBox(doc.layers); if (isEmpty(b)) return null; b = grow(b, Math.max(b[2] - b[0], b[3] - b[1]) * 0.05);
    // Auf 4:3 bringen, damit die Vorschau in der Galerie nichts abschneidet
    const w = b[2] - b[0], q = b[3] - b[1], W = Math.max(w, (q * 4) / 3), H = (W * 3) / 4; b = [b[0] - (W - w) / 2, b[1] - (H - q) / 2, b[2] + (W - w) / 2, b[3] + (H - q) / 2];
    const wie = [doc.layers, doc.paper, b, 400 / W, pics, { eilig: true }], c = ruhig ? await renderRuhig(() => !app.tools.beschaeftigt(), ...wie) : renderTo(...wie); return c ? c.toDataURL('image/jpeg', 0.8) : undefined;
  } catch (e) { app.debug.add('FEHLER', 'Vorschau: ' + e); return null; } // Ohne Vorschau speichern ist besser als gar nicht
};
const metaOf = (doc, t) => ({ id: doc.id, name: doc.name, created: doc.created, modified: doc.modified, thumb: t });
/** Leere, nie benutzte Blätter werden nicht abgelegt */
const unsaved = () => (S().dirty || S().doc.altesBild) && (S().doc.saved || S().doc.keep || S().doc.layers.some((l) => l.items.length));
/** nebenbei: Das Speichern war nicht verlangt und darf keinen Strich stören. Ist trotzdem keine Zeit mehr, bleibt erst einmal das alte Vorschaubild */
const save = async (nebenbei) => {
  clearTimeout(timer); const doc = S().doc; if (!unsaved()) { since = 0; return true; }
  const V = S().verlauf, seit = since, eilt = nebenbei && app.tools.beschaeftigt(); since = 0; S().dirty = false;
  try {
    const st = await storage();
    if (eilt) doc.altesBild = true;
    else if (doc.modified !== doc.stand || !doc.thumb || doc.altesBild) { const t = await thumb(doc, nebenbei); if (t === undefined) { if (S().doc === doc) { S().dirty = true; since = seit; later(); return true; } } else { doc.thumb = t; doc.altesBild = false; } }
    // Ab hier ohne Unterbrechung: Inhalt, Zeit und Name gehören zusammen
    const at = doc.modified, view = doc.saved && at === doc.stand, put = async (o, alles) => {
      const leg = async () => { const verlauf = V.offen(alles), rev = await st.put(metaOf(doc, doc.thumb), stringify([doc], { bilder: !V.aus }), { ...o, verlauf }); verlauf.fertig(); return rev; };
      // Kein Platz mehr: lieber die Zeichnung ohne Verlauf sichern als gar nicht
      try { return await leg(); } catch (e) { if (e.name !== 'QuotaExceededError' || V.aus) throw e; V.aus = true; const rev = await leg(); app.toast('Der Speicherplatz ist voll. Die Zeichnung ist gesichert, aber Rückgängig gilt nur noch, bis du sie schließt.'); return rev; }
    };
    try { doc.rev = await put({ base: doc.rev ?? null, ...(view ? { rev: doc.rev } : {}) }); }
    catch (e) {
      if (e.name !== 'Konflikt') throw e;
      if (view) { refresh(); return true; } // Nur der Bildausschnitt ist anders: die neuere Fassung bleibt unberührt
      if (e.weg) doc.rev = await put({}, true); // anderswo gelöscht, hier weitergezeichnet
      else { doc.id = uid(); doc.name = `${doc.name.slice(0, 100)} (2. Fenster)`; doc.rev = await put({}, true); ui.syncHead(); app.toast('Dieses Scribble wurde auch in einem anderen Fenster geändert. Deine Fassung liegt jetzt als eigene Kopie vor.'); }
    }
    doc.saved = true; doc.stand = at; app.prefs.lastDoc = doc.id; app.save(); try { if (JSON.parse(localStorage.getItem(NOT))?.id === doc.id) localStorage.removeItem(NOT); } catch { /* egal */ } if (!view) channel?.postMessage({ saved: doc.id, tab }); standbild.merke(app); if (doc.altesBild && S().doc === doc) later();
    return true;
  } catch (e) { if (S().doc === doc) S().dirty = true; app.debug.add('FEHLER', 'Speichern: ' + e); app.toast('Speichern fehlgeschlagen. Sichere das Scribble als Datei.', ['Sichern', () => app.cmd.run('speichern')]); return false; }
};
// Beim Verlassen der Seite bricht der Browser laufendes Speichern ab. Offenes kommt deshalb sofort in den localStorage und beim nächsten Start zurück
const NOT = 'krakelo.notfall', notfall = () => { const d = S().doc; if (d.modified === d.stand || !(d.saved || d.keep || d.layers.some((l) => l.items.length))) return; const V = S().verlauf, n = { id: d.id, rev: d.rev ?? null }; let v; try { v = V.offen(false, true); } catch { /* dann ohne */ }
  // Zu groß? Dann ohne die neuen Schritte, sonst bleibt es beim gewöhnlichen Speichern
  for (const o of [v && !V.aus && { v }, {}]) if (o) try { localStorage.setItem(NOT, JSON.stringify({ ...n, json: stringify([d], { bilder: !V.aus }), ...o })); return; } catch { /* weiter */ } };
const gerettet = async () => {
  let n; try { n = JSON.parse(localStorage.getItem(NOT)); } catch { /* unlesbar */ } if (!n) return null; const [d] = parse(n.json), alt = await load(n.id).catch(() => null);
  if (alt && alt.modified >= d.modified) { localStorage.removeItem(NOT); return null; } 
  const v = n.v, da = alt?.verlauf?.s || [], s = da.slice(0, v?.n); if (v) for (const [i, j] of v.neu) s[i] = j;
  // Die Schritte seit dem letzten Speichern liegen bei. Fehlen sie, wird daraus ein einziger
  if (v && (alt ? alt.rev === n.rev : n.rev === null) && s.length === v.n && !s.includes(undefined)) d.verlauf = { pos: v.pos, s, fest: Math.min(da.length, v.n, ...v.neu.map(([i]) => i)) };
  else if (alt) { const T = new Store(alt); T.commit('Wiederhergestellt', { layers: d.layers, paper: d.paper }); d.assets = { ...alt.assets, ...d.assets }; d.verlauf = T.verlauf.mit(); }
  return Object.assign(d, { id: n.id, keep: true, ...(alt && { saved: true, rev: n.rev, stand: alt.modified }) });
};
/** Legt das offene Scribble ab; false, wenn das nicht gelang */
app.saveNow = () => (saving = saving.then(() => save()));
// Kurz nach der letzten Änderung, bei stetigem Zeichnen spätestens nach zehn Sekunden
const later = () => {
  since ||= Date.now(); clearTimeout(timer);
  timer = setTimeout(() => { if (app.tools.beschaeftigt() && Date.now() < since + 10000) later(); else saving = saving.then(() => save(true)); }, Math.max(0, Math.min(1200, since + 10000 - Date.now())));
};
/** Wartet einen laufenden Strich ab und speichert, bis nichts mehr offen ist. Danach darf ohne weiteres await gewechselt werden. */
const settled = async () => {
  for (;;) {
    while (app.tools.mode) await new Promise((r) => setTimeout(r, 30));
    if (!unsaved()) return; if (!(await app.saveNow())) throw new Error('Das Scribble bleibt offen, weil es sich nicht speichern ließ.');
  }
};
/** Wechsel nacheinander ausführen, damit der letzte Klick gewinnt */
const queue = (f) => { const p = switching.then(f); switching = p.catch(() => {}); return p; };
const show = (doc) => { app.preview?.cancel(); app.assets.clear(); app.store.load(doc); app.view.cam = { ...doc.cam }; app.view.live = null; app.view.hidden = null; app.view.redraw(); ui.syncZoom(); };
const load = async (id) => { const r = await (await storage()).load(id); if (!r) return null; const [d] = parse(r.json); return Object.assign(d, { id, saved: true, rev: r.rev, stand: d.modified, verlauf: r.verlauf }); };
/** Übernimmt eine neuere Fassung aus einem anderen Fenster, solange hier nichts Eigenes offen ist */
const refresh = () => queue(async () => {
  const doc = S().doc; if (!doc.saved) return; const d = await load(doc.id).catch(() => null);
  if (!d || d.rev === doc.rev || S().doc !== doc || doc.modified !== doc.stand || app.tools.mode || app.preview || document.querySelector('dialog[open]')) return;
  d.cam = { ...app.view.cam }; show(d);
});
const blank = () => { const d = newDoc('Gekrakel ' + new Date().toLocaleDateString('de', { day: 'numeric', month: 'long' })); d.paper = { ...app.store.doc.paper }; return d; };
app.newDoc = () => queue(async () => { await settled(); show(blank()); });
app.openId = (id) => queue(async () => { if (id === S().doc.id) return; const d = await load(id); if (!d) throw new Error('Dieses Scribble wurde nicht gefunden.'); await settled(); show(d); app.prefs.lastDoc = id; app.save(); });
/** Löscht ein Scribble; ist es gerade offen, folgt ein leeres Blatt */
app.deleteId = (id) => queue(async () => {
  try { if (JSON.parse(localStorage.getItem(NOT))?.id === id) localStorage.removeItem(NOT); } catch { /* egal */ }
  const st = await storage(); if (id !== S().doc.id) { await st.del(id); standbild.vergiss(); return; }
  clearTimeout(timer); S().dirty = false; await saving; await st.del(id); standbild.vergiss(); show(blank());
});
app.renameDoc = (n) => { S().doc.name = n; S().doc.keep = true; S().touch(); ui.syncHead(); later(); };
/** Öffnet importierte Dokumente als eigene Kopien, wenn die ID schon vergeben ist */
app.importDocs = (docs) => queue(async () => {
  if (!docs?.length) throw new Error('Die Datei enthält keine Scribbles.');
  const st = await storage(), have = new Set((await st.list()).map((m) => m.id));
  for (const d of docs) { if (have.has(d.id) || d.id === S().doc.id) d.id = uid(); have.add(d.id); }
  for (const d of docs.slice(1)) await ablegen(st, metaOf(d, await thumb(d)), d);
  await settled(); show(docs[0]); docs[0].keep = true; S().dirty = true; await app.saveNow(); app.toast(docs.length > 1 ? `${docs.length} Scribbles importiert.` : `„${docs[0].name}“ geöffnet.`);
});
/** Öffnet Dateien der Reihe nach; eine unlesbare hält die übrigen nicht auf */
app.openFiles = async (files, at) => {
  let bad = null, n = 0; const next = () => { const o = (24 * n++) / app.view.cam.z; return at ? [at[0] + o, at[1] + o] : [app.view.cam.x + o, app.view.cam.y + o]; };
  for (const f of files) try {
    if (f.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|svg|avif|heic)$/i.test(f.name)) { await app.insertImage(f, next()); continue; }
    if (f.size > 3e8) throw new Error('Die Datei ist zu groß.'); const t = await f.text();
    // Einfache Textdateien (auch aus dem Teilenmenü) werden zu Text auf dem Blatt
    if (/^text\/plain/.test(f.type) && !/\.krakelo(\.txt)?$/i.test(f.name) && !/^\s*\{/.test(t)) { if (t.trim()) app.pasteText(t, at && next()); } else await app.importDocs(parse(t));
  } catch (e) { bad ||= files.length > 1 ? new Error(`${f.name}: ${e.message}`) : e; }
  if (bad) throw bad;
};
const pickFile = (accept, multiple) => new Promise((ok) => { const i = h('input', { type: 'file', accept, multiple, style: 'display:none' }); i.addEventListener('change', () => { ok([...i.files]); i.remove(); }); i.addEventListener('cancel', () => { ok([]); i.remove(); }); document.body.append(i); i.click(); });

// ---------- Bilder ----------
/** Kann auf der aktiven Ebene etwas eingefügt werden? Sagt sonst, warum nicht. */
app.canAdd = () => { const l = app.store.layer; if (!l.lock && l.v) return true; app.toast(l.lock ? 'Die aktive Ebene ist gesperrt.' : 'Die aktive Ebene ist ausgeblendet.'); return false; };
app.insertImage = async (blob, at) => {
  if (!app.canAdd()) return null;
  const url = URL.createObjectURL(blob), im = new Image(); im.src = url;
  try { await im.decode(); } catch { URL.revokeObjectURL(url); throw new Error('Dieses Bildformat kann der Browser nicht lesen.'); }
  const iw = im.naturalWidth || 800, ih = im.naturalHeight || 800, k = Math.min(1, 2400 / Math.max(iw, ih)), c = h('canvas', { width: Math.max(1, Math.round(iw * k)), height: Math.max(1, Math.round(ih * k)) }), x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
  const px = x.getImageData(0, 0, c.width, c.height).data; let alpha = false; for (let i = 3; i < px.length; i += 4) if (px[i] < 250) { alpha = true; break; }
  // Logos und Zeichnungen verlustfrei lassen, wenn das nicht viel größer ist; nur Fotos werden JPEG
  const jpg = alpha ? null : c.toDataURL('image/jpeg', 0.9), png = alpha || blob.type !== 'image/jpeg' ? c.toDataURL('image/png') : null, src = png && (!jpg || png.length < Math.max(4e5, jpg.length * 1.5)) ? png : jpg;
  const id = uid(), v = app.view, z = v.cam.z, s = Math.min((v.W * 0.7) / c.width, (v.H * 0.6) / c.height, 1.5) / z, [wx, wy] = at || [v.cam.x, v.cam.y];
  // Erst fertig laden, dann ohne Unterbrechung einfügen: das Scribble kann inzwischen gewechselt haben
  const pic = new Image(); pic.src = src; await pic.decode(); if (!app.canAdd()) return null;
  app.assets.set(id, pic); app.store.doc.assets[id] = { src, w: c.width, h: c.height };
  const el = { id: uid(), t: 'i', a: id, w: c.width, h: c.height, m: [s, 0, 0, s, wx - (c.width * s) / 2, wy - (c.height * s) / 2] };
  app.store.add([el], 'Bild einfügen'); app.set('tool', 'auswahl'); app.store.select([el.id]); app.toast('Bild eingefügt.', ['Vektorisieren', () => app.cmd.run('vektorisieren')]); return el;
};

// ---------- Zwischenablage ----------
let clip = null, pasted = null, times = 0;
const CLIP = '{"format":"krakelo"';
app.copy = (cut) => { const s = app.store; clip = stringify([{ ...s.doc, name: 'Zwischenablage', layers: [{ ...s.layer, items: s.selected() }] }]); [pasted, times] = cut ? [clip, -1] : [null, 0]; navigator.clipboard?.writeText(clip).catch(() => {}); };
app.pasteText = (t, at) => {
  if (!app.canAdd()) return; const s = app.store, v = app.view, z = v.cam.z;
  if (!t.startsWith(CLIP)) { const el = { id: uid(), t: 't', m: [1 / z, 0, 0, 1 / z, ...(at || [v.cam.x - 150 / z, v.cam.y])], tx: t.replace(/\r\n?/g, '\n').replace(/\s+$/, '').slice(0, 20000), c: app.prefs.color, s: 24, f: 'hand' }; s.add([el], 'Text einfügen'); app.set('tool', 'auswahl'); s.select([el.id]); return; }
  const [d] = parse(t), names = {}; let els = d.layers.flatMap((l) => l.items).map(reId); if (!els.length) return;
  // Gleiche Bild-ID mit anderem Inhalt darf das vorhandene Bild nicht ersetzen
  for (const [k, a] of Object.entries(d.assets)) { const old = s.doc.assets[k], n = old && old.src !== a.src ? uid() : k; names[k] = n; s.doc.assets[n] = a; }
  const bilder = (e) => mapLeaves(e, (x) => (x.t === 'i' && names[x.a] !== x.a ? { ...x, a: names[x.a] } : x.fu?.c ? { ...x, fu: { ...x.fu, c: x.fu.c.map(bilder) } } : x)); els = els.map(bilder);
  const b = boxOfAll(els), cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2, [sx, sy] = v.toScreen(cx, cy), size = Math.max(b[2] - b[0], b[3] - b[1]) * z;
  // Liegt das Original im Blick, leicht versetzt einfügen (mehrfach: als Treppe), sonst mittig
  times = pasted === t ? times + 1 : 1; pasted = t; const o = (22 * times) / z, o1 = o - 22 / z;
  const visible = sx > 0 && sy > 0 && sx < v.W && sy < v.H && size > 8 && size < v.W * 4; let M = at ? translate(at[0] - cx, at[1] - cy) : visible ? translate(o, o) : translate(v.cam.x - cx + o1, v.cam.y - cy + o1);
  if (!at && !visible && (size < 8 || size > v.W * 4)) { const k = Math.min(v.W, v.H) / 2 / size; M = mul(M, scaling(k, k, cx, cy)); }
  els = els.map((e) => ({ ...e, m: mul(M, e.m) })); s.add(els, 'Einfügen'); app.set('tool', 'auswahl'); s.select(els.map((e) => e.id));
};
app.duplicate = (M) => {
  const S = app.store, o = 22 / app.view.cam.z; M ||= translate(o, o); const ids = [], src = new Set(S.sel);
  const layers = S.layers.map((l) => (l.lock || !l.v ? l : { ...l, items: l.items.concat(l.items.filter((e) => src.has(e.id)).map((e) => { const n = reId({ ...e, m: mul(M, e.m) }); ids.push(n.id); return n; })) })); S.commit('Duplizieren', { layers }); S.select(ids);
};
/** Zeigt Bemaßungen an den Elementen ids oder nimmt sie weg. In Gruppen gilt das für die Formen darin, sonst für das Element selbst */
app.bemasse = (ids, an) => { const g = app.tools.schrift(); app.store.edit(an ? 'Bemaßung' : 'Bemaßung ausblenden', (e) => (!ids.has(e.id) ? e : mapLeaves(e, (x) => { if (!an) { if (!x.bm) return x; const { bm, ...r } = x; return r; } return x.bm || (e.t === 'g' && !messbar(x)) ? x : { ...x, bm: g }; }))); };
app.recolor = (c, key) => app.store.editSel('Farbe', (e) => faerbe(e, c), key);
/** Neu laden erst, wenn alles gespeichert ist. Beim Scheitern bietet save() schon „Sichern“ an. */
app.applyUpdate = async () => { try { await settled(); } catch { app.toast('Die neue Version wird erst geladen, wenn das Scribble gespeichert ist.'); return; } app.flush(); app.updater.apply(); };
let neu = null;
const updateDa = () => { neu?.remove(); neu = app.toast('Eine neue Version von Krakelo ist bereit.', ['Aktualisieren', () => app.applyUpdate(), true]); };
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
  const tool = (t) => () => { if (app.preview) app.preview.cancel(); if ((['ornament', 'teller'].includes(ui.open) && t !== 'stift') || (ui.open === 'fuellen' && t !== 'auswahl')) ui.close(); app.set('tool', t); };
  C.add('palette', 'Befehlspalette', 'Allgemein', ['Mod+K', 'Mod+Shift+P'], () => C.palette(), { hidden: true });
  C.add('undo', 'Rückgängig', 'Bearbeiten', 'Mod+Z', () => { if (app.preview) { app.preview.undo(); return; } const l = S.undo(); if (l === null) app.toast('Nichts mehr rückgängig zu machen.'); }, { repeat: true });
  C.add('verlauf', 'Verlauf', 'Ansicht', 'U', () => ui.toggle('verlauf'), { words: 'historie schritte zurückgehen rückgängig zeitleiste undo' });
  C.add('verlaufweg', 'Verlauf löschen', 'Bearbeiten', null, async () => { const n = S.verlauf.zahl; if (!n) { app.toast('Es gibt noch keinen Verlauf.'); return; } if (!(await ask('Verlauf löschen?', `${n === 1 ? 'Ein Schritt wird' : `${n.toLocaleString('de')} Schritte werden`} endgültig vergessen. Das Bild bleibt, wie es ist, lässt sich aber nicht mehr zurücknehmen.`, 'Löschen', true))) return; S.ohneVerlauf(); await app.saveNow(); app.toast('Der Verlauf ist gelöscht.'); }, { words: 'rückgängig schritte historie undo vergessen speicherplatz' });
  C.add('redo', 'Wiederholen', 'Bearbeiten', ['Mod+Shift+Z', 'Mod+Y'], () => { if (app.preview) app.preview.redo(); else S.redo(); }, { repeat: true });
  C.add('w-stift', 'Zeichnen', 'Werkzeug', ['P', 'B'], tool('stift'), { words: 'stift pinsel' }); C.add('w-radierer', 'Radieren', 'Werkzeug', 'E', tool('radierer'), { words: 'löschen' });
  C.add('w-fuellen', 'Fläche füllen', 'Werkzeug', 'K', () => { if (app.prefs.tool === 'fuellen') { ui.toggle('fuellen'); return; } const auf = ui.open === 'fuellen'; tool('fuellen')(); if (auf) ui.panel('fuellen'); }, { words: 'farbe eimer kübel muster verlauf schraffur aquarell acryl marmor' }); C.add('fuelltafel', 'Inhalt und Grenze der Füllung', 'Ansicht', 'Shift+K', () => ui.toggle('fuellen'), { words: 'muster verlauf schwellwert lücken' }); C.add('umgebung', 'Umgebung fortsetzen', 'Werkzeug', null, () => { tool('fuellen')(); app.prefs.fuellen.inhalt = 'umgebung'; app.set('fuellen', app.prefs.fuellen); }, { words: 'inhaltsbasiert füllen lücke ergänzen reparieren muster linien' }); C.add('fuellmotiv', 'Auswahl als Füllmotiv', 'Auswahl', null, () => app.tools.fuellen.motivAusAuswahl(), { ...has, words: 'kachel muster fläche' });
  C.add('w-auswahl', 'Auswählen', 'Werkzeug', 'V', tool('auswahl'), { words: 'pfeil markieren selektieren verschieben' });
  C.add('pfeil', 'Mit dem Pfeil auswählen', 'Werkzeug', null, () => { app.set('selMode', 'rect'); tool('auswahl')(); }, { words: 'rahmen markieren verschieben cursor' }); C.add('lasso', 'Mit dem Lasso auswählen', 'Werkzeug', 'Shift+L', () => { app.set('selMode', 'lasso'); tool('auswahl')(); }, { words: 'umfahren markieren' });
  C.add('w-hand', 'Blatt verschieben', 'Werkzeug', 'H', tool('hand'));
  C.add('w-text', 'Text setzen', 'Werkzeug', 'T', tool('text')); C.add('pipette', 'Farbe aufnehmen', 'Werkzeug', 'I', () => { if (app.preview) { app.preview.nimm(); return; } app.tools.prevTool = app.prefs.tool === 'pipette' ? 'stift' : app.prefs.tool; app.set('tool', 'pipette'); }, { words: 'pipette' });
  C.add('w-bild', 'Bild einfügen', 'Einfügen', 'Mod+Shift+I', async () => { const f = await pickFile('image/*', true); if (f.length) await app.openFiles(f); }, { words: 'foto' });
  C.add('w-ornament', 'Ornamente und Fraktale', 'Werkzeug', 'O', () => ui.toggle('ornament'), { words: 'symmetrie kaleidoskop spirograph' }); C.add('w-acryl', 'Acryl gießen und mischen', 'Werkzeug', 'Y', () => { if (app.prefs.tool === 'acryl' && ui.open === 'acryl') { ui.close(); return; } app.set('tool', 'acryl'); if (ui.open !== 'acryl') ui.panel('acryl'); }, { words: 'pouring marmorieren fließen rühren' }); C.add('acrylzellen', 'Acryl: Zellen aufsteigen lassen', 'Acryl', null, () => app.tools.zellen(), { words: 'blasen silikon' });
  const symAn = { when: () => app.prefs.sym.art !== 'aus', need: 'Es ist keine Symmetrie eingeschaltet.' };
  C.add('symaus', 'Symmetrie ausschalten', 'Ornament', null, () => ui.symmetrie('aus'), { ...symAn, words: 'ornament modus beenden spiegel kaleidoskop aus' });
  C.add('symachse', 'Mitte oder Achse der Symmetrie setzen', 'Ornament', null, () => { app.set('tool', 'symmetrie'); if (innerWidth <= 760) ui.close(); }, { ...symAn, words: 'spiegelachse mittelpunkt' });
  C.add('w-teller', 'Mischteller', 'Aquarell', 'M', () => ui.toggle('teller'), { words: 'farben mischen palette' });
  C.add('aquarell', 'Aquarellumgebung', 'Aquarell', 'Shift+A', () => { app.prefs.brush = 'aqua'; app.set('tool', 'stift'); app.set('brush', 'aqua'); if (S.doc.paper.k !== 'aquarell') S.setPaper({ k: 'aquarell', c: '#fdfbf5' }); ui.panel('teller'); }, { words: 'wasserfarbe malen' });
  C.add('pinsel', 'Stifte und Pinsel', 'Ansicht', 'Shift+P', () => ui.toggle('pinsel')); C.add('farbe', 'Farbe', 'Ansicht', 'C', () => ui.toggle('farbe')); C.add('glaette', 'Vektorstufe und Glätte', 'Ansicht', 'G', () => ui.toggle('glaette')); C.add('ebenen', 'Ebenen', 'Ansicht', 'L', () => ui.toggle('ebenen')); C.add('papier', 'Papier', 'Ansicht', null, () => ui.toggle('papier'), { words: 'kariert liniert hintergrund' });
  C.add('dicker', 'Stift dicker', 'Stift', ']', () => app.setSize(Math.min(300, Math.round(app.size * 1.15 * 10) / 10 + 0.1)), { repeat: true }); C.add('duenner', 'Stift dünner', 'Stift', '[', () => app.setSize(Math.max(0.5, Math.round((app.size / 1.15) * 10) / 10)), { repeat: true });
  C.add('glatter', 'Glätte erhöhen', 'Stift', 'Shift+ArrowUp', () => app.set('smooth', Math.min(1, app.prefs.smooth + 0.05)), { repeat: true }); C.add('rauer', 'Glätte verringern', 'Stift', 'Shift+ArrowDown', () => app.set('smooth', Math.max(0, app.prefs.smooth - 0.05)), { repeat: true });
  C.add('alles', 'Alles auswählen', 'Auswahl', 'Mod+A', () => { app.set('tool', 'auswahl'); S.select(S.layers.filter((l) => l.v && !l.lock).flatMap((l) => l.items.map((e) => e.id))); });
  C.add('letzter', 'Letzten Strich auswählen', 'Auswahl', 'A', () => {
    if (app.tools.mode || app.preview) return; const l = S.zuletzt(); if (!l.length) { app.toast('Hier ist noch nichts zum Auswählen.'); return; }
    // Noch einmal: einen Strich weiter zurück, nach dem ältesten wieder von vorn
    const id = l[app.prefs.tool === 'auswahl' && S.sel.size === 1 ? (l.indexOf([...S.sel][0]) + 1) % l.length : 0]; app.set('tool', 'auswahl'); S.select([id]);
    const b = boxOfAll(S.selected()), [x0, y0] = v.toScreen(b[0], b[1]), [x1, y1] = v.toScreen(b[2], b[3]); if (x1 < 0 || y1 < 0 || x0 > v.W || y0 > v.H) v.setCam({ x: (b[0] + b[2]) / 2, y: (b[1] + b[3]) / 2 });
  }, { words: 'zuletzt gezeichnet voriger strich markieren', repeat: true });
  C.add('autowahl', 'Zuletzt Gezeichnetes immer auswählen', 'Auswahl', 'Q', () => { const an = !app.prefs.autosel; app.set('autosel', an); if (an) app.tools.markiere(); else if (app.prefs.tool !== 'auswahl') S.select([]); }, { words: 'letzten strich automatisch markieren selektieren' });
  C.add('w-form', 'Formen zeichnen', 'Werkzeug', 'R', tool('form'), { words: 'rechteck oval ellipse kreis linie gerade grundriss' });
  for (const [f, n] of Object.entries(FORMEN)) C.add('form-' + f, n + ' zeichnen', 'Werkzeug', null, () => { app.prefs.form = f; tool('form')(); }, { words: 'form grundriss gerade' });
  C.add('rast', 'Einrasten ein- oder ausschalten', 'Werkzeug', null, () => app.set('rast', !app.prefs.rast), { words: 'gerade senkrecht waagerecht winkel 5 grad drehen' });
  C.add('flucht', 'An Fluchten einrasten ein- oder ausschalten', 'Werkzeug', null, () => { app.set('flucht', !app.prefs.flucht); app.toast(app.prefs.flucht ? 'Formen rasten an Fluchten ein.' : 'Fluchten sind aus.'); }, { words: 'hilfslinien ausrichten ecken kanten mitte snap fang' });
  C.add('masse', 'Maße und Maßstab', 'Ansicht', 'Shift+M', () => ui.toggle('masse'), { words: 'breite höhe länge winkel grundriss bemaßung meter lineal' });
  C.add('bemassung', 'Bemaßung ein- oder ausblenden', 'Ansicht', 'Shift+D', () => { const l = S.sel.size ? S.selected() : S.layers.flatMap((l) => (l.v && !l.lock ? l.items : [])).filter((e) => [...leaves(e)].some(([x]) => messbar(x) || x.bm)); if (!l.length) { app.toast('Hier ist noch keine Form zum Bemaßen.'); return; } app.bemasse(new Set(l.map((e) => e.id)), !l.some((e) => [...leaves(e)].some(([x]) => x.bm))); }, { words: 'maße anzeigen länge breite grundriss' });
  C.add('nichts', 'Auswahl aufheben', 'Auswahl', 'Escape', () => { if (app.preview?.pick) app.preview.nimm(null); else if (app.preview) app.preview.cancel(); else if (app.tools.mode) app.tools.cancel(); else if (S.sel.size) S.select([]); else if (ui.open) ui.close(); });
  C.add('kopieren', 'Kopieren', 'Bearbeiten', 'Mod+C', () => { app.copy(); app.toast('Kopiert.'); }, has); C.add('ausschneiden', 'Ausschneiden', 'Bearbeiten', 'Mod+X', () => { app.copy(true); S.removeSel(); }, has);
  C.add('einfuegen', 'Einfügen', 'Bearbeiten', 'Mod+V', async (at) => {
    let pic = null, t = null;
    try { for (const it of await navigator.clipboard.read()) { const im = it.types.find((x) => x.startsWith('image/')); if (im) { pic = await it.getType(im); break; } if (it.types.includes('text/plain')) { t = await (await it.getType('text/plain')).text(); if (t.trim()) break; } } } catch { /* kein Zugriff: interne Ablage */ }
    if (pic) await app.insertImage(pic, at); else if (t?.trim()) app.pasteText(t, at); else if (clip) app.pasteText(clip, at); else app.toast('Die Zwischenablage ist leer.');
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
  C.add('vektorisieren', 'Bild vektorisieren', 'Transkribieren', 'Mod+Shift+V', async () => { const i = image(); if (i) return D.traceDialog(...i); const [f] = await pickFile('image/*'), el = f && (await app.insertImage(f)); if (el) await D.traceDialog(el); }, { words: 'trace nachzeichnen foto' });
  C.add('instriche', 'In Striche umwandeln', 'Transkribieren', null, () => S.editSel('In Striche umwandeln', toStrokes), has);
  const mitRad = (art) => ui.startGen({ kind: 'spiro', ...defaults('spiro') }, null, art || (app.tools.letzterGuss() ? 'beides' : 'giessen'));
  C.add('acrylspiro', 'Acryl mit dem Spirographen', 'Ornament', 'Shift+Y', () => mitRad(), { words: 'zahnrad giessen gießen ziehen becher ausflussrate' });
  C.add('acrylspironach', 'Acryl-Spirograph verstellen', 'Ornament', null, () => { const sel = S.picked?.().find?.((e) => radIn(e) >= 0), g = sel || app.tools.letzterGuss(); if (radIn(g) < 0) { app.toast('Der letzte Guss enthält keinen Spirographen.'); return; } ui.startGen(null, g); }, { words: 'zahnrad nachträglich ändern' });
  for (const g of GENERATORS) C.add('gen-' + g.id, g.name + ' erzeugen', 'Ornament', g.id === 'spiro' ? 'Shift+S' : null, () => ui.startGen({ kind: g.id, ...defaults(g.id) }), { words: 'muster fraktal' });
  C.add('motiv', 'Auswahl als Fraktal-Motiv', 'Ornament', null, () => {
    let pts = null; for (const e of S.selected()) { for (const [l, m] of leaves(e)) if (l.t === 's' && l.p.length > 6) { pts = []; for (let i = 0; i < l.p.length; i += 3) pts.push(...apply(m, l.p[i], l.p[i + 1])); break; } if (pts) break; }
    if (!pts) { app.toast('Zuerst einen gezeichneten Strich auswählen.'); return; }
    const n = pts.length, L = Math.hypot(pts[n - 2] - pts[0], pts[n - 1] - pts[1]); let ext = 0; for (let i = 0; i < n; i += 2) ext = Math.max(ext, Math.hypot(pts[i] - pts[0], pts[i + 1] - pts[1]));
    if (L < ext * 0.15) { app.toast('Anfang und Ende des Strichs liegen zu nah beieinander. Zeichne das Motiv von links nach rechts.'); return; }
    let t = ext * 0.03, r = rdp(pts, t); while (r.length > 24) r = rdp(pts, (t *= 1.4)); const dx = (pts[n - 2] - pts[0]) / L, dy = (pts[n - 1] - pts[1]) / L, motiv = []; for (let i = 0; i < r.length; i += 2) { const x = (r[i] - pts[0]) / L, y = (r[i + 1] - pts[1]) / L; motiv.push(x * dx + y * dy, -x * dy + y * dx); }
    motiv[0] = motiv[1] = 0; motiv[motiv.length - 2] = 1; motiv[motiv.length - 1] = 0; ui.startGen({ kind: 'motiv', ...defaults('motiv'), motiv });
  }, { words: 'koch generator eigenes' });
  C.add('ebeneneu', 'Neue Ebene', 'Ebenen', 'Mod+Shift+L', () => S.addLayer()); C.add('ebenedoppelt', 'Ebene duplizieren', 'Ebenen', null, () => S.duplicateLayer(S.layer.id)); C.add('ebeneweg', 'Ebene löschen', 'Ebenen', null, () => { if (!S.removeLayer(S.layer.id)) app.toast('Die letzte Ebene bleibt.'); }); C.add('ebenevereinen', 'Ebene nach unten vereinen', 'Ebenen', null, () => { const g = S.mergeBlock(S.layer.id); if (g) app.toast(g); else S.mergeDown(S.layer.id); });
  const mv = (d) => () => S.moveLayer(S.layer.id, S.layers.indexOf(S.layer) + d); C.add('ebenehoch', 'Ebene nach oben', 'Ebenen', 'Alt+ArrowUp', mv(1)); C.add('ebenerunter', 'Ebene nach unten', 'Ebenen', 'Alt+ArrowDown', mv(-1)); C.add('ebenesicht', 'Ebene ein- oder ausblenden', 'Ebenen', 'Alt+H', () => S.patchLayer(S.layer.id, { v: !S.layer.v })); C.add('aufebene', 'Auswahl auf aktive Ebene', 'Ebenen', null, () => { if (!S.moveToLayer(S.layer.id)) app.toast('Die aktive Ebene ist gesperrt.'); }, has);
  C.add('zoomrein', 'Vergrößern', 'Ansicht', ['Mod++', '+'], () => v.zoomAt(1.4), { repeat: true }); C.add('zoomraus', 'Verkleinern', 'Ansicht', ['Mod+-', '-'], () => v.zoomAt(1 / 1.4), { repeat: true }); C.add('zoom100', 'Zoom 100 %', 'Ansicht', ['Mod+0', '0'], () => v.setCam({ z: 1 })); C.add('zoomalles', 'Alles zeigen', 'Ansicht', '1', () => v.fit(docBox(S.layers))); C.add('zoomauswahl', 'Auswahl zeigen', 'Ansicht', '2', () => v.fit(boxOfAll(S.selected())), has);
  C.add('zen', 'Oberfläche ausblenden', 'Ansicht', 'Shift+Z', () => document.body.classList.toggle('zen'), { words: 'vollbild zen' }); C.add('vollbild', 'Vollbild', 'Ansicht', 'F', () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()), { when: () => !!document.documentElement.requestFullscreen, need: 'Dieser Browser erlaubt kein Vollbild.' });
  C.add('neu', 'Neues Gekrakel', 'Datei', 'Mod+Alt+N', () => app.newDoc()); C.add('galerie', 'Alle Scribbles', 'Datei', 'Mod+Shift+O', () => D.gallery()); C.add('umbenennen', 'Umbenennen', 'Datei', 'F2', async () => { const n = await askText('Scribble umbenennen', S.doc.name); if (n?.trim()) app.renameDoc(n.trim()); });
  C.add('oeffnen', 'Datei öffnen …', 'Datei', 'Mod+O', async () => { const f = await pickFile('', true); if (f.length) await app.openFiles(f); }, { words: 'import krakelo laden' });
  C.add('speichern', 'Als .krakelo speichern', 'Datei', 'Mod+S', async () => { await app.saveNow(); const f = await makeFile(app, 'krakelo', { verlauf: true }); if (window.showSaveFilePicker) { try { const q = await showSaveFilePicker({ suggestedName: f.name, types: [{ description: 'Krakelo-Datei', accept: { 'application/x-krakelo+json': ['.krakelo'] } }] }), w = await q.createWritable(); await w.write(f); await w.close(); app.toast('Gespeichert.'); return; } catch (e) { if (e.name === 'AbortError') return; } } download(f); }, { words: 'export json sichern' });
  C.add('exportpng', 'Als PNG exportieren', 'Datei', null, async () => download(await makeFile(app, 'png'))); C.add('exportsvg', 'Als SVG exportieren', 'Datei', null, async () => download(await makeFile(app, 'svg'))); C.add('teilen', 'Teilen', 'Datei', 'Mod+E', () => D.share(), { words: 'export senden drucken poster din a4 a3 dpi' }); C.add('sicherung', 'Alle Scribbles sichern', 'Datei', null, () => D.backup());
  C.add('einstellungen', 'Einstellungen', 'Allgemein', 'Mod+,', () => D.settings(), { words: 'tastenkürzel shortcuts' }); C.add('theorie', 'Theorie-Handbuch', 'Allgemein', null, () => { window.open('./theorie.html', '_blank', 'noopener'); }, { words: 'hilfe anleitung manual formeln physik mathematik' }); C.add('fehlerbericht', 'Fehler melden', 'Allgemein', 'Mod+Shift+B', () => D.bugReport(), { words: 'bug debug aufzeichnung' });
  C.add('update', 'Nach Updates suchen', 'Allgemein', null, async () => { const s = await app.updater.check(); if (s === 'bereit') updateDa(); else app.toast(D.updateText(s) || 'Fertig.'); });
  C.add('installieren', 'Krakelo installieren', 'Allgemein', null, async () => { if (install) { install.prompt(); install = null; } else await ask('Krakelo installieren', /iP(hone|ad|od)|Mac.*Safari(?!.*Chrome)/.test(navigator.userAgent) && !/Chrome/.test(navigator.userAgent) ? 'Tippe in Safari auf „Teilen“ und dann auf „Zum Home-Bildschirm“ (iPhone, iPad) oder „Zum Dock hinzufügen“ (Mac).' : 'Öffne das Menü deines Browsers und wähle „App installieren“ oder „Zum Startbildschirm hinzufügen“.', 'Verstanden'); }, { when: () => !matchMedia('(display-mode: standalone)').matches, need: 'Krakelo ist schon installiert.' });
}
let install = null; addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); install = e; });

// ---------- Start ----------
let warmUhr = 0; const warm = () => { if (app.prefs.tool !== 'acryl' || warmUhr) return; warmUhr = setTimeout(vorbereiten, 60); };
async function boot() {
  theme(); matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { theme(); ui.dock(); });
  app.store = new Store(newDoc()); const S = app.store; S.einsteller = { sym: { hol: () => ({ ...app.prefs.sym }), setz: (v) => app.setSym(v) } }; app.view = new View(document.getElementById('blatt'), app); app.debug = new DebugRec(app); app.updater = new Updater(); app.tools = new Tools(app); commands(); ui.init();
  if (['pipette', 'symmetrie'].includes(app.prefs.tool)) app.set('tool', 'stift'); app.tools.updateCursor();
  S.addEventListener('kaputt', (e) => { app.debug.add('FEHLER', 'Verlauf: ' + e.detail); app.toast('Weiter zurück geht es nicht, der ältere Verlauf ist beschädigt.'); });
  S.addEventListener('change', ({ detail: d }) => { if (d.added) app.view.append(d.added); else if (!app.quiet) app.view.redraw(); app.debug.add('änderung', d.label); later(); });
  S.addEventListener('layers', () => app.view.redraw()); S.addEventListener('select', () => app.view.request()); app.view.addEventListener('cam', later);
  app.addEventListener('pref', ({ detail: k }) => { if (k === 'theme') { theme(); ui.dock(); } if (k === 'debug') app.prefs.debug ? app.debug.start() : app.debug.stop(); if (k === 'tool') { warm(); app.debug.add('werkzeug', app.prefs.tool); if (app.prefs.tool !== 'auswahl' && S.sel.size && !(app.prefs.autosel && ['stift', 'form'].includes(app.prefs.tool))) S.select([]); } });
  app.addEventListener('text', (e) => D.textDialog(e.detail.world));
  app.addEventListener('editel', (e) => { const el = e.detail; if (el.t === 't') D.textDialog(null, el); else if (el.t === 'f' || radIn(el) >= 0) ui.startGen(null, el); });
  app.addEventListener('menu', (e) => { const { x, y } = e.detail, t = app.tools, v = app.view; if (app.prefs.tool === 'auswahl' && !S.sel.size) { const q = t.topHit(x - v.left, y - v.top, 6); if (q) S.select([q.id]); } ui.contextMenu(x, y); });
  app.addEventListener('pen', () => { if (app.prefs.finger === 'auto') app.toast('Stift erkannt: Finger verschieben jetzt das Blatt.'); });
  addEventListener('keydown', (e) => { if (e.key === ' ' && !e.repeat && !document.querySelector('dialog[open]') && !e.target.closest?.('button,input,textarea')) { app.tools.space = true; app.tools.updateCursor(); } app.cmd.onKey(e); });
  addEventListener('keyup', (e) => { if (e.key === ' ') { app.tools.space = false; app.tools.updateCursor(); } }); addEventListener('blur', () => { app.tools.space = false; });
  addEventListener('paste', async (e) => { if (e.target.closest?.('input,textarea') || document.querySelector('dialog[open]')) return; const f = [...(e.clipboardData?.files || [])], t = e.clipboardData?.getData('text/plain'); if (!f.length && !t && !clip) return; e.preventDefault(); try { if (f.length) await app.openFiles(f); else app.pasteText(t || clip); } catch (x) { app.cmd.fail(x); } });
  const drag = (on) => document.body.classList.toggle('drop', on); addEventListener('dragover', (e) => { if ([...(e.dataTransfer?.types || [])].includes('Files')) { e.preventDefault(); drag(true); } }); addEventListener('dragleave', (e) => { if (!e.relatedTarget) drag(false); }); addEventListener('drop', (e) => { drag(false); if (!e.dataTransfer?.files.length) return; e.preventDefault(); app.openFiles([...e.dataTransfer.files], app.view.toWorld(e.clientX - app.view.left, e.clientY - app.view.top)).catch((x) => app.cmd.fail(x)); });
  const leave = () => { if (document.hidden) { notfall(); app.flush(); app.saveNow(); } else refresh(); }; document.addEventListener('visibilitychange', leave); addEventListener('pagehide', () => { notfall(); app.flush(); app.saveNow(); });
  if (channel) channel.onmessage = ({ data }) => { if (data.saved === S.doc.id && data.tab !== tab) refresh(); };
  app.updater.addEventListener('state', () => { if (app.updater.state === 'bereit' && !app.asked) { app.asked = true; updateDa(); } });

  // Zuletzt geöffnetes Scribble, danach Dateien aus Link, Teilenmenü oder Dateiverknüpfung
  const q = new URLSearchParams(location.search), link = location.hash.includes('k='); let greet = false, los, links = new Promise((ok) => { los = ok; });
  // Links der Reihe nach öffnen, auch wenn während des Starts oder eines anderen Links einer dazukommt
  const openLink = () => { const x = location.hash; if (!x.includes('k=')) return; history.replaceState(null, '', location.pathname); links = links.then(async () => { try { const d = await fromLink(x); if (d) await app.importDocs(d); } catch (e) { app.cmd.fail(e); } }); };
  addEventListener('hashchange', openLink); openLink();
  const bild = app.prefs.lastDoc && (kannThreads(), standbild.hole());
  try { const st = await storage(), id = app.prefs.lastDoc, d = id && !q.has('neu') && (await load(id)); if (d) { (await bild)?.(d, app.view); show(d); } else greet = !(await st.list()).length && !link; } catch (e) { app.cmd.fail(e); }
  try { const d = await gerettet(); if (d) { if (!q.has('neu') && !link) show(d); else { const leer = S.doc; show(d); S.dirty = true; await app.saveNow(); show(leer); } S.dirty = true; greet = false; await app.saveNow(); } } catch (e) { app.cmd.fail(e); }
  if (q.has('neu')) S.doc.name = 'Gekrakel ' + new Date().toLocaleDateString('de', { day: 'numeric', month: 'long' });
  if (location.search) history.replaceState(null, '', location.pathname + location.hash);
  los(); await links;
  if (q.has('geteilt')) try { const c = await caches.open('krakelo-geteilt'), f = []; for (const r of await c.keys()) { const x = await c.match(r); f.push(new File([await x.blob()], decodeURIComponent(x.headers.get('X-Name') || 'datei'), { type: x.headers.get('Content-Type') })); await c.delete(r); } await app.openFiles(f); } catch (e) { app.cmd.fail(e); }
  window.launchQueue?.setConsumer(async (p) => { if (!p.files?.length) return; try { await app.openFiles(await Promise.all(p.files.map((x) => x.getFile()))); } catch (e) { app.cmd.fail(e); } });
  if (greet) app.toast('Einfach loskritzeln. Zoomen geht mit zwei Fingern oder Strg und Mausrad.');
  app.debug.add('start', VERSION); if (app.prefs.debug) app.debug.start(); navigator.storage?.persist?.().catch(() => {}); app.updater.init(); document.documentElement.dataset.bereit = '1'; warm();
}
if (VERSION === 'dev') window.krakelo = app;
boot();
