// Baskınlar: stoktan düşer, yolda soyut; hedef izleniyorsa gerçek varlıklarla, yoksa soyut savaş. Kalanlar stoğa döner.
import { UNITS, UNIT_TYPES, BUILDINGS, DEFENSE, researchMul } from '../../shared/config.js';
import { atWar, isShielded, isActive } from '../world.js';
import { simOf, addEnt, removeEnt, stock, rnd, F, seenBy } from './state.js';
import { groundY, natInfo, buildingAt, pushOut } from './collide.js';
import { initSoldier, initVehicle, stepUnitAI, setB, chooseBuilding } from './ai.js';
import { damageBuilding } from './damage.js';

export const MAX_RAIDS = 3, MAX_RAID_UNITS = 80, ATTACK_TIME = 210;
const OK_TYPES = new Set(UNIT_TYPES.filter((t) => t !== 'cargo')), SLOTS = { rifleman: 1, jeep: 3, apc: 5, tank: 6 }, HOLD = 14;
const LIM = { soldier: 14, land: 6, sea: 6, air: 4 }, WATCH = 2000;
const ok = (data) => ({ ok: true, data }), err = (e) => ({ ok: false, err: e });
const total = (r) => { let n = 0; for (const t in r.units) n += r.units[t]; return n; };
const owner = (world, id) => { const n = world.nations.get(id), p = n && !n.isAI ? simOf(world).players.get(n.accountId) : null; return p || null; };

export function startRaid(world, n, args) {
  const S = simOf(world), to = world.nations.get(args?.to); if (!to || to === n) return err('Geçersiz hedef'); if (!atWar(world, n.id, to.id)) return err('Baskın için etkin savaş gerekli'); if (isShielded(world, to)) return err('Hedef kalkan altında');
  if (S.raids.filter((r) => r.from === n.id).length >= MAX_RAIDS) return err(`Aynı anda en çok ${MAX_RAIDS} baskın`);
  const units = {}; let sum = 0; for (const [t, c] of Object.entries(args.units || {})) { if (!c) continue; if (!OK_TYPES.has(t) || !Number.isSafeInteger(c) || c < 0) return err('Geçersiz birlik'); if ((n.units[t] || 0) < c) return err(`Stokta yeterli ${UNITS[t].name} yok`); units[t] = c; sum += c; }
  if (!sum) return err('Birlik seçilmedi'); if (sum > MAX_RAID_UNITS) return err(`Bir baskında en çok ${MAX_RAID_UNITS} birlik`);
  for (const t in units) stock(world, n, t, -units[t]);
  const d = Math.hypot(to.x - n.x, to.z - n.z), slow = Object.keys(units).some((t) => UNITS[t].branch !== 'air'), travel = Math.max(35, Math.min(260, d / (slow ? 26 : units.heli ? 60 : 130)));
  const r = { id: S.raidId++, from: n.id, to: to.id, units, state: 'out', t0: world.time, t1: world.time + travel, travel, x: n.x, z: n.z, ents: [], real: false, until: 0, razed: 0, dirty: true, tick: 0, sent: sum }; S.raids.push(r);
  world.out.news(`${n.name}, ${to.name} üzerine baskın başlattı!`, 'war', [n.id, to.id]); banner(world, to.id, 'Baskın geliyor!', `${n.name} kuvvetleri adana yöneldi. Tahmini varış: ${Math.round(travel)} sn`); return ok({ id: r.id, eta: r.t1 });
}
const banner = (world, id, title, text) => { const p = owner(world, id); if (p) p.session.send({ t: 'banner', title, text, kind: 'war' }); };
export function recallRaid(world, n, id) { const r = simOf(world).raids.find((q) => q.id === id && q.from === n.id); if (!r) return err('Baskın bulunamadı'); if (r.state === 'return') return err('Zaten dönüyor'); retreat(world, r); return ok(); }

