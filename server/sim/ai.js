// Birlik AI'ı: asker, kara aracı, gemi, uçak, helikopter. Strateji değil, savaş alanı davranışı.
import { UNITS, WEAPONS, DAMAGE_MUL, FRONT_RADIUS, BUILDINGS } from '../../shared/config.js';
import { wrapPi, clamp } from '../../shared/geom.js';
import { canDamage, isActive, rootOf, rootId } from '../world.js';
import { simOf, queryUnits, gridMove, setYPR, yawOf, setFlag, branchMul, rnd, gauss, rot, V, F, removeEnt } from './state.js';
import { groundY, los, pushOut, boxesAt, segB, natInfo, isFront, FBOX, buildingAt, insideBox } from './collide.js';
import { fireProj } from './projectiles.js';
import { WEAPON_INDEX } from '../../shared/protocol.js';
import { launch, incoming } from './missiles.js';
import { dropFlares } from './players.js';

const G = 9.81;
// ---------- Ortak ----------
export const AIM = { x: 0, y: 0, z: 0, t: 0 };
/** Hareketli hedefe önleme + yerçekimi düzeltmesi; taşıyıcı hızı (cv) çıkarılmış birim yön AIM'e yazılır. */
export function leadAim(ox, oy, oz, tx, ty, tz, tvx, tvy, tvz, speed, grav, cvx = 0, cvy = 0, cvz = 0) {
  const rx = tx - ox, ry = ty - oy, rz = tz - oz, vx = tvx - cvx, vy = tvy - cvy, vz = tvz - cvz; let t = Math.hypot(rx, ry, rz) / speed, ax = rx, ay = ry, az = rz;
  for (let i = 0; i < 4; i++) { ax = rx + vx * t; ay = ry + vy * t + 0.5 * G * grav * t * t; az = rz + vz * t; t = Math.hypot(ax, ay, az) / speed; }
  const d = Math.hypot(ax, ay, az) || 1; AIM.x = ax / d; AIM.y = ay / d; AIM.z = az / d; AIM.t = t; return AIM;
}
/** AIM yönüne açısal sapma ekler. */
export function jitter(s) { AIM.x += gauss() * s; AIM.y += gauss() * s; AIM.z += gauss() * s; const d = Math.hypot(AIM.x, AIM.y, AIM.z); AIM.x /= d; AIM.y /= d; AIM.z /= d; }
export const srcOf = (e, wid) => ({ owner: e.id, pid: e.pid, nationId: e.nationId, wid, name: undefined, ref: e.role === 'raid' ? e.ref : null, inf: e.type === 'rifleman' && !e.pid });

/** Silahın hedef zırhına etkisi (saniyelik) */
const worth = (wid, armor) => { const w = WEAPONS[wid]; if (w.targets && !w.targets.includes(armor)) return 0; return w.dmg * (DAMAGE_MUL[w.kind][armor] || 0) * Math.min(w.rpm, 240); };
const BEST = {}; for (const [t, u] of Object.entries(UNITS)) { BEST[t] = {}; for (const a of ['flesh', 'light', 'heavy', 'ship', 'air', 'building']) { let b = null, bs = 0; for (const w of u.weapons) { if (WEAPONS[w].kind === 'torpedo' || WEAPONS[w].kind === 'bomb' || WEAPONS[w].kind === 'missile') continue; if (a === 'air' && WEAPONS[w].rpm < 100) continue; const s = worth(w, a); if (s > bs) { bs = s; b = w; } } BEST[t][a] = b; } }

const TGT = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, armor: '' };
function aimPoint(a) { // birlik ya da bina hedefi
  if (a.t) { const u = a.t; TGT.x = u.x; TGT.y = u.y + (u.cls === 'soldier' ? (u.flags & F.CROUCH ? 0.7 : 1.05) : u.hh); TGT.z = u.z; TGT.vx = u.vx; TGT.vy = u.vy; TGT.vz = u.vz; TGT.armor = u.armor; return true; }
  if (a.b) { TGT.x = a.bp.x; TGT.y = a.bp.y + Math.min(4, BUILDINGS[a.b.type].h * 0.45); TGT.z = a.bp.z; TGT.vx = TGT.vy = TGT.vz = 0; TGT.armor = 'building'; return true; }
  return false;
}
export function setB(a, n, b) { a.b = b; a.bn = n; a.bp = b ? buildingAt(n, b) : null; }
const aliveB = (a) => a.b && a.b.hp > 0 && a.bn.buildings.includes(a.b);

/** Silahla ateş (cd, seri ve duraklama). Tareti hedefe çevirir. */
function gun(world, e, a, wid, my, sigma, dt, fixed = false) {
  const w = WEAPONS[wid], now = world.time; const ox = e.x, oy = e.y + my, oz = e.z; if (!aimPoint(a)) return false;
  leadAim(ox, oy, oz, TGT.x, TGT.y, TGT.z, TGT.vx, TGT.vy, TGT.vz, w.speed, w.gravity, e.vx, e.vy, e.vz);
  if (!fixed) { // taret dönüşü
    const want = wrapPi(Math.atan2(-AIM.x, -AIM.z) - yawOf(e)), d = wrapPi(want - e.ay), m = 1.4 * dt; e.ay = wrapPi(e.ay + clamp(d, -m, m)); e.ap += clamp(Math.asin(clamp(AIM.y, -1, 1)) - e.ap, -m, m); if (Math.abs(d) > 0.06) return false;
  }
  if (now < (a.fireCd || 0)) return false; const iv = Math.max(60 / w.rpm, dt); if (!(a.burst > 0)) a.burst = Math.max(1, Math.round(Math.min(6, w.rpm / 70) * rnd(0.7, 1.3)));
  jitter(sigma); fireProj(world, e, wid, ox + AIM.x * (e.hl * 0.6 + 0.5), oy + AIM.y, oz + AIM.z * (e.hl * 0.6 + 0.5), AIM.x * w.speed + e.vx, AIM.y * w.speed + e.vy, AIM.z * w.speed + e.vz, srcOf(e, wid), branchMul(world, e.nationId, e.def.branch));
  e.fireAt = now; e.stirAt = now; a.burst--; a.fireCd = now + (a.burst > 0 ? iv : w.rpm > 60 ? rnd(1.1, 2.6) : (60 / w.rpm) * rnd(1, 1.4)); return true;
}

