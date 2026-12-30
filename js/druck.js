// Ausgabe als Bild in jeder Größe: Das Blatt entsteht in Kacheln, jede davon gleich in der vollen Auflösung. Alles hängt an der
// Zeichnung und nicht an der Kachel, und Kacheln beginnen auf ganzen Bildpunkten. Deshalb sieht man ihnen nicht an, wo sie aneinanderstoßen.
import { mul, isEmpty, grow, clamp, boxOf, hits, union } from './geom.js';
import { drawEl, kornVor, localBox, worldBox, zuSehen, formVon } from './scene.js';
import { drawPaper, docBox, blendOf, isPlain, visible } from './view.js';
import { lum } from './color.js';
import { rechenbar, nassDruck, beckenVon } from './aquarell.js';
import { acrylDruck } from './acryl.js';
import { streiche, kannThreads } from './werk.js';
import { vergissKorn } from './korn.js';
import { bilderIn } from './format.js';
import { pngSchreiber } from './png.js';
import { MM, massBox, strecken, maleMasse } from './mass.js';

/** Blattformate in Millimetern, Hochformat */
export const BLAETTER = { a5: [148, 210], a4: [210, 297], a3: [297, 420], a2: [420, 594], a1: [594, 841], a0: [841, 1189] };
/** Längste Seite der schnellen Bildschirmgröße. An ihr hängt auch, wie grob Kreide und Bleistift im Verhältnis zur Zeichnung sind */
export const SCHIRM = 2400;
/** Mehr Bildpunkte schafft auch ein gut ausgestattetes Gerät kaum, und viele Programme öffnen das Ergebnis nicht mehr */
export const GRENZE = 2.9e8, LAENGSTE = 32767;

/** Zeichnungsrahmen mit Rand; z: Zoomstufe, in der das Papiermuster zur Größe der Zeichnung passt (sonst 100 %) */
export function frame(layers) {
  let b = docBox(layers); if (isEmpty(b)) b = [-100, -100, 100, 100]; b = union(b, massBox(layers));
  const s = Math.max(b[2] - b[0], b[3] - b[1], 1e-9); return { b: grow(b, s * 0.03), s, z: clamp(1, 300 / s, 2500 / s) };
}
/** Zeichnung mittig auf w × h Bildpunkten. S: Welt -> Bildpunkt, d: Bildpunkte je Einheit des Papiermusters, mass: Vergrößerung gegenüber der Bildschirmgröße. ganz: auf ganze Bildpunkte gelegt, damit in Kacheln nichts verschieden rundet */
function einpassen({ b, s, z }, w, h, ganz) {
  const k = Math.min(w / (b[2] - b[0]), h / (b[3] - b[1])), r = ganz ? Math.round : (v) => v, S = [k, 0, 0, k, r((w - (b[0] + b[2]) * k) / 2), r((h - (b[1] + b[3]) * k) / 2)];
  return { w, h, S, z, d: k / z, mass: (k * s * 1.06) / SCHIRM };
}
/** Bild der ganzen Zeichnung ohne weiteres Blatt, längste Seite px */
export function planBild(layers, px = SCHIRM) { const f = frame(layers), { b, s } = f, k = px / (s * 1.06); return einpassen(f, Math.max(1, Math.round((b[2] - b[0]) * k)), Math.max(1, Math.round((b[3] - b[1]) * k))); }
/**
 * Maße für den Druck. blatt: Name aus BLAETTER, das Blatt dreht sich passend zur Zeichnung und wird mit Papier aufgefüllt.
 * wahr: maßstabsgetreu, eine Einheit des Blatts wird 1/96 Zoll. Ohne blatt zählt sonst breite in cm, und das Bild behält das Seitenverhältnis der Zeichnung. px > 0: dasselbe Blatt klein, für die Vorschau
 */
