// Küçük DOM yardımcıları. Metin her zaman textContent ile yazılır; innerHTML kullanılmaz.
import { EMBLEMS, ICONS, BUILDING_ICONS, SILHOUETTES } from './assets.js';

const NS = 'http://www.w3.org/2000/svg';
export function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const k in props) {
    const v = props[k]; if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style') { for (const s in v) if (s.startsWith('--')) el.style.setProperty(s, v[s]); else el.style[s] = v[s]; }
    else if (k === 'value' || k === 'checked' || k === 'type' || k === 'htmlFor') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  add(el, kids); return el;
}
export function add(el, kids) { for (const c of kids.flat(3)) if (c != null && c !== false) el.append(c); return el; }
export function svgPath(vb, paths, cls) {
  const s = document.createElementNS(NS, 'svg'); s.setAttribute('viewBox', vb); s.setAttribute('aria-hidden', 'true'); if (cls) s.setAttribute('class', cls);
  for (const [d, mode] of paths) { const p = document.createElementNS(NS, 'path'); p.setAttribute('d', d); p.setAttribute('class', mode); s.append(p); }
  return s;
}
export const icon = (id, cls = '') => svgPath('0 0 24 24', [[ICONS[id] || ICONS.event, 'st']], 'ic ' + cls);
export const bIcon = (type, cls = '') => svgPath('0 0 24 24', [[BUILDING_ICONS[type] || BUILDING_ICONS.hq, 'fl']], 'ic ' + cls);
export const silhouette = (type) => svgPath('0 0 120 40', [[SILHOUETTES[type] || SILHOUETTES.rifleman, 'fl']], 'silu');
export function emblemSvg(i, cls = '') { const e = EMBLEMS[i] || EMBLEMS[0]; return svgPath('0 0 32 32', [e.f && [e.f, 'fl'], e.s && [e.s, 'st thick']].filter(Boolean), 'emb ' + cls); }
/** Devlet bayrağı; güncellemek için setFlag */
export function flag(n, cls = '') { const el = h('span', { class: 'flag ' + cls }); setFlag(el, n); return el; }
export function setFlag(el, n) {
  const c = n?.color || '#5f7a8c', e = n?.emblem || 0; if (el._c !== c) { el._c = c; el.style.background = c; el.style.color = inkOn(c); }
  if (el._e !== e) { el._e = e; el.replaceChildren(emblemSvg(e)); }
}
/** Rengin üstünde okunan mürekkep */
export function inkOn(hex) { const v = parseInt(hex.slice(1), 16), f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; const L = 0.2126 * f(v >> 16) + 0.7152 * f((v >> 8) & 255) + 0.0722 * f(v & 255); return L > 0.32 ? '#0b2630' : '#fff'; }

export function setText(el, s) { s = String(s); if (el._t !== s) { el._t = s; el.textContent = s; } }
export function setAttr(el, k, v) { v = v == null || v === false ? null : String(v); if (el.getAttribute(k) !== v) { if (v === null) el.removeAttribute(k); else el.setAttribute(k, v); } }
export function toggle(el, cls, on) { if (el.classList.contains(cls) !== !!on) el.classList.toggle(cls, !!on); }
export function show(el, on) { if (el.hidden === !!on) el.hidden = !on; }
/** Düğme kilidi: disabled odağı düşürdüğü için aria-disabled kullanılır; tıklama act/btn içinde denetlenir. */
export function setOff(el, off, why) { setAttr(el, 'aria-disabled', off ? 'true' : null); setAttr(el, 'title', why || null); }
export const isOff = (el) => el.getAttribute('aria-disabled') === 'true' || el.classList.contains('busy');

/** Anahtarlı liste tazeleme: var olan satırlar korunur, odak ve kaydırma bozulmaz. */
export function sync(parent, items, key, create, update) {
  const map = parent._rows ||= new Map(), keys = new Set(items.map(key)), focus = document.activeElement;
  for (const [k, n] of map) if (!keys.has(k)) { n.remove(); map.delete(k); }
  let prev = null;
  for (const it of items) {
    const k = key(it); let n = map.get(k); if (!n) { n = create(it); map.set(k, n); } update?.(n, it);
    const want = prev ? prev.nextSibling : parent.firstChild; if (n !== want) parent.insertBefore(n, want); prev = n;
  }
  if (focus && focus !== document.body && document.activeElement !== focus && parent.contains(focus)) focus.focus({ preventScroll: true });
}

