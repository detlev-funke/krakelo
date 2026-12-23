// Rollierendes Debugvideo: zwei versetzte Aufnahmen, sodass jederzeit mindestens die letzten
// ~20 Sekunden als fertige Videodatei vorliegen. Alles bleibt auf dem Gerät.
const SPAN = 20000, FPS = 8, MAXLOG = 400;
export class DebugRec {
  constructor(app) {
    this.app = app; this.log = []; this.rec = []; this.on = false; this.t0 = Date.now(); this.last = 0; this.ptr = new Map(); this.status = '';
    this.mime = ['video/webm;codecs=vp8', 'video/webm', 'video/mp4'].find((m) => globalThis.MediaRecorder?.isTypeSupported?.(m));
    const err = (m) => this.add('FEHLER', m);
    addEventListener('error', (e) => err(`${e.message} @${(e.filename || '').split('/').pop()}:${e.lineno}`));
    addEventListener('unhandledrejection', (e) => err(String(e.reason?.stack || e.reason).slice(0, 600)));
    for (const t of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) addEventListener(t, (e) => { if (t === 'pointerdown' || (t === 'pointermove' && this.ptr.has(e.pointerId))) this.ptr.set(e.pointerId, [e.clientX, e.clientY, e.pointerType]); else if (t !== 'pointermove') this.ptr.delete(e.pointerId); if (t !== 'pointermove') this.add(t.slice(7), `${e.pointerType} ${e.clientX | 0},${e.clientY | 0}`); }, { capture: true, passive: true });
    document.addEventListener('visibilitychange', () => { for (const r of this.rec) { try { if (document.hidden) r.mr.pause(); else r.mr.resume(); } catch { /* schon beendet */ } } });
    app.view.addEventListener('frame', () => this.capture());
  }
  add(k, m = '') { this.log.push([Date.now() - this.t0, k, String(m).slice(0, 700)]); if (this.log.length > MAXLOG) this.log.shift(); if (!['down', 'up', 'cancel'].includes(k)) { this.status = `${k} ${m}`.slice(0, 90); this.capture(true); } }
  get supported() { return !!(this.mime && HTMLCanvasElement.prototype.captureStream); }
  start() {
    if (this.on || !this.supported) return; this.on = true;
    this.cv = document.createElement('canvas'); this.fit(); this.x = this.cv.getContext('2d', { alpha: false });
    this.stream = this.cv.captureStream(FPS); this.capture(true); this.spawn();
    this.timer = setInterval(() => { this.spawn(); this.retire(); }, SPAN);
    // Regelmäßig ein Bild, damit auch Stillstand sichtbar ist
    this.beat = setInterval(() => this.capture(true), 1000);
  }
  stop() { if (!this.on) return; this.on = false; clearInterval(this.timer); clearInterval(this.beat); for (const r of this.rec) this.kill(r); this.rec = []; this.stream.getTracks().forEach((t) => t.stop()); }
  fit() { const v = this.app.view, k = Math.min(1, 640 / Math.max(v.W, v.H)); this.k = k; this.cv.width = (Math.round(v.W * k) >> 1) * 2 || 2; this.cv.height = ((Math.round(v.H * k) + 20) >> 1) * 2; }
  spawn() {
    try {
      const mr = new MediaRecorder(this.stream, { mimeType: this.mime, videoBitsPerSecond: 500000 }), r = { mr, t: Date.now(), parts: [] };
      mr.ondataavailable = (e) => { if (e.data.size) r.parts.push(e.data); }; mr.onerror = () => { this.rec = this.rec.filter((q) => q !== r); };
      mr.start(); this.rec.push(r);
    } catch (e) { this.on = false; clearInterval(this.timer); clearInterval(this.beat); this.log.push([0, 'video', String(e)]); }
  }
  kill(r) { r.mr.ondataavailable = null; try { r.mr.stop(); } catch { /* egal */ } }
  retire() { while (this.rec.length > 2) this.kill(this.rec.shift()); }
  capture(force) {
    if (!this.on || !this.x) return; const n = performance.now(); if (!force && n - this.last < 1000 / FPS) return; this.last = n;
    const { x, cv, k } = this, v = this.app.view, h = cv.height - 20;
    x.drawImage(v.canvas, 0, 0, cv.width, h);
    for (const [px, py, t] of this.ptr.values()) { x.beginPath(); x.arc((px - v.left) * k, (py - v.top) * k, 8, 0, 7); x.strokeStyle = t === 'pen' ? '#2f55d4' : t === 'touch' ? '#d23c32' : '#0b7d62'; x.lineWidth = 2; x.stroke(); }
    x.fillStyle = '#1c2340'; x.fillRect(0, h, cv.width, 20); x.fillStyle = '#fff'; x.font = '11px ui-monospace,monospace'; x.textBaseline = 'middle';
    x.fillText(`${new Date().toLocaleTimeString('de')}  ${this.app.prefs.tool}/${this.app.prefs.brush}  ${this.status}`, 6, h + 10);
  }
  /** Fertiges Video der letzten 20–40 Sekunden */
  async clip() {
    if (!this.on || !this.rec.length) return null; this.capture(true);
    const r = this.rec.shift(); if (!this.rec.length) this.spawn();
    return new Promise((ok) => {
      const done = () => ok(r.parts.length ? new Blob(r.parts, { type: this.mime.split(';')[0] }) : null), t = setTimeout(done, 3000);
      r.mr.onstop = () => { clearTimeout(t); done(); }; try { r.mr.stop(); } catch { done(); }
    });
  }
}