export function planDruck(layers, { blatt, breite, wahr, dpi = 300, px = 0 }) {
  const f = frame(layers), { b } = f, B = b[2] - b[0], H = b[3] - b[1]; let cm; if (wahr) breite = (B * MM) / 10;
  if (blatt) { cm = BLAETTER[blatt].map((v) => v / 10); if (B > H) cm.reverse(); } else cm = [breite, (breite * H) / B];
  const j = px ? px / Math.max(...cm) : dpi / 2.54, w = Math.max(1, Math.round(cm[0] * j)), h = Math.max(1, Math.round(cm[1] * j));
  return { ...einpassen(f, w, h, true), cm, dpi: px ? 0 : dpi, fehler: !(breite > 0 || blatt) ? 'Bitte eine Breite in Zentimetern eingeben.' : !px && (w * h > GRENZE || Math.max(w, h) > LAENGSTE) ? `Das wären ${Math.round((w * h) / 1e6).toLocaleString('de')} Millionen Bildpunkte, mehr als ein Browser verlässlich schafft (höchstens ${GRENZE / 1e6}, je Seite ${LAENGSTE.toLocaleString('de')}). Bitte weniger dpi oder ein kleineres Format wählen. Großes betrachtet man aus der Ferne, da genügen 150 dpi.` : '' };
}

const flaeche = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
export const abgebrochen = (e) => e?.name === 'AbortError';
/** Gibt der Oberfläche spätestens nach 12 ms Rechnen Gelegenheit zum Zeichnen und merkt, wenn abgebrochen wurde */
function takt(signal) {
  const halt = () => { if (signal?.aborted) throw new DOMException('Abgebrochen.', 'AbortError'); }, { port1, port2 } = new MessageChannel(); let t = performance.now(), weiter = null; port1.onmessage = () => weiter?.();
  const pause = async () => { halt(); if (performance.now() - t < 12) return; await new Promise((r) => { weiter = r; port2.postMessage(0); }); t = performance.now(); halt(); };
  const nein = new Promise((_, no) => signal?.addEventListener('abort', () => no(new DOMException('Abgebrochen.', 'AbortError')), { once: true })); nein.catch(() => {});
  return { pause, warte: (p) => Promise.race([p, nein]), ende: () => port1.close() };
}
/** Nasse Farbe und Güsse in einem Element, auch in Gruppen. T: Lage samt Element */
function* farben(el, S) { const T = mul(S, el.m); if (el.f && el.fu?.a === 'aqua') yield ['nass', beckenVon(el, formVon(el)), T]; else if (el.n && rechenbar(el)) yield ['nass', el, T]; else if (el.t === 'g') for (const c of el.c) yield* farben(c, T); else if (el.t === 'a') yield ['acryl', el, T]; }

/** Nur die übergebenen Elemente auf durchsichtigem Grund, Güsse und Pfützen in Threads gerechnet. S: Welt -> Bildpunkt */
export async function farbbild(app, els, S, w, h) {
  const x = flaeche(w, h).getContext('2d', { willReadFrequently: true }), env = { w, h, dpr: 1, assets: (id) => app.image(id), dark: false, leer: true, vorrat: new Map() };
  await Promise.all(els.flatMap((el) => [...farben(el, S)]).filter(([, e, T]) => hits(boxOf(T, localBox(e)), [0, 0, w, h])).map(async ([art, e, T]) => { const b = await (art === 'nass' ? nassDruck(e) : acrylDruck(e, T, env)); if (b) env.vorrat.set(e, b); }));
  for (const el of els) drawEl(x, el, S, env); return x.getImageData(0, 0, w, h);
}

