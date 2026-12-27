// Rechnet Farbbilder (Aquarell, Acryl) neben der Bedienung her: in eigenen Threads, sonst in kurzen Happen dazwischen.
// Gerechnet wird nur, was gerade zu sehen ist. Aufträge, die im letzten vollständigen Bild niemand mehr wollte, entfallen.
const liste = new Map(), zahl = {};
// Fortschritt über alles, was seit der letzten Ruhepause bestellt wurde, nach geschätzter Dauer gewichtet
const stand = { soll: 0, ist: 0, ab: 0, ruhe: 0, von: new Set() }; let melde = null;
export const beiArbeit = (f) => { melde = f; };
/** null, wenn nichts zu rechnen ist, sonst {ab: Beginn, anteil 0–1, von: Arten} */
export const arbeit = () => (liste.size && !(stand.von.size === 1 && stand.von.has('druck')) ? { ab: stand.ab, anteil: stand.soll ? stand.ist / stand.soll : 0, von: [...stand.von] } : null);
const fort = (k, fertig = false) => { const a = liste.get(k); zahl[a.von]--; liste.delete(k); if (fertig) stand.ist += a.last; else stand.soll -= a.last; if (!liste.size) stand.ruhe = performance.now(); }; let threads, tot = false, nr = 0, bild = 1, uhr = 0, haupt = null, imBild = false;
export const verbindeWerk = (view) => { haupt = view; };
/** Die Ansicht beginnt ein vollständiges Bild: Wer jetzt nicht noch einmal gefragt wird, ist nicht mehr zu sehen */
export const bildAnfang = () => { bild++; imBild = true; }, bildEnde = () => { imBild = false; };
export const jetzt = () => bild;
const starten = () => {
  if (threads || tot) return threads || []; threads = [];
  try {
    const zahl = Math.max(1, Math.min(6, (navigator.hardwareConcurrency || 2) - 1));
    for (let i = 0; i < zahl; i++) { const w = new Worker(new URL('./werker.js', import.meta.url), { type: 'module' }), t = { w, offen: 0 }; w.onmessage = ({ data }) => { t.offen--; ende(data); }; w.onerror = (e) => { e.preventDefault?.(); aus(); }; threads.push(t); }
  } catch { aus(); } return threads || [];
};
/** Threads gehen hier nicht: alles Offene wird im Hauptthread gerechnet */
function aus() { tot = true; for (const t of threads || []) t.w.terminate(); threads = null; for (const a of liste.values()) a.nr = 0; los(); }
/** Große Zeichnung: Dann rechnen die Threads auch Kleines, damit das erste Bild sofort dasteht */
export const viele = () => kannThreads() && (haupt?.app?.store.layers.reduce((n, l) => n + l.items.length, 0) || 0) > 40;
export const kannThreads = () => !tot && typeof Worker === 'function' && starten().length > 0;
function ende({ nr: n, r, fehler }) {
  for (const [k, a] of liste) if (a.nr === n) { if (fehler) { console.warn('Farbbild:', fehler); a.daten = null; a.nr = 0; break; } fort(k, true); zeig(a.nach(r)); break; } los();
}
/** Was nach() zurückgibt: false lässt die Ansicht in Ruhe, 'gleich' zeichnet sofort neu, sonst wird gesammelt */
const zeig = (w) => { if (w === 'gleich') haupt?.redraw(); else if (w !== false) haupt?.redrawSoon(); };
/** daten: {art, …} für werker.js oder null, wenn nur der Hauptthread es kann. gen(): dieselbe Rechnung in Happen. nach(Ergebnis). last: geschätzte Dauer in ms */
export function bestelle(k, von, daten, gen, nach, last = 20) {
  const a = liste.get(k); if (a) { if (imBild || a.bild === Infinity) a.bild = Math.max(a.bild, bild); return; }
  if (!liste.size && performance.now() - stand.ruhe > 400) { stand.soll = stand.ist = 0; stand.von.clear(); stand.ab = performance.now(); } stand.soll += last; stand.von.add(von); if (!liste.size) setTimeout(() => melde?.(), 0);
  liste.set(k, { von, daten, gen, nach, last, bild: imBild ? bild : Infinity, nr: 0, g: null }); zahl[von] = (zahl[von] || 0) + 1; uhr ||= setTimeout(schritt, 0);
}
let lfd = 0;
/** Wie bestelle(), aber für die Ausgabe: verspricht das Ergebnis und lässt die Ansicht in Ruhe. Nach streiche('druck') bleibt das Versprechen offen */
export const rechneAus = (daten, gen, last) => new Promise((ok) => bestelle('druck' + ++lfd, 'druck', daten, gen, (r) => { ok(r); return false; }, last));
function los() { if (liste.size) uhr ||= setTimeout(schritt, 4); }
function schritt() {
  uhr = 0; for (const [k, a] of liste) if (a.bild < bild && !a.nr) fort(k); let hier = null; const frei = kannThreads();
  for (const a of liste.values()) {
    if (a.nr) continue; if (!frei || !a.daten) { hier ||= a; continue; }
    // lager: Große Eingaben (roh) behält ein Thread, damit sie bei der nächsten Änderung nicht noch einmal kopiert werden
    const l = a.daten.lager, t = (l && threads.find((w) => w.hat === l && w.offen < 2)) || threads.reduce((m, w) => (w.offen < m.offen ? w : m)); if (t.offen > 1) { if (hier) break; continue; } a.nr = ++nr; t.offen++; const { roh, ...rest } = a.daten; t.w.postMessage({ nr: a.nr, ...(l && t.hat === l ? rest : a.daten) }); if (l) t.hat = l;
  }
  if (!hier) return; const t = performance.now();
  while (performance.now() - t < 12) { hier.g ||= hier.gen(); const r = hier.g.next(); if (!r.done) continue; for (const [k, a] of liste) if (a === hier) fort(k, true); zeig(hier.nach(r.value)); break; } los();
}
export const offen = (von) => zahl[von] || 0;
/** Entfernt alle Aufträge, deren Name so beginnt */
export const streicheAb = (name) => { for (const k of [...liste.keys()]) if (k.startsWith(name)) fort(k); };
export const streiche = (von) => { for (const [k, a] of liste) if (a.von === von) fort(k); };
