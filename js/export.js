// Export als SVG/PNG/.krakelo sowie Teilen und Herunterladen.
import { mul, grow, scaleOf, clamp, boxOf } from './geom.js';
import { strokeGeo, subsOf, localBox, FONTS, textLayout, nackt } from './scene.js';
import { sample } from './vectorize.js';
import { brushOf, strokePolys, washPolys, stations } from './brushes.js';
import { frame, planBild, planDruck, maleGanz, druckPNG } from './druck.js';
import { lum } from './color.js';
import { rechenbar, alsBild } from './aquarell.js';
import { acrylBild } from './acryl.js';
import { stringify } from './format.js';
import { fuellSvg } from './muster.js';
import { ringe } from './flaeche.js';
import { massSvg, masstab } from './mass.js';

// Steuerzeichen und halbe Ersatzzeichenpaare sind in XML verboten und machten die ganze Datei unlesbar
const esc = (s) => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const F = (v) => +v.toPrecision(12), M = (m) => ` transform="matrix(${m.map(F).join(' ')})"`;
/** Zahlenformat, das nach der Vergrößerung K noch auf ein Hundertstel Pixel genau ist */
const fix = (K) => { const n = clamp(Math.ceil(2 + Math.log10(K || 1)), 0, 12); return (v) => +v.toFixed(n); };
const polyD = (ps, f) => ps.map((p) => { let s = 'M' + f(p[0]) + ' ' + f(p[1]) + 'L'; for (let i = 2; i < p.length; i += 2) s += f(p[i]) + ' ' + f(p[i + 1]) + ' '; return s + 'Z'; }).join('');
const curveD = (c, z, f) => { if (!c.length) return ''; let s = `M${f(c[0])} ${f(c[1])}`; for (let i = 0; i < c.length; i += 8) s += `C${f(c[i + 2])} ${f(c[i + 3])} ${f(c[i + 4])} ${f(c[i + 5])} ${f(c[i + 6])} ${f(c[i + 7])}`; return s + (z ? 'Z' : ''); };
/** Mittlere Deckung der Korntextur (siehe grainTile): im SVG steht eine glatte Fläche gleicher Helligkeit */
const GRAIN = { 0.36: 0.7, 0.46: 0.56 };
let mctx;
/** Abstand von der Zeilenmitte zur Grundlinie: "dominant-baseline" verstehen viele Zeichenprogramme nicht */
const baseline = (e) => { mctx ||= document.createElement('canvas').getContext('2d'); mctx.font = `100px ${FONTS[e.f] || FONTS.sans}`; const at = (b) => { mctx.textBaseline = b; return mctx.measureText('x').fontBoundingBoxAscent; }; return ((at('alphabetic') - at('middle')) * e.s) / 100 || e.s * 0.35; };

