// Spirograph für Acryl: Zahnräder führen den Becher (Farbfäden gießen), ein Stäbchen (durch die nasse Farbe ziehen) oder beides nacheinander.
// Gespeichert wird ein einziger Handgriff [6, q] mit allen Einstellungen, darum bleibt er nachträglich verstellbar. Zum Rechnen wird
// er hier in einfache Handgriffe aufgelöst: Fadenstücke [5, x0, y0, x1, y1, r0, r1, h, farbe] und Züge [1, x, y, dx, dy, R].
//   q.m      Lage im Guss, die Figur hat davor den Radius 100       q.gen   Zahnräder, siehe generators.js
//   q.art    'giessen', 'ziehen' oder 'beides'                      q.rate  Ausflussrate in Prozent
//   q.leer   wie weit der Becher am Ende leer ist, 0–1              q.farben, q.wechsel  Farben und wie oft sie sich wiederholen
//   q.b      Breite des Stäbchens, q.kraft wie stark es mitnimmt    q.r2, q.d2  Rad und Loch des Stäbchens bei 'beides'
import { rad, umlaeufe, genOf, cleanGen } from './generators.js';
import { scaleOf } from './geom.js';
import { loeseGuss } from './gussfuell.js';

/** Höchstens so viele einfache Handgriffe entstehen je Spirograph: Fäden und Züge */
export const FAEDEN = 1600, ZUEGE = 1500;
/** So viele einfache Handgriffe dürfen alle Spirographen eines Gusses zusammen ergeben */
export const RADGRENZE = 9000;
export const RADARTEN = { giessen: 'Gießen', ziehen: 'Ziehen', beides: 'Beides' };
export const RADWERK = { art: 'giessen', rate: 100, leer: 0, wechsel: 1, b: 5, kraft: 0.8, r2: 36, d2: 0.6 };
/** Radius des Fadens bei mittlerem Tempo, Maß der Figur: Die Farbmenge je Strecke ist sein Quadrat */
/** Ausflussrate, bei der ein Faden diesen Radius hat, höchstens der übliche */
export const rateFuer = (r) => Math.max(5, Math.min(100, Math.round((r / 1.6) ** 2 * 100)));
export const fadenRadius = (rate) => 1.6 * Math.sqrt(rate / 100);
const klemm = (v, a, b) => Math.min(b, Math.max(a, v));

