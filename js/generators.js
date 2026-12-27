// Parametrische Ornamente: Spirograph, L-Systeme, Bäume, Motivfraktale, Rosetten …
// Jeder Generator liefert Linienzüge [{pts:[x,y,…], z:geschlossen}] in Einheiten um (0,0).
import { rng, translate, rotation, mirror, scaling, mul } from './geom.js';

const MAX = 90000;
const gcd = (a, b) => (b ? gcd(b, a % b) : a);
const R = (key, name, min, max, step, def) => ({ key, name, min, max, step, def });
const baumTiefe = (k) => (k > 3 ? 7 : k > 2 ? 9 : 12);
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

/** So breit muss die Linie eines Spirographen sein (im Maß der Figur, Radius 100), damit sie den Anteil teil der Scheibe deckt und Zwischenräume bleiben */
export const strichFuer = (gen, teil) => { let l = 0; for (const { pts: p } of generate({ ...gen, t: 1 })) for (let i = 2; i < p.length; i += 2) l += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]); return (Math.PI * 1e4 * teil) / (l || 1); };
/** Umläufe des Rades um den Ring, bis sich die Linie schließt */
export const umlaeufe = (q) => (q.r | 0) / gcd(q.R | 0, q.r | 0);
const stift = (q, l) => (q.r | 0) * Math.max(0.01, q.d - l * q.versatz);
/** Radmitte (cx,cy), Raddrehung w und Stiftpunkt (x,y) einer Lage l beim Winkel t – noch ohne die Lagendrehung rot */
export function rad(q, l, t) {
  const b = q.r | 0, sg = q.art === 'aussen' ? 1 : -1, D = (q.R | 0) + sg * b, w = (t * D) / b, d = stift(q, l), cx = D * Math.cos(t), cy = D * Math.sin(t);
  return { cx, cy, x: cx - sg * d * Math.cos(w), y: cy - d * Math.sin(w), w: sg > 0 ? w : -w, rot: (l * q.versatz * 2 * Math.PI) / (q.R | 0) };
}
/** Stand der Zahnräder am Ende der bisher gezeichneten Linie */
export function spiroAt(q) {
  const n = Math.max(1, q.lagen | 0), s = Math.max(0, Math.min(1, q.t)) * n, l = Math.min(n - 1, Math.max(0, Math.ceil(s - 1e-9) - 1));
  return rad(q, l, Math.min(1, s - l) * umlaeufe(q) * 2 * Math.PI);
}

