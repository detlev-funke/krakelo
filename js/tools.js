// Eingabe: Stift, Finger, Maus, Gesten, Auswahl und Radieren.
import { drin } from './flaeche.js';
import { mul, inv, apply, boxOf, scaleOf, clamp, scaling, rotation, translate, uid, I, inPoly, isEmpty, hits, union } from './geom.js';
import { brushOf } from './brushes.js';
import { recognizeShape, lengthOf } from './vectorize.js';
import { hitEl, eraseAt, eraseWhole, eraseSpur, ohneReste, probe, boxOfAll, worldBox, kernWelt, zuSehen, kennt, feinheit } from './scene.js';
import { drawLayers } from './view.js';
import { leaves } from './model.js';
import { LiveStrich } from './livestrich.js';
import { symmetry, achse, mitAchse } from './generators.js';
import { mixPigments, rgbToHex } from './color.js';
import { Handgriff, HOECHSTENS } from './acryl.js';
import { verbindeWerk } from './werk.js';
import { Fuellen } from './fuellen.js';
import { Pinselzug, pfuetze, verbinde } from './aquarell.js';
import { formPunkte, einrasten, bewegt } from './form.js';
import { laenge, grad, massVon, ortVon } from './mass.js';
import { ziele, eigene, fang, linien } from './flucht.js';

const HANDLES = [[0, 0], [0.5, 0], [1, 0], [1, 0.5], [1, 1], [0.5, 1], [0, 1], [0, 0.5]];
/** Ist am Stift ein Knopf gedrückt oder sein Radierende unten? Browser melden den Knopf verschieden, als rechte, mittlere oder eigene Taste */
const stiftknopf = (e) => e.pointerType === 'pen' && ((e.buttons & ~1) !== 0 || e.button > 0);
const RUHE = 8; // so weit (px) darf ein ruhender Finger zittern

export class Tools {
  constructor(app) {
    this.app = app; this.view = app.view; this.ptr = new Map(); this.mode = null; this.cursor = null; this.space = false; this.lastPen = this.fertigUm = -1e9; this.penDown = null; this.fuellen = new Fuellen();
    verbinde(this.view, () => !!this.mode?.zug); // während eines Strichs steht die Uhr der nassen Farbe
    verbindeWerk(this.view); const c = this.view.canvas, on = (t, f, o) => c.addEventListener(t, f, o);
    on('pointerdown', (e) => this.down(e)); on('pointermove', (e) => this.move(e));
    on('pointerup', (e) => this.up(e)); on('pointercancel', (e) => this.up(e, true));
    on('pointerleave', (e) => { if (e.pointerType !== 'touch') { this.cursor = null; this.view.request(); } });
    on('wheel', (e) => this.wheel(e), { passive: false }); on('contextmenu', (e) => e.preventDefault());
    on('dblclick', (e) => this.dbl(e));
    // Safari: Doppeltipp-Zoom, Lupe und Scribble auf der Zeichenfläche verhindern
    for (const t of ['touchstart', 'touchmove', 'gesturestart']) on(t, (e) => e.preventDefault(), { passive: false });
    this.view.overlay = (x) => this.overlay(x);
    this.view.vor = () => { const m = this.mode; if (m?.t === 'draw' && m.offen) this.showLive(); }; // je Bild einmal, egal wie viele Zeigerpunkte kamen
  }
  get tool() { return this.app.prefs.tool; }
  /** Wird gerade gezeichnet oder gleich weiter? Nebenarbeiten warten dann */
  beschaeftigt() { return !!this.mode || performance.now() - this.fertigUm < 700; }
  pos(e) { return [e.clientX - this.view.left, e.clientY - this.view.top]; }
  fingerDraws() { const f = this.app.prefs.finger; return f === 'ja' || (f === 'auto' && !this.app.penSeen); }

