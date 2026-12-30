// Sohbet: son iletiler solup gider, açıkken geçmiş kalır. Tab kanal değiştirir. Metin yalnız textContent ile basılır.
import { h, setText, setAttr, show, toggle } from './dom.js';
export function createChat({ root, ctx }) {
  const { store, net } = ctx; let ch = 'all', open = false;
  const log = h('div', { class: 'clog', role: 'log', 'aria-label': 'Sohbet' }), tab = h('button', { type: 'button', class: 'cch', title: 'Kanalı değiştir (Tab)', onclick: () => { flip(); inp.focus(); } }), inp = h('input', { type: 'text', maxlength: 200, 'aria-label': 'Sohbet iletisi', placeholder: 'Yaz, Enter ile gönder', autocomplete: 'off' }), bar = h('div', { class: 'cbar', hidden: true }, tab, inp), el = h('div', { class: 'chat', hidden: true }, log, bar); root.append(el);
  const paint = () => { setText(tab, ch === 'all' ? 'Herkes' : 'İttifak'); toggle(bar, 'ally', ch === 'ally'); setAttr(tab, 'aria-label', ch === 'all' ? 'Kanal: herkes' : 'Kanal: ittifak'); }, flip = () => { ch = ch === 'all' ? 'ally' : 'all'; paint(); }; paint();
  function row(c, old) { const r = h('div', { class: 'cm' + (c.ch === 'ally' ? ' ally' : '') + (old ? ' old' : '') }, c.ch === 'ally' ? h('span', { class: 'ct' }, 'İttifak') : null, h('b', { style: { '--c': c.color || '#cfd' } }, c.name || 'Sunucu'), h('span', null, c.text)); log.append(r); while (log.children.length > 60) log.firstChild.remove(); if (!old) setTimeout(() => r.classList.add('old'), 9000); log.scrollTop = log.scrollHeight; }
  store.on('hello', () => { log.replaceChildren(); for (const c of store.chat.slice(-30)) row(c, true); }); store.on('chat', (c) => { if (c) row(c); });
  function close() { open = false; show(bar, false); el.classList.remove('open'); inp.value = ''; inp.blur(); }
  el.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.repeat && e.key === 'Enter') return; if (e.key === 'Escape') { e.preventDefault(); close(); } else if (e.key === 'Tab') { e.preventDefault(); flip(); inp.focus(); } else if (e.key === 'Enter' && e.target === inp) { e.preventDefault(); const text = inp.value.trim(); if (text) net.send({ t: 'chat', ch, text }); close(); } });
  return { el, open() { open = true; show(bar, true); el.classList.add('open'); log.scrollTop = log.scrollHeight; setTimeout(() => inp.focus(), 0); }, close, isOpen: () => open };
}
