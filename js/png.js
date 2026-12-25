// Schreibt PNG-Dateien fortlaufend, Zeilenband für Zeilenband. So entstehen Bilder, die größer sind als jede Zeichenfläche
// des Browsers, und im Speicher liegt immer nur ein Band: Das schon Gepackte wandert als Blob aus dem Weg.
let tafel;
/** Prüfsumme der PNG-Stücke, c: Ergebnis der Bytes davor */
export function crc32(b, c = 0) {
  tafel ||= Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; });
  c = ~c; for (let i = 0; i < b.length; i++) c = tafel[(c ^ b[i]) & 255] ^ (c >>> 8); return ~c >>> 0;
}
const zahl4 = (v) => new Uint8Array([v >>> 24, v >>> 16, v >>> 8, v]), kennung = (t) => Uint8Array.from(t, (c) => c.charCodeAt(0));
/** Ein PNG-Stück als Liste von Teilen: Länge, Kennung, Daten, Prüfsumme */
const stueck = (typ, daten) => { const t = kennung(typ); let n = 0, c = crc32(t); for (const d of daten) { n += d.length; c = crc32(d, c); } return [zahl4(n), t, ...daten, zahl4(c)]; };
export const kannPNG = () => typeof CompressionStream === 'function';

/**
 * Zeilenfilter: Je Zeile die Vorhersage, nach der am wenigsten übrig bleibt, denn das packt sich am besten. Geschätzt wird an jedem fünften Bildpunkt.
 * roh: Zeilen zu je n Bytes, davor: die Zeile darüber, p: Bytes je Bildpunkt. aus: je Zeile n + 1 Bytes
 */
export function filtere(roh, davor, n, p, aus) {
  const zeilen = roh.length / n; let vor = davor;
  for (let y = 0; y < zeilen; y++) {
    const z = roh.subarray(y * n, (y + 1) * n), o = aus.subarray(y * (n + 1), (y + 1) * (n + 1)); let gleich = true; for (let i = 0; i < n; i++) if (z[i] !== vor[i]) { gleich = false; break; }
    if (gleich) { o.fill(0); o[0] = 2; vor = z; continue; }
    let s0 = 0, s1 = 0, s2 = 0, s3 = 0, s4 = 0; const mass = (v) => { v &= 255; return v < 128 ? v : 256 - v; };
    for (let i = p; i < n; i += 5 * p) for (let e = 0; e < p; e++) { const x = z[i + e], a = z[i + e - p], b = vor[i + e], c = vor[i + e - p]; s0 += mass(x); s1 += mass(x - a); s2 += mass(x - b); s3 += mass(x - ((a + b) >> 1)); s4 += mass(x - paeth(a, b, c)); }
    const m = Math.min(s1, s2, s3, s4, s0), art = m === s2 ? 2 : m === s1 ? 1 : m === s4 ? 4 : m === s3 ? 3 : 0; o[0] = art;
    if (art === 0) o.set(z, 1);
    else if (art === 1) { for (let i = 0; i < p; i++) o[i + 1] = z[i]; for (let i = p; i < n; i++) o[i + 1] = z[i] - z[i - p]; }
    else if (art === 2) for (let i = 0; i < n; i++) o[i + 1] = z[i] - vor[i];
    else if (art === 3) { for (let i = 0; i < p; i++) o[i + 1] = z[i] - (vor[i] >> 1); for (let i = p; i < n; i++) o[i + 1] = z[i] - ((z[i - p] + vor[i]) >> 1); }
    else { for (let i = 0; i < p; i++) o[i + 1] = z[i] - vor[i]; for (let i = p; i < n; i++) o[i + 1] = z[i] - paeth(z[i - p], vor[i], vor[i - p]); }
    vor = z;
  }
}
function paeth(a, b, c) { const p = b - c, q = a - c, x = p < 0 ? -p : p, y = q < 0 ? -q : q, s = p + q, z = s < 0 ? -s : s; return x <= y && x <= z ? a : y <= z ? b : c; }