  // ---------- Zeiger ----------
  down(e) {
    const { app, view } = this, [x, y] = this.pos(e);
    document.activeElement?.blur?.(); app.dispatchEvent(new Event('canvasdown'));
    if (e.pointerType === 'pen') { this.lastPen = e.timeStamp; if (!app.penSeen) { app.penSeen = true; app.dispatchEvent(new Event('pen')); } }
    if (e.pointerType === 'touch' && (this.penDown != null || e.timeStamp - this.lastPen < 400)) return; // Handballen
    try { view.canvas.setPointerCapture(e.pointerId); } catch { /* Zeiger schon weg */ }
    this.ptr.set(e.pointerId, { x, y, sx: x, sy: y, type: e.pointerType });
    if (e.pointerType === 'pen') { this.penDown = e.pointerId; for (const [id, p] of this.ptr) if (p.type === 'touch') this.ptr.delete(id); this.cancel(); }
    const touches = [...this.ptr.values()].filter((p) => p.type === 'touch').length;
    if (touches >= 2) {
      if (this.mode && this.mode.t !== 'pinch') this.interrupt(e);
      const was = this.mode?.t === 'pinch' ? this.mode : null;
      this.mode = { t: 'pinch', t0: was?.t0 ?? e.timeStamp, n: Math.max(touches, was?.n || 0), moved: was?.moved || false }; this.pinchBase(); return;
    }
    if (this.mode) return;
    const knopf = stiftknopf(e), tool = knopf ? 'radierer' : this.tool;
    const griff = !knopf && !this.space && e.button === 0 && this.griffAt(x, y, e.pointerType === 'touch'); if (griff) { this.fass(e, x, y, griff); this.mode.griff = true; return; }
    const pan = this.space || (!knopf && (e.button === 1 || this.tool === 'hand')) || (e.pointerType === 'touch' && !this.fingerDraws() && !['auswahl', 'text', 'pipette', 'fuellen'].includes(this.tool) && !this.app.preview);
    if (pan) { this.mode = { t: 'pan', id: e.pointerId }; view.canvas.style.cursor = 'grabbing'; return; }
    if (e.button === 2 && e.pointerType !== 'pen') { app.dispatchEvent(new CustomEvent('menu', { detail: { x: e.clientX, y: e.clientY, world: view.toWorld(x, y) } })); return; }
    if (app.preview?.pick) { this.mode = { t: 'pick', id: e.pointerId }; this.pick(x, y); return; }
    if (app.preview?.crank) { this.mode = { t: 'crank', id: e.pointerId, a: this.crankAngle(x, y) }; return; }
    if (app.preview) { this.mode = { t: 'movegen', id: e.pointerId, x, y }; return; }
    if (tool === 'stift') this.startStroke(e, x, y); else if (tool === 'form') this.startStroke(e, x, y, app.prefs.form);
    else if (tool === 'acryl') this.startAcryl(e, x, y);
    else if (tool === 'radierer') this.startErase(e, x, y);
    else if (tool === 'auswahl') { this.startSelect(e, x, y); if (e.pointerType === 'touch') this.startPress(e, x, y); }
    else if (tool === 'pipette') { this.mode = { t: 'pick', id: e.pointerId }; this.pick(x, y); }
    else if (tool === 'fuellen') { this.mode = { t: 'fuell', id: e.pointerId, x, y }; }
    else if (tool === 'symmetrie') { this.mode = { t: 'symc', id: e.pointerId, x, y, alt: { ...app.prefs.sym } }; this.zugSym(x, y); }
    else if (tool === 'text') { this.mode = { t: 'text', id: e.pointerId, x, y }; }
  }
  move(e) {
    const [x, y] = this.pos(e), p = this.ptr.get(e.pointerId), m = this.mode, { view } = this;
    if (e.pointerType !== 'touch') { const war = this.knopf; this.knopf = stiftknopf(e); if (this.radiert() || war) this.ring(this.cursor); this.cursor = [x, y]; if (this.tool === 'acryl') view.request(); else if (this.radiert()) this.ring([x, y]); }
    if (e.pointerType === 'pen') this.lastPen = e.timeStamp;
    if (!p) { if (this.tool === 'auswahl' && !m) this.hoverCursor(x, y); else if (!m && this.app.store.sel.size && !this.space && ['stift', 'form'].includes(this.tool)) { const g = this.griffAt(x, y); if (g) view.canvas.style.cursor = g === 'rot' ? 'grab' : 'move'; else this.updateCursor(); } return; }
    const ox = p.x, oy = p.y; p.x = x; p.y = y;
    if (Math.hypot(x - p.sx, y - p.sy) >= RUHE) clearTimeout(this.press);
    if (!m) return;
    if (m.t === 'pinch') { this.pinch(); return; }
    if (m.id !== e.pointerId) return;
    // Knopf am Stift mitten im Strich gedrückt oder losgelassen: dort endet das eine und beginnt das andere
    if (e.pointerType === 'pen' && (this.knopf ? m.t === 'draw' || m.t === 'acryl' : m.t === 'erase' && m.knopf)) {
      this.mode = null; if (m.t === 'draw') this.endStroke(m); else if (m.t === 'acryl') this.endAcryl(m); else this.endErase(m); view.request();
      if (this.knopf) this.startErase(e, x, y); else if (this.tool === 'stift') this.startStroke(e, x, y); else if (this.tool === 'form') this.startStroke(e, x, y, this.app.prefs.form); else if (this.tool === 'acryl') this.startAcryl(e, x, y); return;
    }
    if (m.t === 'pan') view.pan(x - ox, y - oy);
    else if (m.t === 'fuell') { if (Math.hypot(x - m.x, y - m.y) >= RUHE) { if (this.app.prefs.fuellen.inhalt === 'umgebung') { this.mode = { t: 'lasso', id: m.id, pts: [m.x, m.y, x, y], um: true }; return; } this.mode = { t: 'pan', id: m.id }; view.pan(x - m.x, y - m.y); view.canvas.style.cursor = 'grabbing'; } } // Ziehen verschiebt das Blatt, beim Fortsetzen der Umgebung umfährt es die Stelle
    else if (m.t === 'draw') this.extend(e); else if (m.t === 'acryl') this.zugAcryl(e);
    else if (m.t === 'erase') { this.erase(ox, oy, x, y); }
    else if (m.t === 'lasso') { m.pts.push(x, y); view.request(); }
    else if (m.t === 'rect') { m.x1 = x; m.y1 = y; view.request(); }
    else if (m.t === 'xf') this.dragTransform(x, y, e);
    else if (m.t === 'pick') this.pick(x, y);
    else if (m.t === 'symc') { this.zugSym(x, y); }
    else if (m.t === 'crank') { const a = this.crankAngle(x, y); let d = a - m.a; d -= Math.round(d / (2 * Math.PI)) * 2 * Math.PI; m.a = a; this.app.preview.crank(d); }
    else if (m.t === 'movegen') this.app.preview.move((x - ox) / view.cam.z, (y - oy) / view.cam.z);
  }
  up(e, cancelled) {
    const p = this.ptr.get(e.pointerId), m = this.mode, [x, y] = this.pos(e), { view, app } = this;
    this.ptr.delete(e.pointerId); if (this.penDown === e.pointerId) { this.penDown = null; this.lastPen = e.timeStamp; }
    if (!m || !p) return; this.fertigUm = performance.now();
    if (m.t === 'pinch') {
      const left = [...this.ptr.values()].filter((q) => q.type === 'touch').length;
      if (left >= 2) { this.pinchBase(); return; }
      if (!left) {
        this.mode = null;
        if (!cancelled && !m.moved && e.timeStamp - m.t0 < 350 && app.prefs.tapUndo) app.run(m.n >= 3 ? 'redo' : 'undo');
      } else { m.rest = true; }
      return;
    }
    if (m.id !== e.pointerId) return;
    clearTimeout(this.press);
    if (cancelled) { this.cancel(); return; }
    this.mode = null;
    if (m.t === 'pan') this.updateCursor();
    else if (m.t === 'draw') this.endStroke(m); else if (m.t === 'acryl') this.endAcryl(m);
    else if (m.t === 'erase') this.endErase(m);
    else if (m.um) { this.fuellen.umfahre(m.pts); view.request(); }
    else if (m.t === 'lasso' || m.t === 'rect') this.endSelect(m, x, y, e);
    else if (m.t === 'xf') this.endTransform(m);
    else if (m.t === 'pick') { if (app.preview) app.preview.pick?.fertig(); else app.set('tool', this.prevTool || 'stift'); }
    else if (m.t === 'fuell') this.fuellen.tippe(m.x, m.y);
    else if (m.t === 'symc') { app.symSchritt(null, m.alt); app.set('sym', app.prefs.sym); app.set('tool', 'stift'); }
    else if (m.t === 'text') app.dispatchEvent(new CustomEvent('text', { detail: { world: view.toWorld(x, y) } }));
    view.request();
  }
  /** Ein zweiter Finger beginnt eine Geste. Kaum Begonnenes war ein Versehen, längeres Zeichnen oder Radieren bleibt erhalten. */
  interrupt(e) {
    const m = this.mode, long = e.timeStamp - m.at > 400;
    if ((m.t === 'draw' || m.t === 'acryl') && long) { this.mode = null; if (m.t === 'draw') this.endStroke(m); else this.endAcryl(m); return; }
    if (m.t === 'erase' && !long && m.did) { this.app.store.undo(); this.app.store.redoStack.pop(); m.did = false; }
    this.cancel();
  }
  cancel() {
    const m = this.mode; this.mode = null; if (!m) return;
    clearTimeout(this.hold); clearTimeout(this.press);
    if (m.t === 'xf') this.view.drag(null);
    if (m.t === 'erase') this.endErase(m); if (m.t === 'symc') Object.assign(this.app.prefs.sym, m.alt);
    if (m.g) { cancelAnimationFrame(m.raf); m.g.ende?.(); if (m.g.alt) { this.view.hidden = null; this.view.redraw(); } }
    if (m.zug) { m.zug.weg(); if (this.view.hidden) { this.view.hidden = null; this.view.redraw(); } }
    this.view.live = null; this.app.dispatchEvent(new Event('live')); this.view.request();
  }
  wheel(e) {
    e.preventDefault(); if (this.mode && !['pan', 'pinch'].includes(this.mode.t)) return; // sonst verrutscht, was gerade gezeichnet wird
    const [x, y] = this.pos(e), k = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? 400 : 1;
    // Scrollen verschiebt senkrecht, mit Umschalt waagerecht. Strg oder ⌘ zoomt, ebenso Spreizen auf dem Trackpad. Ein Mausrad macht gröbere Schritte
    const mouse = !e.deltaX && (e.deltaMode !== 0 || (Math.abs(e.deltaY) >= 100 && Number.isInteger(e.deltaY)));
    if (e.ctrlKey || e.metaKey) this.view.zoomAt(Math.exp(-clamp(e.deltaY * k, -240, 240) * (mouse ? 0.0022 : 0.01)), x, y);
    else if (e.shiftKey && !e.deltaX) this.view.pan(-e.deltaY * k, 0); else this.view.pan(-e.deltaX * k, -e.deltaY * k);
  }
  pinchBase() {
    const t = [...this.ptr.values()].filter((p) => p.type === 'touch').slice(0, 2);
    if (t.length < 2) return;
    Object.assign(this.mode, { mx: (t[0].x + t[1].x) / 2, my: (t[0].y + t[1].y) / 2, d: Math.hypot(t[0].x - t[1].x, t[0].y - t[1].y), rest: false });
  }
  pinch() {
    const m = this.mode, t = [...this.ptr.values()].filter((p) => p.type === 'touch').slice(0, 2);
    if (t.length < 2 || m.rest) return;
    if (!m.moved) { if (!t.some((p) => Math.hypot(p.x - p.sx, p.y - p.sy) > 9)) return; m.moved = true; this.pinchBase(); return; }
    const mx = (t[0].x + t[1].x) / 2, my = (t[0].y + t[1].y) / 2, d = Math.max(10, Math.hypot(t[0].x - t[1].x, t[0].y - t[1].y));
    this.view.pan(mx - m.mx, my - m.my); this.view.zoomAt(d / Math.max(10, m.d), mx, my);
    m.mx = mx; m.my = my; m.d = d;
  }
  updateCursor() {
    const c = { hand: 'grab', stift: 'crosshair', radierer: 'none', auswahl: 'default', text: 'text', pipette: 'crosshair', symmetrie: 'move' };
    this.view.canvas.style.cursor = this.space ? 'grab' : c[this.tool] || 'crosshair';
  }

