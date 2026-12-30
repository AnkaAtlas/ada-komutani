// Deniz haritası çizimi: tablet haritası, mini harita ve ada planı ortak kullanır. Kuzey (-Z) yukarıdadır.
import { CELL, GRID, ISLAND_SPAN, FRONT_RADIUS, UNITS } from '../../../shared/config.js';
import { frontHeight, footprintSize } from '../../../shared/terrain.js';
import { BUILDING_ICONS, EMBLEMS } from './assets.js';
import { inkOn } from './dom.js';

const H = ISLAND_SPAN / 2;
const pathCache = new WeakMap(); // cells dizisi -> {fill, edge, sum}
/** Kare dizisinden dolgu ve kıyı yolu (yerel metre, ada merkezi 0,0). Diziler yerinde değişirse toplam da denetlenir. */
export function islandPaths(cells) {
  let sum = 0; for (let i = 0; i < cells.length; i++) sum += cells[i] * (i + 1);
  let c = pathCache.get(cells); if (c && c.sum === sum) return c;
  const fill = new Path2D(), edge = new Path2D(), at = (x, z) => x >= 0 && z >= 0 && x < GRID && z < GRID && cells[z * GRID + x];
  for (let z = 0; z < GRID; z++) for (let x = 0; x < GRID; x++) {
    if (!at(x, z)) continue; const X = x * CELL - H, Z = z * CELL - H;
    if (!at(x - 1, z)) { let e = x; while (at(e + 1, z)) e++; fill.rect(X, Z, (e - x + 1) * CELL, CELL + 0.4); }
    if (!at(x, z - 1)) { edge.moveTo(X, Z); edge.lineTo(X + CELL, Z); } if (!at(x, z + 1)) { edge.moveTo(X, Z + CELL); edge.lineTo(X + CELL, Z + CELL); }
    if (!at(x - 1, z)) { edge.moveTo(X, Z); edge.lineTo(X, Z + CELL); } if (!at(x + 1, z)) { edge.moveTo(X + CELL, Z); edge.lineTo(X + CELL, Z + CELL); }
  }
  c = { fill, edge, sum }; pathCache.set(cells, c); return c;
}

/** Yürüyen kareler ile eş yükselti eğrileri */
function contour(f, r, step, level) {
  const p = new Path2D(), n = Math.ceil(r * 2 / step), g = []; for (let j = 0; j <= n; j++) { g[j] = []; for (let i = 0; i <= n; i++) g[j][i] = f(-r + i * step, -r + j * step) - level; }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const a = g[j][i], b = g[j][i + 1], c = g[j + 1][i + 1], d = g[j + 1][i], x = -r + i * step, y = -r + j * step, pts = [];
    if (a > 0 !== b > 0) pts.push([x + step * a / (a - b), y]); if (b > 0 !== c > 0) pts.push([x + step, y + step * b / (b - c)]);
    if (d > 0 !== c > 0) pts.push([x + step * d / (d - c), y + step]); if (a > 0 !== d > 0) pts.push([x, y + step * a / (a - d)]);
    for (let k = 0; k + 1 < pts.length; k += 2) { p.moveTo(...pts[k]); p.lineTo(...pts[k + 1]); }
  }
  return p;
}
let front = null;
export function frontPaths() {
  if (front) return front;
  const coast = new Path2D(); // kıyı: ışın boyunca y=0 noktası
  for (let i = 0; i <= 180; i++) { const a = i / 180 * Math.PI * 2; let d = FRONT_RADIUS * 1.2; while (d > 100 && frontHeight(Math.cos(a) * d, Math.sin(a) * d) < 0) d -= 3; if (i) coast.lineTo(Math.cos(a) * d, Math.sin(a) * d); else coast.moveTo(Math.cos(a) * d, Math.sin(a) * d); }
  coast.closePath();
  front = { coast, lines: [7, 11, 15, 19].map((l) => contour(frontHeight, 330, 12, l)) }; return front;
}

