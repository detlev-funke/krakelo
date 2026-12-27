// Acryl auf der Grafikeinheit: dieselbe Rückverfolgung wie in acryl.js, für jeden Bildpunkt direkt aus den Handgriffen.
// Kanten sind dadurch in jeder Vergrößerung scharf und geglättet. Ohne WebGL 2 rechnet acryl.js selbst.
import { baue, kacheln, aufwand, wirkung } from './spur.js';
import { flach } from './radwerk.js';
const KACHEL = 1024, GANZ = 4e5; // Kacheln halten den Speicher klein. GANZ: Bildpunkte für die Übersicht über den ganzen Guss
const KOPF = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;`;
const ECKEN = `${KOPF}
void main() { gl_Position = vec4(vec2((gl_VertexID & 1) * 4 - 1, (gl_VertexID & 2) * 2 - 1), 0., 1.); }`;
// b: Ecke und Bildpunkte je Einheit, o/f: Handgriffe und Farben, der letzte zuerst
const SPUR = `
uniform vec3 b; uniform int n; uniform vec4 o[STUECK * 2]; uniform vec3 f[STUECK];
/** -1: davor schon da, -2: Loch, sonst Nummer des Kleckses oder Fadens */
int zurueck(inout vec2 p) {
  for (int i = 0; i < n; i++) {
    vec4 A = o[i * 2], C = o[i * 2 + 1]; vec3 B = vec3(A.w, C.xy); int art = int(A.x); vec2 a = p - A.yz; float q;
    if (art == 0) { float d = dot(a, a), r = B.x * B.x; if (d < r) return i; p = A.yz + a * sqrt(1. - r / d); }
    else if (art == 1) { q = dot(a, a) / (B.z * B.z); if (q > 9.) continue; float c = 2. * (B.x * a.y - B.y * a.x) / (B.z * B.z); p -= exp(-q) * vec2(B.x - a.y * c, B.y + a.x * c); }
    else if (art == 2) { q = dot(a, a) / (B.x * B.x); if (q > 12.) continue; float w = -B.y * exp(-q), c = cos(w), s = sin(w); p = A.yz + vec2(a.x * c - a.y * s, a.x * s + a.y * c); }
    else if (art == 4) { if (dot(a, a) < B.x * B.x) return -2; }
    else if (art == 5) { float l = max(length(B.xy), 1e-9), t = dot(a, B.xy) / (l * l), c = clamp(t, 0., 1.), r = mix(C.y, C.z, c), g = 4. * C.w, e = (t - c) * l, s = t == c ? g * (1. - 2. * c) / l : 0.; q = (a.y * B.x - a.x * B.y) / l - g * c * (1. - c); if (q * q + e * e < r * r * (1. + s * s)) return i; }
    else { float l = max(length(B.xy), 1e-9); q = (a.x * B.y - a.y * B.x) / l / B.z; if (abs(q) < 1.) p -= B.xy * (1. - q * q); }
  }
  return -1;
}`;
const TEILE = {
  // Orte weiterreichen. z: 0 unterwegs, < 0 leer, > 0 Farbe als Zahl. t: Ecke der Kachel, j: Lage der Probe, E: nur an Kanten
  ort: `${KOPF}${SPUR}
uniform sampler2D S, E; uniform vec2 j, t; uniform bool erst, nur; out vec4 ort;
void main() { vec4 v; if (erst) { vec2 g = floor(gl_FragCoord.xy) + t; if (nur && texelFetch(E, ivec2(g), 0).r < .5) { ort = vec4(0., 0., -1., 0.); return; } v = vec4(b.xy + (g + j) / b.z, 0., 0.); } else v = texelFetch(S, ivec2(gl_FragCoord.xy), 0);
  if (v.z != 0.) { ort = v; return; } vec2 p = v.xy; int i = zurueck(p); if (i >= 0) { vec3 c = floor(f[i] * 255. + .5); v.z = 1. + c.r + c.g * 256. + c.b * 65536.; } else if (i == -2) v.z = -1.; ort = vec4(p, v.z, 0.); }`,
  summe: `${KOPF}
uniform sampler2D S; uniform vec2 t; uniform float g; out vec4 aus;
void main() { float z = texelFetch(S, ivec2(gl_FragCoord.xy - t), 0).z - 1.; if (z < 0.) { aus = vec4(0.); return; } float l = floor(z / 65536.), m = floor((z - l * 65536.) / 256.); aus = vec4(vec3(z - l * 65536. - m * 256., m, l) / 255., 1.) * g; }`,
  // Kanten finden, auch haarfeine Schlieren, die nur alle paar Bildpunkte getroffen werden. Alles andere ist schon fertig
  kante: `${KOPF}
uniform sampler2D S; layout(location = 0) out vec4 aus; layout(location = 1) out vec4 k;
void main() { ivec2 p = ivec2(gl_FragCoord.xy), g = textureSize(S, 0) - 1; vec4 c = texelFetch(S, p, 0); float e = 0.; for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) { vec4 d = abs(texelFetch(S, clamp(p + ivec2(x, y), ivec2(0), g), 0) - c); e = max(e, max(max(d.r, d.g), max(d.b, d.a))); } bool an = e > .004; aus = an ? vec4(0.) : c; k = vec4(an ? 1. : 0.); }`,
  // Aus dem Zwischenstand S verzerrt, außerhalb davon aus der Übersicht U. Er wird scharf (Catmull-Rom) und nur einmal gelesen
  zug: `${KOPF}${SPUR}
