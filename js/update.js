// Service Worker und Updateprüfung.
import { VERSION } from './version.js';
export class Updater extends EventTarget {
  state = 'idle'; reg = null; checked = 0;
  set(s) { this.state = s; this.dispatchEvent(new Event('state')); }
  async init() {
    if (!('serviceWorker' in navigator) || VERSION === 'dev') { this.set('aus'); return; }
    try {
      this.reg = await navigator.serviceWorker.register('./sw.js', { scope: './', updateViaCache: 'none' });
    } catch (e) { this.set('fehler'); console.warn(e); return; }
    const watch = (w) => { if (!w) return; const f = () => { if (w.state === 'installed' && navigator.serviceWorker.controller) this.set('bereit'); if (w.state === 'redundant' && this.state === 'laedt') this.set('fehler'); }; w.addEventListener('statechange', f); f(); };
    if (this.reg.waiting && navigator.serviceWorker.controller) this.set('bereit');
    watch(this.reg.installing); this.reg.addEventListener('updatefound', () => { if (navigator.serviceWorker.controller) this.set('laedt'); watch(this.reg.installing); });
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (this.applying) location.reload(); });
    setInterval(() => this.check(true), 30 * 60000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - this.checked > 5 * 60000) this.check(true); });
    addEventListener('online', () => this.check(true)); this.check(true);
  }
  /** Sucht nach einer neuen Version: 'bereit' | 'aktuell' | 'offline' | 'laedt' | 'aus' | 'fehler' */
  async check(quiet = false) {
    if (!this.reg) return this.state;
    if (this.reg.waiting) { this.set('bereit'); return 'bereit'; }
    if (!quiet) this.set('sucht');
    try { await this.reg.update(); } catch { const s = navigator.onLine === false ? 'offline' : 'fehler'; if (!quiet) this.set(s); return s; }
    this.checked = Date.now();
    const w = this.reg.installing;
    if (w) await new Promise((ok) => { const f = () => { if (w.state !== 'installing') ok(); }; w.addEventListener('statechange', f); setTimeout(ok, 30000); f(); });
    const s = this.reg.waiting ? 'bereit' : this.reg.installing ? 'laedt' : 'aktuell';
    if (!(quiet && s === 'aktuell')) this.set(s); return s;
  }
  apply() { const w = this.reg?.waiting; if (!w) { location.reload(); return; } this.applying = true; w.postMessage('aktivieren'); }
}
