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
export const PIGMENTS = [
  ['Zitronengelb', '#f7e017'], ['Kadmiumgelb', '#f9a80c'], ['Zinnober', '#e6401f'], ['Karmin', '#b0123f'],
  ['Magenta', '#c22a86'], ['Ultramarin', '#2746b8'], ['Coelinblau', '#1488c4'], ['Preußischblau', '#0c3a5c'],
  ['Viridian', '#0b7d62'], ['Saftgrün', '#5b8a1d'], ['Ocker', '#c9892b'], ['Siena gebrannt', '#93421a'],
  ['Umbra', '#54371f'], ['Paynesgrau', '#303a46'],
];
