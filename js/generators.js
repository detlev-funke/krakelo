// Parametrische Ornamente: Spirograph, L-Systeme, Bäume, Motivfraktale, Rosetten …
// Jeder Generator liefert Linienzüge [{pts:[x,y,…], z:geschlossen}] in Einheiten um (0,0).
import { rng, translate, rotation, mirror, scaling, mul } from './geom.js';

const MAX = 90000;
const gcd = (a, b) => (b ? gcd(b, a % b) : a);
const R = (key, name, min, max, step, def) => ({ key, name, min, max, step, def });
const S = (key, name, options, def) => ({ key, name, options, def });

export const LSYS = {
  koch: { name: 'Koch-Flocke', axiom: 'F--F--F', rules: { F: 'F+F--F+F' }, angle: 60, depth: 4, max: 6 },
  drache: { name: 'Drachenkurve', axiom: 'FX', rules: { X: 'X+YF+', Y: '-FX-Y' }, angle: 90, depth: 11, max: 14 },
  hilbert: { name: 'Hilbert-Kurve', axiom: 'A', rules: { A: '+BF-AFA-FB+', B: '-AF+BFB+FA-' }, angle: 90, depth: 5, max: 7 },
  sierpinski: { name: 'Sierpinski-Spitze', axiom: 'A', rules: { A: 'B-A-B', B: 'A+B+A' }, draw: 'AB', angle: 60, depth: 6, max: 9 },
  gosper: { name: 'Gosper-Kurve', axiom: 'A', rules: { A: 'A-B--B+A++AA+B-', B: '+A-BB--B-A++A+B' }, draw: 'AB', angle: 60, depth: 3, max: 5 },
  farn: { name: 'Farnkraut', axiom: 'X', rules: { X: 'F+[[X]-X]-F[-FX]+X', F: 'FF' }, angle: 25, depth: 5, max: 7, up: true },
  busch: { name: 'Strauch', axiom: 'F', rules: { F: 'FF-[-F+F+F]+[+F-F-F]' }, angle: 22.5, depth: 3, max: 5, up: true },
  levy: { name: 'Lévy-C-Kurve', axiom: 'F', rules: { F: '+F--F+' }, angle: 45, depth: 11, max: 14 },
  penta: { name: 'Pentaflocke', axiom: 'F-F-F-F-F', rules: { F: 'F-F-F++F+F-F' }, angle: 72, depth: 3, max: 4 },
  kolam: { name: 'Kolam', axiom: '-D--D', rules: { A: 'F++FFFF--F--FFFF++F++FFFF--F', B: 'F--FFFF++F++FFFF--F--FFFF++F', C: 'BFA--BFA', D: 'CFC--CFC' }, angle: 45, depth: 4, max: 6 },
  eigen: { name: 'Eigene Regeln', axiom: 'F', rules: { F: 'F+F-F-F+F' }, angle: 90, depth: 3, max: 8 },
};

