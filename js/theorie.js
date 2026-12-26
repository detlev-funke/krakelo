// Abbildungen des Theorie-Handbuchs (theorie.html). Gerechnet wird mit den Programmteilen der App, erst wenn eine
// Abbildung ins Bild kommt, und in kurzen Happen, damit die Seite beim Lesen nicht stockt.
const TAU = 2 * Math.PI, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), stil = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const zahl = (v, n = 2) => (+v).toFixed(n).replace('.', ','), leinwand = (w, h) => Object.assign(document.createElement('canvas'), { width: Math.max(1, w), height: Math.max(1, h) });
const alsBild = ({ o, w, h }) => { const c = leinwand(w, h); c.getContext('2d').putImageData(new ImageData(o, w, h), 0, 0); return c; };
const kreis = (x, X, Y, r) => { x.beginPath(); x.arc(X, Y, Math.max(0, r), 0, 7); };
const zug = (x, p, st = 2) => { x.beginPath(); for (let i = 0; i < p.length; i += st) x.lineTo(p[i], p[i + 1]); };
const schrift = (x, t, X, Y, farbe, art = 'left', px = 12.5) => { x.font = `${px}px system-ui, sans-serif`; x.textAlign = art; x.fillStyle = farbe; x.fillText(t, X, Y); };
/** Text auf Farbe: heller Hof, damit er überall lesbar ist */
const hof = (x, t, X, Y, art = 'left', px = 12.5) => { x.font = `600 ${px}px system-ui, sans-serif`; x.textAlign = art; x.lineWidth = 4; x.lineJoin = 'round'; x.strokeStyle = 'rgba(255,255,255,.9)'; x.strokeText(t, X, Y); x.fillStyle = '#1c2340'; x.fillText(t, X, Y); };

// ---------- Gemeinsames Material ----------
const BLAU = '#0c3a5c', HELL = '#1488c4', GELB = '#f7e017', ROT = '#e6401f', WEISS = '#ffffff', CREME = '#f3e2bd';
/** Ein Guss aus zehn Klecksen, gekämmt und an drei Stellen gerührt */
let guss; const marmor = () => {
  if (guss) return guss; const o = [], f = [BLAU, CREME, HELL, GELB, ROT];
  for (let i = 0; i < 10; i++) o.push([0, ((i % 5) - 2) * 15, ((i % 2) - 0.5) * 18, 16 - i * 0.7, f[i % 5]]);
  for (let q = -2; q <= 2; q++) { const s = q & 1 ? -1 : 1; for (let i = 0; i < 30; i++) o.push([1, q * 19, s * (-46 + i * 3.1), 0, s * 3.1, 8]); }
  o.push([2, -24, 4, 26, 3.2], [2, 26, -6, 24, -3.4], [2, 0, 12, 20, 2.4]); return (guss = o);
};
/** Weite Fläche mit vielen örtlichen Handgriffen */
let feld; const weit = (rng) => {
  if (feld) return feld; const o = [], f = [BLAU, CREME, HELL, GELB, ROT], z = rng(11); for (let i = 0; i < 14; i++) o.push([0, ((i % 7) - 3) * 42 + (i > 6 ? 14 : -6), i > 6 ? 44 : -44, 38 - i, f[i % 5]]);
  for (let i = 0; i < 120; i++) { const x = (z() - 0.5) * 300, y = (z() - 0.5) * 170, a = z() * TAU; if (i % 3) o.push([2, x, y, 5 + 7 * z(), (z() - 0.5) * 7]); else for (let e = 0; e < 8; e++) o.push([1, x + Math.cos(a) * e * 2, y + Math.sin(a) * e * 2, Math.cos(a) * 2, Math.sin(a) * 2, 5]); } return (feld = o);
};
/** Zittriger Strich in Bildschirmpunkten, wie ihn ein Finger liefert */
function rohstrich(art, zittern, rng) {
  const z = rng(34), r = () => (z() + z() - 1) * 1.7 * zittern, p = [], n = art === 'schwung' ? 150 : 90, ecken = [[95, 22], [238, 24], [236, 112], [97, 110], [95, 22]];
  for (let i = 0; i <= n; i++) {
    const t = i / n; let x, y;
    if (art === 'kringel') { const a = -1.9 + t * 6.5; x = 165 + 50 * Math.cos(a); y = 66 + 49 * Math.sin(a); }
    else if (art === 'kasten') { const q = Math.min(3.999, t * 4), e = q | 0, u = q - e; x = ecken[e][0] + (ecken[e + 1][0] - ecken[e][0]) * u; y = ecken[e][1] + (ecken[e + 1][1] - ecken[e][1]) * u; }
    else if (t < 0.45) { const u = t / 0.45; x = 14 + 126 * u; y = 70 - 36 * Math.sin(u * 7.85); } // zwei Wellen, dann eine Spitze, dann Schlaufen
    else if (t < 0.6) { const u = (t - 0.45) / 0.15; x = 140 + 26 * u; y = 34 + 66 * u; }
    else { const a = Math.PI / 2 + ((t - 0.6) / 0.4) * 11; x = 166 + 11.4 * (a - Math.PI / 2) - 19 * (Math.sin(a) - 1); y = 100 + 26 * Math.cos(a); }
    p.push(x + r(), y + r(), 0.5);
  } return p;
}
const kurve = (x, c, a = 0, b = c.length) => { x.beginPath(); for (let i = a; i < b; i += 8) { x.moveTo(c[i], c[i + 1]); x.bezierCurveTo(c[i + 2], c[i + 3], c[i + 4], c[i + 5], c[i + 6], c[i + 7]); } };
/** Acrylbild des Ausschnitts um (mx, my), so breit wie die Abbildung. Erst grob, dann fein */
function* acryl(Z, el, mx, my, breite, stufen = [0.5, 1]) {
  const k = Z.w / breite, h = Z.h / k, b = [mx - breite / 2, my - h / 2, mx + breite / 2, my + h / 2]; let d;
  for (const s of stufen) { d = { cv: alsBild(yield* Z.M.acryl.acrylRoh(el, b, k * Z.d * s)), k, b }; Z.zeig(d); } return d;
}
const maleBild = (Z, d) => { Z.x.imageSmoothingQuality = 'high'; Z.x.drawImage(d.cv, 0, 0, Z.w, Z.h); };