const HAPPEN = 1 << 18, IDAT = 1 << 20;
export class PNGStrom {
  /** alpha: vier statt drei Bytes je Bildpunkt. dpi: Auflösung für den Druck, steht als Bildpunkte je Meter in der Datei */
  constructor(w, h, { alpha = false, dpi = 0 } = {}) {
    if (!kannPNG()) throw new Error('Dieser Browser kann keine großen Bilder schreiben. Bitte aktualisieren oder die Bildschirmgröße nehmen.');
    this.w = w; this.h = h; this.p = alpha ? 4 : 3; this.n = w * this.p; this.vor = new Uint8Array(this.n); this.zeilen = 0; this.teile = []; this.sammel = []; this.menge = 0;
    const kopf = new Uint8Array(13); kopf.set(zahl4(w)); kopf.set(zahl4(h), 4); kopf.set([8, alpha ? 6 : 2, 0, 0, 0], 8);
    this.teile.push(new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), ...stueck('IHDR', [kopf]), ...stueck('sRGB', [new Uint8Array(1)]));
    if (dpi) { const m = zahl4(Math.round(dpi / 0.0254)); this.teile.push(...stueck('pHYs', [m, m, new Uint8Array([1])])); }
    const s = new CompressionStream('deflate'), r = s.readable.getReader(); this.zu = s.writable.getWriter(); this.zu.closed.catch(() => {});
    this.fertig = (async () => { for (;;) { const { done, value } = await r.read(); if (done) break; this.sammel.push(value); this.menge += value.length; if (this.menge >= IDAT) this.#ablegen(); } if (this.menge) this.#ablegen(); })(); this.fertig.catch(() => {});
  }
  #ablegen() { this.teile.push(new Blob(stueck('IDAT', this.sammel))); this.sammel = []; this.menge = 0; }
  /** Hängt volle Zeilen an, in Happen, damit die Oberfläche dazwischen zum Zug kommt */
  async schreibe(roh, pause = async () => {}) {
    const { n } = this, viel = Math.max(1, Math.floor(HAPPEN / n));
    for (let o = 0; o < roh.length; o += viel * n) {
      const z = roh.subarray(o, Math.min(roh.length, o + viel * n)), aus = new Uint8Array(z.length + z.length / n); filtere(z, this.vor, n, this.p, aus); this.vor.set(z.subarray(z.length - n)); this.zeilen += z.length / n;
      await this.zu.write(aus); await pause();
    }
  }
  async ende() {
    if (this.zeilen !== this.h) throw new Error(`Dem Bild fehlen Zeilen: ${this.zeilen} von ${this.h}`);
    await this.zu.close(); await this.fertig; return new Blob([...this.teile, ...stueck('IEND', [])], { type: 'image/png' });
  }
  abbruch() { this.zu.abort().catch(() => {}); this.teile = []; this.sammel = []; }
}

/**
 * PNGStrom in einem eigenen Thread, wenn es geht. band(n) wartet, bis eines der beiden Bänder frei ist, und liefert Platz für n Bytes:
 * Während das eine gepackt wird, füllt sich das andere. schreibe(band) gibt es weiter, ende() liefert die Datei.
 */
export function pngSchreiber(w, h, opt, pause) {
  let t = null; if (typeof Worker === 'function') try { t = new Worker(new URL('./png-werker.js', import.meta.url), { type: 'module' }); } catch { t = null; }
  if (!kannPNG() || !t) { const s = new PNGStrom(w, h, opt); let da = null; return { band: async (n) => (da = da?.length >= n ? da : new Uint8Array(n)).subarray(0, n), schreibe: (b) => s.schreibe(b, pause), ende: () => s.ende(), abbruch: () => s.abbruch() }; }
  const frei = [null, null], warten = []; let fehler = null, blob = null; const weiter = () => { for (const f of warten.splice(0)) f(); }, bis = async (f) => { for (;;) { if (fehler) throw fehler; const v = f(); if (v !== undefined) return v; await new Promise((r) => warten.push(r)); } };
  t.onmessage = ({ data }) => { if (data.fehler) fehler = new Error(data.fehler); else if (data.blob) blob = data.blob; else frei.push(data.roh); weiter(); };
  t.onerror = (e) => { e.preventDefault?.(); fehler = new Error('Der Thread zum Schreiben des Bildes ist ausgefallen.'); weiter(); }; t.postMessage({ start: [w, h, opt] });
  return {
    band: async (n) => { const b = await bis(() => (frei.length ? frei.pop() : undefined)); return b && b.buffer.byteLength >= n ? new Uint8Array(b.buffer, 0, n) : new Uint8Array(n); },
    schreibe: async (b) => { if (fehler) throw fehler; t.postMessage({ roh: b }, [b.buffer]); },
    ende: async () => { t.postMessage({}); const b = await bis(() => blob || undefined); t.terminate(); return b; },
    abbruch: () => { t.terminate(); fehler = new Error('abgebrochen'); weiter(); },
  };
}