export const GENERATORS = [
  {
    id: 'spiro', name: 'Spirograph', params: [
      S('art', 'Rad läuft', { innen: 'innen', aussen: 'außen' }, 'innen'),
      R('R', 'Ring (Zähne)', 24, 150, 1, 96), R('r', 'Rad (Zähne)', 5, 120, 1, 52), R('d', 'Stiftloch', 0.05, 1.6, 0.01, 0.72),
      R('lagen', 'Lagen', 1, 12, 1, 1), R('versatz', 'Lagen-Versatz', 0, 0.2, 0.005, 0.06), R('t', 'Gezeichnet', 0, 1, 0.001, 1)],
    make(q) {
      const out = [], n = Math.max(1, q.lagen | 0), a = q.R | 0, b = q.r | 0, turns = b / gcd(a, b), sg = q.art === 'aussen' ? 1 : -1;
      for (let l = 0; l < n; l++) {
        const prog = Math.max(0, Math.min(1, q.t * n - l)); if (!prog) break;
        const d = b * Math.max(0.01, q.d - l * q.versatz), D = a + sg * b, tot = Math.max(1, Math.min(30000 / n, Math.ceil(turns * 90)));
        const pts = [], m = Math.max(1, Math.round(tot * prog)), rot = (l * q.versatz * 2 * Math.PI) / a;
        for (let i = 0; i <= m; i++) {
          const t = (i / tot) * turns * 2 * Math.PI, w = (t * D) / b;
          const x = D * Math.cos(t) - sg * d * Math.cos(w), y = D * Math.sin(t) - d * Math.sin(w);
          pts.push(x * Math.cos(rot) - y * Math.sin(rot), x * Math.sin(rot) + y * Math.cos(rot));
        }
        out.push({ pts, z: prog === 1 });
      }
      return out;
    },
    unit: (q) => (q.art === 'aussen' ? q.R + 2 * q.r : q.R),
  },
  {
    id: 'lsys', name: 'L-System-Fraktal', params: [
      S('regel', 'Muster', Object.fromEntries(Object.entries(LSYS).map(([k, v]) => [k, v.name])), 'koch'),
      R('tiefe', 'Tiefe', 0, 14, 1, 4), R('winkel', 'Winkel', 1, 180, 0.5, 60),
      { key: 'axiom', name: 'Startwort', text: true, def: 'F', only: (q) => q.regel === 'eigen' },
      { key: 'regeln', name: 'Regeln', text: true, def: 'F=F+F-F-F+F', only: (q) => q.regel === 'eigen' }],
    preset(q, key) { if (key === 'regel') { q.tiefe = LSYS[q.regel].depth; q.winkel = LSYS[q.regel].angle; } },
    make(q) {
      const L = LSYS[q.regel] || LSYS.koch;
      let ax = L.axiom, rules = L.rules;
      if (q.regel === 'eigen') {
        ax = String(q.axiom || 'F').slice(0, 200); rules = {};
        for (const m of String(q.regeln || '').split(/[,;\n]/)) { const k = m.indexOf('='); if (k > 0) rules[m.slice(0, k).trim()[0]] = m.slice(k + 1).trim().slice(0, 200); }
      }
      let s = ax;
      const depth = Math.min(q.tiefe | 0, L.max);
      for (let i = 0; i < depth; i++) {
        const o = []; let len = 0;
        for (const c of s) { const x = Object.hasOwn(rules, c) ? rules[c] : c; o.push(x); if ((len += x.length) > MAX * 4) break; }
        if (len > MAX * 4) break;
        s = o.join('');
      }
      const draw = new Set(L.draw || 'FG'), w = (q.winkel * Math.PI) / 180, out = [];
      let x = 0, y = 0, a = L.up ? -Math.PI / 2 : 0, cur = null, n = 0; const st = [];
      for (const c of s) {
        if (draw.has(c)) {
          if (!cur) out.push((cur = { pts: [x, y], z: false }));
          x += Math.cos(a); y += Math.sin(a); cur.pts.push(x, y); if (++n > MAX) break;
        } else if (c === 'f') { x += Math.cos(a); y += Math.sin(a); cur = null; }
        else if (c === '+') a += w; else if (c === '-') a -= w; else if (c === '|') a += Math.PI;
        else if (c === '[') st.push([x, y, a]); else if (c === ']' && st.length) { [x, y, a] = st.pop(); cur = null; }
      }
      return out;
    },
  },
  {
    id: 'baum', name: 'Fraktalbaum', params: [
      R('tiefe', 'Tiefe', 1, 12, 1, 9), R('aeste', 'Äste', 2, 5, 1, 2), R('winkel', 'Spreizung', 5, 160, 1, 50),
      R('faktor', 'Verkürzung', 0.4, 0.85, 0.01, 0.74), R('wild', 'Wildwuchs', 0, 1, 0.01, 0.25), R('seed', 'Variante', 1, 99, 1, 7)],
    make(q) {
      const out = [], r = rng(q.seed * 7919), k = q.aeste | 0;
      const go = (x, y, a, l, d) => {
        if (out.length > MAX / 3) return;
        const X = x + Math.cos(a) * l, Y = y + Math.sin(a) * l;
        out.push({ pts: [x, y, X, Y], z: false });
        if (d <= 1) return;
        for (let i = 0; i < k; i++) go(X, Y, a + ((i / (k - 1) - 0.5) * q.winkel * Math.PI) / 180 + (r() - 0.5) * q.wild * 0.9, l * q.faktor * (1 + (r() - 0.5) * q.wild * 0.5), d - 1);
      };
      go(0, 0, -Math.PI / 2, 10, Math.min(q.tiefe, k > 3 ? 7 : k > 2 ? 9 : 12)); return out;
    },
  },
  {
    id: 'motiv', name: 'Motiv-Fraktal', hint: 'Jede Linie wird durch dein Motiv ersetzt – immer wieder. Einen Strich auswählen und „Aus Auswahl“ tippen.', params: [
      S('start', 'Grundform', { linie: 'Linie', dreieck: 'Dreieck', quadrat: 'Quadrat', sechseck: 'Sechseck' }, 'dreieck'),
      R('tiefe', 'Tiefe', 0, 7, 1, 3), S('seite', 'Spiegelung', { gleich: 'keine', wechsel: 'im Wechsel' }, 'gleich'),
      { key: 'motiv', data: true, def: [0, 0, 0.33, 0, 0.5, -0.29, 0.67, 0, 1, 0] }],
    make(q) {
      const k = { linie: 2, dreieck: 3, quadrat: 4, sechseck: 6 }[q.start] || 3, m = q.motiv;
      let p = [];
      if (k === 2) p = [-1, 0, 1, 0];
      else for (let i = 0; i <= k; i++) { const a = -Math.PI / 2 + (i / k) * 2 * Math.PI; p.push(Math.cos(a), Math.sin(a)); }
      for (let d = 0; d < q.tiefe; d++) {
        if ((p.length / 2) * (m.length / 2 - 1) > MAX) break;
        const o = [p[0], p[1]];
        for (let i = 2; i < p.length; i += 2) {
          const x = p[i - 2], y = p[i - 1], dx = p[i] - x, dy = p[i + 1] - y, s = q.seite === 'wechsel' && (i / 2) % 2 ? -1 : 1;
          for (let j = 2; j < m.length; j += 2) o.push(x + dx * m[j] - dy * m[j + 1] * s, y + dy * m[j] + dx * m[j + 1] * s);
        }
        p = o;
      }
      return [{ pts: p, z: false }];
    },
  },
  {
    id: 'rosette', name: 'Rosette', params: [
      R('n', 'Blätter', 2, 36, 1, 8), R('ringe', 'Ringe', 1, 14, 1, 5), R('tiefe', 'Welle', 0, 1, 0.01, 0.45),
      R('form', 'Spitze', 0.3, 4, 0.05, 1), R('dreh', 'Verdrehung', 0, 1, 0.01, 0.5), R('innen', 'Innenradius', 0.05, 0.95, 0.01, 0.2)],
    make(q) {
      const out = [];
      for (let k = 0; k < q.ringe; k++) {
        const f = q.ringe > 1 ? k / (q.ringe - 1) : 1, rad = 100 * (q.innen + (1 - q.innen) * f), pts = [], m = Math.max(180, q.n * 40);
        for (let i = 0; i < m; i++) {
          const a = (i / m) * 2 * Math.PI, c = Math.abs(Math.cos((a * q.n) / 2 + k * q.dreh * Math.PI)) ** q.form;
          const r = rad * (1 - q.tiefe + q.tiefe * c); pts.push(r * Math.cos(a), r * Math.sin(a));
        }
        out.push({ pts, z: true });
      }
      return out;
    },
  },
  {
    id: 'guilloche', name: 'Guilloche', params: [
      R('n', 'Wellen', 3, 60, 1, 17), R('m', 'Gegenwellen', 1, 60, 1, 10), R('linien', 'Linien', 2, 40, 1, 14),
      R('hub', 'Ausschlag', 0.02, 0.6, 0.01, 0.24), R('phase', 'Verdichtung', 0.1, 2, 0.05, 1)],
    make(q) {
      const out = [], N = Math.max(360, Math.max(q.n, q.m) * 24);
      for (let l = 0; l < q.linien; l++) {
        const f = (l / q.linien) * 2 * Math.PI * q.phase, pts = [];
        for (let i = 0; i < N; i++) {
          const a = (i / N) * 2 * Math.PI, r = 100 * (0.68 + q.hub * 0.6 * Math.sin(q.n * a + f) + q.hub * 0.4 * Math.sin(q.m * a - f));
          pts.push(r * Math.cos(a), r * Math.sin(a));
        }
        out.push({ pts, z: true });
      }
      return out;
    },
  },
  {
    id: 'phyllo', name: 'Sonnenblume', params: [
      R('n', 'Kerne', 10, 900, 1, 260), R('winkel', 'Drehwinkel', 130, 145, 0.01, 137.51), R('dot', 'Kerngröße', 0.1, 2, 0.05, 0.75),
      R('wuchs', 'Wachstum', 0, 1, 0.01, 0.4), S('form', 'Form', { kreis: 'Kreis', blatt: 'Blatt', raute: 'Raute' }, 'blatt')],
    make(q) {
      const out = [];
      for (let i = 1; i <= q.n; i++) {
        const a = (i * q.winkel * Math.PI) / 180, r = 5 * Math.sqrt(i), s = 2.6 * q.dot * (1 - q.wuchs + q.wuchs * 2 * Math.sqrt(i / q.n));
        const c = Math.cos(a), t = Math.sin(a), x = r * c, y = r * t, pts = [], m = q.form === 'raute' ? 4 : 14;
        for (let k = 0; k < m; k++) {
          const u = (k / m) * 2 * Math.PI; let px = Math.cos(u) * s, py = Math.sin(u) * s;
          if (q.form === 'blatt') { px *= 1.5; py *= 0.75 * Math.abs(Math.sin(u)) ** 0.6; }
          pts.push(x + px * c - py * t, y + px * t + py * c);
        }
        out.push({ pts, z: true });
      }
      return out;
    },
  },
  {
    id: 'fries', name: 'Fries / Bordüre', params: [
      S('muster', 'Muster', { maeander: 'Mäander', welle: 'Laufender Hund', flecht: 'Flechtband', bogen: 'Bogenfries', zacken: 'Zackenband' }, 'maeander'),
      R('n', 'Wiederholungen', 2, 40, 1, 8), R('hoehe', 'Höhe', 0.3, 2, 0.05, 1), S('lage', 'Verlauf', { gerade: 'gerade', kreis: 'im Kreis' }, 'gerade')],
    make(q) {
      const H = q.hoehe, lines = [], n = q.n;
      const add = (pts, z = false) => lines.push({ pts, z });
      const curve = (f, k = 24) => { const p = []; for (let i = 0; i <= k; i++) { const [x, y] = f(i / k); p.push(x, y); } return p; };
      if (q.muster === 'maeander') {
        const hook = [0, 1, 0, 0, 0.8, 0, 0.8, 0.72, 0.27, 0.72, 0.27, 0.3, 0.53, 0.3, 0.53, 0.5];
        for (let i = 0; i < n; i++) { add(hook.map((v, j) => (j % 2 ? v : v + i))); add([i, 1, i + 1, 1]); }
      } else if (q.muster === 'zacken') {
        for (let i = 0; i < n; i++) { add([i, 1, i + 0.5, 0, i + 1, 1]); add([i + 0.25, 1, i + 0.5, 0.5, i + 0.75, 1]); }
      } else if (q.muster === 'welle') {
        for (let i = 0; i < n; i++) {
          add(curve((t) => { const a = t * Math.PI * 3.2, r = 0.36 * (1 - t) + 0.03; return [i + 0.5 - Math.cos(a) * r, 0.42 - Math.sin(a) * r]; }, 40));
          add(curve((t) => [i + 0.14 + t * 1.0, 0.42 + 0.9 * Math.sin((t * Math.PI) / 2) * (1 - t)], 24));
        }
      } else if (q.muster === 'flecht') {
        for (let s = 0; s < 3; s++) add(curve((t) => [t * n, 0.5 + 0.45 * Math.sin(t * n * Math.PI * 2 / 1.5 + (s * 2 * Math.PI) / 3)], n * 16));
      } else {
        for (let i = 0; i < n; i++) for (const r of [0.5, 0.36, 0.2]) add(curve((t) => [i + 0.5 - Math.cos(t * Math.PI) * r, 1 - Math.sin(t * Math.PI) * r * 1.8]));
      }
      for (const y of [-0.12, 1.12]) add(curve((t) => [t * n, y], n * 8));
      for (const l of lines) {
        const o = [], p = l.pts;
        for (let i = 0; i < p.length; i += 2) {
          const k = i ? (q.lage === 'kreis' ? 6 : 1) : 1;
          for (let j = 1; j <= k; j++) {
            const x = i ? p[i - 2] + ((p[i] - p[i - 2]) * j) / k : p[0], y = i ? p[i - 1] + ((p[i + 1] - p[i - 1]) * j) / k : p[1];
            if (q.lage === 'kreis') { const a = (x / n) * 2 * Math.PI, r = n / (2 * Math.PI) + (0.5 - y) * H * Math.min(1, n / 5) + H * 0.3; o.push(r * Math.cos(a), r * Math.sin(a)); }
            else o.push(x - n / 2, (y - 0.5) * H);
          }
        }
        l.pts = o;
      }
      return lines;
    },
  },
];
export const genOf = (id) => GENERATORS.find((g) => g.id === id);
export const defaults = (id) => Object.fromEntries(genOf(id).params.map((p) => [p.key, p.def]));

