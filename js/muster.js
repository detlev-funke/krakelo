// Füllungen: Verläufe, Muster und eigene Motive. Ein Generator beschreibt jedes Muster als Kurven im Maß einer Zelle;
// Leinwand und SVG bekommen dieselben Kurven. Gezeichnet wird nur, was im Ausschnitt liegt, darum ist es bei jedem Zoom scharf.
import { mul, inv, apply, scaleOf, boxOf, translate, rotation, scaling, grow, clamp } from './geom.js';
import { hexToRgb, rgbToHex } from './color.js';
import { beckenVon, zeichneBecken, alsBild } from './aquarell.js';
import { formVon } from './scene.js';

/** Inhalte. d: übliche Strichstärke als Anteil der Größe, feld: B × H einer Zelle in Größen, zug: Linien statt Flächen, ab: So viele Bildpunkte je Größe braucht die Darstellung als Kurven */
export const INHALTE = {
  voll: { name: 'Einfarbig' }, lin: { name: 'Verlauf' }, rad: { name: 'Verlauf rund' }, aqua: { name: 'Aquarell' }, acryl: { name: 'Acryl' },
  schraffur: { name: 'Schraffur', d: 0.18, feld: [1, 1], zug: true, ab: 5 }, kreuz: { name: 'Kreuz\u00adschraffur', d: 0.12, feld: [1, 1], zug: true, ab: 5 },
  punkte: { name: 'Punkte', d: 0.4, feld: [1, Math.sqrt(3)], ab: 20, staerke: 'Punktgröße' }, wellen: { name: 'Wellen', d: 0.18, feld: [2, 1], zug: true, ab: 16 },
  karo: { name: 'Karo', d: 1, feld: [2, 2], ab: 16, staerke: 'Feldgröße' }, ziegel: { name: 'Ziegel', d: 0.1, feld: [2, 2], zug: true, ab: 16, staerke: 'Fugenbreite' },
  waben: { name: 'Waben', d: 0.1, feld: [1, Math.sqrt(3)], zug: true, ab: 20 }, motiv: { name: 'Motiv' }, umgebung: { name: 'Umgebung' },
};
export const istMuster = (a) => !!INHALTE[a]?.feld;
/** Inhalte, die aus Elementen bestehen: Ein Motiv wird gekachelt oder eingepasst, die fortgesetzte Umgebung liegt schon an ihrem Platz */
export const ausTeilen = (a) => a === 'motiv' || a === 'umgebung';
/** Motive in Motiven: mehr Stufen zeichnet und lädt Krakelo nicht */
export const MOTIVTIEFE = 2;
const K = 0.5522847498;
/** Muster aus nx × ny Zellen an z = {M, L, C, Z}, Größe 1 */
export function musterKurven(art, d, nx, ny, z) {
  const [B, H] = INHALTE[art].feld, zellen = (f) => { for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) f(i * B, j * H); };
  const linie = (a, b, c, e) => { z.M(a, b); z.L(c, e); };
  if (art === 'schraffur' || art === 'kreuz') { for (let j = 0; j < ny; j++) linie(0, j + 0.5, nx, j + 0.5); if (art === 'kreuz') for (let i = 0; i < nx; i++) linie(i + 0.5, 0, i + 0.5, ny); }
  else if (art === 'punkte') { const r = d / 2, k = r * K; zellen((X, Y) => { for (const [x, y] of [[X + 0.25, Y + H / 4], [X + 0.75, Y + (3 * H) / 4]]) { z.M(x + r, y); z.C(x + r, y + k, x + k, y + r, x, y + r); z.C(x - k, y + r, x - r, y + k, x - r, y); z.C(x - r, y - k, x - k, y - r, x, y - r); z.C(x + k, y - r, x + r, y - k, x + r, y); z.Z(); } }); }
  else if (art === 'wellen') { // Viertelbögen eines Sinus: Griffe bei 0,5123 und 1,0023 von π/2
    const A = 0.28, h = 0.5, a = (0.5123 / (Math.PI / 2)) * h, b = (1.0023 / (Math.PI / 2)) * h;
    for (let j = 0; j < ny; j++) { const y = j + 0.5; z.M(0, y); for (let i = 0; i < nx; i++) { const x = 2 * i; for (const [u, v] of [[0, -1], [1, 1]]) { const m = x + u + h, s = y + v * A; z.C(x + u + a, y + v * A * 0.5123, x + u + b, s, m, s); z.C(m + h - b, s, m + h - a, y + v * A * 0.5123, m + h, y); } } }
  } else if (art === 'karo') { const r = d / 2, eck = (x, y) => { z.M(x - r, y - r); z.L(x + r, y - r); z.L(x + r, y + r); z.L(x - r, y + r); z.Z(); }; zellen((X, Y) => { eck(X + 0.5, Y + 0.5); eck(X + 1.5, Y + 1.5); }); }
  else if (art === 'ziegel') { for (let j = 0; j < 2 * ny; j++) linie(0, j, nx * 2, j); zellen((X, Y) => { linie(X + 0.5, Y, X + 0.5, Y + 1); linie(X + 1.5, Y + 1, X + 1.5, Y + 2); }); }
  else if (art === 'waben') { const s = 1 / Math.sqrt(3); zellen((X, Y) => { z.M(X + 0.5, Y + s / 2); z.L(X, Y + s); z.L(X, Y + 2 * s); z.L(X + 0.5, Y + 2.5 * s); z.L(X + 0.5, Y + 3.5 * s); z.M(X + 0.5, Y + s / 2); z.L(X + 1, Y + s); z.M(X + 0.5, Y + 2.5 * s); z.L(X + 1, Y + 2 * s); }); }
}
/** Anteil der Fläche, den das Muster deckt */
export function deckung({ a, d }) {
  const s = 1 / Math.sqrt(3); return clamp({ schraffur: d, kreuz: 1 - (1 - d) ** 2, punkte: (Math.PI * d * d) / 2 / Math.sqrt(3), wellen: d * 1.17, karo: (d * d) / 2, ziegel: d + (d / 2) * (1 - d), waben: (d * 4 * s) / Math.sqrt(3) + (d * 2 * s) / Math.sqrt(3) }[a] ?? 1, 0, 1);
}
const mische = (a, b, t) => { const p = hexToRgb(a), q = hexToRgb(b); return rgbToHex(...p.map((v, i) => v + (q[i] - v) * t)); };
/** Eine Farbe für die ganze Fläche, etwa für die Gebietssuche: Ein Muster zählt dort als eine Fläche */
export const mittel = (el) => { const u = el.fu; return u.a === 'lin' || u.a === 'rad' ? mische(el.f, u.c2, 0.5) : istMuster(u.a) && u.h ? mische(u.h, el.f, deckung(u)) : el.f; };
/** Enden eines Verlaufs in den Maßen des Elements */
function verlauf(u, b) { const cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2, w = (u.w * Math.PI) / 180, c = Math.cos(w), s = Math.sin(w), l = (Math.abs(c) * (b[2] - b[0]) + Math.abs(s) * (b[3] - b[1])) / 2; return { cx, cy, r: Math.max(b[2] - b[0], b[3] - b[1]) / 2 || 1, x: c * l, y: s * l }; }
/** Zellen eines Gitters T (Zelle B × H), die das Rechteck b treffen: auf die erste verschobenes Gitter und Anzahl */
function gitter(T, B, H, b, rand = 0) { const v = grow(boxOf(inv(T), b), rand), i = Math.floor(v[0] / B), j = Math.floor(v[1] / H); return { T: mul(T, translate(i * B, j * H)), nx: Math.ceil(v[2] / B) - i, ny: Math.ceil(v[3] / H) - j }; }
/** Zelle eines Motivs in seinen eigenen Maßen: B × H und die Plätze darin */
const motivZelle = (u) => { const [w, h] = u.b, ab = u.ab * Math.max(w, h), B = w + ab, H = h + ab; return u.p === 'versetzt' ? { B, H: 2 * H, orte: [[0, 0], [B / 2, H], [-B / 2, H]] } : { B, H, orte: [[0, 0]] }; };
/** Lage des Motivs in den Maßen des Elements. Eingepasst deckt es die ganze Fläche, sonst beginnt eine Kachel am Ursprung */
function motivLage(u, b) {
  if (u.a === 'umgebung') return [1, 0, 0, 1, 0, 0];
  const [w, h] = u.b, W = (u.w * Math.PI) / 180; if (u.p !== 'passt') { const s = u.g / w; return mul(rotation(W), scaling(s)); }
  const cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2, r = boxOf(rotation(-W, cx, cy), b), s = Math.max((r[2] - r[0]) / w, (r[3] - r[1]) / h); return mul(rotation(W, cx, cy), [s, 0, 0, s, cx - (s * w) / 2, cy - (s * h) / 2]);
}

