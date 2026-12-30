// Kleine DOM-Helfer und Symbole.
export function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'class') e.className = v; else if (k === 'style') e.style.cssText = v;
    else if (k in e && !['list', 'form', 'type', 'role'].includes(k) && typeof v !== 'string') e[k] = v; else if (k === 'value') e.value = v; else e.setAttribute(k, v === true ? '' : v);
  }
  add(e, kids); return e;
}
export const add = (e, kids) => { for (const k of kids.flat(Infinity)) if (k != null && k !== false) e.append(k); return e; };
export const fill = (e, ...kids) => { e.replaceChildren(); return add(e, kids); };
const I = {
  stift: 'M4 20l1-4.5L16.2 4.3a1.8 1.8 0 012.6 0l.9.9a1.8 1.8 0 010 2.6L8.5 19 4 20zM14 6.5l3.5 3.5', radierer: 'M8.5 19.5l-4.3-4.3a1.7 1.7 0 010-2.4l8.6-8.6a1.7 1.7 0 012.4 0l4.6 4.6a1.7 1.7 0 010 2.4l-8.3 8.3zM8.5 8.5l7 7M8 20h12',
  form: 'M3.500 4.500h11v9h-11zM16 10.500a5 5 0 11-4.500 6.500', linie: 'M5 19L19 5', rect: 'M4 6h16v12H4z', oval: 'M12 6.500c5 0 8.500 2.300 8.500 5.500s-3.500 5.500-8.500 5.500S3.500 15.200 3.500 12 7 6.500 12 6.500z', kreis: 'M12 4a8 8 0 100 16 8 8 0 000-16z', lineal: 'M3 15.500L15.500 3 21 8.500 8.500 21zM6.500 12l2 2M9.500 9l3 3M12.500 6l2 2', rast: 'M5 4.500v14.500h14.500M5 11a8 8 0 018 8M16.500 4.500L8 16',
  pfeil: 'M6 3.500l12.500 9-5.800 1L16 20l-2.800 1.200-3.100-6.400L6 19z',
  letzter: 'M4 8V5h3M17 5h3v3M20 16v3h-3M7 19H4v-3M7 13.5c1.6-4.6 3.2-4.6 4.6-1.4s3.4 3.4 5.4-1.6',
  auswahl: 'M12 4.5c5 0 8 2.3 8 5.3s-3.3 5.2-8 5.2c-1 0-2-.1-2.9-.3M5.5 13C4.5 12.1 4 11 4 9.8c0-2.5 2.4-4.6 6-5.1M7.3 13.2a1.9 1.9 0 100 3.8 1.9 1.9 0 000-3.8zM8 17c.3 1.5-.3 2.7-2 3.5', hand: 'M8 12V6.2a1.5 1.5 0 013 0V11V4.7a1.5 1.5 0 013 0V11V6.2a1.5 1.5 0 013 0V13v-3a1.5 1.5 0 013 0v5c0 3.5-2.5 6-6 6h-1.5c-2.2 0-3.5-1-4.7-2.7L4.3 13.8a1.5 1.5 0 012.4-1.8L8 13.5',
  text: 'M5 7V5h14v2M12 5v14M9 19h6', bild: 'M4 5h16v14H4zM4 16l4.5-4.5 4 4 2.5-2.5 5 5M15.5 9.5h.01', ornament: 'M12 10.2Q8.4 6.8 12 2.8Q15.6 6.8 12 10.2M13.6 11.1Q14.7 6.3 20 7.4Q18.3 12.5 13.6 11.1M13.6 12.9Q18.3 11.5 20 16.6Q14.7 17.7 13.6 12.9M12 13.8Q15.6 17.2 12 21.2Q8.4 17.2 12 13.8M10.4 12.9Q9.3 17.7 4 16.6Q5.7 11.5 10.4 12.9M10.4 11.1Q5.7 12.5 4 7.4Q9.3 6.3 10.4 11.1',
  acryl: 'M5 3.5h9l-1 8H6zM14 5c3 .3 4.5 2 4.5 5v3M18.5 15.5c1 1.300 1.500 2 1.500 2.700a1.500 1.500 0 01-3 0c0-.7.5-1.400 1.500-2.700zM3.500 20.500c2-2 3.500 1 5.500-.500s3 .5 4.500.500',
  fuellen: 'M9.5 3l10 9.500-7.300 7a1.700 1.700 0 01-2.400 0L4.300 14a1.700 1.700 0 010-2.400L11.500 5M4.200 12.500h15M20.500 16c1 1.300 1.500 2 1.500 2.700a1.500 1.500 0 01-3 0c0-.7.500-1.400 1.500-2.700z',
  teller: 'M12 4a9 8 0 100 16c1.5 0 2-.9 1.6-2-.5-1.5.4-2.5 2-2.5H18c2 0 3-1.5 3-3.5C21 7.5 17 4 12 4zM8 9.5h.01M12 8h.01M16 9.8h.01M7.5 13.5h.01', pipette: 'M13 7l4 4M4 20l1-3.5 8.5-8.5 2.5 2.5L7.5 19 4 20zM14.5 6.5l2-2a1.8 1.8 0 012.6 0l.4.4a1.8 1.8 0 010 2.6l-2 2',
  undo: 'M8 5L4 9l4 4M4 9h10a5.5 5.5 0 010 11h-3', verlauf: 'M12 7.5V12l3 2M4.8 9.5A7.6 7.6 0 1112 19.6a7.6 7.6 0 01-7-4.6M4.5 5v4.7h4.7', redo: 'M16 5l4 4-4 4M20 9H10a5.5 5.5 0 000 11h3', suche: 'M10.5 4a6.5 6.5 0 100 13 6.5 6.5 0 000-13zM15.5 15.5L20 20', teilen: 'M12 15V3.5M8 7l4-3.5L16 7M6 11H5v9.5h14V11h-1', mehr: 'M5 12h.01M12 12h.01M19 12h.01',
  ebenen: 'M12 4l9 4.5-9 4.5-9-4.5zM3.5 12.5L12 17l8.5-4.5M3.5 16.5L12 21l8.5-4.5', auge: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 9.3a2.7 2.7 0 100 5.4 2.7 2.7 0 000-5.4z', augezu: 'M3 10c2 3 5 4.7 9 4.7s7-1.7 9-4.7M6 13.5L4.5 16M12 14.7V18M18 13.5l1.5 2.5',
  schloss: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 017 0v3', offen: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 016.8-1.2', plus: 'M12 5v14M5 12h14', weg: 'M5 7h14M10 7V4.5h4V7M7 7l1 13h8l1-13M10.5 11v5M13.5 11v5', hoch: 'M6 14l6-6 6 6', runter: 'M6 10l6 6 6-6', zu: 'M6 6l12 12M18 6L6 18',
  gruppe: 'M4 4h3M4 4v3M20 4h-3M20 4v3M4 20h3M4 20v-3M20 20h-3M20 20v-3M8 8h5v5H8zM11 13v3h5v-5h-3', loesen: 'M4 4h6v6H4zM14 14h6v6h-6zM14 5h5v5M10 19H5v-5', kopie: 'M8 8h12v12H8zM16 8V4H4v12h4', doppelt: 'M8 8h12v12H8zM16 8V4H4v12h4M14 11v6M11 14h6', einf: 'M8 5H5v15h14V5h-3M8 3.5h8v3.5H8z', vorn: 'M4 4h10v10H4zM18 10h2v10H10v-2', hinten: 'M10 10h10v10H10zM14 6V4H4v10h2', masse: 'M4 20L20 4M13 4h7v7M11 20H4v-7',
  schrift: 'M3 17c2 0 3-9 5-9s-1 9 1 9 2-5 4-5-.5 5 1.5 5S17 14 21 14M4 21h16', formen: 'M4 4h7v7H4zM16.5 4.5a3.5 3.5 0 100 7 3.5 3.5 0 000-7zM12 14l5 7H7z', kaefer: 'M8 9a4 4 0 018 0M7 9h10v5a5 5 0 01-10 0zM12 9v10M7 12H3.5M20.5 12H17M7 16l-3 2.5M17 16l3 2.5M8.5 5.5L7 4M15.5 5.5L17 4', zahnrad: 'M12 8.5a3.5 3.5 0 100 7 3.5 3.5 0 000-7zM12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M18.4 5.6l-1.8 1.8M7.4 16.6l-1.8 1.8',
  buch: 'M12 6.5C10 5 7 4.5 4 5v13c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5V5c-3-.5-6 0-8 1.5zM12 6.5v13',
  papier: 'M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6', datei: 'M12 4v11M8 11l4 4 4-4M5 19.5h14', ordner: 'M3.5 6h6l2 2.5h9V19h-17z', link: 'M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1', ok: 'M5 12.5l4.5 4.5L19 7.5', galerie: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z', kurbel: 'M12 4a8 8 0 108 8M12 9.5a2.5 2.5 0 100 5 2.5 2.5 0 000-5zM20 12V6M17 6h6', aktual: 'M19.5 9A8 8 0 005 8M4.5 15A8 8 0 0019 16M5 4v4h4M19 20v-4h-4', vektor: 'M5 17C5 9 9 6 17 6M3 15h4v4H3zM17 4h4v4h-4z',
};
export function icon(n) {
  const NS = 'http://www.w3.org/2000/svg', s = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'ic ic-' + n); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', I[n] || I.mehr); s.append(p); return s;
}
export const btn = (ic, label, onclick, extra = {}) => h('button', { type: 'button', 'aria-label': label, title: label, onclick, ...extra, class: 'ib ' + (extra.class || '') }, icon(ic));
export const tbtn = (label, onclick, extra = {}) => h('button', { type: 'button', onclick, ...extra, class: 'tb ' + (extra.class || '') }, extra.icon ? icon(extra.icon) : null, h('span', {}, label));
/** Regler mit Beschriftung und Wertanzeige */
export function slider(label, { min, max, step = 1, value, fmt = (v) => String(v).replace('.', ','), on, log = false }) {
  const to = (v) => (log ? (Math.log(v / min) / Math.log(max / min)) * 1000 : v), from = (v) => (log ? min * (max / min) ** (v / 1000) : +v);
  const out = h('output', {}, String(fmt(value))), i = h('input', { type: 'range', min: String(log ? 0 : min), max: String(log ? 1000 : max), step: String(log ? 1 : step), 'aria-label': label });
  i.value = String(to(value));
  const paint = () => { i.style.setProperty('--f', ((i.value - i.min) / (i.max - i.min)) * 100 + '%'); i.setAttribute('aria-valuetext', out.textContent); }; paint();
  i.addEventListener('input', () => { let v = from(i.value); if (log) v = v < 10 ? Math.round(v * 10) / 10 : Math.round(v); out.textContent = String(fmt(v)); paint(); on(v); });
  const el = h('label', { class: 'sl' }, h('span', {}, label), out, i);
  el.set = (v) => { i.value = String(to(v)); out.textContent = String(fmt(v)); paint(); }; el.input = i; return el;
}
export const seg = (label, opts, value, on) => {
  const box = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': label });
  const set = (v) => { for (const b of box.children) { const on = b.dataset.v === String(v); b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1; } };
  for (const [v, t] of opts) box.append(h('button', { type: 'button', role: 'radio', 'data-v': String(v), onclick: () => { set(v); on(v); } }, t)); set(value); box.set = set;
  box.addEventListener('keydown', (e) => {
    const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!d) return; e.preventDefault(); e.stopPropagation();
    const b = [...box.children], n = b[(b.indexOf(document.activeElement) + d + b.length) % b.length]; n.focus(); n.click();
  });
  return box;
};
export const toggle = (label, value, on, hint) => { const i = h('input', { type: 'checkbox', role: 'switch', onchange: () => on(i.checked) }); i.checked = !!value; return h('label', { class: 'tg' }, h('span', {}, label, hint ? h('small', {}, hint) : null), i); };
export const select = (label, opts, value, on) => { const s = h('select', { 'aria-label': label, onchange: () => on(s.value) }, Object.entries(opts).map(([v, t]) => h('option', { value: v }, t))); s.value = value; return h('label', { class: 'fld' }, h('span', {}, label), s); };
/** Modaler Dialog; schließt über Hintergrund und Escape */
export function dialog(title, cls, ...kids) {
  const d = h('dialog', { class: 'dlg ' + (cls || ''), 'aria-label': title });
  if (title) d.append(h('header', {}, h('h2', {}, title), btn('zu', 'Schließen', () => d.close())));
  const body = h('div', { class: 'body' }); d.append(body); add(body, kids); d.body = body;
  d.addEventListener('pointerdown', (e) => { if (e.target === d) { const r = d.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) d.close(); } });
  d.addEventListener('close', () => d.remove()); document.body.append(d); d.showModal(); return d;
}
export const ask = (title, text, okLabel, danger) => new Promise((ok) => { let r = false; const d = dialog(title, 'small', h('p', {}, text), h('footer', {}, tbtn('Abbrechen', () => d.close()), tbtn(okLabel, () => { r = true; d.close(); }, { class: danger ? 'pri red' : 'pri', autofocus: true }))); d.addEventListener('close', () => ok(r)); });
export const askText = (title, value, okLabel = 'Übernehmen') => new Promise((ok) => { let r = null; const i = h('input', { type: 'text', value, maxlength: '120' }), d = dialog(title, 'small', h('form', { onsubmit: (e) => { e.preventDefault(); r = i.value; d.close(); } }, i, h('footer', {}, tbtn('Abbrechen', () => d.close()), h('button', { class: 'tb pri' }, okLabel)))); i.select(); d.addEventListener('close', () => ok(r)); });
