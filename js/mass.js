// Maße: Maßstab des Blatts, Größe der Auswahl und Bemaßung entlang von Formen.
// Bei 100 % sind 96 Einheiten des Blatts ein Zoll auf Papier, wie in jedem Browser. Der Maßstab 1 : ms rechnet das in Wirklichkeit um.
// paper.me: Einheit, paper.mo: Bemaßung ohne Einheit, wie in Bauplänen üblich.
import { mul, inv, apply, boxOf, union, emptyBox, isEmpty, scaleOf, scaling, rotation, translate, I } from './geom.js';
import { strokeGeo, kernBox, kernWelt } from './scene.js';
import { bewegt, formPunkte } from './form.js';
import { leaves } from './model.js';

export const MM = 25.4 / 96, EINHEITEN = { m: 1000, cm: 10, mm: 1 };
const STELLEN = { m: [2, 2], cm: [0, 1], mm: [0, 0] }, FONT = 'system-ui,sans-serif';
export const masstab = (paper) => ({ n: paper.ms || 100, e: paper.me || 'm' });
/** Blatteinheiten -> Wirklichkeit in der gewählten Einheit und zurück */
export const wirklich = (l, paper) => { const { n, e } = masstab(paper); return (l * MM * n) / EINHEITEN[e]; };
export const blatt = (v, paper, e = masstab(paper).e) => (v * EINHEITEN[e]) / (MM * masstab(paper).n);
const de = (v, [a, b]) => v.toLocaleString('de', { minimumFractionDigits: a, maximumFractionDigits: b, useGrouping: false });
export const laenge = (l, paper, mit = true) => { const { e } = masstab(paper); return de(wirklich(l, paper), STELLEN[e]) + (mit ? '\u00a0' + e : ''); };
/** Wert für ein Eingabefeld, genauer als die Bemaßung */
export const feldwert = (l, paper) => de(wirklich(l, paper), [0, 4]);
/** Eingabe wie „4,2“, „420 cm“ -> Blatteinheiten, sonst NaN */
export function lies(t, paper, minus) { const m = /^\s*([-−]?)\s*(\d*[.,]?\d+|\d+[.,])\s*(mm|cm|m)?\s*$/i.exec(t); return m && (minus || !m[1]) ? blatt(+m[2].replace(',', '.'), paper, m[3]?.toLowerCase()) * (m[1] ? -1 : 1) : NaN; }
export const grad = (a, halb) => { let g = (a * 180) / Math.PI; const q = halb ? 180 : 360; g = ((g % q) + q) % q; if (g > q / 2 + 1e-9) g -= q; return Math.abs(g) < 1e-7 ? 0 : g; };

/** Eine erkannte Linie, ein Rechteck oder Oval als exakte Form, sonst null */
const formen = new WeakMap();
export function alsForm(el) { if (el.t !== 's' || el.fo || el.l !== 5 || el.rad || el.weg || el.fl) return null; let f = formen.get(el); if (f === undefined) formen.set(el, (f = wandle(el))); return f; }
function wandle(el) {
  const g = strokeGeo(el), c = g.curves, d = g.press.reduce((s, v) => s + v, 0) / g.press.length, neu = (fo, p, m = el.m) => ({ ...el, fo, p, m, l: 0, g: 0 }), dreh = (a, x, y) => mul(el.m, mul(translate(x, y), rotation(a)));
  if (g.shape === 'Linie') return neu('linie', [c[0], c[1], d, c.at(-2), c.at(-1), d]);
  if (g.shape === 'Rechteck') {
    let q = [0, 8, 16, 24].map((i) => [c[i], c[i + 1]]); if ((q[1][0] - q[0][0]) * (q[2][1] - q[1][1]) - (q[1][1] - q[0][1]) * (q[2][0] - q[1][0]) < 0) q.reverse();
    const w = (i) => Math.atan2(q[(i + 1) % 4][1] - q[i][1], q[(i + 1) % 4][0] - q[i][0]), i = [0, 1, 2, 3].sort((a, b) => Math.abs(w(a)) - Math.abs(w(b)))[0], l = (a, b) => Math.hypot(q[a % 4][0] - q[b % 4][0], q[a % 4][1] - q[b % 4][1]);
    return neu('rect', formPunkte('rect', 0, 0, l(i, i + 1), l(i + 1, i + 2), d), dreh(w(i), ...q[i]));
  }
  if (g.shape !== 'Kreis' && g.shape !== 'Ellipse') return null;
  // Die vier Stützstellen liegen auf zwei konjugierten Durchmessern: daraus folgen die Achsen
  const mx = (c[0] + c[16]) / 2, my = (c[1] + c[17]) / 2, ux = c[0] - mx, uy = c[1] - my, vx = c[8] - mx, vy = c[9] - my, xx = ux * ux + vx * vx, yy = uy * uy + vy * vy, xy = ux * uy + vx * vy, z = (xx + yy) / 2, q = Math.hypot((xx - yy) / 2, xy);
  let rx = Math.sqrt(z + q), ry = Math.sqrt(Math.max(0, z - q)), a = q < 1e-9 * z ? 0 : 0.5 * Math.atan2(2 * xy, xx - yy); if (Math.abs(a) > Math.PI / 4) { a -= (Math.sign(a) * Math.PI) / 2; [rx, ry] = [ry, rx]; }
  return neu('oval', formPunkte('oval', -rx, -ry, rx, ry, d), dreh(a, mx, my));
}

