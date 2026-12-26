// Vorschau des Acryl-Spirographen: Ändern der Regler rechnet im Hintergrund, Kurbeln und Abspielen gießen und ziehen live weiter.
import { app } from './app.js';
import { mul, inv, scaleOf, uid, hits, boxOf, I } from './geom.js';
import { worldBox } from './scene.js';
import { umlaeufe } from './generators.js';
import { Handgriff, zeigeSolange, verwirf } from './acryl.js';
import { flach, loese, stufe, fadenRadius, RADWERK, RADGRENZE } from './radwerk.js';

/** Einstellungen für einen neuen Spirographen: Farben aus dem Schichtbecher oder die gewählte */
export const radNeu = (art) => { const A = app.prefs.acryl; return { ...RADWERK, ...A.rad, art, farben: A.schicht && A.becher.length ? A.becher.slice() : [app.prefs.color] }; };
/** Der letzte Spirograph eines Gusses, sonst -1 */
export const radIn = (el) => (el?.t === 'a' ? el.ops.findLastIndex((o) => o[0] === 6) : -1);
/** Muster für die Vorschau aus einem vorhandenen Guss */
export const radAus = (el) => { const { m, gen, ...ac } = el.ops[radIn(el)][1]; return { id: uid(), t: 'f', m: mul(el.m, m), gen, k: ac.farben[0], f: null, s: 1, ac }; };