/** Yeni oyuncuya karşı AI isabeti düşük: sapma çarpanı */
export function softness(world, t) { if (!t.pid) return 1.25; const n = world.nations.get(t.nationId), s = n?.score || 0; return s < 150 ? 2.6 : s < 500 ? 2 : s < 1500 ? 1.45 : 1.1; }

// ---------- Asker ----------
const SEE = 135, QA = [], CAND = [null, null, null], CS = [0, 0, 0];
export function initSoldier(e, o) { e.ai = { gx: e.x, gz: e.z, t: null, seenAt: -99, reactAt: 0, next: 0, burst: 0, fireCd: 0, mode: 'go', until: 0, hx: 0, hz: 0, px: 0, pz: 0, low: false, strafe: 0, stuck: 0, lx: e.x, lz: e.z, b: null, rpg: false, ...o }; if (e.ai.rpg) e.sub = WEAPON_INDEX.rpg; return e; }
function pickTarget(world, S, e, a) {
  const now = world.time, q = queryUnits(S, e.x, e.z, SEE, QA); CAND[0] = CAND[1] = CAND[2] = null; CS[0] = CS[1] = CS[2] = 1e9; const fx = -Math.sin(e.ay), fz = -Math.cos(e.ay), hot = now - e.hurtAt < 3;
  for (let i = 0; i < q.length; i++) {
    const u = q[i]; if (u.nationId === e.nationId || rootId(world, u.nationId) === rootId(world, e.nationId) || u.hp <= 0 || u.protUntil > now || u.role === 'wreck' || (u.role === 'parked' && !a.rpg)) continue; const dx = u.x - e.x, dz = u.z - e.z, d = Math.hypot(dx, dz); if (d > SEE) continue;
    if (u.armor === 'heavy' || u.armor === 'ship' || u.armor === 'air') { if (!a.rpg || u.armor === 'air') continue; }
    if (u !== a.t && !(hot && u.id === e.hurtBy) && d > 18 && (fx * dx + fz * dz) / d < -0.25) continue;
    if (!canDamage(world, e.nationId, u.nationId, u.x, u.z)) continue;
    let s = d + (u === a.t ? -28 : 0) + (u.armor !== 'flesh' ? (a.rpg ? -30 : 55) : 0) + (hot && u.id === e.hurtBy ? -30 : 0); const c = S.aimers.get(u.id) || 0, cap = u.pid && softness(world, u) > 1.9 ? 2 : 4; if (u !== a.t && c >= cap) s += 90;
    for (let k = 0; k < 3; k++) if (s < CS[k]) { for (let j = 2; j > k; j--) { CS[j] = CS[j - 1]; CAND[j] = CAND[j - 1]; } CS[k] = s; CAND[k] = u; break; }
  }
  const ey = e.y + 1.5; for (let k = 0; k < 3; k++) { const u = CAND[k]; if (u && los(world, e.x, ey, e.z, u.x, u.y + (u.cls === 'soldier' ? (u.flags & F.CROUCH ? 0.95 : 1.45) : u.hh), u.z)) return u; } return null;
}
function findCover(world, e, a, t) {
  let best = 1e9; for (let i = 0; i < FBOX.length; i++) {
    const b = FBOX[i], d = Math.hypot(b.x - e.x, b.z - e.z); if (d > 24) continue; const vx = b.x - t.x, vz = b.z - t.z, L = Math.hypot(vx, vz); if (L < 12) continue; const ux = vx / L, uz = vz / L;
    // kutunun bu yöndeki yarı kalınlığı ve yanı
    const lx = Math.abs(b.c * ux - b.s * uz), lz = Math.abs(b.s * ux + b.c * uz), th = b.hx * lx + b.hz * lz, side = b.hx * lz + b.hz * lx, x = b.x + ux * (th + 0.65), z = b.z + uz * (th + 0.65), g = groundY(world, x, z); if (g < 1.6) continue;
    const cost = Math.hypot(x - e.x, z - e.z) + side; if (cost >= best || insideBox(world, x, g + 0.8, z, -0.3)) continue; best = cost; const low = b.prop.h < 1.6, sg = (e.x - b.x) * -uz + (e.z - b.z) * ux > 0 ? 1 : -1, w = low ? 0 : side + 0.75;
    a.hx = x; a.hz = z; a.px = x - uz * w * sg; a.pz = z + ux * w * sg; a.low = low;
  } return best < 30;
}
function thinkSoldier(world, S, e, a) {
  const now = world.time; let t = pickTarget(world, S, e, a);
  if (t) { if (t !== a.t) { a.t = t; const d = Math.hypot(t.x - e.x, t.z - e.z); a.reactAt = now + (0.35 + d * 0.006 + Math.random() * 0.4) * (now - e.hurtAt < 2 ? 0.7 : 1) * Math.sqrt(softness(world, t)); a.mode = 'fight'; a.until = 0; } a.seenAt = now; a.vis = true; a.lsx = t.x; a.lsz = t.z; }
  else { a.vis = false; if (a.t && (now - a.seenAt > 5 || a.t.hp <= 0 || a.t.removed)) { a.t = null; a.mode = 'go'; } }
  if (a.mode === 'go' || !a.t) return;
  // Kilitlenme: aynı hedef 12 sn'dir isabet almadıysa (tepe ardı, uzak siper) yerinden çık ve yaklaş
  if (a.t !== a.et) { a.et = a.t; a.etAt = now; } else if (now - Math.max(a.etAt, a.t.hurtAt) > 12) { a.etAt = now; a.push = now + rnd(5, 8); } if (a.push > now) { a.mode = 'fight'; a.crouch = false; a.strafe = 0; a.until = a.push; return; }
  if (now < a.until) return;
  if (a.mode === 'hide') { a.mode = 'peek'; a.until = now + rnd(2, 3.8); }
  else if (a.mode === 'peek' && Math.random() < 0.75) { a.mode = 'hide'; a.until = now + rnd(0.8, 2); }
  else if (isFront(e.x, e.z) && findCover(world, e, a, a.t)) { a.mode = a.vis && Math.random() < 0.4 ? 'peek' : 'hide'; a.until = now + rnd(1.6, 3); }
  else { a.mode = 'fight'; a.until = now + rnd(1, 2.4); a.strafe = Math.random() < 0.35 ? 0 : Math.random() < 0.5 ? -1 : 1; a.crouch = Math.random() < 0.3; }
}
export function stepSoldier(world, e, dt) {
  const S = simOf(world), a = e.ai, now = world.time; if (now >= a.next) { a.next = now + 0.18 + Math.random() * 0.08; thinkSoldier(world, S, e, a); }
  if (a.t && (a.t.removed || a.t.hp <= 0)) { a.t = null; a.mode = 'go'; } if (a.b && !aliveB(a)) setB(a, null, null);
  let gx = a.gx, gz = a.gz, sp = a.run ? 5 : 3.4, crouch = false, face = null;
  if (a.t) {
    const u = a.t, dx = u.x - e.x, dz = u.z - e.z, d = Math.hypot(dx, dz) || 1; face = Math.atan2(-(a.vis ? dx : a.lsx - e.x), -(a.vis ? dz : a.lsz - e.z));
    if (a.mode === 'hide') { gx = a.hx; gz = a.hz; sp = 5.2; if (Math.hypot(gx - e.x, gz - e.z) < 0.7) crouch = true; }
    else if (a.mode === 'peek') { gx = a.px; gz = a.pz; sp = 4.2; }
    else if (!a.vis) { gx = a.lsx; gz = a.lsz; sp = 4; }
    else { const adv = a.push > now && d > 22; sp = adv ? 4.4 : 2.8; crouch = a.crouch && d > 25; const away = adv || d > 75 ? 1 : d < 14 ? -1 : 0; if (crouch) { gx = e.x; gz = e.z; } else { gx = e.x + (dx / d * away - dz / d * a.strafe) * 6; gz = e.z + (dz / d * away + dx / d * a.strafe) * 6; } }
  } else if (a.b) { const d = Math.hypot(a.bp.x - e.x, a.bp.z - e.z); if (d < 55) { gx = e.x; gz = e.z; crouch = true; face = Math.atan2(-(a.bp.x - e.x), -(a.bp.z - e.z)); } else { gx = a.bp.x; gz = a.bp.z; sp = 5; } }
  // Yürüme
  let mx = gx - e.x, mz = gz - e.z; const md = Math.hypot(mx, mz); if (md > 0.5) { mx /= md; mz /= md; } else { mx = mz = 0; sp = 0; }
  if ((S.tick + e.id) % 3 === 0) { a.sx = a.sz = 0; const q = queryUnits(S, e.x, e.z, 3, S.q4); for (let i = 0; i < q.length; i++) { const u = q[i]; if (u === e || Math.abs(u.x - e.x) > 6 || Math.abs(u.z - e.z) > 6) continue; const dx = e.x - u.x, dz = e.z - u.z, d = Math.hypot(dx, dz), m = u.cls === 'soldier' ? 2.2 : u.hl + 1.5; if (d < m) { const k = (m - d) / m / (d || 0.1); a.sx += (dx || Math.random() - 0.5) * k; a.sz += (dz || Math.random() - 0.5) * k; } } }
  const tx = mx * sp + (a.sx || 0) * 3 + (a.dx || 0), tz = mz * sp + (a.sz || 0) * 3 + (a.dz || 0), k = Math.min(1, dt * 8); e.vx += (tx - e.vx) * k; e.vz += (tz - e.vz) * k; if (Math.abs(e.vx) + Math.abs(e.vz) < 0.08) e.vx = e.vz = 0;
  if (e.vx || e.vz) {
    const nx = e.x + e.vx * dt, nz = e.z + e.vz * dt, g = groundY(world, nx, nz);
    if (g < 0.9 && g < e.y - 0.02) { a.gx = e.x - e.vx * 5; a.gz = e.z - e.vz * 5; a.mode = 'go'; a.wet = true; e.vx = e.vz = 0; }
    else { const o = pushOut(world, nx, nz, 0.42, g); const px = e.x, pz = e.z; e.x = o.x; e.z = o.z; e.y = groundY(world, o.x, o.z); e.vy = 0; if (o.hit) { e.vx = (e.x - px) / dt; e.vz = (e.z - pz) / dt; } gridMove(S, e); }
  }
  // Takılma: ilerleme yoksa yana kay
  a.stuck += dt; if (a.stuck > 1.2) { const moved = Math.hypot(e.x - a.lx, e.z - a.lz); if (sp > 1 && moved < 0.8 && md > 1.5) { const s = Math.random() < 0.5 ? -1 : 1; a.dx = -mz * 4 * s; a.dz = mx * 4 * s; } else a.dx = a.dz = 0; a.lx = e.x; a.lz = e.z; a.stuck = 0; }
  if (face === null && (e.vx || e.vz)) face = Math.atan2(-e.vx, -e.vz); if (face !== null) { e.ay = wrapPi(e.ay + clamp(wrapPi(face - e.ay), -6 * dt, 6 * dt)); e.qx = e.qz = 0; e.qy = Math.sin(e.ay / 2); e.qw = Math.cos(e.ay / 2); }
  setFlag(e, F.CROUCH, crouch); setFlag(e, F.SPRINT, Math.hypot(e.vx, e.vz) > 4.5); setFlag(e, F.FIRING, now - e.fireAt < 0.15); setFlag(e, F.RELOAD, a.reload > now);
  if (e.hp < e.maxHp && now - e.hurtAt > 8) e.hp = Math.min(e.maxHp, e.hp + 5 * dt);
  // Ateş
  const canB = !a.t && a.b && a.mode !== 'hide'; if ((!a.t || !a.vis || a.mode === 'hide' || now < a.reactAt) && !canB) return; if (now < a.fireCd || face === null || Math.abs(wrapPi(face - e.ay)) > 0.12) return;
  aimPoint(a); const wid = a.rpg && TGT.armor !== 'flesh' ? 'rpg' : 'rifle', w = WEAPONS[wid], oy = e.y + (crouch ? 1.05 : 1.5), d = Math.hypot(TGT.x - e.x, TGT.z - e.z);
  leadAim(e.x, oy, e.z, TGT.x, TGT.y, TGT.z, TGT.vx, TGT.vy, TGT.vz, w.speed, w.gravity); e.ap = Math.asin(clamp(AIM.y, -1, 1));
  if (canB && !los(world, e.x, oy, e.z, e.x + AIM.x * d * 0.6, oy + AIM.y * d * 0.6, e.z + AIM.z * d * 0.6, a.b)) { a.fireCd = now + 1; a.dx = rnd(-4, 4); a.dz = rnd(-4, 4); return; }
  if (!(a.burst > 0)) { a.burst = wid === 'rpg' ? 1 : 2 + (Math.random() * 4 | 0); a.first = true; }
  let s = wid === 'rpg' ? 0.012 : 0.0145; s *= a.aim || 1; if (a.t) { s *= softness(world, a.t); if (Math.hypot(TGT.vx, TGT.vz) > 2) s *= 1.35; if (now - e.hurtAt < 1) s *= 1.3; if (a.first) s *= 1.2; if (Math.hypot(e.vx, e.vz) > 1.5) s *= 1.25; } a.first = false; jitter(s);
  fireProj(world, e, wid, e.x + AIM.x * 0.6, oy + AIM.y * 0.6, e.z + AIM.z * 0.6, AIM.x * w.speed, AIM.y * w.speed, AIM.z * w.speed, srcOf(e, wid), branchMul(world, e.nationId, 'land')); e.fireAt = now; e.stirAt = now;
  a.mag = (a.mag ?? 30) - 1; a.burst--; if (wid === 'rpg') a.fireCd = now + rnd(7, 11); else if (a.mag <= 0) { a.mag = 30; a.reload = now + 2.1; a.fireCd = now + 2.2; a.burst = 0; } else a.fireCd = now + (a.burst > 0 ? 0.1 : rnd(0.55, 1.5) + d * 0.004);
}