export const GENERATORS = [
  {
    id: 'spiro', name: 'Spirograph', params: [
      S('art', 'Rad läuft', { innen: 'innen', aussen: 'außen' }, 'innen'),
      R('R', 'Ring (Zähne)', 24, 150, 1, 96), R('r', 'Rad (Zähne)', 5, 120, 1, 52), R('d', 'Stiftloch', 0.05, 1.6, 0.01, 0.72),
      R('lagen', 'Lagen', 1, 12, 1, 1), R('versatz', 'Lagen-Versatz', 0, 0.2, 0.005, 0.06), R('t', 'Gezeichnet', 0, 1, 0.001, 1)],
    make(q) {
      const out = [], n = Math.max(1, q.lagen | 0), turns = umlaeufe(q), D = Math.abs((q.R | 0) + (q.art === 'aussen' ? 1 : -1) * (q.r | 0));
      // Kleine Räder drehen sich oft je Umlauf: Punkte nach Radumdrehungen verteilen, sonst werden die Schlaufen eckig
      const tot = Math.ceil(Math.min(MAX / n, turns * Math.max(90, (48 * D) / (q.r | 0))));
      for (let l = 0; l < n; l++) {
        const prog = Math.max(0, Math.min(1, q.t * n - l)); if (!prog) break;
        const pts = [], m = Math.max(1, Math.ceil(tot * prog - 1e-9)), z = prog > 1 - 1e-9;
        for (let i = 0; i <= m; i++) { const p = rad(q, l, Math.min(prog, i / tot) * turns * 2 * Math.PI), c = Math.cos(p.rot), s = Math.sin(p.rot); pts.push(p.x * c - p.y * s, p.x * s + p.y * c); }
        out.push({ pts, z });
      }
      return out;
    },
    // Ring und längster Ausschlag des Stifts: so bleibt auch ein übergroßes Rad im Rahmen
    unit: (q) => (q.art === 'aussen' ? q.R + q.r + q.r * Math.max(1, q.d) : Math.max(q.R, Math.abs(q.R - q.r) + q.r * q.d)),
  },
  {
    id: 'lsys', name: 'L-System-Fraktal', params: [
      S('regel', 'Muster', Object.fromEntries(Object.entries(LSYS).map(([k, v]) => [k, v.name])), 'koch'),
      { ...R('tiefe', 'Tiefe', 0, 14, 1, 4), grenze: (q) => (LSYS[q.regel] || LSYS.koch).max }, R('winkel', 'Winkel', 1, 180, 0.5, 60),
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
      { ...R('tiefe', 'Tiefe', 1, 12, 1, 9), grenze: (q) => baumTiefe(q.aeste | 0) }, { ...R('aeste', 'Äste', 2, 5, 1, 2), regelt: true }, R('winkel', 'Spreizung', 5, 160, 1, 50),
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
      go(0, 0, -Math.PI / 2, 10, Math.min(q.tiefe, baumTiefe(k))); return out;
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
      S('muster', 'Muster', { maeander: 'Mäander', welle: 'Laufender Hund', flecht: 'Flechtband', bogen: 'Bogenfries', zacken: 'Zackenband', ranke: 'Blattranke' }, 'maeander'),
      R('n', 'Wiederholungen', 2, 40, 1, 8), R('hoehe', 'Höhe', 0.3, 2, 0.05, 1), S('lage', 'Verlauf', { gerade: 'gerade', kreis: 'im Kreis' }, 'gerade')],
    make(q) {
      // Jede Wiederholung füllt eine Zelle der Breite 1 und Höhe 1 (oben 0, unten 1)
      const H = q.hoehe, lines = [], n = q.n, rund = q.lage === 'kreis', { sin, cos, PI } = Math;
      const add = (pts, z = false) => lines.push({ pts, z });
      const curve = (f, k = 24) => { const p = []; for (let i = 0; i <= k; i++) p.push(...f(i / k)); return p; };
      const kreis = (x, y, r) => { const p = []; for (let i = 0; i < 16; i++) p.push(x + r * cos((i / 8) * PI), y + r * sin((i / 8) * PI)); add(p, true); };
      // Zwischenmotive an den Zellgrenzen: gerade nur innen, im Kreis auch über die Naht
      const grenzen = Array.from({ length: rund ? n : n - 1 }, (_, i) => i + 1);
      if (q.muster === 'maeander') {
        const zug = [0, 5, 0, 0, 5, 0, 5, 4, 2, 4, 2, 2, 3, 2, 3, 3, 4, 3, 4, 1, 1, 1, 1, 5], p = [];
        for (let i = 0; i < n; i++) zug.forEach((v, j) => p.push(j % 2 ? v / 5 : i + v / 6));
        p.push(n, 1); add(p);
      } else if (q.muster === 'zacken') {
        const zick = (y0, y1) => { const p = []; for (let i = 0; i < n; i++) p.push(i, y1, i + 0.5, y0); p.push(n, y1); add(p); };
        zick(0, 0.82); zick(0.18, 1); for (let i = 0; i < n; i++) add([i + 0.28, 1, i + 0.5, 0.56, i + 0.72, 1], true);
        for (const x of grenzen) add([x - 0.22, 0, x, 0.44, x + 0.22, 0], true);
      } else if (q.muster === 'welle') {
        for (let i = 0; i < n; i++) {
          const x0 = i || rund ? i - 0.75 : 0;
          const auf = curve((t) => { const u = 1 - t; return [u * u * u * x0 + 3 * u * u * t * (i + 0.02) + 3 * u * t * t * (i + 0.12) + t * t * t * (i + 0.56), u * u * u * 0.98 + 3 * u * u * t * 1.04 + 3 * u * t * t * 0.06 + t * t * t * 0.06]; });
          const roll = curve((t) => { const a = -PI / 2 + t * PI * 3.1, r = 0.37 * (1 - t) ** 0.85 + 0.05; return [i + 0.56 + cos(a) * r, 0.48 + sin(a) * r]; }, 48);
          add(auf.concat(roll));
        }
      } else if (q.muster === 'flecht') {
        // Zwei Stränge mit Breite; wo einer unten liegt, setzt er aus
        const A = 0.36, B = 0.115, y = (x, s) => 0.5 + A * cos(PI * (x + s)), dy = (x, s) => -A * PI * sin(PI * (x + s));
        for (const s of [0, 1]) for (const k of [-B, B]) {
          let p = []; const m = n * 40;
          for (let i = 0; i <= m; i++) {
            const x = (i / m) * n, d = dy(x, s), l = Math.hypot(1, d), X = x - (k * d) / l, Y = y(x, s) + k / l;
            const unten = (Math.floor(x) + s) % 2 === 0 && Math.abs(Y - y(X, 1 - s)) / Math.hypot(1, dy(X, 1 - s)) < B;
            if (unten) { if (p.length > 2) add(p); p = []; } else p.push(X, Y);
          }
          if (p.length > 2) add(p);
        }
        for (const x of grenzen) kreis(x, 0.5, 0.08);
      } else if (q.muster === 'ranke') {
        add(curve((t) => [t * n, 0.5 + 0.3 * sin(t * n * 2 * PI)], n * 32));
        const blatt = (x, y, a, l, w) => { const c = cos(a), d = sin(a), p = []; for (let i = 0; i < 24; i++) { const u = i < 12 ? i / 12 : (24 - i) / 12, v = (i < 12 ? 1 : -1) * w * sin(PI * u ** 0.75); p.push(x + c * u * l - d * v, y + d * u * l + c * v); } add(p, true); add([x, y, x + c * l * 0.72, y + d * l * 0.72]); };
        for (let i = 0; i < n; i++) for (const [o, g] of [[0, 1], [0.5, -1]]) {
          const x = i + o, y = 0.5; blatt(x + 0.03, y + g * 0.05, -g * 0.95, 0.4, 0.085); blatt(x + 0.13, y + g * 0.22, g * 1.9, 0.26, 0.06); kreis(x + 0.33, y + g * 0.02, 0.035);
        }
      } else {
        for (let i = 0; i < n; i++) { for (const r of [0.5, 0.39, 0.2]) add(curve((t) => [i + 0.5 - cos(t * PI) * r, 1 - sin(t * PI) * r * 1.9])); add([i + 0.5, 1, i + 0.5, 0.74]); }
        for (const x of grenzen) { kreis(x, 0.17, 0.1); kreis(x, 0.17, 0.035); }
      }
      for (const y of [-0.2, -0.12, 1.12, 1.2]) add(curve((t) => [t * n, y], n * 8));
      for (const l of lines) {
        const o = [], p = l.z ? l.pts.concat(l.pts[0], l.pts[1]) : l.pts;
        for (let i = 0; i < p.length; i += 2) {
          const k = i ? (rund ? Math.ceil(Math.max(6, 90 / n)) : 1) : 1;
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
/** Richtung der Spiegelachse im Bogenmaß auf dem Bildschirm (y nach unten). s.w in Grad: 0 waagerecht, 90 senkrecht, gegen den Uhrzeigersinn */
export const achse = (s) => (-(s.w ?? 90) * Math.PI) / 180;
export const mitAchse = (art) => art === 'spiegel' || art === 'kaleido';
/** Liste von Weltmatrizen. s: {art,n,tiefe,faktor,dreh,weite,w}, (x,y) Zentrum, unit = Weltgröße von 1 Bildschirmpixel beim Einrichten */
export function symmetry(s, x, y) {
  const out = [], n = Math.max(1, s.n | 0), T = 2 * Math.PI, w = s.weite, A = achse(s);
  switch (s.art) {
    case 'dreh': for (let i = 0; i < n; i++) out.push(rotation((i * T) / n, x, y)); break;
    case 'kaleido': for (let i = 0; i < n; i++) { const r = rotation((i * T) / n, x, y); out.push(r, mul(r, mirror(A, x, y))); } break;
    case 'spiegel': out.push([1, 0, 0, 1, 0, 0], mirror(A, x, y)); break;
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
