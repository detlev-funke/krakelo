// Thread zum Schreiben großer PNG-Dateien: filtert und packt ein Zeilenband, während das nächste schon gemalt wird.
import { PNGStrom } from './png.js';
let s, folge = Promise.resolve();
self.onmessage = ({ data: { start, roh } }) => {
  folge = folge.then(async () => {
    if (start) s = new PNGStrom(...start); else if (roh) { await s.schreibe(roh); self.postMessage({ roh }, [roh.buffer]); } else self.postMessage({ blob: await s.ende() });
  }).catch((e) => self.postMessage({ fehler: String(e?.message || e) }));
};
