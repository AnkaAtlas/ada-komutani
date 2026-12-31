// Yoldaki filo: gemiler deniz rotasını izler, piyadeler güvertede durur, oyuncu gemiye binebilir. Yalnız izlenirken gerçek varlıktır.
import { addEnt, removeEnt, placeEnt, gridMove, setYPR, rot, V, F, rnd, simOf } from './state.js';
import { groundY, natInfo } from './collide.js';
import { initVehicle, shipRoute } from './ai.js';

export const DECK_MAX = null, HIRED_MAX = null;
const HOLD = 14, SLOTS = { rifleman: 1, jeep: 3, apc: 5, tank: 6 }, LAND = ['rifleman', 'jeep', 'apc', 'tank'];
/** Güvertedeki yer (gemi uzayı): üç sıra */
const slot = (i) => { const k = i % 18; return [((k % 3) - 1) * 1.7, 0.62, -9.6 + Math.floor(k / 3) * 2.1]; };
export const landCount = (u) => LAND.reduce((s, t) => s + (u[t] || 0), 0);

// ---------- Rota ----------
/** Adaların çevresinden dolanan yol: {p:[[x,z,s]], len} ; endR: hedefe bu uzaklıkta biter */
export function seaPath(world, from, to, endR) {
  const a = Math.atan2(to.z - from.z, to.x - from.x), s0 = natInfo(world, from).landR + 125, c = Math.cos(a), s = Math.sin(a), gx = to.x - c * endR, gz = to.z - s * endR; let x = from.x + c * s0, z = from.z + s * s0, len = 0; const p = [[x, z, 0]];
  for (let i = 0; i < 80; i++) { const r = shipRoute(world, x, z, gx, gz, 110), nx = r.x, nz = r.z, d = Math.hypot(nx - x, nz - z); if (d < 1) break; len += d; x = nx; z = nz; p.push([x, z, len]); if (Math.hypot(gx - x, gz - z) < 1) break; }
  if (Math.hypot(gx - x, gz - z) > 1) { len += Math.hypot(gx - x, gz - z); p.push([gx, gz, len]); } return { p, len: Math.max(1, len) };
}
const PT = { x: 0, z: 0 };
export function pathAt(path, s) { const p = path.p; s = Math.max(0, Math.min(path.len, s)); let i = 1; while (i < p.length - 1 && p[i][2] < s) i++; const a = p[i - 1], b = p[i] || a, k = b[2] > a[2] ? (s - a[2]) / (b[2] - a[2]) : 0; PT.x = a[0] + (b[0] - a[0]) * k; PT.z = a[1] + (b[1] - a[1]) * k; return PT; }

// ---------- Filo ----------
/** Kara birliklerini gemi ambarına paylaştırır */
function fill(left, cap = HOLD) { const h = {}; for (const t of ['tank', 'apc', 'jeep', 'rifleman']) while (left[t] > 0 && cap >= SLOTS[t]) { left[t]--; cap -= SLOTS[t]; h[t] = (h[t] || 0) + 1; } return h; }
export function convoyUp(world, r, from) {
  const u = r.units, left = { ...u }, land = landCount(u), list = [], hired = !(u.landing > 0) && land > 0, needL = Math.ceil(land / HOLD), L = hired ? (HIRED_MAX != null ? Math.min(HIRED_MAX, needL) : needL) : (u.landing || 0); r.conv = [];
  for (let i = 0; i < L; i++) list.push('landing'); for (let i = 0; i < (u.destroyer || 0); i++) list.push('destroyer'); for (let i = 0; i < (u.patrol || 0); i++) list.push('patrol'); for (let i = 0; i < (u.heli || 0); i++) list.push('heli');
  let k = 0; for (const t of list) { const i = k++, side = i ? (i % 2 ? 1 : -1) * Math.ceil(i / 2) : 0, e = addEnt(world, t, from.id, r.x, t === 'heli' ? 55 : 0, r.z, 0, { role: 'raid', ref: r, hired: hired && t === 'landing' }); initVehicle(e, { spd: 0 }); if (t === 'landing') e.ai.hold = fill(left); e.flags |= F.DRIVEN | (t === 'heli' ? F.AIR : 0); r.conv.push({ e, off: side * (t === 'destroyer' ? 150 : 55), back: t === 'destroyer' ? 90 : Math.abs(side) * 30, yaw: null }); }
  stepConvoy(world, r, 0);
}
export function convoyDown(world, r) { if (!r.conv) return; for (const c of r.conv) removeEnt(world, c.e); r.conv = null; }
/** Filoyu rotadaki yerine koyar; hız, istemcide akıcı hareket için konum farkından gelir */
export function stepConvoy(world, r, dt) {
  const S = simOf(world), s = (r.k || 0) * r.path.len; for (let i = r.conv.length - 1; i >= 0; i--) {
    const c = r.conv[i], e = c.e; if (e.removed) { r.conv.splice(i, 1); continue; } const q = s - c.back, a = pathAt(r.path, q - 14), ax = a.x, az = a.z, b = pathAt(r.path, q + 14), bx = b.x, bz = b.z; if (Math.hypot(bx - ax, bz - az) > 1) { const y = Math.atan2(-(bx - ax), -(bz - az)); if (c.yaw === null) c.yaw = y; else { const d = Math.atan2(Math.sin(y - c.yaw), Math.cos(y - c.yaw)); c.yaw += Math.max(-0.35 * dt, Math.min(0.35 * dt, d)); } }
    const m = pathAt(r.path, q), yaw = c.yaw ?? 0; let x = m.x + Math.cos(yaw) * c.off, z = m.z - Math.sin(yaw) * c.off; if (e.cls === 'sea' && groundY(world, x, z) > -3) { x = m.x; z = m.z; } // yan sıra sığlığa taşarsa rotaya gir
    if (c.x !== undefined) { const k = Math.min(1, dt * 2); x = c.x + (x - c.x) * (c.fresh ? 1 : k) + (m.x - c.mx) * (c.fresh ? 0 : 1 - k); z = c.z + (z - c.z) * (c.fresh ? 1 : k) + (m.z - c.mz) * (c.fresh ? 0 : 1 - k); c.fresh = false; } if (dt > 0) { e.vx = (x - e.x) / dt; e.vz = (z - e.z) / dt; const v = Math.hypot(e.vx, e.vz); if (v > 60) e.vx = e.vz = 0; } c.x = x; c.z = z; c.mx = m.x; c.mz = m.z; if (dt > 0) { e.x = x; e.z = z; gridMove(S, e); } else placeEnt(world, e, x, e.y, z); setYPR(e, yaw, 0, 0); e.th = 0.6; e.ai.yaw = yaw; e.stirAt = world.time;
  }
}