// ---------- Araçlar için hedef ----------
/** Menzildeki en değerli düşman. airOk/groundOk süzgeci. */
export function pickUnit(world, S, e, R, want) {
  const q = queryUnits(S, e.x, e.z, R, QA); let b = null, bs = -1e9; const now = world.time;
  for (let i = 0; i < q.length; i++) { const u = q[i]; if (u.nationId === e.nationId || rootId(world, u.nationId) === rootId(world, e.nationId) || u.hp <= 0 || u.protUntil > now || u.role === 'wreck') continue; const d = Math.hypot(u.x - e.x, u.y - e.y, u.z - e.z); if (d > R) continue; const v = want(u); if (!v) continue; if (!canDamage(world, e.nationId, u.nationId, u.x, u.z)) continue; const s = v * 100 - d * 0.3 + (u === e.ai.t ? 40 : 0) - (u.role === 'parked' ? 60 : 0); if (s > bs) { bs = s; b = u; } }
  return b;
}
const landWant = (e) => (u) => { const w = BEST[e.type][u.armor]; return w ? (u.armor === 'flesh' ? 1.2 : u.armor === 'air' ? 0.7 : 2) : 0; };

// ---------- Kara aracı ----------
export function initVehicle(e, o) { e.ai = { gx: e.x, gz: e.z, t: null, b: null, next: Math.random(), yaw: yawOf(e), spd: 0, fireCd: 0, burst: 0, stuck: 0, mode: 'go', want: null, ...o }; e.ai.want = e.cls === 'land' || e.cls === 'sea' ? landWant(e) : null; return e; }
export function stepLand(world, e, dt) {
  const S = simOf(world), a = e.ai, now = world.time, u = e.def; if (a.t && (a.t.removed || a.t.hp <= 0)) a.t = null; if (a.b && !aliveB(a)) setB(a, null, null);
  if (now >= a.next) { a.next = now + 0.5; const t = pickUnit(world, S, e, 240, a.want); a.t = t && los(world, e.x, e.y + 2.4, e.z, t.x, t.y + Math.min(1.4, t.hh), t.z) ? t : null; if (a.t && a.t !== a.lt) { a.lt = a.t; a.react = now + rnd(0.8, 1.6); } }
  // Sürüş
  let gx = a.gx, gz = a.gz, go = 1; if (a.b && !a.t) { const d = Math.hypot(a.bp.x - e.x, a.bp.z - e.z); gx = a.bp.x; gz = a.bp.z; if (d < Math.max(a.bp.hw, a.bp.hd) + 45) go = 0; } if (a.t && Math.hypot(a.t.x - e.x, a.t.z - e.z) < 90) go = 0.35; const d = Math.hypot(gx - e.x, gz - e.z); if (d < 9) go = 0;
  let want = Math.atan2(-(gx - e.x), -(gz - e.z)); if (a.dodge > now) want = a.dodgeYaw;
  const fx = -Math.sin(a.yaw), fz = -Math.cos(a.yaw);
  if (go && (S.tick + e.id) % 4 === 0) { const L = 9 + a.spd * 0.9, x2 = e.x + fx * L, z2 = e.z + fz * L; let bad = groundY(world, x2, z2) < 1.2; const l = boxesAt(world, x2, z2), l0 = boxesAt(world, e.x, e.z); for (let k = 0; k < l0.length && !bad; k++) if (l0[k].hy > 0.9 && segB(l0[k], e.x, e.y + 0.9, e.z, x2 - e.x, 0, z2 - e.z, e.hw) >= 0) bad = true; if (l !== l0) for (let k = 0; k < l.length && !bad; k++) if (segB(l[k], e.x, e.y + 0.9, e.z, x2 - e.x, 0, z2 - e.z, e.hw) >= 0) bad = true; if (bad) { a.dodge = now + 0.8; a.side = a.side && a.sideT > now ? a.side : wrapPi(want - a.yaw) > 0 ? 1 : -1; a.sideT = now + 3; a.dodgeYaw = a.yaw + a.side * 1.3; go *= 0.5; } }
  const dy = wrapPi(want - a.yaw), tr = u.speed > 22 ? 1.2 : u.speed > 18 ? 0.9 : 0.75; if (go || Math.abs(dy) > 0.5) a.yaw = wrapPi(a.yaw + clamp(dy * 2, -tr, tr) * dt * (go ? 1 : 0)); const vt = go * u.speed * 0.5 * (Math.abs(dy) > 0.7 ? 0.35 : 1); a.spd += clamp(vt - a.spd, -9 * dt, 4.5 * dt);
  if (a.spd > 0.05) {
    const nx = e.x - Math.sin(a.yaw) * a.spd * dt, nz = e.z - Math.cos(a.yaw) * a.spd * dt; if (groundY(world, nx, nz) < 0.9) { a.spd = 0; a.gx = e.x + fx * -40; a.gz = e.z + fz * -40; } else { const o = pushOut(world, nx, nz, e.hw + 0.3, groundY(world, nx, nz)); if (o.hit) a.spd *= 0.9; e.x = o.x; e.z = o.z; gridMove(S, e); }
    pose(world, e, a.yaw); e.vx = -Math.sin(a.yaw) * a.spd; e.vz = -Math.cos(a.yaw) * a.spd; a.stuck += dt; if (a.stuck > 2.5) { if (Math.hypot(e.x - (a.lx ?? 1e9), e.z - (a.lz ?? 1e9)) < 2 && go) { a.dodge = now + 1.8; a.dodgeYaw = a.yaw + rnd(1.6, 3); } a.lx = e.x; a.lz = e.z; a.stuck = 0; }
  } else { a.spd = 0; e.vx = e.vz = 0; if (!a.posed) { a.posed = true; pose(world, e, a.yaw); } }
  setFlag(e, F.FIRING, now - e.fireAt < 0.15); setFlag(e, F.DRIVEN, true); e.th = a.spd / u.speed;
  if (a.t && now > (a.react || 0)) gun(world, e, a, BEST[e.type][a.t.armor], u.size[1] * 0.85, 0.006 * softness(world, a.t), dt); else if (!a.t && a.b && go === 0 && BEST[e.type].building) gun(world, e, a, BEST[e.type].building, u.size[1] * 0.85, 0.006, dt);
}
function pose(world, e, yaw) { const s = Math.sin(yaw), c = Math.cos(yaw), L = e.hl * 0.75, W = e.hw * 0.8, hf = groundY(world, e.x - s * L, e.z - c * L), hb = groundY(world, e.x + s * L, e.z + c * L), hr = groundY(world, e.x + c * W, e.z - s * W), hl = groundY(world, e.x - c * W, e.z + s * W); e.y = Math.max(groundY(world, e.x, e.z), (hf + hb) / 2); setYPR(e, yaw, Math.atan2(hf - hb, 2 * L), Math.atan2(hr - hl, 2 * W)); }