// ---------- Größe der Auswahl ----------
/** Maße ohne Strichstärke: {art: 'linie', w, winkel} oder {art: 'box', w, h, winkel}. F: Lage, b: Rahmen darin. winkel fehlt bei mehreren Elementen */
export function massVon(els) {
  if (!els.length) return null; const e = els.length === 1 && (alsForm(els[0]) || els[0]);
  if (e?.fo === 'linie') { const p = e.p, [x, y] = apply(e.m, p[0], p[1]), [X, Y] = apply(e.m, p[3], p[4]); return { art: 'linie', w: Math.hypot(X - x, Y - y), winkel: Math.atan2(Y - y, X - x), von: [x, y], mitte: [(x + X) / 2, (y + Y) / 2] }; }
  const M = e && e.m, a = M && Math.hypot(M[0], M[1]), c = M && Math.hypot(M[2], M[3]), eigen = M && Math.abs(M[0] * M[2] + M[1] * M[3]) < 1e-6 * a * c, F = eigen ? M : I, b = eigen ? kernBox(e) : els.reduce((r, x) => union(r, boxOf(x.m, kernBox(x))), emptyBox());
  if (isEmpty(b)) return null; return { art: 'box', w: (b[2] - b[0]) * (eigen ? a : 1), h: (b[3] - b[1]) * (eigen ? c : 1), winkel: eigen ? Math.atan2(M[1], M[0]) : null, F, b, mitte: apply(F, (b[0] + b[2]) / 2, (b[1] + b[3]) / 2) };
}
/** Abbildung, die der Auswahl ein Maß gibt. neu: {w}, {h} oder {winkel}; gleich: Seitenverhältnis behalten. null: geht nicht */
export function massMatrix(m, neu, gleich) {
  if (neu.winkel != null) return m.winkel == null ? null : rotation(neu.winkel - m.winkel, ...m.mitte);
  const kx = neu.w != null ? neu.w / m.w : 1, ky = neu.h != null ? neu.h / m.h : 1, k = neu.w != null ? kx : ky; if (!(k > 0 && k < 1e9)) return null;
  if (m.art === 'linie') return scaling(k, k, ...m.von);
  return mul(mul(m.F, gleich ? scaling(k, k, m.b[0], m.b[1]) : scaling(kx, ky, m.b[0], m.b[1])), inv(m.F));
}
export const setzeMass = (S, neu, gleich) => { const els = S.selected(), m = massVon(els), M = m && massMatrix(m, neu, gleich); if (!M) return false; return S.editSel('Maße ändern', (e) => (els.length === 1 ? bewegt(alsForm(e) || e, M) : { ...e, m: mul(M, e.m) })); };

/** Linke obere Ecke der Auswahl, gemessen vom Nullpunkt des Blatts. y zeigt nach unten */
export function ortVon(els, paper) { let b = emptyBox(); for (const e of els) b = union(b, kernWelt(e)); return isEmpty(b) ? null : [b[0] - (paper.nx || 0), b[1] - (paper.ny || 0)]; }
export function setzeOrt(S, neu) { const o = ortVon(S.selected(), S.doc.paper); if (!o) return false; S.transformSel(translate((neu.x ?? o[0]) - o[0], (neu.y ?? o[1]) - o[1]), 'Position ändern'); return true; }