/** Ein Element als SVG. P: Lage der Eltern, env: {doc, dark, defs}. Rechnet wie drawEl in scene.js. */
function elSvg(e, P, env) {
  if (e.rad) {
    const innen = elSvg(nackt(e), P, env); if (!innen) return ''; const id = 'radiert-' + env.defs.size, b = grow(boxOf(mul(P, e.m), localBox(e)), 4), g = fix(1), S = mul(P, e.m);
    const zug = ({ r, p, m }) => { const G = m ? mul(S, m) : S, f = fix(scaleOf(G)); return p.length < 4 ? `<circle${M(G)} cx="${f(p[0])}" cy="${f(p[1])}" r="${f(r)}" fill="#000"/>` : `<path${M(G)} fill="none" stroke="#000" stroke-width="${f(2 * r)}" stroke-linecap="round" stroke-linejoin="round" d="M${p.map(f).join(' ')}"/>`; };
    const wo = `x="${g(b[0])}" y="${g(b[1])}" width="${g(b[2] - b[0])}" height="${g(b[3] - b[1])}"`; env.defs.set(id, `<mask id="${id}" maskUnits="userSpaceOnUse" ${wo}><rect ${wo} fill="#fff"/>${e.rad.map(zug).join('')}</mask>`);
    return `<g mask="url(#${id})"${((e.t === 's' && brushOf(e.b).comp) || e.fu?.a === 'aqua') && !env.dark ? ' style="mix-blend-mode:multiply"' : ''}>${innen}</g>`;
  }
  const S = mul(P, e.m), K = scaleOf(S), a = e.o ?? 1, f = fix(K), op = a < 1 ? ` opacity="${+a.toFixed(3)}"` : '';
  if (!(K > 0)) return '';
  // Nasse Farbe gibt es nur als gerechnetes Bild. Ohne Zeichenfläche (Tests) bleibt der einfache Strich.
  if (e.n && rechenbar(e) && typeof document !== 'undefined') { const b = alsBild(e), q = e.t === 'g' ? op : ''; return `<image${M(S)}${q}${env.dark ? '' : ' style="mix-blend-mode:multiply"'} x="${f(b.x)}" y="${f(b.y)}" width="${f(b.w)}" height="${f(b.h)}" preserveAspectRatio="none" href="${b.href}"/>`; }
  if (e.t === 'a') { if (typeof document === 'undefined') return ''; const b = acrylBild(e, K); let rand = ''; if (e.form) { rand = 'form-' + env.defs.size; env.defs.set(rand, `<clipPath id="${rand}"><path${M(S)} clip-rule="evenodd" d="${ringe(e.form).r.map((p) => { let q = 'M'; for (let i = 0; i < p.length; i += 2) q += f(p[i]) + ' ' + f(p[i + 1]) + ' '; return q + 'Z'; }).join('')}"/></clipPath>`); }
    return `${rand ? `<g clip-path="url(#${rand})">` : ''}<image${M(S)}${op} x="${f(b.x)}" y="${f(b.y)}" width="${f(b.w)}" height="${f(b.h)}" preserveAspectRatio="none" href="${b.href}"/>${rand ? '</g>' : ''}`; }
  if (e.t === 'g') { const c = e.c.map((x) => elSvg(x, S, env)).join(''); return op && c ? `<g${op}>${c}</g>` : c; }
  if (e.t === 's') {
    const b = brushOf(e.b), g = strokeGeo(e), mix = b.comp && !env.dark ? ' style="mix-blend-mode:multiply"' : '', al = +((b.alpha ?? 1) * (GRAIN[b.grain] ?? 1)).toFixed(3), fo = al < 1 ? ` fill-opacity="${al}"` : '';
    if (b.flat && e.p.length > 3) return `<path${M(S)}${op}${mix} fill="none" stroke="${e.c}" stroke-width="${f(e.s)}" stroke-linecap="round" stroke-linejoin="round"${al < 1 ? ` stroke-opacity="${al}"` : ''} d="${curveD(g.curves, g.closed, f)}"/>`;
    const tol = 0.2 / K, runs = sample(g, tol, null, Math.max(e.s * 0.8, 3 / K));
    if (b.kind === 'spray') {
      const id = 'spray-' + e.c.slice(1); env.defs.set(id, `<radialGradient id="${id}">${[[0, 0.34], [0.3, 0.2], [0.6, 0.07], [1, 0]].map(([t, q]) => `<stop offset="${t}" stop-color="${e.c}" stop-opacity="${q}"/>`).join('')}</radialGradient>`);
      return `<g${M(S)} fill="url(#${id})">${runs.flatMap((r) => stations(r, () => e.s * 0.16)).map(([x, y, p]) => `<circle cx="${f(x)}" cy="${f(y)}" r="${f((e.s / 2) * b.w(p) * 1.45)}" opacity="${+(a * (0.35 + 0.65 * p)).toFixed(3)}"/>`).join('')}</g>`;
    }
    if (b.kind === 'wash') {
      const w = e.w ?? 0.5, seed = (e.p[0] * 131 + e.p[1] * 717 + 1) | 0, amp = 0.1 + w * 0.34, n = env.defs.size, id = 'saum-' + n, lay = (q, s) => polyD(washPolys(b, e.s, runs, tol * 1.5, seed + q, amp, s), f), x = localBox(e), r = grow(x, e.s); let fill = e.c;
      // Innen aufgehellt, damit der Pigmentsaum am Rand stehen bleibt
      env.defs.set(id, `<mask id="${id}" maskUnits="userSpaceOnUse" x="${f(r[0])}" y="${f(r[1])}" width="${f(r[2] - r[0])}" height="${f(r[3] - r[1])}"><rect x="${f(r[0])}" y="${f(r[1])}" width="${f(r[2] - r[0])}" height="${f(r[3] - r[1])}" fill="#fff"/><path fill="#000" fill-opacity="${+(0.12 + w * 0.34).toFixed(3)}" d="${lay(0, 0.9)}"/></mask>`);
      if (e.c2) { const m = e.p.length, q = 'verlauf-' + n; fill = `url(#${q})`; env.defs.set(q, `<linearGradient id="${q}" gradientUnits="userSpaceOnUse" x1="${f(e.p[0])}" y1="${f(e.p[1])}" x2="${f(e.p[m - 3] + 0.01)}" y2="${f(e.p[m - 2] + 0.01)}"><stop offset="0" stop-color="${e.c2}"/><stop offset=".75" stop-color="${e.c}"/></linearGradient>`); }
      return `<g${M(S)} opacity="${+(a * (0.95 - w * 0.45) * 0.9).toFixed(3)}"${mix} fill="${fill}" fill-opacity=".42" mask="url(#${id})">${[0, 1, 2].map((i) => `<path d="${lay(i * 13, 1.08 - i * 0.1)}"/>`).join('')}</g>`;
    }
    return `<path${M(S)}${op}${mix} fill="${e.c}"${fo} d="${polyD(strokePolys(b, e.s, runs, tol), f)}"/>`;
  }
  if (e.t === 'p' || e.t === 'f') {
    const d = subsOf(e).map((s) => { if (!s.pts) return curveD(s.curves, s.closed, f); let q = 'M'; for (let i = 0; i < s.pts.length; i += 2) q += f(s.pts[i]) + ' ' + f(s.pts[i + 1]) + ' '; return q + (s.closed ? 'Z' : ''); }).join('');
    if (e.f && e.fu && e.fu.a !== 'voll') return `<g${M(S)}${op}>${fuellSvg(e, d, localBox(e), K, fix, env, elSvg)}${e.k ? `<path fill="none" stroke="${e.k}" stroke-width="${f(Math.max(e.s, 0.35 / K))}" stroke-linecap="round" stroke-linejoin="round" d="${d}"/>` : ''}</g>`;
    const op2 = op && e.f && e.k ? ` fill-opacity="${+a.toFixed(3)}" stroke-opacity="${+a.toFixed(3)}"` : op; // Füllung und Linie einzeln, wie auf dem Blatt
    return `<path${M(S)}${op2} fill="${e.f || 'none'}" fill-rule="evenodd"${e.k ? ` stroke="${e.k}" stroke-width="${f(Math.max(e.s, 0.35 / K))}" stroke-linecap="round" stroke-linejoin="round"` : ''} d="${d}"/>`;
  }
  if (e.t === 'i') { const src = env.doc.assets[e.a]?.src; return src ? `<image${M(S)}${op} width="${f(e.w)}" height="${f(e.h)}" preserveAspectRatio="none" href="${esc(src)}"/>` : ''; }
  const l = textLayout(e), dy = baseline(e);
  return `<g${M(S)}${op} fill="${e.c}" font-size="${f(e.s)}" font-family="${esc(FONTS[e.f] || FONTS.sans)}">${l.lines.map((t, i) => `<text x="0" y="${f(l.lh * (i + 0.5) + dy)}" xml:space="preserve">${esc(t)}</text>`).join('')}</g>`;
}
/** Papierlinien wie drawPaper in view.js; die feine Aquarellkörnung bleibt weg */
function paperSvg(paper, b, z, k) {
  const w = (b[2] - b[0]) * k, h = (b[3] - b[1]) * k, out = [`<rect width="100%" height="100%" fill="${paper.c}"/>`]; if (!['kariert', 'liniert', 'punkte'].includes(paper.k)) return out[0];
  const dark = lum(paper.c) < 0.4, ink = dark ? '#ffffff' : paper.k === 'liniert' ? '#5b7fb8' : '#4f86c6', f = (v) => +v.toFixed(2), u = k / z; let step = 20; while (step * z < 9) step *= 5; while (step * z >= 45) step /= 5;
  for (const [s, al] of [[step, clamp((step * z - 9) / 14, 0, 1) * 0.34], [step * 5, 0.34]]) {
    if (al < 0.01) continue; let d = ''; const at = (o, len) => { const r = []; for (let i = Math.ceil(o / s); i * s <= o + len; i++) r.push(f((i * s - o) * k)); return r; }, X = at(b[0], w / k), Y = at(b[1], h / k), o = +(dark ? al * 0.6 : al).toFixed(3);
    if (paper.k === 'punkte') { for (const x of X) for (const y of Y) d += `M${x} ${y}h0`; out.push(`<path d="${d}" stroke="${ink}" stroke-opacity="${o}" stroke-width="${f(2.4 * u)}" stroke-linecap="round"/>`); continue; }
    for (const y of Y) d += `M0 ${y}H${f(w)}`; if (paper.k === 'kariert') for (const x of X) d += `M${x} 0V${f(h)}`;
    out.push(`<path d="${d}" stroke="${ink}" stroke-opacity="${o}" stroke-width="${f(u)}"/>`);
  }
  return out.join('');
}
export function toSVG(doc, layers = doc.layers, { bg = true } = {}) {
  // Auf handliche Maße bringen, damit auch winzige oder riesige Zeichnungen exakt bleiben
  const { b, s, z } = frame(layers), k = s < 50 || s > 8000 ? 1000 / s : 1, w = +((b[2] - b[0]) * k).toFixed(2), h = +((b[3] - b[1]) * k).toFixed(2), G = [k, 0, 0, k, -b[0] * k, -b[1] * k], env = { doc, dark: bg && lum(doc.paper.c) < 0.4, defs: new Map() };
  const body = layers.filter((l) => l.v && l.o > 0).map((l) => `<g${l.o < 1 ? ` opacity="${+l.o.toFixed(3)}"` : ''}${l.b !== 'normal' ? ` style="mix-blend-mode:${l.b}"` : ''} data-ebene="${esc(l.n)}">${l.items.map((e) => elSvg(e, G, env)).join('')}</g>`).join('\n');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}"><title>${esc(doc.name)}</title>${env.defs.size ? `<defs>${[...env.defs.values()].join('')}</defs>` : ''}${bg ? paperSvg(doc.paper, b, z, k) : ''}\n${body}${massSvg(layers, G, doc.paper, { dunkel: env.dark, leer: !bg })}\n</svg>`;
}
/** Bild in Bildschirmgröße, längste Seite px */
export async function toPNG(app, layers = app.store.layers, { bg = true, px, signal, plan = planBild(layers, px) } = {}) {
  const c = await maleGanz(app, plan, layers, { bg, signal });
  return new Promise((ok, no) => c.toBlob((q) => (q ? ok(q) : no(new Error('Das Bild ist zu groß für diesen Browser.'))), 'image/png'));
}
export const fileName = (n) => n.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').replace(/^[.\s]+|[.\s]+$/g, '').slice(0, 80) || 'krakelo';

