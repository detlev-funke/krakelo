// Export als SVG/PNG/.krakelo sowie Teilen und Herunterladen.
import { mul, isEmpty, grow, scaleOf } from './geom.js';
import { strokeGeo, subsOf, FONTS, textLayout } from './scene.js';
import { sample } from './vectorize.js';
import { brushOf, strokePolys, washPolys } from './brushes.js';
import { renderTo, docBox } from './view.js';
import { stringify } from './format.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const f = (v) => +v.toFixed(2), F = (v) => +v.toPrecision(9);
const polyD = (ps) => ps.map((p) => { let s = 'M' + f(p[0]) + ' ' + f(p[1]) + 'L'; for (let i = 2; i < p.length; i += 2) s += f(p[i]) + ' ' + f(p[i + 1]) + ' '; return s + 'Z'; }).join('');
const curveD = (c, z) => { if (!c.length) return ''; let s = `M${f(c[0])} ${f(c[1])}`; for (let i = 0; i < c.length; i += 8) s += `C${f(c[i + 2])} ${f(c[i + 3])} ${f(c[i + 4])} ${f(c[i + 5])} ${f(c[i + 6])} ${f(c[i + 7])}`; return s + (z ? 'Z' : ''); };
const M = (m) => ` transform="matrix(${m.map(F).join(' ')})"`;

function elSvg(e, doc, k) {
  const op = e.o != null && e.o < 1 ? ` opacity="${f(e.o)}"` : '', K = k * scaleOf(e.m);
  if (e.t === 'g') return `<g${M(e.m)}${op}>${e.c.map((c) => elSvg(c, doc, K)).join('')}</g>`;
  if (e.t === 's') {
    const b = brushOf(e.b), g = strokeGeo(e), mix = b.comp ? ' style="mix-blend-mode:multiply"' : '', a = (b.alpha ?? 1) * (b.kind === 'grain' ? 0.8 : 1);
    if (b.flat) return `<path${M(e.m)}${op}${mix} fill="none" stroke="${e.c}" stroke-width="${f(e.s)}" stroke-linecap="round" stroke-linejoin="round" stroke-opacity="${a}" d="${curveD(g.curves, g.closed)}"/>`;
    if (b.kind === 'spray') return `<path${M(e.m)}${op} fill="none" stroke="${e.c}" stroke-opacity=".6" stroke-width="${f(e.s * 0.7)}" stroke-linecap="round" filter="url(#weich)" d="${curveD(g.curves)}"/>`;
    const tol = Math.min(0.3, 0.3 / Math.max(K, 0.02) + 0.02), runs = sample(g, tol, null, Math.max(e.s, 3));
    if (b.kind === 'wash') {
      const w = e.w ?? 0.5, seed = (e.p[0] * 131 + e.p[1] * 717 + 1) | 0;
      return `<g${M(e.m)}${op}${mix} fill="${e.c}" fill-opacity="${f(0.36 - w * 0.14)}">${[0, 1, 2].map((i) => `<path d="${polyD(washPolys(b, e.s, runs, tol * 2, seed + i * 13, 0.1 + w * 0.34, 1.08 - i * 0.1))}"/>`).join('')}</g>`;
    }
    return `<path${M(e.m)}${op}${mix} fill="${e.c}" fill-opacity="${a}" d="${polyD(strokePolys(b, e.s, runs, tol))}"/>`;
  }
  if (e.t === 'p' || e.t === 'f') {
    const d = subsOf(e).map((s) => { if (!s.pts) return curveD(s.curves, s.closed); let q = 'M'; for (let i = 0; i < s.pts.length; i += 2) q += f(s.pts[i]) + ' ' + f(s.pts[i + 1]) + ' '; return q + (s.closed ? 'Z' : ''); }).join('');
    return `<path${M(e.m)}${op} fill="${e.f || 'none'}" fill-rule="evenodd"${e.k ? ` stroke="${e.k}" stroke-width="${f(e.s)}" stroke-linecap="round" stroke-linejoin="round"` : ''} d="${d}"/>`;
  }
  if (e.t === 'i') return `<image${M(e.m)}${op} width="${f(e.w)}" height="${f(e.h)}" preserveAspectRatio="none" href="${esc(doc.assets[e.a]?.src || '')}"/>`;
  const l = textLayout(e);
  return `<g${M(e.m)}${op} fill="${e.c}" font-size="${f(e.s)}" font-family="${esc(FONTS[e.f] || FONTS.sans)}">${l.lines.map((t, i) => `<text x="0" y="${f(l.lh * (i + 0.5))}" dominant-baseline="central" xml:space="preserve">${esc(t)}</text>`).join('')}</g>`;
}
export function toSVG(doc, layers = doc.layers, { bg = true } = {}) {
  let b = docBox(layers); if (isEmpty(b)) b = [-100, -100, 100, 100];
  const s = Math.max(b[2] - b[0], b[3] - b[1]); b = grow(b, s * 0.03);
  // Auf handliche Maße bringen, damit auch winzige oder riesige Zeichnungen exakt bleiben
  const w = b[2] - b[0], h = b[3] - b[1], k = s < 50 || s > 8000 ? 1000 / s : 1, G = [k, 0, 0, k, -b[0] * k, -b[1] * k];
  const body = layers.filter((l) => l.v).map((l) => `<g${l.o < 1 ? ` opacity="${f(l.o)}"` : ''}${l.b !== 'normal' ? ` style="mix-blend-mode:${l.b}"` : ''} data-ebene="${esc(l.n)}">${l.items.map((e) => elSvg({ ...e, m: mul(G, e.m) }, doc, 1)).join('')}</g>`).join('\n');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${f(w * k)} ${f(h * k)}" width="${f(w * k)}" height="${f(h * k)}"><title>${esc(doc.name)}</title><defs><filter id="weich" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="6"/></filter></defs>${bg ? `<rect width="100%" height="100%" fill="${doc.paper.c}"/>` : ''}\n${body}\n</svg>`;
}
export async function toPNG(app, layers = app.store.layers, { bg = true, px = 2400 } = {}) {
  let b = docBox(layers); if (isEmpty(b)) b = [-100, -100, 100, 100];
  const s = Math.max(b[2] - b[0], b[3] - b[1]); b = grow(b, s * 0.03);
  await Promise.all(Object.keys(app.store.doc.assets).map((id) => app.imageReady(id).catch(() => {})));
  const c = renderTo(layers, app.store.doc.paper, b, px / (s * 1.06), (id) => app.image(id), { bg });
  return new Promise((ok, no) => c.toBlob((q) => (q ? ok(q) : no(new Error('Das Bild ist zu groß für diesen Browser.'))), 'image/png'));
}
export const fileName = (n) => n.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').trim().slice(0, 80) || 'krakelo';

export const KINDS = { png: 'Bild (PNG)', svg: 'Vektor (SVG)', krakelo: 'Krakelo-Datei' };
export async function makeFile(app, kind, { layers, bg = true } = {}) {
  const doc = app.store.doc, n = fileName(doc.name);
  if (kind === 'png') return new File([await toPNG(app, layers, { bg })], n + '.png', { type: 'image/png' });
  if (kind === 'svg') return new File([toSVG(doc, layers, { bg })], n + '.svg', { type: 'image/svg+xml' });
  return new File([stringify([doc])], n + '.krakelo', { type: 'application/json' });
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