// ---------- Gemi ----------
const RT = { x: 0, z: 0 };
/** Ada dairelerinin çevresinden dolanan rota: sıradaki ara nokta RT'ye. */
export function shipRoute(world, x, z, gx, gz, pad = 90) {
  RT.x = gx; RT.z = gz; let best = 1; const dx = gx - x, dz = gz - z, L2 = dx * dx + dz * dz || 1;
  const test = (cx, cz, r) => {
    const R = r + pad; if ((gx - cx) ** 2 + (gz - cz) ** 2 < R * R) return; let u = ((cx - x) * dx + (cz - z) * dz) / L2; if (u <= 0) return; if (u > 1) u = 1; const px = x + dx * u - cx, pz = z + dz * u - cz, d = Math.hypot(px, pz); if (d >= R || u >= best) return; best = u;
    const ox = x - cx, oz = z - cz, D = Math.hypot(ox, oz), side = ox * dz - oz * dx > 0 ? 1 : -1; if (D <= R * 1.02) { RT.x = x + ox / D * 60 - oz / D * side * 140; RT.z = z + oz / D * 60 + ox / D * side * 140; return; } // dairenin içindeysek çevresinde kay
    const th = Math.acos(R / D) , a0 = Math.atan2(oz, ox) + side * th; RT.x = cx + Math.cos(a0) * R * 1.06; RT.z = cz + Math.sin(a0) * R * 1.06;
  };
  test(0, 0, FRONT_RADIUS * 1.25); for (const n of world.nations.values()) test(n.x, n.z, natInfo(world, n).landR); return RT;
}
export function stepShip(world, e, dt) {
  const S = simOf(world), a = e.ai, now = world.time, u = e.def; if (a.t && (a.t.removed || a.t.hp <= 0)) a.t = null; if (a.b && !aliveB(a)) setB(a, null, null); const big = e.type === 'destroyer';
  if (now >= a.next) { a.next = now + 0.7; a.t = pickUnit(world, S, e, big ? 1100 : 550, a.want); const r = shipRoute(world, e.x, e.z, a.gx, a.gz, a.pad ?? 90); a.wx = r.x; a.wz = r.z; }
  a.wx ??= a.gx; a.wz ??= a.gz; const d = Math.hypot(a.gx - e.x, a.gz - e.z), tr = big ? 0.12 : e.type === 'landing' ? 0.28 : 0.42; let want = Math.atan2(-(a.wx - e.x), -(a.wz - e.z)), vt = u.speed * (a.slow || 0.75); if (d < (a.arrive || 30)) vt = 0; else if (d < 90 && !a.beach) vt *= 0.5;
  const L = a.beach ? e.hl * 0.8 + a.spd * a.spd / 6 : e.hl + 14 + a.spd * 2, fx = -Math.sin(a.yaw), fz = -Math.cos(a.yaw), lim = a.beach ? -0.9 : -3.5; if (groundY(world, e.x + fx * L, e.z + fz * L) > lim) { vt = 0; a.blocked = true; if (!a.beach) { const g1 = groundY(world, e.x + fx * L - fz * L, e.z + fz * L + fx * L), g2 = groundY(world, e.x + fx * L + fz * L, e.z + fz * L - fx * L); want = a.yaw + (g1 > g2 ? 1.2 : -1.2); vt = 2.5; if (groundY(world, e.x + fx * e.hl, e.z + fz * e.hl) > -2) vt = -4; } } else a.blocked = false;
  const dy = wrapPi(want - a.yaw); if (vt !== 0 || a.spd > 1) a.yaw = wrapPi(a.yaw + clamp(dy, -tr, tr) * dt * Math.min(1, 0.25 + Math.abs(a.spd) / 8)); if (Math.abs(dy) > 1.2 && vt > 0) vt *= 0.45; a.spd += clamp(vt - a.spd, -3 * dt, 1.8 * dt);
  e.vx = -Math.sin(a.yaw) * a.spd; e.vz = -Math.cos(a.yaw) * a.spd; { const nx = e.x + e.vx * dt, nz = e.z + e.vz * dt, g = groundY(world, nx, nz); if (g > -0.8 && g >= groundY(world, e.x, e.z)) { a.spd = 0; e.vx = e.vz = 0; a.blocked = true; } else { e.x = nx; e.z = nz; } } e.y = 0; gridMove(S, e); setYPR(e, a.yaw, 0, clamp(-dy, -0.5, 0.5) * 0.12 * Math.min(1, a.spd / 10)); e.th = Math.abs(a.spd) / u.speed; setFlag(e, F.DRIVEN, true); setFlag(e, F.FIRING, now - e.fireAt < 0.15);
  if (big && now > (a.samCd || 0)) { a.samCd = now + 1; const t = pickUnit(world, S, e, 2000, (q) => (q.armor === 'air' && q.y > 15 ? 2 : 0)); if (t) { a.samCd = now + rnd(6, 9); shootMissile(world, e, 'destroyer_sam', t, 14); } }
  if (now > (a.torpCd || 0) && a.t && a.t.cls === 'sea' && u.weapons.includes('torpedo')) { const q = a.t, D = Math.hypot(q.x - e.x, q.z - e.z); a.torpCd = now + 2; if (D < 700 && D > 90) { const yaw = Math.atan2(-(q.x + q.vx * D / 32 - e.x), -(q.z + q.vz * D / 32 - e.z)); if (Math.abs(wrapPi(yaw - a.yaw)) < 0.7) { a.torpCd = now + rnd(18, 30); launch(world, 'torpedo', e.x + Math.sin(yaw) * -(e.hl + 3), -1.2, e.z - Math.cos(yaw) * (e.hl + 3), -Math.sin(yaw), 0, -Math.cos(yaw), 0, 0, 0, srcOf(e, 'torpedo'), branchMul(world, e.nationId, 'sea'), { id: q.id }); } } }
  if (a.t) { const w = BEST[e.type][a.t.armor]; if (w) gun(world, e, a, w, big ? 9 : 4.5, 0.009 * softness(world, a.t), dt); } else if (a.b) { const w = BEST[e.type].building; if (w && Math.hypot(a.bp.x - e.x, a.bp.z - e.z) < WEAPONS[w].range * 0.8) gun(world, e, a, w, big ? 9 : 4.5, 0.008, dt); }
}
export function shootMissile(world, e, wid, t, my, b = null) {
  const x = e.x, y = e.y + my, z = e.z; if (b) { const dx = b.bp.x - x, dy = b.bp.y + 3 - y, dz = b.bp.z - z, d = Math.hypot(dx, dy, dz) || 1; e.fireAt = world.time; return launch(world, wid, x + dx / d * 3, y, z + dz / d * 3, dx / d, dy / d, dz / d, e.vx, e.vy, e.vz, srcOf(e, wid), branchMul(world, e.nationId, e.def.branch), { b: b.b, n: b.bn }); }
  const dx = t.x - x, dy = t.y + t.hh - y, dz = t.z - z, d = Math.hypot(dx, dy, dz) || 1; e.fireAt = world.time; e.stirAt = world.time; return launch(world, wid, x + dx / d * 4, y + dy / d * 4, z + dz / d * 4, dx / d, dy / d, dz / d, e.vx, e.vy, e.vz, srcOf(e, wid), branchMul(world, e.nationId, e.def.branch), { id: t.id });
}