// ---------- Abbildungen ----------
// von: Module der App, eng: Regler, die nur das Zeichnen betreffen, groesse: hängt von der Bildgröße ab,
// rechne: Generator, male: zeichnet das Ergebnis und gibt den Text darunter zurück
const ABB = {
  glaetten: {
    von: ['vectorize', 'geom'],
    *rechne({ l, g, z, art }, { M }) { const p = rohstrich(art, (z / 100) * 3.2, M.geom.rng); return { p, g: M.vectorize.vectorize(p, l === 'auto' ? l : +l, g / 100) }; },
    male({ x, w, h, F }, { p, g }, { l }) {
      const k = Math.min(w / 330, h / 134); x.translate((w - 330 * k) / 2, (h - 134 * k) / 2); x.scale(k, k); const c = g.curves, n = c.length / 8, roh = l === '0';
      x.fillStyle = F.muted; for (let i = 0; i < p.length; i += 3) { kreis(x, p[i], p[i + 1], 1.1); x.fill(); }
      if (!roh) { x.strokeStyle = x.fillStyle = F.zwei; x.lineWidth = 0.8; for (let i = 0; i < c.length; i += 8) for (const [a, b] of [[0, 2], [6, 4]]) { x.beginPath(); x.moveTo(c[i + a], c[i + a + 1]); x.lineTo(c[i + b], c[i + b + 1]); x.stroke(); kreis(x, c[i + b], c[i + b + 1], 1.5); x.fill(); } }
      x.strokeStyle = F.accent; x.lineWidth = 2; x.lineCap = 'round'; kurve(x, c); x.stroke();
      if (!roh) { x.fillStyle = F.panel; x.lineWidth = 1.3; for (let i = 0; i <= c.length; i += 8) { const j = i < c.length ? i : i - 2; x.beginPath(); x.rect(c[j] - 2.4, c[j + 1] - 2.4, 4.8, 4.8); x.fill(); x.stroke(); } }
      return `${p.length / 3} Messpunkte, ${roh ? `${n} gerade Stücke` : n === 1 ? '1 Kurve' : n + ' Kurven'}${g.shape ? `, erkannt: ${g.shape}` : ''}`;
    },
  },
  wachsen: {
    von: ['vectorize', 'geom'],
    *rechne({ bis }, { M }) { const p = rohstrich('schwung', 1.1, M.geom.rng), v = (q) => M.vectorize.vectorize(q, 'auto', 0.35).curves, n = Math.round((p.length / 3) * (bis / 100)); return { p, n, ganz: v(p), c: v(p.slice(0, n * 3)) }; },
    male({ x, w, h, F }, { p, n, ganz, c }) {
      const k = Math.min(w / 330, h / 134); x.translate((w - 330 * k) / 2, (h - 134 * k) / 2); x.scale(k, k); let fest = 0; while (fest < c.length && c.slice(fest, fest + 8).every((v, i) => v === ganz[fest + i])) fest += 8;
      for (let i = 0; i < p.length; i += 3) { kreis(x, p[i], p[i + 1], 1); x.fillStyle = i / 3 < n ? F.muted : F.line; x.fill(); }
      x.lineWidth = 2.4; x.lineCap = 'round'; x.strokeStyle = F.zwei; kurve(x, c, fest); x.stroke(); x.strokeStyle = F.accent; kurve(x, c, 0, fest); x.stroke();
      x.fillStyle = F.panel; x.lineWidth = 1.3; for (let i = 0; i <= c.length; i += 8) { const j = i < c.length ? i : i - 2; x.strokeStyle = i <= fest ? F.accent : F.zwei; x.beginPath(); x.rect(c[j] - 2.2, c[j + 1] - 2.2, 4.4, 4.4); x.fill(); x.stroke(); }
      return `${c.length / 8 === 1 ? '1 Kurve' : c.length / 8 + ' Kurven'}, davon ${fest / 8} endgültig`;
    },
  },
  tropfen: {
    von: ['nass', 'color'], eng: ['t'],
    *rechne({ w: wasser, c }, Z) {
      const { Nass } = Z.M.nass, { stoff, schicht, kodiert } = Z.M.color, nx = 120, ny = 80, f = stoff(c), N = new Nass(0, 0, nx, ny, [f], undefined, 1.5), W = wasser / 100, bilder = [];
      for (let y = 1; y < ny - 1; y++) for (let x = 1; x < nx - 1; x++) { const g = 26 - Math.hypot(x - 59.5, y - 39.5); if (g <= 0) continue; const j = y * nx + x, a = Math.min(1, g / 1.6); N.w[j] = (0.16 + 0.95 * W) * a; N.q[0][j] = (1.12 - 0.86 * W) * a; N.s[j] = N.c[j] * 0.5 * a; N.wach(j); }
      const halte = () => {
        const o = new Uint8ClampedArray(nx * ny * 4).fill(255), m = 39 * nx, s = { schritt: N.takt, w: N.w.slice(m, m + nx), p: N.q[0].slice(m, m + nx).map((v, i) => v + N.d[0][m + i]) };
        for (let i = 0; i < nx * ny; i++) { const v = N.q[0][i] + N.d[0][i]; if (v > 1e-4) for (let e = 0; e < 3; e++) o[4 * i + e] = 255 * kodiert(schicht(f.K[e] * v, f.S * v)[0]); } s.o = o; bilder.push(s);
      };
      halte(); let nass = true; while (nass && N.takt < 420) { nass = N.schritt(); if (N.takt % 6 === 0) { yield; halte(); } yield; } N.absetzen(); halte(); return { bilder, nx, ny };
    },
    male({ x, w, h, F }, { bilder, nx, ny }, { t }) {
      const s = bilder[Math.round((t / 100) * (bilder.length - 1))], oben = h * 0.6, k = Math.min(w / nx, oben / ny), l = (w - nx * k) / 2, o = (oben - ny * k) / 2, u = h - 22, hoch = u - oben - 12;
      x.fillStyle = WEISS; x.fillRect(0, 0, w, oben); x.imageSmoothingQuality = 'high'; x.drawImage(alsBild({ o: s.o, w: nx, h: ny }), l, o, nx * k, ny * k); x.setLineDash([4, 4]); x.strokeStyle = '#58617f'; x.lineWidth = 1; zug(x, [0, o + 39.5 * k, w, o + 39.5 * k]); x.stroke(); x.setLineDash([]);
      const lauf = (f, m) => { x.beginPath(); for (let i = 0; i < nx; i++) x.lineTo(l + (i + 0.5) * k, u - (Math.min(m, f[i]) / m) * hoch); };
      lauf(s.w, 1.2); x.lineTo(l + nx * k, u); x.lineTo(l, u); x.fillStyle = F.accent; x.globalAlpha = 0.4; x.fill(); x.globalAlpha = 1; x.strokeStyle = F.zwei; x.lineWidth = 2; lauf(s.p, 1.6); x.stroke(); x.strokeStyle = F.line; x.lineWidth = 1; zug(x, [0, u, w, u]); x.stroke();
      x.globalAlpha = 0.5; x.fillStyle = F.accent; x.fillRect(4, h - 14, 12, 9); x.globalAlpha = 1; schrift(x, 'Wasser', 21, h - 5, F.ink); x.fillStyle = F.zwei; x.fillRect(82, h - 11, 14, 3); schrift(x, 'Pigment', 101, h - 5, F.ink);
      return `Schritt ${s.schritt} von ${bilder.at(-1).schritt}, das sind ${zahl(s.schritt * 0.036, 1)} Sekunden`;
    },
  },
  waschen: {
    von: ['aquarell', 'nassbild'], groesse: true,
    *rechne(_, Z) {
      const p = []; for (let i = 0; i <= 40; i++) { const t = i / 40; p.push(26 + 138 * t, 56 - 13 * Math.sin(t * 6.2), 0.35 + 0.35 * Math.sin(t * Math.PI)); }
      const W = Z.w / 2, H = Z.h / 2, k = Math.min(W / 190, H / 130), bilder = [];
      for (const [name, e] of [['Preußischblau, nass', { c: BLAU, w: 0.75 }], ['Ultramarin, nass', { c: '#2746b8', w: 0.75 }], ['Karmin, fast trocken', { c: '#b0123f', w: 0.06 }], ['Viridian, geneigt', { c: '#0b7d62', w: 0.95, nei: 1 }]]) {
        const el = { t: 's', b: 'aqua', n: 1, l: 2, g: 0.3, s: 34, m: [1, 0, 0, 1, 0, 0], p: p.slice(), ...e }, r = yield* Z.M.aquarell.nassRoh(el), u = (W / k - 190) / 2, v = (H / k - 130) / 2, L = 1 / (k * Z.d * r.z);
        const { cv } = yield* Z.M.nassbild.langsam(r.f, [L, 0, 0, L], [(-u - r.x) / r.z, (-v - r.y) / r.z], Math.round(W * Z.d), Math.round(H * Z.d), { zelle: r.z, ort: [r.x, r.y] }); bilder.push([name, cv]); Z.zeig(bilder);
      } return bilder;
    },
    male({ x, w, h }, bilder) { bilder.forEach(([t, cv], i) => { const X = (i % 2) * (w / 2), Y = (i >> 1) * (h / 2); x.drawImage(cv, X, Y, w / 2, h / 2); schrift(x, t, X + w / 4, Y + h / 2 - 8, '#58617f', 'center', w < 500 ? 12 : 14); }); },
  },
  mischen: {
    von: ['color'],
    start(fig, { color }) { for (const [n, v] of [['a', GELB], ['b', HELL]]) fig.querySelector(`[data-r=${n}]`).replaceChildren(...color.PIGMENTS.map(([t, c]) => new Option(t, c, false, c === v))); },
    *rechne() { return true; },
    male({ x, w, h, F, M }, _, { a, b }) {
      const { stoff, schicht, kodiert, hexToRgb, rgbToHex } = M.color, A = stoff(a), B = stoff(b), pigment = (t) => { const S = A.S * (1 - t) + B.S * t; return [0, 1, 2].map((i) => 255 * kodiert(schicht(A.K[i] * (1 - t) + B.K[i] * t, S)[0])); }, ra = hexToRgb(a), rb = hexToRgb(b), licht = (t) => ra.map((v, i) => v * (1 - t) + rb[i] * t);
      const y1 = 20, hs = h * 0.15, y2 = y1 + hs + 24, n = 120; for (const [y, f, t] of [[y1, pigment, 'Pigment'], [y2, licht, 'RGB-Mittelwert']]) { schrift(x, t, 0, y - 6, F.ink); for (let i = 0; i < n; i++) { x.fillStyle = rgbToHex(...f(i / (n - 1))); x.fillRect((i * w) / n, y, w / n + 0.6, hs); } }
      const u = h - 24, o = y2 + hs + 30, sp = w / 3, lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
      [['A', ra], ['B', rb], ['Mischung', pigment(0.5)]].forEach(([t, c], i) => {
        const X = i * sp + sp / 2, q = Math.min(24, sp / 5), g = 2, b = x.measureText(t).width;
        c.forEach((v, e) => { const H = Math.max(1.5, lin(v) * (u - o)), l = X + (e - 1.5) * (q + g); x.fillStyle = ['#cf4a3d', '#2f9a55', '#3f6fe0'][e]; x.beginPath(); x.roundRect(l, u - H, q, H, [Math.min(4, H), Math.min(4, H), 0, 0]); x.fill(); schrift(x, 'RGB'[e], l + q / 2, u - H - 4, F.muted, 'center', 11.5); });
        x.fillStyle = rgbToHex(...c); x.strokeStyle = F.muted; x.lineWidth = 1; x.beginPath(); x.roundRect(X - b / 2 - 11, h - 16, 13, 13, 3); x.fill(); x.stroke(); schrift(x, t, X + 9, h - 5, F.ink, 'center');
      }); x.strokeStyle = F.line; zug(x, [0, u + 0.5, w, u + 0.5]); x.stroke(); return `Mischung 1 : 1 als Pigment ${rgbToHex(...pigment(0.5))}, als RGB-Mittelwert ${rgbToHex(...licht(0.5))}`;
    },
  },
  handgriff: {
    von: ['acryl'], groesse: true,
    *rechne({ art, s }, Z) {
      const a = +art, t = s / 100, ops = [BLAU, CREME, HELL, GELB, ROT].map((f, i) => [0, 0, 0, [22, 20, 20, 19, 16][i], f]);
      if (t > 0) {
        if (a === 0) ops.push([0, 34, 0, 36 * t, '#0b7d62']); if (a === 2) ops.push([2, 12, 0, 34, 12 * t]); if (a === 3) ops.push([3, 38 * t, 0, 0, 0, 45]); if (a === 4) ops.push([4, 20, -8, 26 * t]);
        if (a === 1) { const l = 130 * t, n = Math.ceil(l / 3.6); for (let i = 0; i < n; i++) ops.push([1, -65 + (l / n) * (i + 0.5), 0, l / n, 0, 9]); }
      }
      return { ...(yield* acryl(Z, { ops, mi: 0.12, kr: 0 }, 6, 0, 170)), text: [`Der grüne Klecks hat den Radius ${zahl(36 * t, 0)}. Die Ringe weichen aus und behalten ihre Fläche.`, `Zuglänge ${zahl(130 * t, 0)}, Breite des Stäbchens 9`, `Drehwinkel in der Mitte ${zahl(12 * t, 1)} Radiant, das sind ${zahl((12 * t) / TAU, 1)} Umdrehungen`, `Weg in der Mitte ${zahl(38 * t, 0)}, am oberen und unteren Rand 0`, `Loch mit Radius ${zahl(26 * t, 0)}`][a] };
    },
    male(Z, d) { maleBild(Z, d); return d.text; },
  },
  zoom: {
    von: ['acryl'], groesse: true,
    *rechne(_, Z) {
      const P = [-14.65, 20.42], B = 96, ops = [...marmor()], S = (Z.w - 16) / 3, da = []; for (let i = 0; i < 6; i++) ops.push([2, i & 1 ? 13 : -13, i & 1 ? -4 : 4, 24, 2.6]); for (const f of [1, 12, 150]) { const a = B / f, m = f === 1 ? [0, 0] : P, k = S / a; da.push({ cv: alsBild(yield* Z.M.acryl.acrylRoh({ ops, mi: 0.12, kr: 0 }, [m[0] - a / 2, m[1] - a / 2, m[0] + a / 2, m[1] + a / 2], k * Z.d)), m, a, k, f }); Z.zeig({ da, S, P }); } return { da, S, P };
    },
    male({ x, h }, { da, S, P }) {
      const y = (h - S) / 2; da.forEach((e, i) => {
        const X = i * (S + 8); x.drawImage(e.cv, X, y, S, S); x.strokeStyle = '#d3daea'; x.lineWidth = 1; x.strokeRect(X + 0.5, y + 0.5, S - 1, S - 1); const n = [12, 150][i]; if (n) { const a = Math.max(6, (96 / n) * e.k), u = X + S / 2 + (P[0] - e.m[0]) * e.k, v = y + S / 2 + (P[1] - e.m[1]) * e.k; for (const [c, l] of [[WEISS, 4], ['#1c2340', 1.6]]) { x.strokeStyle = c; x.lineWidth = l; x.strokeRect(u - a / 2, v - a / 2, a, a); } } hof(x, e.f + '×', X + 7, y + S - 8);
      });
    },
  },
  falten: {
    von: [], groesse: true,
    *rechne({ n }, { w, h }) {
      const R = Math.min(w / 2, h) * 0.27, L = [], wirbel = (cx) => (p) => { const a = p[0] - cx, b = p[1], v = 3.6 * Math.exp(-(a * a + b * b) / (R * R)), c = Math.cos(v), s = Math.sin(v); p[0] = cx + a * c - b * s; p[1] = a * s + b * c; };
      for (const mitten of [[0, 0], [-R * 0.8, R * 0.8]]) {
        const f = mitten.map(wirbel), bild = (u) => { const p = [(u - 0.5) * R * 2.5, 0]; for (let i = 0; i < n; i++) f[i % 2](p); return p; }; let l = Array.from({ length: 300 }, (_, i) => [i / 299, ...bild(i / 299)]);
        for (let r = 0; r < 14; r++) { const m = [l[0]]; for (let i = 1; i < l.length; i++) { const a = l[i - 1], b = l[i]; if (l.length < 9e4 && Math.hypot(a[1] - b[1], a[2] - b[2]) > 1) { const u = (a[0] + b[0]) / 2; m.push([u, ...bild(u)]); } m.push(b); if (i % 2000 === 0) yield; } const fertig = m.length === l.length; l = m; yield; if (fertig) break; }
        let s = 0; for (let i = 1; i < l.length; i++) s += Math.hypot(l[i][1] - l[i - 1][1], l[i][2] - l[i - 1][2]); L.push({ l, s: s / (R * 2.5), mitten });
      } return { L, R };
    },
    male({ x, w, h, F }, { L, R }, { n }) {
      L.forEach(({ l, mitten }, i) => { const X = (w / 4) * (1 + 2 * i), Y = h / 2 - 8; x.fillStyle = F.raise; x.beginPath(); for (const m of new Set(mitten)) { x.moveTo(X + m + R, Y); x.arc(X + m, Y, R, 0, 7); } x.fill(); x.strokeStyle = i ? F.zwei : F.accent; x.lineWidth = l.length > 1e4 ? 0.8 : 1.4; x.beginPath(); for (const p of l) x.lineTo(X + p[1], Y + p[2]); x.stroke(); schrift(x, ['ein Wirbel', 'zwei im Wechsel'][i], X, h - 6, F.ink, 'center'); });
      const t = (v) => zahl(v, v < 10 ? 1 : 0); return n ? `Nach ${n} Handgriffen ist die Linie links ${t(L[0].s)}-mal und rechts ${t(L[1].s)}-mal so lang wie am Anfang.` : 'Noch kein Handgriff.';
    },
  },
  spalt: {
    von: ['acryl', 'spur'], groesse: true,
    *rechne(_, Z) {
      const ops = [[0, -21, 0, 19, HELL], [0, 3.5, 0, 22, GELB]], { zurueck, acrylRoh } = Z.M.acryl, { z, n } = Z.M.spur.baue(ops), S = (Z.w - 10) / 2, a = 26, k = S / a, H = Z.h / k, mx = -20, my = -20, b = [mx - a / 2, my - H / 2, mx + a / 2, my + H / 2];
      const w = Math.round(S * Z.d), h = Math.round(Z.h * Z.d), q = k * Z.d, o = new Uint8ClampedArray(w * h * 4), T = [[20, 136, 196], [247, 224, 23]];
      for (let y = 0; y < h; y++) { for (let x = 0; x < w; x++) { let m = 0, s = [0, 0, 0]; for (let e = 0; e < 4; e++) { const i = zurueck(z, n, b[0] + (x + 0.25 + (e & 1) / 2) / q, b[1] + (y + 0.25 + (e >> 1) / 2) / q); if (i >= 0) { m++; s = s.map((v, c) => v + T[i][c]); } } if (m) { const j = 4 * (y * w + x); for (let c = 0; c < 3; c++) o[j + c] = s[c] / m; o[j + 3] = 63.75 * m; } } if (y % 8 === 7) yield; }
      // Tiefste Stelle im Spalt, an der ein Papierkreis mit Radius 3 noch Platz hat
      let best = null; for (let y = 0; y > b[1] - 3 && !best; y -= 0.05) for (let x = -34; x < -2 && !best; x += 0.05) { let frei = zurueck(z, n, x, y) < 0; for (let e = 0; e < 40 && frei; e++) frei = zurueck(z, n, x + 3 * Math.cos(e * 0.15708), y + 3 * Math.sin(e * 0.15708)) < 0; if (frei) best = [x, y]; } yield;
      const r = yield* acrylRoh({ ops, mi: 0.12, kr: 0 }, b, q); return { l: alsBild({ o, w, h }), r: alsBild(r), S, k, b, best };
    },
    male({ x, w, h }, { l, r, S, k, b, best }) {
      x.drawImage(l, 0, 0, S, h); x.drawImage(r, w - S, 0, S, h); if (best) for (const X of [0, w - S]) { kreis(x, X + (best[0] - b[0]) * k, (best[1] - b[1]) * k, 3 * k); x.strokeStyle = '#1c2340'; x.lineWidth = 1.6; x.setLineDash([5, 4]); x.stroke(); x.setLineDash([]); }
      hof(x, 'nur verdrängt', 8, h - 9); hof(x, 'zugelaufen', w - S + 8, h - 9);
    },
  },
  rund: {
    von: ['acryl'], groesse: true,
    // Gerade Fäden entstehen als sehr große Ringe: Kleckse in dieselbe Mitte, der äußerste zuerst
    *rechne({ r }, Z) {
      const k = Z.w / 32, H = Z.h / k, y1 = 8.4, y2 = H - 1.7, q = k * Z.d, teile = [], fein = function* (ops, b, X, Y) { teile.push({ cv: alsBild(yield* Z.M.acryl.acrylRoh({ ops, mi: 0.12, kr: r }, b, q)), X, Y }); };
      const kreise = [0.4, 0.8, 1.2, 1.6, 2]; for (let i = 0; i < 5; i++) yield* fein([[0, 0, 0, kreise[i], '#2746b8']], [-3.2, -3.4, 3.2, 3.4], i * 6.4, 0);
      const breiten = [0.6, 1.2, 1.8, 2.6], faeden = breiten.map((b, i) => [1.84 * (i + 1) + breiten.slice(0, i).reduce((p, q) => p + q, b / 2), b]), hoch = (y2 - y1) / 2;
      for (const zwei of [false, true]) { const g = [400]; faeden.forEach(([m, b]) => g.push(400 + m - b / 2, 400 + m + b / 2)); g.push(460); const ops = []; for (let i = g.length - 1; i > 0; i--) ops.push([0, 0, 0, Math.sqrt(g[i] ** 2 - g[i - 1] ** 2), i % 2 === 0 ? ROT : zwei && i % 4 === 3 ? HELL : GELB]); ops.push([0, 0, 0, 400, GELB]); yield* fein(ops, [400, -hoch, 415.4, hoch], zwei ? 16.6 : 0, y1); }
      return { teile, kreise, faeden, k, y1, y2 };
    },
    male({ x, w, d }, { teile, kreise, faeden, k, y1, y2 }, { r }) {
      for (const t of teile) x.drawImage(t.cv, t.X * k, t.Y * k, t.cv.width / d, t.cv.height / d); x.setLineDash([4, 3]); x.strokeStyle = '#1c2340'; x.lineWidth = 1; const px = w < 500 ? 11 : 13; kreise.forEach((q, i) => { kreis(x, (3.2 + i * 6.4) * k, 3.4 * k, q * k); x.stroke(); });
      for (const X of [0, 16.6]) for (const [m, b] of faeden) x.strokeRect((X + m - b / 2) * k, y1 * k, b * k, (y2 - y1) * k); x.setLineDash([]); kreise.forEach((q, i) => schrift(x, zahl(q, 1), (3.2 + i * 6.4) * k, 7.2 * k, '#58617f', 'center', px)); for (const X of [0, 16.6]) for (const [m, b] of faeden) schrift(x, zahl(b, 1), (X + m) * k, (y2 + 1.25) * k, '#58617f', 'center', px);
      return r ? `Bei r = ${zahl(r)} verschwinden Kreise bis Radius ${zahl(r)} und Fäden bis Breite ${zahl(1.32 * r)}` : 'Runden ausgeschaltet';
    },
  },
  kr: {
    von: ['acryl'], groesse: true,
    *rechne({ r }, Z) { return yield* acryl(Z, { ops: marmor(), mi: 0.12, kr: r }, -12, 2, 62); },
    male(Z, d, { r }) { maleBild(Z, d); const { x, h } = Z, a = r * d.k, H = Math.max(20, 2 * a) + 8, m = h - 8 - H / 2; x.fillStyle = 'rgba(255,255,255,.92)'; x.beginPath(); x.roundRect(8, h - 8 - H, 90 + 2 * a, H, 7); x.fill(); schrift(x, 'Kreis mit r:', 15, m + 4, '#1c2340'); kreis(x, 88 + a, m, a); x.fill(); return r ? `r = ${zahl(r, 1)}, größte Krümmung κ = ${zahl(1 / r)}` : 'r = 0: Runden ausgeschaltet'; },
  },
  spiro: {
    von: ['generators'],
    *rechne({ art, R, q, d, t }, { M }) { const g = { ...M.generators.defaults('spiro'), kind: 'spiro', art, R, r: q, d, t: Math.max(0.0005, t / 100) }; return { g, l: M.generators.generate(g), st: M.generators.spiroAt(g), u: 100 / M.generators.genOf('spiro').unit(g), n: M.generators.umlaeufe(g) }; },
    male({ x, w, h, F }, { g, l, st, u, n }, { t }) {
      const k = Math.min(w, h) / 212; x.translate(w / 2, h / 2); x.scale(k, k); x.lineJoin = 'round'; x.strokeStyle = F.accent; x.lineWidth = 0.9; for (const { pts } of l) { zug(x, pts); x.stroke(); }
      if (t < 100) { // Zahnräder wie in der App
        const rad = (X, Y, r, z, a, innen) => { const e = Math.min(2.2, r * 0.12) * (innen ? -1 : 1); x.beginPath(); for (let i = 0; i < z; i++) for (const [o, c] of [[-0.3, 0], [-0.14, 1], [0.14, 1], [0.3, 0]]) { const b = a + ((i + o) / z) * TAU, q = r + e * (c - 0.5); x.lineTo((X + Math.cos(b) * q) * u, (Y + Math.sin(b) * q) * u); } x.closePath(); };
        x.strokeStyle = F.muted; x.lineWidth = 0.6; rad(0, 0, g.R, g.R, 0, g.art !== 'aussen'); x.stroke(); rad(st.cx, st.cy, g.r, g.r, st.w, false); x.fillStyle = F.muted; x.globalAlpha = 0.12; x.fill(); x.globalAlpha = 1; x.stroke(); zug(x, [st.cx * u, st.cy * u, st.x * u, st.y * u]); x.stroke(); kreis(x, st.x * u, st.y * u, 2.4); x.fillStyle = F.zwei; x.fill();
      } const teiler = g.r / n, s = g.R / teiler; return `ggT(${g.R}, ${g.r}) = ${teiler}, das ergibt ${n === 1 ? '1 Umlauf' : n + ' Umläufe'} und ${s === 1 ? '1 Schlaufe' : s + ' Schlaufen'}${g.r >= g.R && g.art === 'innen' ? '. So ein großes Rad passt in keinen echten Ring.' : ''}`;
    },
  },
  radguss: {
    von: ['acryl', 'generators', 'radwerk'], groesse: true,
    *rechne({ art, rate, leer, b }, Z) {
      const op = [6, { ...Z.M.radwerk.RADWERK, m: [1, 0, 0, 1, 0, 0], gen: { ...Z.M.generators.defaults('spiro'), kind: 'spiro' }, art, rate, leer: leer / 100, b, farben: [WEISS, GELB], wechsel: 3 }], ops = [[0, 0, 0, 104, BLAU], [0, 0, 0, 62, HELL], [0, 0, 0, 30, BLAU], op], f = Z.M.radwerk.loese(op), faden = f.filter((o) => o[0] === 5), d = faden.map((o) => o[5] + o[6]);
      return { ...(yield* acryl(Z, { ops, mi: 0, kr: 0.5 }, 0, 0, 290)), text: [faden.length && `Fäden ${zahl(Math.min(...d), 1)} bis ${zahl(Math.max(...d), 1)} breit, die Figur hat den Radius 100`, f.umlaeufe && `das Stäbchen zieht ${f.umlaeufe[0]} von ${f.umlaeufe[1]} Umläufen`].filter(Boolean).join('; ').replace(/^d/, 'D') + '.' };
    },
    male(Z, d) { maleBild(Z, d); return d.text; },
  },
  symmetrie: {
    von: ['generators'],
    *rechne() { return true; },
    male({ x, w, h, F, M }) {
      const s = []; for (let i = 0; i <= 40; i++) { const t = i / 40; s.push(9 + 30 * t, -6 - 15 * Math.sin(t * 2.6) + 9 * Math.sin(t * 7)); }
      const klein = s.map((v, i) => v * 0.42 - (i % 2 ? -3 : 9)); [['dreh', { n: 6 }, 'Drehung, n = 6'], ['kaleido', { n: 6 }, 'Kaleidoskop, n = 6'], ['spiegel', {}, 'Spiegel'], ['kachel', { tiefe: 1, weite: 27 }, 'Kacheln, T = 1'], ['hex', { tiefe: 1, weite: 27 }, 'Sechseck, T = 1'], ['fraktal', { n: 3, tiefe: 6, faktor: 0.72, dreh: 30 }, 'Fraktal-Spirale']].forEach(([art, q, name], i) => {
        const W = w / 3, H = h / 2, X = (i % 3) * W + W / 2, Y = (i > 2 ? H : 0) + H / 2 - 10, k = Math.min(W, H - 24) / 90, L = M.generators.symmetry({ art, n: 1, tiefe: 1, faktor: 1, dreh: 0, weite: 1, ...q }, 0, 0); x.save(); x.translate(X, Y); x.scale(k, k);
        [...L.keys()].reverse().forEach((e) => { x.save(); x.transform(...L[e]); zug(x, i === 3 || i === 4 ? klein : s); x.restore(); x.strokeStyle = e ? F.accent : F.zwei; x.lineWidth = e ? 1.5 : 2.4; x.lineCap = 'round'; x.stroke(); }); x.restore(); schrift(x, w < 500 ? name.split(',')[0] : name, X, (i > 2 ? 2 : 1) * H - 5, F.ink, 'center', w < 500 ? 11.5 : 13);
      });
    },
  },
  lsys: {
    von: ['generators'],
    *rechne({ regel, tiefe }, { M }) { const L = M.generators.LSYS[regel], q = { ...M.generators.defaults('lsys'), kind: 'lsys', regel, tiefe: Math.min(tiefe, L.max), winkel: L.angle }; return { l: M.generators.generate(q), t: q.tiefe, L }; },
    male({ x, w, h, F }, { l, t, L }) { const k = Math.min(w, h) / 214; x.translate(w / 2, h / 2); x.scale(k, k); let n = 0; for (const { pts } of l) n += pts.length / 2 - 1; x.strokeStyle = F.accent; x.lineWidth = clamp(24 / Math.sqrt(n), 0.45, 1.6); x.lineJoin = x.lineCap = 'round'; for (const { pts } of l) { zug(x, pts); x.stroke(); } return `Tiefe ${t}${t === L.max ? ' (Höchstwert)' : ''}: ${n.toLocaleString('de-DE')} Strecken, Winkel ${zahl(L.angle, L.angle % 1 ? 1 : 0)}°`; },
  },
  sonne: {
    von: ['generators'],
    *rechne({ a }, { M }) { return M.generators.generate({ ...M.generators.defaults('phyllo'), kind: 'phyllo', winkel: a, form: 'kreis', wuchs: 0.3 }); },
    male({ x, w, h, F }, l, { a }) { const k = Math.min(w, h) / 210; x.translate(w / 2, h / 2); x.scale(k, k); x.fillStyle = F.accent; for (const { pts } of l) { zug(x, pts); x.fill(); } const d = a - 137.508; return Math.abs(d) < 0.006 ? 'Goldener Winkel' : `${zahl(Math.abs(d))}° ${d > 0 ? 'über' : 'unter'} dem goldenen Winkel`; },
  },
  sieb: {
    von: ['acryl', 'spur', 'geom'], groesse: true,
    *rechne(_, Z) {
      const ops = weit(Z.M.geom.rng), d = yield* acryl(Z, { ops, mi: 0.12, kr: 0.6 }, 0, 0, 330, [0.5, 1]), { z, n } = Z.M.spur.baue(ops), W = Math.ceil(Z.w / 24), H = Math.ceil(Z.h / 24), S = new Z.M.spur.Sieb(z, n, d.b[0], d.b[1], d.k, Z.w, Z.h), f = [];
      for (let y = 0; y < H; y++) { for (let x = 0; x < W; x++) { const e = S.bei(x * 24, y * 24); f.push(e.n); } yield; } return { ...d, f, W, n };
    },
    male(Z, d) {
      maleBild(Z, d); if (!d.f) return; const { x, w, h } = Z; x.fillStyle = 'rgba(255,255,255,.62)'; x.fillRect(0, 0, w, h); const m = Math.max(...d.f); let s = 0;
      d.f.forEach((v, i) => { const X = (i % d.W) * 24, Y = ((i / d.W) | 0) * 24; s += v; x.fillStyle = `rgba(47,85,212,${0.06 + (0.4 * v) / m})`; x.fillRect(X + 1, Y + 1, 22, 22); schrift(x, v, X + 12, Y + 16, '#1c2340', 'center', 11); }); return `Der Guss hat ${d.n} Handgriffe. Je Kachel zählen im Mittel ${zahl(s / d.f.length, 0)}, höchstens ${m}.`;
    },
  },
};

