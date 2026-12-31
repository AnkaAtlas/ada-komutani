// Hasar, ölüm, ödül, asist, seri; patlama alanı; bina hasarı.
import { UNITS, WEAPONS, BUILDINGS, DAMAGE_MUL, RESPAWN_DELAY, INFANTRY_SHARE, MELTDOWN } from '../../shared/config.js';
import { yawTo } from '../../shared/geom.js';
import { canDamage, nationAt, relStatus, rootOf, rootId } from '../world.js';
import { simOf, removeEnt, stock, queryUnits, emitBoom } from './state.js';
import { distUnit, distBox, los, natInfo, isFront, buildingAt } from './collide.js';
import { slotAt } from '../../shared/terrain.js';
import { nationAtSlot } from '../world.js';
import { deps } from './deps.js';

const PLAYER_REWARD = 100, ASSIST_WINDOW = 15, STREAKS = new Set([3, 5, 7, 10, 15, 20, 30]);
const r1 = (v) => Math.round(v * 10) / 10;
/** Varlığın görünen adı */
export function nameOf(world, e) { if (!e) return ''; if (e.pid) { const s = world.sessions.get(e.pid) || simOf(world).players.get(e.pid)?.session; if (s) return s.name; } return e.def ? e.def.name : e.name || ''; }
const P = (world, pid) => (pid ? simOf(world).players.get(pid) : null);
const toP = (world, pid, msg) => { const p = P(world, pid); if (p) p.session.send(msg); };

/**
 * Birliğe hasar. src: {owner:varlık id, pid, nationId, wid, name?} ya da null (çarpma, boğulma).
 * @returns uygulanan hasar (0: izin yok / korumalı)
 */
export function hurt(world, e, raw, src, head = false) {
  if (!e || e.removed || e.hp <= 0 || !(raw > 0) || e.kind !== 'unit') return 0;
  const now = world.time; if (src) {
    if (!src.pid && src.nationId && rootOf(world, world.nations.get(src.nationId))?.eliminated) return 0;
    if (e.protUntil > now || !canDamage(world, src.nationId, e.nationId, e.x, e.z)) return 0;
  }
  const d = Math.min(raw, e.hp); e.hp -= raw; if (e.hp < 0.01) e.hp = 0; e.hurtAt = now; e.stirAt = now;
  if (src) {
    e.hurtBy = src.owner; const log = e.log || (e.log = []); let r = null;
    for (const l of log) if (l.pid === src.pid && l.nationId === src.nationId) { r = l; break; }
    if (!r) { if (log.length > 7) log.shift(); log.push(r = { pid: src.pid, nationId: src.nationId, owner: src.owner, wid: src.wid, name: src.name, amt: 0, t: now }); } r.amt += d; r.t = now; r.wid = src.wid; r.owner = src.owner; r.inf = src.inf;
  }
  if (e.pid) {
    const v = P(world, e.pid); if (v) {
      v.hurtAt = now; v.youDirty = true; v.dmgAcc = (v.dmgAcc || 0) + d;
      if (src && (now - (v.dmgSent || 0) > 0.08 || e.hp <= 0)) { const a = world.ents.get(src.owner), x = src.sx ?? a?.x ?? src.x ?? e.x, z = src.sz ?? a?.z ?? src.z ?? e.z; v.session.send({ t: 'dmg', dir: Math.round(yawTo(x - e.x, z - e.z) * 1000) / 1000, amount: r1(v.dmgAcc) }); v.dmgAcc = 0; v.dmgSent = now; }
    }
  }
  if (src?.pid) toP(world, src.pid, { t: 'hitmark', kill: e.hp <= 0, head, type: e.type });
  if (e.hp <= 0) destroy(world, e, src);
  return d;
}