// ---------- Bemaßung ----------
/** Lässt sich entlang dieses Elements messen? */
export const messbar = (el) => el.t === 's' && (!!el.fo || (el.l === 5 && !!strokeGeo(el).shape));
const norm = (a, b, weg) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; let n = [(b[1] - a[1]) / l, (a[0] - b[0]) / l]; const q = weg ? (a[0] + b[0]) / 2 - weg[0] : 0, r = weg ? (a[1] + b[1]) / 2 - weg[1] : 0, s = weg ? n[0] * q + n[1] * r : -(Math.abs(n[1]) > 1e-6 ? n[1] : n[0]); if (s < 0) n = [-n[0], -n[1]]; return n; };
const listen = new WeakMap(), KEINE = [];
/** Maßlinien aller Elemente, die eine Bemaßung haben, in Weltkoordinaten. bm: Schriftgröße */
export function strecken(items) {
  let o = listen.get(items); if (o) return o; o = [];
  for (const top of items) for (const [roh, T] of leaves(top)) {
    if (!(roh.bm > 0)) continue; const el = alsForm(roh), e = el || roh, M = el ? mul(mul(T, inv(roh.m)), el.m) : T, g = e.t === 's' && !e.fo && e.l === 5 ? strokeGeo(e) : null, ab = e.t === 's' || e.k ? (e.s / 2) * scaleOf(M) : 0;
    const rein = (a, b, weg, kreis) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l > 1e-9) o.push({ id: top.id, a, b, l, n: norm(a, b, weg), ab, g: roh.bm, kreis }); }, P = (x, y) => apply(M, x, y);
    if (e.fo === 'linie') { rein(P(e.p[0], e.p[1]), P(e.p[3], e.p[4])); continue; }
    if (g && ['Dreieck', 'Viereck', 'Vieleck', 'Linienzug'].includes(g.shape)) { const c = g.curves, b = kernBox(e), mitte = g.closed ? P((b[0] + b[2]) / 2, (b[1] + b[3]) / 2) : null; for (let i = 0; i < c.length; i += 8) rein(P(c[i], c[i + 1]), P(c[i + 6], c[i + 7]), mitte); continue; }
    const b = kernBox(e); if (isEmpty(b)) continue; const q = [P(b[0], b[1]), P(b[2], b[1]), P(b[2], b[3]), P(b[0], b[3])], mitte = P((b[0] + b[2]) / 2, (b[1] + b[3]) / 2), w = Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]), h = Math.hypot(q[3][0] - q[0][0], q[3][1] - q[0][1]), kreis = e.fo === 'oval' && Math.abs(w - h) < 1e-6 * w;
    // Die Breite steht oben, die Höhe links, auch wenn die Form gedreht ist
    const wahl = (A, B, k) => (A[0][k] + A[1][k] <= B[0][k] + B[1][k] ? A : B); rein(...wahl([q[0], q[1]], [q[3], q[2]], 1), mitte, kreis); if (!kreis) rein(...wahl([q[0], q[3]], [q[1], q[2]], 0), mitte);
  }
  listen.set(items, o.length ? o : (o = KEINE)); return o;
}
const abstand = (s) => s.ab + s.g * 1.1;
/** Platz, den die Bemaßung der Ebenen braucht */
export function massBox(layers) {
  let b = emptyBox(); for (const l of layers) if (l.v && l.o > 0) for (const s of strecken(l.items)) { const d = abstand(s) + s.g * 1.3, x = (s.a[0] + s.b[0]) / 2 + s.n[0] * d, y = (s.a[1] + s.b[1]) / 2 + s.n[1] * d, r = s.g * 2.6; for (const [u, v] of [s.a, s.b]) b = union(b, [u + s.n[0] * d - s.g * 0.4, v + s.n[1] * d - s.g * 0.4, u + s.n[0] * d + s.g * 0.4, v + s.n[1] * d + s.g * 0.4]); b = union(b, [x - r * Math.abs(s.n[1]), y - r * Math.abs(s.n[0]), x + r * Math.abs(s.n[1]), y + r * Math.abs(s.n[0])]); }
  return b;
}
/** Eine Maßlinie unter der Abbildung S: Striche als [x, y, x, y], Text mit Ort und lesbarer Richtung */
function bau(s, S, paper) {
  const k = scaleOf(S), g = s.g * k, [ax, ay] = apply(S, ...s.a), [bx, by] = apply(S, ...s.b), [nx, ny] = s.n, d = abstand(s) * k, u = (s.ab + s.g * 0.3) * k, v = d + 0.35 * g, l = Math.hypot(bx - ax, by - ay) || 1, tx = (bx - ax) / l, ty = (by - ay) / l, q = 0.26 * g, z = [];
  for (const [x, y] of [[ax, ay], [bx, by]]) { z.push([x + nx * u, y + ny * u, x + nx * v, y + ny * v]); const X = x + nx * d, Y = y + ny * d, p = (tx - nx) * q, r = (ty - ny) * q; z.push([X - p, Y - r, X + p, Y + r]); }
  z.push([ax + nx * d, ay + ny * d, bx + nx * d, by + ny * d]); let w = Math.atan2(ty, tx); if (w > Math.PI / 2 - 1e-6) w -= Math.PI; else if (w < -Math.PI / 2 - 1e-6) w += Math.PI; const f = d + 0.72 * g;
  return { z, g, x: (ax + bx) / 2 + nx * f, y: (ay + by) / 2 + ny * f, w, t: (s.kreis ? 'Ø\u00a0' : '') + laenge(s.l, paper, !paper.mo) };
}
const TINTE = (dark) => (dark ? '#dbe2ff' : '#39456b'), DICKE = 0.075;
/** Malt Maßlinien auf die Zeichenfläche in ihrer jetzigen Abbildung. w, h: sichtbarer Bereich, dunkel: dunkles Papier, leer: ohne Papier */
export function maleMasse(x, liste, S, paper, { w, h, dunkel = false, leer = false, alpha = 1 }) {
  const k = scaleOf(S); if (!liste.length) return; x.save(); x.globalAlpha = alpha; x.globalCompositeOperation = 'source-over'; x.strokeStyle = x.fillStyle = TINTE(dunkel); x.lineCap = 'round'; x.lineJoin = 'round'; x.textAlign = 'center'; x.textBaseline = 'middle';
  for (const s of liste) {
    const g = s.g * k; if (g < 2) continue; const r = (abstand(s) + 5 * s.g) * k, a = apply(S, ...s.a), b = apply(S, ...s.b); if (Math.max(a[0], b[0]) < -r || Math.max(a[1], b[1]) < -r || Math.min(a[0], b[0]) > w + r || Math.min(a[1], b[1]) > h + r) continue;
    const B = bau(s, S, paper); x.lineWidth = Math.max(0.6, g * DICKE); x.beginPath(); for (const q of B.z) { x.moveTo(q[0], q[1]); x.lineTo(q[2], q[3]); } x.stroke();
    x.save(); x.translate(B.x, B.y); x.rotate(B.w); x.font = `${g}px ${FONT}`; if (!leer) { x.lineWidth = g * 0.3; x.strokeStyle = paper.c; x.strokeText(B.t, 0, 0); } x.fillText(B.t, 0, 0); x.restore();
  }
  x.restore();
}
/** Dieselbe Bemaßung für SVG */
export function massSvg(layers, S, paper, { dunkel, leer }) {
  const f = (v) => +v.toFixed(3), o = []; for (const l of layers) if (l.v && l.o > 0) for (const s of strecken(l.items)) { const B = bau(s, S, paper), rand = leer ? '' : ` stroke="${paper.c}" stroke-width="${f(B.g * 0.3)}" paint-order="stroke"`; o.push(`<path fill="none" stroke-width="${f(B.g * DICKE)}" d="${B.z.map((q) => `M${f(q[0])} ${f(q[1])}L${f(q[2])} ${f(q[3])}`).join('')}"/><text transform="translate(${f(B.x)} ${f(B.y)}) rotate(${f((B.w * 180) / Math.PI)})" y="${f(B.g * 0.35)}" font-size="${f(B.g)}" stroke="none"${rand}>${B.t}</text>`.replace(' stroke="none" stroke="', ' stroke="')); }
  const c = TINTE(dunkel); return o.length ? `\n<g data-ebene="Bemaßung" fill="${c}" stroke="${c}" stroke-linecap="round" stroke-linejoin="round" text-anchor="middle" font-family="${FONT}">${o.join('')}</g>` : '';
}
