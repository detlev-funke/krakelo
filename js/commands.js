// Befehlsregister, Tastenkürzel (frei belegbar) und Befehlspalette.
import { h, dialog, btn, fill } from './dom.js';

const MAC = /Mac|iP(hone|ad|od)/.test(navigator.platform || navigator.userAgent);
// Auf deutscher Tastatur liegen [ und ] auf AltGr (Mac: ⌥). Zusätzlich gilt daher ein Kürzel ohne Verrenkung.
const LEICHT = { dicker: '.', duenner: ',' };
let layout = null; navigator.keyboard?.getLayoutMap?.().then((m) => { layout = m; }).catch(() => {});
const gross = (k) => { const g = k.toUpperCase(); return g.length === 1 ? g : k; }; // ß bleibt ß
/** Tastaturereignis -> Kürzel wie "Mod+Shift+Z" */
export function chord(e) {
  let k = e.key; if (!k || ['Control', 'Shift', 'Alt', 'AltGraph', 'Meta', 'Process', 'Unidentified'].includes(k)) return null;
  // AltGr meldet Windows als Strg+Alt; bei Sonderzeichen wie [ zählt nur das Zeichen
  const gr = e.getModifierState?.('AltGraph') && !/^[a-z\d]$/i.test(k), alt = e.altKey && !gr, mod = (e.ctrlKey || e.metaKey) && !(gr && e.altKey);
  // Alt verändert auf Mac das Zeichen (⌥N ist sogar eine tote Taste): dann die Beschriftung der Taste nehmen
  if (alt && (k === 'Dead' || (k.length === 1 && !/^[a-z\däöüß]$/i.test(k))) && /^(Key|Digit)/.test(e.code)) k = layout?.get(e.code) || e.code.replace(/^(Key|Digit)/, '');
  if (k === 'Dead') return null; if (k === ' ') k = 'Space';
  const letter = /^[\p{L}\d]$/u.test(k) || k.length > 1; if (k.length === 1) k = gross(k);
  return [mod && 'Mod', alt && 'Alt', e.shiftKey && letter && 'Shift', k].filter(Boolean).join('+');
}
const NAMES = { Mod: MAC ? '⌘' : 'Strg', Alt: MAC ? '⌥' : 'Alt', Shift: MAC ? '⇧' : 'Umschalt', Delete: 'Entf', Backspace: '⌫', Escape: 'Esc', Enter: '↵', Space: 'Leertaste', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', PageUp: 'Bild↑', PageDown: 'Bild↓' };
export const pretty = (c) => { const p = c.endsWith('++') ? [...c.slice(0, -2).split('+'), '+'] : c === '+' ? ['+'] : c.split('+'); return p.map((x) => NAMES[x] || x).join(MAC ? '' : '+'); };

export class Commands {
  constructor(app) { this.app = app; this.list = []; this.map = new Map(); }
  add(id, title, group, keys, run, opt = {}) { const c = { id, title, group, def: [LEICHT[id], keys].flat().filter(Boolean), run, ...opt }; this.list.push(c); this.map.set(id, c); }
  keysOf(c) { return this.app.prefs.keys[c.id] ?? c.def; }
  hint(id) { const c = this.map.get(id), k = c && this.keysOf(c)[0]; return k ? `${c.title} (${pretty(k)})` : c?.title || ''; }
  find(ch) { return this.list.find((c) => this.keysOf(c).includes(ch)); }
  run(id, arg) {
    const c = this.map.get(id); if (!c) return;
    if (c.when && !c.when()) { this.app.toast(c.need || 'Dafür zuerst etwas auswählen.'); return; }
    this.app.debug?.add('befehl', id);
    try { const r = c.run(arg); if (r?.catch) r.catch((e) => this.fail(e)); } catch (e) { this.fail(e); }
  }
  fail(e) { console.error(e); this.app.debug?.add('FEHLER', e?.stack || e); this.app.toast(e?.message || 'Das hat nicht geklappt.'); }
  /** Belegt einen Befehl neu (null: Standard). Jedes Kürzel gehört nur einem Befehl, andere geben es ab. */
  setKeys(id, keys) {
    const k = { ...this.app.prefs.keys }, c = this.map.get(id), neu = keys || c.def;
    const put = (q, v) => { if (JSON.stringify(v) === JSON.stringify(q.def)) delete k[q.id]; else k[q.id] = v; };
    for (const o of this.list) { const v = this.keysOf(o); if (o !== c && v.some((x) => neu.includes(x))) put(o, v.filter((x) => !neu.includes(x))); }
    put(c, neu); this.app.set('keys', k);
  }
  onKey(e) {
    if (e.isComposing || document.querySelector('dialog[open]')) return;
    if (e.target.closest?.('input:not([type=range],[type=checkbox]),textarea,select,[contenteditable]')) return;
    const ch = chord(e); if (!ch) return;
    if ((ch === 'Space' || ch === 'Enter') && e.target.closest?.('button,a,summary,[type=checkbox]')) return;
    if (e.target.type === 'range' && /^(Arrow|Page|Home|End)/.test(ch)) return;
    // Mac: ⌥5 ist auf deutscher Tastatur [ – das Zeichen zählt, wenn die Tastenkombination frei ist
    const c = this.find(ch) || (e.altKey && !e.ctrlKey && !e.metaKey && e.key.length === 1 && this.find(gross(e.key))); if (!c) return;
    if (c.native?.(e)) return; // z. B. Einfügen: der Browser liefert ein Paste-Ereignis
    e.preventDefault(); if (e.repeat && !c.repeat) return; this.run(c.id);
  }
  /** Kürzel aufnehmen; meldet Konflikte und verschiebt auf Wunsch */
  record(id, done) {
    const c = this.map.get(id), out = h('p', { class: 'keycap' }, 'Tasten drücken …'), note = h('p', { class: 'note' }), save = h('button', { class: 'tb pri', disabled: true }, 'Übernehmen'); let cur = null;
    const d = dialog(`Kürzel für „${c.title}“`, 'small', out, note, h('footer', {}, h('button', { class: 'tb', onclick: () => { this.setKeys(id, []); d.close(); } }, 'Entfernen'), h('button', { class: 'tb', onclick: () => { this.setKeys(id, null); d.close(); } }, 'Standard'), save));
    save.addEventListener('click', () => { this.setKeys(id, [cur]); d.close(); });
    d.addEventListener('keydown', (e) => { if (e.key === 'Tab' || (e.key === 'Escape' && !e.ctrlKey) || ((e.key === 'Enter' || e.key === ' ') && document.activeElement?.closest('button'))) return; const k = chord(e); if (!k) return; e.preventDefault(); cur = k; out.textContent = pretty(k); save.disabled = false; const o = this.find(k); note.textContent = o && o !== c ? `Bisher belegt mit „${o.title}“ – wird dort entfernt.` : ''; });
    d.addEventListener('close', () => done?.()); d.tabIndex = -1; d.focus();
  }
  palette() {
    const inp = h('input', { type: 'text', role: 'combobox', placeholder: 'Befehl suchen …', 'aria-label': 'Befehl suchen', autocomplete: 'off', spellcheck: 'false', 'aria-expanded': 'true', 'aria-controls': 'pal' }), ul = h('ul', { id: 'pal', role: 'listbox' });
    const d = dialog('', 'pal', inp, ul); let hit = [], at = 0;
    const go = (c) => { d.close(); this.app.prefs.recentCmd = [c.id, ...(this.app.prefs.recentCmd || []).filter((x) => x !== c.id)].slice(0, 6); this.app.save(); this.run(c.id); };
    const mark = () => [...ul.children].forEach((li, i) => { li.id = 'pal-' + i; li.setAttribute('aria-selected', String(i === at)); if (i === at) { li.scrollIntoView({ block: 'nearest' }); inp.setAttribute('aria-activedescendant', li.id); } });
    const draw = () => {
      const q = inp.value.trim().toLowerCase(), rec = this.app.prefs.recentCmd || [];
      hit = this.list.filter((c) => !c.hidden).map((c) => [c, q ? score(q, `${c.title} ${c.words || ''}`.toLowerCase(), c.group.toLowerCase()) : rec.includes(c.id) ? 100 - rec.indexOf(c.id) : 1]).filter((x) => x[1] > 0).sort((a, b) => b[1] - a[1]).map((x) => x[0]); at = 0;
      fill(ul, hit.length ? hit.map((c) => h('li', { role: 'option', class: c.when && !c.when() ? 'off' : '', onclick: (e) => { if (!e.target.closest('button')) go(c); } }, h('span', { class: 'gr' }, c.group), h('span', { class: 'ti' }, c.title), this.keysOf(c).slice(0, 1).map((k) => h('kbd', {}, pretty(k))), btn('stift', `Kürzel für „${c.title}“ ändern`, () => this.record(c.id, () => { draw(); inp.focus(); })))) : h('li', { class: 'none' }, 'Kein Befehl gefunden.')); mark();
    };
    inp.addEventListener('input', draw);
    d.addEventListener('keydown', (e) => { if (e.target !== inp || e.isComposing) return; if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); at = (at + (e.key === 'ArrowDown' ? 1 : -1) + hit.length) % (hit.length || 1); mark(); } else if (e.key === 'Enter' && hit[at]) { e.preventDefault(); go(hit[at]); } });
    draw(); inp.focus();
  }
}
/** Unscharfe Suche: Wortanfänge zählen am meisten */
function score(q, t, g) {
  let s = 0;
  for (const w of q.split(/\s+/)) {
    const i = t.indexOf(w); if (i === 0) { s += 60; continue; } if (i > 0) { s += /[\s(-]/.test(t[i - 1]) ? 45 : 25; continue; } if (g.startsWith(w)) { s += 12; continue; }
    let k = 0, last = -1; for (const c of w) { const j = t.indexOf(c, last + 1); if (j < 0) return 0; k += j === last + 1 ? 2 : 0; last = j; } if (w.length < 3 || k < w.length * 0.7) return 0; s += k / 2;
  }
  return s;
}