// ---------- Leinwand ----------
const stift = (P) => ({ M: (x, y) => P.moveTo(x, y), L: (x, y) => P.lineTo(x, y), C: (...a) => P.bezierCurveTo(...a), Z: () => P.closePath() });
const kacheln = new Map(), flaeche = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
const setz = (ctx, T) => ctx.setTransform(T[0], T[1], T[2], T[3], T[4], T[5]);
/** Eine Zelle als kleines Bild, doppelt so fein wie die Ausgabe. w × h: Bildpunkte der Zelle dort */
function kachel(u, f, w, h) {
  const N = Math.max(4, Math.ceil(w * 2)), M = Math.max(4, Math.ceil(h * 2)), k = [u.a, u.d, f, N, M].join(); let c = kacheln.get(k); if (c) { kacheln.delete(k); kacheln.set(k, c); return c; }
  const [B, H] = INHALTE[u.a].feld, P = new Path2D(); c = flaeche(N, M); const x = c.getContext('2d'); musterKurven(u.a, u.d, 3, 3, stift(P)); x.setTransform(N / B, 0, 0, M / H, -N, -M); male(x, P, u, f);
  if (kacheln.size > 60) kacheln.delete(kacheln.keys().next().value); kacheln.set(k, c); return c;
}
function male(x, P, u, f) { if (INHALTE[u.a].zug) { x.strokeStyle = f; x.lineWidth = u.d; x.lineCap = 'butt'; x.lineJoin = 'round'; x.stroke(P); } else { x.fillStyle = f; x.fill(P); } }
/**
 * Füllt den Pfad P. S: lokal -> Gerätepixel, U: Maß, in dem P angegeben ist, -> Gerätepixel (bei tiefem Zoom die Einheitsmatrix, sonst S),
 * b: Rahmen des Elements (lokal), malEl: drawEl aus scene.js. Deckt sich Halbdurchsichtiges, hat drawPath schon eine Gruppe daraus gemacht.
 */
