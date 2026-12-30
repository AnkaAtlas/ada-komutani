// Düzenleme: binaları ada planında sürükleyerek ya da tıklayarak bedava taşı.
import { BUILDINGS, CELL, ISLAND_SPAN } from '../../../../shared/config.js';
import { canMove, footprintCells, footprintSize } from '../../../../shared/terrain.js';
import { h, button, setText, setOff, show, toggle } from '../dom.js';
import { drawPlan, planCell } from './build.js';
import { siteBar } from './base.js';

export default {
  id: 'edit', name: 'Düzenleme', icon: 'swap', keys: ['nation', 'site'],
  mount(el, ctx) {
    const { store, net, act } = ctx, bar = siteBar(ctx), undo = []; let view = null, sel = 0, rot = 0, at = null, hover = 0, down = null, busy = false;
    const cv = h('canvas', { class: 'plan editplan', tabindex: 0, 'aria-label': 'Ada planı: binayı sürükleyip bırak' }), name = h('h3'), info = h('p', { class: 'note' });
    const turnB = button('Döndür (R)', () => turn(), { ic: 'recall' }), stopB = button('Bırak', () => pick(0), { cls: 'light' }), undoB = button('Geri al', () => back(), { cls: 'light wide', ic: 'recall' }), viewB = button('Adanın üstünden taşı', () => { const b = sel; pick(0); ctx.closeTablet(); ctx.game()?.startMove?.(b); }, { cls: 'light wide', ic: 'full' });
    el.append(bar, h('div', { class: 'cols c73 grow' }, h('div', { class: 'col' }, h('div', { class: 'frame' }, cv)), h('div', { class: 'col side' }, h('div', { class: 'panel' }, name, info, h('div', { class: 'acts' }, turnB, stopB), viewB), undoB, h('p', { class: 'note' }, 'Taşımak ücretsizdir ve hemen olur. Üssün ateş altındayken ya da binanın inşaatı sürerken taşınamaz.'))));
    const site = () => store.site(), find = (id) => site()?.buildings?.find((b) => b.id === id), under = (c) => site()?.buildings?.find((b) => footprintCells(b.type, b.cx, b.cz, b.rot).some(([x, z]) => x === c[0] && z === c[1]));
    /** İmlecin altındaki kareye göre binanın köşesi */
    const spot = () => { const b = find(sel); if (!b || !at) return null; const [w, d] = footprintSize(b.type, rot); return { cx: at[0] - (w >> 1), cz: at[1] - (d >> 1), rot }; };
    function pick(id) { sel = id; const b = find(id); rot = b ? b.rot : 0; if (b) cv.focus({ preventScroll: true }); refresh(); }
    function turn() { if (sel) { rot = (rot + 1) & 3; refresh(); } }
    async function put(p = spot()) { const b = find(sel); if (!b || !p || busy) return; const r = canMove(site(), b, p.cx, p.cz, p.rot); if (!r.ok) { if (b.cx !== p.cx || b.cz !== p.cz || b.rot !== p.rot) ctx.ui.notify(r.err, 'bad'); return; } const old = { island: site().id, bid: b.id, cx: b.cx, cz: b.cz, rot: b.rot }; busy = true; const x = await act(null, 'move', { bid: b.id, ...p, ...store.siteArg() }, `${BUILDINGS[b.type].name} taşındı`); busy = false; if (x.ok) { undo.push(old); if (undo.length > 30) undo.shift(); pick(0); } }
    async function back() { const u = undo.at(-1); if (!u || busy) return; busy = true; const { island, ...m } = u, x = await act(undoB, 'move', { ...m, ...(island === store.nationId ? {} : { on: island }) }, 'Son taşıma geri alındı', 'info'); busy = false; if (x.ok) undo.pop(); refresh(); }
    cv.addEventListener('pointerdown', (e) => { if (!view || e.button === 2) return; at = planCell(view, e); const b = under(at); if (!sel) { if (b) { pick(b.id); down = { c: at, fresh: true }; cv.setPointerCapture(e.pointerId); } } else down = { c: at, fresh: false }; });
    cv.addEventListener('pointermove', (e) => { if (!view) return; const c = planCell(view, e); if (at && c[0] === at[0] && c[1] === at[1]) return; at = c; hover = sel ? 0 : under(c)?.id || 0; cv.style.cursor = sel ? 'grabbing' : hover ? 'grab' : 'default'; draw(); });
    cv.addEventListener('pointerup', (e) => { if (!view || !down) return; at = planCell(view, e); const d = down; down = null; if (d.fresh && at[0] === d.c[0] && at[1] === d.c[1]) return; put(); }); // tek tık seçer; sürükleme ya da ikinci tık bırakır
    cv.addEventListener('contextmenu', () => turn()); cv.addEventListener('wheel', (e) => { if (sel) { e.preventDefault(); turn(); } }, { passive: false });
    cv.addEventListener('keydown', (e) => { if (e.code === 'KeyR') turn(); else if (e.key === 'Escape' && sel) pick(0); else return; e.preventDefault(); e.stopImmediatePropagation(); });
    function draw() {
      const n = site(), b = find(sel), p = spot(), r = b && p && canMove(n, b, p.cx, p.cz, p.rot), same = b && p && b.cx === p.cx && b.cz === p.cz && b.rot === p.rot;
      const v = drawPlan(cv, n, net.time(), { hover, sel, extra: (c, px) => { if (!b || !p) return; const [w, d] = footprintSize(b.type, p.rot), x = p.cx * CELL - ISLAND_SPAN / 2, z = p.cz * CELL - ISLAND_SPAN / 2, col = same ? '#d6a21f' : r.ok ? '#1f8a4c' : '#c4281c'; c.globalAlpha = 0.45; c.fillStyle = col; c.fillRect(x, z, w * CELL, d * CELL); c.globalAlpha = 1; c.strokeStyle = col; c.lineWidth = 3 * px; c.strokeRect(x, z, w * CELL, d * CELL); const f = [[0, -1], [-1, 0], [0, 1], [1, 0]][p.rot], X = x + w * CELL / 2, Z = z + d * CELL / 2; c.beginPath(); c.moveTo(X, Z); c.lineTo(X + f[0] * w * CELL / 2, Z + f[1] * d * CELL / 2); c.stroke(); } }); if (v) view = v;
      setText(info, !b ? 'Taşımak istediğin binaya tıkla ya da sürükle.' : !p || same ? 'Yeni yerine tıkla ya da sürükleyip bırak.' : r.ok ? 'Buraya konabilir.' : r.err); toggle(info, 'bad', !!b && !!r && !r.ok && !same);
    }
    function refresh() { if (!site()?.buildings) return; bar.paint(); if (sel && !find(sel)) sel = 0; const b = find(sel); setText(name, b ? BUILDINGS[b.type].name : 'Bina seç'); for (const x of [turnB, stopB, viewB]) show(x, !!b); setOff(undoB, !undo.length, undo.length ? '' : 'Geri alınacak taşıma yok'); draw(); }
    return { refresh, tick: draw, hide: () => { sel = 0; down = null; }, open: (a) => { if (a?.bid) pick(a.bid); } };
  },
};