// ---------- Uçak ----------
function fly(world, e, a, gx, gy, gz, spd, maxG, dt) {
  const v = Math.max(a.spd, 45), dx = gx - e.x, dy = gy - e.y, dz = gz - e.z, h = Math.hypot(dx, dz), om = maxG * G / v; let dp = clamp(Math.atan2(dy, h), -0.55, 0.5);
  // Arazi kaçınma: 1.5 ve 3.5 sn ilerisi
  const hx = -Math.sin(a.yaw) * v, hz = -Math.cos(a.yaw) * v, g = Math.max(0, groundY(world, e.x, e.z), groundY(world, e.x + hx * 1.5, e.z + hz * 1.5), groundY(world, e.x + hx * 3.5, e.z + hz * 3.5)), floor = g + 38; if (e.y + Math.sin(a.pitch) * v * 1.6 < floor) dp = Math.max(dp, 0.35);
  const wy = clamp(wrapPi(Math.atan2(-dx, -dz) - a.yaw) * 1.3, -om, om); a.wr = (a.wr || 0) + (wy - (a.wr || 0)) * Math.min(1, dt * 2.2); a.yaw = wrapPi(a.yaw + a.wr * dt); a.pitch += clamp((dp - a.pitch) * 2, -om * 0.8, om) * dt; a.spd += clamp(spd - a.spd - Math.sin(a.pitch) * 4, -14 * dt, 18 * dt);
  const roll = clamp(Math.atan(a.wr * v / G), -1.35, 1.35); a.roll = (a.roll || 0) + (roll - (a.roll || 0)) * Math.min(1, dt * 3); move(world, e, a);
}
function move(world, e, a, dt = 0.05) { const c = Math.cos(a.pitch); e.vx = -Math.sin(a.yaw) * c * a.spd; e.vy = Math.sin(a.pitch) * a.spd; e.vz = -Math.cos(a.yaw) * c * a.spd; setYPR(e, a.yaw, a.pitch, a.roll || 0); }
const airWant = (u) => (u.armor === 'air' && u.y > 12 && u.type !== 'cargo' ? 2 : 0), groundWant = (u) => (u.armor === 'air' ? 0 : u.armor === 'flesh' ? 0.3 : 1.6);
export function stepPlane(world, e, dt) {
  const S = simOf(world), a = e.ai, now = world.time, bomber = e.type === 'bomber', cruise = bomber ? 150 : 215; a.pitch ??= 0; if (a.t && (a.t.removed || a.t.hp <= 0)) a.t = null; if (a.b && !aliveB(a)) setB(a, null, null);
  if (a.mode === 'takeoff') { a.spd += 24 * dt; setFlag(e, F.GEAR, true); setFlag(e, F.BURNER, !bomber); if (a.spd > (bomber ? 62 : 72)) { a.pitch = Math.min(0.22, a.pitch + 0.25 * dt); if (e.y > 40) { a.mode = 'go'; setFlag(e, F.GEAR, false); } } a.roll = 0; move(world, e, a); }
  else {
    if (now >= a.next) { a.next = now + 0.6; if (!a.noDog) a.t = pickUnit(world, S, e, 2600, airWant); if (a.t && bomber) a.t = null; }
    if (a.t) dogfight(world, e, a, dt, now);
    else if (a.mode === 'attack' && a.b) strike(world, e, a, dt, now, bomber, cruise);
    else fly(world, e, a, a.gx, a.gy || 260, a.gz, cruise, 3.5, dt);
    setFlag(e, F.BURNER, a.spd > 260);
  }
  e.x += e.vx * dt; e.y += e.vy * dt; e.z += e.vz * dt; gridMove(S, e); e.th = 0.8; setFlag(e, F.DRIVEN | F.AIR, true); setFlag(e, F.FIRING, now - e.fireAt < 0.15); evade(world, e, a, now);
}
function evade(world, e, a, now) { if (now < (a.evT || 0)) return; a.evT = now + 0.4; const t = incoming(world, e); if (t < 3 && Math.random() < 0.55) dropFlares(world, e); }
function dogfight(world, e, a, dt, now) {
  const u = a.t, d = Math.hypot(u.x - e.x, u.y - e.y, u.z - e.z), lead = Math.min(2, d / 900); fly(world, e, a, u.x + u.vx * lead, u.y + u.vy * lead + 5, u.z + u.vz * lead, d < 500 ? Math.max(130, Math.min(260, Math.hypot(u.vx, u.vy, u.vz) + 20)) : 270, 5, dt);
  rot(e, 0, 0, -1); const cos = ((u.x - e.x) * V.x + (u.y - e.y) * V.y + (u.z - e.z) * V.z) / (d || 1);
  if (cos > 0.93 && d < 2200 && d > 250) { a.lockT = (a.lockT || 0) + dt; notifyLock(world, u, e, a.lockT > 1.8 ? 'locked' : 'locking'); if (a.lockT > 2.2 && now > (a.aamCd || 0)) { a.aamCd = now + rnd(7, 12); a.lockT = 0; shootMissile(world, e, 'aam', u, 0); } } else a.lockT = 0;
  if (d < 650 && cos > 0.97 && e.def.weapons.includes('jet_cannon')) cannon(world, e, a, u.x, u.y + u.hh, u.z, u.vx, u.vy, u.vz, 0.012 * softness(world, u), now);
}
function cannon(world, e, a, x, y, z, vx, vy, vz, sig, now) {
  if (now < (a.canCd || 0)) return; const w = WEAPONS.jet_cannon; leadAim(e.x, e.y + 1.5, e.z, x, y, z, vx, vy, vz, w.speed, w.gravity, e.vx, e.vy, e.vz); rot(e, 0, 0, -1); if (AIM.x * V.x + AIM.y * V.y + AIM.z * V.z < 0.985) return; a.canN = (a.canN || 0) + 1; if (a.canN > 14) { a.canN = 0; a.canCd = now + 1.6; }
  jitter(sig); fireProj(world, e, 'jet_cannon', e.x + AIM.x * 8, e.y + 1.5 + AIM.y * 8, e.z + AIM.z * 8, AIM.x * w.speed + e.vx, AIM.y * w.speed + e.vy, AIM.z * w.speed + e.vz, srcOf(e, 'jet_cannon'), 2 * branchMul(world, e.nationId, 'air')); e.fireAt = now; // sunucu tiki başına bir mermi: iki mermilik hasar
}
function strike(world, e, a, dt, now, bomber, cruise) {
  const p = a.bp, dx = p.x - e.x, dz = p.z - e.z, h = Math.hypot(dx, dz);
  if (a.egress > now) return fly(world, e, a, a.ex, bomber ? 260 : 300, a.ez, cruise + 30, 4, dt);
  const off = Math.abs(wrapPi(Math.atan2(-dx, -dz) - a.yaw));
  if (h < 450 && off > 0.7) return egress(e, a, now);
  if (bomber) {
    fly(world, e, a, p.x, 170, p.z, cruise, 3.2, dt); const fall = (e.vy + Math.sqrt(e.vy * e.vy + 2 * G * Math.max(1, e.y - p.y - 3))) / G, hv = Math.hypot(e.vx, e.vz);
    if (a.agm > 0 && h < 1500 && h > 700 && off < 0.25 && now > (a.agmCd || 0)) { a.agm--; a.agmCd = now + 14; shootMissile(world, e, 'agm', null, -1, a); }
    if (a.bombs > 0 && off < 0.12 && Math.abs(h - hv * fall - (a.drop ? -14 : 14)) < hv * dt + 3 && now > (a.bombCd || 0)) { a.bombs--; a.bombCd = now + 0.2; a.drop = (a.drop || 0) + 1; launch(world, 'bomb', e.x, e.y - 1.5, e.z, 0, -1, 0, e.vx + gauss() * 1.8, e.vy, e.vz + gauss() * 1.8, srcOf(e, 'bomb'), branchMul(world, e.nationId, 'air')); if (a.drop >= 2) { a.drop = 0; egress(e, a, now); } }
    if (h < 90) egress(e, a, now);
  } else { fly(world, e, a, p.x, h > 1100 ? 280 : p.y + 6, p.z, cruise, 4, dt); if (h < 950 && h > 260 && off < 0.09) cannon(world, e, a, p.x, p.y + 3, p.z, 0, 0, 0, 0.006, now); if (h < 330) egress(e, a, now); }
}
function egress(e, a, now) { a.egress = now + rnd(9, 13); const y = a.yaw + rnd(-0.5, 0.5); a.ex = e.x - Math.sin(y) * 2600; a.ez = e.z - Math.cos(y) * 2600; a.passes = (a.passes || 0) + 1; a.repick = true; }