  // ---------- Zeichnen ----------
  /** form: Linie, Rechteck, Oval oder Kreis statt eines freien Strichs */
  startStroke(e, x, y, form = null) {
    const { app, view } = this, P = app.prefs, z = view.cam.z, L = app.store.layer;
    if (L.lock || !L.v) { app.toast(L.lock ? 'Diese Ebene ist gesperrt.' : 'Diese Ebene ist ausgeblendet.'); return; }
    const Z = form && P.flucht ? this.fluchten() : null; if (Z) [x, y] = this.fangPunkt(Z, x, y, e.pointerType === 'touch');
    const [wx, wy] = view.toWorld(x, y), br = brushOf(P.brush);
    const el = { id: uid(), t: 's', m: [1 / z, 0, 0, 1 / z, wx, wy], p: [], b: P.brush, c: P.color, s: app.size, l: P.level, g: P.smooth };
    if (P.opacity < 1) el.o = P.opacity;
    if (br.kind === 'wash') {
      el.w = P.wet;
      // Anlösen: Der nasse Pinsel nimmt am Ansatz etwas von der getrockneten Farbe auf
      if (P.wetMix) { const u = this.pigment(x, y); if (u) { const c = mixPigments([[P.color, 1], [u[0], (0.06 + P.wet * 0.3) * u[1]]]); if (c !== P.color) el.c2 = c; } }
    }
    const zug = br.kind === 'wash' ? new Pinselzug(L, P.wetMix && P.sym.art === 'aus') : null; if (zug && P.nei > 0) el.nei = P.nei;
    this.mode = { t: 'draw', form, Z, touch: e.pointerType === 'touch', zug, id: e.pointerId, el, x0: x, y0: y, at: e.timeStamp, sym: P.sym.art === 'aus' ? null : symmetry(P.sym, P.sym.x, P.sym.y), press: 0.45, v: 0, last: null, pen: e.pointerType === 'pen' };
    if (P.bemass) el.bm = this.schrift();
    this.point(e, x, y); if (form) return;
    if (zug && el.c2 && zug.inNass(el)) delete el.c2; // in nasser Farbe mischt sich der Strich von selbst
    this.showLive();
  }
  point(e, x, y) {
    const m = this.mode, p = m.el.p, px = x - m.x0, py = y - m.y0; let pr;
    if (m.pen && e.pressure > 0) { m.press += (Math.min(1, e.pressure ** 0.85) - m.press) * (p.length ? 0.6 : 1); pr = m.press; }
    else {
      const t = e.timeStamp;
      if (m.last) {
        const d = Math.hypot(px - m.last[0], py - m.last[1]), dt = Math.max(1, t - m.last[2]);
        m.v += (d / dt - m.v) * 0.25; m.press += (clamp(0.82 - m.v * 0.28, 0.22, 0.82) - m.press) * clamp(d / 14, 0.03, 0.5);
      }
      m.last = [px, py, t]; pr = m.press;
    }
    const n = p.length;
    if (n && Math.hypot(px - p[n - 3], py - p[n - 2]) < 0.4) { p[n - 1] = Math.max(p[n - 1], pr); return; }
    p.push(Math.round(px * 100) / 100, Math.round(py * 100) / 100, Math.round(pr * 1000) / 1000);
  }
  extend(e) {
    const m = this.mode; if (m.snap) return; const strg = e.ctrlKey || e.metaKey, [X, Y] = this.pos(e);
    if (m.form || m.gerade || (strg && Math.hypot(X - m.x0, Y - m.y0) > 3)) { clearTimeout(this.hold); if (!m.form && !m.gerade) { m.gerade = true; if (this.app.prefs.flucht) { m.Z = this.fluchten(); [m.x0, m.y0] = this.fangPunkt(m.Z, m.x0, m.y0, m.touch); const [u, v] = this.view.toWorld(m.x0, m.y0); m.el.m = [...m.el.m.slice(0, 4), u, v]; } } this.zugForm(X, Y, strg || m.gerade, e.shiftKey, e.altKey); return; }
    const ev = e.getCoalescedEvents?.(); for (const c of ev?.length ? ev : [e]) this.point(c, ...this.pos(c));
    const p = m.el.p, n = p.length;
    if (this.app.prefs.holdShape) {
      if (!m.hx || Math.hypot(p[n - 3] - m.hx[0], p[n - 2] - m.hx[1]) > 5) {
        m.hx = [p[n - 3], p[n - 2]]; clearTimeout(this.hold);
        this.hold = setTimeout(() => {
          if (this.mode !== m || m.snap || lengthOf(p) < 45) return;
          if (recognizeShape(p)) { m.snap = true; m.el.l = 5; navigator.vibrate?.(12); this.showLive(); }
        }, 550);
      }
    }
    m.offen = true; this.view.request(true);
  }
  /** Schriftgröße neuer Bemaßungen: wie die letzte im Scribble, sonst gut lesbar bei der jetzigen Vergrößerung */
  schrift() { for (const l of this.app.store.layers) for (const el of l.items) for (const [e] of leaves(el)) if (e.bm > 0) return e.bm; return +(13 / this.view.cam.z).toPrecision(3); }
  /** Fluchten aller Formen im Bild, ohne die Elemente in weg */
  fluchten(weg) { const { view, app } = this, [a, b] = view.toWorld(0, 0), [c, d] = view.toWorld(view.W, view.H); return ziele(app.store.layers, [a, b, c, d], weg); }
  fangWeite(touch) { return (touch ? 10 : 7) / this.view.cam.z; }
  /** Bildschirmpunkt, auf nahe Fluchten gezogen */
  fangPunkt(Z, x, y, touch) { const w = this.view.toWorld(x, y), t = this.fangWeite(touch); return this.view.toScreen(w[0] + (fang(Z, 0, [w[0]], t) || 0), w[1] + (fang(Z, 1, [w[1]], t) || 0)); }
  /** Zieht das Ende dx, dy (Bildschirm) auf Fluchten. art: 'frei', 'winkel' (Richtung bleibt), 'gleich' (Quadrat bleibt) */
  fangEnde(m, dx, dy, art) {
    const z = this.view.cam.z, t = this.fangWeite(m.touch), [ox, oy] = [m.el.m[4], m.el.m[5]], ex = ox + dx / z, ey = oy + dy / z, fx = fang(m.Z, 0, [ex], art === 'winkel' ? t * 3 : t), fy = fang(m.Z, 1, [ey], art === 'winkel' ? t * 3 : t);
    if (art === 'frei') { const a = dx + (fx || 0) * z, b = dy + (fy || 0) * z; return m.el.fo !== 'linie' && (Math.abs(a) < 1 || Math.abs(b) < 1) ? [dx, dy] : [a, b]; }
    // Nur die Länge darf sich ändern: der näher liegende Schnitt mit einer Flucht gewinnt
    const l = Math.hypot(dx, dy) / z, k = [[fx, dx / z], [fy, dy / z]].filter(([f, d]) => f !== null && Math.abs(d) > 1e-9).map(([f, d]) => 1 + f / d).filter((q) => q > 0 && Math.abs(q - 1) * l <= t * (art === 'gleich' ? 1.5 : 1)).sort((a, b) => Math.abs(a - 1) - Math.abs(b - 1))[0] ?? 1; return [dx * k, dy * k];
  }
  /** Form vom Ansatz bis zum Zeiger. Strg gedrückt: Linien rasten ein, Rechteck und Oval werden Quadrat und Kreis. Alt: von der Mitte aus */
  zugForm(x, y, strg, umschalt, alt) {
    const m = this.mode, P = this.app.prefs, { paper } = this.app.store.doc, z = this.view.cam.z, art = m.form === 'kreis' ? 'oval' : m.form || 'linie'; let dx = x - m.x0, dy = y - m.y0;
    if (art === 'linie') { if (strg || umschalt || P.rast) [dx, dy] = einrasten(dx, dy); } else if (m.form === 'kreis' || strg || umschalt) { const q = Math.max(Math.abs(dx), Math.abs(dy)); dx = q * (dx < 0 ? -1 : 1); dy = q * (dy < 0 ? -1 : 1); }
    m.el.fo = art; if (m.Z) { [dx, dy] = this.fangEnde(m, dx, dy, art === 'linie' ? (strg || umschalt || P.rast ? 'winkel' : 'frei') : m.form === 'kreis' || strg || umschalt ? 'gleich' : 'frei'); const [ox, oy] = m.el.m.slice(4), X = ox + dx / z, Y = oy + dy / z; m.hilfen = linien(m.Z, [[ox, oy], [X, Y]], 1e-3 / z); }
    const e = m.el; delete e.c2; Object.assign(e, { fo: art, l: 0, g: 0, p: formPunkte(art, alt ? -dx : 0, alt ? -dy : 0, dx, dy) }); m.weit = Math.hypot(dx, dy); const k = alt ? 2 : 1, L = (v, mit) => laenge((Math.abs(v) * k) / z, paper, mit);
    m.label = art === 'linie' ? `${L(m.weit)} · ${gradText(grad(Math.atan2(dy, dx), true))}` : art === 'oval' && Math.abs(Math.abs(dx) - Math.abs(dy)) < 1e-6 ? `Ø ${L(dx)}` : `${L(dx, false)} × ${L(dy)}`;
    m.offen = true; this.view.request();
  }
  showLive() {
    const m = this.mode; if (m.el.fo) { const el = { ...m.el }; m.offen = false; if (m.weit < 2) { this.view.live = null; return; } const E = m.zug ? m.zug.vorschau(el) : el; this.view.zeige((m.sym || [I]).map((T) => [E, T]), null); if (!m.malt) { m.malt = true; this.app.dispatchEvent(new CustomEvent('live', { detail: el })); } return; }
    const el = { ...m.el, p: m.el.p.slice() }; m.offen = false;
    if (el.l === 5 && !m.snap) el.l = 2; // Form rastet erst beim Loslassen ein
    if (brushOf(el.b).taper && el.p.length > 9) taper(el.p, true, !m.pen); // wie nach dem Loslassen, sonst springt das Ende
    const anders = (m.wuchs ||= new LiveStrich()).weiter(el, feinheit(mul(this.view.matrix(this.view.dpr), el.m))); kennt(el, m.wuchs.geo); if (!m.zug) el.wuchs = m.wuchs;
    const E = m.zug ? m.zug.vorschau(el) : el; this.view.zeige((m.sym || [I]).map((T) => [E, T]), anders);
    if (!m.malt) { m.malt = true; this.app.dispatchEvent(new CustomEvent('live', { detail: el })); }
  }
  endStroke(m) {
    this.legeStrich(m); if (this.app.prefs.autosel) this.markiere();
  }
  /** Wählt das zuletzt Gezeichnete aus, ohne das Werkzeug zu wechseln */
  markiere() { const S = this.app.store, id = S.zuletzt()[0]; if (id) S.select([id]); }
  legeStrich(m) {
    clearTimeout(this.hold); const { app, view } = this, el = m.el; view.live = null;
    if (m.form && !(m.weit >= 3)) { m.zug?.weg(); if (view.hidden) { view.hidden = null; view.redraw(); } app.dispatchEvent(new Event('live')); view.request(); return; } // nur getippt
    if (!el.fo && brushOf(el.b).taper && el.p.length > 9) taper(el.p, true, !m.pen);
    if (el.p.length === 3) el.p[2] = Math.max(el.p[2], 0.5);
    if (m.wuchs && !el.fo) { m.wuchs.weiter(el, m.wuchs.b); kennt(el, m.wuchs.geo); }
    app.dispatchEvent(new Event('live'));
    if (m.zug) {
      const E = m.zug.element(el), alt = m.zug.ersetzt, L = app.store.layer; view.hidden = null;
      if (m.sym && E.n) { m.zug.weg(); const G = pfuetze(m.sym.map((T) => ({ ...E, id: uid(), m: mul(T, E.m) }))); m.zug.bleibt(G); app.store.add([G], 'Ornament'); return; }
      if (!m.sym) { m.zug.los(); if (alt.size) app.store.merke(E.id); if (!alt.size) app.store.add([E]); else app.store.commit('Zeichnen', { layers: app.store.layers.map((l) => (l === L ? { ...l, items: [...l.items.filter((e) => !alt.has(e.id)), E] } : l)) }); return; }
    }
    if (!m.sym) { app.store.add([el]); return; }
    app.store.add([{ id: uid(), t: 'g', m: I, c: m.sym.map((T) => ({ ...el, id: uid(), m: mul(T, el.m) })) }], 'Ornament');
  }
  /** Mitte der Symmetrie setzen. Hat sie eine Spiegelachse, legt Ziehen deren Richtung fest: Anfang und Ende sind zwei Punkte der Achse */
  zugSym(x, y) {
    const m = this.mode, s = this.app.prefs.sym, zieht = mitAchse(s.art), [wx, wy] = this.view.toWorld(zieht ? m.x : x, zieht ? m.y : y); Object.assign(s, { x: wx, y: wy }); m.label = null;
    if (zieht) {
      const lang = Math.hypot(x - m.x, y - m.y); s.w = m.alt.w ?? 90;
      if (lang > 14) { let w = (Math.atan2(m.y - y, x - m.x) * 180) / Math.PI; w = (w + 360) % 180; const r = Math.round(w / 15) * 15; if (Math.abs(w - r) < 2.5) w = r % 180; s.w = Math.round(w * 10) / 10; m.label = `${String(Math.round(s.w)).replace('.', ',')}°`; }
    }
    this.view.request();
  }
  // ---------- Acryl gießen und mischen ----------
  /** Der Guss, um den es an einem Bildschirmpunkt geht: der oberste unter dem Zeiger, beim Gießen auch knapp daneben */
  guss(x, y, nah = 0) {
    const { app, view } = this, [wx, wy] = view.toWorld(x, y), it = app.store.layer.items.filter((e) => e.t === 'a').reverse(), q = nah / view.cam.z, drinnen = (e) => !e.form || drin(e.form, ...apply(inv(e.m), wx, wy)); // Neben einer abgeschnittenen Füllung entsteht ein eigener Guss
    return it.find((e) => hitEl(e, wx, wy, 4 / view.cam.z) && drinnen(e)) || it.find((e) => { const b = worldBox(e); return drinnen(e) && wx > b[0] - q && wy > b[1] - q && wx < b[2] + q && wy < b[3] + q; }) || null;
  }
  startAcryl(e, x, y) {
    const { app, view } = this, A = app.prefs.acryl, L = app.store.layer, z = view.cam.z;
    if (L.lock || !L.v) { app.toast(L.lock ? 'Diese Ebene ist gesperrt.' : 'Diese Ebene ist ausgeblendet.'); return; }
    const alt = this.guss(x, y, A.art === 'giessen' ? A.menge : A.breite * 3); if (!alt && A.art !== 'giessen') { app.toast('Gieße zuerst Farbe aufs Blatt.'); return; }
    if (alt && alt.ops.length + (alt.weg?.length || 0) / 3 >= HOECHSTENS) { app.toast('Dieser Guss ist voll. Gieße daneben einen neuen.'); return; }
    const [wx, wy] = view.toWorld(x, y), g = new Handgriff(alt, A, [1 / z, 0, 0, 1 / z, wx, wy], z), J = inv(g.m), hier = (e) => apply(J, ...view.toWorld(...this.pos(e)));
    const m = (this.mode = { t: 'acryl', g, hier, art: A.art, id: e.pointerId, at: e.timeStamp, el: uid(), p: hier(e), q: hier(e), zeit: performance.now(), neu: false });
    if (A.art === 'giessen') { g.giesse(...m.p, 0.03, app.prefs.color); m.neu = true; }
    const t = () => {
      if (this.mode !== m) return; const jetzt = performance.now(), dt = Math.min(0.1, (jetzt - m.zeit) / 1000); m.zeit = jetzt;
      // Gießen und Rühren gehen weiter, solange der Stift aufliegt
      if (m.art === 'giessen') { g.giesse(...m.p, dt, app.prefs.color); m.neu = true; } else if (m.art === 'ruehren') { g.ruehre(...m.p, dt); m.neu = true; }
      if (m.neu) this.zeigAcryl(m); m.raf = requestAnimationFrame(t);
    };
    if (m.neu) this.zeigAcryl(m); m.raf = requestAnimationFrame(t);
  }
  zugAcryl(e) {
    const m = this.mode, ev = e.getCoalescedEvents?.();
    for (const c of ev?.length ? ev : [e]) {
      const p = m.hier(c); m.p = p;
      if (m.art === 'ziehen') { if (m.g.ziehe(...m.q, ...p)) { m.q = p; m.neu = true; } }
      else if (m.art === 'kippen') { m.g.kippe(p[0] - m.q[0], p[1] - m.q[1]); m.neu = true; }
      else if (m.art === 'giessen') { m.g.giesse(...p, 0.004, this.app.prefs.color); m.neu = true; }
    }
  }
  /** Sichtbarer Ausschnitt in den Maßen eines Elements */
  sicht(m) { const { view: v } = this; return boxOf(inv(m), [...v.toWorld(0, 0), ...v.toWorld(v.W, v.H)]); }
  zeigAcryl(m) {
    const { view, app } = this, el = m.g.live(m.el, view.cam.z * view.dpr * scaleOf(m.g.m), this.sicht(m.g.m)); m.neu = false;
    if (m.g.alt && !view.hidden) { view.hidden = new Set([m.g.alt.id]); view.redraw(); }
    view.live = { items: [[el, I]] }; app.dispatchEvent(new CustomEvent('live', { detail: el })); view.request();
  }
  endAcryl(m) {
    cancelAnimationFrame(m.raf); const { app, view } = this, { g } = m; if (m.neu && g.etwas) this.zeigAcryl(m);
    view.live = null; view.hidden = null; app.dispatchEvent(new Event('live')); if (!g.etwas) { view.redraw(); return; }
    this.legeAcryl(g, m.el, { giessen: 'Gießen', ziehen: 'Ziehen', ruehren: 'Rühren', kippen: 'Kippen' }[m.art]); if (g.voll) app.toast('Dieser Guss ist voll. Gieße daneben einen neuen.');
    view.redraw();
  }
  legeAcryl(g, id, label) { const el = g.fertig(id); g.ende(); const S = this.app.store; if (g.alt) { S.merke(el.id); S.edit(label, (e) => (e.id === el.id ? el : e)); } else S.add([el], label); this.letzter = el.id; }
  /** Der zuletzt bearbeitete, sonst der oberste Guss der Ebene */
  letzterGuss() { const it = this.app.store.layer.items.filter((e) => e.t === 'a'); return it.find((e) => e.id === this.letzter) || it.at(-1) || null; }
  zellen() {
    const { app, view } = this, L = app.store.layer, el = this.letzterGuss(); if (L.lock || !L.v || !el) { app.toast(el ? 'Diese Ebene ist gesperrt oder ausgeblendet.' : 'Gieße zuerst Farbe aufs Blatt.'); return; }
    const g = new Handgriff(el, app.prefs.acryl, el.m, view.cam.z); if (!g.zellen(60, el.ops.length * 7919 + 1)) { app.toast(g.voll ? 'Dieser Guss ist voll. Gieße daneben einen neuen.' : 'Zellen brauchen mindestens zwei Farben.'); return; } g.live(el.id, view.cam.z * view.dpr * scaleOf(el.m), this.sicht(el.m)); this.legeAcryl(g, el.id, 'Zellen');
  }