function retreat(world, r) {
  if (r.state === 'return') return; const to = world.nations.get(r.to), was = r.state; r.dirty = true;
  if (r.real) { r.state = 'leave'; r.until = world.time + 45; const n = to || { x: r.x, z: r.z }; for (const e of r.ents) if (!e.removed) { const a = e.ai; a.b = null; a.mode = 'go'; a.leave = true; a.noDog = true; a.beach = false; a.hold2 = null; const d = Math.hypot(e.x - n.x, e.z - n.z) || 1; a.gx = n.x + (e.x - n.x) / d * 2600; a.gz = n.z + (e.z - n.z) / d * 2600; a.gy = 320; a.arrive = 0; } return; }
  r.state = 'return'; const f = world.nations.get(r.from), p = was === 'out' ? Math.min(1, (world.time - r.t0) / r.travel) : 1; r.sx = r.x; r.sz = r.z; r.t0 = world.time; r.t1 = world.time + Math.max(5, r.travel * p * 0.8); if (!f) r.t1 = world.time;
}
function finish(world, S, r, quiet = false) {
  for (const e of r.ents) removeEnt(world, e); r.ents.length = 0; const n = world.nations.get(r.from), to = world.nations.get(r.to), left = total(r); if (n) for (const t in r.units) if (r.units[t] > 0) stock(world, n, t, r.units[t]);
  S.raids.splice(S.raids.indexOf(r), 1); r.done = true; r.dirty = true; if (n && to && !quiet) world.out.news(left ? `${n.name} baskını sona erdi: ${r.razed} bina yıkıldı, ${left}/${r.sent} birlik döndü.` : `${n.name} baskın kuvveti ${to.name} önünde yok edildi.`, 'war', [n.id, to.id]);
}
/** Baskındaki birlikleri hemen stoğa yazar. from: devlet id ya da 0 (hepsi) */
export function returnRaids(world, from) { const S = simOf(world); for (const r of S.raids.slice()) if (!from || r.from === from) finish(world, S, r, true); }

export function stepRaids(world, dt) {
  const S = simOf(world), now = world.time;
  for (let i = S.raids.length - 1; i >= 0; i--) {
    const r = S.raids[i], from = world.nations.get(r.from), to = world.nations.get(r.to); if (!from) { for (const e of r.ents) removeEnt(world, e); S.raids.splice(i, 1); continue; }
    if (r.state !== 'return' && (!to || !atWar(world, r.from, r.to) || isShielded(world, to))) { if (r.state !== 'leave') { retreat(world, r); } }
    if (!total(r)) { finish(world, S, r); continue; }
    if (r.state === 'return') { const k = Math.min(1, (now - r.t0) / Math.max(0.1, r.t1 - r.t0)); r.x = r.sx + (from.x - r.sx) * k; r.z = r.sz + (from.z - r.sz) * k; if (k >= 1) finish(world, S, r); continue; }
    if (r.state === 'out') {
      const D = Math.hypot(to.x - from.x, to.z - from.z), k = Math.min(1, (now - r.t0) / r.travel), stop = Math.max(0, 1 - 1500 / D); const kk = k * stop; r.x = from.x + (to.x - from.x) * kk; r.z = from.z + (to.z - from.z) * kk;
      if (k >= 1) { r.state = 'attack'; r.until = now + ATTACK_TIME; r.dirty = true; r.ang = Math.atan2(from.z - to.z, from.x - to.x) + rnd(-0.35, 0.35); banner(world, r.to, 'Saldırı altındasın!', `${from.name} kuvvetleri kıyılarına ulaştı.`); }
    }
    if (r.state === 'attack' || r.state === 'leave') {
      const seen = seenBy(S, to ? to.x : r.x, to ? to.z : r.z, r.real ? WATCH + 400 : WATCH);
      if (seen && r.state === 'attack' && !r.real) materialize(world, S, r, from, to); if (!seen && r.real) vanish(world, r);
      if (r.real) stepReal(world, S, r, from, to, dt, now); else if (r.state === 'attack') abstract(world, S, r, from, to, now); else retreat2(world, r);
      if (r.state === 'attack' && now > r.until) retreat(world, r);
    }
  }
  if (now >= S.raidsSentAt || S.raids.some((r) => r.dirty) || S.raidsWas !== S.raids.length) { S.raidsSentAt = now + 2; S.raidsWas = S.raids.length; sendRaids(world, S); for (const r of S.raids) r.dirty = false; }
}
function retreat2(world, r) { r.state = 'attack'; retreat(world, r); }
function sendRaids(world, S) {
  for (const p of S.players.values()) { const id = p.session.nationId, list = []; for (const r of S.raids) if (r.from === id || r.to === id) list.push({ id: r.id, from: r.from, to: r.to, units: { ...r.units }, state: r.state === 'leave' ? 'return' : r.state, eta: Math.round(r.state === 'attack' || r.state === 'leave' ? r.until : r.t1), x: Math.round(r.x), z: Math.round(r.z) }); if (list.length || p.raidN) p.session.send({ t: 'raids', list }); p.raidN = list.length; }
}
/** Gerçek varlıkları kaldır, sayılar r.units'te zaten güncel. */
function vanish(world, r) { for (const e of r.ents) removeEnt(world, e); r.ents.length = 0; r.real = false; r.out = {}; }

