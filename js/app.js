// Gemeinsamer Anwendungszustand und Einstellungen.
import { BRUSHES } from './brushes.js';
import { SYMMETRIES } from './generators.js';
const KEY = 'krakelo.prefs';
const base = {
  tool: 'stift', brush: 'feder', color: '#1f2a6b', sizes: Object.fromEntries(BRUSHES.map((b) => [b.id, b.size])), opacity: 1,
  level: 'auto', smooth: 0.35, wet: 0.5, wetMix: true, nei: 0, finger: 'auto', holdShape: true, tapUndo: true, theme: 'auto',
  acryl: { art: 'giessen', menge: 46, breite: 14, mi: 0.12, kr: 0.6, kamm: false, schicht: false, becher: ['#ffffff', '#1488c4', '#0c3a5c', '#f9a80c'] },
  fuellen: { inhalt: 'voll', c2: '#f6cf2d', grund: false, h: '#ffffff', g: 16, w: 45, d: 0.18, passt: 'kachel', mg: 80, mw: 0, ab: 0.1, grenze: 'farbe', schwelle: { farbe: 12, kanten: 10, linien: 35 }, luecke: 0, rand: 1.5, alle: false, quelle: 'alle', mit: true,
    nass: 0.6, kraft: 1, wolken: 0.5, zwei: false, gart: 'marmor', gfarben: ['#ffffff', '#1488c4', '#0c3a5c'], gg: 60, ab_rand: true, nr: 1, umart: 'auto', umraum: true },
  selMode: 'rect', /* 'rect': Pfeil, 'lasso' */ form: 'rect', rast: false, flucht: true, bemass: false, autosel: false, eraser: 'spur', eraserSize: 24, debug: true, lastDoc: null, keys: {}, recent: [],
  sym: { art: 'aus', n: 8, tiefe: 4, faktor: 0.72, dreh: 30, weite: 160, x: 0, y: 0, w: 90 }, trainer: [], intro: false,
};
const lesen = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
const load = () => {
  try {
    const p = lesen();
    return { ...structuredClone(base), ...p, sizes: { ...base.sizes, ...p.sizes }, sym: { ...base.sym, ...p.sym }, acryl: { ...base.acryl, ...p.acryl }, fuellen: { ...base.fuellen, ...p.fuellen, schwelle: { ...base.fuellen.schwelle, ...p.fuellen?.schwelle } } };
  } catch { return structuredClone(base); }
};
let timer, stand = {}; // stand: JSON je Einstellung beim letzten Abgleich mit dem Speicher
export const app = new (class extends EventTarget {
  prefs = load(); store = null; view = null; assets = new Map(); preview = null; penSeen = false;
  constructor() { super(); this.merken(); }
  set(k, v) { this.prefs[k] = v; this.save(); this.dispatchEvent(new CustomEvent('pref', { detail: k })); }
  save() { clearTimeout(timer); timer = setTimeout(() => this.flush(), 200); }
  merken() { stand = Object.fromEntries(Object.entries(this.prefs).map(([k, v]) => [k, JSON.stringify(v)])); }
  /** Schreibt nur, was dieser Tab geändert hat, damit er Änderungen aus anderen Tabs nicht zurückdreht */
  flush() {
    const p = lesen(); for (const [k, v] of Object.entries(this.prefs)) if (JSON.stringify(v) !== stand[k]) p[k] = v;
    try { localStorage.setItem(KEY, JSON.stringify(p)); this.merken(); } catch { /* Speicher voll oder gesperrt */ }
  }
  /** Vor jeder Änderung an der Symmetrie aufrufen: macht sie rückgängig machbar. alt: Stand davor, key fasst einen Reglerzug zusammen */
  symSchritt(key, alt = this.prefs.sym) { this.store.einstellung('Symmetrie ändern', 'sym', { ...alt }, key); }
  /** Setzt die Symmetrie aus dem Verlauf. Der kann aus einer fremden Datei stammen */
  setSym(v) { const s = { ...base.sym }; for (const k in s) if (k === 'art' ? Object.hasOwn(SYMMETRIES, v?.art) : Number.isFinite(v?.[k])) s[k] = v[k]; s.n = Math.min(64, Math.max(1, Math.round(s.n))); s.tiefe = Math.min(12, Math.max(1, Math.round(s.tiefe))); this.set('sym', s); }
  get size() { return this.prefs.sizes[this.prefs.brush]; }
  setSize(v) { this.prefs.sizes[this.prefs.brush] = v; this.save(); this.dispatchEvent(new CustomEvent('pref', { detail: 'size' })); }
  setColor(c) {
    const r = [c, ...this.prefs.recent.filter((x) => x !== c)].slice(0, 12); this.prefs.recent = r; this.set('color', c);
  }
  /** Zeichenfläche des Bild-Assets oder null, solange es lädt */
  image(id) {
    const c = this.assets.get(id); if (c) return c.width ? c : null;
    const a = this.store.doc.assets[id]; if (!a) return null;
    const im = new Image(); this.assets.set(id, { width: 0 });
    im.onload = () => { this.assets.set(id, im); this.view.redraw(); this.dispatchEvent(new Event('asset')); };
    im.src = a.src; return null;
  }
  async imageReady(id) {
    if (this.image(id)) return this.image(id);
    const im = new Image(); im.src = this.store.doc.assets[id].src; await im.decode(); this.assets.set(id, im); return im;
  }
})();
// Tastenkürzel gelten sofort in allen offenen Tabs
addEventListener('storage', (e) => {
  if (e.key !== KEY || JSON.stringify(app.prefs.keys) !== stand.keys) return;
  const keys = lesen().keys || {}, j = JSON.stringify(keys); if (j === stand.keys) return;
  stand.keys = j; app.prefs.keys = keys; app.dispatchEvent(new CustomEvent('pref', { detail: 'keys' }));
});
