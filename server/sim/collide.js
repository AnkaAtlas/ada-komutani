// Arazi, siper ve bina kutuları ile çarpışma: süpürme, görüş hattı, itme, destek yüksekliği.
import { FRONT_RADIUS, LAND_Y, GRID, CELL, ISLAND_SPAN } from '../../shared/config.js';
import { FRONT_BOXES, FRONT_PROPS, frontHeight, heightAt, slotAt, buildingBoxes, buildingPose, footprintSize } from '../../shared/terrain.js';
import { nationAtSlot } from '../world.js';
import { simOf, rotInv, F } from './state.js';

// ---------- Cephe yükseklik tablosu (fbm her çağrıda pahalı) ----------
const FR = FRONT_RADIUS * 1.35, FR2 = FR * FR, ST = 2, N = Math.ceil(FR * 2 / ST) + 2; let tab = null, frontMax = 0;
function buildTab() { tab = new Float32Array(N * N); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const h = frontHeight(i * ST - FR, j * ST - FR); tab[j * N + i] = h; if (h > frontMax) frontMax = h; } }
function frontY(x, z) {
  if (!tab) buildTab(); const u = (x + FR) / ST, v = (z + FR) / ST, i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * N + i;
  return (tab[k] * (1 - a) + tab[k + 1] * a) * (1 - b) + (tab[k + N] * (1 - a) + tab[k + N + 1] * a) * b;
}
export const isFront = (x, z) => x * x + z * z < FR2;
export function groundY(world, x, z) { return x * x + z * z < FR2 ? frontY(x, z) : heightAt(x, z, (s) => nationAtSlot(world, s)); }

// ---------- Kutular ----------
const mk = (o, extra) => ({ x: o.x, y: o.y, z: o.z, c: Math.cos(o.yaw), s: Math.sin(o.yaw), hx: o.hx, hy: o.hy, hz: o.hz, r: Math.hypot(o.hx, o.hz), st: 0, ...extra });
const FC = 32, FN = Math.ceil(FR * 2 / FC); const fgrid = Array.from({ length: FN * FN }, () => []); let stamp = 1;
export const FBOX = FRONT_BOXES.map((b, i) => mk(b, { prop: FRONT_PROPS[i], b: null, n: null }));
for (const b of FBOX) { const m = b.r + 4.5; for (let j = Math.floor((b.z - m + FR) / FC); j <= Math.floor((b.z + m + FR) / FC); j++) for (let i = Math.floor((b.x - m + FR) / FC); i <= Math.floor((b.x + m + FR) / FC); i++) if (i >= 0 && j >= 0 && i < FN && j < FN) fgrid[j * FN + i].push(b); }
const EMPTY = [];
/** (x,z) çevresindeki (≤4.5 m) aday kutular */
export function boxesAt(world, x, z) {
  if (isFront(x, z)) { const i = Math.floor((x + FR) / FC), j = Math.floor((z + FR) / FC); return fgrid[j * FN + i] || EMPTY; }
  const s = slotAt(x, z), n = s < 0 ? null : nationAtSlot(world, s); return n ? natInfo(world, n).boxes : EMPTY;
}
/** Devletin kutu önbelleği; binalar değişince yenilenir. */
export function natInfo(world, n) {
  const S = simOf(world); let c = S.nat.get(n.id); if (c && c.tick === S.tick && c.list === n.buildings && c.len === n.buildings.length) return c;
  let sig = n.buildings.length; for (const b of n.buildings) sig = (Math.imul(sig, 31) + b.id * 7919 + b.cx * 97 + b.cz * 13 + b.rot) | 0;
  if (!c || c.sig !== sig) {
    const boxes = [], pads = [];
    for (const b of n.buildings) {
      for (const o of buildingBoxes(n, b)) boxes.push(mk(o, { b, n }));
      if (b.type === 'helipad') { const p = buildingPose(n, b); pads.push({ x: p.x, z: p.z, h: 20, top: LAND_Y + 1 }); }
    }
    c = { tick: 0, sig, boxes, pads, landR: c?.landR || 0, landAt: c?.landAt ?? -1e9 }; S.nat.set(n.id, c);
  }
  c.tick = S.tick; c.list = n.buildings; c.len = n.buildings.length;
  if (world.time - c.landAt > 10) { c.landAt = world.time; let m = 0; for (let i = 0; i < n.cells.length; i++) if (n.cells[i]) { const d = Math.hypot((i % GRID + 0.5) * CELL - ISLAND_SPAN / 2, (((i / GRID) | 0) + 0.5) * CELL - ISLAND_SPAN / 2); if (d > m) m = d; } c.landR = m + 14; }
  return c;
}
/** Binanın dünya konumu + yarım boyları (kenara uzaklık için) */
export function buildingAt(n, b) { const p = buildingPose(n, b), [w, d] = footprintSize(b.type, b.rot); p.hw = w * CELL / 2; p.hd = d * CELL / 2; return p; }
export const distToBuilding = (n, b, x, z) => { const p = buildingAt(n, b); return Math.hypot(Math.max(0, Math.abs(x - p.x) - p.hw), Math.max(0, Math.abs(z - p.z) - p.hd)); };