let maler = 0; // Vorschau und Druck laufen auch einmal gleichzeitig: Aufräumen darf erst der letzte
/** Zeichnet Ebenen kachelweise. fort(0–1): Fortschritt */
class Maler {
  constructor(app, plan, layers, { bg = true, signal = null, fort = null, wieda = false } = {}) {
    maler++; const { paper } = app.store.doc; Object.assign(this, { app, plan, paper, bg, fort, wieda, layers: layers.filter(visible), takt: takt(signal), pfuetzen: new Map(), zellen: 0, neben: null });
    this.env = { dpr: plan.d, mass: plan.mass, assets: (id) => app.image(id), dark: bg && lum(paper.c) < 0.4, leer: !bg, ...(wieda && { spaet: true, probe: true }) }; // wieda: nimmt nasse Farbe und Güsse, wie die Ansicht sie schon hat, statt sie neu zu rechnen
    // Geschätzter Aufwand je Element und Bildpunkt gegen den von leerem Papier: nur für den Fortschritt
    const last = (e) => (e.t === 'a' ? 12 : e.fu?.a === 'aqua' ? 2 : e.t === 'g' && !e.n ? Math.max(1, ...e.c.map(last)) : e.n ? 2 : 0.3); this.alle = this.layers.flatMap((l) => l.items.map((e) => ({ e, b: boxOf(plan.S, worldBox(e)), last: last(e) }))); this.getan = 0;
    const F = (b) => Math.max(0, Math.min(b[2], plan.w) - Math.max(b[0], 0)) * Math.max(0, Math.min(b[3], plan.h) - Math.max(b[1], 0)); this.soll = plan.w * plan.h + this.alle.reduce((s, q) => s + F(q.b) * q.last, 0);
  }
  #schritt(n) { this.getan += n; this.fort?.(Math.min(0.995, this.getan / this.soll)); }
  /** Pfützen, die im Rechteck r zu sehen sind, gleichzeitig vorausrechnen. Was darüber liegt, wird nicht mehr gebraucht */
  async #voraus(r) {
    for (const [e, q] of this.pfuetzen) if (q.bis < r[1]) { this.pfuetzen.delete(e); this.zellen -= q.zahl; }
    const l = []; for (const { e, b } of this.alle) if (hits(b, r)) for (const [art, x, T] of farben(e, this.plan.S)) if (art === 'nass' && !this.pfuetzen.has(x) && hits(boxOf(T, localBox(x)), r)) l.push([x, b[3]]);
    const naechste = async () => { while (l.length && this.zellen < 9e6) { const [x, bis] = l.shift(); await this.takt.pause(); await this.#pfuetze(x, bis); } }; await Promise.all(Array.from({ length: kannThreads() ? 4 : 1 }, naechste));
  }
  async #pfuetze(x, bis) {
    let q = this.pfuetzen.get(x); if (q) { this.pfuetzen.delete(x); this.pfuetzen.set(x, q); return q.e; } const e = await this.takt.warte(nassDruck(x)); q = this.pfuetzen.get(x); if (q) return q.e;
    this.pfuetzen.set(x, (q = { e, bis, zahl: e.cv.width * e.cv.height })); this.zellen += q.zahl; for (const [a, o] of this.pfuetzen) { if (this.zellen < 1.2e7 || a === x) break; this.pfuetzen.delete(a); this.zellen -= o.zahl; } return e;
  }
  /** Malt das Stück [x, y, Breite, Höhe] auf ctx */
  async male(ctx, stueck) {
    const { plan, env: E, takt: { pause, warte } } = this, [x, y, w, h] = stueck, r = [0, 0, w, h], S = [...plan.S.slice(0, 4), plan.S[4] - x, plan.S[5] - y], q = [x, y, x + w, y + h], k = plan.S[0];
    if (!this.wieda) await this.#voraus(q); ctx.setTransform(1, 0, 0, 1, 0, 0); if (this.bg) drawPaper(ctx, this.paper, { x: (plan.w / 2 - plan.S[4]) / k, y: (plan.h / 2 - plan.S[5]) / k, z: plan.z }, plan.w / plan.d, plan.h / plan.d, plan.d, stueck); else ctx.clearRect(0, 0, w, h); this.#schritt(w * h);
    const lasten = new Map(this.alle.map((a) => [a.e, a]));
    for (const l of this.layers) {
      const els = l.items.filter((e) => zuSehen(e, S, r) && hits(lasten.get(e).b, q)); if (!els.length) continue; const plain = isPlain(l), env = { ...E, w, h, leer: E.leer || !plain }; let c = ctx;
      if (!plain) { const t = (this.neben ||= flaeche(w, h)); if (t.width < w || t.height < h) { t.width = Math.max(t.width, w); t.height = Math.max(t.height, h); } c = t.getContext('2d'); c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; c.clearRect(0, 0, w, h); }
      for (const el of els) {
        const vorrat = (env.vorrat = new Map()), guesse = []; if (!this.wieda) for (const [art, e, T] of farben(el, S)) if (hits(boxOf(T, localBox(e)), r)) { const b = art === 'nass' ? await this.#pfuetze(e, lasten.get(el).b[3]) : await warte(acrylDruck(e, T, env)); if (b) { vorrat.set(e, b); if (art === 'acryl') guesse.push(b); } }
        for (const _ of kornVor(el, S, env)) await pause();
        env.nachher = el.n ? [] : null; drawEl(c, el, S, env); for (const g of env.nachher || []) while (!g.next().done) await pause();
        for (const g of guesse) { g.cv.width = 0; if (g.rest) g.rest.width = 0; } const { b, last } = lasten.get(el); this.#schritt(Math.max(0, Math.min(b[2], q[2]) - Math.max(b[0], q[0])) * Math.max(0, Math.min(b[3], q[3]) - Math.max(b[1], q[1])) * last); await pause();
      }
      if (!plain) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = l.o; ctx.globalCompositeOperation = blendOf(l.b); ctx.drawImage(c.canvas, 0, 0, w, h, 0, 0, w, h); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; }
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0); for (const l of this.layers) maleMasse(ctx, strecken(l.items), S, this.paper, { w, h, dunkel: E.dark, leer: E.leer, alpha: l.o });
  }
  ende() { this.takt.ende(); this.pfuetzen.clear(); if (this.neben) this.neben.width = 0; if (!--maler) { streiche('druck'); vergissKorn(); } }
}
const bilderDa = (app) => Promise.all([...bilderIn(app.store.doc.layers)].map((id) => app.imageReady(id).catch(() => {})));

