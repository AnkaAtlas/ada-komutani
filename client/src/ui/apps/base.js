// Üs: genel durum, binalar, karargâh yükseltme, gelir dökümü.
import { BUILDINGS, UNITS, WEAPONS, INFANTRY_WEAPONS, hqUpgradeCost, MAX_HQ, MAX_BUILDING_LEVEL, SELL_RATIO, buildingLevelMul, buildingUpgradeCost, invested } from '../../../../shared/config.js';
import { h, bIcon, button, sync, setText, setOff, show, toggle, money, signed, num, dur, pct } from '../dom.js';

/** Birden çok adan varsa hangisini yönettiğini seçtirir */
export function siteBar(ctx) {
  const { store, act } = ctx, sel = h('select', { 'aria-label': 'Yönetilen ada', onchange: () => store.setSite(+sel.value) }), go = button('Adaya git', async (b) => { const n = store.site(), main = n.id === store.nationId, r = await act(b, 'deploy', main ? { where: 'home' } : { where: 'ally', to: n.id }, `${n.name} adasına geçildi`, 'info'); if (r.ok) ctx.closeTablet(); }, { cls: 'light', ic: 'home' }), el = h('div', { class: 'toolbar sitebar', hidden: true }, h('label', { class: 'fl' }, 'Yönetilen ada', sel), go);
  el.paint = () => { const L = store.islands(), k = L.map((n) => n.id + n.name).join(); show(el, L.length > 1); if (sel._k !== k) { sel._k = k; sel.replaceChildren(...L.map((n, i) => h('option', { value: String(n.id) }, i ? n.name : `${n.name} (ana ada)`))); } const id = String(store.site()?.id || 0); if (document.activeElement !== sel || sel.value !== id) sel.value = id; }; return el;
}

/** Sunucudaki rules.js ile aynı hesap; yalnız gösterim için */
const repairCost = (b) => Math.ceil(invested(b) * SELL_RATIO * Math.max(0, 1 - b.hp / b.maxHp));
const sellGain = (b) => Math.floor(invested(b) * SELL_RATIO * Math.max(0, Math.min(1, b.hp / b.maxHp)));
export const unlocks = (lvl) => [...Object.values(BUILDINGS).filter((b) => b.hq === lvl).map((b) => b.name), ...Object.values(UNITS).filter((u) => u.hq === lvl).map((u) => u.name), ...INFANTRY_WEAPONS.filter((w) => WEAPONS[w].hq === lvl).map((w) => WEAPONS[w].name)];
const stat = (label) => { const v = h('b'), s = h('small'); return { v, s, el: h('div', { class: 'stat' }, h('span', null, label), v, s) }; };

