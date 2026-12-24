// Acryl auf der Grafikeinheit: dieselbe Rückverfolgung wie in acryl.js, aber in voller Geräteauflösung und geglättet.
// Zeigt den Guss, solange ein Handgriff läuft und bis das genaue Bild fertig ist. Ohne WebGL 2 rechnet acryl.js selbst.
const STUECK = 24; // Handgriffe je Durchgang
const KOPF = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;`;
const ECKEN = `${KOPF}
void main() { gl_Position = vec4(vec2((gl_VertexID & 1) * 4 - 1, (gl_VertexID & 2) * 2 - 1), 0., 1.); }`;
// b: Ecke und Bildpunkte je Einheit, o/f: Handgriffe und Farben, rückwärts sortiert
const SPUR = `
uniform vec3 b; uniform int n; uniform vec3 o[${STUECK * 2}]; uniform vec3 f[${STUECK}];
/** -1: davor schon da, -2: Loch, sonst Nummer des Kleckses */
int zurueck(inout vec2 p) {
  for (int i = 0; i < n; i++) {
    vec3 A = o[i * 2], B = o[i * 2 + 1]; int art = int(A.x); vec2 a = p - A.yz; float q;
    if (art == 0) { float d = dot(a, a), r = B.x * B.x; if (d < r) return i; p = A.yz + a * sqrt(1. - r / d); }
    else if (art == 1) { q = dot(a, a) / (B.z * B.z); if (q > 9.) continue; float c = 2. * (B.x * a.y - B.y * a.x) / (B.z * B.z); p -= exp(-q) * vec2(B.x - a.y * c, B.y + a.x * c); }
    else if (art == 2) { q = dot(a, a) / (B.x * B.x); if (q > 12.) continue; float w = -B.y * exp(-q), c = cos(w), s = sin(w); p = A.yz + vec2(a.x * c - a.y * s, a.x * s + a.y * c); }
    else if (art == 4) { if (dot(a, a) < B.x * B.x) return -2; }
    else { float l = max(length(B.xy), 1e-9); q = (a.x * B.y - a.y * B.x) / l / B.z; if (abs(q) < 1.) p -= B.xy * (1. - q * q); }
  }
  return -1;
}`;
const PROBEN = 'const vec2 J[4] = vec2[4](vec2(.375, .125), vec2(.875, .375), vec2(.125, .625), vec2(.625, .875));';
const TEILE = {
  // Aus dem Zwischenstand verzerrt, vier Proben je Bildpunkt
  zug: `${KOPF}${SPUR}
uniform sampler2D S; uniform vec4 s; uniform float h; out vec4 aus; ${PROBEN}
void main() { vec4 c = vec4(0.); for (int j = 0; j < 4; j++) { vec2 g = floor(gl_FragCoord.xy) + J[j], p = b.xy + g / b.z; int i = zurueck(p);
  if (i >= 0) c += vec4(f[i], 1.); else if (i == -1 && s.z > 0.) { vec2 u = (p - s.xy) * s.z / vec2(textureSize(S, 0)); if (u.x > 0. && u.y > 0. && u.x < 1. && u.y < 1.) c += textureLod(S, u, 0.); } }
  aus = c / 4.; }`,
  // Genau: Orte statt Farben weiterreichen, z = 0 unterwegs, 1 angekommen
  ort: `${KOPF}${SPUR}
uniform sampler2D S; uniform vec2 j; uniform bool erst; layout(location = 0) out vec4 ort; layout(location = 1) out vec4 aus;
void main() { vec4 v = erst ? vec4(b.xy + (floor(gl_FragCoord.xy) + j) / b.z, 0., 0.) : texelFetch(S, ivec2(gl_FragCoord.xy), 0); aus = vec4(0.); if (v.z > 0.) { ort = v; return; }
  vec2 p = v.xy; int i = zurueck(p); if (i >= 0) aus = vec4(f[i], 1.) * .25; ort = vec4(p, i == -1 ? 0. : 1., 0.); }`,
  // Enge Spalte zulaufen lassen wie freiraum() in acryl.js: erst Platz für einen Papierkreis suchen, dann von dort aus weiten
  platz: `${KOPF}
uniform sampler2D S; uniform float R; uniform bool um; uniform vec2 gr; out vec4 aus;
void main() { float m = 0.; int q = int(ceil(R));
  for (int y = -q; y <= q; y++) for (int x = -q; x <= q; x++) { vec2 d = vec2(x, y); float w = clamp(R + .5 - length(d), 0., 1.); if (w <= 0.) continue;
    vec2 v = (gl_FragCoord.xy + d) / gr; bool aussen = v.x < 0. || v.y < 0. || v.x > 1. || v.y > 1.; vec4 c = textureLod(S, v, 0.); m = max(m, w * (um ? (aussen ? 1. : c.r) : (aussen ? 0. : c.a))); }
  aus = vec4(um ? m : 1. - m); }`,
  zu: `${KOPF}