/** Prüft/ergänzt Parameter (auch aus fremden Dateien). */
export function cleanGen(gen) {
  const g = genOf(gen?.kind); if (!g) return null;
  const q = { kind: g.id };
  for (const p of g.params) {
    const v = gen[p.key];
    if (p.options) q[p.key] = Object.hasOwn(p.options, v) ? v : p.def;
    else if (p.text) q[p.key] = typeof v === 'string' ? v.slice(0, 400) : p.def;
    else if (p.data) q[p.key] = Array.isArray(v) && v.length >= 4 && v.length <= 80 && v.length % 2 === 0 && v.every(Number.isFinite) ? v : p.def;
    else q[p.key] = Number.isFinite(v) ? Math.max(p.min, Math.min(p.max, v)) : p.def;
  }
  return q;
}
/** Erzeugt Linien, normiert auf Radius 100 um den Mittelpunkt. */
export function generate(gen) {
  const g = genOf(gen.kind), lines = g.make(gen);
  if (g.unit) { const k = 100 / g.unit(gen); for (const l of lines) l.pts = l.pts.map((v) => v * k); return lines; }
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const l of lines) for (let i = 0; i < l.pts.length; i += 2) {
    x0 = Math.min(x0, l.pts[i]); x1 = Math.max(x1, l.pts[i]); y0 = Math.min(y0, l.pts[i + 1]); y1 = Math.max(y1, l.pts[i + 1]);
  }
  const k = 200 / Math.max(x1 - x0, y1 - y0, 1e-9), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  for (const l of lines) l.pts = l.pts.map((v, i) => (v - (i % 2 ? cy : cx)) * k);
  return lines;
}