  /** Farbe und Deckung der Striche unter dem Pinsel, ohne Papier, Bilder und Flächen. null = trockenes Blatt */
  pigment(x, y) {
    const n = 5, { view, app } = this, make = () => Object.assign(document.createElement('canvas'), { width: n, height: n }), c = make().getContext('2d', { willReadFrequently: true }), S = view.matrix();
    let t; S[4] -= x - n / 2; S[5] -= y - n / 2;
    drawLayers(c, app.store.layers.map((l) => ({ ...l, items: l.items.filter((e) => e.t === 's' || e.t === 'g') })), S, { ...view.env({ probe: true }), w: n, h: n, dpr: 1, clip: [0, 0, n, n] }, null, () => (t ||= make()));
    const d = c.getImageData(0, 0, n, n).data, s = [0, 0, 0]; let w = 0;
    for (let i = 0; i < d.length; i += 4) { for (let j = 0; j < 3; j++) s[j] += d[i + j] * d[i + 3]; w += d[i + 3]; }
    return w > 255 * n * n * 0.06 ? [rgbToHex(...s.map((v) => v / w)), Math.min(1, w / (255 * n * n) + 0.2)] : null;
  }
  pick(x, y) {
    const v = this.view, d = v.dpr, q = v.ctx.getImageData(clamp(Math.round(x * d), 0, v.canvas.width - 1), clamp(Math.round(y * d), 0, v.canvas.height - 1), 1, 1).data;
    const c = rgbToHex(q[0], q[1], q[2]), p = this.app.preview?.pick; if (p) p.farbe(c); else this.app.set('color', c);
  }

