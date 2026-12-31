// Cephe Adası: AI takımları, ara sıra araç, ikmal uçağı ve sandıklar.
import { CRATE_REWARD, WEAPONS } from '../../shared/config.js';
import { frontSpawn } from '../../shared/terrain.js';
import { WEAPON_INDEX } from '../../shared/protocol.js';
import { relStatus, isActiveAI } from '../world.js';
import { simOf, addEnt, removeEnt, rnd, pick, setFlag, F, seenBy, gridMove } from './state.js';
import { groundY, insideBox, supportY } from './collide.js';
import { initSoldier, initVehicle, stepUnitAI } from './ai.js';
import { reward } from './damage.js';
import { armiesOf } from './army.js';
import { deps } from './deps.js';

export const FRONT_MIN = 14, FRONT_MAX = 40;
export const frontOf = (S) => S.front || (S.front = { squads: [], nextWave: 0, nextVeh: 0, kills: 0, pool: [], poolAt: 0, asleep: false });
const dry = (r) => { for (let i = 0; i < 12; i++) { const a = Math.random() * 6.283, d = Math.sqrt(Math.random()) * r, x = Math.cos(a) * d, z = Math.sin(a) * d, g = groundY(null, x, z); if (g > 2 && !insideBox(null, x, g + 1, z, -1)) return [x, z]; } return [0, 20]; };

function nations(world, F1) { // o sıralarda cephede olan 4 aktif AI devleti; zamanla değişir
  if (world.time > F1.poolAt || !F1.pool.length || F1.pool.some((id) => id && !isActiveAI(world, world.nations.get(id)))) {
    F1.poolAt = world.time + 150; const l = []; for (const n of world.nations.values()) if (isActiveAI(world, n)) l.push(n.id); F1.pool = []; while (F1.pool.length < 4 && l.length) F1.pool.push(l.splice((Math.random() * l.length) | 0, 1)[0]); if (!F1.pool.length) F1.pool = [0];
  } return F1.pool;
}
function goal(world, S, sq) {
  sq.until = world.time + rnd(25, 45); const near = []; for (const p of S.players.values()) { const e = world.ents.get(p.session.entId); if (!e || e.x * e.x + e.z * e.z > 300 * 300 || relStatus(world, sq.nationId, e.nationId) === 'ally') continue; let c = 0; for (const u of S.units) if (u.ai && u.nationId !== e.nationId && Math.hypot(u.x - e.x, u.z - e.z) < 110) c++; if (c < 4) near.push(e); }
  if (near.length && Math.random() < 0.7) { const e = pick(near), a = Math.random() * 6.283, r = rnd(35, 60); sq.gx = e.x + Math.cos(a) * r; sq.gz = e.z + Math.sin(a) * r; if (groundY(world, sq.gx, sq.gz) > 1.8) return; }
  const foes = F_FOE(world, S, sq); if (foes && Math.random() < 0.55) { sq.gx = foes.x + rnd(-20, 20); sq.gz = foes.z + rnd(-20, 20); if (groundY(world, sq.gx, sq.gz) > 1.8) return; } [sq.gx, sq.gz] = dry(190);
}
function F_FOE(world, S, sq) { for (let i = 0; i < 6; i++) { const u = S.units[(Math.random() * S.units.length) | 0]; if (u && u.cls === 'soldier' && u.nationId !== sq.nationId && u.x * u.x + u.z * u.z < 280 * 280 && relStatus(world, sq.nationId, u.nationId) !== 'ally') return u; } return null; }

