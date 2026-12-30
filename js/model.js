// Dokumentmodell: unveränderliche Elemente, dadurch sind Rückgängig und Zwischenspeicher trivial.
// Elementtypen: s Strich · p Pfad · f Generator · i Bild · t Text · g Gruppe
import { mul, inv, apply, scaleOf, uid, I } from './geom.js';
import { flickenFuer } from './aquarell.js';
import { Verlauf } from './verlauf.js';
import { bilderIn } from './format.js';
import { bewegt } from './form.js';

export const newLayer = (n = 'Ebene 1') => ({ id: uid(), n, v: true, o: 1, lock: false, b: 'normal', items: [] });
export const newDoc = (name = 'Neues Gekrakel') => ({
  id: uid(), name, created: Date.now(), modified: Date.now(), paper: { k: 'kariert', c: '#ffffff' },
  layers: [newLayer()], assets: {}, cam: { x: 0, y: 0, z: 1 },
});

/** Wendet f auf alle Blätter (keine Gruppen) an; gibt bei Unverändertheit dasselbe Objekt zurück. */
export function mapLeaves(el, f) {
  if (el.t !== 'g') return f(el);
  let ch = false;
  const c = el.c.map((x) => { const y = mapLeaves(x, f); if (y !== x) ch = true; return y; });
  return ch ? { ...el, c } : el;
}
export function* leaves(el, m = I) {
  if (el.t === 'g') { const M = mul(m, el.m); for (const c of el.c) yield* leaves(c, M); } else yield [el, mul(m, el.m)];
}
/** Tiefe Kopie mit neuen IDs (Geometrie wird geteilt). */
export const reId = (el) => (el.t === 'g' ? { ...el, id: uid(), c: el.c.map(reId) } : { ...el, id: uid() });

export class Store extends EventTarget {
  /** Einstellungen, deren Änderung ein Schritt sein kann: Name -> {hol, setz} */
  einsteller = {};
  constructor(doc) { super(); this.load(doc); }
  load(doc) {
    this.doc = doc; this.verlauf = new Verlauf(doc); this.sel = new Set(); this.folge = [];
    this.active = doc.layers[doc.layers.length - 1].id; this.dirty = false; this.key = null;
    this.emit('load');
  }
  emit(type, detail) { this.dispatchEvent(new CustomEvent(type, { detail })); }
  get undoStack() { return this.verlauf.undo; }
  get redoStack() { return this.verlauf.redo; }
  get active() { return this.verlauf.aktiv; }
  set active(id) { this.verlauf.aktiv = id; }
  get layers() { return this.doc.layers; }
  get layer() { return this.layers.find((l) => l.id === this.active) || this.layers[this.layers.length - 1]; }

