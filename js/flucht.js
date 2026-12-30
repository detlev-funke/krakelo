// Fluchten: Ecken, Kanten und Mitten vorhandener Formen, an denen Gezeichnetes und Gezogenes einrastet. Alles in Weltkoordinaten.
import { mul, inv, apply, hits, isEmpty } from './geom.js';
import { strokeGeo, kernBox, kernWelt, worldBox } from './scene.js';
import { alsForm, messbar } from './mass.js';
import { leaves } from './model.js';

const merk = new WeakMap(), vier = (b) => { const x = (b[0] + b[2]) / 2, y = (b[1] + b[3]) / 2; return [[b[0], y], [b[2], y], [x, b[1]], [x, b[3]], [x, y]]; };
/** Markante Punkte der Formen in einem Element: Enden, Ecken, äußerste Stellen und Mitten */
export function punkte(top) {
  let o = merk.get(top); if (o) return o; o = [];
  for (const [roh, T] of leaves(top)) {
    if (!messbar(roh)) continue; const f = alsForm(roh), e = f || roh, M = f ? mul(mul(T, inv(roh.m)), f.m) : T, P = (x, y) => apply(M, x, y);
    if (e.fo === 'linie') { const a = P(e.p[0], e.p[1]), b = P(e.p[3], e.p[4]); o.push(a, b, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]); }
    else if (e.fo === 'oval') o.push(...vier(kernWelt(e, M)));
    else if (e.fo === 'rect') { const b = kernBox(e); o.push(P(b[0], b[1]), P(b[2], b[1]), P(b[2], b[3]), P(b[0], b[3]), P((b[0] + b[2]) / 2, (b[1] + b[3]) / 2)); }
    else { const g = strokeGeo(e), c = g.curves; if (g.shape === 'Kreis' || g.shape === 'Ellipse') continue; for (let i = 0; i < c.length; i += 8) o.push(P(c[i], c[i + 1])); if (!g.closed) o.push(P(c.at(-2), c.at(-1))); }
  }
  merk.set(top, o); return o;
}
/** Eigene Punkte dessen, was gezogen wird */
export function eigene(els) { if (els.length === 1) { const p = punkte(els[0]); if (p.length) return p; } let b = null; for (const e of els) { const k = kernWelt(e); if (!isEmpty(k)) b = b ? [Math.min(b[0], k[0]), Math.min(b[1], k[1]), Math.max(b[2], k[2]), Math.max(b[3], k[3])] : k; } return b ? vier(b) : []; }
/** Alle Punkte der sichtbaren Formen im Ausschnitt, ohne die Elemente in weg */
export function ziele(layers, sicht, weg) { const o = []; for (const l of layers) if (l.v && l.o > 0) for (const e of l.items) if (!weg?.has(e.id) && hits(worldBox(e), sicht)) for (const p of punkte(e)) o.push(p); return o; }
/** Kleinste Verschiebung, die einen der Werte auf eine Flucht bringt. k: 0 für x, 1 für y. null: nichts nah genug */
export function fang(Z, k, werte, tol) { let d = null; for (const w of werte) for (const p of Z) { const q = p[k] - w; if (Math.abs(q) <= tol && (d === null || Math.abs(q) < Math.abs(d))) d = q; } return d; }
/** Hilfslinien [k, wert, von, bis] durch alle Punkte, die mit den eigenen fluchten */
export function linien(Z, eig, tol, achsen = [0, 1]) {
  const o = []; for (const k of achsen) for (const v of new Set(eig.map((p) => p[k]))) {
    if (o.some((q) => q[0] === k && Math.abs(q[1] - v) <= tol)) continue; let a = Infinity, b = -Infinity; for (const p of Z) if (Math.abs(p[k] - v) <= tol) { a = Math.min(a, p[1 - k]); b = Math.max(b, p[1 - k]); }
    if (a > b) continue; for (const p of eig) if (Math.abs(p[k] - v) <= tol) { a = Math.min(a, p[1 - k]); b = Math.max(b, p[1 - k]); } o.push([k, v, a, b]);
  }
  return o;
}