// ---------- Symmetrien für den Ornamentmodus (jeder Strich wird vervielfacht) ----------
export const SYMMETRIES = { aus: 'Aus', dreh: 'Drehung', kaleido: 'Kaleidoskop', spiegel: 'Spiegel', kachel: 'Kacheln', hex: 'Sechseck-Kacheln', fraktal: 'Fraktal-Spirale' };
/** Liste von Weltmatrizen. s: {art,n,tiefe,faktor,dreh,weite}, (x,y) Zentrum, unit = Weltgröße von 1 Bildschirmpixel beim Einrichten */
export function symmetry(s, x, y) {
  const out = [], n = Math.max(1, s.n | 0), T = 2 * Math.PI, w = s.weite;
  switch (s.art) {
    case 'dreh': for (let i = 0; i < n; i++) out.push(rotation((i * T) / n, x, y)); break;
    case 'kaleido': for (let i = 0; i < n; i++) { const r = rotation((i * T) / n, x, y); out.push(r, mul(r, mirror(-Math.PI / 2, x, y))); } break;
    case 'spiegel': out.push([1, 0, 0, 1, 0, 0], mirror(Math.PI / 2, x, y)); break;
    case 'kachel': for (let i = -s.tiefe; i <= s.tiefe; i++) for (let j = -s.tiefe; j <= s.tiefe; j++) out.push(translate(i * w, j * w)); break;
    case 'hex': for (let i = -s.tiefe; i <= s.tiefe; i++) for (let j = -s.tiefe; j <= s.tiefe; j++) if (Math.abs(i + j) <= s.tiefe) out.push(translate((i + j / 2) * w, j * w * Math.sqrt(0.75))); break;
    case 'fraktal': for (let d = 0; d <= s.tiefe; d++) { const k = mul(rotation((s.dreh * d * Math.PI) / 180, x, y), scaling(s.faktor ** d, s.faktor ** d, x, y)); for (let i = 0; i < n; i++) out.push(mul(rotation((i * T) / n, x, y), k)); } break;
    default: return [[1, 0, 0, 1, 0, 0]];
  }
  // Identität nach vorn: der gezeichnete Strich ist immer der erste
  out.sort((a, b) => idd(a) - idd(b));
  return out;
}
const idd = (m) => Math.abs(m[0] - 1) + Math.abs(m[1]) + Math.abs(m[2]) + Math.abs(m[3] - 1) + (Math.abs(m[4]) + Math.abs(m[5]) > 1e-12 ? 1e-3 + Math.min(1, Math.abs(m[4]) + Math.abs(m[5])) : 0);
