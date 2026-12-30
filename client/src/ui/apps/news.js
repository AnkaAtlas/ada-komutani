// Haberler: kalıcı akış, tür süzgeci. Metin sunucudan gelir ve yalnız textContent ile basılır.
import { h, icon, segmented, setText, show, sync, ago } from '../dom.js';
const F = { all: 'Hepsi', war: 'Savaş', dip: 'Diplomasi', econ: 'Ekonomi', mine: 'Beni ilgilendiren' }, G = { war: ['war', 'defeat'], dip: ['ally', 'peace'], econ: ['econ'] };
export default {
  id: 'news', name: 'Haberler', keys: ['news'],
  mount(el, ctx) {
    const { store, net } = ctx; let f = 'all'; const list = h('div', { class: 'rows newslist' }), none = h('p', { class: 'empty' }, 'Bu türde haber yok. Savaş ilanları, ittifaklar ve piyasa olayları burada birikir.'); el.append(segmented(F, f, (k) => { f = k; refresh(); list.scrollTop = 0; }, 'Haber türü'), none, list); let uid = 0;
    function refresh() { const L = store.news.filter((n) => n && (f === 'all' || (f === 'mine' ? (n.nations || []).includes(store.nationId) : G[f].includes(n.kind)))).reverse(); show(none, !L.length); sync(list, L, (n) => (n._u ||= ++uid), (n) => { const t = h('time'), e = h('div', { class: 'row nrow k-' + n.kind }, h('span', { class: 'ni' }, icon(n.kind)), h('p', { class: 'rmain' }, n.text), t); e.r = t; return e; }, (e, n) => setText(e.r, ago(net.time() - n.time))); }
    return { refresh };
  },
};