// ---------- Soyut savaş ----------
function abstract(world, S, r, from, to, now) {
  if (now < r.tick) return; r.tick = now + 2; let atk = 0; for (const t in r.units) atk += r.units[t] * UNITS[t].cost * researchMul(from.research?.[UNITS[t].branch]); r.x = to.x + Math.cos(r.ang) * 400; r.z = to.z + Math.sin(r.ang) * 400;
  const pw = Math.max(0.3, to.power?.ratio ?? 1); let def = 0; for (const b of to.buildings) if (DEFENSE[b.type] && isActive(world, b)) def += BUILDINGS[b.type].cost * 1.4 * b.level * pw; for (const t in to.units) if (UNITS[t]) def += to.units[t] * UNITS[t].cost * 0.6 * researchMul(to.research?.[UNITS[t].branch]);
  const src = { owner: 0, pid: 0, nationId: from.id, wid: 'raid', ref: r }; const edge = atk / (atk + def + 1); const hits = 2; for (let k = 0; k < hits; k++) { const b = chooseBuilding(world, to, r.x, r.z, 0); if (b) damageBuilding(world, to, b, (12 + atk * 0.003) * (0.35 + edge) * (to.isAI ? 1 : 0.45) * rnd(0.6, 1.4) / hits, from.id, src); if (!atWar(world, r.from, r.to)) return; }
  lose(r.units, def * 0.012 * rnd(0.5, 1.5) + 8, null); const u0 = { ...to.units }; lose(u0, atk * 0.0035 * rnd(0.5, 1.5), null); for (const t in u0) if (u0[t] !== to.units[t]) stock(world, to, t, u0[t] - to.units[t]);
}
/** Değerce kayıp: birlik kaybı olasılıkla yuvarlanır */
function lose(units, value) { let g = 0; while (value > 0 && g++ < 30) { const l = Object.keys(units).filter((t) => units[t] > 0 && UNITS[t]); if (!l.length) return; const t = l[(Math.random() * l.length) | 0], c = UNITS[t].cost; if (Math.random() < value / c) units[t]--; value -= c; } }