function spawnSquad(world, S, F1, size) {
  let at = null, bd = -1; for (let k = 0; k < 8; k++) { const s = frontSpawn(); let d = 1e9; for (const p of S.obs) d = Math.min(d, Math.hypot(p.x - s[0], p.z - s[2])); if (d > 95 && d < 230) d += 300; if (d > bd) { bd = d; at = s; } } if (S.obs.length && bd < 60) return 0;
  const cnt = {}; for (const id of nations(world, F1)) cnt[id] = 0; for (const u of S.units) if (u.role === 'front' && u.nationId in cnt) cnt[u.nationId]++; const nid = F1.pool.slice().sort((a, b) => cnt[a] - cnt[b] + (Math.random() - 0.5))[0], sq = { id: S.squadId++, nationId: nid, gx: 0, gz: 0, until: 0, m: [] }; let n = 0;
  for (let i = 0; i < size; i++) {
    let x = at[0], z = at[2]; for (let k = 0; k < 6; k++) { const q = at[0] + rnd(-7, 7), w = at[2] + rnd(-7, 7), g = groundY(world, q, w); if (g > 1.6 && !insideBox(world, q, g + 1, w, -0.5)) { x = q; z = w; break; } }
    const e = addEnt(world, 'rifleman', nid, x, groundY(world, x, z), z, Math.atan2(x, z), { role: 'front', ref: sq }); initSoldier(e, { rpg: Math.random() < 0.1, ox: rnd(-9, 9), oz: rnd(-9, 9) }); if (e.ai.rpg) e.sub = WEAPON_INDEX.rpg; e.protUntil = world.time + 1; sq.m.push(e); n++;
  } F1.squads.push(sq); return n;
}
export function stepFront(world, dt) {
  const S = simOf(world), F1 = frontOf(S), now = world.time, army = armiesOf(S).size, watched = army > 0 || seenBy(S, 0, 0, 1500); let men = 0, veh = 0; for (const u of S.units) if (u.role === 'front') u.cls === 'soldier' ? men++ : veh++;
  const online = S.players.size, target = Math.min(FRONT_MAX, FRONT_MIN + (online + army) * 5);
  if (now >= F1.nextWave) { F1.nextWave = now + rnd(2, 5); if (men < target) for (let k = 0; k < (men < target * 0.5 ? 3 : 1) && men < target; k++) men += spawnSquad(world, S, F1, Math.min(target - men, 3 + (Math.random() * 3 | 0))); }
  if (!watched) return; // kimse görmüyor: askerler oldukları yerde bekler
  if (now >= F1.nextVeh) { const first = !F1.nextVeh; F1.nextVeh = now + rnd(70, 130); if (!first && online && veh < (online > 3 ? 3 : 2)) { const nid = pick(nations(world, F1)), s = frontSpawn(); if (S.obs.every((p) => Math.hypot(p.x - s[0], p.z - s[2]) > 100)) { const e = addEnt(world, Math.random() < 0.65 ? 'jeep' : 'apc', nid, s[0], s[1], s[2], Math.atan2(s[0], s[2]), { role: 'front' }); initVehicle(e, {}); [e.ai.gx, e.ai.gz] = dry(170); } } }
  for (let i = F1.squads.length - 1; i >= 0; i--) {
    const sq = F1.squads[i]; let k = 0, cx = 0, cz = 0; for (const e of sq.m) if (!e.removed) { sq.m[k++] = e; cx += e.x; cz += e.z; } sq.m.length = k; if (!k) { F1.squads.splice(i, 1); continue; }
    if (now > sq.until || Math.hypot(cx / k - sq.gx, cz / k - sq.gz) < 14) { goal(world, S, sq); for (const e of sq.m) { e.ai.gx = sq.gx + e.ai.ox; e.ai.gz = sq.gz + e.ai.oz; } } else for (const e of sq.m) if (e.ai.wet) { e.ai.wet = false; e.ai.gx = sq.gx * 0.6; e.ai.gz = sq.gz * 0.6; }
  }
  for (let i = S.units.length - 1; i >= 0; i--) { const u = S.units[i]; if (!u || u.role !== 'front') continue; if (u.cls === 'land' && (Math.hypot(u.ai.gx - u.x, u.ai.gz - u.z) < 14 || now > (u.ai.goalAt || 0))) { u.ai.goalAt = now + 40; [u.ai.gx, u.ai.gz] = dry(180); } stepUnitAI(world, u, dt); }
}

