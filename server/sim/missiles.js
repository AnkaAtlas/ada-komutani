// Güdümlü füze, torpido, bomba: snap'te görünen varlıklar.
import { WEAPONS, DAMAGE_MUL, FLARES, BUILDINGS } from '../../shared/config.js';
import { WEAPON_INDEX } from '../../shared/protocol.js';
import { relStatus } from '../world.js';
import { simOf, addEnt, removeEnt, emitBoom, queryUnits, setYPR } from './state.js';
import { sweepStatic, segUnit, distUnit, groundY, buildingAt, H } from './collide.js';
import { hurt, explode, damageBuilding } from './damage.js';

const G = 9.81, MAX_G = 38, SEEKER_COS = Math.cos(1.05);
/** cvx..: taşıyıcı hızı; d: birim yön; src: {owner,pid,nationId,name,ref}; tgt: {id} | {b,n} | {p} | null */
export function launch(world, wid, x, y, z, dx, dy, dz, cvx, cvy, cvz, src, mul, tgt = null, skipB = null) {
  const w = WEAPONS[wid], type = w.kind, e = addEnt(world, type, src.nationId, x, y, z);
  Object.assign(e, { sub: WEAPON_INDEX[wid], wid, w, owner: src.owner, pid: src.pid, name: src.name, ref: src.ref || null, mul, tgt: tgt?.id || 0, tb: tgt?.b || null, tn: tgt?.n || null, tp: tgt?.p || null, skipB, t: 0, life: w.life || 60, dist: 0, seq: -1, flare: null, sx: x, sz: z });
  if (type === 'missile') { const v0 = Math.max(0, cvx * dx + cvy * dy + cvz * dz) + 35; e.vx = dx * v0; e.vy = dy * v0; e.vz = dz * v0; const q = tgt?.id ? world.ents.get(tgt.id) : null; if (q) e.seq = q.flareAt > world.time - 0.5 ? q.flareSeq - 1 : q.flareSeq; }
  else if (type === 'torpedo') { const h = Math.hypot(dx, dz) || 1; e.y = -1.2; e.vx = dx / h * w.speed; e.vy = 0; e.vz = dz / h * w.speed; }
  else { e.vx = cvx; e.vy = cvy; e.vz = cvz; }
  face(e); return e;
}
function face(e) { const h = Math.hypot(e.vx, e.vz); if (h < 1e-3 && Math.abs(e.vy) < 1e-3) return; setYPR(e, Math.atan2(-e.vx, -e.vz), Math.atan2(e.vy, h), 0); }

export function stepGuided(world, dt) {
  const S = simOf(world), l = S.guided;
  for (let i = l.length - 1; i >= 0; i--) { const e = l[i]; e.t += dt; const f = e.type === 'missile' ? stepMissile : e.type === 'torpedo' ? stepTorpedo : stepBomb; f(world, S, e, dt); }
}
const D = { t: 0 };
/** Süpürülmüş yol üzerinde birliğe doğrudan isabet; en yakın birlik ya da null, t D.t'de */
function sweepUnits(world, S, e, ox, oy, oz, ex, ey, ez, low) {
  const q = queryUnits(S, ex, ez, 85, S.q2); let hit = null; D.t = 2;
  for (let i = 0; i < q.length; i++) { const u = q[i]; if (u.id === e.owner || u.hp <= 0 || relStatus(world, u.nationId, e.nationId) === 'self') continue; const t = segUnit(u, ox, oy, oz, ex, ey, ez, u.x, u.y, u.z, low); if (t >= 0 && t < D.t) { D.t = t; hit = u; } }
  return hit;
}
function detonate(world, e, x, y, z, unit, b, n, k) {
  const m = DAMAGE_MUL[e.w.kind]; if (unit) hurt(world, unit, e.w.dmg * e.mul * m[unit.armor], e); if (b) damageBuilding(world, n, b, e.w.dmg * e.mul * m.building, e.nationId, e);
  explode(world, x, y, z, e, unit, b, k); removeEnt(world, e);
}
const HK = () => (H.kind === 'water' ? 'water' : H.b ? 'building' : 'ground');

