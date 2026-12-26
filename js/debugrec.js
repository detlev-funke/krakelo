// Rollierende Aufzeichnung für Fehlerberichte: ein Ausgangszustand und die Liste aller Aktionen seither,
// sodass sich die letzten mindestens 20 Sekunden nachstellen lassen. Alles bleibt auf dem Gerät.
// Das Dokumentmodell ist unveränderlich, daher kostet ein Zustand nur ein paar Verweise und keine Kopie.
import { stringify } from './format.js';
import { VERSION } from './version.js';
const MAXLOG = 400, MAXPUNKTE = 60000;
const rund = (v, n = 10) => Math.round(v * n) / n;
export class DebugRec {
  span = 20000; // so viele Millisekunden reicht die Aufzeichnung mindestens zurück
  constructor(app) {
    this.app = app; this.log = []; this.teile = []; this.on = false; this.t0 = Date.now(); this.ptr = new Map();
    const err = (m) => this.add('FEHLER', m);
    addEventListener('error', (e) => err(`${e.message} @${(e.filename || '').split('/').pop()}:${e.lineno}`));
    addEventListener('unhandledrejection', (e) => err(String(e.reason?.stack || e.reason).slice(0, 600)));
    for (const t of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) addEventListener(t, (e) => this.zeiger(t.slice(7), e), { capture: true, passive: true });
    document.addEventListener('visibilitychange', () => this.aktion('sichtbar', { ja: !document.hidden }));
    addEventListener('resize', () => this.aktion('größe', { W: innerWidth, H: innerHeight, dpr: devicePixelRatio }, true));
    app.view.addEventListener('cam', () => { if (this.on) this.aktion('blick', { ...app.view.cam }, true); });
    app.addEventListener('pref', ({ detail: k }) => { const v = k === 'size' ? app.size : app.prefs[k]; if (!['tool', 'debug', 'trainer', 'recent'].includes(k)) this.aktion('einstellung', { name: k, wert: v && typeof v === 'object' ? structuredClone(v) : v }, true); });
    app.store.addEventListener('layers', () => this.aktion('ebene', { aktiv: app.store.layers.indexOf(app.store.layer) }, true));
    // Anderes Scribble geöffnet: neuer Ausgangszustand, sobald auch der Blick gesetzt ist
    app.store.addEventListener('load', () => queueMicrotask(() => { if (this.on) this.teil(true); }));
  }
  /** Ereignis fürs Protokoll, das auch ohne Aufzeichnung mitläuft */
  add(k, m = '') {
    this.log.push([Date.now() - this.t0, k, String(m).slice(0, 700)]); if (this.log.length > MAXLOG) this.log.shift();
    this.aktion(k, m === '' ? {} : { wert: String(m).slice(0, 700) });
  }
  start() { if (this.on) return; this.on = true; this.teil(); }
  stop() { this.on = false; this.teile = []; this.ptr.clear(); }
  /** Beginnt einen Abschnitt mit dem jetzigen Zustand und verwirft Abschnitte, die nicht mehr gebraucht werden */
  teil(geladen = false) {
    const { store: S, view: v, prefs } = this.app, { trainer, recent, recentCmd, lastDoc, ...einstellungen } = prefs, t = Date.now();
    this.teile.push({ t, n: 0, geladen, aktionen: [], zustand: { doc: { ...S.doc, cam: { ...v.cam }, assets: { ...S.doc.assets } }, ebene: S.layers.indexOf(S.layer), auswahl: S.layers.flatMap((l, i) => l.items.flatMap((e, j) => (S.sel.has(e.id) ? [[i, j]] : []))), fenster: [innerWidth, innerHeight, devicePixelRatio], einstellungen: structuredClone(einstellungen) } });
    while (this.teile.length > 2 && (this.teile[1].t <= t - this.span || this.teile.length > 8)) this.teile.shift();
  }
  /** Hängt eine Aktion an. folge: schnelle Wiederholungen derselben Art (Zoomen, Regler) ergeben einen Eintrag. */
  aktion(art, daten, folge = false) {
    if (!this.on) return null; let a = this.teile.at(-1); const t = Date.now();
    // Nicht mitten im Strich teilen und nicht nach einer Änderung, die der Zustand schon enthielte
    if (!this.ptr.size && art !== 'änderung' && (t - a.t >= this.span || a.n > MAXPUNKTE)) { this.teil(); a = this.teile.at(-1); }
    const l = a.aktionen.at(-1); if (folge && l?.art === art && l.name === daten.name && t - this.t0 - l.t < 1000) return Object.assign(l, daten, { bis: t - this.t0 });
    const e = { t: t - this.t0, art, ...daten }; a.aktionen.push(e); a.n++; return e;
  }
  zeiger(art, e) {
    const punkt = (p, c) => p.punkte.push(rund(c.timeStamp - p.t0), rund(c.clientX), rund(c.clientY), rund(c.pressure, 1000));
    let p = this.ptr.get(e.pointerId);
    if (art === 'down') {
      this.add0(art, e); if (!this.on) return;
      const k = e.target?.closest?.('button,label,a,li,summary,[role]'), a = this.aktion('zeiger', { typ: e.pointerType, taste: e.button, ...(e.buttons > 1 && { tasten: e.buttons }), ...(e.shiftKey && { umschalt: true }), ...(e.altKey && { alt: true }), ziel: e.target?.id === 'blatt' ? 'blatt' : k?.id || k?.getAttribute('aria-label')?.replace(/„.*“/s, '„…“') || k?.className || e.target?.tagName?.toLowerCase() || '', punkte: [] });
      p = { a, t0: e.timeStamp, punkte: a.punkte, tasten: e.buttons }; this.ptr.set(e.pointerId, p); punkt(p, e); return;
    }
    if (art !== 'move') this.add0(art, e); if (!p) return;
    if (e.buttons !== p.tasten && art === 'move') { p.tasten = e.buttons; (p.a.wechsel ||= []).push([rund(e.timeStamp - p.t0), e.buttons]); } // Knopf am Stift
    if (art === 'move') { const c = e.getCoalescedEvents?.(); if (p.punkte.length < MAXPUNKTE * 4) for (const q of c?.length ? c : [e]) punkt(p, q); else p.a.gekürzt = true; return; }
    punkt(p, e); p.a.ende = art; this.ptr.delete(e.pointerId); const l = this.teile.at(-1); if (l) l.n += p.punkte.length / 4;
  }
  add0(art, e) { this.log.push([Date.now() - this.t0, art, `${e.pointerType} ${e.clientX | 0},${e.clientY | 0}`]); if (this.log.length > MAXLOG) this.log.shift(); }
  /** Ausgangszustand und Aktionsliste, oder null, wenn die Aufzeichnung aus ist */
  bericht() {
    if (!this.on || !this.teile.length) return null;
    const fest = ({ doc, ...z }) => ({ ...z, dokument: JSON.parse(stringify([doc])) }), [a, ...rest] = this.teile;
    // Spätere Zustände ergeben sich aus den Aktionen, außer wenn ein anderes Scribble geladen wurde
    return structuredClone({ format: 'krakelo-aufzeichnung', version: 1, krakelo: VERSION, beginn: a.t - this.t0, zustand: fest(a.zustand), aktionen: [...a.aktionen, ...rest.flatMap((r) => [...(r.geladen ? [{ t: r.t - this.t0, art: 'geladen', zustand: fest(r.zustand) }] : []), ...r.aktionen])] });
  }
}
const LEER = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
/** Kopie des Berichts ohne Texte, Bilder und Namen. Striche bleiben, sonst ließe sich nichts nachstellen. */
export function neutral(bericht) {
  const b = structuredClone(bericht), el = (e) => { if (e.t === 't') e.tx = e.tx.replace(/\S/gu, 'x'); e.c?.forEach?.(el); e.fu?.c?.forEach?.(el); };
  for (const z of [b.zustand, ...b.aktionen.map((a) => a.zustand).filter(Boolean)]) for (const d of z.dokument.docs) { d.name = 'Scribble'; d.layers.forEach((l, i) => { l.n = `Ebene ${i + 1}`; l.items.forEach(el); }); for (const a of Object.values(d.assets)) a.src = LEER; }
  return b;
}
/** Bericht, Aufzeichnung und Zeichnung in einer Datei. Jeder Abschnitt steht in einer eigenen Zeile, das bleibt lesbar und klein. */
export const alsDatei = (bericht) => `{\n${Object.entries(bericht).filter(([, v]) => v !== undefined && v !== null).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(',\n')}\n}\n`;
/** Aktion als lesbare Zeile */
export const zeile = (a) => {
  const w = a.art === 'zeiger' ? `${a.typ} auf ${a.ziel || '?'}, ${a.punkte.length / 4} Punkte` : a.art === 'blick' ? `Zoom ${(a.z * 100).toPrecision(3)} %` : a.art === 'einstellung' ? `${a.name} = ${JSON.stringify(a.wert)}` : a.art === 'geladen' ? 'anderes Scribble' : a.art === 'größe' ? `${a.W} × ${a.H}` : a.art === 'ebene' ? a.aktiv + 1 : a.art === 'sichtbar' ? (a.ja ? 'ja' : 'nein') : a.wert ?? '';
  return `${(a.t / 1000).toFixed(1).replace('.', ',')} s  ${a.art}  ${w}`.slice(0, 200);
};