// ---------- Güverte ----------
/** Çıkarma gemilerinin ambarındaki piyadeleri güvertede gösterir; yalnız görüntüdür, vurulamaz */
export function stepDecks(world) {
  const S = simOf(world), D = S.decks || (S.decks = new Map());
  for (const r of S.raids) for (const e of r.conv ? r.conv.map((c) => c.e) : r.ents) if (e.type === 'landing' && !e.removed && e.ai?.hold && !D.has(e)) D.set(e, []);
  for (const [ship, men] of D) {
    const want = ship.removed || !ship.ai?.hold ? 0 : (DECK_MAX != null ? Math.min(DECK_MAX, ship.ai.hold.rifleman || 0) : (ship.ai.hold.rifleman || 0)); while (men.length > want) removeEnt(world, men.pop()); if (ship.removed || !ship.ai?.hold) { D.delete(ship); continue; }
    while (men.length < want) men.push(addEnt(world, 'rifleman', ship.nationId, ship.x, 1, ship.z, 0, { role: 'deck', protUntil: 1e18, face: rnd(-0.5, 0.5) })); for (let i = 0; i < men.length; i++) seat(world, S, men[i], ship, i, men[i].face);
  }
}
function seat(world, S, e, ship, i, face = 0) {
  const o = slot(i), yaw = Math.atan2(2 * (ship.qw * ship.qy + ship.qx * ship.qz), 1 - 2 * (ship.qy * ship.qy + ship.qx * ship.qx)) + face; rot(ship, ship.type === 'landing' ? o[0] : 0, ship.type === 'landing' ? o[1] : ship.hh * 0.9, ship.type === 'landing' ? o[2] : ship.hl * 0.3); e.x = ship.x + V.x; e.y = ship.y + V.y; e.z = ship.z + V.z; e.vx = ship.vx; e.vy = 0; e.vz = ship.vz; e.ay = yaw; e.qx = e.qz = 0; e.qy = Math.sin(yaw / 2); e.qw = Math.cos(yaw / 2); e.stirAt = world.time; gridMove(S, e);
}
/** Oyuncuyu gemide taşır. Gemisi batarsa ya da yoksa başka bir çıkarma gemisine geçer; hiç yoksa null */
export function carry(world, r, e, w) {
  const S = simOf(world), L = (r.conv ? r.conv.map((c) => c.e) : r.ents).filter((x) => !x.removed && x.cls === 'sea' && (x.type !== 'landing' || x.ai.hold || r.kind === 'trip')); if (!w.ship || w.ship.removed || !L.includes(w.ship)) w.ship = L.find((x) => x.type === 'landing') || L[0] || null; if (!w.ship) return null; seat(world, S, e, w.ship, 20); e.protUntil = world.time + 2; return w.ship;
}