const T = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, u: null, r: 0 };
function target(world, e) {
  T.vx = T.vy = T.vz = 0; T.u = null; T.r = 0;
  if (e.flare) { T.x = e.flare.x; T.y = e.flare.y; T.z = e.flare.z; T.vy = -4; return true; }
  if (e.tgt) { const u = world.ents.get(e.tgt); if (!u || u.hp <= 0) { e.tgt = 0; return false; } T.x = u.x; T.y = u.y + u.hh; T.z = u.z; T.vx = u.vx; T.vy = u.vy; T.vz = u.vz; T.u = u; return true; }
  if (e.tb) { if (e.tb.hp <= 0 || !e.tn.buildings.includes(e.tb)) { e.tb = null; return false; } const p = e.tbp || (e.tbp = buildingAt(e.tn, e.tb)); T.x = p.x; T.y = p.y + BUILDINGS[e.tb.type].h * 0.4; T.z = p.z; return true; }
  if (e.tp) { T.x = e.tp[0]; T.y = e.tp[1]; T.z = e.tp[2]; return true; }
  return false;
}
function stepMissile(world, S, e, dt) {
  const w = e.w; if (e.t > e.life || e.y > 50000) { emitBoom(world, e.x, e.y, e.z, 3, 'air'); return removeEnt(world, e); }
  const N = 3, h = dt / N; let has = target(world, e); if (e.flare) e.flare.y -= 4 * dt;
  // Flare: her yeni atış için bir kez zar atılır. IR en duyarlı, radar (chaff etkisi) daha az, lazer hiç.
  if (T.u && T.u.flareSeq !== e.seq && e.w.seeker !== 'laser') {
    e.seq = T.u.flareSeq; const d = Math.hypot(T.x - e.x, T.y - e.y, T.z - e.z);
    if (world.time - T.u.flareAt < FLARES.life && d < 2500 && Math.random() < FLARES.fool * (w.seeker === 'ir' ? 1 : 0.6)) { e.flare = { x: T.x - T.vx * 0.15, y: T.y - 3, z: T.z - T.vz * 0.15 }; e.tgt = 0; has = target(world, e); }
  }
  let bx = T.x, by = T.y, bz = T.z;
  for (let k = 0; k < N; k++) {
    let v = Math.hypot(e.vx, e.vy, e.vz) || 1; const boost = e.t < Math.min(3, w.life * 0.35);
    // Motor: hızla azami hıza; sönünce sürükleme ile süzülme
    let nv = boost ? Math.min(w.speed, v + w.speed * 1.25 * h) : v - v * v * (0.09 / w.speed) * h; let ux = e.vx / v, uy = e.vy / v, uz = e.vz / v;
    if (has) {
      const rx = bx - e.x, ry = by - e.y, rz = bz - e.z, R = Math.hypot(rx, ry, rz) || 1, cos = (ux * rx + uy * ry + uz * rz) / R;
      if (cos < SEEKER_COS && e.t > 0.4 && R > 40) { e.tgt = 0; e.tb = null; e.tp = null; e.flare = null; has = false; }
      else {
        // Orantısal seyrüsefer: omega = N * (r x vbağıl)/r² ; kalkışta doğrudan yönelme eklenir
        const qx = T.vx - e.vx, qy = T.vy - e.vy, qz = T.vz - e.vz, R2 = R * R; let wx = (ry * qz - rz * qy) / R2 * 4, wy = (rz * qx - rx * qz) / R2 * 4, wz = (rx * qy - ry * qx) / R2 * 4;
        const pp = e.t < 0.9 || cos < 0.9 ? 2.5 : 0.3; wx += (uy * rz - uz * ry) / R * pp; wy += (uz * rx - ux * rz) / R * pp; wz += (ux * ry - uy * rx) / R * pp;
        const lim = Math.min(w.turn, MAX_G * G / v) * Math.min(1, v / (w.speed * 0.35) + (e.t < 0.9 ? 0.5 : 0)), m = Math.hypot(wx, wy, wz), s = m > lim ? lim / m : 1; wx *= s; wy *= s; wz *= s;
        ux += (wy * e.vz - wz * e.vy) / v * h; uy += (wz * e.vx - wx * e.vz) / v * h; uz += (wx * e.vy - wy * e.vx) / v * h; const n = Math.hypot(ux, uy, uz); ux /= n; uy /= n; uz /= n;
      }
    }
    if (nv < 60) nv = 60; e.vx = ux * nv; e.vy = uy * nv; e.vz = uz * nv;
    const ox = e.x, oy = e.y, oz = e.z, nx = ox + e.vx * h, ny = oy + e.vy * h, nz = oz + e.vz * h, tx2 = bx + T.vx * h, ty2 = by + T.vy * h, tz2 = bz + T.vz * h;
    const st = sweepStatic(world, ox, oy, oz, nx, ny, nz, e.skipB); if (st <= 1) { const kd = HK(), b = H.b, n = H.n; return detonate(world, e, ox + (nx - ox) * st, oy + (ny - oy) * st, oz + (nz - oz) * st, null, b, n, kd); }
    const hit = sweepUnits(world, S, e, ox, oy, oz, nx, ny, nz, 0); if (hit) { const t = D.t; return detonate(world, e, ox + (nx - ox) * t, oy + (ny - oy) * t, oz + (nz - oz) * t, hit, null, null, hit.armor === 'air' ? 'air' : 'vehicle'); }
    if (has && !e.tb && !e.tp) { // yaklaşma tapası: hedefe göre bağıl yolda en yakın nokta
      const ax = ox - bx, ay = oy - by, az = oz - bz, cx = nx - tx2 - ax, cy = ny - ty2 - ay, cz = nz - tz2 - az, L = cx * cx + cy * cy + cz * cz; let u = L > 0 ? -(ax * cx + ay * cy + az * cz) / L : 0;
      if (u < 1) { u = Math.max(0, u); const mx = ax + cx * u, my = ay + cy * u, mz = az + cz * u, miss = Math.hypot(mx, my, mz), body = T.u ? T.u.rad * 0.5 : 0; if (miss < w.splash * 0.75 + body) { const ut = T.u; if (ut) { const sx = T.x + mx, sy = T.y + my, sz = T.z + mz; return proxHit(world, e, ut, sx, sy, sz); } return detonate(world, e, nx, ny, nz, null, null, null, 'air'); } }
    }
    bx = tx2; by = ty2; bz = tz2; e.x = nx; e.y = ny; e.z = nz;
  }
  face(e);
}
function proxHit(world, e, u, x, y, z) { // T.u'nun tik başındaki konumuna göre: uzaklık doğru kalsın
  const R = e.w.splash, d = distUnit(u, x, y, z), f = d < R * 0.2 ? 1 : Math.max(0, 1 - (d - R * 0.2) / (R * 0.8)); hurt(world, u, e.w.dmg * e.mul * DAMAGE_MUL.missile[u.armor] * f, e); explode(world, x, y, z, e, u, null, 'air'); removeEnt(world, e);
}
function stepTorpedo(world, S, e, dt) {
  const w = e.w; if (e.dist > w.range) return removeEnt(world, e);
  if (target(world, e) && T.u) { // hafif akustik güdüm
    const yaw = Math.atan2(-e.vx, -e.vz); let d = Math.atan2(-(T.x - e.x), -(T.z - e.z)) - yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); if (Math.abs(d) < 0.9) { const y2 = yaw + Math.max(-0.14 * dt, Math.min(0.14 * dt, d)); e.vx = -Math.sin(y2) * w.speed; e.vz = -Math.cos(y2) * w.speed; } }
  const nx = e.x + e.vx * dt, nz = e.z + e.vz * dt, hit = sweepUnits(world, S, e, e.x, e.y, e.z, nx, e.y, nz, 4);
  if (hit && hit.cls === 'sea') return detonate(world, e, e.x + (nx - e.x) * D.t, 0, e.z + (nz - e.z) * D.t, hit, null, null, 'water');
  if (groundY(world, nx, nz) > e.y) return detonate(world, e, nx, 0, nz, null, null, null, 'water');
  e.dist += w.speed * dt; e.x = nx; e.z = nz; face(e);
}
function stepBomb(world, S, e, dt) {
  const g = G * e.w.gravity, nx = e.x + e.vx * dt, ny = e.y + e.vy * dt - 0.5 * g * dt * dt, nz = e.z + e.vz * dt; e.vy -= g * dt; if (e.t > 60) return removeEnt(world, e);
  const st = sweepStatic(world, e.x, e.y, e.z, nx, ny, nz), kd = HK(), b = H.b, n = H.n, hit = sweepUnits(world, S, e, e.x, e.y, e.z, nx, ny, nz, 0);
  if (hit && D.t < st) return detonate(world, e, e.x + (nx - e.x) * D.t, e.y + (ny - e.y) * D.t, e.z + (nz - e.z) * D.t, hit, null, null, 'vehicle');
  if (st <= 1) return detonate(world, e, e.x + (nx - e.x) * st, e.y + (ny - e.y) * st, e.z + (nz - e.z) * st, null, b, n, kd);
  e.x = nx; e.y = ny; e.z = nz; face(e);
}
/** Bana gelen (hedefi ben olan) en yakın füzenin çarpmasına kalan süre; yoksa Infinity */
export function incoming(world, e) { let b = Infinity; for (const m of simOf(world).guided) if (m.tgt === e.id) { const d = Math.hypot(m.x - e.x, m.y - e.y, m.z - e.z) / (Math.hypot(m.vx, m.vy, m.vz) + 60); if (d < b) b = d; } return b; }