/** Bahn einer Lage in den Maßen des Gusses: ort(t) nach out, tempo(t) im Verhältnis zum mittleren Tempo. t: Winkel des Rades um den Ring */
function bahn(q, gen, l) {
  const [a, b, c, d, e, f] = q.m, u = 100 / genOf('spiro').unit(q.gen), R = gen.R | 0, r = gen.r | 0, sg = gen.art === 'aussen' ? 1 : -1, D = R + sg * r, h = r * Math.max(0.01, gen.d - l * gen.versatz), v = (h * D) / r, m = Math.hypot(D, v) || 1;
  return {
    ganz: umlaeufe(gen) * 2 * Math.PI, drehungen: Math.max(1, Math.abs(D) / r),
    ort(t) { const p = rad(gen, l, t), C = Math.cos(p.rot), S = Math.sin(p.rot), x = (p.x * C - p.y * S) * u, y = (p.x * S + p.y * C) * u; return [a * x + c * y + e, b * x + d * y + f]; },
    tempo(t) { const w = (t * D) / r; return Math.hypot(-D * Math.sin(t) + sg * v * Math.sin(w), D * Math.cos(t) - v * Math.cos(w)) / m; },
  };
}
/** So viele Fadenstücke braucht eine Drehung des Rades mindestens, damit die Bögen rund bleiben */
const JE_DREHUNG = 9;
/** Der Becher: Je langsamer er sich bewegt, desto mehr Farbe liegt auf derselben Strecke. Sehr dichte Figuren gießt er nur teilweise. Ergebnis wie bei ziehe() */
function giesse(q, t, aus) {
  const n = Math.max(1, q.gen.lagen | 0), k = scaleOf(q.m), dick = fadenRadius(q.rate) * k, F = q.farben, zahl = F.length * q.wechsel;
  const um1 = umlaeufe(q.gen), alle = n * um1, dreh = bahn(q, q.gen, 0).drehungen, stuecke = FAEDEN * 0.8, darf = Math.min(1, stuecke / (alle * dreh * JE_DREHUNG)), um = darf < 1 ? Math.max(1, Math.floor(darf * alle)) : alle, je = Math.min(20, stuecke / (um * dreh)); t *= um / alle;
  for (let l = 0; l < n; l++) {
    const bis = klemm(t * n - l, 0, 1); if (!bis) break; const B = bahn(q, q.gen, l), M = Math.max(12, Math.floor(um1 * dreh * je)), vorher = aus.length, extra = Math.max(0, FAEDEN / Math.max(1, Math.ceil(um / um1)) - M);
    const anteil = (w) => ((l + w / B.ganz) * um1) / um, breit = (w) => dick * klemm(Math.sqrt(1.15 / (B.tempo(w) + 0.15)), 0.6, 2.2) * Math.sqrt(Math.max(0.06, 1 - q.leer * anteil(w)));
    // Geteilt wird immer das ganze Stück, auch wenn der Becher erst mittendrin ist: So ändert sich beim Kurbeln nur das letzte
    const ende = bis * B.ganz, stueck = (w0, p0, r0, w1, p1, r1, farbe, tief) => {
      if (w0 >= ende) return; const wm = (w0 + w1) / 2, m = B.ort(wm), dx = p1[0] - p0[0], dy = p1[1] - p0[1], L = Math.hypot(dx, dy), h = L ? ((m[1] - p0[1]) * dx - (m[0] - p0[0]) * dy) / L : 0;
      // An Spitzen und engen Schlaufen reicht ein flacher Bogen nicht
      if (tief < 5 && aus.length - vorher < (w1 / B.ganz) * (M + extra) + 6 && (Math.abs(h) > 0.13 * L || L < 1e-9) && Math.hypot(m[0] - p0[0], m[1] - p0[1]) > 0.08 * r0) { const r = breit(wm); stueck(w0, p0, r0, wm, m, r, farbe, tief + 1); stueck(wm, m, r, w1, p1, r1, farbe, tief + 1); return; }
      if (w1 > ende + 1e-12) { if (ende - w0 > 1e-9) { w1 = ende; stueck(w0, p0, r0, ende, B.ort(ende), breit(ende), farbe, 9); } return; }
      if (L > 1e-9 * k) aus.push([5, ...p0, ...p1, r0, r1, klemm(h, -0.3 * L, 0.3 * L), farbe]);
    };
    let w0 = 0, p0 = B.ort(0), r0 = breit(0);
    for (let i = 0; i < M; i++) { const a = i / M; if (a >= bis) break; const w1 = ((i + 1) / M) * B.ganz, p1 = B.ort(w1), r1 = breit(w1); stueck(w0, p0, r0, w1, p1, r1, F[Math.floor(anteil(((i + 0.5) / M) * B.ganz) * zahl) % F.length], 0); w0 = w1; p0 = p1; r0 = r1; }
  } return [um, alle];
}
/** So oft darf das Stäbchen die Figur im Mittel überstreichen. Darüber zerreibt es die Farbe zu Krümeln */
const DECKT = 0.65;
/**
 * Das Stäbchen: gleich lange Züge entlang der Bahn. Ist die Figur dafür zu dicht, zieht es nur so viele ganze Umläufe, wie die Farbe verträgt.
 * Ergebnis: [gezogene Umläufe, alle Umläufe]
 */