uniform sampler2D S, U; uniform vec4 s, u; out vec4 aus; const vec2 J[4] = vec2[4](vec2(.375, .125), vec2(.875, .375), vec2(.125, .625), vec2(.625, .875));
bool drin(vec2 v) { return v.x > 0. && v.y > 0. && v.x < 1. && v.y < 1.; }
vec4 lies(vec2 p) {
  vec2 g = vec2(textureSize(S, 0)), q = (p - s.xy) * s.z; if (s.z > 0. && drin(q / g)) {
    vec2 c = floor(q - .5) + .5, t = q - c, a = t * (-.5 + t * (1. - .5 * t)), d = t * t * (-.5 + .5 * t), m = 1. - a - d, h = c + t * (.5 + t * (2. - 1.5 * t)) / m; vec2 A = (c - 1.) / g, M = h / g, D = (c + 2.) / g;
    vec4 r = textureLod(S, M, 0.) * m.x * m.y + textureLod(S, vec2(A.x, M.y), 0.) * a.x * m.y + textureLod(S, vec2(D.x, M.y), 0.) * d.x * m.y + textureLod(S, vec2(M.x, A.y), 0.) * m.x * a.y + textureLod(S, vec2(M.x, D.y), 0.) * m.x * d.y; r /= 1. - (a.x + d.x) * (a.y + d.y); r.a = clamp(r.a, 0., 1.); return vec4(clamp(r.rgb, 0., r.a), r.a); }
  vec2 v = (p - u.xy) * u.z / vec2(textureSize(U, 0)); return u.z > 0. && drin(v) ? textureLod(U, v, 0.) : vec4(0.); }
/** Schlicht gelesen, für viele Proben hintereinander */
vec4 kurz(vec2 p) { vec2 v = (p - s.xy) * s.z / vec2(textureSize(S, 0)); if (s.z > 0. && drin(v)) return textureLod(S, v, 0.); v = (p - u.xy) * u.z / vec2(textureSize(U, 0)); return u.z > 0. && drin(v) ? textureLod(U, v, 0.) : vec4(0.); }
void main() { vec2 g = floor(gl_FragCoord.xy), p = b.xy + (g + .5) / b.z; int m = zurueck(p); vec2 q[4]; int i[4]; bool alt = true; for (int j = 0; j < 4; j++) { q[j] = b.xy + (g + J[j]) / b.z; i[j] = zurueck(q[j]); alt = alt && i[j] == -1; }
  // Stark gezogene Farbe: Der Bildpunkt war vorher ein langer schmaler Streifen. Er wird der Länge nach abgelesen, sonst zerfallen feine Fäden zu Punkten
  vec2 weit = vec2(0.); int n = 1; if (alt) { vec2 d = q[1] - q[0], e = q[2] - q[0], X = 1.6 * d - .8 * e, Y = .8 * d + 1.6 * e; float a = dot(X, X), c = dot(X, Y), f = dot(Y, Y), w = .5 * atan(2. * c, a - f); weit = X * cos(w) + Y * sin(w); float l = length(weit) * max(s.z, u.z); if (l > 1.5) n = int(clamp(ceil(l * .6), 2., 24.)); }
  vec4 c = vec4(0.), e = m == -1 && n == 1 ? lies(p) : vec4(0.);
  for (int j = 0; j < 4; j++) { if (i[j] >= 0) c += vec4(f[i[j]], 1.); else if (n > 1) { vec4 r = vec4(0.); for (int t = 0; t < n; t++) r += kurz(q[j] + weit * .6 * ((float(t) + .5) / float(n) - .5)); c += r / float(n); } else if (i[j] == -1) c += m == -1 ? e : lies(q[j]); } aus = c / 4.; }`,
  // Enge Spalte zulaufen lassen wie freiraum() in acryl.js: erst Platz für einen Papierkreis suchen, dann den Abstand dorthin.
  // Der Abstand ändert sich überall gleich schnell, deshalb endet auch ein flach zulaufender Spalt mit scharfem Rand
  platz: `${KOPF}
uniform sampler2D S; uniform float R; uniform vec2 gr; out vec4 aus;
void main() { if (textureLod(S, gl_FragCoord.xy / gr, 0.).a > .999) { aus = vec4(0.); return; } float m = 0.; int q = int(ceil(R)); for (int y = -q; y <= q; y++) for (int x = -q; x <= q; x++) { vec2 d = vec2(x, y); float w = clamp(R + .5 - length(d), 0., 1.); if (w <= 0.) continue;
    vec2 v = (gl_FragCoord.xy + d) / gr; if (v.x >= 0. && v.y >= 0. && v.x <= 1. && v.y <= 1.) m = max(m, w * clamp((textureLod(S, v, 0.).a - .5) * 3. + .5, 0., 1.)); } aus = vec4(1. - m); }`,
  // Vereinzelte Punkte am Ende eines Spalts sind kein Platz: Frei bleibt nur, was ringsum weitergeht
  halt: `${KOPF}
