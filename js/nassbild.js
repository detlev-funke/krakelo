// Nasse Farbe in voller Bildschirmauflösung: Aus den Pigmentmengen des Rechengitters (nass.js) entsteht jeder Bildpunkt einzeln.
// Absorption und Streuung der Farbstoffe addieren sich, deshalb reichen vier Felder für beliebig viele Farben. Zwischen den Zellen
// wird weich gelesen, Kanten werden wieder scharf gezogen, das Papierkorn kommt fein dazu, und erst dann wird die Farbe gemischt.
// Die Grafikeinheit und die Rechnung in JavaScript ergeben dasselbe Bild.
import { relief } from './nass.js';
import { schicht, kodiert } from './color.js';
import { clamp } from './geom.js';

const glatt = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };
// Feines Papierkorn: Kachel des Reliefs in mehreren Größen, [Vergrößerung, Drehung, Korn, Versatz in Zellen]
const STUFEN = [[4, 0.5, 0.5, 0.34], [14, 1.3, 0.34, 0.13], [50, 2.2, 0.22, 0.05], [175, 0.9, 0.16, 0.02]];
let korn8; const korn = () => { if (korn8) return korn8; const { H, F, N } = relief(), o = new Uint8Array(N * N * 2); for (let i = 0; i < N * N; i++) { o[2 * i] = H[i] * 255 + 0.5; o[2 * i + 1] = F[i] * 255 + 0.5; } return (korn8 = { o, N }); };

/** Felder eines Gitters: A je Zelle [K rot, K grün, K blau, S], M Pigmentmenge, B Körnung 0–1 */
export const felder = (nx, ny) => ({ nx, ny, A: new Float32Array(nx * ny * 4), M: new Float32Array(nx * ny), B: new Float32Array(nx * ny), v: 0, da: -1 });
const reihe5 = (a, o, n, s, f) => { for (let i = 2 * s; i < n - 2 * s; i++) o[i] = f(f(f(a[i - 2 * s], a[i - s]), f(a[i], a[i + s])), a[i + 2 * s]); };
/**
 * Bereitet die Felder zum Lesen vor. Q: A, so geschärft, dass weiches Lesen die Zellwerte wieder trifft.
 * E je Zelle [Körnung, Lage am Rand (0 außen, 1 innen), was außen bleibt, Menge]
 */
function bereite(f) {
  if (f.da === f.v || f.klein) return f; f.da = f.v; const { nx, ny, A, B, M } = f, n = nx * ny, r = nx * 4; f.Q ||= new Float32Array(n * 4); f.E ||= new Float32Array(n * 4); f.t ||= [0, 1, 2].map(() => new Float32Array(n)); const { Q, E, t: [t, lo, hi] } = f;
  for (let i = r + 4; i < 4 * n - r - 4; i++) { const a = A[i]; Q[i] = a === 0 ? 0 : Math.max(0, a + 0.8 * (a - (4 * a + A[i - 4] + A[i + 4] + A[i - r] + A[i + r]) / 8)); }
  reihe5(M, t, n, 1, Math.min); reihe5(t, lo, n, nx, Math.min); reihe5(M, t, n, 1, Math.max); reihe5(t, hi, n, nx, Math.max);
  for (let i = 0; i < n; i++) { const m = M[i], h = hi[i], l = lo[i], j = 4 * i; let c = 0, q = 0; if (h > 1e-5) { const k = 1 - glatt(0.004, 0.04, l / h); // nur wo wirklich blankes Papier angrenzt
      c = 1 + ((m - l) / Math.max(1e-7, h - l) - 1) * k; q = Math.min(1, l / Math.max(m, 1e-7)); } E[j] = B[i]; E[j + 1] = c; E[j + 2] = q; E[j + 3] = m; }
  return f;
}
// Fertige Bilder brauchen nur noch die Lesefelder, als halbe Gleitkommazahlen
const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer), halb = (v) => { if (v < 6.2e-5) return 0; f32[0] = v > 65000 ? 65000 : v; const u = u32[0]; return ((u >> 13) & 1023) | ((((u >> 23) & 255) - 112) << 10); }, ganz = (h) => (h ? 2 ** ((h >> 10) - 15) * (1 + (h & 1023) / 1024) : 0);
export function packe(f) { if (f.klein) return; bereite(f); f.klein = [f.Q, f.E].map((a) => { const o = new Uint16Array(a.length); for (let i = 0; i < o.length; i++) if (a[i]) o[i] = halb(a[i]); return o; }); f.A = f.M = f.B = f.Q = f.E = f.t = null; }
let gelesen = null;
const lesefelder = (f) => { if (!f.klein) return [f.Q, f.E]; if (gelesen?.f !== f) gelesen = { f, l: f.klein.map((a) => Float32Array.from(a, ganz)) }; return gelesen.l; };
/** Alles, was ein Ausschnitt braucht. L: Bildpunkt -> Zelle (2×2), o: Zelle am Eckpunkt des Ausschnitts, ort: Papierpunkt der Zelle 0 */
function lage(f, L, o, zelle, ort, papier) {
  const p = 1 / Math.sqrt(Math.abs(L[0] * L[3] - L[1] * L[2])), g = [Math.floor(o[0]), Math.floor(o[1])], N = [], B = [], W = [], eins = (v) => v - Math.floor(v);
  for (const [s, w, a, e] of STUFEN) { const q = (s * zelle) / 256, c = Math.cos(w) * q, d = Math.sin(w) * q, x = g[0] + ort[0] / zelle, y = g[1] + ort[1] / zelle, da = papier ? clamp(((4.5 / s / zelle) * p - 1.5) / 2.5, 0, 1) : 0; N.push(c, d, -d, c); B.push(eins(c * x - d * y), eins(d * x + c * y)); W.push(a * da, e * da); }
  return { p, g, r: [o[0] - g[0], o[1] - g[1]], N, B, W, steil: clamp(p * 1.6, 5, 30) };
}