export function fuelle(ctx, el, P, S, U, b, env, malEl) {
  const u = el.fu, a = ctx.globalAlpha, J = inv(U), voll = (c, q = 1) => { ctx.globalAlpha = a * q; ctx.fillStyle = c; ctx.fill(P, 'evenodd'); ctx.globalAlpha = a; }; setz(ctx, U);
  if (u.a === 'lin' || u.a === 'rad') {
    const v = verlauf(u, b), T = mul(J, S), [cx, cy] = apply(T, v.cx, v.cy); let g;
    if (u.a === 'rad') g = ctx.createRadialGradient(cx, cy, 0, cx, cy, v.r * scaleOf(T)); else { const [x, y] = apply(T, v.cx - v.x, v.cy - v.y), [X, Y] = apply(T, v.cx + v.x, v.cy + v.y); g = ctx.createLinearGradient(x, y, X === x && Y === y ? X + 1e-6 : X, Y); }
    g.addColorStop(0, el.f); g.addColorStop(1, u.c2); voll(g); return;
  }
  if (u.a === 'aqua') { // Gerechnete Farbe, vom Umriss gestochen scharf abgeschnitten. Bis sie da ist, vertritt sie ein heller Ton
    const F = formVon(el); ctx.save(); ctx.clip(P, 'evenodd'); const da = zeichneBecken(ctx, beckenVon(el, F), F, S, env, a); ctx.restore(); if (!da) { setz(ctx, U); voll(el.f, 0.55); } return;
  }
  if (!ausTeilen(u.a) && !istMuster(u.a)) { voll(el.f); return; } if (u.h) voll(u.h);
  // Sichtbarer Teil in Gerätepixeln
  const s = boxOf(S, b), q = env.clip || [0, 0, env.w, env.h], da = [Math.max(q[0], s[0]) - 1, Math.max(q[1], s[1]) - 1, Math.min(q[2], s[2]) + 1, Math.min(q[3], s[3]) + 1]; if (da[2] <= da[0] || da[3] <= da[1]) return;
  if (ausTeilen(u.a)) { motiv(ctx, el, P, S, U, b, da, env, malEl, a); return; }
  const R = mul(S, mul(rotation((u.w * Math.PI) / 180), scaling(u.g))), k = scaleOf(R), I_ = INHALTE[u.a], [B, H] = I_.feld;
  if (!(k > 2.5)) { voll(el.f, deckung(u)); return; } const G = gitter(R, B, H, da, 1);
  if (k < I_.ab) { const c = kachel(u, el.f, Math.hypot(R[0], R[1]) * B, Math.hypot(R[2], R[3]) * H), p = ctx.createPattern(c, 'repeat'); p.setTransform(new DOMMatrix(mul(J, mul(G.T, [B / c.width, 0, 0, H / c.height, 0, 0])))); ctx.imageSmoothingEnabled = true; voll(p); return; }
  const Q = new Path2D(); musterKurven(u.a, u.d, G.nx, G.ny, stift(Q)); ctx.save(); ctx.clip(P, 'evenodd'); setz(ctx, G.T); male(ctx, Q, u, el.f); ctx.restore();
}
const motivBilder = new WeakMap(), blaetter = []; let tiefe = 0;
/** Kachelt oder passt ein. Bis etwa 1000 Bildpunkte entsteht die Kachel einmal als Bild in der Auflösung der Ausgabe, größere werden einzeln gezeichnet */
function motiv(ctx, el, P, S, U, b, da, env, malEl, a) {
  const u = el.fu; if (tiefe >= MOTIVTIEFE) { ctx.fillStyle = el.f; ctx.fill(P, 'evenodd'); return; }
  const T = mul(S, motivLage(u, b)), fest = u.a === 'umgebung', Z = fest ? { B: b[2] - b[0], H: b[3] - b[1] } : motivZelle(u), passt = fest || u.p === 'passt', k = scaleOf(T), w = Math.hypot(T[0], T[1]) * Z.B, h = Math.hypot(T[2], T[3]) * Z.H; if (!(k > 0) || Math.max(w, h) < 1.5) return;
  let fehlt = false; const E = { ...env, clip: null, leer: true, vorrat: null, nachher: null, assets: (id) => { const im = env.assets(id); if (!im) fehlt = true; return im; } }, G = passt ? null : gitter(T, Z.B, Z.H, da, 0); tiefe++;
  try {
    if (!passt && Math.max(w, h) < 1000) {
      const f = Math.max(w, h) < 500 ? 2 : 1.4, N = Math.max(1, Math.ceil(w * f)), M = Math.max(1, Math.ceil(h * f)), m = [N, M, u.p, u.ab, env.dark ? 1 : 0].join(); let v = motivBilder.get(u.c); if (!v) motivBilder.set(u.c, (v = new Map())); let c = v.get(m);
      if (!c) {
        c = flaeche(N, M); const x = c.getContext('2d'), F = [N / Z.B, 0, 0, M / Z.H, 0, 0]; for (const [X, Y] of Z.orte) for (const e of u.c) malEl(x, e, mul(F, translate(X, Y)), { ...E, w: N, h: M });
        if (!fehlt) { if (v.size > 3) v.delete(v.keys().next().value); v.set(m, c); }
      }
      const p = ctx.createPattern(c, 'repeat'); p.setTransform(new DOMMatrix(mul(inv(U), mul(G.T, [Z.B / c.width, 0, 0, Z.H / c.height, 0, 0])))); setz(ctx, U); ctx.fillStyle = p; ctx.fill(P, 'evenodd'); return;
    }
    // Für sich gezeichnet und dann beschnitten aufgelegt: So mischt sich im Motiv nichts mit dem Untergrund
    const x0 = Math.floor(da[0]), y0 = Math.floor(da[1]), W = Math.ceil(da[2]) - x0, V = Math.ceil(da[3]) - y0, c = (blaetter[tiefe] ||= flaeche(W, V)); if (c.width < W || c.height < V || c.width > 2 * W + 64) { c.width = W; c.height = V; } const x = c.getContext('2d'), F = translate(-x0, -y0); x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, c.width, c.height);
    const e = { ...E, w: W, h: V }; if (passt) for (const q of u.c) malEl(x, q, mul(F, T), e); else for (let j = -1; j < G.ny; j++) for (let i = -1; i < G.nx; i++) for (const [X, Y] of Z.orte.slice(0, 2)) for (const q of u.c) malEl(x, q, mul(F, mul(G.T, translate(i * Z.B + X, j * Z.H + Y))), e);
    ctx.save(); setz(ctx, U); ctx.clip(P, 'evenodd'); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = a; ctx.drawImage(c, 0, 0, W, V, x0, y0, W, V); ctx.restore();
  } finally { tiefe--; }
}