function ziehe(q, gen, t, aus) {
  const n = Math.max(1, gen.lagen | 0), k = scaleOf(q.m), l = []; let lang = 0;
  for (let i = 0; i < n; i++) {
    const B = bahn(q, gen, i), M = Math.ceil(Math.min(24000 / n, (B.ganz / (2 * Math.PI)) * B.drehungen * 60)), s = new Float64Array(M + 1); let [x, y] = B.ort(0);
    for (let e = 1; e <= M; e++) { const [X, Y] = B.ort((e / M) * B.ganz); s[e] = s[e - 1] + Math.hypot(X - x, Y - y); x = X; y = Y; } l.push({ B, M, s }); lang += s[M];
  }
  const R = q.b * k, alle = n * umlaeufe(gen), darf = Math.min(1, (0.7 * R * ZUEGE) / lang, (DECKT * Math.PI * 1e4 * k * k) / (lang * R * q.kraft)), um = darf < 1 ? Math.max(1, Math.floor(darf * alle)) : alle, d = Math.max(R * 0.4, (lang * um) / alle / ZUEGE); t *= um / alle;
  for (let i = 0; i < n; i++) {
    const bis = klemm(t * n - i, 0, 1), { B, M, s } = l[i]; if (!bis) break; const N = Math.max(3, Math.round(s[M] / d)), D = s[M] / N; let e = 1, [x, y] = B.ort(0);
    for (let j = 1; j <= N; j++) {
      const ziel = j * D; while (e < M && s[e] < ziel) e++; const w = (e - 1 + klemm((ziel - s[e - 1]) / (s[e] - s[e - 1] || 1), 0, 1)) / M; if (w > bis + 1e-9) break;
      const [X, Y] = B.ort(w * B.ganz); aus.push([1, (x + X) / 2, (y + Y) / 2, (X - x) * q.kraft, (Y - y) * q.kraft, R]); x = X; y = Y;
    }
  } return [um, alle];
}
/** Zahnräder, mit denen gerade gearbeitet wird, samt ihrem Fortschritt: Bei 'beides' wird erst gegossen, dann gezogen */
export const stufe = (op) => { const q = op[1], z = q.art === 'ziehen' || (q.art === 'beides' && q.gen.t > 0.5), g = q.art !== 'beides' ? { ...q.gen } : z ? { ...stab(q), t: q.gen.t * 2 - 1 } : { ...q.gen, t: q.gen.t * 2 }, f = loese(op), u = z ? f.umlaeufe : f.gegossen; if (u) g.t *= u[0] / u[1]; return g; };
const stab = (q) => (q.art === 'beides' ? { ...q.gen, r: q.r2, d: q.d2, lagen: 1 } : q.gen), fertige = new WeakMap();
/** Einfache Handgriffe eines Spirographen oder einer Füllung (siehe gussfuell.js). Dreht man weiter, kommen nur hinten welche dazu */
export function loese(op) {
  let o = fertige.get(op); if (o) return o; if (op[0] === 7) { fertige.set(op, (o = loeseGuss(op[1]))); return o; } const q = op[1], t = q.gen.t, zwei = q.art === 'beides'; o = [];
  if (q.art !== 'ziehen') o.gegossen = giesse(q, zwei ? Math.min(1, t * 2) : t, o);
  if (q.art !== 'giessen' && (!zwei || t > 0.5)) o.umlaeufe = ziehe(q, stab(q), zwei ? t * 2 - 1 : t, o);
  fertige.set(op, o); return o;
}
/** Kreis [x, y, Radius] um alles, was der Handgriff berühren kann */
export function radKreis(op) {
  const { m, gen } = op[1]; let r = 0; for (const o of loese(op)) r = Math.max(r, o[0] === 5 ? Math.max(Math.hypot(o[1] - m[4], o[2] - m[5]), Math.hypot(o[3] - m[4], o[4] - m[5])) + Math.abs(o[7]) + 1.7 * Math.max(o[5], o[6]) : Math.hypot(o[1] - m[4], o[2] - m[5]) + 3 * o[5]); return [m[4], m[5], r];
}
const flache = new WeakMap(), hatRad = (ops) => ops.some((o) => o[0] >= 6);
/** Handgriffe ohne Spirographen und Füllungen: jeder in seine einfachen aufgelöst. Ohne einen ist es dieselbe Liste */
export function flach(ops) {
  let f = flache.get(ops); if (f) return f; if (hatRad(ops)) { f = []; for (const o of ops) if (o[0] >= 6) for (const e of loese(o)) f.push(e); else f.push(o); flache.set(f, f); } else f = ops; flache.set(ops, f); return f;
}
/** Prüft gespeicherte Einstellungen. null: unbrauchbar */
export function reinRad(q, isHex) {
  if (!q || typeof q !== 'object' || q.gen?.kind !== 'spiro' || !Object.hasOwn(RADARTEN, q.art) || !Array.isArray(q.m) || q.m.length !== 6 || !q.m.every((v) => Number.isFinite(v) && Math.abs(v) < 1e7) || !(Math.abs(q.m[0] * q.m[3] - q.m[1] * q.m[2]) > 1e-12)) return null;
  const farben = (Array.isArray(q.farben) ? q.farben : []).filter(isHex).slice(0, 8); if (!farben.length) { if (q.art !== 'ziehen') return null; farben.push('#ffffff'); }
  const z = (k, a, b) => (Number.isFinite(q[k]) ? klemm(q[k], a, b) : RADWERK[k]); return { m: q.m.slice(), gen: cleanGen(q.gen), art: q.art, rate: z('rate', 5, 1000), leer: z('leer', 0, 1), farben, wechsel: Math.round(z('wechsel', 1, 24)), b: z('b', 0.5, 40), kraft: z('kraft', 0.05, 1), r2: Math.round(z('r2', 5, 120)), d2: z('d2', 0.05, 1.6) };
}
