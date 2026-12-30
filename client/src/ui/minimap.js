// Mini harita: kuzey yukarı, menzil kullanılan araca göre değişir. ~8 Hz çizilir.
import { THEMES, FONT, fpx, fit, drawFront, drawNationIsland, drawContact, drawArrow, drawMark } from './mapdraw.js';
import { REL_COLOR } from './dom.js';
import { TERRITORY_RADIUS, UNITS } from '../../../shared/config.js';

const RANGE = { foot: 420, build: 420, fill: 420, land: 620, sea: 1300, heli: 1700, plane: 3200, dead: 900 };
export function createMinimap(cv, store) {
  let range = 420;
  return function draw(hud) {
    const [c, w, h, d] = fit(cv); if (!w) return; range += ((RANGE[hud.mode] || 600) - range) * 0.25; const s = w / 2 / range, x0 = hud.x || 0, z0 = hud.z || 0, t = THEMES.night, X = (x) => w / 2 + (x - x0) * s, Z = (z) => h / 2 + (z - z0) * s;
    c.fillStyle = t.deep; c.fillRect(0, 0, w, h);
    const R = range * 1.5 + 520; c.save(); c.setTransform(s * d, 0, 0, s * d, (w / 2 - x0 * s) * d, (h / 2 - z0 * s) * d); if (Math.hypot(x0, z0) < R) drawFront(c, t, 1 / s);
    for (const n of store.nations.values()) if (n.cells && Math.abs(n.x - x0) < R && Math.abs(n.z - z0) < R) { const r = store.relTo(n.id).status; drawNationIsland(c, n, t, 1 / s, r === 'peace' ? null : REL_COLOR[r]); if (range < 900) { c.fillStyle = 'rgba(12,45,56,.75)'; for (const b of n.buildings || []) { const q = (b.cx - 15.5) * 20, v = (b.cz - 15.5) * 20; c.fillRect(n.x + q - 7, n.z + v - 7, 14, 14); } } }
    c.restore();
    const me = store.mine(); c.setLineDash([4, 4]); c.strokeStyle = 'rgba(242,213,139,.5)'; c.lineWidth = 1; if (me) { c.beginPath(); c.arc(X(me.x), Z(me.z), TERRITORY_RADIUS * s, 0, 7); c.stroke(); } c.setLineDash([]);
    for (const k of hud.contacts?.length ? hud.contacts : store.contacts) { const x = X(k.x), y = Z(k.z); if (x < 3 || y < 3 || x > w - 3 || y > h - 3) continue; drawContact(c, k.kind || k.type, x, y, UNITS[k.kind || k.type]?.cls === 'soldier' ? 4 : 4.8, REL_COLOR[k.rel] || REL_COLOR.none); }
    if (me) { const dx = X(me.x) - w / 2, dy = Z(me.z) - h / 2, m = Math.max(Math.abs(dx), Math.abs(dy)), L = w / 2 - 9; if (m > L) { const k = L / m; c.save(); c.translate(w / 2 + dx * k, h / 2 + dy * k); c.rotate(Math.atan2(dy, dx) + Math.PI / 2); c.beginPath(); c.moveTo(0, -6); c.lineTo(5, 5); c.lineTo(-5, 5); c.closePath(); c.fillStyle = REL_COLOR.self; c.fill(); c.restore(); } }
    for (const m of store.liveMarks?.() || []) { // görünmeyen işaret kenarda ok olur
      const dx = X(m.x) - w / 2, dy = Z(m.z) - h / 2, L = w / 2 - 10, q = Math.max(Math.abs(dx), Math.abs(dy)); if (q <= L) { drawMark(c, w / 2 + dx, h / 2 + dy, 7, m.color, m.n); continue; }
      c.save(); c.translate(w / 2 + dx * L / q, h / 2 + dy * L / q); c.rotate(Math.atan2(dy, dx) + Math.PI / 2); c.beginPath(); c.moveTo(0, -7); c.lineTo(6, 5); c.lineTo(-6, 5); c.closePath(); c.fillStyle = m.color; c.strokeStyle = 'rgba(6,24,31,.9)'; c.lineWidth = 2; c.stroke(); c.fill(); c.restore();
    }
    drawArrow(c, w / 2, h / 2, 8, hud.yaw || 0);
    const bar = [50, 100, 200, 500, 1000].find((v) => v * s > w * 0.2) || 1000; c.fillStyle = '#fbf3dc'; c.fillRect(7, h - 9, bar * s, 3); c.font = `600 ${fpx(12)}px ${FONT}`; c.textAlign = 'left'; c.textBaseline = 'alphabetic'; c.fillText(bar >= 1000 ? '1 km' : bar + ' m', 7, h - 13);
  };
}
