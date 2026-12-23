// Gemeinsamer Anwendungszustand und Einstellungen.
import { BRUSHES } from './brushes.js';
const KEY = 'krakelo.prefs';
const base = {
  tool: 'stift', brush: 'feder', color: '#1f2a6b', sizes: Object.fromEntries(BRUSHES.map((b) => [b.id, b.size])), opacity: 1,
  level: 'auto', smooth: 0.35, wet: 0.5, wetMix: true, finger: 'auto', holdShape: true, tapUndo: true, theme: 'auto',
  selMode: 'lasso', eraser: 'teil', eraserSize: 24, debug: true, lastDoc: null, keys: {}, recent: [],
  sym: { art: 'aus', n: 8, tiefe: 4, faktor: 0.72, dreh: 30, weite: 160, x: 0, y: 0 }, trainer: [], intro: false,
};
const load = () => {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) || '{}');
    return { ...structuredClone(base), ...p, sizes: { ...base.sizes, ...p.sizes }, sym: { ...base.sym, ...p.sym } };
  } catch { return structuredClone(base); }
};
let timer;
export const app = new (class extends EventTarget {
  prefs = load(); store = null; view = null; assets = new Map(); preview = null; penSeen = false;
  set(k, v) { this.prefs[k] = v; this.save(); this.dispatchEvent(new CustomEvent('pref', { detail: k })); }
  save() { clearTimeout(timer); timer = setTimeout(() => this.flush(), 200); }
  flush() { try { localStorage.setItem(KEY, JSON.stringify(this.prefs)); } catch { /* Speicher voll oder gesperrt */ } }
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
