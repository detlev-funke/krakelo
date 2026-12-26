// Thread des Füllwerkzeugs: behält das Bild der Zeichnung, damit beim Nachregeln nur noch gesucht und nicht neu gezeichnet wird.
import { suche } from './gebiet.js';
let bild = null;
/** Bildpunkte einer fertigen ImageBitmap; so bleibt auch das Auslesen dem Hauptthread erspart */
const lies = (b) => { const c = new OffscreenCanvas(b.width, b.height), x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(b, 0, 0); const d = x.getImageData(0, 0, b.width, b.height); b.close(); return d; };
self.onmessage = ({ data: { nr, neu, papier, opt } }) => {
  try { if (neu) { bild = null; bild = { roh: neu instanceof ImageBitmap ? lies(neu) : neu, papier: null }; } self.postMessage({ nr, r: suche(bild, papier, opt) }); }
  catch (e) { self.postMessage({ nr, fehler: String(e?.message || e) }); }
};