/** Birliği yok eder; ödülleri dağıtır. src null ise son 12 sn içinde hasar veren sorumlu sayılır (düşürülen uçak vb.). */
export function destroy(world, e, src, why = '') {
  if (e.removed) return; const S = simOf(world), now = world.time; e.hp = 0;
  let w = src?.wid || why || 'crash';
  if (!src && e.log) { let b = null; for (const l of e.log) if (now - l.t < 12 && (!b || l.t > b.t)) b = l; if (b && canDamage(world, b.nationId, e.nationId, e.x, e.z)) src = b; }
  const soldier = e.cls === 'soldier', vic = world.nations.get(e.nationId), knRaw = src ? world.nations.get(src.nationId) : null, kn = rootOf(world, knRaw), ke = src ? world.ents.get(src.owner) : null;
  const byName = src ? (src.pid ? nameOf(world, src) : src.name || (ke ? nameOf(world, ke) : kn?.name || '')) : '', victim = nameOf(world, e), victimPid = e.pid;
  // Ödül
  const value = (e.type === 'player' ? PLAYER_REWARD : UNITS[e.type]?.reward || 0) + (victimPid && !soldier ? PLAYER_REWARD : 0);
  if (src && kn) {
    const k = P(world, src.pid);
    if (k) {
      if (value) { reward(world, k, value, `${victim} ${soldier ? 'etkisiz' : 'imha edildi'}`, e); kn.stats.kills = (kn.stats.kills || 0) + 1; deps.event(world, kn, soldier ? 'kill' : 'vehicle'); }
      k.streak++; if (STREAKS.has(k.streak)) reward(world, k, 25 * k.streak, `${k.streak} seri!`, e);
    } else {
      if (!isFront(e.x, e.z)) deps.addScore(world, kn, value / 20);
      if (src.inf && soldier && value && !kn.isAI) infantryPay(world, S, kn, Math.round(value * INFANTRY_SHARE), victim, isFront(e.x, e.z));
    }
  }
  if (e.log && value) for (const l of e.log) {
    if (!l.pid || l.pid === src?.pid || now - l.t > ASSIST_WINDOW || l.amt < e.maxHp * 0.12) continue; const a = P(world, l.pid);
    if (a) reward(world, a, Math.max(5, Math.round(value * 0.5 * Math.min(1, l.amt / e.maxHp))), `Asist: ${victim}`, e);
  }
  if (vic && victimPid) { vic.stats.deaths = (vic.stats.deaths || 0) + 1; world.dirty.add(vic.id); }
  if (victimPid || src?.pid) { const m = { t: 'kill', by: byName, victim, w, byN: src?.nationId || 0, vicN: e.nationId }; if (victimPid && src?.pid) world.out.all(m); else world.out.near(e.x, e.z, 5000, m); }
  if (!soldier) emitBoom(world, e.x, e.y + e.hh, e.z, Math.min(30, e.rad * 1.3), e.cls === 'plane' || e.cls === 'heli' ? (e.flags & 512 ? 'air' : 'vehicle') : 'vehicle');
  // Stok ve bağlı kayıtlar
  if (e.role === 'army' && e.ref) { e.ref.lost++; e.ref.dirty = true; }
  if (e.role === 'garrison' && vic) stock(world, vic, e.type, -1);
  else if (e.role === 'raid' && e.ref) { const u = e.ref.units; if (u[e.type]) u[e.type]--; e.ref.dirty = true; if (e.ai?.hold) for (const t in e.ai.hold) { u[t] = Math.max(0, (u[t] || 0) - e.ai.hold[t]); } }
  if (e.ai && soldier && S.front) S.front.kills++;
  removeEnt(world, e);
  if (victimPid) playerDied(world, victimPid, byName, w, e);
}
/** Oyuncunun piyadesi asker vurdu: ödülün yarısı devlete */
function infantryPay(world, S, n, amount, victim, front) {
  const p = S.players.get(n.accountId), a = front && S.armies?.get(n.id); if (a) { deps.event(world, n, 'front'); a.kills++; a.earned += amount; a.dirty = true; } if (p) reward(world, p, amount, `Piyaden: ${victim} etkisiz`); else deps.addMoney(world, n, amount);
}
function playerDied(world, pid, by, w, e) {
  const p = P(world, pid); if (!p) return; const s = p.session; s.entId = 0; s.vehId = 0; s.respawnAt = world.time + RESPAWN_DELAY; p.streak = 0; p.lx = e.x; p.lz = e.z; p.reloadUntil = 0; p.youDirty = true;
  p.where = isFront(e.x, e.z) ? 'front' : 'home'; const h = p.where === 'home' && nationAt(world, e.x, e.z); if (h && h.id !== s.nationId && ['ally', 'self'].includes(relStatus(world, s.nationId, h.id))) { p.where = 'ally'; p.host = h.id; } /* müttefikin adasında düşen orada doğar */ s.send({ t: 'died', by, w, respawnAt: s.respawnAt, ...(p.where === 'ally' && { host: p.host }) });
}
export function reward(world, p, amount, why, at) {
  const n = world.nations.get(p.session.nationId); if (!n || !(amount > 0)) return; amount = Math.round(amount); deps.addMoney(world, n, amount); deps.addScore(world, n, Math.max(1, Math.round(amount / 6)));
  const m = { t: 'reward', amount, why }; if (at) { m.x = r1(at.x); m.y = r1(at.y + 1); m.z = r1(at.z); } p.session.send(m);
}

