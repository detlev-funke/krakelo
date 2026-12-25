// Thread für Farbbilder: bekommt einen Auftrag, gibt fertige Bildpunkte zurück.
import { nassRoh } from './aquarell.js';
import { acrylRoh } from './acryl.js';
import { bereit } from './kern.js';

self.onmessage = async ({ data: { nr, art, ...d } }) => {
  await bereit;
  try {
    const g = art === 'nass' ? nassRoh(d.el, d.q) : acrylRoh(d.el, d.b, d.k, d.rand); let r; do r = g.next(); while (!r.done);
    const puffer = new Set(); const sammle = (o) => { for (const v of Object.values(o)) if (ArrayBuffer.isView(v)) puffer.add(v.buffer); else if (v && typeof v === 'object') sammle(v); }; sammle(r.value); self.postMessage({ nr, r: r.value }, [...puffer]);
  } catch (e) { self.postMessage({ nr, fehler: String(e) }); }
};