export class Radzeug {
  /** edit: Guss, dessen letzter Spirograph verstellt wird */
  constructor(edit) { Object.assign(this, { edit, id: edit?.id || uid(), el: null, g: null, uhr: 0, voll: false }); if (edit) { const i = radIn(edit); this.davor = edit.ops.slice(0, i); this.danach = edit.ops.slice(i + 1); } else this.davor = this.danach = []; }
  /** Der Guss, auf dem gearbeitet wird: der oberste unter der Figur */
  ziel(fig) {
    if (this.edit) { if (!this.davor.length) return null; if (!this.vorher) { const { weg, ...e } = this.edit; this.vorher = { ...e, ops: this.davor }; } return this.vorher; }
    const b = boxOf(fig.m, [-100, -100, 100, 100]); return app.store.layer.items.findLast((e) => e.t === 'a' && hits(worldBox(e), b) && flach(e.ops).length < RADGRENZE) || null;
  }
  /** Lage, Handgriff und Werkzeug zu einer Figur der Vorschau */
  #baue(fig) {
    const alt = this.ziel(fig), z = app.view.cam.z, M = alt?.m || this.edit?.m || [1 / z, 0, 0, 1 / z, fig.m[4], fig.m[5]], q = { ...fig.ac, m: mul(inv(M), fig.m), gen: fig.gen }, s = scaleOf(q.m), A = app.prefs.acryl;
    // Kein Faden darf dünner sein, als die Oberflächenspannung erlaubt, sonst zerfiele er
    const fein = Math.min(q.art === 'ziehen' ? Infinity : fadenRadius(q.rate) * 0.45 * Math.sqrt(Math.max(0.06, 1 - q.leer)), q.art === 'giessen' ? Infinity : q.b * 0.5) * s, k = 1 / (z * scaleOf(M)), kr = this.edit && !alt ? this.edit.kr : A.kr;
    return { alt, M, z, op: [6, q], P: { ...A, kr: alt ? A.kr : Math.min(kr, fein), breite: (2 * fein) / k } };
  }
  /** Was die Ansicht jetzt zeigen soll: Liste für view.live. laeuft: Es wird gekurbelt oder abgespielt */
  zeige(fig, laeuft) {
    const B = this.#baue(fig), { alt, op } = B, v = app.view; clearTimeout(this.uhr); this.op = op; this.verdeckt(this.edit || alt);
    if (laeuft) {
      const f = loese(op), g0 = this.g; let g = g0; const alles = g && g.n0 === alt && g.sig === this.#sig(fig) && f.length >= Math.max(g.ab, g.zug?.ab || 0) - g.fest + 1;
      if (!alles) { g?.ende(); g = this.g = new Handgriff(alt, B.P, B.M, B.z); g.n0 = alt; g.sig = this.#sig(fig); }
      // Gleiches bleibt dieselbe Liste: Daran erkennt die Grafikeinheit, was neu ist
      const o = g.ops.slice(g.fest); g.ops.length = g.fest; f.forEach((e, i) => g.ops.push(o[i] && o[i].length === e.length && e.every((v, j) => v === o[i][j]) ? o[i] : e));
      this.#lass(); this.el = null; if (!flach(g.ops).some((e) => e[0] === 0 || e[0] === 5)) return alt ? [[alt, I]] : []; return [[g.live(this.id, v.cam.z * v.dpr * scaleOf(B.M), app.tools.sicht(B.M)), I]];
    }
    const live = this.g && this.g.etwas && this.g.n0 === alt && this.g.sig === this.#sig(fig) && this.g.ops.length - this.g.fest === loese(op).length ? this.g : null, g = live || new Handgriff(alt, B.P, B.M, B.z), el = this.#fertig(g, op); if (!live) this.#lass(); this.el = el; this.g?.ende(); this.g = null;
    if (!live) { const s = zeigeSolange(el.ops, this.danach.length ? this.edit : alt, op, true); this.uhr = setTimeout(() => { s.warte = false; v.request(); }, 130); } return [[el, I]];
  }
  #sig(f) { return JSON.stringify([f.m, { ...f.gen, t: 0 }, f.ac]); }
  #fertig(g, op) { const e = g.fertig(this.id, op); if (!this.edit) return e; return { ...this.edit, kr: e.kr, ops: this.danach.length ? [...e.ops, ...this.danach] : e.ops }; }
  #lass() { if (this.el) verwirf(this.el.ops); }
  verdeckt(el) { const v = app.view, id = el?.id; if (id === this.weg) return; this.weg = id; v.hidden = id ? new Set([id]) : null; v.redraw(); }
  /** Umdrehungen für die ganze Figur und ob gerade die erste Hälfte (Gießen) läuft */
  drehungen(fig) { const f = loese(this.op), { art } = this.op[1], u = art === 'giessen' || (art === 'beides' && fig.gen.t < 0.5) ? f.gegossen : f.umlaeufe; return (u ? u[0] : umlaeufe(fig.gen) * fig.gen.lagen) * (art === 'beides' ? 2 : 1); }
  /** Umdrehungen von Anfang bis Ende, bei 'beides' beide Bahnen */
  gesamt() { const f = loese([6, { ...this.op[1], gen: { ...this.op[1].gen, t: 1 } }]); return (f.gegossen?.[0] || 0) + (f.umlaeufe?.[0] || 0); }
  /** [gezogene, alle] Umläufe des Stäbchens und des Bechers oder null */
  get zug() { return (this.op && loese(this.op).umlaeufe) || null; }
  get guss() { return (this.op && loese(this.op).gegossen) || null; }
  raeder() { return stufe(this.op); }
  /** Übernimmt die Figur ins Blatt. Ergebnis: Kennung des Gusses oder null */
  uebernimm(fig) {
    const alt = this.ziel(fig), S = app.store; if (!this.edit && !alt && fig.ac.art === 'ziehen') { app.toast('Unter der Figur liegt keine Farbe. Gieße zuerst welche oder wähle „Beides“.'); return null; } if (this.g || !this.el) this.zeige(fig, false);
    const el = this.el, label = 'Acryl-Spirograph'; this.el = null; if (!loese(this.op).length) { this.el = el; app.toast('Diese Figur ist noch leer.'); return null; }
    if (this.edit || alt) { S.merke(el.id); S.edit(label, (e) => (e.id === el.id ? el : e)); } else S.add([el], label); app.tools.letzter = el.id; app.prefs.acryl.rad = Object.fromEntries(Object.entries(fig.ac).filter(([k]) => k !== 'farben' && k !== 'art')); app.save(); return el.id;
  }
  ende() { clearTimeout(this.uhr); this.#lass(); this.g?.ende(); this.g = this.el = null; }
}