// ---------- İkmal ----------
export function stepSupply(world, dt) {
  const S = simOf(world), now = world.time;
  if (!S.players.size) S.supplyAt = 0; else if (!S.supplyAt) S.supplyAt = now + rnd(70, 110); // ilk uçak oyuncu gelince erken gelir
  else if (now >= S.supplyAt) { S.supplyAt = now + rnd(240, 360); sendCargo(world); }
  for (let i = S.units.length - 1; i >= 0; i--) {
    const e = S.units[i]; if (!e || e.type !== 'cargo') continue; const a = e.ai, L = Math.hypot(e.x, e.z); e.x += e.vx * dt; e.z += e.vz * dt; gridMove(S, e); a.age += dt;
    if (a.left > 0 && e.x * a.ux + e.z * a.uz > a.next) { a.next += rnd(38, 60); a.left--; dropCrate(world, e.x, e.y - 3, e.z, e.vx * 0.12, e.vz * 0.12); }
    if ((L > 3600 && a.age > 10) || a.age > 90) removeEnt(world, e);
  }
  for (let i = S.crates.length - 1; i >= 0; i--) {
    const c = S.crates[i]; if (now - c.born > 260) { removeEnt(world, c); continue; } if (c.fall) { const g = Math.max(-0.3, supportY(world, c.x, c.z, c.y)); c.vy = -7; const k = Math.max(0, 1 - 1.2 * dt); c.vx *= k; c.vz *= k; c.y += c.vy * dt; c.x += c.vx * dt; c.z += c.vz * dt; if (c.y <= g) { c.y = g; c.vx = c.vy = c.vz = 0; c.fall = false; setFlag(c, F.CHUTE | F.AIR, false); } }
    if (c.y > Math.max(0, groundY(world, c.x, c.z)) + 6) continue; for (const p of S.players.values()) { const e = world.ents.get(p.session.vehId || p.session.entId); if (!e || e.hp <= 0) continue; const R = e.cls === 'soldier' ? 3.2 : 3 + e.hl; if (Math.abs(e.y - c.y) < 5 && Math.hypot(e.x - c.x, e.z - c.z) < R) { take(world, p, e, c); break; } }
  }
}
export function sendCargo(world) {
  const S = simOf(world), a = Math.random() * 6.283, ux = -Math.cos(a), uz = -Math.sin(a), e = addEnt(world, 'cargo', 0, Math.cos(a) * 3000, 240, Math.sin(a) * 3000, Math.atan2(-ux, -uz), { role: 'cargo' });
  e.vx = ux * 130; e.vz = uz * 130; e.flags |= F.AIR | F.DRIVEN; e.th = 0.8; const n = 3 + (Math.random() * 3 | 0); e.ai = { ux, uz, left: n, next: -(n - 1) * 24 - 20, age: 0 }; S.lastCargo = e.id;
  world.out.news('İkmal uçağı Cephe Adası’na yaklaşıyor: paraşütlü sandıklar atılacak!', 'event', []); world.out.all({ t: 'banner', title: 'İkmal uçağı', text: 'Cephe Adası’na sandık atılıyor. İlk ulaşan alır!', kind: 'event' }); return e;
}
export function dropCrate(world, x, y, z, vx = 0, vz = 0) { return addEnt(world, 'crate', 0, x, y, z, Math.random() * 6.283, { vx, vz, fall: true, flags: F.CHUTE | F.AIR }); }
function take(world, p, e, c) {
  removeEnt(world, c); deps.event(world, world.nations.get(p.session.nationId), 'crate'); reward(world, p, Math.round(rnd(CRATE_REWARD[0], CRATE_REWARD[1]) / 10) * 10, 'İkmal sandığı', c);
  if (Math.random() < 0.45) { if (e.cls === 'soldier') { p.mag = {}; p.reserve = {}; p.reloadUntil = 0; } else for (const w of e.def.weapons) e.ammo[w] = Math.max(e.ammo[w], Math.round(WEAPONS[w].ammo * 0.7)); e.hp = Math.max(e.hp, e.maxHp * (e.cls === 'soldier' ? 1 : 0.6)); p.youDirty = true; }
}
