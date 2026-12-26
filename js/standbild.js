// Merkt sich, wie die zuletzt gezeigte Ansicht fertig aussah. Beim nächsten Start steht sie sofort wieder da,
// während Aquarell und Acryl dahinter noch gerechnet werden. Es liegt nur auf diesem Gerät und gilt nur für genau diesen Stand.
import { VERSION } from './version.js';
import { offen } from './werk.js';
import { laeuft } from './aquarell.js';
const ORT = 'standbild', WO = './standbild';
const marke = (doc, view, cam = view.cam) => JSON.stringify([VERSION, doc.id, doc.modified, cam.x, cam.y, cam.z, view.canvas.width, view.canvas.height]);
const farbig = (doc) => doc.layers.some((l) => l.items.some((e) => e.t === 'a' || e.t === 'g' || e.b === 'aqua' || e.fu?.a === 'aqua'));
export const rechnet = () => offen('acryl') + laeuft() > 0;
let uhr = 0;
export const vergiss = () => { clearTimeout(uhr); return globalThis.caches?.delete(ORT).catch(() => {}); };
/** Kurz nach dem Speichern, sobald alles fertig gerechnet und nichts offen ist */
export function merke(app, warten = 2500, versuche = 8) {
  clearTimeout(uhr); if (!globalThis.caches) return;
  uhr = setTimeout(async () => {
    const { view, store } = app, { doc } = store; if (doc.modified !== doc.stand) return; if (!farbig(doc)) { vergiss(); return; }
    if (view.dirty || view.bald || view.live || view.hidden || view.xf || view.moving || rechnet()) { if (versuche) merke(app, 2500, versuche - 1); return; }
    try {
      const c = Object.assign(document.createElement('canvas'), { width: view.canvas.width, height: view.canvas.height }), x = c.getContext('2d'), key = marke(doc, view); for (const q of view.bilder()) x.drawImage(q, 0, 0);
      const b = await new Promise((ok) => c.toBlob(ok, 'image/png')); if (b) await (await caches.open(ORT)).put(WO, new Response(b, { headers: { 'X-Marke': encodeURIComponent(key) } }));
    } catch { /* kein Platz: dann eben ohne */ }
  }, warten);
}
/** Beim Start laden. Ergebnis: Funktion (doc, view), die es zeigt, falls es passt */
export async function hole() {
  try { const r = await (await caches.open(ORT)).match(WO); if (!r) return null; const key = decodeURIComponent(r.headers.get('X-Marke')), bild = await createImageBitmap(await r.blob()); return (doc, view) => { if (key === marke(doc, view, doc.cam)) view.steht = { bild, key, bis: performance.now() + 60000 }; else bild.close(); }; } catch { return null; }
}
/** Gilt das Standbild noch? Nur, solange nichts verändert oder verschoben ist und noch gerechnet wird */
export const gilt = (s, doc, view) => performance.now() < s.bis && s.key === marke(doc, view) && rechnet();
