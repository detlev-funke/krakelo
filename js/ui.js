// Rahmen der Oberfläche: Kopfzeile, Werkzeuge, Dock und seitliche Tafeln.
import { h, add, fill, btn, tbtn, icon, slider, seg, toggle, select, askText } from './dom.js';
import { app } from './app.js';
import { BRUSHES, brushOf } from './brushes.js';
import { LEVELS, vectorize } from './vectorize.js';
import { PIGMENTS, isHex } from './color.js';
import { Plate } from './plate.js';
import { drawEl } from './scene.js';
import { leaves } from './model.js';
import { renderTo, docBox } from './view.js';
import { grow, isEmpty, uid, mul, translate } from './geom.js';
import { GENERATORS, genOf, defaults, cleanGen, SYMMETRIES } from './generators.js';
import { glyphStrokes, GLYPHS } from './recognize.js';
import { pretty } from './commands.js';

const $ = (id) => document.getElementById(id);
export const SWATCHES = ['#1f2a6b', '#000000', '#5b6275', '#ffffff', '#d23c32', '#f08a24', '#f6cf2d', '#5fa83b', '#0f7f6d', '#2f8fd6', '#2f55d4', '#7a45c2', '#cf3f8f', '#f4a6b7', '#a8dcc6', '#8a5a33'];
export const TOOLS = [['stift', 'Zeichnen'], ['radierer', 'Radieren'], ['auswahl', 'Auswählen'], ['hand', 'Verschieben'], null, ['text', 'Text setzen'], ['bild', 'Bild einfügen'], ['ornament', 'Ornamente'], ['teller', 'Mischteller']];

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
/** Zeichnet eine Strichprobe auf eine kleine Fläche */
const WOBBLE = (() => { const p = []; for (let i = 0; i <= 60; i++) { const t = i / 60; p.push(t * 100 + Math.sin(i * 2.7) * 1.3, Math.sin(t * 7.4) * 13 + Math.cos(i * 3.9) * 2.1 + Math.sin(i * 1.7) * 1.2, 0.18 + 0.75 * Math.sin(t * Math.PI)); } return p; })();
export function probeStroke(c, W, H, el, scale = 1) {
  const d = Math.min(2, devicePixelRatio || 1); c.width = W * d; c.height = H * d; const x = c.getContext('2d'), k = ((W * 0.8) / 100) * d;
  x.clearRect(0, 0, c.width, c.height); drawEl(x, { id: 'x', t: 's', p: WOBBLE.slice(), l: 3, g: 0.6, m: [1, 0, 0, 1, 0, 0], ...el, s: el.s * scale }, [k, 0, 0, k, W * 0.1 * d, (H / 2) * d], { w: c.width, h: c.height, dpr: d, assets: () => null, dark: document.documentElement.dataset.theme === 'dark' });
}
const inkOf = (c) => (document.documentElement.dataset.theme === 'dark' && ['#1f2a6b', '#000000'].includes(c) ? '#eaeefb' : document.documentElement.dataset.theme !== 'dark' && c === '#ffffff' ? '#c3cbdd' : c);

