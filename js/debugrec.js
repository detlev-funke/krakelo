// Rollierendes Debugvideo: zwei versetzte Aufnahmen, sodass jederzeit mindestens die letzten
// ~20 Sekunden als fertige Videodatei vorliegen. Alles bleibt auf dem Gerät.
const FPS = 8, MAXLOG = 400;
export class DebugRec {
  span = 20; // Sekunden zwischen zwei Aufnahmestarts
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
  add(k, m = '') { this.log.push([Date.now() - this.t0, k, String(m).slice(0, 700)]); if (this.log.length > MAXLOG) this.log.shift(); if (!['down', 'up', 'cancel'].includes(k)) { this.status = `${k} ${m}`.slice(0, 90); this.capture(k === 'FEHLER'); } }
  get supported() { return !!(this.mime && HTMLCanvasElement.prototype.captureStream); }
  start() {
    if (this.on || !this.supported) return; this.on = true;
    this.cv = document.createElement('canvas'); this.fit(); this.x = this.cv.getContext('2d', { alpha: false });
    try { this.stream = this.cv.captureStream(FPS); } catch (e) { this.on = false; this.add('video', e); return; }
    this.capture(true); this.spawn(); let sek = 0;
    // Regelmäßig ein Bild, damit auch Stillstand sichtbar ist. Verborgene Zeit zählt nicht mit,
    // sonst verdrängt sie die Sekunden vor dem Tab-Wechsel.
    this.beat = setInterval(() => { if (document.hidden) return; this.capture(true); if (++sek % this.span === 0) { this.spawn(); this.retire(); } }, 1000);
  }
  stop() { if (!this.on) return; this.on = false; clearInterval(this.beat); for (const r of this.rec) this.kill(r); this.rec = []; this.stream.getTracks().forEach((t) => t.stop()); }
  fit() { const v = this.app.view, W = Math.max(v.W, 320), H = Math.max(v.H, 240), k = Math.min(1, 640 / Math.max(W, H)); this.cv.width = (Math.round(W * k) >> 1) * 2; this.cv.height = ((Math.round(H * k) + 20) >> 1) * 2; }
  spawn() {
    try {
      const mr = new MediaRecorder(this.stream, { mimeType: this.mime, videoBitsPerSecond: 500000 }), r = { mr, t: Date.now(), parts: [] };
      mr.ondataavailable = (e) => { if (e.data.size) r.parts.push(e.data); }; mr.onerror = () => { this.rec = this.rec.filter((q) => q !== r); };
      mr.start(); if (document.hidden) mr.pause(); this.rec.push(r);
    } catch (e) { this.stop(); this.add('video', e); }
  }
  kill(r) { r.mr.ondataavailable = null; try { r.mr.stop(); } catch { /* egal */ } }
  retire() { while (this.rec.length > 2) this.kill(this.rec.shift()); }
  capture(force) {
    if (!this.on || !this.x) return; const n = performance.now(); if (!force && n - this.last < 1000 / FPS) return; this.last = n;
    const { x, cv } = this, v = this.app.view, h = cv.height - 20;
    // Die Videogröße bleibt fest, damit laufende Aufnahmen Drehen und Größenänderung überstehen: einpassen statt verzerren
    const k = Math.min(cv.width / v.W, h / v.H), w = v.W * k, q = v.H * k, ox = (cv.width - w) / 2, oy = (h - q) / 2;
    if (ox > 1 || oy > 1) { x.fillStyle = '#6b7280'; x.fillRect(0, 0, cv.width, h); }
    x.drawImage(v.canvas, ox, oy, w, q);
    for (const [px, py, t] of this.ptr.values()) { x.beginPath(); x.arc(ox + (px - v.left) * k, oy + (py - v.top) * k, 8, 0, 7); x.strokeStyle = t === 'pen' ? '#2f55d4' : t === 'touch' ? '#d23c32' : '#0b7d62'; x.lineWidth = 2; x.stroke(); }
    x.fillStyle = '#1c2340'; x.fillRect(0, h, cv.width, 20); x.fillStyle = '#fff'; x.font = '11px ui-monospace,monospace'; x.textBaseline = 'middle';
    x.fillText(`${new Date().toLocaleTimeString('de')}  ${this.app.prefs.tool}/${this.app.prefs.brush}  ${this.status}`, 6, h + 10);
  }
  /** Fertiges Video der letzten 20–40 Sekunden. Die Aufnahme läuft weiter, damit auch der nächste Bericht so weit zurückreicht. */
  async clip() {
    if (!this.on || !this.rec.length) return null; this.capture(true);
    await new Promise((ok) => setTimeout(ok, 2000 / FPS)); // letztes Bild noch in die Aufnahme lassen
    const r = this.rec[0]; if (!r) return null; const webm = this.mime.includes('webm');
    // WebM ist an jeder Stelle abspielbar, MP4 erst nach dem Beenden
    if (!webm) { this.rec.shift(); if (!this.rec.length) this.spawn(); }
    await new Promise((ok) => { setTimeout(ok, 3000); r.mr.addEventListener(webm ? 'dataavailable' : 'stop', ok, { once: true }); try { if (webm) r.mr.requestData(); else r.mr.stop(); } catch { ok(); } });
    return r.parts.length ? new Blob(r.parts, { type: this.mime.split(';')[0] }) : null;
  }
}