// ---------- Ablauf ----------
const MODULE = {}, hole = (n) => (MODULE[n] ||= import(`./${n}.js`)), reihe = new Map(); let laeuft = false, F;
const farben = () => { F = Object.fromEntries(['ink', 'muted', 'line', 'accent', 'zwei', 'panel', 'raise'].map((n) => [n, stil('--' + n)])); };
/** Eine Abbildung nach der anderen, etwa 12 ms am Stück */
function schritt() {
  const t = performance.now(); for (const [a, g] of reihe) { try { while (performance.now() - t < 12) { const r = g.next(); if (r.done) { reihe.delete(a); a.fertig(r.value); break; } } } catch (e) { reihe.delete(a); a.fehler(e); } break; }
  laeuft = reihe.size > 0; if (laeuft) setTimeout(schritt, 0);
}
class Abbildung {
  constructor(fig) {
    this.fig = fig; this.def = ABB[fig.dataset.abb]; this.cv = fig.querySelector('canvas'); this.stand = fig.querySelector('.stand'); this.regler = [...fig.querySelectorAll('[data-r]')]; this.M = {};
    for (const r of this.regler) { this.anzeige(r); r.addEventListener('input', () => { this.anzeige(r); this.los(); }); }
  }
  anzeige(r) { if (r.type !== 'range') return; r.style.setProperty('--f', ((r.value - r.min) / (r.max - r.min)) * 100 + '%'); const t = r.value.replace('.', ',') + (r.dataset.f || ''); r.previousElementSibling.textContent = t; r.setAttribute('aria-valuetext', t); }
  get werte() { return Object.fromEntries(this.regler.map((r) => [r.dataset.r, r.type === 'range' ? +r.value : r.value])); }
  async beginne() {
    try { await Promise.all(this.def.von.map(async (n) => { this.M[n] = await hole(n); })); this.def.start?.(this.fig, this.M); this.bereit = true; new ResizeObserver(() => { if (this.cv.clientWidth !== this.breite) this.los(); }).observe(this.cv); } catch (e) { this.fehler(e); }
  }
  /** Neu rechnen, wenn sich dafür etwas geändert hat, sonst nur neu zeichnen */
  los() {
    if (!this.bereit || !this.cv.clientWidth) return; const { def, cv } = this, w = (this.breite = cv.clientWidth), h = cv.clientHeight, d = clamp(devicePixelRatio || 1, 1, 2), W = this.werte, n = JSON.stringify([Object.entries(W).filter(([k]) => !def.eng?.includes(k)), def.groesse && [w, h, d]]);
    if (n === this.schluessel) { this.male(); return; } this.schluessel = n; const Z = { M: this.M, w, h, d, zeig: (e) => { this.daten = e; this.gilt = W; this.male(); } }; this.neu = W; reihe.set(this, def.rechne(W, Z)); if (!laeuft) { laeuft = true; setTimeout(schritt, 0); }
  }
  fertig(d) { this.daten = d; this.gilt = this.neu; this.male(); this.cv.dataset.fertig = '1'; }
  male() {
    const { cv, def } = this, w = cv.clientWidth, h = cv.clientHeight, d = clamp(devicePixelRatio || 1, 1, 2); if (!w || !this.daten) return; cv.width = Math.round(w * d); cv.height = Math.round(h * d); const x = cv.getContext('2d'); x.scale(cv.width / w, cv.height / h);
    // Gezeichnet wird zu den Werten, mit denen gerechnet wurde, nur reine Anzeigeregler gelten sofort
    const jetzt = this.werte, W = { ...this.gilt, ...Object.fromEntries((def.eng || []).map((k) => [k, jetzt[k]])) }, t = def.male({ x, w, h, d, F, M: this.M }, this.daten, W); if (this.stand && t !== undefined && this.stand.textContent !== t) this.stand.textContent = t;
  }
  fehler(e) { console.warn('Abbildung', this.fig.dataset.abb, e); this.cv.hidden = true; (this.stand ||= this.fig.insertBefore(Object.assign(document.createElement('p'), { className: 'stand' }), this.fig.querySelector('figcaption'))).textContent = 'Diese Abbildung ließ sich auf diesem Gerät nicht rechnen.'; }
}
farben(); const alle = new Map([...document.querySelectorAll('figure[data-abb]')].map((f) => [f, new Abbildung(f)]));
const sicht = new IntersectionObserver((l) => { for (const e of l) if (e.isIntersecting) { sicht.unobserve(e.target); alle.get(e.target).beginne(); } }, { rootMargin: '200px 0px' }); for (const f of alle.keys()) sicht.observe(f);
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { farben(); for (const a of alle.values()) a.male(); });
