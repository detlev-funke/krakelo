// Thread für Farbbilder: bekommt einen Auftrag, gibt fertige Bildpunkte zurück.
import { nassRoh } from './aquarell.js';
import { acrylRoh, mengRoh } from './acryl.js';
import { bereit } from './kern.js';

let lager = null; // Formen eines Gusses, siehe werk.js
self.onmessage = async ({ data: { nr, art, ...d } }) => {
  if (d.lager) { if (d.roh) lager = d.roh; else d.roh = lager; } await bereit;
  try {
    const g = art === 'nass' ? nassRoh(d.el, d.q) : art === 'mengen' ? mengRoh(d) : acrylRoh(d.el, d.b, d.k, d.rand); let r; do r = g.next(); while (!r.done);
    const puffer = new Set(); const sammle = (o) => { for (const v of Object.values(o)) if (ArrayBuffer.isView(v)) puffer.add(v.buffer); else if (v && typeof v === 'object') sammle(v); }; if (ArrayBuffer.isView(r.value)) puffer.add(r.value.buffer); else sammle(r.value); self.postMessage({ nr, r: r.value }, [...puffer]);
  } catch (e) { self.postMessage({ nr, fehler: String(e) }); }
};