uniform sampler2D S, P; uniform float R; out vec4 aus;
void main() { vec2 t = 1. / vec2(textureSize(S, 0)), u = gl_FragCoord.xy * t; vec4 c = textureLod(S, u, 0.); float z = smoothstep(.35, .75, 1. - textureLod(P, u, 0.).r);
  if (z > 0. && c.a < .999) { vec4 m = c * 4.; for (int k = 1; k <= 6; k++) { float r = R * 1.3 * float(k) / 6.; for (int i = 0; i < 12; i++) { float w = (float(i) + .5 * float(k & 1)) * .5235988; m += textureLod(S, u + r * vec2(cos(w), sin(w)) * t, 0.) / pow(max(r, 1.), 3.); } } if (m.a > .001) c += (1. - c.a) * z * vec4(m.rgb / m.a, 1.); }
  aus = c; }`,
  bild: `${KOPF}
uniform sampler2D S; out vec4 aus; void main() { ivec2 g = textureSize(S, 0); aus = texelFetch(S, ivec2(gl_FragCoord.x, float(g.y) - gl_FragCoord.y), 0); }`,
};
let G, tempo = 0, pixel = 0; // G null: geht hier nicht. tempo: Bildpunkte mal Handgriffe je Millisekunde, pixel: so viele je Bild laufen flüssig
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), eins = new Uint8Array(4), warte = () => G.g.readPixels(0, 0, 1, 1, G.g.RGBA, G.g.UNSIGNED_BYTE, eins);
function start() {
  if (G !== undefined) return G; G = null;
  try {
    const cv = document.createElement('canvas'), g = cv.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false }); if (!g) return null;
    const bau = (art, q) => { const s = g.createShader(art); g.shaderSource(s, q); g.compileShader(s); if (!g.getShaderParameter(s, g.COMPILE_STATUS)) throw new Error(g.getShaderInfoLog(s) || 'Shader'); return s; }, ecken = bau(g.VERTEX_SHADER, ECKEN), prog = {};
    for (const [k, q] of Object.entries(TEILE)) { const p = g.createProgram(); g.attachShader(p, ecken); g.attachShader(p, bau(g.FRAGMENT_SHADER, q)); g.linkProgram(p); if (!g.getProgramParameter(p, g.LINK_STATUS)) throw new Error(g.getProgramInfoLog(p) || 'Programm'); const u = {}; for (let i = g.getProgramParameter(p, g.ACTIVE_UNIFORMS) - 1; i >= 0; i--) { const { name } = g.getActiveUniform(p, i); u[name.replace('[0]', '')] = g.getUniformLocation(p, name); } prog[k] = { p, u }; }
    cv.addEventListener('webglcontextlost', () => { G = undefined; }); g.bindVertexArray(g.createVertexArray()); g.disable(g.BLEND);
    G = { cv, g, prog, fb: g.createFramebuffer(), weit: !!g.getExtension('EXT_color_buffer_float'), max: Math.min(4096, g.getParameter(g.MAX_TEXTURE_SIZE)) };
    // Wie schnell ist das Gerät? Ein kleiner Probelauf, beim ersten Mal wird noch übersetzt
    const ops = Array.from({ length: STUECK }, (_, i) => [2, i * 9, i * 7, 200, 0.1]), A = tafel(256, 256), werte = { b: [0, 0, 1], s: [0, 0, 0, 0], ...stueck(ops, 0, STUECK, null, 0, 0) }; let t = 0;
    for (let i = 0; i < 3; i++) { t = performance.now(); gang('zug', [A], 256, 256, { S: null }, werte); warte(); t = performance.now() - t; } weg(A); tempo = (65536 * STUECK) / Math.max(0.3, t); pixel = clamp((16 * tempo) / STUECK, 1.2e5, 4e6);
  } catch (e) { G = null; console.warn('Acryl ohne Grafikeinheit:', e.message); }
  return G;
}
export const kannGL = () => !!start() && !G.g.isContextLost();
/** Größte Auflösung, die ein Ausschnitt mit w × h Einheiten bekommt */
export const feinGL = (w, h, k) => Math.min(k, (start()?.max || 1) / Math.max(w, h) * 0.99, Math.sqrt((start() ? pixel : 1) / (w * h)));
function tafel(w, h, daten, weit = false) {
  const { g } = G, t = g.createTexture(); g.bindTexture(g.TEXTURE_2D, t); const F = weit ? g.NEAREST : g.LINEAR; for (const [k, v] of [[g.TEXTURE_MIN_FILTER, F], [g.TEXTURE_MAG_FILTER, F], [g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE]]) g.texParameteri(g.TEXTURE_2D, k, v);
  if (daten) { g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA8, g.RGBA, g.UNSIGNED_BYTE, daten); } else g.texStorage2D(g.TEXTURE_2D, 1, weit ? g.RGBA32F : g.RGBA8, w, h); return { t, w, h };
}
const weg = (...l) => { for (const t of l) if (t) G.g.deleteTexture(t.t); };
/** Ein Durchgang: Programm, Ziele (null = Bild), Tafeln, Werte */
function gang(name, ziele, w, h, tafeln, werte) {
  const { g, prog, fb } = G, { p, u } = prog[name]; g.useProgram(p); g.bindFramebuffer(g.FRAMEBUFFER, ziele ? fb : null);
  if (ziele) { for (let i = 0; i < 2; i++) g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0 + i, g.TEXTURE_2D, ziele[i]?.t || null, 0); g.drawBuffers(ziele.map((_, i) => g.COLOR_ATTACHMENT0 + i)); }
  g.viewport(0, 0, w, h); Object.entries(tafeln).forEach(([k, t], i) => { g.activeTexture(g.TEXTURE0 + i); g.bindTexture(g.TEXTURE_2D, t?.t || null); if (u[k]) g.uniform1i(u[k], i); }); g.activeTexture(g.TEXTURE0);
  for (const [k, v] of Object.entries(werte)) { if (!u[k]) continue; if (k === 'n' || typeof v === 'boolean') g.uniform1i(u[k], +v); else if (k === 'o' || k === 'f') g.uniform3fv(u[k], v); else if (typeof v === 'number') g.uniform1f(u[k], v); else g[`uniform${v.length}f`](u[k], ...v); }
  g.drawArrays(g.TRIANGLES, 0, 3);
}
/** Handgriffe ab … bis als Zahlen für die Grafikeinheit, der letzte zuerst. mx, my: neue Mitte, damit die Zahlen klein bleiben */
function stueck(ops, ab, bis, farbe, mx, my) {
  const o = new Float32Array(STUECK * 6), f = new Float32Array(STUECK * 3); let i = 0;
  for (let e = bis - 1; e >= ab; e--, i++) { const p = ops[e], q = i * 6; if (p[0] === 3) o.set([3, p[3] - mx, p[4] - my, p[1], p[2], p[5]], q); else o.set([p[0], p[1] - mx, p[2] - my, p[3], p[0] === 1 || p[0] === 2 ? p[4] : 0, p[5] || 0], q); if (p[0] === 0) f.set(farbe(p[4]), i * 3); }
  return { n: i, o, f };
}
/** Lässt enge Spalte in A zulaufen und legt das Ergebnis nach ziel */
function schliesse(A, ziel, w, h, k, spalt) {
  const { g } = G, kb = Math.min(k, 3 / spalt), R = Math.max(1.5, spalt * kb), W = Math.max(1, Math.round((w * kb) / k)), H = Math.max(1, Math.round((h * kb) / k)), p = tafel(W, H), q = tafel(W, H);
  gang('platz', [p], W, H, { S: A }, { R, um: false, gr: [W, H] }); gang('platz', [q], W, H, { S: p }, { R: R + 1, um: true, gr: [W, H] }); gang('zu', [ziel], w, h, { S: A, P: q }, { R: (R * k) / kb }); weg(p, q); g.bindTexture(g.TEXTURE_2D, null);
}
function zeige(t, c = document.createElement('canvas')) {
  const { cv } = G; if (cv.width < t.w || cv.height < t.h) { cv.width = Math.max(cv.width, t.w); cv.height = Math.max(cv.height, t.h); } if (c.width !== t.w || c.height !== t.h) { c.width = t.w; c.height = t.h; }
  gang('bild', null, t.w, t.h, { S: t }, {}); warte(); const x = c.getContext('2d'); x.globalCompositeOperation = 'copy'; x.drawImage(cv, 0, cv.height - t.h, t.w, t.h, 0, 0, t.w, t.h); x.globalCompositeOperation = 'source-over'; return c;
}
const masse = (b, k) => [Math.max(1, Math.ceil((b[2] - b[0]) * k)), Math.max(1, Math.ceil((b[3] - b[1]) * k))];

/** Laufender Handgriff: hält den Zwischenstand auf der Grafikeinheit */
export class Zug {
  /** bild: { cv, x, y, k } oder null, farbe: Hexwert -> [r, g, b] 0–1 */
  constructor(bild, farbe, spalt) { this.G = G; this.farbe = farbe; this.spalt = spalt; this.S = bild && { ...tafel(bild.cv.width, bild.cv.height, bild.cv), x: bild.x, y: bild.y, k: bild.k }; }
  /** Nach einem Verlust der Grafikeinheit sind die Tafeln weg */
  get gilt() { return this.G === G; }
  #rechne(ops, ab, bis, b, k) {
    const [w, h] = masse(b, k), S = this.S, A = tafel(w, h), Z = tafel(w, h), mx = (b[0] + b[2]) / 2, my = (b[1] + b[3]) / 2;
    gang('zug', [A], w, h, { S }, { b: [b[0] - mx, b[1] - my, k], s: S ? [S.x - mx, S.y - my, S.k, 0] : [0, 0, 0, 0], ...stueck(ops, ab, bis, this.farbe, mx, my) }); schliesse(A, Z, w, h, k, this.spalt); weg(A); return { ...Z, x: b[0], y: b[1], k };
  }
  /** Schreibt die Handgriffe ab … bis im Zwischenstand fest. rand(i): Ausschnitt nach i Handgriffen */
  fest(ops, ab, bis, rand, k) { while (ab < bis) { const e = Math.min(bis, ab + STUECK), n = this.#rechne(ops, ab, e, rand(e), k); weg(this.S); this.S = n; ab = e; } }
  bild(ops, ab, b, k) { const zeit = performance.now(), t = this.#rechne(ops, ab, ops.length, b, k), cv = (this.cv = zeige(t, this.cv)); weg(t); pixel = clamp(pixel * clamp(16 / Math.max(1, performance.now() - zeit), 0.7, 1.15), 1.2e5, 4e6); return { cv, x: b[0], y: b[1], k }; }
  ende() { if (this.gilt && G) weg(this.S); this.S = null; }
}
/** Ganzer Guss im Ausschnitt b, ohne Umweg über Zwischenbilder. null, wenn es nicht geht oder zu lange dauert */
export function genauGL(ops, b, k, farbe, spalt, zeit = 250) {
  if (!kannGL() || !G.weit) return null; const [w, h] = masse(b, k); if (w > G.max || h > G.max || w * h > 5e6 || (w * h * (ops.length + 20)) / tempo > zeit || Math.max(Math.abs(b[2] - b[0]), 1) * 1e-6 * k > 0.2) return null;
  const { g } = G, mx = (b[0] + b[2]) / 2, my = (b[1] + b[3]) / 2, A = tafel(w, h), Z = tafel(w, h), J = [[0.375, 0.125], [0.875, 0.375], [0.125, 0.625], [0.625, 0.875]], teile = []; let P = tafel(w, h, null, true), Q = tafel(w, h, null, true);
  for (let e = ops.length; e > 0; e -= STUECK) teile.push(stueck(ops, Math.max(0, e - STUECK), e, farbe, mx, my));
  // Farben aufsummieren, Orte überschreiben: Nur das zweite Ziel wird gemischt, deshalb je Durchgang zwei Schritte
  g.bindFramebuffer(g.FRAMEBUFFER, G.fb); g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, A.t, 0); g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT1, g.TEXTURE_2D, null, 0); g.drawBuffers([g.COLOR_ATTACHMENT0]); g.clearColor(0, 0, 0, 0); g.clear(g.COLOR_BUFFER_BIT);
  for (const j of J) teile.forEach((t, i) => {
    const werte = { b: [b[0] - mx, b[1] - my, k], j, erst: !i, ...t }, { g } = G; if (i < teile.length - 1) gang('ort', [Q], w, h, { S: P }, werte);
    g.enable(g.BLEND); g.blendFunc(g.ONE, g.ONE); gangFarbe(A, w, h, P, werte); g.disable(g.BLEND); [P, Q] = [Q, P];
  });
  schliesse(A, Z, w, h, k, spalt); const cv = zeige(Z); weg(A, Z, P, Q); return { cv, x: b[0], y: b[1], k };
}
function gangFarbe(A, w, h, P, werte) {
  const { g, prog, fb } = G, { p, u } = prog.ort; g.useProgram(p); g.bindFramebuffer(g.FRAMEBUFFER, fb); g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, null, 0); g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT1, g.TEXTURE_2D, A.t, 0); g.drawBuffers([g.NONE, g.COLOR_ATTACHMENT1]);
  g.viewport(0, 0, w, h); g.activeTexture(g.TEXTURE0); g.bindTexture(g.TEXTURE_2D, P.t); g.uniform1i(u.S, 0); g.uniform3f(u.b, ...werte.b); g.uniform2f(u.j, ...werte.j); g.uniform1i(u.erst, +werte.erst); g.uniform1i(u.n, werte.n); g.uniform3fv(u.o, werte.o); g.uniform3fv(u.f, werte.f); g.drawArrays(g.TRIANGLES, 0, 3);
}
/** Nur für Tests: Grafikeinheit abschalten oder wieder erlauben */
export const ohneGL = (aus) => { G = aus ? null : undefined; };