export default {
  id: 'base', name: 'Üs', keys: ['me', 'nation', 'site'],
  mount(el, ctx) {
    const { store, net, act } = ctx, sHq = stat('Karargâh'), sLand = stat('Arazi'), sPow = stat('Enerji'), sInc = stat('Gelir'), sSh = stat('Koruma');
    const list = h('div', { class: 'rows blist' }), hqT = h('h3'), hqL = h('ul', { class: 'chips' }), hqB = button('', (b) => { const q = hq(); if (q) act(b, 'upgrade', { bid: q.id, ...store.siteArg() }, `Karargâh ${q.level + 1}. seviyeye çıktı`); }, { cls: 'go wide', ic: 'up' });
    const inc = h('div', { class: 'ledger' }), incT = h('b'), hq = () => store.site()?.buildings?.find((b) => b.type === 'hq');
    const bar = siteBar(ctx); el.append(bar, h('div', { class: 'stats5' }, sHq.el, sLand.el, sPow.el, sInc.el, sSh.el), h('div', { class: 'cols c73' }, h('div', { class: 'col' }, h('h3', null, 'Binalar'), list), h('div', { class: 'col side' }, h('div', { class: 'panel' }, hqT, hqL, hqB), h('div', { class: 'panel' }, h('h3', null, 'Dakikalık gelir'), inc, h('div', { class: 'total' }, h('span', null, 'Toplam'), incT)))));
    function row(b) {
      const r = { name: h('strong'), lvl: h('span', { class: 'lvl' }), st: h('span', { class: 'bst' }), bar: h('i'), up: button('Yükselt', (x) => { const q = find(b.id); act(x, 'upgrade', { bid: b.id, ...store.siteArg() }, `${BUILDINGS[q.type].name} yükseltiliyor`); }), fix: button('Tamir et', (x) => act(x, 'repair', { bid: b.id, ...store.siteArg() }, 'Bina onarıldı'), { cls: 'light' }) };
      r.sell = button('Sat', async (x) => { const q = find(b.id); if (q && await ctx.confirm({ title: `${BUILDINGS[q.type].name} satılsın mı?`, lines: [`Karşılığında ${money(sellGain(q))} alırsın.`, 'Bina hemen kaldırılır; geri alınamaz.'], ok: 'Sat', kind: 'danger' })) act(x, 'sell', { bid: b.id, ...store.siteArg() }, (d) => `Satıldı, ${money(d.gain)} kazandın`, 'money'); }, { cls: 'light', title: 'Binayı sat' });
      r.mv = button('Taşı', () => ctx.openApp('edit', { bid: b.id }), { cls: 'light', title: 'Düzenleme ekranında bedava taşı' });
      const n = h('div', { class: 'row' }, h('span', { class: 'bico' }, bIcon(b.type)), h('div', { class: 'rmain' }, h('div', null, r.name, r.lvl), h('div', { class: 'hpline' }, h('span', { class: 'mbar' }, r.bar), r.st)), h('div', { class: 'ract' }, r.fix, r.up, r.mv, r.sell)); n.r = r; return n;
    }
    const find = (id) => store.site()?.buildings?.find((b) => b.id === id);
    function refresh() {
      const n = store.site(), me = store.me, now = net.time(); if (!n || !me) return; const bs = [...(n.buildings || [])], q = hq(), own = store.siteStat(), p = own.power || { prod: 0, use: 0, ratio: 1 };
      setText(sHq.v, `Seviye ${q?.level || 1}`); setText(sHq.s, q && q.hp < q.maxHp ? `Can ${pct(q.hp / q.maxHp)}` : 'Sağlam'); setText(sLand.v, `${num(n.landCount)} kare`); const fq = n.fillQueue || []; setText(sLand.s, fq.length ? `${fq.length} kare dolduruluyor, ${dur(fq.at(-1).at - now)}` : `${num(n.landCount * 400)} m²`);
      setText(sPow.v, `${Math.round(p.use)} / ${Math.round(p.prod)}`); setText(sPow.s, p.ratio < 1 ? `Yetersiz: verim ${pct(p.ratio)}` : 'Yeterli'); toggle(sPow.el, 'warn', p.ratio < 1); bar.paint(); setText(sInc.v, signed(own.income)); setText(sInc.s, store.islands().length > 1 ? `Bütün adalar ${signed(me.income)}` : 'dakikada'); const sh = Math.max(me.shieldUntil || 0, n.shieldUntil || 0) - now; setText(sSh.v, sh > 0 ? dur(sh) : 'Yok'); setText(sSh.s, sh > 0 ? 'Kimse saldıramaz' : 'Üssün saldırıya açık');
      bs.sort((a, b) => (b.type === 'hq') - (a.type === 'hq') || (b.hp < b.maxHp) - (a.hp < a.maxHp) || a.type.localeCompare(b.type) || a.id - b.id);
      sync(list, bs, (b) => b.id, row, (el, b) => {
        const d = BUILDINGS[b.type], r = el.r, busy = b.doneAt > now, max = b.type === 'hq' ? MAX_HQ : MAX_BUILDING_LEVEL, m = buildingLevelMul(b.level), up = buildingUpgradeCost(b.type, b.level), hurt = b.hp < b.maxHp; setText(r.name, d.name); setText(r.lvl, `Sv ${b.level}`);
        setText(r.st, busy ? `İnşaat: ${dur(b.doneAt - now)}` : hurt ? `Can ${num(b.hp)} / ${num(b.maxHp)}` : [d.income && `${signed(d.income * m)}/dk`, d.power && `enerji ${d.power > 0 ? '+' + String(Math.round(d.power * m * 10) / 10).replace('.', ',') : '−' + -d.power}`].filter(Boolean).join(', ') || 'Hazır');
        const v = busy ? 1 - Math.min(1, (b.doneAt - now) / Math.max(1, d.time)) : b.hp / b.maxHp; r.bar.style.transform = `scaleX(${v})`; toggle(el, 'busyb', busy); toggle(el, 'hurtb', hurt && !busy);
        show(r.up, b.type !== 'hq' && (max == null || b.level < max)); setText(r.up.label, `Yükselt ${money(up)}`); setOff(r.up, busy || me.money < up, busy ? 'İnşaat sürüyor' : me.money < up ? `${money(up - me.money)} eksik` : `Seviye ${b.level + 1}: verim ${pct(buildingLevelMul(b.level + 1))}`);
        show(r.fix, hurt); const rc = repairCost(b); if (hurt) { setText(r.fix.label, `Tamir et ${money(rc)}`); setOff(r.fix, me.money < rc, me.money < rc ? 'Para yetmiyor' : ''); } show(r.sell, b.type !== 'hq');
      });
      const l = q?.level || 1, nx = l + 1; if (MAX_HQ != null && l >= MAX_HQ) { setText(hqT, 'Karargâh en üst seviyede'); show(hqL, false); show(hqB, false); } else { const hqCost = hqUpgradeCost(nx); setText(hqT, `${nx}. seviye karargâh`); show(hqL, true); sync(hqL, ['Karargâh canı, geliri ve enerjisi artar'], (x) => x, (x) => h('li', null, x)); show(hqB, true); setText(hqB.label, `Karargâhı yükselt ${money(hqCost)}`); setOff(hqB, me.money < hqCost, me.money < hqCost ? `${money(hqCost - me.money)} eksik` : ''); }
      const g = {}; let sum = 0; for (const b of bs) { const d = BUILDINGS[b.type]; if (!d.income || b.doneAt > now || b.hp <= 0) continue; const v = d.income * buildingLevelMul(b.level); (g[b.type] ||= { n: 0, v: 0 }).n++; g[b.type].v += v; sum += v; }
      const L = Object.entries(g).map(([t, x]) => ({ k: t, name: BUILDINGS[t].name + (x.n > 1 ? ` x${x.n}` : ''), v: x.v })).sort((a, b) => b.v - a.v); if (Math.round(sum) - own.income > 1) L.push({ k: 'loss', name: 'Enerji açığı kaybı', v: own.income - sum });
      sync(inc, L, (x) => x.k, () => { const a = h('span'), b = h('b'), n = h('div', null, a, b); n.r = { a, b }; return n; }, (e, x) => { setText(e.r.a, x.name); setText(e.r.b, signed(x.v)); toggle(e, 'neg', x.v < 0); }); setText(incT, signed(own.income));
    }
    return { refresh, tick: refresh, open: (a) => { const n = list._rows?.get(a?.bid); if (n) { n.scrollIntoView({ block: 'center' }); n.classList.remove('flash'); void n.offsetWidth; n.classList.add('flash'); } } };
  },
};
