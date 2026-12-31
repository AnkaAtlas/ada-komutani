// Savunma binaları (korugan, uçaksavar, sahil topu, SAM), tehdit taraması ve radar temasları.
import { DEFENSE, WEAPONS, RADAR_RANGE, RADAR_SAM_BONUS, buildingLevelMul } from '../../shared/config.js';
import { relStatus, atWar, canDamage, isActive } from '../world.js';
import { simOf, branchMul, rnd, emitShot } from './state.js';
import { los, buildingAt, isFront } from './collide.js';
import { fireProj } from './projectiles.js';
import { launch } from './missiles.js';
import { leadAim, AIM, jitter, notifyLock, softness } from './ai.js';

export const LOW_ALT = 60, SCAN_R = 2100;
const powerOf = (n) => { const r = n.power?.ratio; return Number.isFinite(r) ? Math.max(0.2, Math.min(1, r)) : 1; };
export const hostileTo = (world, n, u) => { if (u.nationId === n.id || !u.nationId) return false; const st = relStatus(world, n.id, u.nationId); return (st === 'enemy' || atWar(world, n.id, u.nationId)) && canDamage(world, n.id, u.nationId, u.x, u.z); };

/** Her devlet 0.5 sn'de bir taranır (tiklere yayılır): menzildeki düşman birlikler. */
export function scanThreats(world) {
  const S = simOf(world), slot = S.tick % 10;
  for (const n of world.nations.values()) {
    if (n.id % 10 !== slot) continue;
    if (n.eliminated && !n.owner) { S.threats.delete(n.id); S.turrets.delete(n.id); continue; }
    let l = S.threats.get(n.id); if (l) l.length = 0; if (!S.units.length) continue;
    for (const u of S.units) { const dx = u.x - n.x, dz = u.z - n.z; if (dx * dx + dz * dz > SCAN_R * SCAN_R || u.hp <= 0 || u.nationId === n.id || (u.cls === 'soldier' && isFront(u.x, u.z))) continue; if (!hostileTo(world, n, u)) continue; if (!l) S.threats.set(n.id, l = []); l.push(u); }
  }
}
export function stepDefense(world, dt) {
  const S = simOf(world); scanThreats(world);
  for (const [id, l] of S.threats) { if (!l.length) { continue; } const n = world.nations.get(id); if (!n || (n.eliminated && !n.owner)) { S.threats.delete(id); S.turrets.delete(id); continue; } defend(world, S, n, l, dt); }
}
function defend(world, S, n, threats, dt) {
  const now = world.time, pw = powerOf(n); let radar = -1; let T = S.turrets.get(n.id); if (!T || T.size > n.buildings.length + 30) S.turrets.set(n.id, T = new Map());
  for (const b of n.buildings) {
    const def = DEFENSE[b.type]; if (!def || !isActive(world, b)) continue; if (radar < 0) radar = n.buildings.some((r) => r.type === 'radar' && isActive(world, r)) && pw > 0.35 ? 1 : 0;
    let t = T.get(b.id); if (!t || t.b !== b) T.set(b.id, t = { b, p: buildingAt(n, b), tgt: null, next: Math.random() * 0.4 + now, cd: 0, burst: 0, lockT: 0 });
    const range = def.range * (radar && def.targets[0] === 'air' ? RADAR_SAM_BONUS : 1), oy = t.p.y + def.muzzleY;
    if (now >= t.next) { // hedef seçimi kademeli
      t.next = now + 0.4 + Math.random() * 0.15; let best = null, bs = 1e9; const w = WEAPONS[def.weapon];
      for (const u of threats) {
        if (u.removed || u.hp <= 0 || u.protUntil > now || u.role === 'wreck' || !def.targets.includes(u.armor)) continue; if (u.armor === 'air' && (u.y < 6 || u.type === 'cargo')) continue;
        const d = Math.hypot(u.x - t.p.x, u.z - t.p.z), R = b.type === 'sam' && u.y < LOW_ALT ? range * 0.5 : range; if (d > R || (b.type === 'coastgun' && d < 45)) continue; const s = d - (u === t.tgt ? 60 : 0) + (u.role === 'parked' ? 200 : 0); if (s >= bs) continue;
        if (w.kind !== 'missile' && u.armor !== 'air' && !los(world, t.p.x, oy, t.p.z, u.x, u.y + Math.min(1.4, u.hh), u.z, b)) continue; best = u; bs = s;
      }
      if (best !== t.tgt) { t.tgt = best; t.lockT = 0; t.react = now + 0.5; }
    }
    const u = t.tgt; if (!u) continue; if (u.removed || u.hp <= 0) { t.tgt = null; continue; } if (now < t.react) continue;
    const w = WEAPONS[def.weapon], mul = buildingLevelMul(b.level) * branchMul(world, n.id, 'land'), src = t.src || (t.src = { owner: 0, pid: 0, nationId: n.id, wid: def.weapon, name: `${n.name} savunması`, ref: null });
    if (w.kind === 'missile') {
      t.lockT += dt * pw; const need = w.lock * (radar ? 0.75 : 1); if (now < t.cd) { t.lockT = Math.min(t.lockT, need * 0.5); continue; } notifyLock(world, u, null, t.lockT > need * 0.7 ? 'locked' : 'locking'); if (t.lockT < need) continue;
      const dx = u.x - t.p.x, dy = u.y + 8 - oy, dz = u.z - t.p.z, h = Math.hypot(dx, dz) || 1, el = Math.max(0.5, Math.atan2(dy, h)), c = Math.cos(el), vx = dx / h * c, vy = Math.sin(el), vz = dz / h * c;
      src.sx = t.p.x; src.sz = t.p.z; launch(world, def.weapon, t.p.x + vx * 3, oy + vy * 3, t.p.z + vz * 3, vx, vy, vz, 0, 0, 0, src, mul, { id: u.id }, b); emitShot(world, def.weapon, 0, n.id, t.p.x, oy, t.p.z, vx * 40, vy * 40, vz * 40); t.cd = now + 60 / w.rpm / pw; t.lockT = 0; continue;
    }
    if (now < t.cd) continue; const h = u.cls === 'soldier' ? 1 : u.hh, soft = softness(world, u);
    leadAim(t.p.x, oy, t.p.z, u.x, u.y + h, u.z, u.vx, u.vy, u.vz, w.speed, w.gravity); jitter(w.spread * (u.pid ? 0.8 + soft * 0.35 : 1));
    if (!(t.burst > 0)) t.burst = w.rpm > 100 ? 5 + (Math.random() * 6 | 0) : 1;
    fireProj(world, null, def.weapon, t.p.x + AIM.x * 2, oy + AIM.y * 2, t.p.z + AIM.z * 2, AIM.x * w.speed, AIM.y * w.speed, AIM.z * w.speed, src, mul, 0, b); t.burst--; t.cd = now + (t.burst > 0 ? Math.max(dt, 60 / w.rpm) : w.rpm > 100 ? rnd(0.7, 1.4) : 60 / w.rpm * rnd(1, 1.2)) / pw;
  }
}

