// Oyuncular: giriş/çıkış, doğma, hareket denetimi, ateş, araçlar, ikmal, 'you' iletisi.
import { UNITS, WEAPONS, FLARES, VEHICLE_TYPES, INFANTRY_WEAPONS, LAND_Y, PLAYER_HP } from '../../shared/config.js';
import { frontSpawn, homeSpawn, unitSpawn, inTerritory } from '../../shared/terrain.js';
import { WEAPON_INDEX } from '../../shared/protocol.js';
import { relStatus, activeBuilding, canDamage, isActive, islandsOf, nationAt } from '../world.js';
import { simOf, addEnt, removeEnt, placeEnt, gridMove, setFlag, stock, branchMul, rot, rotInv, V, F, sendCorrect, queryUnits, emitShot, yawOf, seenBy } from './state.js';
import { groundY, supportY, insideBox, pathBlocked, pushOut, distToBuilding, segB, boxesAt } from './collide.js';
import { hurt, destroy } from './damage.js';
import { fireProj } from './projectiles.js';
import { launch } from './missiles.js';
import { returnRaids, startTrip, beachPoint } from './raids.js';
import { carry } from './convoy.js';
import { returnArmies, armiesOf } from './army.js';

export const PROTECT = 3, COMBAT_LOCK = 8, REGEN_DELAY = 6, REGEN = 14, PARK_TIME = 300, LAG_TICKS = 3, MAX_VEHICLES_OUT = null;
const WORLD_R = 100000, OWN_FLAGS = F.CROUCH | F.SPRINT | F.SWIM | F.GEAR | F.BURNER | F.CHUTE | F.AIR;
const ok = (data) => ({ ok: true, data }), err = (e) => ({ ok: false, err: e }), fin = Number.isFinite;
const vec3 = (a) => Array.isArray(a) && a.length === 3 && fin(a[0]) && fin(a[1]) && fin(a[2]);
export const playerOf = (world, session) => { const p = session && simOf(world).players.get(session.accountId); return p && p.session === session ? p : null; };
export const entOf = (world, p) => world.ents.get(p.session.vehId || p.session.entId);

// ---------- Giriş / çıkış ----------
export function joinPlayer(world, session) {
  const S = simOf(world), old = S.players.get(session.accountId); if (old) { if (old.session === session) return; leavePlayer(world, old.session); }
  const n = world.nations.get(session.nationId); if (!n) return;
  const p = { session, nationId: n.id, weapon: 'rifle', mag: {}, reserve: {}, reloadUntil: 0, streak: 0, footHp: 0, where: (n.score || 0) < 300 ? 'front' : 'home', corrAt: -1, budget: 0, moveAt: world.time, airT: 0, fallV: 0, bail: 0, youSig: '', youDirty: true, youAt: 0, known: new Map(), snapN: 0, contactsN: 0, hurtAt: -1e9, dmgAcc: 0, dmgSent: 0, fresh: true, lx: n.x, lz: n.z, lock: null, aimId: 0, aimT: 0, regen: 0 };
  session.entId = 0; session.vehId = 0; session.respawnAt = 0; session.lastHurt = -1e9; S.players.set(session.accountId, p); refill(p); spawnFoot(world, p, p.where);
}
export function leavePlayer(world, session) {
  const S = simOf(world), p = S.players.get(session.accountId); if (!p || p.session !== session) return; S.players.delete(session.accountId);
  const v = world.ents.get(session.vehId), e = world.ents.get(session.entId); session.entId = 0; session.vehId = 0; if (v) toStock(world, v); if (e) removeEnt(world, e);
  for (const u of S.units.slice()) if (u.role === 'parked' && !u.driver && u.owner === session.nationId) toStock(world, u);
  session.watch = null; returnArmies(world, session.nationId); returnRaids(world, S.players.size ? session.nationId : 0); // yoldaki birlikler kaybolmasın (sunucu kapanırken de buradan geçilir)
}
/** Aracı dünyadan kaldırıp sahibinin stoğuna döndürür (tek yol: çoğalma olmaz). */
export function toStock(world, v) { if (v.removed) return; removeEnt(world, v); if (!v.lost) stock(world, world.nations.get(v.owner), v.type, 1); }

const refill = (p) => { p.mag = {}; p.reserve = {}; p.reloadUntil = 0; };
const magOf = (p, w) => (p.mag[w] ??= WEAPONS[w].mag), resOf = (p, w) => (p.reserve[w] ??= WEAPONS[w].reserve);