export const THEMES = {
  chart: { deep: '#d9e6e3', shoal: ['#c3dad8', '#aeced0', '#97bfc4'], line: '#6f9ea6', land: '#ecd49a', coast: '#5a4a24', hill: '#b8954e', ink: '#0d2a35' },
  night: { deep: '#0d3340', shoal: ['#124251', '#195464', '#226878'], line: '#2f7c8b', land: '#d9bd7c', coast: '#4b3d1c', hill: '#a58549', ink: '#fff' },
};
/** ctx dönüşümü dünya metresine ayarlıyken su bantları + ada. px: bir pikselin metre karşılığı */
export function drawIslandShape(ctx, edge, fill, t, px, bands = [150, 95, 48]) {
  ctx.lineCap = ctx.lineJoin = 'round';
  bands.forEach((w, i) => { ctx.strokeStyle = t.line; ctx.lineWidth = w + 2 * px; ctx.stroke(edge); ctx.strokeStyle = t.shoal[i]; ctx.lineWidth = w; ctx.stroke(edge); if (!i) { ctx.fillStyle = t.shoal[0]; } });
  ctx.fillStyle = t.land; ctx.fill(fill);
}
export function drawFront(ctx, t, px) {
  const f = frontPaths(); drawIslandShape(ctx, f.coast, f.coast, t, px, [230, 150, 70]);
  ctx.strokeStyle = t.hill; ctx.lineWidth = Math.max(px * 0.9, 1); for (const l of f.lines) ctx.stroke(l);
  ctx.strokeStyle = t.coast; ctx.lineWidth = px * 1.4; ctx.stroke(f.coast);
}
export function drawNationIsland(ctx, n, t, px, relColor) {
  if (!n.cells) return; const p = islandPaths(n.cells); ctx.save(); ctx.translate(n.x, n.z);
  drawIslandShape(ctx, p.edge, p.fill, t, px);
  ctx.strokeStyle = relColor || t.coast; ctx.lineWidth = Math.max(px * (relColor ? 2.6 : 1.4), 3); ctx.stroke(p.edge); ctx.restore();
}

const emblemPaths = []; const iconPaths = {};
export function drawEmblem(ctx, i, x, y, s, color) {
  const e = EMBLEMS[i] || EMBLEMS[0], p = emblemPaths[i] ||= { f: e.f && new Path2D(e.f), s: e.s && new Path2D(e.s) };
  ctx.save(); ctx.translate(x - s / 2, y - s / 2); ctx.scale(s / 32, s / 32); ctx.fillStyle = ctx.strokeStyle = color; ctx.lineWidth = 3.4; ctx.lineCap = 'round'; if (p.f) ctx.fill(p.f, 'evenodd'); if (p.s) ctx.stroke(p.s); ctx.restore();
}
export function drawBuildingIcon(ctx, type, x, y, s, color) {
  const p = iconPaths[type] ||= new Path2D(BUILDING_ICONS[type] || BUILDING_ICONS.hq); ctx.save(); ctx.translate(x - s / 2, y - s / 2); ctx.scale(s / 24, s / 24); ctx.fillStyle = color; ctx.fill(p, 'evenodd'); ctx.restore();
}
/** Binaların tabanları; ctx ada yereline (metre) ayarlı. */
export function drawBuildings(ctx, n, { icons = true, sel = 0, hover = 0, now = 0, px = 1 } = {}) {
  for (const b of n.buildings || []) {
    const [w, d] = footprintSize(b.type, b.rot), x = b.cx * CELL - H, z = b.cz * CELL - H, W = w * CELL, D = d * CELL, m = 1.6;
    const busy = b.doneAt > now, dead = b.hp <= 0;
    ctx.fillStyle = dead ? '#7c2a22' : busy ? '#7d8d86' : b.type === 'hq' ? n.color : '#24505b'; ctx.fillRect(x + m, z + m, W - 2 * m, D - 2 * m);
    if (b.type === 'airbase') { ctx.fillStyle = '#4b5a5e'; const v = b.rot & 1; if (v) ctx.fillRect(x + m, z + (b.rot === 1 ? D * 0.45 : D * 0.05), W - 2 * m, D * 0.5); else ctx.fillRect(x + (b.rot === 0 ? W * 0.05 : W * 0.45), z + m, W * 0.5, D - 2 * m); }
    if (sel === b.id || hover === b.id) { ctx.strokeStyle = sel === b.id ? '#d6461f' : '#0d2a35'; ctx.lineWidth = Math.max(2 * px, 2); ctx.strokeRect(x + m, z + m, W - 2 * m, D - 2 * m); }
    if (icons) drawBuildingIcon(ctx, b.type, x + W / 2, z + D / 2, Math.min(W, D) * 0.62, b.type === 'hq' ? inkOn(n.color) : '#f3e6c4');
    if (b.hp < b.maxHp) { ctx.fillStyle = '#0d2a35'; ctx.fillRect(x + m, z + D - m - 3, W - 2 * m, 3); ctx.fillStyle = '#ef4136'; ctx.fillRect(x + m, z + D - m - 3, (W - 2 * m) * Math.max(0, b.hp / b.maxHp), 3); }
  }
}

