// Service Worker und Updateprüfung.
import { VERSION } from './version.js';
export class Updater extends EventTarget {
  state = 'idle'; reg = null; checked = 0;
  alt = false; // Ein anderer Tab hat schon aktualisiert, diese Seite läuft noch mit der alten Version
  set(s) { this.state = s; this.dispatchEvent(new Event('state')); }
  /** Neue Version wartet. Ohne aktiven Worker ist es die Erstinstallation und kein Update. */
  get neu() { return this.alt || !!(this.reg?.waiting && this.reg.active); }
  async init() {
    if (!('serviceWorker' in navigator) || VERSION === 'dev') { this.set('aus'); return; }
    let gesteuert = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (this.applying) { location.reload(); return; }
      if (gesteuert) { this.alt = true; this.set('bereit'); } gesteuert = true;
    });
    setInterval(() => this.check(true), 30 * 60000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - this.checked > 5 * 60000) this.check(true); });
    addEventListener('online', () => this.check(true));
    try { await this.register(); } catch (e) { this.set('fehler'); console.warn(e); return; }
    if (this.neu) this.set('bereit'); this.check(true);
  }
  async register() {
    const reg = await navigator.serviceWorker.register('./sw.js', { scope: './', updateViaCache: 'none' }); if (reg === this.reg) return; this.reg = reg;
    const watch = (w) => {
      if (!w) return; const erst = !reg.active;
      const f = () => { if (w.state === 'installed' && !erst) this.set('bereit'); if (w.state === 'redundant' && this.state === 'laedt') this.set(this.neu ? 'bereit' : 'fehler'); };
      w.addEventListener('statechange', f); f();
    };
    watch(reg.installing); reg.addEventListener('updatefound', () => { if (reg.active) this.set('laedt'); watch(reg.installing); });
  }
  /** Sucht nach einer neuen Version: 'bereit' | 'aktuell' | 'offline' | 'laedt' | 'aus' | 'fehler' */
  async check(quiet = false) {
    if (this.state === 'aus') return 'aus';
    if (this.neu) { this.set('bereit'); return 'bereit'; }
    if (!quiet) this.set('sucht');
    const r = this.reg; let w;
    // Scheitert die Erstinstallation, verwirft der Browser die Registrierung: dann neu anmelden
    try { if (r && (r.active || r.waiting || r.installing)) await r.update(); else await this.register(); w = this.reg.installing; }
    catch { const s = navigator.onLine === false ? 'offline' : 'fehler'; if (!quiet) this.set(s); return s; }
    if (w) await new Promise((ok) => { const f = () => { if (w.state !== 'installing') ok(); }; w.addEventListener('statechange', f); setTimeout(ok, 30000); f(); });
    const s = this.neu ? 'bereit' : w?.state === 'redundant' ? 'fehler' : w?.state === 'installing' ? 'laedt' : 'aktuell';
    if (s !== 'fehler') this.checked = Date.now(); // nach Fehlern beim nächsten Einblenden gleich wieder versuchen
    if (!(quiet && s === 'aktuell')) this.set(s); return s;
  }
  apply() { const w = this.reg?.waiting; if (!w) { location.reload(); return; } this.applying = true; w.postMessage('aktivieren'); }
}