export function button(label, onclick, { cls = '', ic, title } = {}) {
  const t = h('span', null, label), b = h('button', { type: 'button', class: 'btn ' + cls, title, onclick: (e) => { e.stopPropagation(); if (!isOff(b)) onclick(b, e); } }, ic && icon(ic), t);
  b.label = t; return b;
}
export function stepper({ min = 1, max = 99, value = 1, label = 'Adet', step = 1, wide = false, onchange } = {}) {
  const inp = h('input', { class: 'num', type: 'text', inputmode: 'numeric', 'aria-label': label, value: String(value), oninput: () => onchange?.(el.get()), onblur: () => el.set(el.get()) });
  inp.addEventListener('keydown', (e) => { if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); e.stopPropagation(); bump(e.key === 'ArrowUp' ? 1 : -1); } });
  const bump = (d) => { el.set(el.get() + d * step); onchange?.(el.get()); };
  const el = h('span', { class: 'stepper' + (wide ? ' wide' : '') }, h('button', { type: 'button', 'aria-label': label + ' azalt', onclick: () => bump(-1) }, '−'), inp, h('button', { type: 'button', 'aria-label': label + ' artır', onclick: () => bump(1) }, '+'));
  el.get = () => { const v = parseInt(inp.value.replace(/\D/g, ''), 10); return Math.max(el.min, Math.min(el.max, Number.isFinite(v) ? v : el.min)); };
  el.set = (v) => { inp.value = String(Math.max(el.min, Math.min(el.max, Math.round(v)))); }; el.min = min; el.max = max; el.input = inp; return el;
}
export function segmented(options, value, onpick, label) {
  const el = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': label }), btns = {};
  for (const [k, name] of Object.entries(options)) el.append(btns[k] = h('button', { type: 'button', role: 'radio', onclick: () => { el.set(k); onpick(k); } }, name));
  el.set = (v) => { for (const k in btns) setAttr(btns[k], 'aria-checked', String(k === String(v))); }; el.set(value); el.btns = btns; return el;
}

// ---------- Biçimleme ----------
const nf = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 }), nf2 = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const num = (v) => nf.format(Math.round(v || 0));
export const money = (v) => (v < 0 ? '−$' : '$') + nf.format(Math.abs(Math.round(v || 0)));
export const money2 = (v) => (v < 0 ? '−$' : '$') + nf2.format(Math.abs(v || 0));
export const signed = (v, f = money) => (v >= 0 ? '+' : '') + f(v);
export const pct = (v, d = 0) => '%' + (v * 100).toFixed(d).replace('.', ',');
export function dur(s) { s = Math.max(0, Math.ceil(s)); const m = Math.floor(s / 60), hh = Math.floor(m / 60); return hh ? `${hh} sa ${m % 60} dk` : m ? `${m} dk ${String(s % 60).padStart(2, '0')} sn` : `${s} sn`; }
export function ago(s) { return s < 45 ? 'az önce' : s < 3600 ? Math.round(s / 60) + ' dk önce' : s < 86400 ? Math.round(s / 3600) + ' sa önce' : Math.round(s / 86400) + ' gün önce'; }
export const fold = (s) => String(s).toLocaleLowerCase('tr-TR');
/** KeyboardEvent.code -> tuş üstündeki yazı */
export function keyName(code) {
  const map = { Space: 'Boşluk', ShiftLeft: 'Sol Shift', ShiftRight: 'Sağ Shift', ControlLeft: 'Sol Ctrl', ControlRight: 'Sağ Ctrl', AltLeft: 'Sol Alt', AltRight: 'Sağ Alt', Enter: 'Enter', Tab: 'Tab', Escape: 'Esc', ArrowUp: 'Yukarı ok', ArrowDown: 'Aşağı ok', ArrowLeft: 'Sol ok', ArrowRight: 'Sağ ok', Backspace: 'Sil', CapsLock: 'Caps', Comma: 'Ö', Period: 'Ç', Semicolon: 'Ş', Quote: 'İ', BracketLeft: 'Ğ', BracketRight: 'Ü', Backquote: '"', Minus: '*', Equal: '-', Slash: '.', Backslash: ',', IntlBackslash: '<' };
  return map[code] || code.replace(/^Key|^Digit/, '').replace(/^Numpad/, 'Sayısal ');
}

export const REL = {
  self: { name: 'Sen', ic: 'home' }, peace: { name: 'Barış', ic: 'peace' }, ally: { name: 'Müttefik', ic: 'ally' },
  enemy: { name: 'Düşman', ic: 'enemy' }, war: { name: 'Savaş', ic: 'war' },
};
/** Harita/HUD için ilişki renkleri (koyu ve açık zeminde ayrışır) */
export const REL_COLOR = { self: '#f2d58b', peace: '#a9bdc0', ally: '#46b5e8', enemy: '#f08a24', war: '#ef4136', none: '#a9bdc0' };
/** Açık harita kâğıdı üstünde metin/çizgi için koyu basamaklar */
export const REL_INK = { self: '#0d2a35', peace: '#4d646b', ally: '#0b5f8a', enemy: '#a04a00', war: '#b01f1a' };