export function frontSpot(world, nationId) {
  const S = simOf(world); let best = null, bd = -1;
  for (let k = 0; k < 7; k++) { const s = frontSpawn(); let d = 1e9; for (const u of S.units) if (u.nationId !== nationId && u.hp > 0) { const q = (u.x - s[0]) ** 2 + (u.z - s[2]) ** 2; if (q < d) d = q; } d = Math.min(d, 90 * 90); if (d > bd) { bd = d; best = s; } }
  return [best[0], best[1], best[2], Math.atan2(best[0], best[2])]; // merkeze bakar
}
/** Müttefikin ya da kendi başka adan mı: orada doğulabilir ve araç çıkarılabilir */
const hostOk = (world, p, id) => world.nations.has(id) && ['ally', 'self'].includes(relStatus(world, p.session.nationId, id));
/** Üstünde durulan müttefik adası */
const hostAt = (world, n, e) => { const h = nationAt(world, e.x, e.z); return h && relStatus(world, n.id, h.id) === 'ally' ? h : null; };
function spot(world, p, where, host = 0) { const n = world.nations.get(host || p.session.nationId); if (where === 'front') return frontSpot(world, p.session.nationId); const s = homeSpawn(n); const o = pushOut(world, s[0] + Math.random() * 4 - 2, s[2] + Math.random() * 4 - 2, 0.5, s[1]); return [o.x, s[1], o.z, s[3]]; }
/** Yaya varlığı oluşturur ve istemciyi oraya taşır. */
function makeFoot(world, p, x, y, z, yaw) {
  const e = addEnt(world, 'player', p.session.nationId, x, y, z, yaw, { pid: p.session.accountId, role: 'player' }); e.maxHp = Math.round(PLAYER_HP * branchMul(world, e.nationId, 'land')); e.hp = e.maxHp; e.sub = WEAPON_INDEX[p.weapon];
  p.session.entId = e.id; p.session.vehId = 0; resetMove(world, p, e); return e;
}
function resetMove(world, p, e) { p.corrAt = world.time; p.budget = 2; p.moveAt = world.time; p.airT = 0; p.fallV = 0; p.lastAgl = 0; p.youDirty = true; p.lx = e.x; p.lz = e.z; sendCorrect(p, e); }
export function spawnFoot(world, p, where) {
  if (where === 'ally' && !hostOk(world, p, p.host)) where = 'home'; const s = spot(world, p, where, where === 'ally' ? p.host : 0), e = makeFoot(world, p, s[0], s[1], s[2], s[3]); p.where = where; p.session.respawnAt = 0; refill(p); e.protUntil = world.time + PROTECT; p.fresh = true; p.bail = 0; return e;
}

// ---------- Hareket ----------
const VMAX = { soldier: 10.5, land: 1.4, sea: 1.4, heli: 1.45, plane: 1.5 };
export function handleMove(world, session, m) {
  const p = playerOf(world, session); if (!p || !m || session.watch?.ride) return; /* gemide: yeri sunucu belirler */ const e = entOf(world, p); if (!e || m.id !== e.id || e.hp <= 0) return;
  if (!vec3(m.p) || !vec3(m.v) || !Array.isArray(m.q) || m.q.length !== 4 || !m.q.every(fin)) return;
  const ql = Math.hypot(m.q[0], m.q[1], m.q[2], m.q[3]); if (ql < 0.9 || ql > 1.1) return;
  const now = world.time, S = simOf(world), foot = e.cls === 'soldier', el = Math.min(1, Math.max(0, now - p.moveAt)); p.moveAt = now;
  if (p.fresh) { p.fresh = false; if (e.protUntil > now - 60) e.protUntil = now + PROTECT; }
  const vmax = foot ? VMAX.soldier + p.bail : e.def.speed * VMAX[e.cls]; if (p.bail > 0) p.bail = Math.max(0, p.bail * Math.exp(-el * 0.5) - el);
  p.budget = Math.min(vmax * 0.6 + 3, p.budget + el * vmax * 1.25);
  let [x, y, z] = m.p; const dx = x - e.x, dy = y - e.y, dz = z - e.z;
  // Askerin düşüşü bütçeden sayılmaz ama sınırlıdır
  const cost = foot ? Math.hypot(dx, dz) + Math.max(0, dy) * 0.6 : Math.hypot(dx, dy, dz), fallBad = foot && dy < -(8 + 75 * Math.max(el, 0.1));
  if (cost > p.budget || fallBad || x * x + z * z > WORLD_R * WORLD_R || y > 50000 || y < -30) return correct(world, p, e);
  // Zemin, bina, siper
  const g = groundY(world, x, z);
  if (foot) {
    if (y < g - 1.6) y = g; // hafif gömülme düzeltilir, ışınlanma sayılmaz
    if (insideBox(world, x, y + 0.9, z, 0.45) || (cost > 0.4 && pathBlocked(world, e.x, e.y + 1, e.z, x, y + 1, z, 0.45))) return correct(world, p, e);
    const sup = Math.max(-1.8, supportY(world, x, z, y)); if (y > sup + 2.6 && !(m.f & F.CHUTE) && dy > -0.02 * Math.max(1, el * 20)) p.airT += el; else p.airT = Math.max(0, p.airT - el * 2); if (p.airT > 2.2) { e.y = sup; p.airT = 0; return correct(world, p, e); }
    if (y > sup + 0.6) { if (dy < 0 && el > 0) p.fallV = m.f & F.CHUTE ? 0 : Math.min(p.fallV, Math.max(-60, Math.min(m.v[1], 0))); } else { if (p.fallV < -14 && g > -1) hurt(world, e, (-p.fallV - 12) * 7, null); p.fallV = 0; if (e.hp <= 0) return; }
  } else if (e.cls === 'land') {
    if (g < -4.5) return correct(world, p, e); if (y < g - 2) y = g;
    if (insideBox(world, x, y + 1.2, z, 1.4)) return correct(world, p, e);
  } else if (e.cls === 'sea') { if (g > -0.6 && groundY(world, e.x, e.z) <= -0.6) return correct(world, p, e); y = Math.max(-3, Math.min(3, y)); }
  // Hız: bildirilen ile sınırlanır (merminin taşıyıcı hızı buradan gelir)
  let [vx, vy, vz] = m.v; const vl = Math.hypot(vx, vy, vz), vm = foot ? Math.max(vmax, 60) : vmax; if (vl > vm) { vx *= vm / vl; vy *= vm / vl; vz *= vm / vl; }
  const ovy = e.vy, ox = e.x, oy = e.y, oz = e.z; p.budget -= cost;
  e.x = x; e.y = y; e.z = z; e.vx = vx; e.vy = vy; e.vz = vz; e.qx = m.q[0] / ql; e.qy = m.q[1] / ql; e.qz = m.q[2] / ql; e.qw = m.q[3] / ql;
  if (fin(m.ay)) e.ay = foot ? Math.atan2(Math.sin(m.ay), Math.cos(m.ay)) : Math.max(-7, Math.min(7, m.ay)); if (fin(m.ap)) e.ap = Math.max(-1.57, Math.min(1.57, m.ap)); if (fin(m.th)) e.th = Math.max(0, Math.min(1.2, m.th));
  e.flags = (e.flags & ~OWN_FLAGS) | ((m.f | 0) & OWN_FLAGS); gridMove(S, e); p.lx = x; p.lz = z;
  if (e.cls === 'plane' || e.cls === 'heli') airContact(world, p, e, ox, oy, oz, Math.min(ovy, vy, el > 0.03 ? dy / el : 0), g);
}
function correct(world, p, e) { if (world.time - p.corrAt < 0.35) return; p.corrAt = world.time; p.budget = Math.max(p.budget, 1.5); e.vx = e.vy = e.vz = 0; sendCorrect(p, e); }