// ---------- Grafikeinheit ----------
const ECKEN = `#version 300 es
void main() { gl_Position = vec4(vec2((gl_VertexID & 1) * 4 - 1, (gl_VertexID & 2) * 2 - 1), 0., 1.); }`;
const BILD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
uniform sampler2D A, E, R; uniform vec4 L; uniform vec2 r, G; uniform ivec2 g; uniform float hoch, steil; uniform bool nah; uniform int art; uniform vec4 N[4]; uniform vec2 V[4]; uniform vec2 W[4]; out vec4 aus;
vec4 w4(float t) { float u = 1. - t; return vec4(u * u * u, 4. - 6. * t * t + 3. * t * t * t, 4. - 6. * u * u + 3. * u * u * u, t * t * t) / 6.; }
vec4 lies(sampler2D S, ivec2 c, vec4 x, vec4 y) {
  if (nah) { vec4 s = vec4(0.); for (int j = 0; j < 4; j++) for (int i = 0; i < 4; i++) s += texelFetch(S, clamp(c + ivec2(i - 1, j - 1), ivec2(0), ivec2(G) - 1), 0) * x[i] * y[j]; return s; }
  vec2 a = vec2(x.x + x.y, y.x + y.y), b = 1. - a, m = vec2(c) + .5, p = (m - 1. + vec2(x.y, y.y) / a) / G, q = (m + 1. + vec2(x.w, y.w) / b) / G;
  return (textureLod(S, p, 0.) * a.x + textureLod(S, vec2(q.x, p.y), 0.) * b.x) * a.y + (textureLod(S, vec2(p.x, q.y), 0.) * a.x + textureLod(S, q, 0.) * b.x) * b.y; }