/** Doğru parçası - kutu; giriş t ya da -1. g: kutuyu büyütme (negatifse küçültme). */
export function segB(b, ox, oy, oz, dx, dy, dz, g = 0) {
  const wx = ox - b.x, wz = oz - b.z; let t0 = 0, t1 = 1, p, d, h, a, e;
  p = b.c * wx - b.s * wz; d = b.c * dx - b.s * dz; h = b.hx + g; if (h <= 0) return -1;
  if (d < 1e-9 && d > -1e-9) { if (p > h || p < -h) return -1; } else { a = (-h - p) / d; e = (h - p) / d; if (a > e) { const q = a; a = e; e = q; } if (a > t0) t0 = a; if (e < t1) t1 = e; if (t0 > t1) return -1; }
  p = b.s * wx + b.c * wz; d = b.s * dx + b.c * dz; h = b.hz + g; if (h <= 0) return -1;
  if (d < 1e-9 && d > -1e-9) { if (p > h || p < -h) return -1; } else { a = (-h - p) / d; e = (h - p) / d; if (a > e) { const q = a; a = e; e = q; } if (a > t0) t0 = a; if (e < t1) t1 = e; if (t0 > t1) return -1; }
  p = oy - b.y; d = dy; h = b.hy + (g < 0 ? g : 0); if (h <= 0) return -1;
  if (d < 1e-9 && d > -1e-9) { if (p > h || p < -h) return -1; } else { a = (-h - p) / d; e = (h - p) / d; if (a > e) { const q = a; a = e; e = q; } if (a > t0) t0 = a; if (e < t1) t1 = e; if (t0 > t1) return -1; }
  return t0;
}
/** Kutu yüzeyine uzaklık (içerideyse 0) */
export function distBox(b, x, y, z) { const wx = x - b.x, wz = z - b.z; return Math.hypot(Math.max(0, Math.abs(b.c * wx - b.s * wz) - b.hx), Math.max(0, Math.abs(y - b.y) - b.hy), Math.max(0, Math.abs(b.s * wx + b.c * wz) - b.hz)); }

