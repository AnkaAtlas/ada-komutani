// İnşaat: kategoriler, maliyet, kilit nedeni, kuş bakışı ada planı, denizi doldurma.
import { BUILDINGS, FILL_QUEUE_MAX, FILL_TIME, GRID, CELL, ISLAND_SPAN, fillCost } from '../../../../shared/config.js';
import { hqLevel, footprintCells, cellIdx } from '../../../../shared/terrain.js';
import { h, bIcon, button, segmented, sync, setText, setOff, show, toggle, money, signed, dur } from '../dom.js';
import { siteBar } from './base.js';
import { fit, drawIslandShape, islandPaths, drawBuildings, THEMES, FONT, fpx } from '../mapdraw.js';

const CATS = { all: 'Hepsi', economy: 'Ekonomi', land: 'Kara', sea: 'Deniz', air: 'Hava', defense: 'Savunma', core: 'Merkez' };
const foot = (w, d) => { const e = h('span', { class: 'foot', title: `${w}x${d} kare`, style: { '--w': w } }); for (let i = 0; i < Math.min(w * d, 36); i++) e.append(h('i')); return e; };
/** Kurulamıyorsa nedeni */
export function lockReason(n, me, type) {
  const d = BUILDINGS[type], have = (n.buildings || []).filter((b) => b.type === type).length; if (hqLevel(n) < d.hq) return { why: `Karargâh seviye ${d.hq} gerekli`, hard: true }; if (have >= d.max) return { why: `En çok ${d.max} adet kurulabilir`, hard: true };
  if (me.money < d.cost) return { why: `${money(d.cost - me.money)} eksik` }; return null;
}
/** Adanın kuş bakışı planı. Dönen görünüm piksel <-> metre çevirisi içindir. extra(c, px): dünya uzayında ek çizim */
export function drawPlan(cv, n, now, { hover = 0, sel = 0, extra } = {}) {
  if (!n?.cells) return null; const [c, w, H, d] = fit(cv); if (!w) return null; let view = null; let a = GRID, b = 0, u = GRID, v = 0; const on = (i) => { const x = i % GRID, z = (i / GRID) | 0; a = Math.min(a, x); b = Math.max(b, x + 1); u = Math.min(u, z); v = Math.max(v, z + 1); }; n.cells.forEach((k, i) => k && on(i)); (n.fillQueue || []).forEach((f) => on(f.idx)); a -= 2.5; b += 2.5; u -= 2.5; v += 2.5;
  const s = Math.min(w / (b - a), H / (v - u)) / CELL, cx = ((a + b) / 2) * CELL - ISLAND_SPAN / 2, cz = ((u + v) / 2) * CELL - ISLAND_SPAN / 2, t = THEMES.chart, p = islandPaths(n.cells); view = { s, cx, cz, w, H }; c.fillStyle = t.deep; c.fillRect(0, 0, w, H); c.save(); c.setTransform(s * d, 0, 0, s * d, (w / 2 - cx * s) * d, (H / 2 - cz * s) * d); drawIslandShape(c, p.edge, p.fill, t, 1 / s, [74, 46, 20]);
  c.strokeStyle = 'rgba(90,74,36,.22)'; c.lineWidth = 1 / s; c.beginPath(); for (let i = 0; i < GRID * GRID; i++) if (n.cells[i]) c.rect((i % GRID) * CELL - ISLAND_SPAN / 2, ((i / GRID) | 0) * CELL - ISLAND_SPAN / 2, CELL, CELL); c.stroke(); c.strokeStyle = t.coast; c.lineWidth = 1.6 / s; c.stroke(p.edge);
  for (const f of n.fillQueue || []) { const x = (f.idx % GRID) * CELL - ISLAND_SPAN / 2, z = ((f.idx / GRID) | 0) * CELL - ISLAND_SPAN / 2, k = Math.max(0, Math.min(1, 1 - (f.at - now) / FILL_TIME)); c.fillStyle = 'rgba(236,212,154,.55)'; c.fillRect(x, z, CELL, CELL); c.fillStyle = '#ecd49a'; c.fillRect(x, z + CELL * (1 - k), CELL, CELL * k); c.setLineDash([4, 3]); c.strokeStyle = '#c4521c'; c.lineWidth = 1.4 / s; c.strokeRect(x + 1, z + 1, CELL - 2, CELL - 2); c.setLineDash([]); }
  drawBuildings(c, n, { now, px: 1 / s, hover, sel }); extra?.(c, 1 / s); c.restore(); const bar = 100 * s; c.fillStyle = '#0d2a35'; c.fillRect(10, H - 12, bar / 2, 4); c.fillStyle = '#fff'; c.fillRect(10 + bar / 2, H - 12, bar / 2, 4); c.strokeStyle = '#0d2a35'; c.lineWidth = 1; c.strokeRect(10, H - 12, bar, 4); c.fillStyle = '#0d2a35'; c.font = `600 ${fpx(12.5)}px ${FONT}`; c.fillText('100 m', 10, H - 17); c.textAlign = 'right'; c.fillText('K ▲', w - 10, 20); c.textAlign = 'left';
  return view;
}
/** Plandaki pikselin düştüğü kare: [cx, cz] */
export const planCell = (view, e) => [Math.floor(((e.offsetX - view.w / 2) / view.s + view.cx + ISLAND_SPAN / 2) / CELL), Math.floor(((e.offsetY - view.H / 2) / view.s + view.cz + ISLAND_SPAN / 2) / CELL)];