export const KINDS = { png: 'Bild (PNG)', svg: 'Vektor (SVG)', krakelo: 'Krakelo-Datei' };
export async function makeFile(app, kind, { layers, bg = true, signal, verlauf = false } = {}) {
  const doc = app.store.doc, n = fileName(doc.name);
  if (kind === 'png') return new File([await toPNG(app, layers, { bg, signal })], n + '.png', { type: 'image/png' });
  if (kind === 'svg') return new File([toSVG(doc, layers, { bg })], n + '.svg', { type: 'image/svg+xml' });
  return new File([stringify([{ ...doc, ...(layers && { layers }), ...(verlauf && { verlauf: app.store.verlauf.mit() }) }])], n + '.krakelo', { type: 'application/json' });
}
/** Druckdatei. mass: {blatt} oder {breite} in cm, dazu dpi. opt: {bg, signal, fort} */
export async function makeDruck(app, mass, { layers = app.store.layers, ...opt } = {}) {
  const n = `${fileName(app.store.doc.name)} ${mass.blatt ? mass.blatt.toUpperCase() : mass.wahr ? `1-${Math.round(masstab(app.store.doc.paper).n)}` : `${String(mass.breite).replace('.', ',')} cm`} ${mass.dpi} dpi.png`;
  return new File([await druckPNG(app, planDruck(layers, mass), layers, opt)], n, { type: 'image/png' });
}
/** Systemmenüs lassen unbekannte Endungen oft nicht zu – dann als .krakelo.txt teilen (Krakelo öffnet beides). */
export function shareable(file) {
  if (!navigator.canShare) return null;
  for (const g of [file, ...(file.name.endsWith('.krakelo') ? [new File([file], file.name + '.txt', { type: 'text/plain' })] : [])]) { try { if (navigator.canShare({ files: [g] })) return g; } catch { /* weiter */ } }
  return null;
}
export function download(blob, name) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name || blob.name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