export const ui = {
  open: null, plate: null, els: {},
  init() {
    const C = app.cmd, root = $('ui');
    const name = h('button', { id: 'titel', title: 'Umbenennen', onclick: () => C.run('umbenennen') });
    const undo = btn('undo', 'Rückgängig', () => C.run('undo')), redo = btn('redo', 'Wiederholen', () => C.run('redo'));
    this.els = { name, undo, redo };
    add(root, [
      h('div', { id: 'kopf', class: 'bar' }, h('button', { class: 'marke', 'aria-label': 'Krakelo: alle Scribbles', title: C.hint('galerie'), onclick: () => C.run('galerie') }, wordmark()), name),
      h('div', { id: 'aktion', class: 'bar' }, undo, redo, btn('suche', C.hint('palette'), () => C.run('palette')), btn('ebenen', C.hint('ebenen'), () => C.run('ebenen'), { id: 'b-ebenen' }), btn('teilen', C.hint('teilen'), () => C.run('teilen')), btn('mehr', 'Menü', (e) => this.mainMenu(e.currentTarget))),
      h('div', { id: 'werkzeug', class: 'bar', role: 'toolbar', 'aria-label': 'Werkzeuge' }, TOOLS.map((t) => (t ? btn(t[0], C.hint('w-' + t[0]) || t[1], () => C.run('w-' + t[0]), { id: 't-' + t[0] }) : h('hr')))),
      h('div', { id: 'dock', class: 'bar', role: 'toolbar', 'aria-label': 'Einstellungen des Werkzeugs' }),
      h('div', { id: 'zoom', class: 'bar' }, h('button', { 'aria-label': 'Verkleinern', onclick: () => app.view.zoomAt(1 / 1.4) }, '−'), h('button', { id: 'zoomwert', title: C.hint('zoom100'), onclick: () => C.run('zoom100') }, '100 %'), h('button', { 'aria-label': 'Vergrößern', onclick: () => app.view.zoomAt(1.4) }, '+')),
      h('button', { id: 'zenaus', class: 'bar tb', onclick: () => C.run('zen') }, 'Oberfläche zeigen'),
      h('section', { id: 'panel', hidden: true }),
    ]);
    const S = app.store;
    S.addEventListener('change', () => { this.syncHead(); if (this.open === 'ebenen') this.panel('ebenen', true); });
    S.addEventListener('layers', () => { if (this.open === 'ebenen') this.panel('ebenen', true); });
    S.addEventListener('load', () => { this.syncHead(); this.dock(); if (this.open) this.panel(this.open, true); });
    S.addEventListener('select', () => this.dock());
    app.addEventListener('pref', (e) => { if (!this.lock) { this.dock(); if (['brush', 'color'].includes(e.detail) && ['pinsel', 'farbe'].includes(this.open)) this.panel(this.open, true); } if (e.detail === 'tool') { this.syncTools(); app.tools.updateCursor(); app.view.request(); } });
    app.view.addEventListener('cam', () => this.syncZoom());
    app.addEventListener('live', (e) => document.body.classList.toggle('malt', !!e.detail));
    this.syncHead(); this.syncTools(); this.syncZoom(); this.dock();
  },
  syncHead() { const S = app.store; this.els.name.textContent = S.doc.name; this.els.undo.disabled = !S.undoStack.length; this.els.redo.disabled = !S.redoStack.length; document.title = S.doc.name + ' – Krakelo'; },
  syncTools() { for (const t of TOOLS) if (t) $('t-' + t[0]).setAttribute('aria-pressed', String(app.prefs.tool === t[0] || this.open === t[0])); $('b-ebenen').setAttribute('aria-pressed', String(this.open === 'ebenen')); },
  syncZoom() {
    const z = app.view.cam.z * 100; let t;
    if (z >= 1e5 || z < 0.1) { const e = Math.floor(Math.log10(z)), m = (z / 10 ** e).toFixed(1).replace('.', ','); t = `${m}·10${[...String(e)].map((c) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[c] ?? '⁻').join('')} %`; } else t = `${z < 10 ? z.toFixed(1).replace('.', ',') : Math.round(z)} %`;
    $('zoomwert').textContent = t;
  },

  // ---------- Dock ----------
  /** Eigenschaften gelten für die Auswahl, sonst für den nächsten Strich */
  selStroke() { for (const e of app.store.selected()) for (const [l] of leaves(e)) if (l.t === 's') return l; return null; },
  dock() {
    const D = $('dock'), P = app.prefs, C = app.cmd, S = app.store, sel = S.sel.size && P.tool === 'auswahl';
    const cmd = (id, ic, label) => btn(ic, C.hint(id) || label, () => C.run(id));
    if (app.preview) { fill(D, tbtn('Einfügen', () => app.preview.done(), { icon: 'ok', class: 'pri' }), tbtn('Abbrechen', () => app.preview.cancel())); return; }
    if (sel) {
      const s = this.selStroke(), n = S.sel.size;
      fill(D, h('button', { class: 'dot', 'aria-label': 'Farbe der Auswahl', title: 'Farbe', style: `background:${s?.c || P.color}`, onclick: () => this.toggle('farbe') }), s && this.glattBtn(s.l, s.g), h('span', { class: 'sep' }),
        n > 1 && cmd('gruppieren', 'gruppe'), S.selected().some((e) => e.t === 'g') && cmd('aufloesen', 'loesen'), cmd('duplizieren', 'doppelt'), cmd('kopieren', 'kopie'), cmd('einfuegen', 'einf'), cmd('skalieren', 'masse'), cmd('vorn', 'vorn'), cmd('hinten', 'hinten'), h('span', { class: 'sep' }),
        s && cmd('formen', 'formen'), s && cmd('transkribieren', 'schrift'), S.selected().some((e) => e.t === 'i') && cmd('vektorisieren', 'vektor'), cmd('loeschen', 'weg'));
      return;
    }
    if (P.tool === 'auswahl') { fill(D, seg('Auswahlart', [['lasso', 'Lasso'], ['rect', 'Rahmen']], P.selMode, (v) => app.set('selMode', v)), cmd('alles', 'gruppe'), cmd('einfuegen', 'einf')); return; }
    if (P.tool === 'radierer') { fill(D, seg('Radierer', [['teil', 'Teilweise'], ['objekt', 'Ganze Striche']], P.eraser, (v) => app.set('eraser', v)), slider('Größe', { min: 4, max: 200, value: P.eraserSize, log: true, fmt: Math.round, on: (v) => { P.eraserSize = v; app.save(); app.view.request(); } })); return; }
    if (P.tool === 'symmetrie') { fill(D, h('p', { class: 'note', style: 'padding:0 10px' }, 'Tippe auf das Blatt, um die Mitte der Symmetrie zu setzen.')); return; }
    if (P.tool === 'pipette') { fill(D, h('span', { class: 'dot', style: `background:${P.color}` }), h('p', { class: 'note', style: 'padding:0 10px' }, 'Farbe vom Blatt aufnehmen')); return; }
    if (P.tool === 'hand') { fill(D, tbtn('Alles zeigen', () => C.run('zoomalles')), tbtn('100 %', () => C.run('zoom100'))); return; }
    const c = h('canvas'), br = brushOf(P.brush), max = br.kind === 'wash' || br.kind === 'spray' ? 300 : 160;
    const paint = () => probeStroke(c, 104, 42, { b: P.brush, c: inkOf(P.color), s: Math.min(app.size, br.max > 3 ? 7 : 26), o: P.opacity, w: P.wet }); paint();
    fill(D, P.tool === 'text' ? null : h('button', { class: 'pinselbtn', 'aria-label': `Stift: ${br.name}`, title: br.name + ' – Stift wählen', onclick: () => this.toggle('pinsel') }, c),
      h('button', { class: 'dot', 'aria-label': 'Farbe', title: C.hint('farbe'), style: `background:${P.color}`, onclick: () => this.toggle('farbe') }),
      P.tool !== 'text' && slider('Dicke', { min: 0.5, max, value: app.size, log: true, on: (v) => { this.lock = true; app.setSize(v); this.lock = false; paint(); } }),
      P.tool !== 'text' && this.glattBtn(P.level, P.smooth), P.sym.art !== 'aus' && P.tool !== 'text' && btn('ornament', 'Symmetrie: ' + SYMMETRIES[P.sym.art], () => this.toggle('ornament'), { 'aria-pressed': 'true' }));
  },
  glattBtn(l, g) {
    const c = h('canvas'); probeStroke(c, 62, 38, { b: 'fine', c: inkOf('#1f2a6b'), s: 4, l: l === 5 ? 4 : l, g });
    return h('button', { class: 'glatt', title: 'Vektorstufe und Glätte', 'aria-label': 'Vektorstufe und Glätte', onclick: () => this.toggle('glaette') }, c, h('span', {}, `${LEVELS.find((x) => x.id === l)?.name} · ${Math.round(g * 100)}`));
  },

  // ---------- Tafeln ----------
  toggle(id) { if (this.open === id) this.close(); else this.panel(id); },
  close() { if (app.preview) app.preview.cancel(); this.open = null; $('panel').hidden = true; this.syncTools(); },
  panel(id, keep) {
    const p = $('panel'), titles = { pinsel: 'Stifte und Pinsel', farbe: 'Farbe', glaette: 'Vektorstufe und Glätte', ebenen: 'Ebenen', ornament: 'Ornamente und Fraktale', teller: 'Aquarell-Mischteller', papier: 'Papier' };
    if (app.preview && id !== 'ornament') app.preview.cancel();
    const top = keep ? p.querySelector('.body')?.scrollTop : 0; this.open = id; p.hidden = false; p.className = id === 'teller' ? 'halb' : '';
    const body = h('div', { class: 'body' }); p.setAttribute('aria-label', titles[id]);
    fill(p, h('header', {}, h('h2', {}, titles[id]), btn('zu', 'Tafel schließen', () => this.close())), body); add(body, this['p_' + id]()); if (top) body.scrollTop = top; this.syncTools();
  },
  p_farbe() {
    const P = app.prefs, sel = app.store.sel.size && P.tool === 'auswahl', set = (c, key) => { if (sel) { app.recolor(c, key); app.prefs.color = c; app.save(); this.dock(); } else app.setColor(c); };
    const sw = (l) => h('div', { class: 'sw' }, l.map((c) => h('button', { type: 'button', style: `background:${c}`, 'aria-label': 'Farbe ' + c, 'aria-pressed': String(c === P.color), onclick: () => set(c) })));
    const inp = h('input', { type: 'color', value: P.color, 'aria-label': 'Eigene Farbe' }), hex = h('input', { type: 'text', value: P.color, maxlength: '7', 'aria-label': 'Hexwert', spellcheck: 'false' });
    inp.addEventListener('input', () => { hex.value = inp.value; this.lock = true; if (sel) app.recolor(inp.value, 'farbe'); else app.set('color', inp.value); this.lock = false; this.dock(); }); inp.addEventListener('change', () => set(inp.value, 'farbe'));
    hex.addEventListener('change', () => { const v = hex.value.startsWith('#') ? hex.value : '#' + hex.value; if (isHex(v)) set(v.toLowerCase()); else hex.value = P.color; });
    return [sw(SWATCHES), h('div', { class: 'farbe' }, inp, hex, btn('pipette', app.cmd.hint('pipette'), () => app.cmd.run('pipette'))), P.recent.length ? [h('h3', {}, 'Zuletzt benutzt'), sw(P.recent)] : null,
      slider('Deckkraft', { min: 5, max: 100, value: Math.round((sel ? app.store.selected()[0]?.o ?? 1 : P.opacity) * 100), fmt: (v) => v + ' %', on: (v) => { if (sel) app.store.editSel('Deckkraft', (e) => ({ ...e, o: v / 100 }), 'deckkraft'); else { this.lock = true; app.set('opacity', v / 100); this.lock = false; } } }), tbtn('Farben mischen', () => this.panel('teller'), { icon: 'teller' })];
  },
  p_pinsel() {
    const P = app.prefs, br = brushOf(P.brush);
    const list = h('div', { class: 'plist' }, BRUSHES.map((b) => { const c = h('canvas'); probeStroke(c, 130, 40, { b: b.id, c: inkOf(P.color), s: Math.min(P.sizes[b.id], b.max > 3 ? 6 : 20), w: P.wet }); return h('button', { type: 'button', 'aria-pressed': String(b.id === P.brush), onclick: () => { P.brush = b.id; app.set('tool', 'stift'); app.set('brush', b.id); } }, b.name, c); }));
    return [slider('Dicke', { min: 0.5, max: br.kind === 'wash' || br.kind === 'spray' ? 300 : 160, value: app.size, log: true, on: (v) => app.setSize(v) }), br.kind === 'wash' && this.washOpts(), list];
  },
  washOpts() { const P = app.prefs; return [slider('Wasser', { min: 0, max: 100, value: Math.round(P.wet * 100), fmt: (v) => v + ' %', on: (v) => { P.wet = v / 100; app.save(); } }), toggle('Nass in nass', P.wetMix, (v) => app.set('wetMix', v), 'Der Pinsel nimmt vorhandene Farbe auf')]; },
  p_glaette() {
    const P = app.prefs, sel = P.tool === 'auswahl' && this.selStroke(), cur = sel ? { l: sel.l, g: sel.g } : { l: P.level, g: P.smooth }, canv = [];
    const set = (key) => { if (sel) app.store.setProps('Glätte', { l: cur.l, g: cur.g }, key, (e) => e.t === 's'); else { this.lock = true; app.set('level', cur.l); app.set('smooth', cur.g); this.lock = false; } this.dock(); };
    const draw = () => canv.forEach(([c, id]) => probeStroke(c, 74, 44, { b: 'fine', c: inkOf('#1f2a6b'), s: 3.4, l: id === 5 ? 4 : id, g: cur.g }));
    const lv = h('div', { class: 'lvl' }, LEVELS.map((L) => { const c = h('canvas'); canv.push([c, L.id]); return h('button', { type: 'button', 'aria-pressed': String(cur.l === L.id), onclick: (e) => { cur.l = L.id; for (const b of lv.children) b.setAttribute('aria-pressed', String(b === e.currentTarget)); set(); } }, c, h('b', {}, L.name), h('small', {}, L.hint)); })); draw();
    return [h('p', { class: 'note' }, sel ? 'Gilt für die ausgewählten Striche. Die Rohdaten bleiben erhalten, du kannst jederzeit zurück.' : 'Gilt für neue Striche. Für vorhandene Striche: auswählen oder unten auf die Ebene anwenden.'),
      slider('Glätte', { min: 0, max: 100, value: Math.round(cur.g * 100), on: (v) => { cur.g = v / 100; set('glaette'); draw(); } }), lv,
      !sel && tbtn('Auf ganze Ebene anwenden', () => app.cmd.run('ebeneglaetten')), !sel && toggle('Halten für Form', P.holdShape, (v) => app.set('holdShape', v), 'Am Strichende kurz stillhalten: Linie, Kreis oder Rechteck rastet ein')];
  },
  p_papier() {
    const p = app.store.doc.paper; const i = h('input', { type: 'color', value: p.c, 'aria-label': 'Papierfarbe' }); i.addEventListener('input', () => app.store.setPaper({ c: i.value }, 'papier'));
    return [seg('Muster', [['kariert', 'Kariert'], ['liniert', 'Liniert'], ['punkte', 'Punkte'], ['blank', 'Blanko'], ['aquarell', 'Aquarell']], p.k, (k) => app.store.setPaper({ k })), h('div', { class: 'sw' }, ['#ffffff', '#fbf7ea', '#f0f4fa', '#e9f3ea', '#f7e6e6', '#d9c7a3', '#26304a', '#14161d'].map((c) => h('button', { type: 'button', style: `background:${c}`, 'aria-label': 'Papier ' + c, onclick: () => { app.store.setPaper({ c }); i.value = c; } }))), h('div', { class: 'farbe' }, i, h('span', { class: 'note' }, 'Eigene Papierfarbe'))];
  },

  // ---------- Ebenen ----------
  p_ebenen() {
    const S = app.store, act = S.layer, C = app.cmd, ul = h('ul', { class: 'lay' });
    const thumb = (l) => { const c = h('canvas', { width: 92, height: 72 }); let b = docBox(S.layers); if (!isEmpty(b) && l.items.length) { b = grow(b, (b[2] - b[0]) * 0.04); const t = renderTo([{ ...l, v: true }], S.doc.paper, b, 92 / Math.max(b[2] - b[0], ((b[3] - b[1]) * 92) / 72), (i) => app.image(i), { bg: false }); c.getContext('2d').drawImage(t, (92 - t.width) / 2, (72 - t.height) / 2); } return c; };
    [...S.layers].reverse().forEach((l) => {
      const grip = h('span', { class: 'griff', 'aria-hidden': 'true', title: 'Ziehen zum Sortieren' }, '⋮⋮');
      const li = h('li', { 'aria-current': String(l === act), 'data-id': l.id }, grip, thumb(l), h('button', { class: 'nm' + (l.v ? '' : ' aus'), title: 'Aktivieren; Doppelklick benennt um', onclick: () => S.setActive(l.id), ondblclick: async () => { const n = await askText('Ebene umbenennen', l.n); if (n?.trim()) S.patchLayer(l.id, { n: n.trim() }, 'Ebene umbenennen'); } }, l.n),
        btn(l.lock ? 'schloss' : 'offen', l.lock ? 'Entsperren' : 'Sperren', () => S.patchLayer(l.id, { lock: !l.lock }), { class: l.lock ? '' : 'aus' }), btn(l.v ? 'auge' : 'augezu', l.v ? 'Ausblenden' : 'Einblenden', () => S.patchLayer(l.id, { v: !l.v }), { 'data-auge': l.id }));
      grip.addEventListener('pointerdown', (e) => {
        e.preventDefault(); grip.setPointerCapture(e.pointerId); const items = [...ul.children]; let at = null;
        const mv = (m) => { at = items.findIndex((x) => { const r = x.getBoundingClientRect(); return m.clientY < r.top + r.height / 2; }); if (at < 0) at = items.length; items.forEach((x, i) => x.classList.toggle('ziel', i === at)); };
        const up = () => { grip.removeEventListener('pointermove', mv); items.forEach((x) => x.classList.remove('ziel')); if (at == null) return; const from = items.indexOf(li), to = at > from ? at - 1 : at; if (to !== from) S.moveLayer(l.id, S.layers.length - 1 - to); };
        grip.addEventListener('pointermove', mv); grip.addEventListener('pointerup', up, { once: true }); grip.addEventListener('pointercancel', () => { at = null; up(); }, { once: true });
      });
      ul.append(li);
    });
    return [h('div', { class: 'row', style: 'gap:2px' }, btn('plus', C.hint('ebeneneu'), () => C.run('ebeneneu')), btn('hoch', 'Ebene nach oben', () => C.run('ebenehoch')), btn('runter', 'Ebene nach unten', () => C.run('ebenerunter')), btn('doppelt', 'Ebene duplizieren', () => C.run('ebenedoppelt')), btn('datei', 'Nach unten vereinen', () => C.run('ebenevereinen')), btn('weg', 'Ebene löschen', () => C.run('ebeneweg'))), ul,
      slider('Deckkraft', { min: 0, max: 100, value: Math.round(act.o * 100), fmt: (v) => v + ' %', on: (v) => { const o = this.open; this.open = null; S.patchLayer(act.id, { o: v / 100 }, 'Deckkraft', 'lo' + act.id); this.open = o; } }),
      select('Mischen', { normal: 'Normal', multiply: 'Multiplizieren', screen: 'Aufhellen (negativ)', overlay: 'Überlagern', darken: 'Abdunkeln', lighten: 'Aufhellen' }, act.b, (b) => S.patchLayer(act.id, { b })), S.sel.size ? tbtn('Auswahl hierher verschieben', () => C.run('aufebene')) : null];
  },

  // ---------- Mischteller ----------
  p_teller() {
    const P = app.prefs, pl = (this.plate ||= new Plate()), c = h('canvas', { id: 'teller', width: pl.n, height: pl.n, 'aria-label': 'Mischteller' }), x = c.getContext('2d'), dot = h('span', { class: 'dot', style: `background:${P.color}` }), info = h('p', { class: 'note' }, 'Farbe antippen, auf dem Teller vermalen, nächste Farbe dazu. Der Pinsel übernimmt die Mischung.');
    pl.render(x); let last = null, moved = 0, run = false;
    const flow = () => { if (run) return; run = true; const t = () => { const a = pl.flow(); pl.render(x); if (a && c.isConnected) requestAnimationFrame(t); else { run = false; pl.store(); } }; requestAnimationFrame(t); };
    const at = (e) => { const r = c.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * pl.n, ((e.clientY - r.top) / r.height) * pl.n]; };
    const use = () => { const k = pl.color; if (!k) return; dot.style.background = k; this.lock = true; if (brushOf(P.brush).kind !== 'wash') P.brush = 'aqua'; P.tool = 'stift'; app.setColor(k); this.lock = false; this.dock(); this.syncTools(); app.tools.updateCursor(); };
    c.addEventListener('pointerdown', (e) => { c.setPointerCapture(e.pointerId); last = at(e); moved = 0; });
    c.addEventListener('pointermove', (e) => { if (!last) return; for (const q of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) { const p = at(q); moved += Math.hypot(p[0] - last[0], p[1] - last[1]); if (moved > 2) pl.drag(last[0], last[1], p[0], p[1]); last = p; } pl.render(x); if (pl.color) dot.style.background = pl.color; flow(); });
    c.addEventListener('pointerup', () => { if (last && moved <= 2) { if (!pl.pick(...last)) { pl.dab(...last); pl.dab(...last); pl.render(x); flow(); } } last = null; use(); }); c.addEventListener('pointercancel', () => { last = null; });
    const napf = h('div', { class: 'napf' }, PIGMENTS.map(([n, k]) => h('button', { type: 'button', style: `background:${k}`, 'aria-label': n, title: n, onclick: (e) => { for (const b of napf.children) b.setAttribute('aria-pressed', String(b === e.currentTarget)); pl.dip(k, P.wet); info.textContent = n + ' ist auf dem Pinsel.'; use(); } })));
    return [napf, c, h('div', { class: 'row' }, dot, h('div', { style: 'flex:1' }, info)), this.washOpts(), h('div', { class: 'row' }, tbtn('Pinsel auswaschen', () => { pl.rinse(); info.textContent = 'Der Pinsel ist sauber und nass. Damit lässt sich Farbe auf dem Teller verdünnen und verziehen.'; }), tbtn('Teller abwaschen', () => { pl.wash(); pl.render(x); })), app.store.doc.paper.k !== 'aquarell' && tbtn('Aquarellpapier auflegen', (e) => { app.store.setPaper({ k: 'aquarell', c: '#fdfbf5' }); e.currentTarget.remove(); })];
  },

  // ---------- Ornamente ----------
  p_ornament() {
    const P = app.prefs, s = P.sym, out = [], upd = () => { app.save(); this.dock(); app.view.request(); }, box = h('div', { style: 'display:grid;gap:12px' });
    const symUI = () => {
      const R = (k, n, a, b, st = 1) => slider(n, { min: a, max: b, step: st, value: s[k], on: (v) => { s[k] = v; upd(); } });
      fill(box, { dreh: [R('n', 'Wiederholungen', 2, 48)], kaleido: [R('n', 'Segmente', 1, 24)], kachel: [R('tiefe', 'Kacheln', 1, 6)], hex: [R('tiefe', 'Kacheln', 1, 6)], fraktal: [R('n', 'Arme', 1, 12), R('tiefe', 'Tiefe', 1, 16), R('faktor', 'Verkleinerung', 0.3, 0.97, 0.01), R('dreh', 'Drehung je Stufe', -180, 180)] }[s.art] || [],
        ['kachel', 'hex'].includes(s.art) && slider('Kachelgröße', { min: 20, max: 600, value: Math.round(s.weite * app.view.cam.z), on: (v) => { s.weite = v / app.view.cam.z; upd(); } }), s.art !== 'aus' && tbtn('Mitte neu setzen', () => { app.set('tool', 'symmetrie'); if (innerWidth <= 760) this.close(); }));
    }; symUI();
    out.push(h('h3', {}, 'Symmetrie beim Zeichnen'), select('Art', SYMMETRIES, s.art, (v) => { s.art = v; s.x = app.view.cam.x; s.y = app.view.cam.y; if (v === 'kachel' || v === 'hex') s.weite = 160 / app.view.cam.z; if (P.tool !== 'stift') app.set('tool', 'stift'); upd(); symUI(); }), box, h('h3', {}, 'Muster erzeugen'));
    if (!app.preview) out.push(h('div', { class: 'row' }, GENERATORS.map((g) => tbtn(g.name, () => this.startGen({ kind: g.id, ...defaults(g.id) })))));
    else out.push(...this.genForm());
    return out;
  },
  /** Vorschau eines Generators auf dem Blatt starten (neu oder bestehendes Element bearbeiten) */
  startGen(gen, edit) {
    const v = app.view, P = app.prefs, z = v.cam.z, k = (0.3 * Math.min(v.W, v.H)) / 100 / z; app.preview?.cancel();
    const pr = { edit, spin: 0, el: edit ? { ...edit } : { id: uid(), t: 'f', m: [k, 0, 0, k, v.cam.x, v.cam.y], gen, k: P.color, f: null, s: Math.max(0.05, app.size / k / z) } };
    const show = () => { v.live = { items: [[pr.el]] }; v.request(); };
    pr.set = (g) => { pr.el = { ...pr.el, gen: { ...pr.el.gen, ...g } }; show(); }; pr.patch = (o) => { pr.el = { ...pr.el, ...o }; show(); };
    pr.move = (dx, dy) => { pr.el = { ...pr.el, m: mul(translate(dx, dy), pr.el.m) }; show(); };
    const end = () => { v.live = null; v.hidden = null; app.preview = null; v.redraw(); if (this.open === 'ornament') this.panel('ornament', true); this.dock(); };
    pr.cancel = end; pr.done = () => { const e = pr.el; if (edit) app.store.edit('Ornament ändern', (q) => (q === edit ? e : q)); else app.store.add([e], genOf(e.gen.kind).name); end(); app.store.select([e.id]); app.set('tool', 'auswahl'); };
    pr.overlay = (x) => { if (pr.crank && pr.el.gen.kind === 'spiro') this.gears(x, pr.el); };
    app.preview = pr; if (edit) { v.hidden = new Set([edit.id]); v.redraw(); } show(); this.panel('ornament'); this.dock();
  },
  gears(x, el) {
    const q = el.gen, u = q.art === 'aussen' ? q.R + 2 * q.r : q.R, V = mul(app.view.matrix(), el.m), sc = (100 / u) * Math.hypot(V[0], V[1]), sg = q.art === 'aussen' ? 1 : -1, g = (a, b) => (b ? g(b, a % b) : a);
    const turns = q.r / g(q.R | 0, q.r | 0), prog = (q.t * q.lagen) % 1 || (q.t ? 1 : 0), t = prog * turns * 2 * Math.PI, D = q.R + sg * q.r, cx = V[4] + D * Math.cos(t) * sc, cy = V[5] + D * Math.sin(t) * sc, w = (t * D) / q.r, d = q.r * Math.max(0.01, q.d - Math.floor(q.t * q.lagen - 1e-9) * q.versatz) * sc;
    const gear = (X, Y, r, n, a) => { x.beginPath(); for (let i = 0; i < n * 2; i++) { const b = a + (i / (n * 2)) * 2 * Math.PI, k = r * (i % 2 ? 1 : 1 - Math.min(0.06, 3 / r)); x.lineTo(X + Math.cos(b) * k, Y + Math.sin(b) * k); } x.closePath(); x.stroke(); };
    x.strokeStyle = 'rgba(47,85,212,.55)'; x.lineWidth = 1.3; gear(V[4], V[5], q.R * sc, q.R, 0); x.fillStyle = 'rgba(47,85,212,.09)'; gear(cx, cy, q.r * sc, q.r, -w * sg * -1); x.fill();
    x.beginPath(); x.arc(cx - sg * d * Math.cos(w), cy - d * Math.sin(w), 5, 0, 7); x.fillStyle = '#d23c32'; x.fill();
  },
  genForm() {
    const pr = app.preview, G = genOf(pr.el.gen.kind), q = pr.el.gen, again = () => this.panel('ornament', true), out = [];
    out.push(select('Muster', Object.fromEntries(GENERATORS.map((g) => [g.id, g.name])), G.id, (v) => { pr.el = { ...pr.el, gen: { kind: v, ...defaults(v) } }; pr.crank = null; pr.set({}); again(); }));
    if (G.hint) out.push(h('p', { class: 'note' }, G.hint));
    for (const p of G.params) {
      if (p.only && !p.only(q)) continue;
      if (p.options) out.push(select(p.name, p.options, q[p.key], (v) => { const n = { ...pr.el.gen, [p.key]: v }; G.preset?.(n, p.key); pr.set(n); again(); }));
      else if (p.text) out.push(h('label', { class: 'fld' }, h('span', {}, p.name), h('input', { type: 'text', value: q[p.key], spellcheck: 'false', oninput: (e) => pr.set(cleanGen({ ...pr.el.gen, [p.key]: e.target.value })) })));
      else if (!p.data) out.push(slider(p.name, { min: p.min, max: p.max, step: p.step, value: q[p.key], on: (v) => pr.set({ [p.key]: v }) }));
    }
    if (G.id === 'motiv') out.push(tbtn('Aus Auswahl übernehmen', () => app.cmd.run('motiv')));
    if (G.id === 'spiro') out.push(h('div', { class: 'row' }, tbtn(pr.crank ? 'Kurbeln beenden' : 'Von Hand kurbeln', () => {
      if (pr.crank) { pr.crank = null; pr.set({ t: 1 }); } else {
        const g = (a, b) => (b ? g(b, a % b) : a); pr.crank = (d) => { const e = pr.el.gen, n = (e.r / g(e.R | 0, e.r | 0)) * e.lagen; pr.set({ t: Math.max(0, Math.min(1, e.t + d / (2 * Math.PI * n))) }); }; pr.set({ t: 0 }); app.toast('Auf dem Blatt im Kreis ziehen, um das Rad zu drehen.');
      } again();
    }, { icon: 'kurbel' }), tbtn('Abspielen', () => { let t0; const f = (n) => { if (app.preview !== pr) return; t0 ??= n; const t = Math.min(1, (n - t0) / 5000); pr.set({ t }); if (t < 1) requestAnimationFrame(f); }; requestAnimationFrame(f); })));
    const w = Math.hypot(pr.el.m[0], pr.el.m[1]) * app.view.cam.z;
    out.push(slider('Linienstärke', { min: 0.2, max: 40, value: Math.min(40, Math.max(0.2, pr.el.s * w)), log: true, on: (v) => pr.patch({ s: v / w }) }), h('div', { class: 'farbe' }, ...[['k', 'Linie'], ['f', 'Füllung']].map(([k, n]) => { const i = h('input', { type: 'color', value: pr.el[k] || (k === 'f' ? '#a9bcff' : '#1f2a6b'), 'aria-label': n }), t = h('input', { type: 'checkbox', 'aria-label': n + ' an' }); t.checked = !!pr.el[k]; const f = () => pr.patch({ [k]: t.checked ? i.value : null }); i.addEventListener('input', () => { t.checked = true; f(); }); t.addEventListener('change', f); return h('label', { class: 'row', style: 'gap:6px' }, t, n, i); })), h('p', { class: 'note' }, 'Auf dem Blatt ziehen, um das Muster zu verschieben.'));
    return out;
  },

  // ---------- Menüs ----------
  menu(x, y, items) {
    document.querySelector('.menu')?.remove(); const C = app.cmd, m = h('div', { class: 'menu', role: 'menu' });
    for (const it of items) { if (!it) { m.append(h('hr')); continue; } const [ic, id, label, cls] = it, c = C.map.get(id), k = c && C.keysOf(c)[0]; if (c?.when && !c.when()) continue; m.append(h('button', { type: 'button', role: 'menuitem', class: cls || '', onclick: () => { close(); if (typeof id === 'function') id(); else C.run(id); } }, icon(ic), h('span', {}, label || c.title), k ? h('kbd', {}, pretty(k)) : null)); }
    const host = document.querySelector('dialog[open]') || document.body; host.append(m); const r = m.getBoundingClientRect(); m.style.left = Math.max(8, Math.min(x, innerWidth - r.width - 8)) + 'px'; m.style.top = Math.max(8, Math.min(y, innerHeight - r.height - 8)) + 'px';
    const off = (e) => { if (!m.contains(e.target)) close(); }, key = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const b = [...m.querySelectorAll('button')], i = b.indexOf(document.activeElement); b[(i + (e.key === 'ArrowDown' ? 1 : -1) + b.length) % b.length].focus(); } };
    const close = () => { m.remove(); removeEventListener('pointerdown', off, true); removeEventListener('keydown', key, true); }; setTimeout(() => { addEventListener('pointerdown', off, true); addEventListener('keydown', key, true); }); m.querySelector('button')?.focus({ preventScroll: true });
  },
  mainMenu(b) {
    const r = b.getBoundingClientRect();
    this.menu(r.right - 240, r.bottom + 6, [['plus', 'neu'], ['galerie', 'galerie'], ['ordner', 'oeffnen'], ['datei', 'speichern'], null, ['papier', 'papier'], ['vektor', 'vektorisieren'], ['schrift', 'transkribieren'], ['auge', 'zen'], null, ['zahnrad', 'einstellungen'], ['aktual', 'update'], ['plus', 'installieren'], ['kaefer', 'fehlerbericht']]);
  },
  contextMenu(x, y) { this.menu(x, y, app.store.sel.size ? [['kopie', 'kopieren'], ['zu', 'ausschneiden'], ['einf', 'einfuegen'], ['doppelt', 'duplizieren'], null, ['gruppe', 'gruppieren'], ['loesen', 'aufloesen'], ['vorn', 'vorn'], ['hinten', 'hinten'], null, ['formen', 'formen'], ['schrift', 'transkribieren'], ['vektor', 'instriche'], null, ['weg', 'loeschen', null, 'red']] : [['einf', 'einfuegen'], ['auswahl', 'alles'], ['undo', 'undo'], ['redo', 'redo'], null, ['bild', 'w-bild'], ['papier', 'papier'], ['suche', 'palette']]); },
};