const CLS = {}; for (const k in UNITS) CLS[k] = UNITS[k].cls;
/** Temas işareti (ekran pikseli): hava ^, deniz gövde, kara kare, füze nokta */
export function drawContact(ctx, type, x, y, s, color, yaw) {
  const c = CLS[type] || type; ctx.fillStyle = color; ctx.strokeStyle = 'rgba(6,24,31,.85)'; ctx.lineWidth = 1.5; ctx.beginPath();
  if (c === 'plane' || c === 'heli' || c === 'air') { ctx.moveTo(x, y - s); ctx.lineTo(x + s * 0.9, y + s * 0.8); ctx.lineTo(x, y + s * 0.3); ctx.lineTo(x - s * 0.9, y + s * 0.8); }
  else if (c === 'sea' || c === 'ship') { ctx.moveTo(x - s * 1.3, y - s * 0.3); ctx.lineTo(x + s * 1.3, y - s * 0.3); ctx.lineTo(x + s * 0.8, y + s * 0.6); ctx.lineTo(x - s * 0.8, y + s * 0.6); }
  else if (c === 'land') ctx.rect(x - s * 0.8, y - s * 0.6, s * 1.6, s * 1.2);
  else if (c === 'crate') { ctx.moveTo(x, y - s); ctx.lineTo(x + s, y); ctx.lineTo(x, y + s); ctx.lineTo(x - s, y); }
  else ctx.arc(x, y, s * 0.62, 0, 7);
  ctx.closePath(); ctx.stroke(); ctx.fill();
}
/** Ben: yönlü ok (yaw>0 saat yönünün tersi) */
export function drawArrow(ctx, x, y, s, yaw, color = '#d6461f') {
  ctx.save(); ctx.translate(x, y); ctx.rotate(-yaw); ctx.beginPath(); ctx.moveTo(0, -s); ctx.lineTo(s * 0.72, s * 0.85); ctx.lineTo(0, s * 0.45); ctx.lineTo(-s * 0.72, s * 0.85); ctx.closePath(); ctx.fillStyle = color; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.6; ctx.lineJoin = 'round'; ctx.stroke(); ctx.fill(); ctx.restore();
}
/** Harita işareti: ucu yeri gösteren iğne; n varsa numarası */
export function drawMark(ctx, x, y, s, color, n) {
  ctx.save(); ctx.lineJoin = 'round'; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - s * 0.72, y - s * 1.05); ctx.arc(x, y - s * 1.5, s * 0.85, Math.PI * 0.82, Math.PI * 2.18); ctx.closePath(); ctx.strokeStyle = 'rgba(6,24,31,.9)'; ctx.lineWidth = 2.4; ctx.stroke(); ctx.fillStyle = color; ctx.fill();
  if (n) { ctx.fillStyle = '#08222b'; ctx.font = `700 ${Math.round(s * 1.35)}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(n), x, y - s * 1.45); } else { ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x, y - s * 1.5, s * 0.34, 0, 7); ctx.fill(); } ctx.restore();
}
/** Tuvali CSS boyutuna eşler; [ctx,w,h] döner */
export function fit(cv, max = 2) {
  const w = cv.clientWidth, hh = cv.clientHeight, d = Math.min(max, devicePixelRatio || 1); if (cv.width !== Math.round(w * d) || cv.height !== Math.round(hh * d)) { cv.width = Math.round(w * d); cv.height = Math.round(hh * d); }
  const ctx = cv.getContext('2d'); ctx.setTransform(d, 0, 0, d, 0, 0); return [ctx, w, hh, d];
}
/** Tuval yazıları arayüz ölçeğiyle büyür */
export const fpx = (n) => Math.round(Math.max(11, n * (parseFloat(document.documentElement.style.fontSize) || 16) / 16 * 1.04) * 10) / 10;
export const FONT = 'Bahnschrift, "DIN Alternate", "Roboto Condensed", "Segoe UI", sans-serif';
export const SEA_FONT = '"Sitka Text", Sitka, "Palatino Linotype", Georgia, serif';