/** Uçak/helikopter: binaya, zemine, suya temas */
function airContact(world, p, e, ox, oy, oz, vy, g) {
  const sp = Math.hypot(e.vx, e.vz), full = Math.hypot(sp, e.vy);
  if (full > 9) { const l = boxesAt(world, e.x, e.z), h = e.hh; for (let k = 0; k < l.length; k++) if (segB(l[k], ox, oy + h, oz, e.x - ox, e.y - oy, e.z - oz, -0.3) >= 0) return destroy(world, e, null); }
  const sup = supportY(world, e.x, e.z, e.y), agl = e.y - Math.max(sup, 0), was = p.lastAgl || 0; p.lastAgl = agl;
  if (agl > 0.7) return; // havada
  if (sup < -0.4) { if (e.y < 0.6) destroy(world, e, null); return; } // suya çarptı
  if (e.y < sup - 3) return destroy(world, e, null);
  rot(e, 0, 1, 0); const up = V.y, heli = e.cls === 'heli';
  if (up < (heli ? 0.72 : 0.8)) return destroy(world, e, null);
  if (was > 0.7) { const s = -vy, bad = heli ? 9 : 9.5, soft = heli ? 5 : 5.5; if (s > bad) return destroy(world, e, null); if (s > soft) hurt(world, e, (s - soft) / (bad - soft) * e.maxHp * 0.6, null); }
  if (!heli && sp > 30 && groundY(world, e.x + e.vx * 0.12, e.z + e.vz * 0.12) - g > sp * 0.12 * 0.16) return destroy(world, e, null); // engebeli araziye hızlı iniş
}