// ---------- Helikopter ----------
export function stepHeli(world, e, dt) {
  const S = simOf(world), a = e.ai, now = world.time; a.pitch ??= 0; a.roll ??= 0; if (a.t && (a.t.removed || a.t.hp <= 0)) a.t = null; if (a.b && !aliveB(a)) setB(a, null, null);
  if (now >= a.next) { a.next = now + 0.7; a.t = a.leave ? null : pickUnit(world, S, e, 750, groundWant); }
  let gx = a.gx, gz = a.gz, tx = null, tz = 0; if (a.t) { tx = a.t.x; tz = a.t.z; } else if (a.b) { tx = a.bp.x; tz = a.bp.z; }
  if (tx !== null) { const dx = e.x - tx, dz = e.z - tz, d = Math.hypot(dx, dz) || 1, R = 380; a.orb ??= Math.random() < 0.5 ? 1 : -1; if (d < 900) { gx = tx + dx / d * R - dz / d * 90 * a.orb; gz = tz + dz / d * R + dx / d * 90 * a.orb; } else { gx = tx; gz = tz; } }
  const dx = gx - e.x, dz = gz - e.z, d = Math.hypot(dx, dz), vt = Math.min(48, d * 0.35), wx = d > 1 ? dx / d * vt : 0, wz = d > 1 ? dz / d * vt : 0; let ax = clamp((wx - e.vx) * 0.8, -7, 7), az = clamp((wz - e.vz) * 0.8, -7, 7); e.vx += ax * dt; e.vz += az * dt;
  const g = Math.max(0, groundY(world, e.x, e.z), groundY(world, e.x + e.vx * 2, e.z + e.vz * 2)), alt = g + (a.alt || 48); e.vy += clamp((clamp((alt - e.y) * 0.6, -7, 8) - e.vy) * 2, -6, 6) * dt; e.x += e.vx * dt; e.y += e.vy * dt; e.z += e.vz * dt; gridMove(S, e);
  const face = tx !== null ? Math.atan2(-(tx - e.x), -(tz - e.z)) : d > 20 ? Math.atan2(-dx, -dz) : a.yaw; a.yaw = wrapPi(a.yaw + clamp(wrapPi(face - a.yaw) * 1.5, -0.9, 0.9) * dt); const s = Math.sin(a.yaw), c = Math.cos(a.yaw), fwd = -s * ax - c * az, rt = c * ax - s * az, k = Math.min(1, dt * 3); a.pitch += (-fwd / G * 0.6 - a.pitch) * k; a.roll += (-rt / G * 0.6 - a.roll) * k; setYPR(e, a.yaw, a.pitch, a.roll);
  e.th = 0.7; setFlag(e, F.DRIVEN | F.AIR, true); setFlag(e, F.FIRING, now - e.fireAt < 0.15); evade(world, e, a, now);
  if (tx === null || e.y < 15) return; const D = Math.hypot(tx - e.x, tz - e.z); if (D > 850 || Math.abs(wrapPi(face - a.yaw)) > 0.15) return;
  if (a.t && a.t.armor === 'flesh') { gun(world, e, a, 'heli_gun', 1, 0.008 * softness(world, a.t), dt); return; }
  if (now > (a.rockCd || 0)) { a.rockN = (a.rockN || 0) + 1; a.rockCd = now + (a.rockN % 5 ? 0.28 : rnd(5, 8)); aimPoint(a); const w = WEAPONS.heli_rocket; leadAim(e.x, e.y + 1, e.z, TGT.x, TGT.y, TGT.z, TGT.vx, TGT.vy, TGT.vz, w.speed, w.gravity, e.vx, e.vy, e.vz); jitter(a.t ? 0.011 * softness(world, a.t) : 0.011); const sd = a.rockN % 2 ? 1.8 : -1.8; fireProj(world, e, 'heli_rocket', e.x + c * sd, e.y + 1, e.z - s * sd, AIM.x * w.speed + e.vx, AIM.y * w.speed + e.vy, AIM.z * w.speed + e.vz, srcOf(e, 'heli_rocket'), branchMul(world, e.nationId, 'air')); e.fireAt = now; }
}