export default {
  id: 'build', name: 'İnşaat', keys: ['me', 'nation', 'site'],
  mount(el, ctx) {
    const { store, net } = ctx; let cat = 'all', hover = null;
    const list = h('div', { class: 'rows buildlist' }), tabs = segmented(CATS, cat, (k) => { cat = k; refresh(); list.scrollTop = 0; }, 'Bina türü');
    const cv = h('canvas', { class: 'plan', 'aria-label': 'Adanın kuş bakışı planı', title: 'Binaya tıkla: ayrıntısını aç' }), cap = h('p', { class: 'plancap' }), fillB = button('Denizi doldur', () => { ctx.closeTablet(); ctx.game()?.startFill?.(); }, { cls: 'go wide', ic: 'fill' }), fillP = h('p', { class: 'note' });
    const bar = siteBar(ctx); el.append(bar, tabs, h('div', { class: 'cols c64' }, h('div', { class: 'col' }, list), h('div', { class: 'col side' }, h('div', { class: 'frame' }, cv), cap, fillB, fillP)));
    const types = Object.keys(BUILDINGS).filter((t) => t !== 'hq');
    function row(t) {
      const d = BUILDINGS[t], r = { why: h('span', { class: 'why' }), cnt: h('span', { class: 'lvl' }), b: button('Yerleştir', () => { ctx.closeTablet(); ctx.game()?.startBuild?.(t); }, {}) };
      const facts = [d.income ? `${signed(d.income)}/dk` : null, d.power ? `Enerji ${d.power > 0 ? '+' : '−'}${Math.abs(d.power)}` : null, `${d.time} sn`, d.coastal ? 'Kıyıya kurulur' : null].filter(Boolean);
      const n = h('div', { class: 'row' }, h('span', { class: 'bico' }, bIcon(t)), h('div', { class: 'rmain' }, h('div', null, h('strong', null, d.name), r.cnt, foot(d.w, d.d)), h('p', null, d.desc), h('div', { class: 'facts' }, facts.map((f) => h('span', null, f)), r.why)), h('div', { class: 'ract col1' }, h('b', { class: 'price' }, money(d.cost)), r.b)); n.r = r; return n;
    }
    function refresh() {
      const n = store.site(), me = store.me; if (!n || !me || !n.buildings) return; bar.paint(); const L = types.filter((t) => cat === 'all' || BUILDINGS[t].cat === cat).sort((a, b) => BUILDINGS[a].hq - BUILDINGS[b].hq || BUILDINGS[a].cost - BUILDINGS[b].cost);
      sync(list, L, (t) => t, row, (e, t) => { const k = lockReason(n, me, t), have = n.buildings.filter((b) => b.type === t).length; setText(e.r.cnt, `${have}/${BUILDINGS[t].max}`); setText(e.r.why, k?.why || ''); show(e.r.why, !!k); setOff(e.r.b, !!k, k?.why); toggle(e, 'locked', !!k?.hard); });
      const q = n.fillQueue || [], c = fillCost(n.landCount + q.length), full = q.length >= FILL_QUEUE_MAX; setText(fillP, q.length ? `${q.length} kare sırada, ${dur(q.at(-1).at - net.time())} sonra biter. Sıradaki kare ${money(c)}.` : `Kare başına ${money(c)}, ${FILL_TIME} sn. Aldıkça pahalanır; bir seferde en çok ${FILL_QUEUE_MAX} kare.`); setOff(fillB, full || me.money < c, full ? 'Doldurma sırası dolu' : me.money < c ? 'Para yetmiyor' : ''); plan();
    }
    let view = null;
    function plan() {
      const n = store.site(), now = net.time(), v = drawPlan(cv, n, now, { hover: hover?.id }); if (!v) return; view = v;
      setText(cap, hover ? `${BUILDINGS[hover.type].name}, seviye ${hover.level}${hover.doneAt > now ? `, inşaat ${dur(hover.doneAt - now)}` : ''}` : `${n.landCount} kare arazi, ${n.buildings.length} bina`);
    }
    const pick = (e) => { const n = store.site(); if (!view || !n) return null; const x = (e.offsetX - view.w / 2) / view.s + view.cx, z = (e.offsetY - view.H / 2) / view.s + view.cz, i = cellIdx(Math.floor((x + ISLAND_SPAN / 2) / CELL), Math.floor((z + ISLAND_SPAN / 2) / CELL)); return n.buildings.find((b) => footprintCells(b.type, b.cx, b.cz, b.rot).some(([X, Z]) => cellIdx(X, Z) === i)) || null; };
    cv.addEventListener('mousemove', (e) => { const b = pick(e); if (b !== hover) { hover = b; plan(); } }); cv.addEventListener('mouseleave', () => { hover = null; plan(); }); cv.addEventListener('click', (e) => { const b = pick(e); if (b) { ctx.game()?.selectBuilding?.(b.id); ctx.openApp('base', { bid: b.id }); } });
    return { refresh, tick: refresh, open: (k) => { if (CATS[k]) { cat = k; tabs.set(k); } } };
  },
};
