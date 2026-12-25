// Der Strich, der gerade entsteht: Alles, was schon feststeht, bleibt liegen. Gerechnet und gemalt wird nur die Spitze.
// Das Ergebnis ist dasselbe wie beim fertigen Strich, denn beide benutzen dieselben Bausteine.
import { emptyBox, addPt, union, grow, hits, isEmpty } from './geom.js';
import { Wuchs, Abtastung } from './vectorize.js';
import { brushOf, ribbon, widthFn, Stationen, stampStep, stempelPolys } from './brushes.js';

const pfadVon = (polys) => { const P = new Path2D(), box = emptyBox(); for (const p of polys) { P.moveTo(p[0], p[1]); addPt(box, p[0], p[1]); for (let i = 2; i < p.length; i += 2) { P.lineTo(p[i], p[i + 1]); addPt(box, p[i], p[i + 1]); } P.closePath(); } return { P, box }; };

export class LiveStrich {
  /** el: Strich mit allen Punkten bisher. b: Feinheitsstufe der Ansicht. Ergebnis: Bereich, der sich geändert hat (in Strichkoordinaten), oder null für alles */
  weiter(el, b) {
    const br = brushOf(el.b), key = [el.l, el.g, el.b, el.s, el.c, b].join('|'), neu = key !== this.key;
    if (neu) {
      this.key = key; this.b = b; this.W = new Wuchs(el.l, el.g); this.teile = []; this.marken = [null]; this.schwanz = null; this.blatt = []; this.st = []; this.letzte = []; this.fest = this.k = 0;
      const band = br.kind === 'fill' || br.kind === 'grain' || br.id === 'ranke';
      this.A = band ? new Abtastung(0.2 / b, br.flat ? Infinity : Math.max(el.s * 0.8, 3 / b)) : null;
      this.O = br.kind === 'stamp' || br.kind === 'spray' ? new Abtastung(Math.min(0.2, el.s * 0.02), el.s * 0.8) : null; this.S = this.O && new Stationen(stampStep(br, el.s));
    }
    const geo = (this.geo = this.W.weiter(el.p)), anders = emptyBox(), dazu = (run, von) => { for (let i = Math.max(0, von - 2) * 3; i < run.length; i += 3) addPt(anders, run[i], run[i + 1]); };
    if (this.A) { const n = this.A.weiter(geo, dazu); dazu(this.A.run, n); this.#band(br, el, n); }
    if (this.O) {
      const n = this.O.weiter(geo, dazu); dazu(this.O.run, n); const k = this.S.weiter(this.O.run, n); this.st = this.S.orte;
      this.k = k; this.letzte.push(k); if (this.letzte.length > 10) this.letzte.shift(); this.fest = this.letzte.length < 10 ? 0 : Math.min(...this.letzte); // seit zehn Bildern unverändert
      if (br.kind === 'stamp') { this.blatt.length = Math.min(k, this.blatt.length); for (let i = this.blatt.length; i < this.st.length; i++) { const o = []; stempelPolys(br, el.s, this.st[i], i, 0.2 / b, o); this.blatt.push(pfadVon(o)); } }
    }
    return neu || !(this.A || this.O) ? null : grow(anders, (br.max * el.s) / 2 + 1 / b);
  }
  /** Band in abgeschlossenen Stücken. n: so viele Abtastpunkte sind unverändert */
  #band(br, el, n) {
    const { marken, teile } = this, run = this.A.run, tol = 0.2 / this.b, f = widthFn(br, br.id === 'ranke' ? el.s * 0.45 : el.s, run);
    while (marken.length > 1 && marken.at(-1).naechst >= n) marken.pop(); teile.length = marken.length - 1;
    let polys = []; ribbon(run, f, f, tol, polys, null, { von: marken.at(-1), marke: (m) => { teile.push(pfadVon(polys)); polys.length = 0; marken.push(m); } }); this.schwanz = pfadVon(polys);
  }
  /** Umriss; mit nur (Rechtecke) genügen die Stücke, die dort hineinreichen */
  pfad(nur = null) {
    const P = new Path2D(), dazu = (t) => { if (t && !isEmpty(t.box) && (!nur || nur.some((r) => hits(r, t.box)))) P.addPath(t.P); };
    this.teile.forEach(dazu); dazu(this.schwanz); this.blatt.forEach(dazu); return P;
  }
}
/** Fasst überlappende Rechtecke zusammen, bis alle getrennt liegen */
export function trenne(rs) {
  const o = []; for (let r of rs) { if (isEmpty(r)) continue; for (let i = 0; i < o.length; i++) if (hits(o[i], r)) { r = union(o[i], r); o.splice(i, 1); i = -1; } o.push(r); } return o;
}