/** Binaya hasar (çarpanlar uygulanmış). İzin: etkin savaş + kalkansız. */
export function damageBuilding(world, n, b, dmg, fromNationId, src = null) {
  if (!b || !n || (n.eliminated && !n.owner) || !(dmg > 0) || b.hp <= 0 || !n.buildings.includes(b)) return 0;
  if (fromNationId && !src?.pid && rootOf(world, world.nations.get(fromNationId))?.eliminated) return 0;
  const p = buildingAt(n, b); if (!canDamage(world, fromNationId, n.id, p.x, p.z, true)) return 0;
  const d = Math.min(dmg, b.hp); b.hp -= dmg; world.dirty.add(n.id); (world.raidedAt ||= new Map()).set(n.id, world.time);
  if (src?.pid) toP(world, src.pid, { t: 'hitmark', kill: b.hp <= 0, head: false, type: b.type });
  if (b.hp > 0.01) { world.out.nation(n); return d; }
  b.hp = 0; emitBoom(world, p.x, p.y + BUILDINGS[b.type].h / 2, p.z, 14 + BUILDINGS[b.type].w * 6, 'building');
  const k = P(world, src?.pid); if (k) { reward(world, k, b.type === 'hq' ? 1500 : 60 + BUILDINGS[b.type].cost * 0.1, `${BUILDINGS[b.type].name} yıkıldı`, p); toKill(world, k, n, b, src); }
  deps.event(world, world.nations.get(fromNationId), 'raze'); const r = src?.ref || null; if (r) r.razed = (r.razed || 0) + 1;
  deps.buildingDestroyed(world, n, b, fromNationId); simOf(world).nat.delete(n.id); world.out.nation(n); if (b.type === 'nuclear') meltdown(world, n, p, fromNationId); return d;
}
/** Nükleer santral patlaması: komşu binalara ve yakındaki bütün birliklere, iki tarafa da */
function meltdown(world, n, p, from) {
  const S = simOf(world), R = MELTDOWN.r; emitBoom(world, p.x, p.y + 10, p.z, R, 'building'); for (const q of S.players.values()) { const e = world.ents.get(q.session.vehId || q.session.entId); if (e && (e.x - p.x) ** 2 + (e.z - p.z) ** 2 < 4e6) q.session.send({ t: 'banner', title: 'Nükleer santral patladı', text: `${n.name} adasındaki santral yıkıldı.`, kind: 'war' }); }
  for (const e of queryUnits(S, p.x, p.z, R + 20, []).slice()) { const d = Math.hypot(e.x - p.x, e.y - p.y, e.z - p.z); if (d < R && e.hp > 0 && !e.removed) hurt(world, e, MELTDOWN.unit * (1 - d / R) * (e.armor === 'flesh' ? 1 : 4), null); }
  for (const o of n.buildings.slice()) { const q = buildingAt(n, o), d = Math.hypot(q.x - p.x, q.z - p.z); if (d < R && o.hp > 0) damageBuilding(world, n, o, MELTDOWN.building * (1 - d / R), from, null); }
}
function toKill(world, k, n, b, src) { world.out.near(n.x, n.z, 5000, { t: 'kill', by: k.session.name, victim: BUILDINGS[b.type].name, w: src.wid || '', byN: k.session.nationId, vicN: n.id }); }

const seenB = [];
/** Alan hasarı. src: {owner,pid,nationId,wid,mul}. skipE/skipB: doğrudan isabet alan (tam hasarını ayrıca almış) */
export function explode(world, x, y, z, src, skipE, skipB, k) {
  const S = simOf(world), w = WEAPONS[src.wid], R = w.splash || 0; if (R <= 0) return; const mul = DAMAGE_MUL[w.kind], q = queryUnits(S, x, z, R + 55, S.q3), n0 = q.length;
  if (R >= 3) emitBoom(world, x, y, z, R, k);
  for (let i = 0; i < n0; i++) {
    const e = q[i]; if (e === skipE || e.hp <= 0 || e.removed || rootId(world, e.nationId) === rootId(world, src.nationId)) continue; const dx = e.x - x, dy = e.y - y, dz = e.z - z, m = R + e.rad * 2; if (dx * dx + dy * dy + dz * dz > m * m) continue;
    const d = distUnit(e, x, y, z); if (d >= R) continue; let f = d < R * 0.2 ? 1 : 1 - (d - R * 0.2) / (R * 0.8);
    if (e.cls === 'soldier' && f < 0.9 && !los(world, x, y + 0.6, z, e.x, e.y + 1.1, e.z)) f *= 0.3;
    hurt(world, e, w.dmg * src.mul * mul[e.armor] * f, src);
  }
  if (isFront(x, z) || mul.building <= 0) return; const s = slotAt(x, z), n = s < 0 ? null : nationAtSlot(world, s); if (!n) return;
  // Bir bina birden çok kutudan oluşabilir: en yakın kutu sayılır, tek kez hasar alır
  const boxes = natInfo(world, n).boxes; seenB.length = 0;
  for (let i = 0; i < boxes.length;) { const b = boxes[i].b; let d = 1e9; while (i < boxes.length && boxes[i].b === b) { const q2 = distBox(boxes[i], x, y, z); if (q2 < d) d = q2; i++; } if (b !== skipB && d < R) seenB.push(b, d); }
  const l = seenB.slice(); for (let i = 0; i < l.length; i += 2) damageBuilding(world, n, l[i], w.dmg * src.mul * mul.building * (1 - l[i + 1] / R), src.nationId, src);
}
