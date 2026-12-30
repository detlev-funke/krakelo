// Rahmen der Oberfläche: Kopfzeile, Werkzeuge, Dock und seitliche Tafeln.
import { MI } from './acryl.js';
import { h, add, fill, btn, tbtn, icon, slider, seg, toggle, select, askText } from './dom.js';
import { app } from './app.js';
import { BRUSHES, brushOf } from './brushes.js';
import { LEVELS, vectorize } from './vectorize.js';
import { PIGMENTS, isHex, lum } from './color.js';
import { Plate } from './plate.js';
import { drawEl, localBox } from './scene.js';
import { leaves, mapLeaves } from './model.js';
import { renderTo, docBox } from './view.js';
import { grow, isEmpty, uid, mul, translate, rng } from './geom.js';
import { GENERATORS, genOf, defaults, cleanGen, spiroAt, strichFuer, umlaeufe, SYMMETRIES, mitAchse } from './generators.js';
import { glyphStrokes, GLYPHS } from './recognize.js';
import { pretty } from './commands.js';
import { INHALTE, istMuster, ausTeilen } from './muster.js';
import { GRENZEN, giess } from './fuellen.js';
import { GUSSARTEN, rezeptIn } from './gussfuell.js';
import { Radzeug, radNeu, radIn, radAus } from './radzeug.js';
import { RADARTEN, rateFuer } from './radwerk.js';
import { kopf, zweige } from './verlauf.js';
import { FORMEN } from './form.js';
import { massVon, setzeMass, masstab, feldwert, lies, grad, messbar, laenge, blatt, ortVon, setzeOrt, EINHEITEN } from './mass.js';

const $ = (id) => document.getElementById(id);
export const SWATCHES = ['#1f2a6b', '#000000', '#5b6275', '#ffffff', '#d23c32', '#f08a24', '#f6cf2d', '#5fa83b', '#0f7f6d', '#2f8fd6', '#2f55d4', '#7a45c2', '#cf3f8f', '#f4a6b7', '#a8dcc6', '#8a5a33'];
const NAMEN = Object.fromEntries(SWATCHES.map((c, i) => [c, ['Tintenblau', 'Schwarz', 'Schiefergrau', 'Weiß', 'Rot', 'Orange', 'Gelb', 'Grün', 'Petrol', 'Himmelblau', 'Königsblau', 'Violett', 'Pink', 'Rosa', 'Mint', 'Braun'][i]]));
const FARBTOEPFE = [...PIGMENTS.map((p) => [p[1], p[0]]), ['#ffffff', 'Titanweiß'], ['#14161c', 'Schwarz']];
export const TOOLS = [['stift', 'Zeichnen'], ['form', 'Formen zeichnen'], ['radierer', 'Radieren'], ['fuellen', 'Fläche füllen'], ['auswahl', 'Auswählen'], ['hand', 'Verschieben'], null, ['text', 'Text setzen'], ['bild', 'Bild einfügen'], ['ornament', 'Ornamente'], ['teller', 'Mischteller'], ['acryl', 'Acryl gießen']];

/** Wortmarke aus den Buchstabenvorlagen der Handschrifterkennung */
export function wordmark() {
  const NS = 'http://www.w3.org/2000/svg', s = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path'); let x = 0, d = '';
  for (const [i, c] of [...'krakelo'].entries()) {
    let m = 0; const dy = [0, 0.7, -0.5, 0.3, 0.6, -0.3, 0.4][i];
    for (const g of glyphStrokes(GLYPHS[c][0])) { const v = vectorize(g.map((q, j) => (j % 3 === 0 ? q * 6 : j % 3 === 1 ? q * 6 : q)), 1, 0.3).curves; d += `M${(x + v[0] / 6).toFixed(2)} ${(v[1] / 6 + dy).toFixed(2)}`; for (let j = 0; j < v.length; j += 8) d += 'C' + [2, 4, 6].map((o) => `${(x + v[j + o] / 6).toFixed(2)} ${(v[j + o + 1] / 6 + dy).toFixed(2)}`).join(' '); for (let j = 0; j < g.length; j += 3) m = Math.max(m, g[j]); }
    x += m + 1.9;
  }
  s.setAttribute('viewBox', `-1.5 -1.5 ${(x + 1).toFixed(1)} 13.5`); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', d); p.setAttribute('stroke-width', '1.5'); s.append(p); return s;
}
/** Zeichnet eine Strichprobe auf eine kleine Fläche: ruhiger Schwung mit an- und abschwellendem Druck */
const SCHWUNG = (() => { const p = []; for (let i = 0; i <= 48; i++) { const t = i / 48; p.push(t * 100, -11 * Math.sin(t * 6.1), 0.16 + 0.78 * Math.sin(t * Math.PI)); } return p; })();
// Rohstriche in echten Bildschirmpixeln, damit die Toleranzen der Stufen sichtbar greifen
const ZITTER = (() => { const z = rng(34), r = () => z() * 2 - 1, p = []; for (let i = 0; i <= 44; i++) { const t = i / 44; p.push(t * 130 + r() * 1.4, -22 * Math.sin(t * 6.28) + 4 * Math.sin(t * 31) + r() * 2.6, 0.5); } return p; })();
const KRINGEL = (() => { const z = rng(5), r = () => z() * 2 - 1, p = []; for (let i = 0; i <= 44; i++) { const a = -1.9 + (i / 44) * 6.6, q = 27 + 3 * Math.sin(a * 3) + r() * 2.2; p.push(65 + Math.cos(a) * q, Math.sin(a) * q, 0.5); } return p; })();
const probe = (c, W, H, k, x0, els) => {
  const d = Math.min(2, devicePixelRatio || 1); c.width = W * d; c.height = H * d; const x = c.getContext('2d');
  for (const el of els) drawEl(x, { id: 'x', t: 's', l: 3, g: 0.6, m: [1, 0, 0, 1, 0, 0], ...el }, [k * d, 0, 0, k * d, x0 * d, (H / 2) * d], { w: c.width, h: c.height, dpr: d, assets: () => null, dark: document.documentElement.dataset.theme === 'dark' });
};
export function probeStroke(c, W, H, el) {
  // Aquarell ist durchscheinend: helle Farbe auf dunkler Tafel bliebe unsichtbar, daher auf Papier zeigen
  const papier = el.b === 'aqua' && document.documentElement.dataset.theme === 'dark'; c.style.background = papier ? '#fff' : ''; c.style.borderRadius = papier ? '7px' : ''; if (papier && el.c === '#eaeefb') el = { ...el, c: '#1f2a6b' };
  probe(c, W, H, (W * 0.8) / 100, W * 0.1, [{ p: el.b === 'aqua' ? SCHWUNG : SCHWUNG.slice(), n: 1, l: 1, g: 0.1, ...el }]);
}
/** Zeigt, was eine Vektorstufe aus einem zittrigen Strich macht; „Form“ macht aus einem Kringel einen Kreis */
export function probeLevel(c, W, H, l, g) {
  const s = { b: 'fine', c: inkOf('#1f2a6b'), s: 4, l, g }, k = Math.min((W - 10) / 134, (H - 6) / 58), x0 = (W - 130 * k) / 2;
  probe(c, W, H, k, x0, l === 5 ? [{ ...s, p: KRINGEL.slice(), l: 0, g: 0, s: 2.6, o: 0.5 }, { ...s, p: KRINGEL.slice() }] : [{ ...s, p: ZITTER.slice() }]);
}
const proben = new Map(); // Gerechnete Farbe in den kleinen Bildern: nur neu, wenn sich etwas ändert
/** Kleines Bild eines Inhalts. T: Füllwerkzeug, W: Einstellungen, f: Farbe */
export function probeFuell(c, W, H, T, E, f) {
  const d = Math.min(2, devicePixelRatio || 1), x = c.getContext('2d'), M = E.inhalt === 'motiv' && T.motiv, r = 5; c.width = W * d; c.height = H * d;
  const g = (x, y, X, Y) => [x, y, X, Y, X, Y], p = [r, 0, ...g(r, 0, W - r, 0), W, 0, W, 0, W, r, ...g(W, r, W, H - r), W, H, W, H, W - r, H, ...g(W - r, H, r, H), 0, H, 0, H, 0, H - r, ...g(0, H - r, 0, r), 0, 0, 0, 0, r, 0];
  if (E.inhalt === 'umgebung') { // Muster, das in eine umfahrene Lücke hineinläuft
    x.scale(d, d); x.strokeStyle = f === '#ffffff' ? '#c3cbdd' : f; x.lineWidth = 1.6; const l = Math.hypot(W, H); for (const [innen, o] of [[0, 1], [1, 0.35]]) { x.save(); x.beginPath(); if (!innen) x.rect(0, 0, W, H); x.ellipse(W / 2, H / 2, W * 0.27, H * 0.31, 0, 0, 7); x.clip('evenodd'); x.globalAlpha = o; x.beginPath(); for (let i = -l; i < l; i += 6) { x.moveTo(i, H); x.lineTo(i + H, 0); } x.stroke(); x.restore(); }
    x.setLineDash([3, 2.5]); x.lineWidth = 1.2; x.beginPath(); x.ellipse(W / 2, H / 2, W * 0.27, H * 0.31, 0, 0, 7); x.stroke(); return;
  }
  const fu = E.inhalt === 'motiv' && !M ? { a: 'schraffur', h: null, g: 6, w: 135, d: 0.1 } : T.inhalt(E); if (istMuster(fu.a)) fu.g = Math.max(5, Math.min(12, fu.g)); else if (M) fu.g = Math.min(fu.g, 22, (22 * M.b[0]) / M.b[1]);
  const nass = E.inhalt === 'aqua' || E.inhalt === 'acryl', key = nass && JSON.stringify([E.inhalt, W, H, d, f, E.inhalt === 'aqua' ? fu : [E.gart, E.gfarben, E.gg, E.nr]]), alt = nass && proben.get(key); if (alt) { x.drawImage(alt, 0, 0); return; }
  const lege = () => { if (!nass) return; const k = Object.assign(document.createElement('canvas'), { width: c.width, height: c.height }); k.getContext('2d').drawImage(c, 0, 0); proben.set(key, k); if (proben.size > 24) proben.delete(proben.keys().next().value); };
  if (E.inhalt === 'acryl') { drawEl(x, giess({ id: 'x', t: 'a', m: [1, 0, 0, 1, 0, 0], ops: [], mi: 0.12, kr: 0.3 }, [{ c: p, z: true }], { ...T.rezept(E, f), x: W / 2, y: H / 2, g: Math.max(4, Math.min(18, E.gg / 5)) }, false), [d, 0, 0, d, 0, 0], { w: c.width, h: c.height, dpr: d, assets: () => null, dark: false, leer: true }); lege(); return; }
  drawEl(x, { id: 'x', t: 'p', m: [1, 0, 0, 1, 0, 0], subs: [{ c: p, z: true }], f: f === '#ffffff' ? '#c3cbdd' : f, k: null, s: 0, fu }, [d, 0, 0, d, 0, 0], { w: c.width, h: c.height, dpr: d, assets: (id) => app.image(id), dark: false, leer: true }); lege();
}
const FOKUS = 'button:not(:disabled),input:not(:disabled),select';
/** Baut einen Bereich neu auf, ohne dass die Tastaturbedienung den Fokus verliert */
const halteFokus = (box, bau) => {
  const a = document.activeElement, alt = box.contains(a) && a !== box ? [...box.querySelectorAll(FOKUS)] : null, i = alt?.indexOf(a), name = a?.getAttribute?.('aria-label') || a?.textContent; bau();
  if (!alt || box.contains(document.activeElement)) return; const neu = [...box.querySelectorAll(FOKUS)];
  ((neu.length !== alt.length && neu.find((x) => (x.getAttribute('aria-label') || x.textContent) === name)) || neu[Math.min(Math.max(i, 0), neu.length - 1)])?.focus({ preventScroll: true });
};
const inkOf = (c) => (document.documentElement.dataset.theme === 'dark' && ['#1f2a6b', '#000000'].includes(c) ? '#eaeefb' : document.documentElement.dataset.theme !== 'dark' && c === '#ffffff' ? '#c3cbdd' : c);

const bilder = new WeakMap();