/** Son süpürmenin sonucu. kind: sand | water | building | metal */
export const H = { t: 2, kind: '', b: null, n: null };
/** Arazi + kutu süpürmesi. @returns t (0..1) ya da 2 */
export function sweepStatic(world, ox, oy, oz, ex, ey, ez, skipB = null, noWater = false) {
  const dx = ex - ox, dy = ey - oy, dz = ez - oz; H.t = 2; H.kind = ''; H.b = null; H.n = null;
  const mx = (ox + ex) / 2, mz = (oz + ez) / 2, half = Math.hypot(dx, dz) / 2, lowY = oy < ey ? oy : ey;
  if (Math.hypot(mx, mz) - half < FR) {
    if (!tab) buildTab();
    if (lowY < frontMax + 12) {
      const st = ++stamp, x0 = Math.max(0, Math.floor((Math.min(ox, ex) + FR) / FC)), x1 = Math.min(FN - 1, Math.floor((Math.max(ox, ex) + FR) / FC)), z0 = Math.max(0, Math.floor((Math.min(oz, ez) + FR) / FC)), z1 = Math.min(FN - 1, Math.floor((Math.max(oz, ez) + FR) / FC));
      const L = half * 2, nx = L > 1e-6 ? -dz / L : 0, nz = L > 1e-6 ? dx / L : 0, wide = x1 > x0 && z1 > z0 && L > 1e-6;
      for (let j = z0; j <= z1; j++) for (let i = x0; i <= x1; i++) {
        if (wide && Math.abs(((i + 0.5) * FC - FR - ox) * nx + ((j + 0.5) * FC - FR - oz) * nz) > 23) continue;
        const l = fgrid[j * FN + i];
        for (let k = 0; k < l.length; k++) { const b = l[k]; if (b.st === st) continue; b.st = st; const t = segB(b, ox, oy, oz, dx, dy, dz); if (t >= 0 && t < H.t) { H.t = t; H.kind = b.prop.type === 'container' || b.prop.type === 'tower' ? 'metal' : b.prop.type === 'sandbag' ? 'sand' : 'building'; } }
      }
      if (lowY < frontMax) terrain(world, ox, oy, oz, dx, dy, dz, half * 2, true);
    }
  } else {
    if (lowY < 45) {
      const s = slotAt(mx, mz), n = s < 0 ? null : nationAtSlot(world, s);
      if (n) {
        const l = natInfo(world, n).boxes;
        for (let k = 0; k < l.length; k++) { const b = l[k]; if (b.b === skipB && skipB) continue; const R = b.r + half, qx = b.x - mx, qz = b.z - mz; if (qx * qx + qz * qz > R * R) continue; const t = segB(b, ox, oy, oz, dx, dy, dz); if (t >= 0 && t < H.t) { H.t = t; H.kind = 'building'; H.b = b.b; H.n = n; } }
        if (lowY < LAND_Y) terrain(world, ox, oy, oz, dx, dy, dz, half * 2, false);
      }
    }
  }
  if (!noWater && oy > 0 && ey <= 0) { const t = oy / (oy - ey); if (t < H.t) { H.t = t; H.kind = 'water'; H.b = null; } }
  return H.t;
}
function terrain(world, ox, oy, oz, dx, dy, dz, L, front) {
  const n = Math.min(40, Math.max(2, Math.ceil(L / 5))); let pt = 0;
  for (let i = 0; i <= n; i++) {
    const t = i / n; if (t > H.t) return; const x = ox + dx * t, z = oz + dz * t, y = oy + dy * t;
    if (!front && y >= LAND_Y) { pt = t; continue; }
    if (y < groundY(world, x, z)) {
      let a = pt, b = t; for (let k = 0; k < 6 && b > a; k++) { const m = (a + b) / 2; if (oy + dy * m < groundY(world, ox + dx * m, oz + dz * m)) b = m; else a = m; }
      if (b < H.t) { H.t = b; H.kind = oy + dy * b < -0.3 ? 'water' : 'sand'; H.b = null; } return;
    }
    pt = t;
  }
}
/** Görüş hattı açık mı */
export const los = (world, ax, ay, az, bx, by, bz, skipB = null) => sweepStatic(world, ax, ay, az, bx, by, bz, skipB, true) > 1;