uniform sampler2D S; uniform vec2 gr; out vec4 aus;
void main() { ivec2 p = ivec2(gl_FragCoord.xy), g = ivec2(gr) - 1; float c = texelFetch(S, p, 0).r, m = 0.; if (c > 0.) for (int y = -6; y <= 6 && m < 7.; y++) for (int x = -6; x <= 6; x++) { if (x * x + y * y > 40) continue; ivec2 q = p + ivec2(x, y); m += q.x < 0 || q.y < 0 || q.x > g.x || q.y > g.y ? 1. : texelFetch(S, q, 0).r; } aus = vec4(c * clamp((m - 6.) / (7. - 6.), 0., 1.)); }`,
  abstand: `${KOPF}
uniform sampler2D S, E; uniform float R; uniform vec2 gr; out vec4 aus;
void main() { vec2 o = gl_FragCoord.xy / gr; if (textureLod(S, o, 0.).r > .999) { aus = vec4(0.); return; } vec2 w = 3. / gr; if (min(min(textureLod(E, o + w, 0.).a, textureLod(E, o - w, 0.).a), min(textureLod(E, o + vec2(w.x, -w.y), 0.).a, textureLod(E, o + vec2(-w.x, w.y), 0.).a)) * textureLod(E, o, 0.).a > .999) { aus = vec4(1.); return; } float m = 12.; int q = int(ceil(R + 2.)); for (int y = -q; y <= q; y++) for (int x = -q; x <= q; x++) { vec2 d = vec2(x, y), v = (gl_FragCoord.xy + d) / gr; bool aussen = v.x < 0. || v.y < 0. || v.x > 1. || v.y > 1.; m = min(m, length(d) + (aussen ? 0. : (R + 4.) * (1. - textureLod(S, v, 0.).r))); } aus = vec4(m / 12.); }`,
  zu: `${KOPF}
uniform sampler2D S, P; uniform float R, A, g; out vec4 aus;
void main() { vec2 t = 1. / vec2(textureSize(S, 0)), u = gl_FragCoord.xy * t; vec4 c = texelFetch(S, ivec2(gl_FragCoord.xy), 0); vec2 e = 1. / vec2(textureSize(P, 0)); float D = 0.; for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) D += textureLod(P, u + vec2(x, y) * e * .8, 0.).r * float((3 - abs(x)) * (3 - abs(y))) / 81.;
  float z = clamp((D * 12. - A) * g + .5, 0., 1.);
  if (z > 0. && c.a < .999) { vec4 m = c * 4.; for (int k = 1; k <= 8; k++) { float r = R * 1.3 * float(k) / 8.; for (int i = 0; i < 16; i++) { float w = (float(i) + .5 * float(k & 1)) * .3926991; m += textureLod(S, u + r * vec2(cos(w), sin(w)) * t, 0.) / pow(max(r, 1.), 6.); } } if (m.a > 1e-5) c += (1. - c.a) * z * vec4(m.rgb / m.a, 1.); }
  aus = c; }`,
  weich: `${KOPF}
uniform sampler2D S; uniform vec2 r; uniform bool um; uniform vec2 gr; out vec4 aus;
void main() { float m = 0., g = 0.; for (int i = -7; i <= 7; i++) { float w = exp(-float(i * i) / 11.); vec2 v = (gl_FragCoord.xy + float(i) * r) / gr; vec4 c = textureLod(S, v, 0.); m += w * (v.x < 0. || v.y < 0. || v.x > 1. || v.y > 1. ? 0. : um ? c.r : c.a); g += w; } aus = vec4(m / g); }`,
  // Wulst am Rand: Licht kommt von links oben
  bild: `${KOPF}