  // ---------- Radieren ----------
  /** Ist der Radierer gerade in der Hand, als Werkzeug oder über den Knopf am Stift? */
  radiert() { return this.tool === 'radierer' || !!this.knopf || this.mode?.t === 'erase'; }
  /** Der Ring um den Radierer steht oder stand bei q */
  ring(q) { if (q?.[0] != null) { const r = this.app.prefs.eraserSize / 2 + 4; this.view.erneuere([q[0] - r, q[1] - r, q[0] + r, q[1] + r]); } }
  startErase(e, x, y) { this.mode = { t: 'erase', id: e.pointerId, key: 'e' + uid(), at: e.timeStamp, knopf: this.tool !== 'radierer', offen: Object.assign(new Set(), { alle: new Set() }) }; this.erase(x, y, x, y); }
  endErase(m) {
    const { app } = this; if (m.did && m.offen.alle.size) { app.quiet = true; app.store.edit('Radieren', (el) => { const q = ohneReste(el, (id) => app.image(id), m.offen.alle); return q.length === 1 && q[0] === el ? el : q; }, m.key); app.quiet = false; }
    app.store.key = null; this.ring(this.cursor);
  }
  erase(x0, y0, x1, y1) {
    const { app, view } = this, r = app.prefs.eraserSize / 2 / view.cam.z, art = app.prefs.eraser, spur = art === 'spur', zeiger = this.ptr.get(this.mode.id);
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / (app.prefs.eraserSize / 3))); let box = null;
    const pts = []; for (let i = n === 1 && !(spur && (x0 !== x1 || y0 !== y1)) ? 1 : 0; i <= n; i++) pts.push(view.toWorld(x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n));
    app.quiet = true;
    app.store.edit('Radieren', (el) => {
      if (spur) { const q = eraseSpur(el, pts, r, this.mode.offen); if (q !== el) box = pts.reduce((b, [x, y]) => union(b, [x - r, y - r, x + r, y + r]), box || [Infinity, Infinity, -Infinity, -Infinity]); return q; }
      let list = [el];
      for (const [x, y] of pts) list = list.flatMap((q) => {
        const s = (art === 'objekt' ? eraseWhole : eraseAt)(q, x, y, r); return s === q ? [q] : s;
      });
      if (list.length === 1 && list[0] === el) return el;
      const b = worldBox(el); box = box ? union(box, b) : b;
      return list;
    }, this.mode.key);
    app.quiet = false;
    if (box) { this.mode.did = true; view.redrawBox(box, !app.store.sel.size); }
    this.ring([x0, y0]); this.ring(zeiger ? [zeiger.x, zeiger.y] : [x1, y1]);
  }

  // ---------- Auswahl ----------
  selBox() { const s = this.app.store.selected(); return s.length ? boxOfAll(s) : null; }
  screenBox() {
    const b = this.mode?.t === 'xf' ? this.mode.box : this.selBox(); if (!b || isEmpty(b)) return null;
    const [x0, y0] = this.view.toScreen(b[0], b[1]), [x1, y1] = this.view.toScreen(b[2], b[3]);
    return [x0 - 6, y0 - 6, x1 + 6, y1 + 6];
  }
  handleAt(x, y, touch) {
    const b = this.screenBox(); if (!b) return null; const R = touch ? 24 : 12;
    if (Math.hypot(x - (b[0] + b[2]) / 2, y - (b[1] - 28)) < Math.min(R, 20)) return 'rot';
    const small = b[2] - b[0] < 50 || b[3] - b[1] < 50, inside = x > b[0] && x < b[2] && y > b[1] && y < b[3];
    if (small && inside) return 'move'; // sonst ließen sich kleine Elemente nur skalieren
    for (let i = 0; i < 8; i++) { if (small && i % 2) continue; const [u, v] = HANDLES[i]; if (Math.hypot(x - (b[0] + (b[2] - b[0]) * u), y - (b[1] + (b[3] - b[1]) * v)) < R) return i; }
    if (inside) return 'move'; if (!small) return null; // dünne Linien und Kleines auch knapp daneben greifen
    const q = touch ? 14 : 6; return x > b[0] - q && x < b[2] + q && y > b[1] - q && y < b[3] + q ? 'move' : null;
  }
  /** Ort des Griffs zum Verschieben, mit dem sich Markiertes beim Zeichnen bewegen lässt. Er bleibt neben den Leisten sichtbar, auch wenn die Auswahl aus dem Bild ragt */
  schiebOrt() {
    const b = this.screenBox(), { W, H } = this.view; if (!b || b[2] < 0 || b[3] < 0 || b[0] > W || b[1] > H) return null; const eng = W < 600, l = eng ? 24 : 92, mx = (b[0] + b[2]) / 2;
    return [mx - 40 < l ? Math.max(mx + 40, l) : Math.min(mx - 40, W - 24), clamp(b[1] - 28, eng ? 134 : 92, Math.max(140, H - 170))];
  }
  /** Beim Zeichnen gibt es nur Griffe außerhalb der Form: Auf und in ihr beginnt immer ein neuer Strich */
  griffAt(x, y, touch) {
    if (!this.app.store.sel.size || this.app.preview || !['stift', 'form'].includes(this.tool)) return null; const R = touch ? 20 : 13, s = this.schiebOrt(), b = this.screenBox();
    if (s && Math.hypot(x - s[0], y - s[1]) < R) return 'move'; return b && Math.hypot(x - (b[0] + b[2]) / 2, y - (b[1] - 28)) < Math.min(R, 14) ? 'rot' : null;
  }
  hoverCursor(x, y) {
    let h = this.handleAt(x, y); if (h == null && this.app.prefs.selMode === 'rect' && this.topHit(x, y, 6)) h = 'move'; this.view.canvas.style.cursor = h === 'rot' ? 'grab' : h === 'move' ? 'move' : h == null ? 'default' : ['nwse', 'ns', 'nesw', 'ew'][h % 4] + '-resize';
  }
  /** Langes, ruhiges Drücken mit dem Finger öffnet das Kontextmenü, wie der Rechtsklick */
  startPress(e, x, y) {
    const m = this.mode, { app, view } = this; clearTimeout(this.press);
    this.press = setTimeout(() => {
      if (this.mode !== m) return;
      this.cancel(); navigator.vibrate?.(12);
      if (!app.store.sel.size) { const q = this.topHit(x, y, 14); if (q) app.store.select([q.id]); } // Finger treffen ungenauer
      app.dispatchEvent(new CustomEvent('menu', { detail: { x: e.clientX, y: e.clientY, world: view.toWorld(x, y) } }));
    }, 500);
  }
  fass(e, x, y, h) { this.mode = { t: 'xf', id: e.pointerId, h, x, y, box: this.selBox(), M: I, els: this.app.store.selected(), dup: e.altKey && h === 'move', touch: e.pointerType === 'touch' }; }
  startSelect(e, x, y) {
    const { app } = this, touch = e.pointerType === 'touch', pfeil = app.prefs.selMode === 'rect' && !e.shiftKey; let h = this.handleAt(x, y, touch); const hit = pfeil && (h == null || h === 'move') ? this.topHit(x, y, touch ? 14 : 6) : null;
    if (h === 'move' && hit && !this.trifftAuswahl(x, y, touch)) h = null; // etwas anderes innerhalb des Rahmens der Auswahl, etwa ein Möbel im markierten Raum
    if (h != null && !(e.shiftKey && h === 'move')) { this.fass(e, x, y, h); return; }
    // Pfeil: Antippen wählt aus, und wer gleich weiterzieht, verschiebt
    if (hit) { app.store.select([hit.id]); this.fass(e, x, y, 'move'); this.mode.fresh = true; return; }
    this.mode = app.prefs.selMode === 'rect' ? { t: 'rect', id: e.pointerId, x0: x, y0: y, x1: x, y1: y, add: e.shiftKey } : { t: 'lasso', id: e.pointerId, pts: [x, y], add: e.shiftKey };
  }
  trifftAuswahl(x, y, touch) { const [u, v] = this.view.toWorld(x, y), R = (touch ? 14 : 6) / this.view.cam.z; return this.app.store.selected().some((e) => hitEl(e, u, v, R)); }
  topHit(x, y, r) {
    const [wx, wy] = this.view.toWorld(x, y), R = r / this.view.cam.z, L = this.app.store.layers;
    for (let i = L.length - 1; i >= 0; i--) { if (!L[i].v || L[i].lock) continue; for (let j = L[i].items.length - 1; j >= 0; j--) if (hitEl(L[i].items[j], wx, wy, R)) return L[i].items[j]; }
    return null;
  }
  endSelect(m, x, y, e) {
    const { app, view } = this, S = app.store; let poly;
    if (m.t === 'lasso') poly = m.pts; else poly = [m.x0, m.y0, x, m.y0, x, y, m.x0, y];
    let ext = 0; for (let i = 0; i < poly.length; i += 2) ext = Math.max(ext, Math.hypot(poly[i] - poly[0], poly[i + 1] - poly[1]));
    const cur = new Set(m.add ? S.sel : []);
    if (ext < 7) {
      const h = this.topHit(x, y, e.pointerType === 'touch' ? 14 : 6);
      if (h) { if (m.add && cur.has(h.id)) cur.delete(h.id); else cur.add(h.id); }
    } else {
      const w = []; const b = [Infinity, Infinity, -Infinity, -Infinity];
      for (let i = 0; i < poly.length; i += 2) { const [a, c] = view.toWorld(poly[i], poly[i + 1]); w.push(a, c); b[0] = Math.min(b[0], a); b[1] = Math.min(b[1], c); b[2] = Math.max(b[2], a); b[3] = Math.max(b[3], c); }
      for (const l of S.layers) if (l.v && !l.lock) for (const el of l.items) {
        if (!zuSehen(el, I, b) || !hits(worldBox(el), b)) continue;
        const q = probe(el); let n = 0; for (const [a, c] of q) if (inPoly(w, a, c)) n++;
        if (n >= q.length * 0.5) cur.add(el.id);
      }
    }
    S.select(cur);
  }
  dragTransform(x, y, e) {
    // Eine einzelne Form behält ihre Strichstärke, darum steht bei ihr die Mitte der Linie fest, nicht der äußere Rand
    const m = this.mode, b = typeof m.h === 'number' && m.els.length === 1 && m.els[0].fo ? kernWelt(m.els[0]) : m.box, z = this.view.cam.z; let M;
    if (!m.on) { if (Math.hypot(x - m.x, y - m.y) < (m.touch ? RUHE : 4)) return; m.on = true; }
    const cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2, fl = this.app.prefs.flucht && m.h !== 'rot', t = this.fangWeite(m.touch); if (fl && !m.Z) { m.Z = this.fluchten(m.dup ? null : new Set(m.els.map((q) => q.id))); m.eig = eigene(m.els); }
    if (m.h === 'move') { let dx = x - m.x, dy = y - m.y; if (e.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; } dx /= z; dy /= z; if (fl) { const s = e.shiftKey, w = Math.abs(dx) > Math.abs(dy); if (!s || w) dx += fang(m.Z, 0, m.eig.map((p) => p[0] + dx), t) || 0; if (!s || !w) dy += fang(m.Z, 1, m.eig.map((p) => p[1] + dy), t) || 0; } M = translate(dx, dy); const { paper } = this.app.store.doc, o = m.els.length === 1 && m.els[0].fo && ortVon(m.els, paper); if (o) m.label = `x ${laenge(o[0] + dx, paper, false)} · y ${laenge(o[1] + dy, paper)}`; }
    else if (m.h === 'rot') {
      const [sx, sy] = this.view.toScreen(cx, cy); let a = Math.atan2(y - sy, x - sx) - Math.atan2(m.y - sy, m.x - sx);
      const s = Math.PI / 12, q = Math.round(a / s) * s; const f = Math.PI / 36; if (e.ctrlKey || e.metaKey || this.app.prefs.rast) a = Math.round(a / f) * f; else if (e.shiftKey || Math.abs(a - q) < 0.03) a = q;
      m.label = Math.round((a * 180) / Math.PI) + '°'; M = rotation(a, cx, cy);
    } else {
      const [u, v] = HANDLES[m.h], ax = e.altKey ? cx : b[0] + (b[2] - b[0]) * (1 - u), ay = e.altKey ? cy : b[1] + (b[3] - b[1]) * (1 - v);
      const px = b[0] + (b[2] - b[0]) * u, py = b[1] + (b[3] - b[1]) * v, dx = (x - m.x) / z, dy = (y - m.y) / z;
      let kx = u === 0.5 ? 1 : (px + dx - ax) / (px - ax), ky = v === 0.5 ? 1 : (py + dy - ay) / (py - ay); if (Math.abs(px - ax) * z < 1e-6) kx = 1; if (Math.abs(py - ay) * z < 1e-6) ky = 1; // waagerechte und senkrechte Linien haben nur eine Ausdehnung
      if (m.h % 2 === 0 && !e.shiftKey) { // Ecken: proportional, Umschalt = frei
        const vx = px - ax, vy = py - ay; kx = ky = ((px + dx - ax) * vx + (py + dy - ay) * vy) / (vx * vx + vy * vy || 1);
      }
      if (fl && m.eig.length) { // die gezogene Kante auf eine Flucht legen
        const zieh = (q, k0, a, k) => { const r = m.eig.map((p) => p[k]), ke = q ? Math.max(...r) : Math.min(...r); if (q === 0.5 || Math.abs(ke - a) * z < 8) return null; const d = fang(m.Z, k, [a + k0 * (ke - a)], t); return d === null ? null : [k0 + d / (ke - a), Math.abs(d)]; }, X = zieh(u, kx, ax, 0), Y = zieh(v, ky, ay, 1);
        if (kx === ky && m.h % 2 === 0) { const g = X && (!Y || X[1] <= Y[1]) ? X : Y; if (g) kx = ky = g[0]; } else { if (X) kx = X[0]; if (Y) ky = Y[0]; }
      }
      const f = (k) => (Math.abs(k) < 0.01 ? 0.01 * (Math.sign(k) || 1) : k); kx = f(kx); ky = f(ky);
      m.label = kx === ky ? Math.round(kx * 100) + ' %' : `${Math.round(kx * 100)} × ${Math.round(ky * 100)} %`;
      M = scaling(kx, ky, ax, ay);
    }
    if (typeof m.h === 'number' && m.els.length === 1) { const q = massVon([bewegt(m.els[0], M)]), { paper } = this.app.store.doc; if (q && m.els[0].fo) m.label = q.art === 'linie' ? laenge(q.w, paper) : `${laenge(q.w, paper, false)} × ${laenge(q.h, paper)}`; }
    if (fl) m.hilfen = linien(m.Z, m.eig.map((p) => apply(M, ...p)), 1e-3 / z);
    m.M = M; this.view.drag(m.els, M, m.dup);
  }
  endTransform(m) {
    const { app, view } = this;
    if (!m.on) { // Tippen auf die Auswahl: anderes Element darunter wählen
      if (!m.fresh && !m.griff && m.h === 'move') { const h = this.topHit(m.x, m.y, m.touch ? 14 : 6); app.store.select(h ? [h.id] : []); }
      return;
    }
    if (m.dup) app.duplicate(m.M); else app.store.transformSel(m.M);
    view.drag(null);
  }
  dbl(e) {
    const [x, y] = this.pos(e); if (this.tool !== 'auswahl') return;
    const h = this.topHit(x, y, 8); if (h) this.app.dispatchEvent(new CustomEvent('editel', { detail: h }));
  }
  crankAngle(x, y) { const p = this.app.preview.el.m, [sx, sy] = this.view.toScreen(p[4], p[5]); return Math.atan2(y - sy, x - sx); }

  // ---------- Überlagerung ----------
  overlay(x) {
    const { app, view } = this, m = this.mode, blue = '#2f55d4', P = app.prefs;
    const both = (f, c = blue) => { x.lineWidth = 3; x.strokeStyle = 'rgba(255,255,255,.8)'; f(); x.stroke(); x.lineWidth = 1.4; x.strokeStyle = c; f(); x.stroke(); };
    if (P.sym.art !== 'aus' && ['stift', 'form', 'symmetrie'].includes(this.tool)) this.symGuide(x);
    app.preview?.overlay?.(x, view);
    if (m?.t === 'lasso' && m.pts.length > 4) { x.beginPath(); x.moveTo(m.pts[0], m.pts[1]); for (let i = 2; i < m.pts.length; i += 2) x.lineTo(m.pts[i], m.pts[i + 1]); x.closePath(); x.fillStyle = 'rgba(47,85,212,.09)'; x.fill(); x.setLineDash([5, 4]); x.strokeStyle = blue; x.lineWidth = 1.5; x.stroke(); x.setLineDash([]); }
    if (m?.t === 'rect') { x.fillStyle = 'rgba(47,85,212,.09)'; x.fillRect(m.x0, m.y0, m.x1 - m.x0, m.y1 - m.y0); x.strokeStyle = blue; x.strokeRect(m.x0, m.y0, m.x1 - m.x0, m.y1 - m.y0); }
    if (m?.hilfen?.length && (m.t === 'xf' ? m.on : m.weit >= 3)) { x.lineWidth = 1.2; x.strokeStyle = '#d3268f'; x.beginPath(); for (const [k, v, a, c] of m.hilfen) { const p = view.toScreen(...(k ? [a, v] : [v, a])), q = view.toScreen(...(k ? [c, v] : [v, c])); x.moveTo(p[0] - (k ? 12 : 0), p[1] - (k ? 0 : 12)); x.lineTo(q[0] + (k ? 12 : 0), q[1] + (k ? 0 : 12)); } x.stroke(); }
    if (app.zeigNull) { const { nx = 0, ny = 0 } = app.store.doc.paper, [X, Y] = view.toScreen(nx, ny); both(() => { x.beginPath(); x.moveTo(X, Y); x.lineTo(X + 34, Y); x.lineTo(X + 28, Y - 4); x.moveTo(X + 34, Y); x.lineTo(X + 28, Y + 4); x.moveTo(X, Y); x.lineTo(X, Y + 34); x.lineTo(X - 4, Y + 28); x.moveTo(X, Y + 34); x.lineTo(X + 4, Y + 28); x.moveTo(X + 3.5, Y); x.arc(X, Y, 3.5, 0, 7); }, '#d3268f'); }
    if (m?.t === 'draw' && m.label && m.weit >= 3) this.tag(x, m.label);
    if (app.store.sel.size) {
      const b = this.screenBox();
      if (b) {
        x.save();
        if (m?.t === 'xf' && m.on) { const V = view.matrix(), M = mul(mul(V, m.M), inv(V)); x.transform(...M); x.beginPath(); x.rect(b[0], b[1], b[2] - b[0], b[3] - b[1]); x.restore(); x.save(); x.strokeStyle = blue; x.lineWidth = 1.5; x.stroke(); if (m.label) this.tag(x, m.label); }
        else {
          both(() => { x.beginPath(); x.rect(b[0], b[1], b[2] - b[0], b[3] - b[1]); });
          if (['auswahl', 'stift', 'form'].includes(this.tool)) {
            const small = b[2] - b[0] < 50 || b[3] - b[1] < 50, mx = (b[0] + b[2]) / 2;
            both(() => { x.beginPath(); x.moveTo(mx, b[1]); x.lineTo(mx, b[1] - 21); });
            x.fillStyle = '#fff'; both(() => { x.beginPath(); x.arc(mx, b[1] - 28, 7, 0, 7); x.fill(); });
            const s = this.tool !== 'auswahl' && !m && !app.preview && this.schiebOrt();
            if (s) { const [X, Y] = s; both(() => { x.beginPath(); x.arc(X, Y, 11, 0, 7); x.fill(); }); x.lineWidth = 1.5; x.beginPath(); for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { x.moveTo(X, Y); x.lineTo(X + u * 7, Y + v * 7); x.moveTo(X + u * 4.6 - v * 2.4, Y + v * 4.6 - u * 2.4); x.lineTo(X + u * 7, Y + v * 7); x.lineTo(X + u * 4.6 + v * 2.4, Y + v * 4.6 + u * 2.4); } x.stroke(); }
            if (this.tool === 'auswahl') HANDLES.forEach(([u, v], i) => { if (small && i % 2) return; const X = b[0] + (b[2] - b[0]) * u, Y = b[1] + (b[3] - b[1]) * v, r = i % 2 ? 4 : 5.5; both(() => { x.beginPath(); x.rect(X - r, Y - r, 2 * r, 2 * r); x.fillStyle = '#fff'; x.fill(); }); });
          }
        }
        x.restore();
      }
    }
    const c = m?.t === 'erase' && this.ptr.get(m.id) ? [this.ptr.get(m.id)?.x, this.ptr.get(m.id)?.y] : this.cursor;
    if (this.tool === 'acryl' && this.cursor && !this.space && P.acryl.art !== 'kippen' && this.mode?.t !== 'pan') { const A = P.acryl, r = A.art === 'giessen' ? A.menge * 0.3 : A.breite * (A.art === 'ruehren' ? 2.5 : 1); both(() => { x.beginPath(); x.arc(...this.cursor, r, 0, 7); }, '#444'); }
    if (this.radiert() && c && c[0] != null && !this.space) both(() => { x.beginPath(); x.arc(c[0], c[1], P.eraserSize / 2, 0, 7); }, '#444');
  }
  tag(x, t) {
    const p = this.ptr.get(this.mode.id); if (!p) return; x.font = '600 13px system-ui,sans-serif'; const w = x.measureText(t).width + 16, X = Math.max(8, Math.min(p.x + 16, this.view.W - w - 8)), Y = Math.max(8, p.y - 34);
    x.fillStyle = '#1c2340'; x.beginPath(); x.roundRect ? x.roundRect(X, Y, w, 24, 6) : x.rect(X, Y, w, 24); x.fill(); x.fillStyle = '#fff'; x.textBaseline = 'middle'; x.fillText(t, X + 8, Y + 12.5);
  }
  symGuide(x) {
    const s = this.app.prefs.sym, [cx, cy] = this.view.toScreen(s.x, s.y), L = this.view.W + this.view.H, z = this.view.cam.z;
    x.strokeStyle = 'rgba(210,60,50,.38)'; x.lineWidth = 1; x.beginPath();
    const A = achse(s); if (s.art === 'spiegel') { const u = Math.cos(A) * L, v = Math.sin(A) * L; x.moveTo(cx - u, cy - v); x.lineTo(cx + u, cy + v); }
    else if (s.art === 'kachel' || s.art === 'hex') {
      const w = s.weite * z; if (w > 6) for (let i = -s.tiefe; i <= s.tiefe; i++) for (let j = -s.tiefe; j <= s.tiefe; j++) { const X = cx + (i + (s.art === 'hex' ? j / 2 : 0)) * w, Y = cy + j * w * (s.art === 'hex' ? 0.866 : 1); if (s.art === 'hex' && Math.abs(i + j) > s.tiefe) continue; x.moveTo(X + 2.5, Y); x.arc(X, Y, 2.5, 0, 7); }
    } else { const n = s.n * (s.art === 'kaleido' ? 2 : 1); for (let i = 0; i < n; i++) { const a = (s.art === 'kaleido' ? A : -Math.PI / 2) + (i / n) * 2 * Math.PI; x.moveTo(cx, cy); x.lineTo(cx + Math.cos(a) * L, cy + Math.sin(a) * L); } }
    x.stroke(); x.fillStyle = '#d23c32'; x.beginPath(); x.arc(cx, cy, 4, 0, 7); x.fill(); if (this.mode?.t === 'symc' && this.mode.label) { const p = this.ptr.get(this.mode.id); if (p) { x.beginPath(); x.arc(p.x, p.y, 4, 0, 7); x.fill(); } this.tag(x, this.mode.label); }
  }
}
export const gradText = (g) => `${(Math.round(g * 10) / 10).toLocaleString('de')}°`;
/** Spitz auslaufende Enden bei simuliertem Druck */
function taper(p, a, b) {
  const n = p.length / 3, k = Math.min(9, Math.floor(n / 3));
  for (let i = 0; i < k; i++) { const f = Math.sin(((i + 0.4) / k) * (Math.PI / 2)); if (a) p[i * 3 + 2] *= f; if (b) p[(n - 1 - i) * 3 + 2] *= f; }
}