/** Kilit uyarısı: kurban oyuncuya 'lock' iletisi (değişince) */
export function notifyLock(world, victim, by, state) {
  const p = victim?.pid && simOf(world).players.get(victim.pid); if (!p) return; const o = p.lock, id = by?.id || 0; if (o && o.state === 'locked' && state === 'locking' && o.by !== id && o.until > world.time) return;
  if (!o || o.state !== state || o.by !== id) p.session.send({ t: 'lock', by: id, state }); p.lock = { by: id, state, until: world.time + 0.7 };
}
export function stepLocks(world) { for (const p of simOf(world).players.values()) if (p.lock && p.lock.until < world.time) { p.session.send({ t: 'lock', by: p.lock.by, state: 'none' }); p.lock = null; } }

export function stepUnitAI(world, e, dt) {
  if (!e || e.removed) return;
  if (e.nationId && !e.pid) {
    const n = world.nations.get(e.nationId), root = rootOf(world, n);
    if (!n || (n.eliminated && !n.owner) || root?.eliminated) { removeEnt(world, e); return; }
  }
  switch (e.cls) { case 'soldier': return stepSoldier(world, e, dt); case 'land': return stepLand(world, e, dt); case 'sea': return stepShip(world, e, dt); case 'plane': return stepPlane(world, e, dt); case 'heli': return stepHeli(world, e, dt); }
}
/** Bina hedefi: yakındaki savunma, sonra rastgele bina, en son karargâh */
export function chooseBuilding(world, n, x, z, hqBias = 0.15) {
  let best = null, bs = 1e18; for (const b of n.buildings) { if (b.hp <= 0) continue; const p = buildingAt(n, b), d = Math.hypot(p.x - x, p.z - z), c = BUILDINGS[b.type].cat, s = d * rnd(0.6, 1.4) + (c === 'defense' && isActive(world, b) ? -140 : 0) + (b.type === 'hq' ? 250 * (1 - hqBias * 4) : 0); if (s < bs) { bs = s; best = b; } } return best;
}