export const ui = {
  open: null, plate: null, els: {},
  init() {
    const C = app.cmd, root = $('ui');
    const name = h('button', { id: 'titel', title: 'Umbenennen', onclick: () => C.run('umbenennen') });
    const undo = btn('undo', 'Rückgängig', () => C.run('undo')), redo = btn('redo', 'Wiederholen', () => C.run('redo'));
    // Lange drücken oder Rechtsklick zeigt alle Schritte
    for (const b of [undo, redo]) b.addEventListener('contextmenu', (e) => { e.preventDefault(); if (this.open !== 'verlauf') C.run('verlauf'); }); this.els = { name, undo, redo };
    add(root, [
      h('div', { id: 'kopf', class: 'bar' }, h('button', { class: 'marke', 'aria-label': 'Krakelo: alle Scribbles', 'data-kurz': 'galerie', onclick: () => C.run('galerie') }, wordmark()), name),
      h('div', { id: 'aktion', class: 'bar' }, undo, redo, btn('suche', '', () => C.run('palette'), { 'data-kurz': 'palette' }), btn('ebenen', '', () => C.run('ebenen'), { id: 'b-ebenen', 'data-kurz': 'ebenen' }), btn('teilen', '', () => C.run('teilen'), { 'data-kurz': 'teilen' }), btn('mehr', 'Menü', (e) => this.mainMenu(e.currentTarget), { 'aria-haspopup': 'menu', 'aria-expanded': 'false' })),
      h('div', { id: 'werkzeug', class: 'bar', role: 'toolbar', 'aria-label': 'Werkzeuge' }, TOOLS.map((t) => (t ? btn(t[0], t[1], () => C.run('w-' + t[0]), { id: 't-' + t[0], 'data-kurz': 'w-' + t[0] }) : h('hr')))),
      h('div', { id: 'dock', class: 'bar', role: 'toolbar', 'aria-label': 'Einstellungen des Werkzeugs' }),
      h('div', { id: 'zoom', class: 'bar' }, h('button', { 'aria-label': 'Verkleinern', onclick: () => app.view.zoomAt(1 / 1.4) }, '−'), h('button', { id: 'zoomwert', 'data-kurz': 'zoom100', onclick: () => C.run('zoom100') }, '100 %'), h('button', { 'aria-label': 'Vergrößern', onclick: () => app.view.zoomAt(1.4) }, '+')),
      h('button', { id: 'zenaus', class: 'bar tb', onclick: () => C.run('zen') }, 'Oberfläche zeigen'),
      h('section', { id: 'panel', hidden: true, tabindex: '-1' }),
    ]);
    const S = app.store;
    const neu = (...ids) => { if (!this.lock && ids.includes(this.open)) this.panel(this.open, true); };
    S.addEventListener('change', () => { this.syncHead(); neu('ebenen', 'farbe', 'glaette', 'papier', 'verlauf', 'masse'); if (app.prefs.tool === 'fuellen' && app.prefs.fuellen.inhalt === 'umgebung') this.dock(); if (S.sel.size && !this.lock) { neu('fuellen'); this.dock(); } });
    S.addEventListener('layers', () => neu('ebenen'));
    S.addEventListener('load', () => { this.syncHead(); this.dock(); if (this.open) this.panel(this.open, true); });
    S.addEventListener('select', () => { this.dock(); neu('ebenen', 'farbe', 'glaette', 'fuellen', 'masse'); });
    const zeigt = { pinsel: ['brush', 'color', 'size'], farbe: ['color', 'opacity', 'tool', 'keys'], ebenen: ['keys'], glaette: ['level', 'smooth', 'tool'], acryl: ['color'], ornament: ['sym'], fuellen: ['color', 'tool', 'fuellen'], masse: ['rast', 'bemass', 'flucht'] };
    app.addEventListener('pref', (e) => { if (!this.lock) { this.dock(); if (zeigt[this.open]?.includes(e.detail)) this.panel(this.open, true); } if (e.detail === 'tool') { this.syncTools(); app.tools.updateCursor(); app.view.request(); } if (e.detail === 'keys') this.syncKeys(); });
    app.view.addEventListener('cam', () => this.syncZoom());
    app.addEventListener('live', (e) => document.body.classList.toggle('malt', !!e.detail));
    // „Tab“ blendet sonst die Oberfläche aus; steht der Fokus in ihr, wandert er wie gewohnt weiter
    root.addEventListener('keydown', (e) => { if (e.key === 'Tab') e.stopPropagation(); });
    for (const id of ['werkzeug', 'dock']) $(id).addEventListener('keydown', (e) => {
      const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!d || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || !e.target.closest('button')) return;
      const b = [...$(id).querySelectorAll('button')]; e.preventDefault(); e.stopPropagation(); b[(b.indexOf(e.target) + d + b.length) % b.length].focus();
    });
    new ResizeObserver(() => document.documentElement.style.setProperty('--dock', $('dock').offsetHeight + 'px')).observe($('dock'));
    this.syncHead(); this.syncKeys(); this.syncTools(); this.syncZoom(); this.dock();
  },
  /** Regler ändern Werte laufend: solange die Anzeige nicht neu aufbauen, sonst reißt das Ziehen ab */
  still(f) { this.lock = true; try { f(); } finally { this.lock = false; } },
  /** Freier Teil des Blatts zwischen Leisten und Tafel als [x0,y0,x1,y1] */
  frei() {
    const r = (id) => $(id).getBoundingClientRect(), w = r('werkzeug'), p = r('panel'); let x0 = 0, x1 = innerWidth, y1 = r('dock').top || innerHeight; const y0 = r('aktion').bottom;
    if (w.height > w.width) x0 = w.right; if (p.width) { if (p.left < innerWidth * 0.4) y1 = Math.min(y1, p.top); else x1 = p.left; }
    return [x0, y0, x1, y1];
  },
  syncHead() { const S = app.store; this.els.name.textContent = S.doc.name; const V = app.preview; this.els.undo.disabled = !V && !S.undoStack.length; this.els.redo.disabled = V ? !V.danach.length : !S.redoStack.length; const l = $('b-letzter'); if (l) l.disabled = !S.zuletzt().length; document.title = S.doc.name + ' – Krakelo'; },
  syncTools() { const w = $('t-auswahl'); if (w.dataset.wie !== app.prefs.selMode) { w.dataset.wie = app.prefs.selMode; w.replaceChildren(icon(app.prefs.selMode === 'rect' ? 'pfeil' : 'auswahl')); } for (const t of TOOLS) if (t) $('t-' + t[0]).setAttribute('aria-pressed', String(app.prefs.tool === t[0] || (this.open === t[0] && t[0] !== 'fuellen') || (t[0] === 'ornament' && app.prefs.sym.art !== 'aus'))); $('b-ebenen').setAttribute('aria-pressed', String(this.open === 'ebenen')); },
  /** Tooltips der festen Leisten nennen das Tastenkürzel, das gerade gilt */
  syncKeys() { for (const b of document.querySelectorAll('#ui [data-kurz]')) { const t = app.cmd.hint(b.dataset.kurz); if (!t) continue; b.title = t; if (b.classList.contains('ib')) b.setAttribute('aria-label', t); } },
  syncZoom() {
    const z = app.view.cam.z * 100; let t;
    if (z >= 1e5 || z < 0.1) { const e = Math.floor(Math.log10(z)), m = (z / 10 ** e).toFixed(1).replace('.', ','); t = `${m}·10${[...String(e)].map((c) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[c] ?? '⁻').join('')} %`; } else t = `${z < 10 ? z.toFixed(1).replace('.', ',') : Math.round(z)} %`;
    $('zoomwert').textContent = t;
  },

  // ---------- Dock ----------
  /** Eigenschaften gelten für die Auswahl, sonst für den nächsten Strich */
  selStroke() { for (const e of app.store.selected()) for (const [l] of leaves(e)) if (l.t === 's') return l; return null; },
  selColor() { for (const e of app.store.selected()) for (const [l] of leaves(e)) if (isHex(l.c || l.k || l.f)) return l.c || l.k || l.f; return app.prefs.color; },
  dock() { halteFokus($('dock'), () => this.bauDock()); },
  bauDock() {
    const D = $('dock'), P = app.prefs, C = app.cmd, S = app.store, sel = S.sel.size && P.tool === 'auswahl';
    const cmd = (id, ic, label) => btn(ic, C.hint(id) || label, () => C.run(id), { class: 'bef' });
    const letzter = (t) => btn('letzter', t ? C.hint('letzter').replace('Letzten Strich auswählen', t) : C.hint('letzter'), () => C.run('letzter'), { id: 'b-letzter', class: 'bef', disabled: !S.zuletzt().length });
    const immer = () => btn('letzter', C.hint('autowahl'), () => C.run('autowahl'), { id: 'b-immer', class: 'bef', 'aria-pressed': String(P.autosel) }), lineal = () => btn('lineal', C.hint('masse'), () => this.toggle('masse'), { id: 'b-masse' }), rast = () => btn('rast', 'Einrasten: Linien senkrecht, waagerecht und in 5°-Schritten, auch beim Drehen (wie Strg gedrückt)', () => C.run('rast'), { id: 'b-rast', 'aria-pressed': String(P.rast) });
    const wie = (dabei) => { const N = { rect: 'Pfeil: antippen, ziehen oder Rahmen aufspannen', lasso: 'Lasso: frei umfahren' }, q = seg('Auswahlart', [['rect', icon('pfeil')], ['lasso', icon('auswahl')]], P.selMode, (v) => app.set('selMode', v)); q.classList.add('arten'); if (dabei) q.classList.add('dabei'); for (const b of q.children) b.title = N[b.dataset.v], b.setAttribute('aria-label', N[b.dataset.v].split(':')[0]); return q; };
    if (app.preview?.pick) { const p = app.preview.pick; fill(D, h('span', { class: 'dot', style: `background:${p.c}` }), h('p', { class: 'note', style: 'padding:0 10px' }, `${p.name}: Farbe antippen`), tbtn('Abbrechen', () => app.preview.nimm(null))); return; }
    if (app.preview) { fill(D, app.preview.ziel() && btn('pipette', C.hint('pipette'), () => C.run('pipette'), { id: 'b-pipette' }), tbtn(app.preview.edit ? 'Übernehmen' : 'Einfügen', () => app.preview.done(), { icon: 'ok', class: 'pri' }), tbtn('Abbrechen', () => app.preview.cancel())); return; }
    if (sel) {
      const s = this.selStroke(), n = S.sel.size;
      fill(D, P.tool === 'auswahl' && wie(true), h('button', { class: 'dot', 'aria-label': 'Farbe der Auswahl', title: 'Farbe', style: `background:${this.selColor()}`, onclick: () => this.toggle('farbe') }), s && !s.fo && this.glattBtn(s.l, s.g), btn('fuellen', app.tools.fuellen.gewaehlt().length ? 'Inhalt der Fläche' : 'Als Füllmotiv nehmen', () => this.toggle('fuellen'), { class: 'bef' }), h('span', { class: 'sep bef' }),
        n === 1 && letzter('Vorigen Strich auswählen'), n > 1 && cmd('gruppieren', 'gruppe'), S.selected().some((e) => e.t === 'g') && cmd('aufloesen', 'loesen'), cmd('duplizieren', 'doppelt'), cmd('kopieren', 'kopie'), cmd('einfuegen', 'einf'), lineal(), rast(), cmd('vorn', 'vorn'), cmd('hinten', 'hinten'), h('span', { class: 'sep bef' }),
        s && !s.fo && cmd('formen', 'formen'), s && !s.fo && cmd('transkribieren', 'schrift'), S.selected().some((e) => e.t === 'i') && cmd('vektorisieren', 'vektor'), cmd('loeschen', 'weg'));
      return;
    }
    if (P.tool === 'auswahl') { fill(D, wie(), letzter(), rast(), cmd('alles', 'gruppe'), cmd('einfuegen', 'einf')); return; }
    if (P.tool === 'radierer') { fill(D, seg('Radierer', [['spur', 'Spur'], ['teil', 'Trennen'], ['objekt', 'Ganz']], P.eraser, (v) => app.set('eraser', v)), slider('Größe', { min: 4, max: 200, value: P.eraserSize, log: true, fmt: Math.round, on: (v) => { P.eraserSize = v; app.save(); app.view.request(); } })); return; }
    if (P.tool === 'acryl') {
      const A = P.acryl, g = A.art === 'giessen';
      fill(D, h('button', { class: 'dot', 'aria-label': 'Farbe', title: C.hint('farbe'), style: `background:${P.color}`, onclick: () => this.toggle('farbe') }), this.acrylArt(),
        A.art !== 'kippen' && slider(g ? 'Menge' : 'Breite', { min: g ? 8 : 3, max: g ? 200 : 90, value: g ? A.menge : A.breite, log: true, on: (v) => { A[g ? 'menge' : 'breite'] = v; app.save(); app.view.request(); if (this.open === 'acryl') this.panel('acryl', true); } })); return;
    }
    if (P.tool === 'fuellen') {
      const F = P.fuellen, T = app.tools.fuellen, c = h('canvas'); probeFuell(c, 56, 38, T, F, P.color);
      fill(D, h('button', { class: 'dot', 'aria-label': 'Farbe', title: C.hint('farbe'), style: `background:${P.color}`, onclick: () => this.toggle('farbe') }), h('button', { class: 'glatt fuellbtn', title: 'Inhalt und Grenze der Füllung', 'aria-label': `Inhalt: ${INHALTE[F.inhalt].name}`, onclick: () => this.toggle('fuellen') }, c, h('span', {}, h('span', {}, INHALTE[F.inhalt].name), F.inhalt !== 'umgebung' && [h('i', {}, ' · '), h('span', {}, GRENZEN[F.grenze])])),
        F.inhalt === 'umgebung' ? (T.umLetzte?.zahl > 1 ? tbtn('Andere Lösung', () => T.variante(), { icon: 'aktual' }) : h('p', { class: 'note' }, 'Lücke umfahren')) : slider('Schwelle', { min: 1, max: 100, value: F.schwelle[F.grenze], on: (v) => { F.schwelle[F.grenze] = v; app.save(); T.regle('schwelle'); if (this.open === 'fuellen') this.panel('fuellen', true); } })); return;
    }
    if (P.tool === 'symmetrie') { fill(D, h('p', { class: 'note', style: 'padding:0 10px' }, mitAchse(P.sym.art) ? 'Zieh auf dem Blatt eine Linie, sie wird zur Spiegelachse. Tippen verschiebt die Achse nur.' : 'Tippe auf das Blatt, um die Mitte der Symmetrie zu setzen.')); return; }
    if (P.tool === 'pipette') { fill(D, h('span', { class: 'dot', style: `background:${P.color}` }), h('p', { class: 'note', style: 'padding:0 10px' }, 'Farbe vom Blatt aufnehmen')); return; }
    if (P.tool === 'text') { fill(D, h('button', { class: 'dot', 'aria-label': 'Farbe', title: C.hint('farbe'), style: `background:${P.color}`, onclick: () => this.toggle('farbe') }), h('p', { class: 'note', style: 'padding:0 8px' }, 'Tippe auf das Blatt, um Text zu setzen.')); return; }
    if (P.tool === 'hand') { fill(D, tbtn('Alles zeigen', () => C.run('zoomalles')), tbtn('100 %', () => C.run('zoom100'))); return; }
    const formen = P.tool === 'form', c = h('canvas'), br = brushOf(P.brush), max = br.kind === 'wash' || br.kind === 'spray' ? 300 : 160;
    const paint = () => probeStroke(c, 104, 42, { b: P.brush, c: inkOf(P.color), s: Math.min(app.size, br.max > 3 ? 7 : 26), o: P.opacity, w: P.wet }); paint();
    // Symbole statt Wörter, damit alle vier Formen auch auf dem Handy nebeneinander passen
    const arten = formen && seg('Form', Object.keys(FORMEN).map((f) => [f, icon(f)]), P.form, (f) => { P.form = f; app.save(); }); if (arten) { arten.classList.add('arten'); for (const b of arten.children) b.title = FORMEN[b.dataset.v], b.setAttribute('aria-label', FORMEN[b.dataset.v]); }
    fill(D, arten, h('button', { class: 'pinselbtn' + (formen ? ' bef schmal' : ''), 'aria-label': `Stift: ${br.name}`, title: br.name + ' – Stift wählen', onclick: () => this.toggle('pinsel') }, c),
      h('button', { class: 'dot', 'aria-label': 'Farbe', title: C.hint('farbe'), style: `background:${P.color}`, onclick: () => this.toggle('farbe') }),
      slider('Dicke', { min: 0.5, max, value: app.size, log: true, on: (v) => { this.still(() => app.setSize(v)); paint(); if (this.open === 'pinsel') this.panel('pinsel', true); } }),
      formen ? [rast(), lineal()] : this.glattBtn(P.level, P.smooth), immer(), P.sym.art !== 'aus' && btn('ornament', 'Symmetrie: ' + SYMMETRIES[P.sym.art], (e) => { const r = e.currentTarget.getBoundingClientRect(); this.menu(r.right, r.top - 212, [['zu', 'symaus'], ['auswahl', 'symachse', mitAchse(P.sym.art) ? 'Spiegelachse setzen' : 'Mitte setzen'], ['ornament', () => this.panel('ornament'), 'Einstellen']], e.currentTarget); }, { 'aria-pressed': 'true', 'aria-haspopup': 'menu', 'aria-expanded': 'false' }));
  },
  glattBtn(l, g) {
    const c = h('canvas'); probeLevel(c, 62, 38, l, g); const name = LEVELS.find((x) => x.id === l)?.name, wert = Math.round(g * 100);
    return h('button', { class: 'glatt', title: 'Vektorstufe und Glätte', 'aria-label': `Vektorstufe ${name}, Glätte ${wert}`, onclick: () => this.toggle('glaette') }, c, h('span', {}, h('span', {}, name), h('i', {}, ' · '), h('span', {}, String(wert))));
  },

  // ---------- Tafeln ----------
  /** Der Nullpunkt ist nur zu sehen, solange die Tafel mit den Maßen offen ist */
  nullpunkt() { const an = this.open === 'masse'; if (!!app.zeigNull !== an) { app.zeigNull = an; app.view.request(); } },
  toggle(id) { if (this.open === id) this.close(); else this.panel(id); },
  close() {
    if (app.preview) app.preview.cancel(); const p = $('panel'), drin = p.contains(document.activeElement); this.open = null; this.nullpunkt(); p.hidden = true; document.body.classList.remove('tafel', 'teller'); this.syncTools();
    if (drin) [...document.querySelectorAll('#ui button')].find((b) => (b.id && b.id === this.von?.id) || b.getAttribute('aria-label') === (this.von?.name || ''))?.focus({ preventScroll: true });
  },
  panel(id, keep) {
    const p = $('panel'), titles = { pinsel: 'Stifte und Pinsel', farbe: 'Farbe', glaette: 'Vektorstufe und Glätte', ebenen: 'Ebenen', ornament: 'Ornamente und Fraktale', teller: 'Aquarell-Mischteller', acryl: 'Acryl gießen und mischen', papier: 'Papier', fuellen: 'Flächen füllen', verlauf: 'Verlauf', masse: 'Maße und Maßstab' };
    if (app.preview && id !== 'ornament') app.preview.cancel();
    const top = keep ? p.querySelector('.body')?.scrollTop : 0, a = document.activeElement; if (!keep && !p.contains(a)) this.von = { id: a?.id, name: a?.getAttribute?.('aria-label') }; this.open = id; this.nullpunkt(); document.body.classList.add('tafel'); document.body.classList.toggle('teller', id === 'teller'); p.hidden = false; p.className = id === 'teller' ? 'halb' : '';
    const body = h('div', { class: 'body' }); p.setAttribute('aria-label', titles[id]);
    const bau = () => { add(body, this['p_' + id]()); fill(p, h('header', {}, h('h2', {}, titles[id]), btn('zu', 'Tafel schließen', () => this.close())), body); if (top) body.scrollTop = top; };
    if (keep) halteFokus(p, bau); else { bau(); p.focus({ preventScroll: true }); } this.syncTools();
  },
  p_farbe() {
    const P = app.prefs, S = app.store, sel = S.sel.size && P.tool === 'auswahl', cur = sel ? this.selColor() : P.color;
    const set = (c, key) => { if (sel) { P.color = c; app.save(); app.recolor(c, key); } else app.setColor(c); };
    const sw = (l) => h('div', { class: 'sw' }, l.map((c) => h('button', { type: 'button', style: `background-color:${c}`, 'aria-label': 'Farbe ' + (NAMEN[c] || c), title: NAMEN[c] || c, 'aria-pressed': String(c === cur), onclick: () => set(c) })));
    const inp = h('input', { type: 'color', value: cur, 'aria-label': 'Eigene Farbe' }), hex = h('input', { type: 'text', value: cur, maxlength: '7', 'aria-label': 'Hexwert', spellcheck: 'false' });
    inp.addEventListener('input', () => { hex.value = inp.value; this.still(() => { if (sel) app.recolor(inp.value, 'farbe'); else app.set('color', inp.value); }); this.dock(); }); inp.addEventListener('change', () => set(inp.value, 'farbe'));
    hex.addEventListener('change', () => { const v = hex.value.startsWith('#') ? hex.value : '#' + hex.value; if (isHex(v)) set(v.toLowerCase()); else hex.value = cur; });
    return [sw(SWATCHES), h('div', { class: 'farbe' }, inp, hex, btn('pipette', app.cmd.hint('pipette'), () => app.cmd.run('pipette'))), P.recent.length ? [h('h3', {}, 'Zuletzt benutzt'), sw(P.recent)] : null,
      slider('Deckkraft', { min: 5, max: 100, value: Math.round((sel ? S.selected()[0]?.o ?? 1 : P.opacity) * 100), fmt: (v) => v + ' %', on: (v) => this.still(() => { if (sel) S.editSel('Deckkraft', (e) => ({ ...e, o: v / 100 }), 'deckkraft'); else app.set('opacity', v / 100); }) }), tbtn('Farben mischen', () => this.panel('teller'), { icon: 'teller' })];
  },
  p_pinsel() {
    const P = app.prefs, br = brushOf(P.brush);
    const list = h('div', { class: 'plist' }, BRUSHES.map((b) => { const c = h('canvas'); probeStroke(c, 130, 40, { b: b.id, c: inkOf(P.color), s: Math.min(P.sizes[b.id], b.max > 3 ? 6 : 20), w: P.wet }); return h('button', { type: 'button', 'aria-pressed': String(b.id === P.brush), onclick: () => { P.brush = b.id; app.set('tool', 'stift'); app.set('brush', b.id); } }, b.name, c); }));
    return [slider('Dicke', { min: 0.5, max: br.kind === 'wash' || br.kind === 'spray' ? 300 : 160, value: app.size, log: true, on: (v) => { this.still(() => app.setSize(v)); this.dock(); } }), br.kind === 'wash' && this.washOpts(), list];
  },
  washOpts() { const P = app.prefs; return [slider('Wasser', { min: 0, max: 100, value: Math.round(P.wet * 100), fmt: (v) => v + ' %', on: (v) => { P.wet = v / 100; app.save(); if (this.plate && !this.plate.clean) this.plate.load.w = P.wet; } }), slider('Neigung', { min: 0, max: 100, value: Math.round((P.nei || 0) * 100), fmt: (v) => v + ' %', on: (v) => { P.nei = v / 100; app.save(); } }), toggle('Nass in nass', P.wetMix, (v) => app.set('wetMix', v), 'Frische Farbe läuft ineinander, trockene wird übermalt')]; },
  p_glaette() {
    const P = app.prefs, sel = P.tool === 'auswahl' && app.store.sel.size && this.selStroke(), cur = sel ? { l: sel.l, g: sel.g } : { l: P.level, g: P.smooth }, canv = [];
    const set = (key) => { this.still(() => { if (sel) app.store.setProps('Glätte', { l: cur.l, g: cur.g }, key, (e) => e.t === 's'); else { app.set('level', cur.l); app.set('smooth', cur.g); } }); this.dock(); };
    const draw = () => canv.forEach(([c, id]) => probeLevel(c, 80, 44, id, cur.g));
    const lv = h('div', { class: 'lvl' }, LEVELS.map((L) => { const c = h('canvas'); canv.push([c, L.id]); return h('button', { type: 'button', 'aria-pressed': String(cur.l === L.id), onclick: (e) => { cur.l = L.id; for (const b of lv.children) b.setAttribute('aria-pressed', String(b === e.currentTarget)); set(); } }, c, h('b', {}, L.name), h('small', {}, L.hint)); })); draw();
    return [h('p', { class: 'note' }, sel ? 'Gilt für die ausgewählten Striche. Die Rohdaten bleiben erhalten, du kannst jederzeit zurück.' : 'Gilt für neue Striche. Für vorhandene Striche: auswählen oder unten auf die Ebene anwenden.'),
      slider('Glätte', { min: 0, max: 100, value: Math.round(cur.g * 100), on: (v) => { cur.g = v / 100; set('glaette'); draw(); } }), lv,
      !sel && tbtn('Auf ganze Ebene anwenden', () => app.cmd.run('ebeneglaetten')), !sel && toggle('Halten für Form', P.holdShape, (v) => app.set('holdShape', v), 'Am Strichende kurz stillhalten: Linie, Kreis oder Rechteck rastet ein')];
  },
  p_papier() {
    const p = app.store.doc.paper; const i = h('input', { type: 'color', value: p.c, 'aria-label': 'Papierfarbe' }); i.addEventListener('input', () => this.still(() => app.store.setPaper({ c: i.value }, 'papier')));
    return [seg('Muster', [['kariert', 'Kariert'], ['liniert', 'Liniert'], ['punkte', 'Punkte'], ['blank', 'Blanko'], ['aquarell', 'Aquarell']], p.k, (k) => app.store.setPaper({ k })), h('div', { class: 'sw' }, [['#ffffff', 'Weiß'], ['#fbf7ea', 'Creme'], ['#f0f4fa', 'Hellblau'], ['#e9f3ea', 'Hellgrün'], ['#f7e6e6', 'Rosé'], ['#d9c7a3', 'Packpapier'], ['#26304a', 'Nachtblau'], ['#14161d', 'Tafelschwarz']].map(([c, n]) => h('button', { type: 'button', style: `background-color:${c}`, 'aria-label': 'Papier ' + n, title: n, 'aria-pressed': String(c === p.c), onclick: () => app.store.setPaper({ c }) }))), h('div', { class: 'farbe' }, i, h('span', { class: 'note' }, 'Eigene Papierfarbe'))];
  },

  // ---------- Maße ----------
  p_masse() {
    const S = app.store, P = app.prefs, { paper } = S.doc, els = S.selected(), m = massVon(els), { n, e } = masstab(paper), K = `in ${e}`;
    // Zahl eingeben, mit Eingabetaste oder beim Verlassen des Felds übernehmen. pruef liefert false, wenn die Eingabe nicht taugt
    const feld = (name, wert, nach, pruef, id) => {
      let alt = wert; const i = h('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', maxlength: '16', value: wert, id, 'aria-label': `${name} ${nach}`.trim() });
      const los = () => { if (i.value === alt) return; const vor = alt; alt = i.value; // zuerst merken: Der Neuaufbau der Tafel meldet dieselbe Änderung noch einmal
        if (pruef(i.value) === false) { app.toast(['m-winkel', 'm-x', 'm-y'].includes(id) ? 'Bitte eine Zahl eingeben.' : 'Bitte eine Zahl größer als 0 eingeben.'); i.value = alt = vor; } };
      i.addEventListener('change', los); i.addEventListener('focus', () => i.select()); i.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); los(); i.select(); } });
      return h('label', { class: 'fld' }, h('span', {}, name, nach && h('small', {}, ' ' + nach)), i);
    };
    const mass = (k) => (t) => { const v = lies(t, paper); return v > 0 && setzeMass(S, { [k]: v }, this.gleich); }, o = [];
    if (m) {
      const linie = m.art === 'linie';
      o.push(m.w > 1e-9 && feld(linie ? 'Länge' : 'Breite', feldwert(m.w, paper), K, mass('w'), 'm-w'), !linie && m.h > 1e-9 && feld('Höhe', feldwert(m.h, paper), K, mass('h'), 'm-h'),
        m.winkel != null && feld('Winkel', (Math.round(grad(m.winkel, linie) * 100) / 100).toLocaleString('de'), 'in °', (t) => { const w = parseFloat(t.replace(',', '.')); return Number.isFinite(w) && setzeMass(S, { winkel: (w * Math.PI) / 180 }); }, 'm-winkel'),
        ...(() => { const ort = ortVon(els, paper), f = (k) => (t) => { const v = lies(t, paper, true); return Number.isFinite(v) && setzeOrt(S, { [k]: v }); }; return ort ? [feld('Position X', feldwert(ort[0], paper), K, f('x'), 'm-x'), feld('Position Y', feldwert(ort[1], paper), K, f('y'), 'm-y')] : []; })(),
        !linie && toggle('Seitenverhältnis behalten', this.gleich, (v) => { this.gleich = v; }),
        toggle('Bemaßung zeigen', els.some((x) => [...leaves(x)].some(([l]) => l.bm)), (v) => app.bemasse(new Set(els.map((x) => x.id)), v), els.length > 1 ? 'An allen ausgewählten Elementen' : null),
        tbtn('Auf Prozent skalieren …', () => app.run('skalieren'), { icon: 'masse' }), h('hr'));
    } else o.push(h('p', { class: 'note' }, 'Wähle eine Form aus, um Breite, Höhe und Winkel genau einzugeben.'));
    const setze = (k) => S.setPaper(k), alle = S.layers.filter((l) => l.v && !l.lock).flatMap((l) => l.items), mit = alle.filter((x) => [...leaves(x)].some(([l]) => messbar(l) || l.bm)), hat = mit.flatMap((x) => [...leaves(x)].map(([l]) => l.bm)).filter(Boolean);
    const einheit = select('Einheit', { m: 'Meter', cm: 'Zentimeter', mm: 'Millimeter' }, e, (v) => setze({ me: v }));
    o.push(feld('Maßstab', n.toLocaleString('de', { maximumFractionDigits: 4, useGrouping: false }), '1 :', (t) => { const v = +t.replace(',', '.').replace(/^\s*1\s*:/, ''); if (!(v >= 1e-6 && v <= 1e9)) return false; setze({ ms: v }); }, 'm-stab'), einheit);
    if (m && m.w > 1e-9) o.push(feld(m.art === 'linie' ? 'Länge in Wirklichkeit' : 'Breite in Wirklichkeit', '', K, (t) => { const q = lies(t, { ms: 1, me: e }); if (!(q > 0)) return false; setze({ ms: +(q / m.w).toPrecision(8) }); }, 'm-echt'), h('p', { class: 'note' }, 'Setzt den Maßstab so, dass die Auswahl dieses Maß hat. Praktisch, wenn ein eingefügter Plan darunterliegt.'));
    const null0 = paper.nx || paper.ny; o.push(h('p', { class: 'note' }, 'Die Position zählt vom Nullpunkt (rosa Pfeile) zur linken oberen Ecke, X nach rechts und Y nach unten.'));
    if (m || null0) o.push(h('div', { class: 'row' }, m && tbtn('Nullpunkt an Auswahl', () => { const q = ortVon(S.selected(), {}); if (q) setze({ nx: q[0], ny: q[1] }); }, { title: 'Legt den Nullpunkt auf die linke obere Ecke der Auswahl' }), null0 && tbtn('Nullpunkt zurücksetzen', () => setze({ nx: 0, ny: 0 }))));
    o.push(h('hr'), toggle('Neue Formen bemaßen', P.bemass, (v) => app.set('bemass', v)), toggle('Maßeinheit anzeigen', !paper.mo, (v) => setze({ mo: !v }), `Aus: ${laenge(blatt(4200 / EINHEITEN[e], paper), paper, false)} statt ${laenge(blatt(4200 / EINHEITEN[e], paper), paper)}`), h('div', { class: 'row' }, tbtn('Alle bemaßen', () => app.bemasse(new Set(mit.map((x) => x.id)), true), { disabled: !mit.length }), tbtn('Alle ausblenden', () => app.bemasse(new Set(mit.map((x) => x.id)), false), { disabled: !hat.length })));
    if (hat.length) { const g = Math.max(...hat), z = app.view.cam.z, f = (v) => +(v / z).toPrecision(4); o.push(slider('Schriftgröße', { min: 4, max: 80, value: Math.min(80, Math.max(4, g * z)), log: true, fmt: (v) => Math.round(v), on: (v) => this.still(() => S.edit('Schriftgröße', (x) => mapLeaves(x, (l) => (l.bm ? { ...l, bm: f(v) } : l)), 'bemassung')) })); }
    o.push(toggle('Einrasten', P.rast, (v) => app.set('rast', v), 'Linien senkrecht, waagerecht und in 5°-Schritten, Drehen in 5°-Schritten. Am Rechner genügt es, Strg gedrückt zu halten'), toggle('An Fluchten einrasten', P.flucht, (v) => app.set('flucht', v), 'Beim Zeichnen, Verschieben und Skalieren an Ecken, Kanten und Mitten vorhandener Formen')); return o;
  },

  // ---------- Verlauf ----------
  p_verlauf() {
    const S = app.store, V = S.verlauf, H = 44, box = h('div', { class: 'vl', tabindex: '-1', role: 'group', 'aria-label': 'Schritte, der neueste zuerst' }), innen = h('div'), info = h('p', { class: 'note', role: 'status' }), Z = [];
    const zeit = (t) => { if (!t) return ''; const d = new Date(t), uhr = d.toLocaleTimeString('de', { hour: '2-digit', minute: '2-digit' }); return d.toDateString() === new Date().toDateString() ? uhr : `${d.toLocaleDateString('de', { day: 'numeric', month: 'short' })} ${uhr}`; };
    const zahl = (n) => n.toLocaleString('de') + (n === 1 ? ' Schritt' : ' Schritte'), zeile = () => Z.findIndex((q) => q.i === V.pos && q.k == null);
    const lies = () => { Z.length = 0; for (let i = V.zahl; i >= 0; i--) { zweige(V.bei(i)).forEach((z, k) => Z.push({ i, k, n: z.length, t: kopf(z.at(-1)).t })); Z.push({ i }); } innen.style.height = Z.length * H + 'px'; };
    // Nur die sichtbaren Zeilen stehen wirklich da, auch bei Tausenden von Schritten
    const male = () => {
      const a = Math.max(0, Math.floor(box.scrollTop / H) - 6), b = Math.min(Z.length, a + Math.ceil((box.clientHeight || 400) / H) + 12), hier = V.pos, wo = document.activeElement?.closest?.('.vl button')?.dataset.z;
      fill(innen, Z.slice(a, b).map(({ i, k, n, t }, j) => {
        const s = V.bei(i), ast = k != null, id = ast ? `${i}/${k}` : String(i), was = ast ? `Andere Fassung (${n.toLocaleString('de')})` : i ? kopf(s).label : 'Anfang';
        return h('button', { type: 'button', style: `top:${(a + j) * H}px`, 'data-z': id, class: ast ? 'ast' : i > hier ? 'spaeter' : '', 'aria-current': !ast && i === hier ? 'step' : null, 'aria-label': ast ? `Andere Fassung mit ${zahl(n)}` : null, title: ast ? `Andere Fassung mit ${zahl(n)}, begonnen nach Schritt ${i}` : null, onclick: () => { if (ast) S.andereFassung(i, k); else S.gehe(i); } }, ast ? icon('vektor') : h('i', {}, String(i)), h('span', {}, was), h('small', {}, zeit(ast ? t : i ? s.t : 0)));
      })); if (wo != null) innen.querySelector(`[data-z="${wo}"]`)?.focus({ preventScroll: true });
    };
    const sage = () => { info.textContent = V.zahl ? `Schritt ${V.pos.toLocaleString('de')} von ${V.zahl.toLocaleString('de')}` : 'Noch keine Schritte. Alles, was du tust, erscheint hier.'; }, stand = () => { sage(); const y = zeile() * H; if (y < box.scrollTop || y + H > box.scrollTop + box.clientHeight) box.scrollTop = y - box.clientHeight / 2 + H / 2; male(); };
    const regler = V.zahl > 0 && slider('Zeitleiste', { min: 0, max: V.zahl, value: V.pos, on: (v) => { this.still(() => S.gehe(Math.round(v))); stand(); } });
    box.append(innen); box.addEventListener('scroll', male, { passive: true });
    box.addEventListener('keydown', (e) => { const d = { ArrowUp: 1, ArrowDown: -1 }[e.key]; if (!d) return; e.preventDefault(); e.stopPropagation(); const i = V.pos + d; if (i < 0 || i > V.zahl) return; S.gehe(i); $('panel').querySelector('.vl [aria-current]')?.focus({ preventScroll: true }); });
    lies(); sage(); const alt = this.vlTop; requestAnimationFrame(() => { if (!box.isConnected) return; if (alt?.V === V) box.scrollTop = alt.y; stand(); }); box.addEventListener('scroll', () => { this.vlTop = { V, y: box.scrollTop }; }, { passive: true });
    return [info, regler, V.zahl > 0 && box, V.zahl > 0 && h('p', { class: 'note' }, 'Tippe auf einen Schritt, um dorthin zu springen. Zeichnest du dort weiter, bleibt das Bisherige als andere Fassung erhalten.'), V.zahl > 0 && h('div', { class: 'row' }, tbtn('Verlauf löschen', () => app.cmd.run('verlaufweg'), { icon: 'weg' }))];
  },

  // ---------- Ebenen ----------
  p_ebenen() {
    const S = app.store, act = S.layer, C = app.cmd, ul = h('ul', { class: 'lay' });
    let b = docBox(S.layers); if (!isEmpty(b)) b = grow(b, (b[2] - b[0]) * 0.04);
    const thumb = (l) => {
      const key = [b, S.doc.paper.c].join(), alt = bilder.get(l.items); if (alt?.key === key) return alt.c;
      const c = h('canvas', { width: 92, height: 72, 'aria-hidden': 'true', style: `background:${S.doc.paper.c}` }); bilder.set(l.items, { key, c }); if (isEmpty(b) || !l.items.length) return c;
      const t = renderTo([{ ...l, v: true, o: 1, b: 'normal' }], S.doc.paper, b, Math.min(92 / Math.max(b[2] - b[0], 1e-9), 72 / Math.max(b[3] - b[1], 1e-9)), (i) => app.image(i), { bg: false, eilig: true }); c.getContext('2d').drawImage(t, (92 - t.width) / 2, (72 - t.height) / 2); return c;
    };
    // Der erste Klick baut die Liste neu auf, darum den Doppelklick selbst erkennen (geht so auch mit dem Finger)
    const nenne = async (l) => { const n = await askText('Ebene umbenennen', l.n); if (n?.trim()) S.patchLayer(l.id, { n: n.trim() }, 'Ebene umbenennen'); };
    [...S.layers].reverse().forEach((l) => {
      const grip = h('span', { class: 'griff', 'aria-hidden': 'true', title: 'Ziehen zum Sortieren' }, '⋮⋮');
      const li = h('li', { 'aria-current': String(l === act), 'data-id': l.id }, grip, thumb(l), h('button', { class: 'nm' + (l.v ? '' : ' aus'), title: 'Aktivieren; Doppelklick benennt um', onclick: (e) => { const k = this.klick; this.klick = { id: l.id, t: e.timeStamp }; if (k?.id === l.id && e.timeStamp - k.t < 450) { this.klick = null; nenne(l); } else S.setActive(l.id); } }, l.n),
        btn(l.lock ? 'schloss' : 'offen', l.lock ? 'Entsperren' : 'Sperren', () => S.patchLayer(l.id, { lock: !l.lock }), { class: l.lock ? '' : 'aus' }), btn(l.v ? 'auge' : 'augezu', l.v ? 'Ausblenden' : 'Einblenden', () => S.patchLayer(l.id, { v: !l.v }), { 'data-auge': l.id }));
      grip.addEventListener('pointerdown', (e) => {
        e.preventDefault(); grip.setPointerCapture(e.pointerId); const items = [...ul.children]; let at = null;
        const mv = (m) => { at = items.findIndex((x) => { const r = x.getBoundingClientRect(); return m.clientY < r.top + r.height / 2; }); if (at < 0) at = items.length; items.forEach((x, i) => { x.classList.toggle('ziel', i === at); x.classList.toggle('ende', at === items.length && i === at - 1); }); }; li.classList.add('zieht');
        const up = () => { grip.removeEventListener('pointermove', mv); items.forEach((x) => x.classList.remove('ziel', 'ende', 'zieht')); if (at == null) return; const from = items.indexOf(li), to = at > from ? at - 1 : at; if (to !== from) S.moveLayer(l.id, S.layers.length - 1 - to); };
        grip.addEventListener('pointermove', mv); grip.addEventListener('pointerup', up, { once: true }); grip.addEventListener('pointercancel', () => { at = null; up(); }, { once: true });
      });
      ul.append(li);
    });
    return [h('div', { class: 'leiste' }, btn('plus', C.hint('ebeneneu'), () => C.run('ebeneneu')), btn('stift', 'Ebene umbenennen', () => nenne(S.layer)), btn('hoch', 'Ebene nach oben', () => C.run('ebenehoch')), btn('runter', 'Ebene nach unten', () => C.run('ebenerunter')), btn('doppelt', 'Ebene duplizieren', () => C.run('ebenedoppelt')), btn('datei', 'Nach unten vereinen', () => C.run('ebenevereinen')), btn('weg', 'Ebene löschen', () => C.run('ebeneweg'))), ul,
      slider('Deckkraft', { min: 0, max: 100, value: Math.round(act.o * 100), fmt: (v) => v + ' %', on: (v) => this.still(() => S.patchLayer(act.id, { o: v / 100 }, 'Deckkraft', 'lo' + act.id)) }),
      select('Mischen', { normal: 'Normal', multiply: 'Multiplizieren', screen: 'Aufhellen (negativ)', overlay: 'Überlagern', darken: 'Abdunkeln', lighten: 'Aufhellen' }, act.b, (b) => S.patchLayer(act.id, { b })), S.sel.size ? tbtn('Auswahl hierher verschieben', () => C.run('aufebene')) : null];
  },

  // ---------- Mischteller ----------
  p_teller() {
    const P = app.prefs, vorher = P.color, pl = (this.plate ||= new Plate()), px = Math.round(360 * Math.min(2.5, Math.max(1.5, devicePixelRatio || 1))), c = h('canvas', { id: 'teller', width: px, height: px, role: 'img', 'aria-label': 'Mischteller' }), x = c.getContext('2d'), dot = h('span', { class: 'dot' }), info = h('p', { class: 'note', role: 'status', style: 'min-height:4.2em;align-content:center' }, 'Farbe antippen, auf dem Teller vermalen, nächste Farbe dazu. Der Pinsel übernimmt die Mischung.');
    // Der Pinsel trägt, was gerade eingestellt ist – außer er wurde eben ausgewaschen
    if (!pl.clean && pl.color !== P.color) pl.dip(P.color, P.wet);
    const zeig = () => { dot.style.background = pl.clean ? 'none' : pl.color || P.color; }; zeig();
    pl.render(x); let last = null, moved = 0, run = false;
    const flow = () => { if (run) return; run = true; const t = () => { const a = pl.flow(); pl.render(x, a); if (a && c.isConnected) requestAnimationFrame(t); else { run = false; pl.store(); } }; requestAnimationFrame(t); };
    const at = (e) => { const r = c.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * pl.n, ((e.clientY - r.top) / r.height) * pl.n]; };
    const use = () => {
      zeig(); const k = pl.color; if (!k || pl.clean) return;
      this.still(() => {
        if (brushOf(P.brush).kind !== 'wash') app.set('brush', 'aqua'); if (P.tool !== 'stift') app.set('tool', 'stift');
        if (P.recent[0] === this.mischung) P.recent = P.recent.slice(1); // Zwischenstände einer Mischung nicht alle merken
        app.setColor(k); this.mischung = k;
      }); this.dock();
    };
    c.addEventListener('pointerdown', (e) => { if (last) return; c.setPointerCapture(e.pointerId); last = at(e); last.id = e.pointerId; moved = 0; });
    c.addEventListener('pointermove', (e) => { if (last?.id !== e.pointerId) return; for (const q of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) { const p = at(q); p.id = last.id; moved += Math.hypot(p[0] - last[0], p[1] - last[1]); if (moved > 3) pl.drag(last[0], last[1], p[0], p[1]); last = p; } zeig(); flow(); });
    const ende = (e) => { if (last?.id !== e.pointerId) return; if (e.type === 'pointerup' && moved <= 3 && !pl.pick(...last)) { for (let i = 0; i < 6; i++) pl.dab(...last); flow(); } last = null; use(); pl.store(); };
    c.addEventListener('pointerup', ende); c.addEventListener('pointercancel', ende);
    const napf = h('div', { class: 'napf', role: 'group', 'aria-label': 'Farbnäpfe' }, PIGMENTS.map(([n, k]) => h('button', { type: 'button', style: `background:${k}`, 'aria-label': n, title: n, 'aria-pressed': 'false', onclick: (e) => { for (const b of napf.children) b.setAttribute('aria-pressed', String(b === e.currentTarget)); pl.dip(k, P.wet); info.textContent = n + ' ist auf dem Pinsel.'; use(); } })), h('button', { type: 'button', class: 'mal', style: `background:${vorher};color:${lum(vorher) > 0.45 ? '#1c2340' : '#fff'}`, title: 'Den Pinsel wieder mit der Farbe laden, mit der du zuletzt gemalt hast', 'aria-pressed': 'false', onclick: (e) => { for (const b of napf.children) b.setAttribute('aria-pressed', String(b === e.currentTarget)); pl.dip(vorher, P.wet); info.textContent = 'Deine Malfarbe ist wieder auf dem Pinsel.'; use(); } }, 'Malfarbe'));
    return [h('div', { class: 'misch' }, napf, c), h('div', { class: 'row', style: 'flex-wrap:nowrap' }, dot, info), this.washOpts(), h('div', { class: 'row' }, tbtn('Pinsel auswaschen', () => { pl.rinse(); zeig(); for (const b of napf.children) b.setAttribute('aria-pressed', 'false'); info.textContent = 'Der Pinsel ist sauber und nass. Damit lässt sich Farbe auf dem Teller verdünnen und verziehen.'; }), tbtn('Teller abwaschen', () => { pl.wash(); pl.render(x); info.textContent = 'Der Teller ist sauber.'; })), app.store.doc.paper.k !== 'aquarell' && tbtn('Aquarellpapier auflegen', (e) => { app.store.setPaper({ k: 'aquarell', c: '#fdfbf5' }); e.currentTarget.remove(); }), this.theorie('mischen', 'Theorie: Wie sich die Farben mischen')];
  },

  // ---------- Acryl ----------
  acrylArt() { const A = app.prefs.acryl; return seg('Handgriff', [['giessen', 'Gießen'], ['ziehen', 'Ziehen'], ['ruehren', 'Rühren'], ['kippen', 'Kippen']], A.art, (v) => { A.art = v; app.save(); if (app.prefs.tool !== 'acryl') app.set('tool', 'acryl'); this.dock(); if (this.open === 'acryl') this.panel('acryl', true); app.view.request(); }); },
  theorie: (anker, text) => h('a', { class: 'theorie', href: './theorie.html#' + anker, target: '_blank', rel: 'noopener' }, text),
  p_acryl() {
    const P = app.prefs, A = P.acryl, neu = () => { app.save(); this.dock(); this.panel('acryl', true); }, FARBEN = FARBTOEPFE, name = (c) => FARBEN.find((f) => f[0] === c)?.[1] || NAMEN[c] || c;
    const napf = h('div', { class: 'napf acryl', role: 'group', 'aria-label': 'Farben' }, FARBEN.map(([c, n]) => h('button', { type: 'button', style: `background:${c}`, 'aria-label': n, title: n, 'aria-pressed': String(!A.schicht && c === P.color), onclick: () => { if (A.schicht) { if (A.becher.length < 8) A.becher = [...A.becher, c]; neu(); } else app.setColor(c); } })));
    const becher = A.schicht && h('div', { class: 'becher', role: 'group', 'aria-label': 'Schichtbecher' }, A.becher.length ? A.becher.map((c, i) => h('button', { type: 'button', style: `background:${c}`, 'aria-label': `${name(c)} aus dem Becher nehmen`, title: `${name(c)} herausnehmen`, onclick: () => { A.becher = A.becher.filter((_, k) => k !== i); neu(); } })) : h('p', { class: 'note' }, 'Tippe oben Farben an, um sie einzufüllen.'));
    const was = { giessen: 'Halten gießt weiter, Ziehen legt eine Spur. Neue Farbe schiebt die vorhandene beiseite.', ziehen: 'Mit dem Stäbchen durch die Farbe ziehen.', ruehren: 'In der Farbe halten: Je länger, desto feiner wird sie vermengt.', kippen: 'Auf der Farbe in die Richtung ziehen, in die sie laufen soll.' }[A.art];
    return [this.acrylArt(), h('p', { class: 'note' }, was), napf, toggle('Schichtbecher', A.schicht, (v) => { A.schicht = v; neu(); }, 'Mehrere Farben fließen nacheinander heraus'), becher,
      slider('Menge', { min: 8, max: 200, value: A.menge, log: true, on: (v) => { A.menge = v; app.save(); this.dock(); app.view.request(); } }), slider('Breite', { min: 3, max: 90, value: A.breite, log: true, on: (v) => { A.breite = v; app.save(); this.dock(); app.view.request(); } }), toggle('Kamm', A.kamm, (v) => { A.kamm = v; app.save(); }, 'Fünf Stäbchen nebeneinander beim Ziehen'),
      slider('Vermengen', { min: 0, max: 100, value: Math.round((Math.max(0, A.mi - MI) / (1 - MI)) * 100), fmt: (v) => v + ' %', on: (v) => { A.mi = MI + (v / 100) * (1 - MI); app.save(); const g = app.tools.letzterGuss(); if (g) this.still(() => app.store.edit('Vermengen', (e) => (e.id === g.id ? { ...e, mi: A.mi } : e), 'mi' + g.id)); } }),
      slider('Krümmungsradius', { min: 0, max: 10, step: 0.1, value: A.kr, fmt: (v) => (+v ? 'mind. ' + String(v).replace('.', ',') : 'beliebig'), on: (v) => { A.kr = v; app.save(); const g = app.tools.letzterGuss(); if (g) this.still(() => app.store.edit('Krümmungsradius', (e) => (e.id === g.id ? { ...e, kr: v } : e), 'kr' + g.id)); } }),
      h('p', { class: 'note' }, 'Kleinster Radius, den Farbränder bilden: Was enger ist, rundet die Oberflächenspannung weg. Größer heißt ruhigere Formen und weniger Rechenzeit.'),
      h('div', { class: 'row' }, tbtn('Zellen aufsteigen lassen', () => app.run('acrylzellen')), tbtn('Mit Spirograph', () => app.run('acrylspiro'), { icon: 'kurbel' }), radIn(app.tools.letzterGuss()) >= 0 && tbtn('Spirograph verstellen', () => app.run('acrylspironach'))), this.theorie('acryl', 'Theorie: Wie das Acryl gerechnet wird')];
  },

  // ---------- Füllen ----------
  /** Mit Auswahl: Inhalt der gewählten Flächen. Sonst Vorgaben für die nächste Füllung, deren Regler die letzte gleich mit ändern */
  p_fuellen() {
    const P = app.prefs, F = P.fuellen, T = app.tools.fuellen, S = app.store, wahl = P.tool === 'auswahl' && S.sel.size > 0, fl = wahl ? T.gewaehlt() : [], sel = fl.length > 0, W = sel ? T.liesAus(...fl[0]) : F, f1 = sel ? fl[0][0].f || fl[0][0].ops[rezeptIn(fl[0][0])][1].farben[0] : P.color, out = [];
    const nimm = tbtn('Auswahl als Motiv nehmen', () => app.run('fuellmotiv'), { icon: 'gruppe' }); if (wahl && !sel) return [h('p', { class: 'note' }, 'In der Auswahl ist keine Fläche. Du kannst sie aber als Motiv nehmen und damit andere Flächen füllen.'), nimm];
    const neu = () => { if (!sel) app.save(); this.dock(); this.panel('fuellen', true); }, bilder = [], male = () => { for (const [c, a] of bilder) probeFuell(c, 60, 40, T, { ...W, inhalt: a, d: a === W.inhalt ? W.d : INHALTE[a].d }, f1); };
    // Regler: gleich auch auf die Auswahl oder die letzte Füllung. Farben und Art gelten nur mit Auswahl nachträglich, sonst änderte jede Vorbereitung der nächsten Füllung die vorige
    const R = (k, n, o) => slider(n, { ...o, value: o.von ? o.von(W[k]) : W[k], on: (v) => { W[k] = o.nach ? o.nach(v) : v; if (!sel) app.save(); this.still(() => T.aendere(W, 'fu-' + k, [{ mg: 'g', mw: 'w' }[k] || k])); male(); if (!sel) this.dock(); } });
    const farbe = (n, k) => { const i = h('input', { type: 'color', value: W[k], 'aria-label': n }); i.addEventListener('input', () => { W[k] = i.value; if (sel) this.still(() => T.aendere(W, 'fu-' + k, [k])); else app.save(); male(); if (!sel) this.dock(); }); return i; };
    const art = (a) => { if (a === 'motiv' && !T.motiv) { app.toast('Es gibt noch kein Motiv. Wähle Elemente aus und tippe dann auf „Auswahl als Motiv nehmen“.', ['Auswählen', () => app.set('tool', 'auswahl')]); return; } if (W.inhalt === a) return; W.inhalt = a; if (istMuster(a)) W.d = INHALTE[a].d; if (sel) T.aendere(W, null); neu(); };
    if (sel) out.push(h('p', { class: 'note' }, fl.length > 1 ? `Gilt für ${fl.length} ausgewählte Flächen.` : 'Gilt für die ausgewählte Fläche.'));
    out.push(h('div', { class: 'inhalt', role: 'group', 'aria-label': 'Inhalt' }, Object.entries(INHALTE).filter(([a]) => !sel || a !== 'umgebung' || a === W.inhalt).map(([a, { name }]) => { const c = h('canvas'); bilder.push([c, a]); return h('button', { type: 'button', 'aria-pressed': String(a === W.inhalt), onclick: () => art(a) }, c, h('span', {}, name)); })));
    const a = W.inhalt, grad = { min: 0, max: 180, fmt: (v) => v + '°' }, i1 = h('input', { type: 'color', value: f1, 'aria-label': 'Farbe' }); i1.addEventListener('input', () => { if (sel) this.still(() => app.recolor(i1.value, 'farbe')); else { this.still(() => app.set('color', i1.value)); this.dock(); } }); i1.addEventListener('change', () => { if (!sel) app.setColor(i1.value); });
    const zweit = (n, k) => h('label', { class: 'row' }, farbe(n, k), n);
    if (a === 'umgebung' && !sel) {
      const u = T.umLetzte, M = [['auto', 'Automatisch'], ['muster', 'Muster'], ['linien', 'Linien']];
      out.push(h('p', { class: 'note' }, 'Umfahre eine Lücke. Krakelo setzt darin fort, was ringsum gezeichnet ist. Ist die Stelle von Farbe umschlossen, genügt Antippen.'), seg('Fortsetzen', M, F.umart, (v) => { F.umart = v; T.variante(v); neu(); }), u && u.zahl > 1 && tbtn(`Andere Lösung (${u.nr + 1} von ${u.zahl})`, () => T.variante(), { icon: 'aktual' }),
        toggle('Inhalt ersetzen', F.umraum, (v) => { F.umraum = v; app.save(); }, 'Was ganz in der umfahrenen Stelle liegt, verschwindet'), h('p', { class: 'note' }, 'Fortgesetzt werden Striche, Flächen und Muster, alles bleibt Vektor. Auch Aquarell und Acryl laufen weiter, nur Bilder nicht.'));
    }
    if (!ausTeilen(a)) out.push(h('div', { class: 'farbe zwei' }, h('label', { class: 'row' }, i1, 'Farbe'), a === 'lin' || a === 'rad' || (a === 'aqua' && W.zwei) ? zweit('Zweite Farbe', 'c2') : istMuster(a) && W.grund && zweit('Grundfarbe', 'h')));
    if (istMuster(a) || a === 'motiv') out.push(toggle('Untergrund einfärben', W.grund, (v) => { W.grund = v; if (sel) T.aendere(W, null, ['h']); neu(); }, 'Sonst scheint durch, was darunter liegt'), a === 'motiv' && W.grund && h('div', { class: 'farbe' }, zweit('Grundfarbe', 'h')));
    if (a === 'lin') out.push(R('w', 'Winkel', { ...grad, max: 360 }));
    const proz = (n, x = 100) => ({ min: 0, max: x, fmt: (v) => v + ' %', von: (v) => Math.round(v * 100), nach: (v) => v / 100 }), misch = tbtn('Neu mischen', () => { W.nr = 1 + Math.floor(Math.random() * 999999); if (!sel) app.save(); T.aendere(W, null, ['nr']); this.panel('fuellen', true); }, { icon: 'aktual' });
    if (a === 'aqua') out.push(R('nass', 'Wasser', proz()), R('kraft', 'Farbmenge', { ...proz(), min: 10, max: 200 }), R('wolken', 'Unruhe', proz()), toggle('In zweite Farbe verlaufen', W.zwei, (v) => { W.zwei = v; T.aendere(W, null, ['c2']); neu(); }, 'Beide fließen nass ineinander'), W.zwei && R('w', 'Richtung', { ...grad, max: 360 }), misch, this.theorie('fuellen', 'Theorie: Wie Farbe eine Fläche füllt'));
    if (a === 'acryl') {
      const F = W.gfarben, name = (c) => FARBTOEPFE.find((f) => f[0] === c)?.[1] || NAMEN[c] || c, setz = (l) => { W.gfarben = l; T.aendere(W, null, ['gfarben']); neu(); };
      out.push(seg('Muster', Object.entries(GUSSARTEN), W.gart, (v) => { W.gart = v; T.aendere(W, null, ['gart']); neu(); }));
      if (W.gart !== 'voll') out.push(h('h3', {}, 'Weitere Farben'), h('div', { class: 'napf acryl', role: 'group', 'aria-label': 'Weitere Farben' }, FARBTOEPFE.map(([c, n]) => h('button', { type: 'button', style: `background:${c}`, 'aria-label': n, title: n, 'aria-pressed': String(F.includes(c)), onclick: () => { if (F.includes(c)) setz(F.filter((x) => x !== c)); else if (F.length < 7) setz([...F, c]); } }))),
        F.length > 0 && h('div', { class: 'becher', role: 'group', 'aria-label': 'Gewählte Farben' }, F.map((c, i) => h('button', { type: 'button', style: `background:${c}`, 'aria-label': `${name(c)} weglassen`, title: `${name(c)} weglassen`, onclick: () => setz(F.filter((_, k) => k !== i)) }))),
        R('gg', W.gart === 'schicht' ? 'Breite der Ringe' : 'Größe der Formen', { min: 6, max: 300, log: true, fmt: (v) => Math.round(v) }), misch);
      out.push(toggle('Am Rand abschneiden', W.ab_rand, (v) => { W.ab_rand = v; T.aendere(W, null, ['ab_rand']); neu(); }, 'Sonst fließt die Farbe frei und füllt die Fläche nur ungefähr'), h('p', { class: 'note' }, 'Mit dem Acryl-Werkzeug kannst du danach weiter gießen, ziehen und rühren.'), tbtn('Weiter mit Acryl', () => app.set('tool', 'acryl')), this.theorie('fuellen', 'Theorie: Wie Farbe eine Fläche füllt'));
    }
    if (istMuster(a)) out.push(R('g', 'Größe', { min: 3, max: 200, log: true, fmt: (v) => Math.round(v) }), a !== 'karo' && R('w', 'Winkel', grad), a === 'karo' && R('w', 'Winkel', { ...grad, max: 90 }), R('d', INHALTE[a].staerke || 'Strichstärke', { min: 2, max: 100, fmt: (v) => v + ' %', von: (v) => Math.round(v * 100), nach: (v) => v / 100 }));
    if (a === 'motiv') out.push(seg('Anordnung', [['kachel', 'Kacheln'], ['versetzt', 'Versetzt'], ['passt', 'Einpassen']], W.passt, (v) => { W.passt = v; T.aendere(W, null, ['p']); neu(); }), W.passt !== 'passt' && [R('mg', 'Größe', { min: 6, max: 600, log: true, fmt: (v) => Math.round(v) }), R('ab', 'Abstand', { min: 0, max: 100, fmt: (v) => v + ' %', von: (v) => Math.round(v * 100), nach: (v) => v / 100 })], R('mw', 'Winkel', { min: -180, max: 180, fmt: (v) => v + '°' }));
    if (wahl) out.push(nimm); else {
      const G = F.grenze, S2 = (k, n, o) => slider(n, { ...o, value: k === 'schwelle' ? F.schwelle[G] : F[k], on: (v) => { if (k === 'schwelle') F.schwelle[G] = v; else F[k] = v; app.save(); T.regle(k); if (k === 'schwelle') this.dock(); } });
      out.push(h('h3', {}, 'Grenze'), seg('Grenze', Object.entries(GRENZEN), G, (v) => { F.grenze = v; T.regle('grenze'); neu(); }), h('p', { class: 'note' }, { farbe: 'Füllt, was zusammenhängt und ähnlich aussieht wie die angetippte Stelle.', kanten: 'Läuft über weiche Übergänge hinweg und hält an harten Kanten. Gut für Aquarell und Fotos.', linien: 'Hält an allem Gezeichneten, gleich in welcher Farbe.' }[G]),
        S2('schwelle', { farbe: 'Schwellwert (Farbabstand)', kanten: 'Schwellwert (Härte der Kante)', linien: 'Schwellwert (Deckkraft der Linie)' }[G], { min: 1, max: 100, fmt: (v) => v + ' %' }), S2('luecke', 'Lücken schließen', { min: 0, max: 60, fmt: (v) => (+v ? `bis ${v} px` : 'aus') }), S2('rand', 'Rand überfüllen', { min: 0, max: 8, step: 0.5, fmt: (v) => String(v).replace('.', ',') + ' px' }),
        G === 'farbe' && toggle('Alle gleichen Farben', F.alle, (v) => { F.alle = v; app.save(); T.regle('alle'); }, 'Auch, wo sie nicht zusammenhängen'), seg('Quelle', [['alle', 'Alle Ebenen'], ['ebene', 'Diese Ebene']], F.quelle, (v) => { F.quelle = v; app.save(); T.regle('quelle'); }),
        toggle('Letzte Füllung nachregeln', F.mit, (v) => { F.mit = v; app.save(); }, 'Regler ändern sie gleich mit. Farbe und Inhalt tauschst du durch erneutes Antippen'));
    }
    male(); return out;
  },

  // ---------- Ornamente ----------
  /** Symmetrie wählen; 'aus' beendet das Vervielfachen */
  symmetrie(v) {
    const s = app.prefs.sym; if (s.art === v) return; app.symSchritt(); s.art = v; if (v !== 'aus') { s.x = app.view.cam.x; s.y = app.view.cam.y; if (app.prefs.tool !== 'stift') app.set('tool', 'stift'); } else if (app.prefs.tool === 'symmetrie') app.set('tool', 'stift');
    if (v === 'kachel' || v === 'hex') s.weite = 160 / app.view.cam.z; app.set('sym', s);
  },
  p_ornament() {
    const P = app.prefs, s = P.sym, out = [], upd = () => this.still(() => app.set('sym', P.sym)), box = h('div', { style: 'display:grid;gap:12px' });
    const symUI = () => {
      const R = (k, n, a, b, st = 1) => slider(n, { min: a, max: b, step: st, value: s[k], on: (v) => { app.symSchritt('sym-' + k); P.sym[k] = v; upd(); } });
      fill(box, { spiegel: [R('w', 'Winkel der Achse', 0, 179)], dreh: [R('n', 'Wiederholungen', 2, 48)], kaleido: [R('n', 'Segmente', 1, 24), R('w', 'Winkel der Achse', 0, 179)], kachel: [R('tiefe', 'Kacheln', 1, 6)], hex: [R('tiefe', 'Kacheln', 1, 6)], fraktal: [R('n', 'Arme', 1, 12), R('tiefe', 'Tiefe', 1, 16), R('faktor', 'Verkleinerung', 0.3, 0.97, 0.01), R('dreh', 'Drehung je Stufe', -180, 180)] }[s.art] || [],
        ['kachel', 'hex'].includes(s.art) && slider('Kachelgröße', { min: 20, max: 600, value: Math.round(s.weite * app.view.cam.z), on: (v) => { app.symSchritt('sym-weite'); P.sym.weite = v / app.view.cam.z; upd(); } }), s.art !== 'aus' && h('div', { class: 'row' }, tbtn('Symmetrie ausschalten', () => this.symmetrie('aus'), { icon: 'zu', class: 'pri' }), tbtn(mitAchse(s.art) ? 'Achse auf dem Blatt ziehen' : 'Mitte neu setzen', () => app.cmd.run('symachse'))));
    }; symUI();
    if (app.preview) return this.genForm();
    out.push(h('h3', {}, 'Symmetrie beim Zeichnen'), select('Art', SYMMETRIES, s.art, (v) => this.symmetrie(v)), box, h('h3', {}, 'Muster erzeugen'));
    out.push(h('div', { class: 'muster' }, GENERATORS.map((g) => tbtn(g.name, () => this.startGen({ kind: g.id, ...defaults(g.id) })))));
    return out;
  },
  /** Vorschau eines Generators auf dem Blatt starten (neu oder bestehendes Element bearbeiten) */
  /** Regler des Acryl-Spirographen. w: Bildpunkte je Maß der Figur */
  radForm(pr, w) {
    const ac = pr.el.ac, gi = ac.art !== 'ziehen', zi = ac.art !== 'giessen', again = () => this.panel('ornament', true), set = (o) => pr.neu({ ...pr.el, ac: { ...pr.el.ac, ...o } }, 'a' + Object.keys(o)), out = [], pz = (v) => v + ' %';
    const S = (n, k, o) => slider(n, { ...o, value: o.von ? o.von(ac[k]) : ac[k], on: (v) => set({ [k]: o.nach ? o.nach(v) : v }) }), hundert = { von: (v) => Math.round(v * 100), nach: (v) => v / 100, fmt: pz };
    const dicht = h('p', { class: 'note' }), hinweis = () => { const u = pr.rad?.zug, g = pr.rad?.guss, T = []; if (g && g[0] < g[1]) T.push(`Der Becher gießt ${g[0]} von ${g[1]} Umläufen.`); if (u && u[0] < u[1]) T.push(`Das Stäbchen zieht ${u[0]} von ${u[1]} Umläufen, mehr würde die Farbe zerreiben. Ein schmaleres Stäbchen oder weniger Zugkraft erlaubt mehr.`); dicht.hidden = !T.length; dicht.textContent = 'Diese Figur ist sehr dicht. ' + T.join(' '); };
    if (gi) {
      const F = ac.farben, name = (c) => FARBTOEPFE.find((f) => f[0] === c)?.[1] || NAMEN[c] || c, neu = (farben) => { set({ farben }); again(); };
      out.push(h('h3', {}, 'Gießen'), pr.rate = slider('Ausflussrate', { min: 5, max: 1000, log: true, value: ac.rate, fmt: (v) => Math.round(v) + ' %', on: (v) => { pr.rateFest = true; set({ rate: v }); } }), S('Becher leert sich', 'leer', { min: 0, max: 100, ...hundert, fmt: (v) => (+v ? 'um ' + v + ' %' : 'nicht') }),
        h('div', { class: 'napf acryl', role: 'group', 'aria-label': 'Farben zum Gießen' }, FARBTOEPFE.map(([c, n]) => h('button', { type: 'button', style: `background:${c}`, 'aria-label': n, title: n, 'aria-pressed': String(F.includes(c)), onclick: () => { pr.dazu(c); again(); } })), btn('pipette', app.cmd.hint('pipette'), () => pr.nimm('ac'))),
        h('div', { class: 'becher', role: 'group', 'aria-label': 'Farben im Becher' }, F.map((c, i) => h('button', { type: 'button', style: `background:${c}`, 'aria-label': `${name(c)} aus dem Becher nehmen`, title: F.length > 1 ? `${name(c)} herausnehmen` : name(c), disabled: F.length < 2, onclick: () => neu(F.filter((_, k) => k !== i)) }))),
        h('p', { class: 'note' }, F.length > 1 ? 'Die Farben fließen nacheinander. Tippe auf eine im Becher, um sie herauszunehmen.' : 'Tippe weitere Farben an, dann wechselt der Faden unterwegs die Farbe.'), F.length > 1 && S('Farbfolge wiederholen', 'wechsel', { min: 1, max: 24, fmt: (v) => v + ' ×' }));
    }
    if (zi) out.push(h('h3', {}, 'Ziehen'), S('Breite des Stäbchens', 'b', { min: 1, max: 25, step: 0.5, fmt: (v) => String(v).replace('.', ',') }), S('Zugkraft', 'kraft', { min: 5, max: 100, ...hundert }), ac.art === 'beides' && [S('Rad des Stäbchens (Zähne)', 'r2', { min: 5, max: 120 }), S('Loch des Stäbchens', 'd2', { min: 0.05, max: 1.6, step: 0.01 })]); out.push(dicht);
    const lage = (g, win) => { const m = pr.el.m, k = g / 200 / app.view.cam.z, a = (win * Math.PI) / 180; pr.neu({ ...pr.el, m: [k * Math.cos(a), k * Math.sin(a), -k * Math.sin(a), k * Math.cos(a), m[4], m[5]] }, 'lage'); }; let g = Math.round(200 * w), win = Math.round((Math.atan2(pr.el.m[1], pr.el.m[0]) * 180) / Math.PI + 360) % 360;
    out.push(h('h3', {}, 'Lage'), slider('Größe', { min: 40, max: 4000, value: Math.min(4000, Math.max(40, g)), log: true, fmt: (v) => Math.round(v) + ' px', on: (v) => { g = v; lage(g, win); } }), slider('Drehung', { min: 0, max: 359, value: win, fmt: (v) => v + '°', on: (v) => { win = v; lage(g, win); } }), h('p', { class: 'note' }, 'Auf dem Blatt ziehen, um die Figur zu verschieben. Sie bleibt nachträglich verstellbar.'), this.theorie('spirograph', 'Theorie: Spirograph mit Acryl')); pr.hinweis = hinweis; hinweis(); return out;
  },
  /** gen: neues Muster, edit: vorhandenes Ornament oder Guss mit Spirograph, art: gleich als Acryl ('giessen', 'ziehen', 'beides') */
  startGen(gen, edit, art) {
    const v = app.view, P = app.prefs, z = v.cam.z; app.preview?.cancel();
    const guss = edit?.t === 'a', pr = { edit, el: guss ? radAus(edit) : edit ? { ...edit } : { id: uid(), t: 'f', m: [1, 0, 0, 1, v.cam.x, v.cam.y], gen, k: P.color, f: null, s: 1, ...(art && { ac: radNeu(art) }) } };
    const rad = () => (pr.rad ||= new Radzeug(guss ? edit : null)), ohneRad = () => { if (!pr.rad) return; pr.rad.verdeckt(null); pr.rad.ende(); pr.rad = null; };
    const show = () => { if (pr.el.ac) v.live = { items: rad().zeige(pr.el, !!(pr.crank || pr.spielt)) }; else { ohneRad(); v.live = { items: [[pr.el]] }; } pr.hinweis?.(); v.request(); }; pr.show = show;
    // Jede Änderung am Muster lässt sich zurücknehmen. Ein Zug am Regler oder auf dem Blatt zählt als ein Schritt
    pr.davor = []; pr.danach = []; const loslassen = () => { pr.key = null; }, neu = (key, el) => { const t = performance.now(); if (key !== pr.key || t - pr.at > 1200 && !pr.haelt) { pr.davor.push(pr.el); } pr.key = key; pr.at = t; pr.danach = []; pr.el = el; show(); this.syncHead(); };
    const druck = () => { pr.haelt = true; pr.key = null; }, los = () => { pr.haelt = false; loslassen(); }; addEventListener('pointerdown', druck, true); addEventListener('pointerup', los, true); addEventListener('pointercancel', los, true);
    const hin = (von, nach) => { const e = von.pop(); if (!e) return false; nach.push(pr.el); pr.el = e; pr.key = null; pr.spielt = null; pr.crank = null; pr.pick = null; show(); if (this.open === 'ornament') this.panel('ornament', true); this.dock(); this.syncHead(); return true; };
    pr.neu = (el, key = null) => neu(key || 'w' + Math.random(), el); pr.undo = () => { if (!hin(pr.davor, pr.danach)) { pr.cancel(); app.toast(edit ? 'Bearbeiten beendet, das Muster ist wie vorher.' : 'Muster verworfen.'); } }; pr.redo = () => hin(pr.danach, pr.davor);
    // Solange niemand die Linienstärke verstellt, richtet sie sich nach der Figur: je dichter, desto feiner
    const passend = (e) => {
      if (edit || e.gen.kind !== 'spiro') return e; const px = 1 / Math.hypot(e.m[0], e.m[1]) / v.cam.z;
      return { ...e, ...(!pr.dickeFest && { s: Math.max(Math.min(1.3, strichFuer(e.gen, 0.14)), 0.6 * px) }), ...(e.ac && !pr.rateFest && { ac: { ...e.ac, rate: rateFuer(Math.max(strichFuer(e.gen, 0.3) / 2, 0.8 * px)) } }) };
    };
    pr.set = (g) => { const e = { ...pr.el, gen: { ...pr.el.gen, ...g } }; neu('g' + Object.keys(g), 't' in g && Object.keys(g).length === 1 ? e : passend(e)); pr.dicke?.set(pr.el.s * Math.hypot(pr.el.m[0], pr.el.m[1]) * v.cam.z); if (pr.el.ac) pr.rate?.set(pr.el.ac.rate); }; pr.patch = (o) => neu('p' + Object.keys(o), { ...pr.el, ...o });
    pr.move = (dx, dy) => { neu('m', { ...pr.el, m: mul(translate(dx, dy), pr.el.m) }); };
    // Pipette: Der nächste Druck auf das Blatt nimmt eine Farbe auf, statt die Figur zu verschieben. was: Linie (k), Füllung (f) oder Farbfaden (ac)
    pr.ziel = () => { const e = pr.el; return e.ac ? (e.ac.art === 'ziehen' ? null : 'ac') : e.k || !e.f ? 'k' : 'f'; };
    pr.nimm = (was = pr.ziel()) => {
      if (!was) { pr.pick = null; if (was !== null || pr.el.ac?.art === 'ziehen') app.toast('Das Stäbchen zieht nur und braucht keine Farbe.'); this.dock(); v.request(); return; }
      pr.pick = { name: { k: 'Linie', f: 'Füllung', ac: 'Farbfaden' }[was], c: was === 'ac' ? pr.el.ac.farben.at(-1) : pr.el[was] || P.color, farbe: (c) => { pr.pick.c = c; this.dock(); }, fertig: () => { const { c } = pr.pick; pr.pick = null; pr.key = null; app.setColor(c); if (was === 'ac') { if (pr.el.ac) pr.dazu(c); } else if (!pr.el.ac) pr.patch({ [was]: c }); if (this.open === 'ornament') this.panel('ornament', true); this.dock(); } }; this.dock(); v.request();
    };
    // Die erste gewählte Farbe ersetzt die mitgebrachten, weitere kommen in den Becher
    pr.dazu = (c) => { const F = pr.el.ac.farben; if (F.length < 8 || !pr.frisch) pr.neu({ ...pr.el, ac: { ...pr.el.ac, farben: pr.frisch ? [...F, c] : [c] } }, 'afarben'); pr.frisch = true; };
    const end = () => { pr.rad?.ende(); pr.rad = null; v.live = null; v.hidden = null; app.preview = null; removeEventListener('pointerdown', druck, true); removeEventListener('pointerup', los, true); removeEventListener('pointercancel', los, true); this.syncHead(); v.redraw(); if (this.open === 'ornament') this.panel('ornament', true); this.dock(); };
    pr.cancel = end; pr.done = () => {
      const e = pr.el, L = app.store.layer; if (isEmpty(localBox(e))) { app.toast('Dieses Muster enthält keine Linien.'); return; }
      if (!edit && (L.lock || !L.v)) { app.toast(L.lock ? 'Diese Ebene ist gesperrt.' : 'Diese Ebene ist ausgeblendet.'); return; }
      if (e.ac) { pr.crank = pr.spielt = null; if (rad().uebernimm(e)) { const auf = this.open === 'ornament'; end(); app.set('tool', 'acryl'); if (auf) this.panel('acryl'); } return; }
      if (edit) app.store.edit('Ornament ändern', (q) => (q.id === edit.id ? e : q)); else app.store.add([e], genOf(e.gen.kind).name); end(); app.store.select([e.id]); app.set('tool', 'auswahl');
    };
    pr.overlay = (x) => { if (!pr.pick && (pr.crank || pr.spielt) && pr.el.gen.kind === 'spiro') { if (pr.rad) this.gears(x, { ...pr.el, gen: pr.rad.raeder() }, pr.el.gen); else this.gears(x, pr.el); } };
    app.preview = pr; if (edit && !guss) { v.hidden = new Set([edit.id]); v.redraw(); } this.panel('ornament'); this.dock();
    // Muster in den freien Teil des Blatts legen, nicht unter die Tafel
    const [x0, y0, x1, y1] = this.frei(), [mx, my] = v.toWorld((x0 + x1) / 2 - (v.left || 0), (y0 + y1) / 2 - (v.top || 0));
    if (edit) { const [sx, sy] = v.toScreen(edit.m[4], edit.m[5]); if (sx < x0 || sx > x1 || sy < y0 || sy > y1) v.setCam({ x: v.cam.x + edit.m[4] - mx, y: v.cam.y + edit.m[5] - my }); }
    else { const k = (0.42 * Math.max(120, Math.min(x1 - x0, y1 - y0, 760))) / 100 / z; pr.el = { ...pr.el, m: [k, 0, 0, k, mx, my], s: (pr.stift = Math.max(0.05, app.size / k / z)) }; pr.el = passend(pr.el); this.panel('ornament', true); } pr.passend = passend;
    show(); if (pr.el.ac) this.panel('ornament', true);
  },
  /** Zahnräder zum gezeichneten Teil: rechnet im Maß des Musters, damit auch gedrehte und gespiegelte passen */
  gears(x, el, ganz = el.gen) {
    const q = el.gen, st = spiroAt(q), V = mul(app.view.matrix(), el.m), u = 100 / genOf('spiro').unit(ganz), px = 1 / (Math.hypot(V[0], V[1]) * u);
    x.save(); x.transform(...V); x.scale(u, u); x.rotate(st.rot);
    const gear = (X, Y, r, n, a, innen) => { const t = Math.min(2.2, r * 0.12) * (innen ? -1 : 1); x.beginPath(); for (let i = 0; i < n; i++) for (const [o, k] of [[-0.3, 0], [-0.14, 1], [0.14, 1], [0.3, 0]]) { const b = a + ((i + o) / n) * 2 * Math.PI, R = r + t * (k - 0.5); x.lineTo(X + Math.cos(b) * R, Y + Math.sin(b) * R); } x.closePath(); };
    x.strokeStyle = 'rgba(47,85,212,.55)'; x.lineWidth = 1.3 * px; gear(0, 0, q.R, q.R, 0, q.art !== 'aussen'); x.stroke();
    gear(st.cx, st.cy, q.r, q.r, st.w, false); x.fillStyle = 'rgba(47,85,212,.09)'; x.fill(); x.stroke();
    x.beginPath(); x.moveTo(st.cx, st.cy); x.lineTo(st.x, st.y); x.stroke(); x.beginPath(); x.arc(st.x, st.y, 5 * px, 0, 7); x.fillStyle = '#d23c32'; x.fill(); x.restore();
  },
  genForm() {
    const pr = app.preview, G = genOf(pr.el.gen.kind), q = pr.el.gen, again = () => this.panel('ornament', true), out = [];
    const ac = pr.el.ac, wahl = G.id === 'spiro' && (!pr.edit || pr.edit.t === 'a');
    if (wahl) out.push(seg('Zeichnen mit', [...(pr.edit ? [] : [['linie', 'Linie']]), ...Object.entries(RADARTEN)], ac?.art || 'linie', (v) => { const { ac: alt, ...ohne } = pr.el; pr.crank = pr.spielt = null; pr.neu(pr.passend(v === 'linie' ? ohne : { ...ohne, ac: alt ? { ...alt, art: v } : radNeu(v) })); pr.pick = null; again(); this.dock(); }), ac && h('p', { class: 'note' }, { giessen: 'Die Zahnräder führen den Becher und legen Farbfäden. In langsamen Bögen fließt mehr heraus, auf schnellen Strecken weniger.', ziehen: 'Die Zahnräder führen ein Stäbchen durch die nasse Farbe unter der Figur.', beides: 'Erst werden Fäden gegossen, dann zieht das Stäbchen auf einer zweiten Bahn hindurch.' }[ac.art]));
    if (!pr.edit || pr.edit.t !== 'a') out.push(select('Muster', Object.fromEntries(GENERATORS.map((g) => [g.id, g.name])), G.id, (v) => { pr.crank = pr.spielt = null; const { ac: _, ...ohne } = pr.el; pr.neu(pr.passend({ ...(v === 'spiro' ? pr.el : ohne), gen: { kind: v, ...defaults(v) }, ...(!pr.dickeFest && { s: pr.stift }) })); again(); }));
    if (G.hint) out.push(h('p', { class: 'note' }, G.hint));
    for (const p of G.params) {
      if (p.only && !p.only(q)) continue;
      if (p.options) out.push(select(p.name, p.options, q[p.key], (v) => { const n = { ...pr.el.gen, [p.key]: v }; G.preset?.(n, p.key); pr.set(n); again(); }));
      else if (p.text) out.push(h('label', { class: 'fld' }, h('span', {}, p.name), h('input', { type: 'text', value: q[p.key], spellcheck: 'false', oninput: (e) => pr.set(cleanGen({ ...pr.el.gen, [p.key]: e.target.value })) })));
      else if (!p.data) { const max = p.grenze?.(q) ?? p.max, s = slider(p.name, { min: p.min, max, step: p.step, value: Math.min(q[p.key], max), fmt: p.key === 't' ? (v) => Math.round(v * 100) + ' %' : undefined, on: (v) => { pr.set({ [p.key]: v }); if (p.regelt) again(); } }); if (p.key === 't') pr.regler = s; out.push(s); }
    }
    if (G.id === 'motiv') out.push(tbtn('Aus Auswahl übernehmen', () => app.cmd.run('motiv')));
    const dreh = (t) => { pr.set({ t }); pr.regler?.set(t); };
    if (G.id === 'spiro') out.push(h('div', { class: 'row' }, tbtn(pr.crank ? 'Kurbeln beenden' : 'Von Hand kurbeln', () => {
      pr.spielt = null; if (pr.crank) { pr.crank = null; pr.set({ t: 1 }); } else { pr.crank = (d) => { const e = pr.el.gen; dreh(Math.max(0, Math.min(1, e.t + d / (2 * Math.PI * (pr.rad ? pr.rad.drehungen(pr.el) : umlaeufe(e) * e.lagen))))); }; pr.set({ t: 0 }); app.toast('Auf dem Blatt im Kreis ziehen, um das Rad zu drehen.'); } again();
    }, { icon: 'kurbel' }), tbtn('Abspielen', () => {
      let t0; const lauf = (pr.spielt = {}), dauer = Math.min(16000, 2500 + (pr.rad ? pr.rad.gesamt() : umlaeufe(pr.el.gen) * pr.el.gen.lagen) * 350); if (pr.crank) { pr.crank = null; again(); }
      const f = (n) => { if (app.preview !== pr || pr.spielt !== lauf) return; t0 ??= n; const t = Math.min(1, (n - t0) / dauer); dreh(t); if (t === 1) { pr.spielt = null; if (pr.rad) pr.show(); } if (t < 1) requestAnimationFrame(f); }; requestAnimationFrame(f);
    })));
    const w = Math.hypot(pr.el.m[0], pr.el.m[1]) * app.view.cam.z;
    if (ac) { out.push(...this.radForm(pr, w)); return out; }
    out.push(pr.dicke = slider('Linienstärke', { fmt: (v) => (+v).toLocaleString('de', { maximumFractionDigits: +v < 10 ? 1 : 0 }), min: 0.2, max: 40, value: Math.min(40, Math.max(0.2, pr.el.s * w)), log: true, on: (v) => { pr.dickeFest = true; pr.patch({ s: v / w }); } }), h('div', { class: 'farbe', style: 'flex-wrap:wrap' }, ...[['k', 'Linie'], ['f', 'Füllung']].map(([k, n]) => { const i = h('input', { type: 'color', value: pr.el[k] || (k === 'f' ? '#a9bcff' : '#1f2a6b'), 'aria-label': n }), t = h('input', { type: 'checkbox', 'aria-label': n + ' an' }); t.checked = !!pr.el[k]; const f = () => pr.patch({ [k]: t.checked ? i.value : null }); i.addEventListener('input', () => { t.checked = true; f(); }); t.addEventListener('change', f); return h('div', { class: 'row', style: 'gap:6px' }, h('label', { class: 'row', style: 'gap:6px' }, t, n, i), btn('pipette', `${n}: Farbe vom Blatt aufnehmen`, () => pr.nimm(k))); })), h('p', { class: 'note' }, 'Auf dem Blatt ziehen, um das Muster zu verschieben.'));
    return out;
  },

  // ---------- Menüs ----------
  menu(x, y, items, knopf) {
    this.menuZu?.(); const C = app.cmd, von = document.activeElement, m = h('div', { class: 'menu', role: 'menu' });
    for (const it of items) { if (!it) { m.append(h('hr')); continue; } const [ic, id, label, cls] = it, c = C.map.get(id), k = c && C.keysOf(c)[0]; if (c?.when && !c.when()) continue; m.append(h('button', { type: 'button', role: 'menuitem', class: cls || '', onclick: () => { close(); if (typeof id === 'function') id(); else C.run(id); } }, icon(ic), h('span', {}, label || c.title), k ? h('kbd', {}, pretty(k)) : null)); }
    const host = document.querySelector('dialog[open]') || document.body; host.append(m); const r = m.getBoundingClientRect(); m.style.left = Math.max(8, Math.min(knopf ? x - r.width : x, innerWidth - r.width - 8)) + 'px'; m.style.top = Math.max(8, Math.min(y, innerHeight - r.height - 8)) + 'px';
    const off = (e) => { if (!m.contains(e.target) && !knopf?.contains(e.target)) close(); }, key = (e) => {
      const b = [...m.querySelectorAll('button')], i = b.indexOf(document.activeElement), n = { ArrowDown: i + 1, ArrowUp: i < 0 ? -1 : i - 1, Home: 0, End: -1 }[e.key];
      if (e.key === 'Escape' || e.key === 'Tab') close(); else if (n != null) b[(n + b.length) % b.length].focus(); else return; e.preventDefault(); e.stopPropagation();
    };
    const close = (this.menuZu = () => { const drin = m.contains(document.activeElement); this.menuZu = null; m.remove(); removeEventListener('pointerdown', off, true); removeEventListener('keydown', key, true); knopf?.setAttribute('aria-expanded', 'false'); if (drin && von?.isConnected) von.focus?.({ preventScroll: true }); }); addEventListener('pointerdown', off, true); addEventListener('keydown', key, true); knopf?.setAttribute('aria-expanded', 'true'); m.querySelector('button')?.focus({ preventScroll: true });
  },
  mainMenu(b) {
    if (this.menuZu) { this.menuZu(); return; } const r = b.getBoundingClientRect(); b.focus({ preventScroll: true });
    this.menu(r.right, r.bottom + 6, [['plus', 'neu'], ['stift', 'umbenennen'], ['galerie', 'galerie'], ['ordner', 'oeffnen'], ['datei', 'speichern'], null, ['verlauf', 'verlauf'], ['lineal', 'masse'], ['papier', 'papier'], ['vektor', 'vektorisieren'], ['schrift', 'transkribieren'], ['auge', 'zen'], null, ['zahnrad', 'einstellungen'], ['buch', 'theorie'], ['aktual', 'update'], ['plus', 'installieren'], ['kaefer', 'fehlerbericht']], b);
  },
  contextMenu(x, y) { this.menu(x, y, app.store.sel.size ? [['kopie', 'kopieren'], ['zu', 'ausschneiden'], ['einf', 'einfuegen'], ['doppelt', 'duplizieren'], null, ['gruppe', 'gruppieren'], ['loesen', 'aufloesen'], ['fuellen', 'fuellmotiv'], ['vorn', 'vorn'], ['hinten', 'hinten'], null, ['lineal', 'masse'], ['lineal', 'bemassung'], ['formen', 'formen'], ['schrift', 'transkribieren'], ['vektor', 'instriche'], null, ['weg', 'loeschen', null, 'red']] : [['letzter', 'letzter'], ['einf', 'einfuegen'], ['auswahl', 'alles'], ['undo', 'undo'], ['redo', 'redo'], ['verlauf', 'verlauf'], null, ['bild', 'w-bild'], ['papier', 'papier'], ['suche', 'palette']]); },
};