// ---------- Ateş ----------
const FIXED = { jet_cannon: 0.35, heli_rocket: 0.5, aam: 0.9, agm: 0.9 };
export function handleFire(world, session, m) {
  const p = playerOf(world, session); if (!p || !m || typeof m.w !== 'string' || !Object.hasOwn(WEAPONS, m.w)) return false; const e = entOf(world, p); if (!e || e.hp <= 0) return false;
  const w = WEAPONS[m.w], now = world.time, foot = e.cls === 'soldier'; if (!vec3(m.o) || !vec3(m.d)) return false;
  if (foot ? p.weapon !== m.w || now < p.reloadUntil || magOf(p, m.w) <= 0 || (e.flags & F.CHUTE) : !e.def.weapons.includes(m.w) || !(e.ammo[m.w] > 0)) return false;
  // Atış hızı: ağ dalgalanması için küçük birikim payı
  const iv = 60 / w.rpm, tat = e.cd[m.w] || 0; if (now + 0.15 < tat) return false;
  let [x, y, z] = m.o; const lim = (foot ? 2.2 : e.rad + 3) + Math.hypot(e.vx, e.vy, e.vz) * 0.25; if (Math.hypot(x - e.x, y - e.y - (foot ? 1.4 : e.hh), z - e.z) > lim) return false;
  let [dx, dy, dz] = m.d; const dl = Math.hypot(dx, dy, dz); if (dl < 0.5 || dl > 2) return false; dx /= dl; dy /= dl; dz /= dl;
  if (FIXED[m.w]) { rot(e, 0, 0, -1); if (V.x * dx + V.y * dy + V.z * dz < Math.cos(FIXED[m.w])) return false; }
  // Namlu duvarın öbür yanındaysa göğüsten başlat
  if (foot && pathBlocked(world, e.x, e.y + 1.2, e.z, x, y, z, 0)) { x = e.x; y = e.y + 1.3; z = e.z; }
  const src = { owner: e.id, pid: session.accountId, nationId: session.nationId, wid: m.w }, mul = branchMul(world, session.nationId, foot ? 'land' : e.def.branch);
  if (w.kind === 'missile') {
    const t = missileTarget(world, e, m, w, dx, dy, dz, session.nationId); launch(world, m.w, x, y, z, dx, dy, dz, e.vx, e.vy, e.vz, src, mul, t); emitShot(world, m.w, e.id, session.nationId, x, y, z, dx * 40 + e.vx, dy * 40 + e.vy, dz * 40 + e.vz);
  } else if (w.kind === 'bomb' || w.kind === 'torpedo') { if (w.kind === 'bomb' && y - groundY(world, x, z) < 4) return false; launch(world, m.w, x, y, z, dx, dy, dz, e.vx, e.vy, e.vz, src, mul, w.kind === 'torpedo' ? missileTarget(world, e, m, w, dx, dy, dz, session.nationId) : null); }
  else fireProj(world, e, m.w, x, y, z, dx * w.speed + e.vx, dy * w.speed + e.vy, dz * w.speed + e.vz, src, mul, LAG_TICKS);
  e.cd[m.w] = Math.max(tat, now) + iv; e.fireAt = now; e.stirAt = now; e.protUntil = 0; p.fresh = false; p.youDirty = true;
  if (foot) { p.mag[m.w]--; if (p.mag[m.w] <= 0) startReload(world, p); } else e.ammo[m.w]--; return true;
}
function missileTarget(world, e, m, w, dx, dy, dz, nid) {
  const inCone = (x, y, z, R) => { const a = x - e.x, b = y - e.y, c = z - e.z, d = Math.hypot(a, b, c); return d < R && (a * dx + b * dy + c * dz) / (d || 1) > Math.cos(0.8); };
  if (Number.isSafeInteger(m.tgt) && m.tgt) { const t = world.ents.get(m.tgt); return t && t.kind === 'unit' && t.id !== e.id && (w.kind === 'torpedo' ? t.cls === 'sea' : w.targets.includes(t.armor)) && canDamage(world, nid, t.nationId, t.x, t.z) && inCone(t.x, t.y, t.z, w.range * 1.15) ? { id: t.id } : null; }
  if (w.targets?.includes('building')) {
    if (Array.isArray(m.tgtB)) { const n = world.nations.get(m.tgtB[0]), b = n && !(n.eliminated && !n.owner) && relStatus(world, nid, n.id) !== 'self' ? n.buildings.find((q) => q.id === m.tgtB[1]) : null; if (b && distToBuilding(n, b, e.x, e.z) < w.range * 1.15) return { b, n }; }
    if (vec3(m.tgtP) && inCone(m.tgtP[0], m.tgtP[1], m.tgtP[2], w.range * 1.2)) return { p: m.tgtP.slice() };
  }
  return null;
}
function startReload(world, p) { const w = WEAPONS[p.weapon]; if (p.reloadUntil || magOf(p, p.weapon) >= w.mag || resOf(p, p.weapon) === 0) return; p.reloadUntil = world.time + w.reload; p.youDirty = true; }
export function handleReload(world, session) { const p = playerOf(world, session), e = p && world.ents.get(session.entId); if (e) startReload(world, p); }
export function handleWeapon(world, session, m) {
  const p = playerOf(world, session), n = world.nations.get(session?.nationId); if (!p || !n || typeof m?.w !== 'string' || !INFANTRY_WEAPONS.includes(m.w) || (m.w !== 'rifle' && !n.weapons.includes(m.w)) || p.weapon === m.w) return;
  p.weapon = m.w; p.reloadUntil = 0; p.youDirty = true; const e = world.ents.get(session.entId); if (e) { e.sub = WEAPON_INDEX[m.w]; e.stirAt = world.time; } if (magOf(p, m.w) <= 0) startReload(world, p);
}
/** Flare at; AI de kullanır. */
export function dropFlares(world, e) {
  if (!e || e.def?.branch !== 'air' || e.flares <= 0 || world.time < e.flareCd) return false; e.flares = Math.max(0, e.flares - FLARES.perUse); e.flareCd = world.time + FLARES.cooldown; e.flareAt = world.time; e.flareSeq++;
  if (seenBy(simOf(world), e.x, e.z, 3000)) world.out.near(e.x, e.z, 3000, { t: 'flare', id: e.id, p: [e.x, e.y, e.z], v: [e.vx, e.vy, e.vz] }); return true;
}
export function handleFlare(world, session) { const p = playerOf(world, session), e = p && world.ents.get(session.vehId); if (dropFlares(world, e)) p.youDirty = true; }

// ---------- İşlemler ----------
const inCombat = (world, p) => world.time - p.hurtAt < COMBAT_LOCK;
/** where: front | home | ally (to: müttefik devlet) */
export function deploy(world, p, where, to = 0) {
  if (where !== 'front' && where !== 'home' && where !== 'ally') return err('Geçersiz bölge'); const s = p.session, e = world.ents.get(s.entId), ally = where === 'ally';
  if (ally && (!world.nations.has(to) || !['ally', 'self'].includes(relStatus(world, s.nationId, to)))) return err('Yalnız kendi adalarına ve müttefikinin üssüne gidebilirsin');
  if (s.vehId) return err('Önce araçtan in'); if (!e && ally) return err('Önce yeniden doğmalısın'); if (!e) { p.where = where; return ok({ respawnAt: s.respawnAt }); }
  if (inCombat(world, p)) return err('Çatışmadayken intikal edilemez: 8 saniye hasar almadan bekle');
  endWatch(p); const q = spot(world, p, where, ally ? to : 0); placeEnt(world, e, q[0], q[1], q[2], q[3]); e.flags = 0; e.hp = Math.max(e.hp, e.maxHp * 0.5); e.protUntil = world.time + PROTECT; p.fresh = true; p.where = where; p.host = ally ? to : 0; p.bail = 0; refill(p); resetMove(world, p, e); return ok({ x: e.x, z: e.z });
}