// ---------- Gerçek savaş ----------
export function beachPoint(world, n, ang) { // karaya dik iniş: su kıyısı ve kara noktası
  const c = Math.cos(ang), s = Math.sin(ang); let w = natInfo(world, n).landR + 60; while (w > 10 && groundY(world, n.x + c * w, n.z + s * w) < -1.6) w -= 2; let l = w; while (l > 10 && groundY(world, n.x + c * l, n.z + s * l) < 2.1) l -= 2; l = Math.max(8, l - 3);
  return { wx: n.x + c * w, wz: n.z + s * w, lx: n.x + c * l, lz: n.z + s * l };
}
function materialize(world, S, r, from, to) {
  r.real = true; r.ents = []; r.out = {}; r.nextWave = world.time + 8; r.ang ??= Math.atan2(from.z - to.z, from.x - to.x); r.fresh = r.until - world.time > ATTACK_TIME - 5; wave(world, S, r, from, to);
}
function wave(world, S, r, from, to) {
  const D = Math.hypot(to.x - from.x, to.z - from.z), R0 = Math.max(natInfo(world, to).landR + 160, Math.min(r.fresh ? 1400 : 850, D - natInfo(world, from).landR - 420)), c = Math.cos(r.ang), s = Math.sin(r.ang), cnt = { soldier: 0, land: 0, sea: 0, air: 0 }, free = (t) => (r.units[t] || 0) - (r.out[t] || 0), L = natInfo(world, to).landR; r.fresh = false;
  for (const e of r.ents) if (!e.removed) { const k = UNITS[e.type].cls; cnt[k === 'plane' || k === 'heli' ? 'air' : k]++; }
  const put = (t, x, y, z, yaw) => { const e = addEnt(world, t, from.id, x, y, z, yaw, { role: 'raid', ref: r }); r.out[t] = (r.out[t] || 0) + 1; r.ents.push(e); return e; }, inYaw = Math.atan2(c, s);
  for (const t of ['landing', 'destroyer', 'patrol']) while (free(t) > 0 && cnt.sea < LIM.sea) {
    const k = cnt.sea++, off = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (t === 'destroyer' ? 150 : 70), dist = R0 + (t === 'destroyer' ? 250 : 0), x = to.x + c * dist - s * off, z = to.z + s * dist + c * off, e = put(t, x, 0, z, inYaw), a = r.ang + off / 900; initVehicle(e, { spd: UNITS[t].speed * 0.6, pad: 60 });
    if (t === 'landing') { const b = beachPoint(world, to, r.ang + off / Math.max(120, L) * 0.6); Object.assign(e.ai, { beachP: b, beach: true, gx: b.lx, gz: b.lz, arrive: 4, slow: 0.95, hold: {} }); let room = HOLD; for (const u of ['tank', 'apc', 'jeep', 'rifleman']) while (free(u) > 0 && room >= SLOTS[u] && cnt[UNITS[u].cls] < LIM[UNITS[u].cls] + 6) { room -= SLOTS[u]; e.ai.hold[u] = (e.ai.hold[u] || 0) + 1; r.out[u] = (r.out[u] || 0) + 1; cnt[UNITS[u].cls]++; } }
    else { const d = t === 'destroyer' ? Math.max(L + 330, 620) : L + 190; Object.assign(e.ai, { gx: to.x + Math.cos(a) * d, gz: to.z + Math.sin(a) * d, arrive: 40 }); }
  }
  // Çıkarma gemisi yoksa kara kuvveti lastik botla sahile çıkar
  if (!(r.units.landing > 0)) for (const t of ['tank', 'apc', 'jeep', 'rifleman']) { const k = UNITS[t].cls; while (free(t) > 0 && cnt[k] < LIM[k]) { cnt[k]++; landUnit(world, r, from, to, t, beachPoint(world, to, r.ang + rnd(-0.25, 0.25)), true); } }
  for (const t of ['fighter', 'bomber', 'heli']) while (free(t) > 0 && cnt.air < LIM.air) {
    const k = cnt.air++, a = r.ang + rnd(-0.5, 0.5), dist = R0 + 350 + k * 120, e = put(t, to.x + Math.cos(a) * dist, t === 'heli' ? 60 : 260 + k * 25, to.z + Math.sin(a) * dist, Math.atan2(Math.cos(a), Math.sin(a))); e.flags |= F.AIR; initVehicle(e, { spd: t === 'heli' ? 0 : 190, mode: 'attack', bombs: 6, agm: t === 'bomber' ? 2 : 0, gx: to.x, gz: to.z }); if (t !== 'heli') { e.vx = -Math.cos(a) * 190; e.vz = -Math.sin(a) * 190; }
  }
}
function landUnit(world, r, from, to, t, b, count) {
  const x0 = b.lx + rnd(-5, 5), z0 = b.lz + rnd(-5, 5), good = groundY(world, x0, z0) > 1.4, o = pushOut(world, good ? x0 : b.lx, good ? z0 : b.lz, UNITS[t].size[0] / 2 + 0.3, 2), e = addEnt(world, t, from.id, o.x, groundY(world, o.x, o.z), o.z, Math.atan2(o.x - to.x, o.z - to.z), { role: 'raid', ref: r });
  if (count) r.out[t] = (r.out[t] || 0) + 1; r.ents.push(e); if (t === 'rifleman') initSoldier(e, { rpg: Math.random() < 0.35, run: true, gx: to.x, gz: to.z }); else initVehicle(e, { gx: to.x, gz: to.z }); e.protUntil = world.time + 1; return e;
}
function stepReal(world, S, r, from, to, dt, now) {
  let k = 0, sx = 0, sz = 0; const beat = now >= (r.beat || 0); if (beat) r.beat = now + 1;
  for (const e of r.ents) { if (e.removed) { if (r.out[e.type]) r.out[e.type]--; if (e.ai?.hold) for (const t in e.ai.hold) r.out[t] = Math.max(0, (r.out[t] || 0) - e.ai.hold[t]); continue; } r.ents[k++] = e; sx += e.x; sz += e.z; } r.ents.length = k;
  if (k) { r.x = sx / k; r.z = sz / k; }
  if (r.state === 'leave') { // gemi/uçak uzaklaşınca, kara birliği tahliyeyle çıkar
    for (const e of r.ents) { stepUnitAI(world, e, dt); if (!e.removed && !e.gone && (Math.hypot(e.x - to?.x, e.z - to?.z) > 1700 || (e.def.branch === 'land' && now > r.until - 20))) { e.gone = true; removeEnt(world, e); } }
    if (!r.ents.some((e) => !e.removed) || now > r.until) { vanish(world, r); retreat2(world, r); } return;
  }
  if (!to) return;
  if (beat) {
    if (now > r.nextWave) { r.nextWave = now + 12; wave(world, S, r, from, to); }
    for (const e of r.ents) { const a = e.ai; if (e.removed) continue; if (a.b && (a.b.hp <= 0 || !to.buildings.includes(a.b))) setB(a, null, null); if (!a.b || a.repick) { a.repick = false; if (e.type !== 'landing') setB(a, to, chooseBuilding(world, to, e.x, e.z)); }
      if (a.b && (e.type === 'destroyer' || e.type === 'patrol')) { const p = buildingAt(to, a.b), d = Math.hypot(p.x - e.x, p.z - e.z), R = e.type === 'destroyer' ? 700 : 380; if (d < R) a.arrive = 1e4; else { a.arrive = 30; const L = natInfo(world, to).landR + (e.type === 'destroyer' ? 260 : 140), q = Math.atan2(e.z - to.z, e.x - to.x) + 0.35; a.gx = to.x + Math.cos(q) * L; a.gz = to.z + Math.sin(q) * L; } } }
  }
  for (let i = 0; i < r.ents.length; i++) {
    const e = r.ents[i]; if (e.removed) continue; stepUnitAI(world, e, dt); const a = e.ai; if (e.removed || !a.hold || !a.beach) continue;
    if ((a.blocked || Math.hypot(a.beachP.wx - e.x, a.beachP.wz - e.z) < e.hl + 8) && Math.abs(a.spd) < 1.5 && now > (a.unT || 0)) { // kapak açık: boşalt
      const t = ['rifleman', 'jeep', 'apc', 'tank'].find((q) => a.hold[q] > 0), D = Math.hypot(e.x - to.x, e.z - to.z); if (D > natInfo(world, to).landR + 90) { a.unT = now + 1; continue; }
      if (t) { a.unT = now + 0.7; a.hold[t]--; const q = Math.atan2(e.z - to.z, e.x - to.x); landUnit(world, r, from, to, t, beachPoint(world, to, q), false); } else { a.beach = false; a.hold = null; const q = Math.atan2(e.z - to.z, e.x - to.x); a.gx = to.x + Math.cos(q) * (D + 220); a.gz = to.z + Math.sin(q) * (D + 220); a.arrive = 40; } }
  }
}