  /** Neuer Zustand. key fasst schnelle Folgeänderungen (z. B. Regler) zu einem Schritt zusammen. */
  commit(label, { layers = this.doc.layers, paper = this.doc.paper }, key = null, info = {}) {
    if (key && key === this.key) this.verlauf.weiter(); else this.verlauf.neu(label);
    this.key = key;
    this.doc.layers = layers; this.doc.paper = paper;
    this.touch(); this.emit('change', { label, ...info });
  }
  /** Merkt eine Einstellung (z. B. die Symmetrie) als Schritt. name: siehe einsteller, vor: Stand davor */
  einstellung(label, name, vor, key = null) {
    if (key && key === this.key) return; this.verlauf.neu(label, { s: name, vor });
    this.key = key; this.dirty = true; this.emit('change', { label, added: [] });
  }
  touch() { this.doc.modified = Date.now(); this.dirty = true; }
  /** Ein Schritt zurück (vor) oder nach vorn, ohne Bescheid zu sagen. Ergebnis: Name des Schritts, null wenn es keinen gibt, '' wenn er unlesbar ist */
  #tausch(vor) {
    const V = this.verlauf, [from, to] = vor ? [V.undo, V.redo] : [V.redo, V.undo], e = from.at(-1); if (!e) return null;
    // Lässt sich ein Schritt nicht lesen, sind auch alle dahinter unbrauchbar
    try { V.hol(e, vor); } catch (x) { from.length = 0; this.dirty = true; this.emit('kaputt', x); return ''; }
    from.pop(); const s = e.sch, E = this.einsteller[s.s]; to.push({ ...V.stand, sch: s }); if (E) { V.merke(s, vor ? 'nach' : 'vor', E.hol()); E.setz(s[vor ? 'vor' : 'nach']); }
    this.doc.layers = e.layers; this.doc.paper = e.paper; this.active = e.layers.some((l) => l.id === e.active) ? e.active : e.layers[e.layers.length - 1].id; return s.label;
  }
  #swap(vor) { const n = this.#tausch(vor); if (n === null) return n; this.key = null; this.prune(); this.touch(); this.emit('change', { label: n || 'Verlauf' }); return n; }
  /** Springt zum Stand nach i Schritten */
  gehe(i) {
    const V = this.verlauf, vor = i < V.pos; let n = 0; if (i === V.pos) return false; V.packe();
    while (V.pos !== i && this.#tausch(vor)) if (++n % 50 === 0) { V.lass(V.undo); V.lass(V.redo); }
    this.key = null; this.prune(); this.touch(); this.emit('change', { label: 'Verlauf' }); return true;
  }
  /** Holt die andere Fassung k, die am Stand i begann, und zeigt ihr Ende */
  andereFassung(i, k) { const V = this.verlauf; this.gehe(i); if (V.pos !== i) return; const n = V.wechsle(k); if (n) this.gehe(i + n); }
  undo() { return this.#swap(true); }
  redo() { return this.#swap(false); }
  /** Vergisst alle Schritte und die Bilder, die nur noch sie gebraucht haben */
  ohneVerlauf() { const a = this.active; this.verlauf = new Verlauf(this.doc); this.verlauf.aktiv = this.doc.layers.some((l) => l.id === a) ? a : this.doc.layers.at(-1).id; this.key = null; const da = bilderIn(this.layers); this.doc.assets = Object.fromEntries(Object.entries(this.doc.assets).filter(([k]) => da.has(k))); this.touch(); this.emit('change', { label: 'Verlauf löschen', added: [] }); }

  // ---------- Elemente ----------
  /** Merkt sich, woran zuletzt gezeichnet wurde */
  merke(id) { if (id) { this.folge.push(id); if (this.folge.length > 400) this.folge.shift(); } }
  /** Auswählbare Elemente, das zuletzt gezeichnete zuerst. Was nicht aus dieser Sitzung stammt, folgt nach Lage: aktive Ebene, dann von oben nach unten. */
  zuletzt() {
    const da = new Map(), frei = (l) => l.v && !l.lock, L = this.layer;
    for (const l of [L, ...this.layers.filter((l) => l !== L).reverse()]) if (frei(l)) for (let i = l.items.length - 1; i >= 0; i--) da.set(l.items[i].id, l.items[i]);
    const neu = [...new Set(this.folge.slice().reverse())].filter((id) => da.has(id)), alt = new Set(neu);
    return [...neu, ...[...da.keys()].filter((id) => !alt.has(id))];
  }
  add(items, label = 'Zeichnen') {
    const L = this.layer; this.merke(items.at(-1)?.id);
    this.commit(label, { layers: this.layers.map((l) => (l === L ? { ...l, items: l.items.concat(items) } : l)) }, null, { added: items, layer: L.id });
  }
  /** fn(el, layer) -> el | null (löschen) | Array (ersetzen). Gesperrte/unsichtbare Ebenen bleiben unberührt. */
  edit(label, fn, key = null) {
    let any = false;
    const layers = this.layers.map((l) => {
      if (l.lock || !l.v) return l;
      let ch = false; const items = [];
      for (const el of l.items) {
        const r = fn(el, l);
        if (r === el) { items.push(el); continue; }
        ch = true; if (Array.isArray(r)) items.push(...r); else if (r) items.push(r);
      }
      if (ch) { any = true; return { ...l, items }; }
      return l;
    });
    if (any) { this.commit(label, { layers }, key); this.prune(); }
    return any;
  }
  editSel(label, fn, key) { return this.edit(label, (el, l) => (this.sel.has(el.id) ? fn(el, l) : el), key); }
  setProps(label, props, key, test = () => true) { return this.editSel(label, (el) => mapLeaves(el, (x) => (test(x) ? { ...x, ...(typeof props === 'function' ? props(x) : props) } : x)), key); }
  selected() {
    const o = [];
    for (const l of this.layers) if (l.v && !l.lock) for (const el of l.items) if (this.sel.has(el.id)) o.push(el);
    return o;
  }
  select(ids) { this.sel = new Set(ids); this.key = null; this.emit('select'); }
  prune() {
    if (!this.sel.size) return;
    const live = new Set(this.selected().map((e) => e.id));
    if (live.size !== this.sel.size) { this.sel = live; this.emit('select'); }
  }
  transformSel(M, label = 'Transformieren', key) { const eine = this.sel.size === 1; return this.editSel(label, (el) => (eine ? bewegt(el, M) : { ...el, m: mul(M, el.m) }), key); }
  removeSel() { return this.editSel('Löschen', () => null); }
  group() {
    const s = this.selected(); if (s.length < 2) return false;
    // Gruppe landet auf der Ebene des obersten gewählten Elements
    const top = s[s.length - 1], g = { id: uid(), t: 'g', m: I, c: s };
    this.edit('Gruppieren', (el) => (el === top ? g : this.sel.has(el.id) ? null : el));
    this.select([g.id]); return true;
  }
  ungroup() {
    const ids = [];
    const ok = this.editSel('Gruppe auflösen', (el) => {
      if (el.t !== 'g') { ids.push(el.id); return el; }
      return el.c.map((c) => { const n = { ...c, id: uid(), m: mul(el.m, c.m) }; if (el.o != null) n.o = (c.o ?? 1) * el.o; if (el.weg) { const J = inv(c.m), k = scaleOf(J), w = []; for (let i = 0; i < el.weg.length; i += 3) w.push(...apply(J, el.weg[i], el.weg[i + 1]), el.weg[i + 2] * k); n.weg = w.concat(c.weg || []); } const fl = el.n && el.fl && flickenFuer(el, c); if (fl) n.fl = fl; ids.push(n.id); return n; });
    });
    if (ok) this.select(ids);
    return ok;
  }
  order(dir) {
    const S = this.sel;
    const layers = this.layers.map((l) => {
      if (l.lock || !l.v || !l.items.some((e) => S.has(e.id))) return l;
      let it = l.items.slice();
      if (dir === 'top') it = [...it.filter((e) => !S.has(e.id)), ...it.filter((e) => S.has(e.id))];
      else if (dir === 'bottom') it = [...it.filter((e) => S.has(e.id)), ...it.filter((e) => !S.has(e.id))];
      else if (dir === 'up') { for (let i = it.length - 2; i >= 0; i--) if (S.has(it[i].id) && !S.has(it[i + 1].id)) [it[i], it[i + 1]] = [it[i + 1], it[i]]; }
      else for (let i = 1; i < it.length; i++) if (S.has(it[i].id) && !S.has(it[i - 1].id)) [it[i], it[i - 1]] = [it[i - 1], it[i]];
      return { ...l, items: it };
    });
    this.commit('Reihenfolge', { layers });
  }
  moveToLayer(id) {
    const s = this.selected(), T = this.layers.find((l) => l.id === id);
    if (!s.length || !T || T.lock) return false;
    const src = new Set(s);
    this.commit('Auf Ebene verschieben', { layers: this.layers.map((l) => { const it = l.items.filter((e) => !src.has(e)); return l.id === id ? { ...l, items: it.concat(s) } : it.length === l.items.length ? l : { ...l, items: it }; }) });
    this.prune(); return true;
  }

  // ---------- Ebenen ----------
  setActive(id) { this.active = id; this.emit('layers'); }
  addLayer() {
    const n = newLayer('Ebene ' + (this.layers.length + 1)), i = this.layers.findIndex((l) => l.id === this.layer.id), a = this.layers.slice();
    a.splice(i + 1, 0, n); this.commit('Neue Ebene', { layers: a }); this.setActive(n.id); return n;
  }
  patchLayer(id, props, label = 'Ebene ändern', key) { this.commit(label, { layers: this.layers.map((l) => (l.id === id ? { ...l, ...props } : l)) }, key); this.prune(); }
  removeLayer(id) {
    if (this.layers.length < 2) return false;
    const i = this.layers.findIndex((l) => l.id === id), a = this.layers.filter((l) => l.id !== id);
    this.commit('Ebene löschen', { layers: a });
    if (this.active === id) this.setActive(a[Math.max(0, i - 1)].id);
    this.prune(); return true;
  }
  moveLayer(id, to) {
    const a = this.layers.slice(), i = a.findIndex((l) => l.id === id);
    to = Math.max(0, Math.min(a.length - 1, to)); if (i < 0 || i === to) return;
    const [l] = a.splice(i, 1); a.splice(to, 0, l); this.commit('Ebenen sortieren', { layers: a });
  }
  duplicateLayer(id) {
    const i = this.layers.findIndex((l) => l.id === id), l = this.layers[i], n = { ...l, id: uid(), n: l.n + ' Kopie', items: l.items.map(reId) }, a = this.layers.slice();
    a.splice(i + 1, 0, n); this.commit('Ebene duplizieren', { layers: a }); this.setActive(n.id);
  }
  /** Warum sich die Ebene nicht nach unten vereinen lässt, ohne dass sich das Bild ändert; '' wenn es geht */
  mergeBlock(id) {
    const i = this.layers.findIndex((l) => l.id === id), u = this.layers[i], d = this.layers[i - 1];
    if (!u || !d) return 'Darunter ist keine Ebene.';
    for (const [l, n] of [[u, 'Diese Ebene'], [d, 'Die Ebene darunter']]) if (l.lock) return n + ' ist gesperrt.'; else if (!l.v) return n + ' ist ausgeblendet. Blende sie zuerst ein.';
    if (!u.items.length || !d.items.length) return '';
    for (const [l, n] of [[u, 'dieser Ebene'], [d, 'der Ebene darunter']]) if (l.b !== 'normal') return `Vereinen würde das Bild ändern: Stelle das Mischen ${n} zuerst auf „Normal“.`;
    return '';
  }
  mergeDown(id) {
    if (this.mergeBlock(id)) return false;
    const i = this.layers.findIndex((l) => l.id === id), u = this.layers[i], d = this.layers[i - 1], a = this.layers.slice();
    // Ist eine der Ebenen leer, bleibt die andere mit Deckkraft und Mischen, wie sie ist. Sonst wandert die Deckkraft in eine Gruppe.
    const fold = (l) => (l.o < 1 ? [{ id: uid(), t: 'g', m: I, c: l.items, o: l.o }] : l.items), one = !u.items.length ? d : !d.items.length ? u : null;
    a.splice(i - 1, 2, one ? { ...d, items: one.items, o: one.o, b: one.b } : { ...d, o: 1, items: [...fold(d), ...fold(u)] });
    this.commit('Nach unten vereinen', { layers: a }); this.setActive(d.id); return true;
  }
  setPaper(p, key) { this.commit('Papier', { paper: { ...this.doc.paper, ...p } }, key); }
}
