// Sıralama ve rütbe
import { RANKS, rankOf } from '../../../../shared/config.js';
import { h, flag, setFlag, setText, sync, num, toggle, show, segmented } from '../dom.js';
import { relTag } from './diplo.js';
export default {
  id: 'rank', name: 'Sıralama', keys: ['nations', 'me', 'relations'],
  mount(el, ctx) {
    const { store } = ctx; let f = 'all'; const cur = h('b', { class: 'rk' }), nx = h('p'), bar = h('i'), kd = h('p', { class: 'facts' }), ladder = h('ol', { class: 'ladder' }, RANKS.map((r) => h('li', null, h('span', null, r.name), h('small', null, num(r.score))))), list = h('div', { class: 'rows rlist' }), seg = segmented({ all: 'Bütün devletler', human: 'Oyuncular' }, f, (k) => { f = k; refresh(); }, 'Süzgeç');
    el.append(h('div', { class: 'cols c64 grow' }, h('div', { class: 'col' }, seg, list), h('div', { class: 'col side' }, h('div', { class: 'panel' }, h('h3', null, 'Rütben'), cur, h('div', { class: 'gbar big' }, bar), nx, kd), h('div', { class: 'panel' }, h('h3', null, 'Rütbeler'), ladder))));
    function refresh() {
      const me = store.me; if (!me) return; const L = [...store.nations.values()].filter((n) => !n.owner && !n.eliminated).sort((a, b) => (b.score || 0) - (a.score || 0) || a.id - b.id).map((n, i) => ({ n, i: i + 1 })).filter((x) => f === 'all' || !x.n.isAI);
      sync(list, L, (x) => x.n.id, (x) => { const r = { i: h('span', { class: 'rno' }), f: flag(x.n), n: h('strong'), k: h('small'), t: relTag(), s: h('b', { class: 'nscore' }) }, e = h('button', { type: 'button', class: 'row pickrow', onclick: () => x.n.id !== store.nationId && ctx.openApp('diplo', { nation: x.n.id }) }, r.i, r.f, h('span', { class: 'rmain' }, r.n, r.k), r.t, r.s); e.r = r; return e; }, (e, { n, i }) => { setText(e.r.i, i); setFlag(e.r.f, n); setText(e.r.n, n.name); setText(e.r.k, `${RANKS[rankOf(n.score || 0)].name}${n.isAI ? '' : ', oyuncu'}`); setText(e.r.s, num(n.score)); e.r.t.set(store.relTo(n.id).status); toggle(e, 'meRow', n.id === store.nationId); });
      const s = me.score || 0, k = rankOf(s), nxt = RANKS[k + 1]; setText(cur, RANKS[k].name); setText(nx, nxt ? `${num(s)} puan. ${nxt.name} için ${num(nxt.score - s)} puan daha.` : `${num(s)} puan. En yüksek rütbedesin.`); bar.style.transform = `scaleX(${nxt ? (s - RANKS[k].score) / (nxt.score - RANKS[k].score) : 1})`; [...ladder.children].forEach((l, i) => { toggle(l, 'on', i <= k); toggle(l, 'cur', i === k); });
      const st = me.stats || {}; kd.replaceChildren(...[['Etkisiz hale getirilen', st.kills], ['Kayıp', st.deaths], ['Kazanılan savaş', st.wins], ['Kaybedilen savaş', st.losses]].map(([a, b]) => h('span', null, `${a}: ${num(b)}`))); show(kd, true);
    }
    return { refresh };
  },
};