// ---------- SVG ----------
/** Inhalt einer Fläche als SVG in den Maßen des Elements. d: Pfad, Kl: Vergrößerung bis zur Ausgabe, fix(K): Zahlenformat, elSvg: ein Element als SVG */
export function fuellSvg(el, d, b, Kl, fix, env, elSvg) {
  const u = el.fu, id = 'fuell-' + env.defs.size, f = fix(Kl), M = (T) => `matrix(${T.map((v) => +v.toPrecision(12)).join(' ')})`, flach = (c) => `<path fill="${c}" fill-rule="evenodd" d="${d}"/>`;
  if (u.a === 'lin' || u.a === 'rad') {
    const v = verlauf(u, b), st = `<stop offset="0" stop-color="${el.f}"/><stop offset="1" stop-color="${u.c2}"/>`;
    env.defs.set(id, u.a === 'rad' ? `<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="${f(v.cx)}" cy="${f(v.cy)}" r="${f(v.r)}">${st}</radialGradient>` : `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${f(v.cx - v.x)}" y1="${f(v.cy - v.y)}" x2="${f(v.cx + v.x)}" y2="${f(v.cy + v.y)}">${st}</linearGradient>`); return flach(`url(#${id})`);
  }
  if (u.a === 'aqua' && typeof document !== 'undefined') { const i = alsBild(beckenVon(el, formVon(el))); env.defs.set(id, `<clipPath id="${id}"><path clip-rule="evenodd" d="${d}"/></clipPath>`); return `<g clip-path="url(#${id})"${env.dark ? '' : ' style="mix-blend-mode:multiply"'}><image x="${f(i.x)}" y="${f(i.y)}" width="${f(i.w)}" height="${f(i.h)}" preserveAspectRatio="none" href="${i.href}"/></g>`; }
  if (!ausTeilen(u.a) && !istMuster(u.a)) return flach(el.f); const grund = u.h ? flach(u.h) : '';
  env.defs.set(id, `<clipPath id="${id}"><path clip-rule="evenodd" d="${d}"/></clipPath>`); const im = (s) => `${grund}<g clip-path="url(#${id})">${s}</g>`;
  const kachelweise = (T, B, H, s) => { env.defs.set(id, `<pattern id="${id}" patternUnits="userSpaceOnUse" width="${+B.toPrecision(12)}" height="${+H.toPrecision(12)}" patternTransform="${M(T)}">${s}</pattern>`); return grund + flach(`url(#${id})`); };
  if (ausTeilen(u.a)) {
    if ((env.motiv ||= 0) >= MOTIVTIEFE) return flach(el.f); const T = motivLage(u, b), fest = u.a === 'umgebung', Z = fest ? null : motivZelle(u), k = Kl * scaleOf(T) || 1; env.motiv++;
    try {
      const s = `<g transform="scale(${+(1 / k).toPrecision(12)})">${u.c.map((e) => elSvg(e, scaling(k), env)).join('')}</g>`; if (fest || u.p === 'passt') return im(`<g transform="${M(T)}">${s}</g>`);
      const G = gitter(T, Z.B, Z.H, b), n = G.nx * G.ny; if (n > 3000) return kachelweise(T, Z.B, Z.H, Z.orte.map(([x, y]) => `<g transform="translate(${x} ${y})">${s}</g>`).join(''));
      const kopie = id + '-motiv', o = []; env.defs.set(kopie, `<g id="${kopie}">${s}</g>`); for (let j = -1; j < G.ny; j++) for (let i = -1; i < G.nx; i++) for (const [x, y] of Z.orte.slice(0, 2)) o.push(`<use href="#${kopie}" x="${+(i * Z.B + x).toPrecision(9)}" y="${+(j * Z.H + y).toPrecision(9)}"/>`); return im(`<g transform="${M(G.T)}">${o.join('')}</g>`);
    } finally { env.motiv--; }
  }
  const T = mul(rotation((u.w * Math.PI) / 180), scaling(u.g)), [B, H] = INHALTE[u.a].feld, n = fix(Kl * u.g), art = INHALTE[u.a].zug ? `fill="none" stroke="${el.f}" stroke-width="${+u.d.toFixed(4)}" stroke-linejoin="round"` : `fill="${el.f}"`;
  const pfad = (nx, ny) => { let s = ''; musterKurven(u.a, u.d, nx, ny, { M: (x, y) => { s += `M${n(x)} ${n(y)}`; }, L: (x, y) => { s += `L${n(x)} ${n(y)}`; }, C: (...a) => { s += 'C' + a.map(n).join(' '); }, Z: () => { s += 'Z'; } }); return `<path ${art} d="${s}"/>`; };
  const G = gitter(T, B, H, b, 1); if ((u.a === 'schraffur' || u.a === 'kreuz' ? G.nx + G.ny : G.nx * G.ny) > 5000) return kachelweise(T, B, H, `<g transform="translate(${-B} ${-H})">${pfad(3, 3)}</g>`);
  return im(`<g transform="${M(G.T)}">${pfad(G.nx, G.ny)}</g>`);
}