/** Ada kaybında: araç stoğa, oyuncu yeni adasının karargâhına. Cephedeyken olduğu yerde kalır */
export function movePlayerHome(world, p, force = false) {
  const s = p.session, v = world.ents.get(s.vehId); p.where = 'home'; if (v) { toStock(world, v); s.vehId = 0; s.entId = 0; spawnFoot(world, p, 'home'); return; }
  const e = world.ents.get(s.entId); if (!e || (!force && e.x * e.x + e.z * e.z < 500 * 500)) return; endWatch(p); const q = spot(world, p, 'home'); placeEnt(world, e, q[0], q[1], q[2], q[3]); e.flags = 0; e.protUntil = world.time + PROTECT; p.fresh = true; p.bail = 0; resetMove(world, p, e);
}
// ---------- Uzaktan izleme ----------
/** args: {raid:id} | {front:true} | {} (bitir). İzlerken asker olduğu yerde durur; vurulursa izleme biter. */
export function watch(world, p, args) {
  const s = p.session, e = world.ents.get(s.entId); if (!args.raid && !args.front) { const ride = s.watch?.ride; endWatch(p); if (ride) { p.where = 'home'; movePlayerHome(world, p, true); } return ok(); } if (s.watch?.ride) return err('Gemidesin'); if (s.vehId) return err('İzlemek için önce araçtan in'); if (!e) return err('Önce yeniden doğmalısın'); if (inCombat(world, p)) return err('Çatışmadayken izlenemez: 8 saniye hasar almadan bekle');
  const w = { raid: args.raid || 0, ride: !!args.ride, x: 0, z: 0, t0: world.time }; if (w.ride) { const r = simOf(world).raids.find((q) => q.id === w.raid && q.from === s.nationId); if (!r || r.state !== 'out') return err('Gemiye yalnız filo yoldayken binilir'); if (!shipsIn(r)) return err('Bu baskında binilecek gemi yok'); } if (!aimWatch(world, p, w)) return err(w.raid ? 'Baskın bulunamadı' : 'Cephede piyaden yok'); s.watch = w; if (w.ride) p.fresh = false; return ok({ x: w.x, z: w.z });
}
const shipsIn = (r) => (r.units.landing || 0) + (r.units.destroyer || 0) + (r.units.patrol || 0) + (r.units.rifleman || 0) + (r.units.jeep || 0) + (r.units.apc || 0) + (r.units.tank || 0) > 0;
/** Çıkarma gemisine atlayıp başka bir adaya git */
export function sail(world, n, p, to) {
  const t = world.nations.get(to), s = p.session; if (!t) return err('Böyle bir ada yok'); if (s.vehId) return err('Önce araçtan in'); if (!world.ents.get(s.entId)) return err('Önce yeniden doğmalısın'); if (s.watch?.ride) return err('Zaten gemidesin'); if (inCombat(world, p)) return err('Çatışmadayken gemiye binilemez: 8 saniye hasar almadan bekle');
  const r = startTrip(world, n, t); if (!r.ok) return r; const w = watch(world, p, { raid: r.data.id, ride: true }); return w.ok ? ok({ id: r.data.id, eta: r.data.eta, ...w.data }) : w;
}
const ridersOf = (world, r) => [...simOf(world).players.values()].filter((p) => p.session.watch?.ride && p.session.watch.raid === r.id);
/** Gemideki oyuncuları taşır; gemi kıyıya varınca indirir */
export function stepRiders(world) {
  const S = simOf(world); for (const p of S.players.values()) {
    const w = p.session.watch; if (!w?.ride) continue; const e = world.ents.get(p.session.entId), r = S.raids.find((q) => q.id === w.raid); if (!e || !r) { endWatch(p); continue; }
    const had = w.ship, sunk = !!had?.removed && had.hp <= 0, ship = carry(world, r, e, w); // yolculuktan saldırıya geçerken gemi nesnesi değişir: batma sayılmaz
    p.lx = e.x; p.lz = e.z; p.moveAt = world.time;
    if (r.state === 'attack' && r.real) { w.landT ??= world.time + 100; const beached = ship && ship.type === 'landing' && ship.ai.beachP && (ship.ai.unT || !ship.ai.beach); if (beached || !ship || world.time > w.landT || sunk) dropRider(world, p, e, world.nations.get(r.to), sunk); } else if (sunk && !ship) { endWatch(p, 'Gemin battı, üssüne dönüyorsun'); movePlayerHome(world, p, true); }
  }
}
function dropRider(world, p, e, to, sunk) {
  let x = e.x, z = e.z; if (to) { const b = beachPoint(world, to, Math.atan2(e.z - to.z, e.x - to.x)); x = b.lx; z = b.lz; } const o = pushOut(world, x, z, 0.5, LAND_Y); e.protUntil = world.time + PROTECT; e.flags = 0; placeEnt(world, e, o.x, Math.max(groundY(world, o.x, o.z), -1.2), o.z, to ? Math.atan2(o.x - to.x, o.z - to.z) : 0); if (sunk) e.hp = Math.max(1, e.hp * 0.5); p.where = 'home'; p.bail = 0; refill(p); endWatch(p, sunk ? 'Gemin battı, kıyıya yüzdün' : 'Kıyıya çıktın'); resetMove(world, p, e);
}
/** Filo dağılırken: to varsa kıyıya, yoksa herkes üssüne */
export function landRiders(world, r, to) { for (const p of ridersOf(world, r)) { const e = world.ents.get(p.session.entId); if (to && e) dropRider(world, p, e, to, false); else { endWatch(p, 'Filo geri döndü, üssündesin'); movePlayerHome(world, p, true); } } }
function aimWatch(world, p, w) {
  const S = simOf(world), id = p.session.nationId; if (!w.raid) { w.x = w.z = 0; return armiesOf(S).has(id); } const r = S.raids.find((q) => q.id === w.raid && q.from === id && q.state !== 'return'), to = r && world.nations.get(r.to); if (!to) return false; const sea = r.state === 'out' || w.ride; w.x = sea ? r.x : to.x; w.z = sea ? r.z : to.z; return true;
}
export function endWatch(p, why = '') { const s = p.session; if (!s.watch) return; s.watch = null; s.send({ t: 'watch', on: false, why }); }
function board(world, p, v) { endWatch(p); const e = world.ents.get(p.session.entId); if (e) { p.footHp = e.hp; removeEnt(world, e); } const s = p.session; s.entId = 0; s.vehId = v.id; v.driver = s.accountId; v.pid = s.accountId; v.nationId = s.nationId; v.role = 'player'; setFlag(v, F.DRIVEN, true); v.stirAt = world.time; p.reloadUntil = 0; p.bail = 0; resetMove(world, p, v); }
const PAD = { sea: 6, land: 3, heli: 4, plane: 5 };
export function spawnVehicle(world, n, p, type) {
  if (p.session.watch?.ride) return err('Gemidesin: önce ayrıl'); if (!VEHICLE_TYPES.includes(type)) return err('Bilinmeyen araç'); const s = p.session, e = world.ents.get(s.entId); if (s.vehId) return err('Zaten bir araçtasın'); if (!e) return err('Önce yeniden doğmalısın');
  if (inCombat(world, p) && !inTerritory(n, e.x, e.z)) return err('Çatışmadayken araç çağrılamaz'); if (!((n.units[type] || 0) >= 1)) return err(`Stokta ${UNITS[type].name} yok`);
  const S = simOf(world), isl = [...islandsOf(world, n), hostAt(world, n, e)].filter((c) => c && activeBuilding(world, c, UNITS[type].from)).sort((c, d) => Math.hypot(c.x - e.x, c.z - e.z) - Math.hypot(d.x - e.x, d.z - e.z))[0], b = isl && activeBuilding(world, isl, UNITS[type].from); if (!b) return err('Üretim binası çalışmıyor'); /* en yakın adandan çıkar */ const at = unitSpawn(isl, b, type); if (!at) return err('Aracın çıkacağı yer yok');
  const R = Math.hypot(UNITS[type].size[0], UNITS[type].size[2]) / 2;
  for (const u of queryUnits(S, at.x, at.z, 70, []).slice()) {
    if (u.cls === 'soldier' || Math.abs(u.y - at.y) > 12 || Math.hypot(u.x - at.x, u.z - at.z) > Math.max(u.hl, u.hw) + R + PAD[UNITS[type].cls]) continue;
    if (u.role === 'parked' && !u.driver && u.owner === n.id) toStock(world, u); else if (u.role === 'garrison' && (u.owner === n.id || u.owner === isl.id)) removeEnt(world, u); else return err('Çıkış noktası dolu: aracı çek');
  }
  if (MAX_VEHICLES_OUT != null) { const mine = S.units.filter((u) => u.owner === n.id && u.role === 'parked').sort((a, c) => a.parkedAt - c.parkedAt); while (mine.length >= MAX_VEHICLES_OUT) toStock(world, mine.shift()); }
  if (!((n.units[type] || 0) >= 1)) return err(`Stokta ${UNITS[type].name} yok`); stock(world, n, type, -1);
  const v = addEnt(world, type, n.id, at.x, at.y, at.z, at.yaw, { role: 'player' }); if (v.cls === 'plane') v.flags |= F.GEAR; v.protUntil = world.time + PROTECT; board(world, p, v); return ok({ id: v.id });
}
export function storeVehicle(world, n, p) {
  const s = p.session, v = world.ents.get(s.vehId); if (!v) return err('Bir araçta değilsin'); const own = world.nations.get(v.owner), o = own && [...islandsOf(world, own), hostAt(world, own, v)].find((c) => c && nearBuilding(world, c, v, UNITS[v.type].from, 90 + v.hl)), b = o && nearBuilding(world, o, v, UNITS[v.type].from, 90 + v.hl); if (!b) return err('Aracı kendinin ya da müttefikinin üretim binasına 90 m yaklaştır');
  if (Math.hypot(v.vx, v.vy, v.vz) > 14 || (v.def.branch === 'air' && v.y - supportY(world, v.x, v.z, v.y) > 4)) return err('Önce dur');
  if (inCombat(world, p)) return err('Çatışmadayken araç depolanamaz'); const q = unitSpawn(o, b, 'rifleman'), at = pushOut(world, b.type === 'airbase' || b.type === 'helipad' ? v.x : q.x, b.type === 'airbase' || b.type === 'helipad' ? v.z : q.z, 0.5, LAND_Y); const x = at.x, z = at.z;
  toStock(world, v); const e = makeFoot(world, p, x, supportY(world, x, z, LAND_Y + 1.5), z, q.yaw); e.hp = Math.max(1, Math.min(e.maxHp, p.footHp || e.maxHp)); return ok();
}
export function enter(world, p, id) {
  const s = p.session, e = world.ents.get(s.entId), v = world.ents.get(id); if (!e) return err(s.vehId ? 'Zaten bir araçtasın' : 'Önce yeniden doğmalısın'); if (!v || v.kind !== 'unit' || v.cls === 'soldier' || v.role !== 'parked') return err('Bu araca binilemez');
  if (v.driver) return err('Araç dolu'); const st = relStatus(world, s.nationId, v.owner); if (st !== 'self' && st !== 'ally') return err('Bu araç sana ait değil');
  if (Math.hypot(v.x - e.x, v.z - e.z) > 6 + v.hl || Math.abs(v.y - e.y) > 10) return err('Araç çok uzakta'); board(world, p, v); return ok({ id: v.id });
}
export function exitVehicle(world, p) {
  const s = p.session, v = world.ents.get(s.vehId); if (!v) return err('Bir araçta değilsin'); const sp = Math.hypot(v.vx, v.vy, v.vz), air = v.def.branch === 'air', agl = v.y - Math.max(0, supportY(world, v.x, v.z, v.y)), fly = air && agl > 4;
  if (!fly && sp > 12) return err('Önce yavaşla'); let x = v.x, y = v.y, z = v.z; const yaw = yawOf(v);
  if (!fly) {
    let done = false; const try1 = (a, c) => { if (done) return; rot(v, a, 0, c); const px = v.x + V.x, pz = v.z + V.z, o = pushOut(world, px, pz, 0.5, v.y), g = supportY(world, o.x, o.z, v.y + 1); if (g > -0.6 && !insideBox(world, o.x, g + 0.9, o.z, 0.2)) { x = o.x; z = o.z; y = g; done = true; } };
    if (v.cls === 'sea') { for (let r = v.hw + 2; r < v.hl + 34 && !done; r += 6) for (let a = 0; a < 12 && !done; a++) { const px = v.x + Math.sin(a * 0.5236) * r, pz = v.z + Math.cos(a * 0.5236) * r, g = groundY(world, px, pz); if (g > 0.6 && !insideBox(world, px, g + 0.9, pz, 0)) { x = px; z = pz; y = g; done = true; } } if (!done) { rot(v, -v.hw - 1.5, 0, 0); x = v.x + V.x; z = v.z + V.z; y = -1.2; done = true; } }
    try1(-v.hw - 1.2, 0); try1(v.hw + 1.2, 0); try1(0, v.hl + 1.2); try1(0, -v.hl - 1.2); if (!done) { x = v.x; z = v.z; y = v.y + v.hh * 2; }
  }
  const vx = v.vx, vy = v.vy, vz = v.vz; v.driver = 0; v.pid = 0; v.nationId = v.owner; v.role = 'parked'; v.parkedAt = world.time; v.th = 0; setFlag(v, F.DRIVEN | F.FIRING, false); v.stirAt = world.time;
  if (fly) { v.lost = true; v.role = 'wreck'; } else { v.vx = v.vy = v.vz = 0; }
  const e = makeFoot(world, p, x, y, z, yaw); e.hp = Math.max(1, Math.min(e.maxHp, p.footHp || e.maxHp)); if (fly) { e.vx = vx * 0.8; e.vy = Math.min(vy, 5); e.vz = vz * 0.8; e.flags |= F.CHUTE | F.AIR; p.bail = Math.hypot(e.vx, e.vz) * 1.1; p.budget = p.bail * 0.6 + 3; p.lastAgl = agl; sendCorrect(p, e); } return ok({ id: e.id, vehicle: v.id });
}
function nearBuilding(world, n, v, type, R) { for (const b of n.buildings) if (b.type === type && isActive(world, b) && distToBuilding(n, b, v.x, v.z) <= R) return b; return null; }