/** Das ganze Bild auf einer Zeichenfläche: Bildschirmgröße und Vorschau */
export async function maleGanz(app, plan, layers, opt) {
  await bilderDa(app); const c = flaeche(plan.w, plan.h), m = new Maler(app, plan, layers, opt); try { await m.male(c.getContext('2d'), [0, 0, plan.w, plan.h]); } finally { m.ende(); } return c;
}
/** So weit wird jede Kachel ringsum mitgemalt und wieder abgeschnitten: Am Rand einer Zeichenfläche glättet der Browser Kanten etwas anders */
const SAUM = 8;
/** Kachel: Breite, Höhe. Ein Zeilenband bleibt unter 6 Millionen Bildpunkten, eine Kachel unter 2 */
const kacheln = (w) => [Math.min(w, 2048 - 2 * SAUM), clamp(Math.floor(6e6 / w), 128, 1024 - 2 * SAUM)];
/** Druckdatei als Blob. opt: {bg, signal, fort(0–1), kachel} */
export async function druckPNG(app, plan, layers, opt = {}) {
  if (plan.fehler) throw new Error(plan.fehler); await bilderDa(app); const { bg = true, kachel: [kw, kh] = kacheln(plan.w) } = opt, { w: W, h: H } = plan, p = bg ? 3 : 4, m = new Maler(app, plan, layers, opt), c = flaeche(Math.min(W, kw) + 2 * SAUM, Math.min(H, kh) + 2 * SAUM), x = c.getContext('2d'); let s = null; const wach = navigator.wakeLock?.request('screen').catch(() => null); // Bildschirm anlassen. Nicht darauf warten: Die Antwort kann ausbleiben
  try {
    s = pngSchreiber(W, H, { alpha: !bg, dpi: plan.dpi }, m.takt.pause);
    for (let Y = 0; Y < H; Y += kh) {
      const h = Math.min(kh, H - Y), roh = await m.takt.warte(s.band(W * h * p));
      for (let X = 0; X < W; X += kw) {
        const w = Math.min(kw, W - X); await m.male(x, [X - SAUM, Y - SAUM, w + 2 * SAUM, h + 2 * SAUM]); const { data: d } = x.getImageData(SAUM, SAUM, w, h);
        for (let y = 0; y < h; y++) { let o = (y * W + X) * p, i = y * w * 4; const e = i + w * 4; if (p === 4) roh.set(d.subarray(i, e), o); else for (; i < e; i += 4, o += 3) { roh[o] = d[i]; roh[o + 1] = d[i + 1]; roh[o + 2] = d[i + 2]; } }
        await m.takt.pause();
      }
      await s.schreibe(roh);
    }
    return await m.takt.warte(s.ende());
  } catch (e) { s?.abbruch(); throw e; } finally { m.ende(); c.width = 0; wach?.then((w) => w?.release()).catch(() => {}); }
}
