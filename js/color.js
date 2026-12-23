// Farben und subtraktives Mischen nach Kubelka-Munk (vereinfacht, je RGB-Kanal).
import { clamp } from './geom.js';
export const isHex = (c) => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c);
export const hexToRgb = (h) => { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
export const rgbToHex = (r, g, b) => '#' + [r, g, b].map((v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('');
export const rgba = (hex, a) => { const [r, g, b] = hexToRgb(hex); return `rgba(${r},${g},${b},${a})`; };
export const lum = (hex) => { const [r, g, b] = hexToRgb(hex); return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255; };
const toLin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
const toS = (v) => 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
/** Absorption/Streuung K/S je Kanal */
export const toKS = (hex) => hexToRgb(hex).map((v) => { const r = clamp(toLin(v), 0.004, 0.996); return ((1 - r) ** 2) / (2 * r); });
export const ksToRgb = (ks) => ks.map((k) => toS(clamp(1 + k - Math.sqrt(k * k + 2 * k), 0, 1)));
/** Mischt Pigmente: [[hex, gewicht], …] */
export function mixPigments(list) {
  const s = [0, 0, 0]; let w = 0;
  for (const [hex, a] of list) { const k = toKS(hex); for (let c = 0; c < 3; c++) s[c] += k[c] * a; w += a; }
  return w ? rgbToHex(...ksToRgb(s.map((v) => v / w))) : '#ffffff';
}
/**
 * Farbstoffe: Name, Farbe, dann Körnung (setzt sich in Papiertälern ab), Haftung (lässt sich nicht mehr abheben),
 * Deckkraft (Streuung) und Feinheit (wandert mit Wasser und Fasern), jeweils 0–1
 */
export const PIGMENTS = [
  ['Zitronengelb', '#f7e017', 0.15, 0.45, 0.25, 0.7], ['Kadmiumgelb', '#f9a80c', 0.25, 0.25, 0.85, 0.35], ['Zinnober', '#e6401f', 0.3, 0.25, 0.8, 0.3], ['Karmin', '#b0123f', 0.05, 0.8, 0.08, 0.85],
  ['Magenta', '#c22a86', 0.05, 0.85, 0.06, 0.9], ['Ultramarin', '#2746b8', 0.9, 0.2, 0.12, 0.35], ['Coelinblau', '#1488c4', 0.8, 0.25, 0.5, 0.3], ['Preußischblau', '#0c3a5c', 0.05, 0.95, 0.06, 0.95],
  ['Viridian', '#0b7d62', 0.6, 0.25, 0.1, 0.45], ['Saftgrün', '#5b8a1d', 0.15, 0.6, 0.12, 0.7], ['Ocker', '#c9892b', 0.45, 0.35, 0.5, 0.4], ['Siena gebrannt', '#93421a', 0.55, 0.35, 0.2, 0.45],
  ['Umbra', '#54371f', 0.7, 0.4, 0.3, 0.4], ['Paynesgrau', '#303a46', 0.35, 0.7, 0.3, 0.7],
];
/**
 * Dünne Farbschicht nach Kubelka-Munk mit getrennter Absorption K und Streuung S (Schichtdicke schon eingerechnet):
 * [Farbe auf Weiß, Farbe auf Schwarz], linear 0–1. Je mehr Streuung, desto deckender.
 */
export function schicht(K, S) {
  if (K < 1e-7 && S < 1e-7) return [1, 0]; S = Math.max(S, 1e-5);
  const a = 1 + K / S, b = Math.sqrt(Math.max(1e-9, a * a - 1)), t = Math.min(30, b * S), e = Math.exp(t), sh = (e - 1 / e) / 2, ch = (e + 1 / e) / 2, n = a * sh + b * ch, R = sh / n, T = b / n;
  return [Math.min(1, R + (T * T) / (1 - R)), R];
}
const stoffe = new Map();
/** Farbstoff zu einer Farbe. Gemischte Farbtöne erben ihr Verhalten von den ähnlichsten Pigmenten. */
export function stoff(hex) {
  let o = stoffe.get(hex); if (o) return o;
  const e = [0, 0, 0, 0], c = hexToRgb(hex); let g = 0;
  for (const [, h, ...v] of PIGMENTS) { const d = hexToRgb(h).reduce((s, x, i) => s + (x - c[i]) ** 2, 0), w = d ? 1 / (d * d) : 1e12; v.forEach((x, i) => (e[i] += x * w)); g += w; }
  const [korn, haft, deck, fein] = e.map((v) => v / g), S = 0.02 + 2.2 * deck ** 2;
  // Absorption so wählen, dass eine volle Schicht auf Weiß genau die gewünschte Farbe hat
  const K = c.map((v) => { const z = clamp(toLin(v), 0.0025, 0.992); let a = 0, b = 900; for (let i = 0; i < 44; i++) { const m = (a + b) / 2; if (schicht(m, S)[0] > z) a = m; else b = m; } return (a + b) / 2; });
  if (stoffe.size > 400) stoffe.clear(); stoffe.set(hex, (o = { hex, korn, haft, deck, fein, K, S })); return o;
}
const acrylstoffe = new Map();
/** Dicke, deckende Farbe: streut stark, volle Schicht hat genau die gewünschte Farbe */
export function acrylstoff(hex) {
  let o = acrylstoffe.get(hex); if (o) return o; const S = 8;
  const K = hexToRgb(hex).map((v) => { const z = clamp(toLin(v), 0.0015, 0.998); let a = 0, b = 6000; for (let i = 0; i < 50; i++) { const m = (a + b) / 2; if (schicht(m, S)[0] > z) a = m; else b = m; } return (a + b) / 2; });
  if (acrylstoffe.size > 400) acrylstoffe.clear(); acrylstoffe.set(hex, (o = { K, S })); return o;
}
const TAB = 4096; let tab;
/** Linearer Wert 0–1 als sRGB 0–1, aus einer Tabelle */
export const kodiert = (v) => { tab ||= Float32Array.from({ length: TAB + 1 }, (_, i) => toS((i / TAB) ** 2) / 255); return tab[(Math.sqrt(clamp(v, 0, 1)) * TAB + 0.5) | 0]; };
