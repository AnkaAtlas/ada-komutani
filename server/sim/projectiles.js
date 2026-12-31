// Güdümsüz mermiler (bullet, shell, rocket): havuzlu, süpürülmüş isabet.
import { WEAPONS, DAMAGE_MUL, HEADSHOT_MUL } from '../../shared/config.js';
import { relStatus } from '../world.js';
import { simOf, queryBox, HIST, emitHit, emitShot, F } from './state.js';
import { sweepStatic, segUnit, H } from './collide.js';
import { hurt, explode, damageBuilding } from './damage.js';

const G = 9.81, MAX_PROJ = 100000;
/** Mermi ekler. Hız toplamdır (taşıyıcı dahil). lag: gecikme telafisi (tik). src: {owner,pid,nationId,name?,ref?} */
export function addProj(world, wid, x, y, z, vx, vy, vz, src, mul = 1, lag = 0, skipB = null) {
  const S = simOf(world); if (S.proj.length >= MAX_PROJ) return null; const w = WEAPONS[wid], p = S.pool.pop() || {};
  p.wid = wid; p.w = w; p.x = x; p.y = y; p.z = z; p.sx = x; p.sz = z; p.vx = vx; p.vy = vy; p.vz = vz; p.g = G * w.gravity; p.left = w.range * 1.15; p.owner = src.owner; p.pid = src.pid; p.nationId = src.nationId; p.name = src.name; p.ref = src.ref || null; p.inf = !!src.inf; p.mul = mul; p.lag = lag; p.skipB = skipB; p.ttl = 12;
  S.proj.push(p); return p;
}
/** Mermi + 'shot' yayını. Çok hızlı atan silahta (>1000/dk) üç atıştan biri izli gösterilir. */
export function fireProj(world, e, wid, x, y, z, vx, vy, vz, src, mul, lag, skipB) {
  const p = addProj(world, wid, x, y, z, vx, vy, vz, src, mul, lag, skipB); if (!p) return null;
  if (WEAPONS[wid].rpm > 1000 && e && e.tr++ % 3) return p;
  emitShot(world, wid, e ? e.id : 0, src.nationId, x, y, z, vx, vy, vz); return p;
}

export function stepProjectiles(world, dt) {
  const S = simOf(world), l = S.proj;
  for (let i = l.length - 1; i >= 0; i--) { const p = l[i]; if (!stepOne(world, S, p, dt)) { p.skipB = p.ref = null; S.pool.push(p); const last = l.pop(); if (last !== p) l[i] = last; } }
}
function stepOne(world, S, p, dt) {
  const w = p.w, ox = p.x, oy = p.y, oz = p.z, ex = ox + p.vx * dt, ey = oy + p.vy * dt - 0.5 * p.g * dt * dt, ez = oz + p.vz * dt; p.vy -= p.g * dt;
  let best = sweepStatic(world, ox, oy, oz, ex, ey, ez, p.skipB), kind = H.kind, hb = H.b, hn = H.n, hit = null, prox = false;
  const q = queryBox(S, Math.min(ox, ex) - 60, Math.min(oz, ez) - 60, Math.max(ox, ex) + 60, Math.max(oz, ez) + 60, S.q2), dx = ex - ox, dy = ey - oy, dz = ez - oz, len = Math.hypot(dx, dy, dz), k0 = (S.hi - p.lag + HIST * 2) % HIST * 3, k1 = (S.hi - p.lag - 1 + HIST * 2) % HIST * 3;
  for (let i = 0; i < q.length; i++) {
    const e = q[i]; if (e.id === p.owner || e.hp <= 0 || relStatus(world, e.nationId, p.nationId) === 'self') continue;
    // Hedefin (geçmişteki) konumu; mermi hedefin çerçevesinde süpürülür, hızlı hedef de kaçmaz
    const h = e.hist, px = h[k0], py = h[k0 + 1], pz = h[k0 + 2], ax = ox + px - h[k1], ay = oy + py - h[k1 + 1], az = oz + pz - h[k1 + 2];
    const rx = ex - ax, ry = ey - ay, rz = ez - az, cx = px - ax, cy = py + e.hh - ay, cz = pz - az, L2 = rx * rx + ry * ry + rz * rz;
    let u = L2 > 1e-9 ? (cx * rx + cy * ry + cz * rz) / L2 : 0; u = u < 0 ? 0 : u > 1 ? 1 : u; const qx = cx - rx * u, qy = cy - ry * u, qz = cz - rz * u, d2 = qx * qx + qy * qy + qz * qz, pr = w.proximity && e.armor === 'air' ? w.proximity : 0, m = e.rad + pr;
    if (d2 > m * m) continue;
    let t = segUnit(e, ax, ay, az, ex, ey, ez, px, py, pz);
    if (t >= 0) { if (t < best) { best = t; hit = e; prox = false; } }
    else if (pr && u < best && u < 1) { best = u; hit = e; prox = true; }
  }
  if (best > 1) {
    p.x = ex; p.y = ey; p.z = ez; p.left -= len; p.ttl -= dt;
    if (p.left > 0 && p.ttl > 0 && ey > -30) return true;
    if (w.proximity) explode(world, ex, ey, ez, p, null, null, 'air'); return false;
  }
  const x = ox + dx * best, y = oy + dy * best, z = oz + dz * best, mul = DAMAGE_MUL[w.kind];
  if (hit && prox) { explode(world, x, y, z, p, null, null, 'air'); return false; }
  if (hit) {
    const soldier = hit.cls === 'soldier', head = soldier && w.kind === 'bullet' && y - hit.hist[k0 + 1] > (hit.flags & F.CROUCH ? 0.98 : 1.5);
    if (w.kind === 'bullet' || w.splash < 3) emitHit(world, x, y, z, soldier ? 'flesh' : 'metal', p.wid);
    hurt(world, hit, w.dmg * p.mul * mul[hit.armor] * (head ? HEADSHOT_MUL : 1), p, head);
    if (w.splash) explode(world, x, y, z, p, hit, null, 'vehicle'); return false;
  }
  if (w.kind === 'bullet' || w.splash < 3) emitHit(world, x, y, z, kind, p.wid);
  if (hb) damageBuilding(world, hn, hb, w.dmg * p.mul * mul.building, p.nationId, p);
  if (w.splash) explode(world, x, y, z, p, null, hb, kind === 'water' ? 'water' : hb || kind === 'metal' ? 'building' : 'ground');
  return false;
}