// ---------- Radar temasları (1 Hz) ----------
const ONBOARD = { fighter: 3000, bomber: 1800, heli: 1600, destroyer: 3000, patrol: 1400 };
/** u, n devletinin radarında görünür mü */
export function radarSees(world, n, u) {
  for (const b of n.buildings) { if (b.type !== 'radar' || !isActive(world, b) || powerOf(n) < 0.3) continue; const p = buildingAt(n, b), R = RADAR_RANGE * (1 + 0.15 * (b.level - 1)) * (u.armor === 'air' && u.y < LOW_ALT ? 0.5 : 1); if ((u.x - p.x) ** 2 + (u.z - p.z) ** 2 < R * R) return true; } return false;
}
export function stepContacts(world) {
  const S = simOf(world), all = [...S.players.values()]; if (!all.length) return;
  for (const p of all) {
    if ((S.tick + p.session.accountId * 7) % 20) continue; const n = world.nations.get(p.session.nationId); if (!n) continue; const me = world.ents.get(p.session.vehId || p.session.entId), list = [], radars = [n]; for (const o of world.nations.values()) if (o.id !== n.id && o.buildings.some((b) => b.type === 'radar') && ['ally', 'self'].includes(relStatus(world, n.id, o.id))) radars.push(o);
    for (const u of S.units) {
      if (relStatus(world, n.id, u.nationId) === 'self' || u.hp <= 0 || u === me) continue; const big = u.cls !== 'soldier' && u.cls !== 'land'; const d = Math.hypot(u.x - p.x, u.z - p.z);
      let see = d < (u.cls === 'soldier' ? 110 : u.cls === 'land' ? 260 : 800); if (!see && big) { const R = me ? ONBOARD[me.type] || 0 : 0; see = d < R * (u.armor === 'air' && u.y < LOW_ALT ? 0.5 : 1) || radars.some((r) => radarSees(world, r, u)); } if (!see) continue;
      list.push({ id: u.id, type: u.type, x: Math.round(u.x), y: Math.round(u.y), z: Math.round(u.z), nationId: u.nationId, rel: relStatus(world, n.id, u.nationId) });
    }
    if (list.length || p.contactsN) p.session.send({ t: 'contacts', list }); p.contactsN = list.length;
  }
}

// ---------- Oyuncunun kilitlemesi: kurbana uyarı ----------
const MISSILE_OF = { fighter: 'aam', destroyer: 'destroyer_sam' };
export function stepPlayerLocks(world) {
  const S = simOf(world); if (S.tick % 5) return;
  for (const p of S.players.values()) {
    const e = world.ents.get(p.session.vehId || p.session.entId); if (!e) continue; const wid = e.type === 'player' ? (p.weapon === 'manpads' ? 'manpads' : null) : MISSILE_OF[e.type]; if (!wid || (e.ammo && !(e.ammo[wid] > 0))) { p.aimId = 0; continue; }
    const w = WEAPONS[wid]; let dx, dy, dz; if (e.cls === 'plane') { dx = -2 * (e.qx * e.qz + e.qw * e.qy); dy = -2 * (e.qy * e.qz - e.qw * e.qx); dz = -(1 - 2 * (e.qx * e.qx + e.qy * e.qy)); } else { const y = e.ay + (e.cls === 'soldier' ? 0 : Math.atan2(2 * (e.qw * e.qy + e.qx * e.qz), 1 - 2 * (e.qy * e.qy + e.qx * e.qx))), c = Math.cos(e.ap); dx = -Math.sin(y) * c; dy = Math.sin(e.ap); dz = -Math.cos(y) * c; }
    let b = null, bc = 0.975; for (const u of S.units) { if (u.armor !== 'air' || relStatus(world, e.nationId, u.nationId) === 'self' || u.y < 3) continue; const x = u.x - e.x, y = u.y + u.hh - e.y - 1.4, z = u.z - e.z, d = Math.hypot(x, y, z); if (d > w.range) continue; const c = (x * dx + y * dy + z * dz) / d; if (c > bc && canDamage(world, e.nationId, u.nationId, u.x, u.z)) { bc = c; b = u; } }
    if (!b) { p.aimId = 0; continue; } if (p.aimId !== b.id) { p.aimId = b.id; p.aimT = world.time; } notifyLock(world, b, e, world.time - p.aimT > w.lock ? 'locked' : 'locking');
  }
}