uniform sampler2D S, H; uniform float g; out vec4 aus;
void main() { ivec2 G = textureSize(S, 0); vec2 p = vec2(gl_FragCoord.x, float(G.y) - gl_FragCoord.y); vec4 c = texelFetch(S, ivec2(p), 0); if (g > 0. && c.a > 0.) { vec2 u = p / vec2(G), t = 1. / vec2(textureSize(H, 0)); float l = clamp((textureLod(H, u + t, 0.).r - textureLod(H, u - t, 0.).r) * g, -.3, .3); vec3 v = c.rgb / c.a; c.rgb = (l > 0. ? v + (1. - v) * l : v * (1. + l)) * c.a; } aus = c; }`,
};
let G, faktor = 1, tempo = 0, pixel = 4e6, STUECK = 48; // G null: geht hier nicht. tempo: Bildpunkte mal Handgriffe je Millisekunde, pixel: so viele je Bild laufen flüssig
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), eins = new Uint8Array(4), warte = () => { const { g, eck } = G; g.bindFramebuffer(g.FRAMEBUFFER, G.fb); g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, eck.t, 0); g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT1, g.TEXTURE_2D, null, 0); g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, eins); };
const durch = (it) => { let r; do r = it.next(); while (!r.done); return r.value; };
function start() {
  if (G !== undefined) return G; G = null;
  try {
    const cv = document.createElement('canvas'), g = cv.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false }); if (!g) return null;
    STUECK = g.getParameter(g.MAX_FRAGMENT_UNIFORM_VECTORS) >= 176 ? 48 : 24;
    const bau = (art, q) => { const s = g.createShader(art); g.shaderSource(s, q.replaceAll('STUECK', STUECK)); g.compileShader(s); if (!g.getShaderParameter(s, g.COMPILE_STATUS)) throw new Error(g.getShaderInfoLog(s) || 'Shader'); return s; }, ecken = bau(g.VERTEX_SHADER, ECKEN), prog = {};
    for (const [k, q] of Object.entries(TEILE)) { const p = g.createProgram(); g.attachShader(p, ecken); g.attachShader(p, bau(g.FRAGMENT_SHADER, q)); g.linkProgram(p); if (!g.getProgramParameter(p, g.LINK_STATUS)) throw new Error(g.getProgramInfoLog(p) || 'Programm'); const u = {}; for (let i = g.getProgramParameter(p, g.ACTIVE_UNIFORMS) - 1; i >= 0; i--) { const { name } = g.getActiveUniform(p, i); u[name.replace('[0]', '')] = g.getUniformLocation(p, name); } prog[k] = { p, u }; }
    cv.addEventListener('webglcontextlost', () => { G = undefined; }); g.bindVertexArray(g.createVertexArray()); g.disable(g.BLEND);
    G = { cv, g, prog, fb: g.createFramebuffer(), weit: !!g.getExtension('EXT_color_buffer_float'), max: Math.min(4096, g.getParameter(g.MAX_TEXTURE_SIZE)), frisch: null }; G.eck = tafel(1, 1);
    // Wie schnell ist das Gerät? Ein kleiner Probelauf, beim ersten Mal wird noch übersetzt
    const ops = Array.from({ length: STUECK }, (_, i) => [2, i * 9, i * 7, 200, 0.1]), n = 384, A = tafel(n, n, null, G.weit), werte = { b: [0, 0, 1], j: [0.5, 0.5], t: [0, 0], erst: true, nur: false, s: [0, 0, 0, 0], u: [0, 0, 0, 0], ...stueck(ops, reihe(0, STUECK), null, 0, 0) }; let t = 0;
    for (let i = 0; i < 3; i++) { t = performance.now(); gang(G.weit ? 'ort' : 'zug', [A], n, n, {}, werte); warte(); t = performance.now() - t; } weg(A); tempo = (n * n * STUECK) / Math.max(0.2, t); pixel = clamp(tempo, 1.2e5, 4e6); faktor = tempo < 1e6 ? 4 : 1;
  } catch (e) { G = null; console.warn('Acryl ohne Grafikeinheit:', e.message); }
  return G;
}
export const kannGL = () => !!start() && !G.g.isContextLost();
/** Kann die Grafikeinheit den Ausschnitt genau rechnen (Speicher, Rechengenauigkeit)? Dann die geschätzte Dauer in ms, sonst Infinity */
export function dauerGL(b, k, ops, n = flach(ops).length) {
  if (!kannGL() || !G.weit) return Infinity; const [w, h] = masse(b, k); if (w > G.max || h > G.max || w * h > 6e6 || Math.max(1000, ...b.map(Math.abs)) * k * 6e-8 * Math.sqrt(n + 1) > 0.15) return Infinity;
  return (w * h * (aufwand(ops, n, b) * 1.6 + 40)) / tempo * faktor;
}
function tafel(w, h, daten, weit = false) {
  const { g } = G, t = g.createTexture(); g.activeTexture(g.TEXTURE0); g.bindTexture(g.TEXTURE_2D, t); const F = weit ? g.NEAREST : g.LINEAR; for (const [k, v] of [[g.TEXTURE_MIN_FILTER, F], [g.TEXTURE_MAG_FILTER, F], [g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE]]) g.texParameteri(g.TEXTURE_2D, k, v);
  if (daten) { g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA8, g.RGBA, g.UNSIGNED_BYTE, daten); } else g.texStorage2D(g.TEXTURE_2D, 1, weit ? g.RGBA32F : g.RGBA8, w, h); return { t, w, h };
}
const weg = (...l) => { if (G) for (const t of l) if (t) G.g.deleteTexture(t.t); };
/** Ein Durchgang: Programm, Ziele (null = Bild), Größe, Tafeln, Werte. x, y: Ecke im Ziel, dazu: aufsummieren statt ersetzen */
function gang(name, ziele, w, h, tafeln, werte, x = 0, y = 0, dazu = false) {
  const { g, prog, fb } = G, { p, u } = prog[name]; g.useProgram(p); g.bindFramebuffer(g.FRAMEBUFFER, ziele ? fb : null);
  if (ziele) { for (let i = 0; i < 2; i++) g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0 + i, g.TEXTURE_2D, ziele[i]?.t || null, 0); g.drawBuffers(ziele.map((_, i) => g.COLOR_ATTACHMENT0 + i)); }
  g.viewport(x, y, w, h); let i = 0; for (const k of ['S', 'E', 'U', 'P', 'H']) { if (!u[k]) continue; g.activeTexture(g.TEXTURE0 + i); g.bindTexture(g.TEXTURE_2D, (tafeln[k] || G.eck).t); g.uniform1i(u[k], i++); } g.activeTexture(g.TEXTURE0);
  for (const [k, v] of Object.entries(werte)) { if (!u[k]) continue; if (k === 'n' || typeof v === 'boolean') g.uniform1i(u[k], +v); else if (k === 'o') g.uniform4fv(u[k], v); else if (k === 'f') g.uniform3fv(u[k], v); else if (typeof v === 'number') g.uniform1f(u[k], v); else g[`uniform${v.length}f`](u[k], ...v); }
  if (dazu) { g.enable(g.BLEND); g.blendFunc(g.ONE, g.ONE); } g.drawArrays(g.TRIANGLES, 0, 3); if (dazu) g.disable(g.BLEND);
}
const reihe = (ab, bis) => { const l = []; for (let e = bis - 1; e >= ab; e--) l.push(e); return l; };
/** Die Handgriffe aus der Liste l als Zahlen, der letzte zuerst. mx, my: neue Mitte, damit die Zahlen klein bleiben */
function stueck(ops, l, farbe, mx, my) {
  const o = new Float32Array(STUECK * 8), f = new Float32Array(STUECK * 3); let i = 0;
  for (; i < l.length; i++) { const p = ops[l[i]], q = i * 8; if (p[0] === 5) { o.set([5, p[1] - mx, p[2] - my, p[3] - p[1], p[4] - p[2], p[5], p[6], p[7]], q); f.set(farbe(p[8]), i * 3); } else if (p[0] === 3) o.set([3, p[3] - mx, p[4] - my, p[1], p[2], p[5]], q); else o.set([p[0], p[1] - mx, p[2] - my, p[3], p[0] === 1 || p[0] === 2 ? p[4] : 0, p[5] || 0], q); if (p[0] === 0) f.set(farbe(p[4]), i * 3); }
  return { n: i, o, f };
}
/** Lässt enge Spalte in A zulaufen und legt das Ergebnis nach ziel */
function schliesse(A, ziel, w, h, k, spalt, fein = 3) {
  const k0 = Math.min(k, fein / spalt), R0 = Math.max(1.5, spalt * k0), dicht = R0 < 2.5 ? 2 : 1, kb = k0 * dicht, R = R0 * dicht, // klein gezeigt doppelt so fein gesucht, sonst zerfiele das Ende eines Spalts zu Punkten
     W = Math.max(1, Math.round((w * kb) / k)), H = Math.max(1, Math.round((h * kb) / k)); let p = tafel(W, H), q = tafel(W, H);
  gang('platz', [p], W, H, { S: A }, { R, gr: [W, H] }); if (dicht > 1) { gang('halt', [q], W, H, { S: p }, { gr: [W, H] }); [p, q] = [q, p]; } gang('abstand', [q], W, H, { S: p, E: A }, { R, gr: [W, H] }); gang('zu', [ziel], w, h, { S: A, P: q }, { R: (R * k) / kb, A: R + 1.4, g: Math.max(1, k / kb) }); weg(p, q);
}
/** Tafel als Bild, mit Wulst */
function zeige(t, k, glanz = true, c = document.createElement('canvas'), teil = null) {
  const { cv } = G, kb = Math.min(k, 1.3), W = Math.max(1, Math.round((t.w * kb) / k)), H = Math.max(1, Math.round((t.h * kb) / k)); let p = null, q = null; if (glanz) { p = tafel(W, H); q = tafel(W, H); gang('weich', [p], W, H, { S: t }, { r: [1, 0], um: false, gr: [W, H] }); gang('weich', [q], W, H, { S: p }, { r: [0, 1], um: true, gr: [W, H] }); }
  if (cv.width < t.w || cv.height < t.h) { cv.width = Math.max(cv.width, t.w); cv.height = Math.max(cv.height, t.h); } if (!teil && (c.width !== t.w || c.height !== t.h)) { c.width = t.w; c.height = t.h; }
  gang('bild', null, t.w, t.h, { S: t, H: q }, { g: glanz ? kb * 0.7 : 0 }); const x = c.getContext('2d'); if (teil) { const [a, b, w, h, X, Y] = teil; x.clearRect(X, Y, w, h); x.drawImage(cv, a, cv.height - t.h + b, w, h, X, Y, w, h); weg(p, q); return c; }
  x.globalCompositeOperation = 'copy'; x.drawImage(cv, 0, cv.height - t.h, t.w, t.h, 0, 0, t.w, t.h); x.globalCompositeOperation = 'source-over'; weg(p, q); return c;
}
const masse = (b, k) => [Math.max(1, Math.ceil((b[2] - b[0]) * k - 1e-6)), Math.max(1, Math.ceil((b[3] - b[1]) * k - 1e-6))];
const PROBEN = Array.from({ length: 8 }, (_, e) => [(e + 0.5) / 8, (((e * 3) & 7) + 0.5) / 8]);
/** Rechnet die ersten n Handgriffe im Ausschnitt b genau, in Happen. Ergebnis: Tafel ohne Wulst, null nach einem Verlust der Grafikeinheit */
function* tafelAus(ops, n, b, k, farbe, spalt, takt = false) {
  const da = G, [w, h] = masse(b, k), mx = (b[0] + b[2]) / 2, my = (b[1] + b[3]) / 2, kw = Math.min(w, KACHEL), kh = Math.min(h, KACHEL), alle = [], neu = (...a) => { const t = tafel(...a); alle.push(t); return t; };
  // Jede Kachel bekommt nur die Handgriffe, die dort etwas bewirken. Leere Kacheln kosten nichts
  const teile = kacheln(baue(ops).z, n, b[0], b[1], k, [0, 0, w, h], 1.5e6, KACHEL).teile.filter((t) => t.l.length); for (const t of teile) { t.s = []; for (let e = 0; e < t.l.length; e += STUECK) t.s.push(stueck(ops, t.l.subarray(e, e + STUECK), farbe, mx, my)); }
  try {
    let P = neu(kw, kh, null, true), Q = neu(kw, kh, null, true), schuld = 0; const C = neu(w, h), A = neu(w, h), E = neu(w, h), Z = neu(w, h);
    const lauf = function* (ziel, j, nur, g) {
      for (const t of teile) {
        if (nur && t.eins) continue;
        for (let i = 0; i < t.s.length; i++) { gang('ort', [Q], t.w, t.h, { S: P, E }, { b: [b[0] - mx, b[1] - my, k], j, t: [t.x, t.y], erst: !i, nur, ...t.s[i] }); [P, Q] = [Q, P]; schuld += t.w * t.h * (t.s[i].n + 10); if (takt && schuld > tempo * 8) { schuld = 0; warte(); yield; if (G !== da) return; } }
        gang('summe', [ziel], t.w, t.h, { S: P }, { t: [t.x, t.y], g }, t.x, t.y, nur);
      }
    };
    yield* lauf(C, [0.5, 0.5], false, 1); if (G !== da) return null; gang('kante', [A, E], w, h, { S: C }, {}); for (const j of PROBEN) { yield* lauf(A, j, true, 1 / 8); if (G !== da) return null; }
    schliesse(A, Z, w, h, k, spalt, 5); alle.splice(alle.indexOf(Z), 1); return { ...Z, x: b[0], y: b[1], k, b };
  } finally { if (G === da) weg(...alle); }
}
/** Fertiges Bild eines Gusses im Ausschnitt b, in Happen. Die Tafel dazu bleibt liegen, damit der nächste Handgriff sofort weitergeht */
export function* genauGL(ops, b, k, farbe, spalt, takt, merken = true) {
  ops = flach(ops); const da = G, it = tafelAus(ops, ops.length, b, k, farbe, spalt, takt); let t, ms = 0; for (;;) { const a = performance.now(), r = it.next(); ms += performance.now() - a; if (r.done) { t = r.value; break; } yield; } if (!t || G !== da) return null;
  // Schätzung an der Wirklichkeit nachführen: Danach entscheidet sich, ob Grafikeinheit oder Threads rechnen
  if (takt) { const soll = dauerGL(b, k, ops); if (soll > 20 && soll < Infinity) faktor = clamp(faktor * Math.sqrt(Math.max(ms, 1) / soll), 0.3, 12); }
  const cv = zeige(t, k); if (merken) { weg(G.frisch); G.frisch = { ...t, ops }; } else weg(t); return { cv, x: b[0], y: b[1], k, b };
}

const enthaelt = (a, b, t = 1e-6) => a[0] <= b[0] + t && a[1] <= b[1] + t && a[2] >= b[2] - t && a[3] >= b[3] - t;
/** Laufender Handgriff */
export class Zug {
  /** ops, fest: Handgriffe des vorhandenen Gusses, vorlage(b, k): Bild davon, falls er sich nicht schnell genug rechnen lässt */
  // matt: Es geht vom fertigen Bild aus weiter, weil Rundungen (rund.js) zu sehen sind oder der Guss zu lange rechnet
  constructor(farbe, spalt, fest, alt, vorlage) { Object.assign(this, { da: G, farbe, spalt, fest, alt, vorlage, S: null, U: null, ab: 0, glanz: true }); }
  /** Alle Programme einmal klein durchlaufen lassen: Manche Geräte übersetzen sie erst beim ersten Gebrauch */
  probelauf(ops, b) { weg(this.#genau(ops, 1, b, 1)); const t = this.#zieh(ops, 0, 1, b, 1); zeige(t, 1); weg(t); warte(); }
  /** Nach einem Verlust der Grafikeinheit sind die Tafeln weg */
  get gilt() { return this.da === G; }
  /** Bis zu dieser Breite laufen Spalte zu. Das fertige Bild hat keine mehr, neue entstehen schmal: Stark vergrößert genügt weniger */
  #enge(k) { return this.matt ? Math.min(this.spalt / 2, 40 / k) : this.spalt; }
  #zieh(ops, ab, bis, b, k, roh = false) {
    const [w, h] = masse(b, k), { S, U } = this, A = tafel(w, h), Z = tafel(w, h), mx = (b[0] + b[2]) / 2, my = (b[1] + b[3]) / 2, lage = (t) => (t ? [t.x - mx, t.y - my, t.k, 0] : [0, 0, 0, 0]);
    gang('zug', [A], w, h, { S, U }, { b: [b[0] - mx, b[1] - my, k], s: lage(S), u: lage(U), ...stueck(ops, reihe(ab, bis), this.farbe, mx, my) }); if (roh) { weg(Z); return { ...A, x: b[0], y: b[1], k, b }; } schliesse(A, Z, w, h, k, this.#enge(k)); weg(A); return { ...Z, x: b[0], y: b[1], k, b };
  }
  #genau(ops, n, b, k) { return durch(tafelAus(ops, n, b, k, this.farbe, this.spalt)); }
  /** Neuer Zwischenstand nach bis Handgriffen, möglichst genau gerechnet statt aus dem vorigen verzerrt */
  #stand(ops, bis, b, K, k, voll, ku) {
    const F = G.frisch, anfang = !this.S; let S = null, U = null; const frei = this.matt ? 0 : anfang ? 150 : 40; if (dauerGL(b, K, ops, bis) < frei || this.matt || (F && !this.matt && F.ops === this.alt && F.k > K * 0.99)) k = K; // so scharf wie der Bildschirm
    if (anfang && F && !this.matt && bis === this.fest && F.ops === this.alt && F.k > k * 0.99 && enthaelt(F.b, b)) { S = F; G.frisch = null; } else if (dauerGL(b, k, ops, bis) < frei) S = this.#genau(ops, bis, b, k);
    if (dauerGL(voll, ku, ops, bis) < frei) U = this.#genau(ops, bis, voll, ku);
    if (S && U) { weg(this.S, this.U); this.S = S; this.U = U; this.ab = bis; return; } weg(S, U);
    if (anfang) { this.ab = this.fest; if (this.fest) { this.glanz = false; const lade = (b, k) => { const e = this.vorlage(b, k); return { ...tafel(e.cv.width, e.cv.height, e.cv), x: b[0], y: b[1], k: e.k, b }; }; const alt = this.vorlage.voll; this.S = lade(alt.enge, alt.k); this.U = lade(alt.b, Math.min(alt.k, Math.sqrt(GANZ / ((alt.b[2] - alt.b[0]) * (alt.b[3] - alt.b[1]))))); } }
    while (this.ab < bis) { const e = Math.min(bis, this.ab + STUECK), s = this.#zieh(ops, this.ab, e, b, k), u = this.#zieh(ops, this.ab, e, voll, ku); weg(this.S, this.U); this.S = s; this.U = u; this.ab = e; }
  }
  /**
   * Was sich seit dem letzten Bild geändert hat, in Bildpunkten: Ein Stäbchen bewegt nur Farbe in seiner Nähe.
   * Ergebnis: {innen, aussen} mit dem Rand, den Zulaufen und Wulst brauchen, oder null, wenn alles neu muss
   */
  #teil(ops, n, b) {
    const L = this.letzt; if (!L || L.S !== this.S || L.b.some((v, i) => v !== b[i])) return null; let i = Math.min(n, L.n); while (i > this.ab && ops[i - 1] !== L.ops[i - 1]) i--;
    return this.#umkreis([...L.ops.slice(i, L.n), ...ops.slice(i, n)], b, L.k);
  }
  #umkreis(liste, b, k) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const o of liste) { const w = wirkung(o); if (!w) return null; x0 = Math.min(x0, w[0] - w[2]); y0 = Math.min(y0, w[1] - w[2]); x1 = Math.max(x1, w[0] + w[2]); y1 = Math.max(y1, w[1] + w[2]); }
    const [w, h] = masse(b, k), m = this.matt ? Math.ceil(4.2 * this.#enge(k) * k) + 4 : Math.ceil(18 * Math.max(k, 1)), r = (d) => [clamp(Math.floor((x0 - b[0]) * k) - d, 0, w), clamp(Math.floor((y0 - b[1]) * k) - d, 0, h), clamp(Math.ceil((x1 - b[0]) * k) + d, 0, w), clamp(Math.ceil((y1 - b[1]) * k) + d, 0, h)], innen = x1 > x0 ? r(m) : [0, 0, 0, 0], aussen = x1 > x0 ? r(2 * m) : innen, c = Math.max(1, (k * this.#enge(k)) / 3);
    // Auf das Raster gelegt, in dem enge Spalte gesucht werden: So läuft im Teilbild dasselbe zu wie im ganzen
    if (x1 > x0) [w, h, w, h].forEach((v, i) => { const e = aussen[i], q = i < 2 ? Math.round(Math.floor(e / c) * c) : Math.round(Math.ceil(e / c) * c); aussen[i] = clamp(q, 0, v); });
    return (aussen[2] - aussen[0]) * (aussen[3] - aussen[1]) > w * h * (this.matt ? 2 : 0.6) ? null : { innen, aussen, k };
  }
  /** Handgriffe bis bis nur dort in den Zwischenstand übernehmen, wo sie wirken. Der Rest bleibt unberührt scharf. Spalte laufen erst in der Anzeige zu, sonst fräße sich das mit jedem Mal weiter */
  #nachtrag(ops, bis) {
    const { g } = G;
    while (this.ab < bis) {
      const e = Math.min(bis, this.ab + STUECK), neu = [this.S, this.U].filter(Boolean).map((S) => { const { innen, aussen: [x, y, X, Y] } = this.#umkreis(ops.slice(this.ab, e), S.b, S.k), [u, v, U, V] = innen; return U > u && V > v ? [S, innen, x, y, this.#zieh(ops, this.ab, e, [S.x + x / S.k, S.y + y / S.k, S.x + X / S.k, S.y + Y / S.k], S.k, true)] : null; });
      for (const q of neu) { if (!q) continue; const [S, [u, v, U, V], x, y, t] = q; g.bindFramebuffer(g.FRAMEBUFFER, G.fb); g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, t.t, 0); g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT1, g.TEXTURE_2D, null, 0); g.activeTexture(g.TEXTURE0); g.bindTexture(g.TEXTURE_2D, S.t); g.copyTexSubImage2D(g.TEXTURE_2D, 0, u, v, u - x, v - y, U - u, V - v); weg(t); }
      this.ab = e;
    }
  }
  /** Bild im Ausschnitt b. voll: Ausschnitt des ganzen Gusses, K: Gerätepixel je Einheit */
  bild(ops, b, voll, K) {
    const zeit = performance.now(), n = ops.length, vor = Math.max(this.fest, n - 1), w = b[2] - b[0], h = b[3] - b[1], kv = Math.min(K, (G.max / Math.max(w, h)) * 0.999, Math.sqrt(6e6 / (w * h))), schnell = !this.S && !this.matt && dauerGL(b, kv, ops, n) < 20, k = schnell ? kv : Math.min(kv, Math.sqrt(pixel / (w * h))), ku = this.ku(voll, k), nah = this.matt && ops.slice(this.S ? this.ab : this.fest, n).every((o) => wirkung(o)); let t;
    // Das fertige Bild bleibt stehen, ersetzt wird nur, was das Stäbchen bewegt: So ist auch auf langsamen Geräten alles scharf
    if (nah && !this.S) { this.#stand(ops, this.fest, b, kv, kv, voll, ku); this.cv = this.vorlage(b, kv).cv; this.letzt = { ops: ops.slice(0, this.fest), n: this.fest, b, k: kv, S: this.S }; }
    if (nah && n - this.ab > 20 && enthaelt(this.S.b, b)) this.#nachtrag(ops, vor);
    const neu = !this.S || n - this.ab > STUECK || (!this.matt && n - this.ab > 12 && dauerGL(b, k, ops, vor) < 25);
    const T = schnell || neu ? null : this.#teil(ops, n, b);
    if (T) {
      const [x, y, X, Y] = T.aussen, [u, v, U, V] = T.innen; this.letzt = { ...this.letzt, ops: ops.slice(), n }; if (U > u && V > v) { t = this.#zieh(ops, this.ab, n, [b[0] + x / T.k, b[1] + y / T.k, b[0] + X / T.k, b[1] + Y / T.k], T.k); zeige(t, T.k, this.glanz, this.cv, [u - x, v - y, U - u, V - v, u, v]); weg(t); warte(); }
      return { cv: this.cv, x: b[0], y: b[1], k: T.k, b };
    }
    if (schnell) t = this.#genau(ops, n, b, k); else { if (neu) this.#stand(ops, vor, b, kv, k, voll, ku); t = this.#zieh(ops, this.ab, n, b, k); }
    this.cv = zeige(t, k, this.glanz, this.cv); weg(t); warte(); if (!schnell && n > this.ab) pixel = clamp(pixel * clamp(28 / Math.max(1, performance.now() - zeit), 0.75, 1.6), 1.2e5, 6e6); this.letzt = schnell ? null : { ops: ops.slice(), n, b, k, S: this.S }; return { cv: this.cv, x: b[0], y: b[1], k, b };
  }
  ku(voll, k) { const w = voll[2] - voll[0], h = voll[3] - voll[1]; return Math.min(k, (G.max / Math.max(w, h)) * 0.999, Math.sqrt(GANZ / (w * h))); }
  /** Übersicht über den ganzen Guss, auch außerhalb des Sichtbaren */
  ganz(ops, voll, K) { const k = this.ku(voll, K); if (n(ops) - this.ab > STUECK) return null; const t = (!this.matt && dauerGL(voll, k, ops) < 60) || !this.S ? this.#genau(ops, ops.length, voll, k) : this.#zieh(ops, this.ab, ops.length, voll, k), cv = zeige(t, k, this.glanz); weg(t); return { cv, x: voll[0], y: voll[1], k, b: voll }; }
  ende() { if (this.gilt) weg(this.S, this.U); this.S = this.U = null; }
}
const n = (l) => l.length;
/** Nur für Tests: Grafikeinheit abschalten oder wieder erlauben, Tempo vorgeben */
export const ohneGL = (aus) => { G = aus ? null : undefined; };
export const tempoGL = (t, p) => { start(); if (t) { tempo = t; faktor = 1; } if (p) pixel = p; return [tempo, pixel]; };
