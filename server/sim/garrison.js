// Garnizon: savaşta ve izlenirken stoktan sınırlı sayıda savunma birliği. Stoktan yalnız ölünce düşer.
import { UNITS, UNIT_TYPES } from '../../shared/config.js';
import { unitSpawn, homeSpawn } from '../../shared/terrain.js';
import { activeBuilding } from '../world.js';
import { simOf, addEnt, removeEnt, rnd, F, seenBy } from './state.js';
import { groundY, natInfo, pushOut, supportY } from './collide.js';
import { initSoldier, initVehicle, stepUnitAI } from './ai.js';

export const GARRISON_MAX = null;
const grp = (t) => { const c = UNITS[t].cls; return c === 'soldier' || c === 'land' || c === 'sea' ? c : 'air'; };
const ORDER = UNIT_TYPES.filter((t) => t !== 'cargo').sort((a, b) => UNITS[b].cost - UNITS[a].cost);

export function stepGarrison(world, dt) {
  const S = simOf(world), now = world.time;
  for (const n of world.nations.values()) {
    let g = S.garrisons.get(n.id);
    if (n.eliminated && !n.owner) { if (g) { for (const e of g.m) removeEnt(world, e); S.garrisons.delete(n.id); } continue; }
    if ((n.id + S.tick) % 20 === 0) g = review(world, S, n, g, now); if (!g) continue;
    for (let i = 0; i < g.m.length; i++) { const e = g.m[i]; if (e.removed) { g.m[i--] = g.m[g.m.length - 1]; g.m.pop(); continue; } stepUnitAI(world, e, dt); }
  }
  for (const [id, g] of S.garrisons) if (!world.nations.has(id)) { for (const e of g.m) removeEnt(world, e); S.garrisons.delete(id); }
}
function review(world, S, n, g, now) {
  const th = S.threats.get(n.id); let hot = false, air = false, sea = false; if (th) for (const u of th) { if (u.removed) continue; const d = Math.hypot(u.x - n.x, u.z - n.z); if (d < 1300) { hot = true; if (d < 1100 && (u.cls === 'sea' || u.armor === 'air')) sea = sea || u.cls === 'sea'; air = true; } }
  const seen = seenBy(S, n.x, n.z, hot || (g && now - g.hotAt < 25) ? 1500 : 1100); if (!seen || !Object.values(n.units).some((c) => c > 0)) { if (g) { for (const e of g.m) removeEnt(world, e); S.garrisons.delete(n.id); } return null; }
  if (!g) S.garrisons.set(n.id, g = { m: [], hotAt: -1e9 }); if (hot) g.hotAt = now; const alert = now - g.hotAt < 25;
  const cap = { soldier: alert ? (GARRISON_MAX?.soldier ?? Infinity) : 4, land: alert ? (GARRISON_MAX?.land ?? Infinity) : 1, sea: alert && (sea || air) ? (GARRISON_MAX?.sea ?? Infinity) : alert ? 1 : 0, air: alert ? (GARRISON_MAX?.air ?? Infinity) : 0 }, out = {}, by = { soldier: 0, land: 0, sea: 0, air: 0 };
  for (const e of g.m) { if (e.removed) continue; out[e.type] = (out[e.type] || 0) + 1; const k = grp(e.type); if (out[e.type] > (n.units[e.type] || 0) || ++by[k] > cap[k]) { out[e.type]--; if (e.cls === 'plane' || e.cls === 'heli' || now - e.hurtAt > 4) { removeEnt(world, e); } } }
  let made = 0; for (const t of ORDER) { const k = grp(t); while (by[k] < cap[k] && (n.units[t] || 0) > (out[t] || 0) && made < 20) { const e = spawn(world, S, n, g, t); if (!e) break; out[t] = (out[t] || 0) + 1; by[k]++; made++; } }
  // Devriye hedefleri
  const L = natInfo(world, n).landR, foe = th?.find((u) => !u.removed && u.hp > 0 && Math.hypot(u.x - n.x, u.z - n.z) < 700); g.ang = (g.ang || Math.random() * 6) + 0.08;
  for (const e of g.m) {
    const a = e.ai; if (e.removed) continue; if (e.cls === 'soldier' || e.cls === 'land') { if (now > (a.goalAt || 0) || a.wet) { a.wet = false; a.goalAt = now + rnd(9, 20); const f = foe && groundY(world, foe.x, foe.z) > 1 ? foe : null; if (f && Math.random() < 0.7) { a.gx = f.x + rnd(-15, 15); a.gz = f.z + rnd(-15, 15); a.run = true; } else { const q = rnd(0, 6.283), r = Math.sqrt(Math.random()) * (L - 18), x = n.x + Math.cos(q) * r, z = n.z + Math.sin(q) * r; a.run = alert; if (groundY(world, x, z) > 2) { a.gx = x; a.gz = z; } } } }
    else if (e.cls === 'sea') { const f = th?.find((u) => !u.removed && u.cls === 'sea' && Math.hypot(u.x - n.x, u.z - n.z) < 1300); if (f) { const d = Math.hypot(f.x - e.x, f.z - e.z) || 1; a.gx = f.x + (e.x - f.x) / d * 260; a.gz = f.z + (e.z - f.z) / d * 260; a.arrive = 60; } else if (Math.hypot(a.gx - e.x, a.gz - e.z) < 60 || now > (a.goalAt || 0)) { a.goalAt = now + 60; const q = Math.atan2(e.z - n.z, e.x - n.x) + 0.7; a.gx = n.x + Math.cos(q) * (L + 170); a.gz = n.z + Math.sin(q) * (L + 170); a.arrive = 25; } a.pad = 60; }
    else { const q = g.ang + e.id; const r = e.cls === 'heli' ? L + 40 : 650; a.gx = n.x + Math.cos(q) * r; a.gz = n.z + Math.sin(q) * r; a.gy = 240; if (e.cls === 'heli' && !a.t && foe) { a.gx = foe.x; a.gz = foe.z; } }
  }
  return g;
}
function spawn(world, S, n, g, t) {
  const u = UNITS[t], b = activeBuilding(world, n, u.from); let s; if (u.cls === 'soldier') { const h = b ? unitSpawn(n, b, t) : null, q = homeSpawn(n); s = h || { x: q[0], y: q[1], z: q[2], yaw: q[3] }; } else { if (!b) return null; s = unitSpawn(n, b, t); if (!s) return null; }
  let x = s.x, z = s.z, y = s.y; if (u.cls === 'soldier') { x += rnd(-5, 5); z += rnd(-5, 5); } else if (u.cls === 'sea') { const k = g.m.filter((e) => e.cls === 'sea').length * 45; const d = Math.hypot(x - n.x, z - n.z) || 1; x += (x - n.x) / d * k; z += (z - n.z) / d * k; }
  if (u.cls !== 'sea') { const o = pushOut(world, x, z, u.size[0] / 2 + 0.3, y); x = o.x; z = o.z; if (groundY(world, x, z) < 1.8) { x = s.x; z = s.z; } if (u.cls === 'soldier' || u.cls === 'land') y = supportY(world, x, z, y); }
  const R = Math.max(u.size[0], u.size[2]) * 0.7; if (u.cls !== 'soldier') for (const e of S.units) if (e.cls !== 'soldier' && Math.abs(e.x - x) < 60 && Math.abs(e.z - z) < 60 && Math.hypot(e.x - x, e.z - z) < R + e.hl && Math.abs(e.y - y) < 12) return null; // çıkış dolu
  const e = addEnt(world, t, n.id, x, y, z, s.yaw, { role: 'garrison' }); if (u.cls === 'soldier') initSoldier(e, { rpg: Math.random() < 0.25 }); else { initVehicle(e, { spd: 0 }); if (u.cls === 'plane') { e.ai.mode = 'takeoff'; e.flags |= F.GEAR; } } g.m.push(e); return e;
}