// ---------- Adım ----------
export function stepPlayers(world, dt) {
  const S = simOf(world), now = world.time; S.obs.length = 0;
  for (const p of S.players.values()) {
    const s = p.session; let e = entOf(world, p);
    if (!e) { if (s.vehId || s.entId) { s.vehId = 0; s.entId = 0; s.respawnAt ||= now; } if (now >= s.respawnAt) e = spawnFoot(world, p, p.where); }
    if (e) {
      p.lx = e.x; p.lz = e.z; if (p.fresh && e.protUntil && now - e.born < 60) e.protUntil = now + PROTECT; // istemci yüklenene dek koru
      if (e.cls === 'soldier') stepFoot(world, p, e, dt); else if (!e.removed) stepDriven(world, S, p, e, dt);
    }
    s.lastHurt = p.hurtAt; S.obs.push(p); p.x = p.lx; p.z = p.lz;
    if (s.watch) { if (!e || e.removed || (p.hurtAt > s.watch.t0 && !s.watch.ride)) endWatch(p, 'Askerin vuruldu, izleme bitti'); else if (!aimWatch(world, p, s.watch)) endWatch(p, s.watch.raid ? 'Baskın bitti, birlikler dönüyor' : 'Cephede piyaden kalmadı'); else S.obs.push(s.watch); }
    sendYou(world, p, entOf(world, p));
  }
  for (let i = S.units.length - 1; i >= 0; i--) { const u = S.units[i]; if (u.role === 'parked') { if (now - u.parkedAt > PARK_TIME) toStock(world, u); } else if (u.role === 'wreck') stepWreck(world, u, dt); }
}
function stepFoot(world, p, e, dt) {
  const now = world.time;
  if (p.reloadUntil && now >= p.reloadUntil) { const w = WEAPONS[p.weapon], r = resOf(p, p.weapon), need = w.mag - magOf(p, p.weapon), k = r < 0 ? need : Math.min(need, r); p.mag[p.weapon] += k; if (r >= 0) p.reserve[p.weapon] = r - k; p.reloadUntil = 0; p.youDirty = true; }
  setFlag(e, F.RELOAD, p.reloadUntil > now); setFlag(e, F.FIRING, now - e.fireAt < 0.15);
  if (e.hp < e.maxHp && now - e.hurtAt > REGEN_DELAY) { e.hp = Math.min(e.maxHp, e.hp + REGEN * dt); p.youDirty = true; }
  if (p.moveAt < now - 2) { const g = Math.max(-1.5, supportY(world, e.x, e.z, e.y)); if (e.y > g + 0.1) { e.y = Math.max(g, e.y - 8 * dt); if (e.y === g) setFlag(e, F.CHUTE | F.AIR, false); } } // istemci sustu: havada asılı kalmasın
}
function stepDriven(world, S, p, e, dt) {
  const now = world.time, sp = Math.hypot(e.vx, e.vy, e.vz); setFlag(e, F.FIRING, now - e.fireAt < 0.15);
  const g = groundY(world, e.x, e.z);
  if (e.cls === 'land' && g < -1.3 && e.y < 0.6) { hurt(world, e, e.maxHp * 0.22 * dt, null); if (e.removed) return; }
  if (e.cls === 'sea' && g > -1.2) { hurt(world, e, e.maxHp * (0.03 + sp * 0.01) * dt, null); if (e.removed) return; }
  if (now - p.moveAt > 0.6 && now - p.moveAt < 6) { e.vx = e.vy = e.vz = 0; } // bağlantı koptu: hedefleme kayan hayalet görmesin
  if ((S.tick + p.session.accountId) % 2 === 0) collide(world, S, p, e, sp);
  if ((S.tick + p.session.accountId) % 20 === 0) resupply(world, p, e, sp);
}
function collide(world, S, p, e, sp) {
  if (sp < 5 || e.cls === 'sea' && sp < 6) return; const q = queryUnits(S, e.x, e.z, 60, S.q4);
  for (let i = 0; i < q.length; i++) {
    const u = q[i]; if (u === e || u.hp <= 0 || u.removed) continue; rotInv(e, u.x - e.x, u.y + u.hh - e.y - e.hh, u.z - e.z);
    const k = u.cls === 'soldier' ? 0.2 : Math.min(u.hw, u.hl) * 0.7; if (Math.abs(V.x) > e.hw * 0.85 + k || Math.abs(V.z) > e.hl * 0.9 + k || Math.abs(V.y) > e.hh * 0.8 + u.hh * 0.8) continue;
    const rel = Math.hypot(e.vx - u.vx, e.vy - u.vy, e.vz - u.vz); if (rel < 5) continue;
    const src = { owner: e.id, pid: e.pid, nationId: e.nationId, wid: 'ram' }; if (u.cls === 'soldier') { if (e.def.branch !== 'air' || e.y - supportY(world, e.x, e.z, e.y) < 2) hurt(world, u, (rel - 3) * 14, src); continue; }
    if (rel < 14 || (e.ramAt || 0) > world.time) continue; e.ramAt = world.time + 0.8; const E = rel * rel * 0.5; hurt(world, u, E * Math.min(4, e.maxHp / u.maxHp), src); hurt(world, e, E * Math.min(4, u.maxHp / e.maxHp), null); if (e.removed) return;
  }
}
/** Kendi/müttefik üretim binası yanında, dururken yavaş tamir ve cephane */
function resupply(world, p, e, sp) {
  if (sp > 3 || world.time - e.hurtAt < 5 || (e.def.branch === 'air' && e.y - supportY(world, e.x, e.z, e.y) > 2)) return; let full = e.hp >= e.maxHp && e.flares >= (e.def.branch === 'air' ? FLARES.count : 0); for (const w of e.def.weapons) if (e.ammo[w] < WEAPONS[w].ammo) full = false; if (full) return;
  let ok1 = false; for (const n of world.nations.values()) { if (!inTerritory(n, e.x, e.z)) continue; const st = relStatus(world, p.session.nationId, n.id); if ((st === 'self' || st === 'ally') && nearBuilding(world, n, e, e.def.from, 60 + e.hl)) { ok1 = true; break; } } if (!ok1) return;
  e.hp = Math.min(e.maxHp, e.hp + e.maxHp * 0.04); for (const w of e.def.weapons) e.ammo[w] = Math.min(WEAPONS[w].ammo, e.ammo[w] + Math.max(1, Math.round(WEAPONS[w].ammo * 0.06))); if (e.def.branch === 'air') e.flares = Math.min(FLARES.count, e.flares + 3); p.youDirty = true;
}
/** Havada terk edilen araç düşer ve parçalanır. */
function stepWreck(world, v, dt) {
  v.vy -= 9.81 * dt; const k = 1 - 0.05 * dt; v.vx *= k; v.vz *= k; v.x += v.vx * dt; v.y += v.vy * dt; v.z += v.vz * dt; gridMove(simOf(world), v); if (v.y <= Math.max(0, supportY(world, v.x, v.z, v.y + 2)) + 0.3 || insideBox(world, v.x, v.y + 1, v.z, 0)) destroy(world, v, null);
}
function sendYou(world, p, e) {
  const s = p.session, now = world.time; if (!p.youDirty && !(e && (e.id !== p.youEnt || Math.ceil(e.hp) !== p.youHp))) return; if (now - p.youAt < 0.09 && e && e.id === p.youEnt && e.hp > 0) return;
  p.youDirty = false; p.youAt = now; p.youEnt = e ? e.id : 0; p.youHp = e ? Math.ceil(e.hp) : 0; const foot = e && e.cls === 'soldier', n = world.nations.get(s.nationId), ammo = {}, reserve = {};
  if (e && !foot) Object.assign(ammo, e.ammo); else { for (const w of INFANTRY_WEAPONS) if (w === 'rifle' || n?.weapons.includes(w)) { ammo[w] = magOf(p, w); reserve[w] = resOf(p, w); } }
  s.send({ t: 'you', you: { entId: foot ? e.id : 0, vehId: e && !foot ? e.id : 0, vehType: e && !foot ? e.type : null, hp: p.youHp, maxHp: e ? e.maxHp : PLAYER_HP, dead: !e, respawnAt: s.respawnAt, ammo, reserve, reloadUntil: foot ? p.reloadUntil : 0, flares: e ? e.flares : 0, weapon: p.weapon, hurtAt: p.hurtAt > 0 ? p.hurtAt : 0, protUntil: e ? e.protUntil : 0, nationId: s.nationId } });
}