const LO = { x: 0, y: 0, z: 0 }, LD = { x: 0, y: 0, z: 0 };
/** Doğru parçası - birlik (p: birliğin sınanan konumu). Asker dik silindir, araç gerçek yönelimli kutu. low: kutuyu aşağı uzatma (torpido). */
export function segUnit(e, ox, oy, oz, ex, ey, ez, px, py, pz, low = 0) {
  const dx = ex - ox, dy = ey - oy, dz = ez - oz; let t0 = 0, t1 = 1;
  if (e.cls === 'soldier') {
    const h = e.flags & F.CROUCH ? 1.25 : 1.8, r2 = 0.13, fx = ox - px, fz = oz - pz, a = dx * dx + dz * dz, b = fx * dx + fz * dz, c = fx * fx + fz * fz - r2;
    if (a < 1e-9) { if (c > 0) return -1; } else { const D = b * b - a * c; if (D < 0) return -1; const s = Math.sqrt(D); t0 = Math.max(0, (-b - s) / a); t1 = Math.min(1, (-b + s) / a); if (t0 > t1) return -1; }
    const p = oy - py; if (dy < 1e-9 && dy > -1e-9) return p >= 0 && p <= h ? t0 : -1;
    let u = -p / dy, v = (h - p) / dy; if (u > v) { const q = u; u = v; v = q; } if (u > t0) t0 = u; if (v < t1) t1 = v; return t0 > t1 ? -1 : t0;
  }
  rotInv(e, ox - px, oy - py, oz - pz, LO); rotInv(e, dx, dy, dz, LD);
  let p = LO.x, d = LD.x, h = e.hw, a, b;
  if (d < 1e-9 && d > -1e-9) { if (p > h || p < -h) return -1; } else { a = (-h - p) / d; b = (h - p) / d; if (a > b) { const q = a; a = b; b = q; } if (a > t0) t0 = a; if (b < t1) t1 = b; if (t0 > t1) return -1; }
  p = LO.z; d = LD.z; h = e.hl;
  if (d < 1e-9 && d > -1e-9) { if (p > h || p < -h) return -1; } else { a = (-h - p) / d; b = (h - p) / d; if (a > b) { const q = a; a = b; b = q; } if (a > t0) t0 = a; if (b < t1) t1 = b; if (t0 > t1) return -1; }
  p = LO.y; d = LD.y; h = e.hh * 2;
  if (d < 1e-9 && d > -1e-9) { if (p > h || p < -low) return -1; } else { a = (-low - p) / d; b = (h - p) / d; if (a > b) { const q = a; a = b; b = q; } if (a > t0) t0 = a; if (b < t1) t1 = b; if (t0 > t1) return -1; }
  return t0;
}
/** Noktanın birlik gövdesine uzaklığı */
export function distUnit(e, x, y, z) {
  if (e.cls === 'soldier') return Math.hypot(Math.max(0, Math.hypot(x - e.x, z - e.z) - 0.35), Math.max(0, e.y - y, y - e.y - 1.8));
  rotInv(e, x - e.x, y - e.y, z - e.z, LO); return Math.hypot(Math.max(0, Math.abs(LO.x) - e.hw), Math.max(0, -LO.y, LO.y - e.hh * 2), Math.max(0, Math.abs(LO.z) - e.hl));
}
/** Daireyi kutulardan iter; sonucu O'ya yazar. y: ayak yüksekliği (üstünde duruyorsa itilmez). */
export const O = { x: 0, z: 0, hit: false };
export function pushOut(world, x, z, r, y) {
  O.x = x; O.z = z; O.hit = false; const l = boxesAt(world, x, z);
  for (let k = 0; k < l.length; k++) {
    const b = l[k]; if (y > b.y + b.hy - 0.4 || y + 1.6 < b.y - b.hy) continue; const wx = O.x - b.x, wz = O.z - b.z, R = b.r + r; if (wx * wx + wz * wz > R * R) continue;
    const lx = b.c * wx - b.s * wz, lz = b.s * wx + b.c * wz, qx = lx < -b.hx ? -b.hx : lx > b.hx ? b.hx : lx, qz = lz < -b.hz ? -b.hz : lz > b.hz ? b.hz : lz, nx = lx - qx, nz = lz - qz, d2 = nx * nx + nz * nz; if (d2 >= r * r) continue;
    let ox, oz; if (d2 > 1e-9) { const d = Math.sqrt(d2), q = (r - d) / d; ox = nx * q; oz = nz * q; } else { const ex = b.hx - Math.abs(lx), ez = b.hz - Math.abs(lz); if (ex < ez) { ox = (lx < 0 ? -1 : 1) * (ex + r); oz = 0; } else { ox = 0; oz = (lz < 0 ? -1 : 1) * (ez + r); } }
    O.x += b.c * ox + b.s * oz; O.z += -b.s * ox + b.c * oz; O.hit = true;
  }
  return O;
}
/** Nokta, küçültülmüş bir kutunun içinde mi */
export function insideBox(world, x, y, z, shrink) {
  const l = boxesAt(world, x, z);
  for (let k = 0; k < l.length; k++) { const b = l[k], wx = x - b.x, wz = z - b.z; if (Math.abs(b.c * wx - b.s * wz) < b.hx - shrink && Math.abs(b.s * wx + b.c * wz) < b.hz - shrink && Math.abs(y - b.y) < b.hy - 0.3) return b; }
  return null;
}
/** Yol, küçültülmüş kutulardan birini deliyor mu */
export function pathBlocked(world, ox, oy, oz, ex, ey, ez, shrink) {
  const dx = ex - ox, dy = ey - oy, dz = ez - oz, test = (l) => { for (let k = 0; k < l.length; k++) if (segB(l[k], ox, oy, oz, dx, dy, dz, -shrink) >= 0) return true; return false; };
  const a = boxesAt(world, ox, oz), b = boxesAt(world, ex, ez), m = boxesAt(world, (ox + ex) / 2, (oz + ez) / 2);
  return test(a) || (b !== a && test(b)) || (m !== a && m !== b && test(m));
}
/** Ayağın basabileceği yüzey: arazi, çatı, pist */
export function supportY(world, x, z, y) {
  let g = groundY(world, x, z); const l = boxesAt(world, x, z);
  for (let k = 0; k < l.length; k++) { const b = l[k], top = b.y + b.hy; if (top <= g || y < top - 1) continue; const wx = x - b.x, wz = z - b.z; if (Math.abs(b.c * wx - b.s * wz) < b.hx + 0.4 && Math.abs(b.s * wx + b.c * wz) < b.hz + 0.4) g = top; }
  if (!isFront(x, z)) { const s = slotAt(x, z), n = s < 0 ? null : nationAtSlot(world, s); if (n) for (const p of natInfo(world, n).pads) if (p.top > g && Math.abs(x - p.x) < p.h && Math.abs(z - p.z) < p.h) g = p.top; }
  return g;
}