float toS(float v) { v = clamp(v, 0., 1.); return v <= .0031308 ? v * 12.92 : 1.055 * pow(v, 1. / 2.4) - .055; }
void main() {
  vec2 f = vec2(gl_FragCoord.x, hoch - gl_FragCoord.y), d = r + vec2(L.x * f.x + L.z * f.y, L.y * f.x + L.w * f.y), z = vec2(0.); float k = 0.;
  for (int i = 0; i < 4; i++) { if (W[i].x <= 0.) continue; vec2 h = textureLod(R, V[i] + vec2(N[i].x * d.x + N[i].z * d.y, N[i].y * d.x + N[i].w * d.y), 0.).rg * 2. - 1.; k -= h.x * W[i].x; z += h * W[i].y; }
  d += z - .5; vec2 e = floor(d), t = d - e; ivec2 c = g + ivec2(e); if (c.x < -1 || c.y < -1 || c.x > int(G.x) || c.y > int(G.y)) { aus = vec4(0.); return; }
  vec4 x = w4(t.x), y = w4(t.y), n = lies(E, c, x, y); if (n.a < 1e-5) { aus = vec4(0.); return; }
  // Der Auslauf vor dem Rand wird zum satten Rand
  float s = smoothstep(0., 1., (n.g - .1) * steil + .5), v0 = mix(n.b, max(1., .42 / max(n.g, .05)), s); vec4 a = lies(A, c, x, y) * v0; if (art < 3) a *= max(0., 1. + k * (.12 + .6 * n.r));
  float S = max(a.a, 1e-5); vec3 w, l; for (int i = 0; i < 3; i++) { if (a[i] < 1e-7 && a.a < 1e-7) { w[i] = 1.; l[i] = 0.; continue; } float q = 1. + a[i] / S, h = sqrt(max(1e-9, q * q - 1.)), t = min(30., h * S), E = exp(t), sh = (E - 1. / E) / 2., ch = (E + 1. / E) / 2., v = q * sh + h * ch, R = sh / v, T = h / v; w[i] = toS(R + T * T / max(1e-6, 1. - R)); l[i] = toS(R); }
  if (art == 3) { float v = clamp(n.a * v0 * 14. - .15, 0., 1.); aus = vec4(w * v, v); return; } if (art == 2) { aus = vec4(l, max(l.r, max(l.g, l.b))); return; } if (art == 1) w -= l;
  float m = min(w.r, min(w.g, w.b)); aus = vec4(w - m, 1. - m); }`;
let Z;
function start() {
  if (Z !== undefined) return Z; Z = null;
  try {
    const cv = document.createElement('canvas'), g = cv.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false }); if (!g) return null;
    const p = g.createProgram(); for (const [a, q] of [[g.VERTEX_SHADER, ECKEN], [g.FRAGMENT_SHADER, BILD]]) { const s = g.createShader(a); g.shaderSource(s, q); g.compileShader(s); if (!g.getShaderParameter(s, g.COMPILE_STATUS)) throw new Error(g.getShaderInfoLog(s) || 'Shader'); g.attachShader(p, s); }
    g.linkProgram(p); if (!g.getProgramParameter(p, g.LINK_STATUS)) throw new Error(g.getProgramInfoLog(p) || 'Programm'); g.useProgram(p); g.bindVertexArray(g.createVertexArray()); g.disable(g.BLEND);
    const u = {}; for (let i = g.getProgramParameter(p, g.ACTIVE_UNIFORMS) - 1; i >= 0; i--) { const { name } = g.getActiveUniform(p, i); u[name.replace('[0]', '')] = g.getUniformLocation(p, name); }
    const tafel = (i, um) => { const t = g.createTexture(); g.activeTexture(g.TEXTURE0 + i); g.bindTexture(g.TEXTURE_2D, t); for (const k of [g.TEXTURE_MIN_FILTER, g.TEXTURE_MAG_FILTER]) g.texParameteri(g.TEXTURE_2D, k, g.LINEAR); for (const k of [g.TEXTURE_WRAP_S, g.TEXTURE_WRAP_T]) g.texParameteri(g.TEXTURE_2D, k, um ? g.REPEAT : g.CLAMP_TO_EDGE); };
    ['A', 'E', 'R'].forEach((n, i) => { tafel(i, n === 'R'); g.uniform1i(u[n], i); }); const { o, N } = korn(); g.pixelStorei(g.UNPACK_ALIGNMENT, 1); g.texImage2D(g.TEXTURE_2D, 0, g.RG8, N, N, 0, g.RG, g.UNSIGNED_BYTE, o);
    cv.addEventListener('webglcontextlost', () => { Z = undefined; }); Z = { cv, g, u, max: Math.min(4096, g.getParameter(g.MAX_TEXTURE_SIZE)), f: null, v: -1 };
  } catch (e) { Z = null; console.warn('Nasse Farbe ohne Grafikeinheit:', e.message); }
  return Z;
}
export const kannGL = (f) => !!start() && !Z.g.isContextLost() && (!f || (f.nx <= Z.max && f.ny <= Z.max));
/** Nur für Tests: Grafikeinheit abschalten oder wieder erlauben */
export const ohneGL = (aus) => { Z = aus ? null : undefined; };
const flaeche = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h }), eins = new Uint8Array(4);
/** Kleine Bilder direkt auslesen: Über drawImage kopieren manche Browser jedes Mal die ganze Zeichenfläche */
function holen(g, x, w, h) {
  const d = new Uint8Array(w * h * 4), o = x.createImageData(w, h), z = o.data; g.readPixels(0, 0, w, h, g.RGBA, g.UNSIGNED_BYTE, d);
  for (let j = 0; j < h; j++) for (let i = 0, p = j * w * 4, q = (h - 1 - j) * w * 4; i < w; i++, p += 4, q += 4) { const a = d[p + 3]; if (!a) continue; const k = 255 / a; z[q] = d[p] * k + 0.5; z[q + 1] = d[p + 1] * k + 0.5; z[q + 2] = d[p + 2] * k + 0.5; z[q + 3] = a; }
  x.putImageData(o, 0, 0);
}
const ARTEN = { cv: 0, mal: 1, licht: 2, teller: 3 };
/**
 * Bild eines Ausschnitts von w × h Punkten. L: Bildpunkt -> Zelle (2×2), o: Zelle an der linken oberen Ecke,
 * arten: gewünschte Bilder, alt: vorhandene Zeichenflächen zum Weiterverwenden. Ergebnis: {cv, mal, licht}
 */
export function schnell(f, L, o, w, h, { zelle = 1, ort = [0, 0], papier = true, arten = ['cv'], alt = {}, lesen = false }) {
  const { g, u, cv } = Z, q = lage(f, L, o, zelle, ort, papier), aus = {};
  if (Z.f !== f || Z.v !== f.v) { bereite(f); g.pixelStorei(g.UNPACK_ALIGNMENT, 4); (f.klein || [f.Q, f.E]).forEach((d, i) => { g.activeTexture(g.TEXTURE0 + i); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA16F, f.nx, f.ny, 0, g.RGBA, f.klein ? g.HALF_FLOAT : g.FLOAT, d); }); Z.f = f; Z.v = f.v; }
  if (cv.width < w || cv.height < h) { cv.width = Math.max(cv.width, w); cv.height = Math.max(cv.height, h); }
  g.viewport(0, 0, w, h); g.uniform4f(u.L, ...L); g.uniform2f(u.r, ...q.r); g.uniform2f(u.G, f.nx, f.ny); g.uniform2i(u.g, ...q.g); g.uniform1f(u.hoch, h); g.uniform1f(u.steil, q.steil); g.uniform1i(u.nah, +(q.p > 14)); g.uniform4fv(u.N, q.N); g.uniform2fv(u.V, q.B); g.uniform2fv(u.W, q.W);
  for (const n of arten) { g.uniform1i(u.art, ARTEN[n]); g.drawArrays(g.TRIANGLES, 0, 3); const c = (aus[n] = alt[n] || flaeche(w, h)); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } const x = c.getContext('2d'); if (lesen) { holen(g, x, w, h); continue; } x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = 'copy'; x.drawImage(cv, 0, cv.height - h, w, h, 0, 0, w, h); x.globalCompositeOperation = 'source-over'; }
  if (!lesen) g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, eins); return aus; // auf die Grafikeinheit warten, sonst staut sich Arbeit an
}

// ---------- Dasselbe ohne Grafikeinheit ----------
const w4 = (t, o) => { const u = 1 - t; o[0] = (u * u * u) / 6; o[1] = (4 - 6 * t * t + 3 * t * t * t) / 6; o[2] = (4 - 6 * u * u + 3 * u * u * u) / 6; o[3] = (t * t * t) / 6; };
/** Wie schnell(), aber zeilenweise in Happen */
export function* langsam(f, L, o, w, h, { zelle = 1, ort = [0, 0], papier = true, arten = ['cv'] }) {
  bereite(f); const { nx, ny } = f, [Q, E] = lesefelder(f), q = lage(f, L, o, zelle, ort, papier), { o: R, N } = korn(), M = N - 1, bilder = arten.map((n) => [ARTEN[n], new ImageData(w, h)]), X = new Float64Array(4), Y = new Float64Array(4), a = new Float64Array(4), e4 = new Float64Array(4), W = [0, 0, 0], l = [0, 0, 0];
  for (let y = 0; y < h; y++) {
    if (y % 8 === 0) yield;
    for (let x = 0; x < w; x++) {
      let dx = q.r[0] + L[0] * (x + 0.5) + L[2] * (y + 0.5), dy = q.r[1] + L[1] * (x + 0.5) + L[3] * (y + 0.5), k = 0;
      const x0 = Math.floor(dx) + q.g[0], y0 = Math.floor(dy) + q.g[1]; if (x0 < -1 || y0 < -1 || x0 > nx || y0 > ny) continue; const P = clamp(y0, 2, ny - 3) * nx + clamp(x0, 2, nx - 3); let leer = true; for (let j = -2; j <= 2 && leer; j++) for (let i = -2; i <= 2; i++) if (E[(P + j * nx + i) * 4 + 3] > 0) { leer = false; break; } if (leer) continue;
      let zx = 0, zy = 0;
      for (let i = 0; i < 4; i++) {
        if (q.W[2 * i] <= 0) continue; const s = (q.B[2 * i] + q.N[4 * i] * dx + q.N[4 * i + 2] * dy) * N - 0.5, t = (q.B[2 * i + 1] + q.N[4 * i + 1] * dx + q.N[4 * i + 3] * dy) * N - 0.5, I = Math.floor(s), J = Math.floor(t), c = s - I, d = t - J, j0 = (J & M) * N, j1 = ((J + 1) & M) * N, i0 = I & M, i1 = (I + 1) & M;
        const n = (e) => (((R[2 * (j0 + i0) + e] * (1 - c) + R[2 * (j0 + i1) + e] * c) * (1 - d) + (R[2 * (j1 + i0) + e] * (1 - c) + R[2 * (j1 + i1) + e] * c) * d) / 255) * 2 - 1, H = n(0); k -= H * q.W[2 * i]; zx += H * q.W[2 * i + 1]; zy += n(1) * q.W[2 * i + 1];
      }
      dx += zx - 0.5; dy += zy - 0.5; const ex = Math.floor(dx), ey = Math.floor(dy), cx = q.g[0] + ex, cy = q.g[1] + ey; if (cx < -1 || cy < -1 || cx > nx || cy > ny) continue;
      w4(dx - ex, X); w4(dy - ey, Y); a.fill(0); e4.fill(0);
      for (let j = 0; j < 4; j++) { const z = clamp(cy + j - 1, 0, ny - 1) * nx; for (let i = 0; i < 4; i++) { const p = (z + clamp(cx + i - 1, 0, nx - 1)) * 4, v = X[i] * Y[j]; for (let c = 0; c < 4; c++) { a[c] += Q[p + c] * v; e4[c] += E[p + c] * v; } } }
      if (e4[3] < 1e-5) continue; const s = glatt(0, 1, (e4[1] - 0.1) * q.steil + 0.5), innen = e4[2] + (Math.max(1, 0.42 / Math.max(e4[1], 0.05)) - e4[2]) * s, S = innen * (arten[0] === 'teller' ? 1 : Math.max(0, 1 + k * (0.12 + 0.6 * e4[0]))); for (let c = 0; c < 4; c++) a[c] *= S;
      for (let c = 0; c < 3; c++) { const [v, s] = schicht(a[c], a[3]); W[c] = kodiert(v); l[c] = kodiert(s); }
      const p = (y * w + x) * 4;
      for (const [art, { data: d }] of bilder) {
        if (art === 3) { for (let c = 0; c < 3; c++) d[p + c] = 255 * W[c]; d[p + 3] = 255 * clamp(e4[3] * innen * 14 - 0.15, 0, 1); continue; }
        if (art === 2) { const m = Math.max(l[0], l[1], l[2]); if (m > 0) for (let c = 0; c < 3; c++) d[p + c] = (255 * l[c]) / m; d[p + 3] = 255 * m; continue; }
        const r = art ? [W[0] - l[0], W[1] - l[1], W[2] - l[2]] : W, m = Math.min(r[0], r[1], r[2]), e = 1 - m; if (e > 0) for (let c = 0; c < 3; c++) d[p + c] = (255 * (r[c] - m)) / e; d[p + 3] = 255 * e;
      }
    }
  }
  const aus = {}; bilder.forEach(([, d], i) => { (aus[arten[i]] = flaeche(w, h)).getContext('2d').putImageData(d, 0, 0); }); return aus;
}
