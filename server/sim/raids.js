// Baskınlar: stoktan düşer, yolda soyut; hedef izleniyorsa gerçek varlıklarla, yoksa soyut savaş. Kalanlar stoğa döner.
import { UNITS, UNIT_TYPES, BUILDINGS, DEFENSE, researchMul } from '../../shared/config.js';
import { atWar, isShielded, isActive, relStatus, relation, rootOf, rootId, isActiveAI } from '../world.js';
import { hqLevel } from '../../shared/terrain.js';
import { simOf, addEnt, removeEnt, stock, rnd, F, seenBy } from './state.js';
import { groundY, natInfo, buildingAt, pushOut } from './collide.js';
import { initSoldier, initVehicle, stepUnitAI, setB, chooseBuilding } from './ai.js';
import { damageBuilding } from './damage.js';
import { seaPath, pathAt, convoyUp, convoyDown, stepConvoy, stepDecks, HIRED_MAX } from './convoy.js';
import { stepRiders, landRiders } from './players.js';

/** Oyuncunun ve yapay zekânın filo/birlik sayısı sınırsızdır (stoğu kadar); null = sınırsız */
export const AI_RAIDS = null, ATTACK_TIME = 210, FIELD = null;
const tooMany = () => false;
/** Kalabalık baskına, bütün dalgaları çıkarabilsin diye daha uzun süre */
const attackTime = (r) => ATTACK_TIME * Math.max(1, r.sent / 80);
const OK_TYPES = new Set(UNIT_TYPES.filter((t) => t !== 'cargo')), SLOTS = { rifleman: 1, jeep: 3, apc: 5, tank: 6 }, HOLD = 14;
const WATCH = 2000;
const deadNation = (world, n) => !n || (!!n.eliminated && !n.owner) || (n.isAI && !isActiveAI(world, n));
const ok = (data) => ({ ok: true, data }), err = (e) => ({ ok: false, err: e });
const total = (r) => { let n = 0; for (const t in r.units) n += r.units[t]; return n; };
const owner = (world, id) => { const n = rootOf(world, world.nations.get(id)), p = n && !n.isAI ? simOf(world).players.get(n.accountId) : null; return p || null; };

/** Birlikleri stoktan düşüp filoyu yola çıkarır; {err} ya da filo */
function launch(world, S, n, to, want, kind, least = 35) {
  const units = {}; let sum = 0; for (const [t, c] of Object.entries(want || {})) { if (!c) continue; if (!OK_TYPES.has(t) || !Number.isSafeInteger(c) || c < 0) return { err: 'Geçersiz birlik' }; if ((n.units[t] || 0) < c) return { err: `Stokta yeterli ${UNITS[t].name} yok` }; units[t] = c; sum += c; }
  if (!sum) return { err: 'Birlik seçilmedi' };
  for (const t in units) stock(world, n, t, -units[t]);
  const d = Math.hypot(to.x - n.x, to.z - n.z), slow = Object.keys(units).some((t) => UNITS[t].branch !== 'air'), travel = Math.max(least, Math.min(260, d / (slow ? 26 : units.heli ? 60 : 130)));
  const r = { id: S.raidId++, kind, from: n.id, to: to.id, units, state: 'out', t0: world.time, t1: world.time + travel, travel, x: n.x, z: n.z, ents: [], real: false, until: 0, razed: 0, dirty: true, tick: 0, sent: sum }; S.raids.push(r); return r;
}
/** Asker gönderme: kendi başka adana konuşlanır, müttefik ya da barıştaki devletin ordusuna katılır. İlişki yolda bozulursa filo geri döner */
export function startAid(world, n, args) {
  if (deadNation(world, n)) return err('Bu devlet yok edildi');
  const S = simOf(world), to = world.nations.get(args?.to); if (!to || to === n || (to.eliminated && !to.owner) || rootOf(world, to)?.eliminated) return err('Geçersiz hedef'); const st = relStatus(world, n.id, to.id); if (st === 'war' || st === 'enemy') return err('Düşmanına asker verilmez: baskın gönder'); if (tooMany(S, n)) return err('Çok fazla filo yolda');
  const r = launch(world, S, n, to, args.units, 'aid'); if (r.err) return err(r.err); r.was = st; if (st !== 'self') banner(world, to.id, 'Yardım yolda', `${n.name} sana ${listOf(r.units)} gönderdi. Tahmini varış: ${Math.round(r.travel)} sn`, 'good'); return ok({ id: r.id, eta: r.t1 });
}
const listOf = (u) => Object.entries(u).filter(([, c]) => c > 0).map(([t, c]) => `${c} ${UNITS[t].name}`).join(', ');
/** Kendi adasındaki birlikleri ana adaya çağırır (dönüş yolundaki filo olarak) */
export function pullBack(world, n, args) {
  const S = simOf(world), c = world.nations.get(args.from); if (!c || c.owner !== n.id) return err('Bu ada senin değil'); const units = {}; let sum = 0; for (const t in c.units) if (OK_TYPES.has(t) && c.units[t] > 0) { units[t] = c.units[t]; sum += units[t]; } if (!sum) return err('Bu adada askerin yok');
  for (const t in units) stock(world, c, t, -units[t]); const travel = Math.max(20, Math.min(200, Math.hypot(c.x - n.x, c.z - n.z) / 26));
  S.raids.push({ id: S.raidId++, kind: 'home', from: n.id, to: c.id, units, state: 'return', t0: world.time, t1: world.time + travel, travel, x: c.x, z: c.z, sx: c.x, sz: c.z, ents: [], real: false, until: 0, razed: 0, dirty: true, tick: 0, sent: sum }); return ok({ count: sum, eta: world.time + travel });
}
const aidOk = (world, r) => { const st = relStatus(world, r.from, r.to); return st === r.was || st === 'ally'; };
function deliver(world, S, r, from, to) {
  const mine = to.owner === from.id, dst = mine ? to : rootOf(world, to), text = listOf(r.units); let v = 0; for (const t in r.units) if (r.units[t] > 0) { stock(world, dst, t, r.units[t]); v += r.units[t] * UNITS[t].cost; } r.units = {}; finish(world, S, r, true); world.out.me(dst); world.out.me(from);
  if (mine) return banner(world, from.id, 'Askerlerin yerleşti', `${text}, ${to.name} adasını savunuyor.`, 'good');
  if (dst.isAI && dst.brain?.mood) dst.brain.mood[from.id] = Math.min(1, (dst.brain.mood[from.id] || 0) + v / (2500 * hqLevel(dst)));
  banner(world, dst.id, 'Yardım ulaştı', `${from.name} gönderdi: ${text}. Artık senin ordundalar.`, 'good'); banner(world, from.id, 'Askerlerin ulaştı', `${text}, ${dst.name} ordusuna katıldı.`, 'good'); world.out.news(`${from.name}, ${dst.name} devletine asker gönderdi.`, 'ally', [from.id, dst.id]);
}
export function startRaid(world, n, args) {
  if (deadNation(world, n)) return err('Bu devlet yok edildi');
  const S = simOf(world), to = world.nations.get(args?.to); if (!to || to === n || (to.eliminated && !to.owner) || rootOf(world, to)?.eliminated) return err('Geçersiz hedef');
  if (rootId(world, to.id) === rootId(world, n.id)) return err('Kendi adana baskın gönderemezsin');
  if (relStatus(world, n.id, to.id) !== 'war') return err('Baskın için savaş gerekli'); if (isShielded(world, to)) return err('Hedef kalkan altında');
  if (tooMany(S, n)) return err('Çok fazla filo yolda');
  const r = launch(world, S, n, to, args.units, 'raid', Math.max(35, relation(world, n.id, to.id).warAt - world.time + 3)); /* hazırlık sürerken yola çıkabilir, savaş başlayınca varır */ if (r.err) return err(r.err); const { travel } = r;
  const toRoot = rootOf(world, to), label = to.owner ? `${to.name} (${toRoot.name})` : to.name;
  world.out.news(`${n.name}, ${label} üzerine baskın başlattı!`, 'war', to.owner ? [n.id, to.id, toRoot.id] : [n.id, to.id]);
  banner(world, to.id, 'Baskın geliyor!', `${n.name} kuvvetleri ${to.owner ? `${to.name} adana` : 'adana'} yöneldi. Tahmini varış: ${Math.round(travel)} sn`); return ok({ id: r.id, eta: r.t1 });
}
/** Gemiyle yolculuk: savaş gerekmez, stoktan bir çıkarma gemisi kullanır, varınca gemi döner */
export function startTrip(world, n, to) {
  if (deadNation(world, n) || !to || (to.eliminated && !to.owner) || rootOf(world, to)?.eliminated) return err('Geçersiz hedef');
  const S = simOf(world); if (!((n.units.landing || 0) >= 1)) return err('Stokta Çıkarma Gemisi yok');
  stock(world, n, 'landing', -1); const travel = Math.max(20, Math.min(170, Math.hypot(to.x - n.x, to.z - n.z) / 45)), r = { id: S.raidId++, kind: 'trip', from: n.id, to: to.id, units: { landing: 1 }, state: 'out', t0: world.time, t1: world.time + travel, travel, x: n.x, z: n.z, ents: [], real: false, until: 0, razed: 0, dirty: true, tick: 0, sent: 1 }; S.raids.push(r); return ok({ id: r.id, eta: r.t1 });
}
/** Filonun duracağı uzaklık; saldırının ilk dalgası da buradan başlar */
const standOff = (world, from, to, fresh = true) => Math.max(natInfo(world, to).landR + 160, Math.min(fresh ? 800 : 850, Math.hypot(to.x - from.x, to.z - from.z) - natInfo(world, from).landR - 420));
const banner = (world, id, title, text, kind = 'war') => { const p = owner(world, id); if (p) p.session.send({ t: 'banner', title, text, kind }); };
export function recallRaid(world, n, id) { const r = simOf(world).raids.find((q) => q.id === id && q.from === n.id); if (!r) return err('Baskın bulunamadı'); if (r.state === 'return') return err('Zaten dönüyor'); retreat(world, r); return ok(); }

function retreat(world, r) {
  if (r.state === 'return') return; const to = world.nations.get(r.to), was = r.state; r.dirty = true; landRiders(world, r, r.state === 'attack' ? to : null); convoyDown(world, r);
  if (r.real) { r.state = 'leave'; r.until = world.time + 45; const n = to || { x: r.x, z: r.z }; for (const e of r.ents) if (!e.removed) { const a = e.ai; a.b = null; a.mode = 'go'; a.leave = true; a.noDog = true; a.beach = false; a.hold2 = null; const d = Math.hypot(e.x - n.x, e.z - n.z) || 1; a.gx = n.x + (e.x - n.x) / d * 2600; a.gz = n.z + (e.z - n.z) / d * 2600; a.gy = 320; a.arrive = 0; } return; }
  r.state = 'return'; const f = world.nations.get(r.from), p = was === 'out' ? Math.min(1, (world.time - r.t0) / r.travel) : 1; r.sx = r.x; r.sz = r.z; r.t0 = world.time; r.t1 = world.time + Math.max(5, r.travel * p * 0.8); if (!f) r.t1 = world.time;
}
function finish(world, S, r, quiet = false, returnUnits = true) {
  landRiders(world, r, null); convoyDown(world, r); for (const e of r.ents) removeEnt(world, e); r.ents.length = 0; if (r.kind !== 'raid') quiet = true; const n = world.nations.get(r.from), to = world.nations.get(r.to), left = total(r);
  if (returnUnits && n && !deadNation(world, n) && !n.owner) for (const t in r.units) if (r.units[t] > 0) stock(world, n, t, r.units[t]);
  const idx = S.raids.indexOf(r); if (idx >= 0) S.raids.splice(idx, 1); r.done = true; r.dirty = true; if (n && to && !quiet) world.out.news(left ? `${n.name} baskını sona erdi: ${r.razed} bina yıkıldı, ${left}/${r.sent} birlik döndü.` : `${n.name} baskın kuvveti ${to.name} önünde yok edildi.`, 'war', [n.id, to.id]);
}
/** Baskındaki birlikleri hemen stoğa yazar. from: devlet id ya da 0 (hepsi) */
export function returnRaids(world, from) { const S = simOf(world); for (const r of S.raids.slice()) if (!from || r.from === from) finish(world, S, r, true, true); }
/** Elenen AI devletinin tüm aktif baskınlarını stoğa geri döndürmeden iptal eder ve varlıklarını temizler. */
export function cancelRaids(world, from) { const S = simOf(world); for (const r of S.raids.slice()) if (!from || r.from === from) { r.units = {}; finish(world, S, r, true, false); } }

export function stepRaids(world, dt) {
  const S = simOf(world), now = world.time;
  for (let i = S.raids.length - 1; i >= 0; i--) {
    const r = S.raids[i]; if (!r) continue; /* fetih sırasında liste kısalabilir */ const from = world.nations.get(r.from), to = world.nations.get(r.to);
    if (!from || from.owner || deadNation(world, from)) { r.units = {}; finish(world, S, r, true, false); continue; }
    if (r.state !== 'return' && (!to || (r.kind === 'aid' ? !aidOk(world, r) : r.kind !== 'trip' && ((r.state === 'out' ? relStatus(world, r.from, r.to) !== 'war' : !atWar(world, r.from, r.to)) || isShielded(world, to))))) { if (r.state !== 'leave') { retreat(world, r); } }
    if (!total(r)) { finish(world, S, r); continue; }
    if (r.state === 'return') { const k = Math.min(1, (now - r.t0) / Math.max(0.1, r.t1 - r.t0)); r.x = r.sx + (from.x - r.sx) * k; r.z = r.sz + (from.z - r.sz) * k; if (k >= 1) finish(world, S, r); continue; }
    if (r.state === 'out') {
      r.path ||= seaPath(world, from, to, r.kind !== 'raid' ? natInfo(world, to).landR + 95 : standOff(world, from, to)); const k = r.k = Math.min(1, (now - r.t0) / r.travel), q = pathAt(r.path, k * r.path.len); r.x = q.x; r.z = q.z;
      const near = seenBy(S, r.x, r.z, r.conv ? 2300 : 1900); if (near && !r.conv && k < 1) convoyUp(world, r, from); else if (!near && r.conv) convoyDown(world, r); if (r.conv) stepConvoy(world, r, dt);
      if (k >= 1 && r.kind === 'trip') { landRiders(world, r, to); convoyDown(world, r); retreat(world, r); continue; }
      if (k >= 1 && r.kind === 'aid') { landRiders(world, r, to); convoyDown(world, r); deliver(world, S, r, from, to); continue; }
      if (k >= 1) { r.ship0 = !!r.conv; convoyDown(world, r); r.state = 'attack'; r.until = now + attackTime(r); r.dirty = true; r.ang = Math.atan2(r.z - to.z, r.x - to.x); if (!r.ship0) { const k = S.raids.filter((q) => q !== r && q.to === r.to && q.state === 'attack').length; r.ang += (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.45; } /* çok filo aynı kıyıya yığılmasın */ banner(world, r.to, 'Saldırı altındasın!', `${from.name} kuvvetleri kıyılarına ulaştı.`); for (const p of S.players.values()) if (relStatus(world, p.session.nationId, r.to) === 'ally' && rootId(world, r.from) !== p.session.nationId) p.session.send({ t: 'banner', title: 'Müttefikin saldırı altında', text: `${from.name}, ${to.name} adasına çıkıyor. Haritadan üssüne gidip onunla savaşabilirsin.`, kind: 'war' }); }
    }
    if (r.state === 'attack' || r.state === 'leave') {
      const seen = seenBy(S, to ? to.x : r.x, to ? to.z : r.z, r.real ? WATCH + 400 : WATCH);
      if (seen && r.state === 'attack' && !r.real) materialize(world, S, r, from, to); if (!seen && r.real) vanish(world, r);
      if (r.real) stepReal(world, S, r, from, to, dt, now); else if (r.state === 'attack') abstract(world, S, r, from, to, now); else retreat2(world, r);
      if (r.state === 'attack' && now > r.until) retreat(world, r);
    }
  }
  stepDecks(world); stepRiders(world, dt);
  if (now >= S.raidsSentAt || S.raids.some((r) => r.dirty) || S.raidsWas !== S.raids.length) { S.raidsSentAt = now + 2; S.raidsWas = S.raids.length; sendRaids(world, S); for (const r of S.raids) r.dirty = false; }
}
function retreat2(world, r) { r.state = 'attack'; retreat(world, r); }
function sendRaids(world, S) {
  for (const p of S.players.values()) { const id = p.session.nationId, list = []; for (const r of S.raids) if (r.from === id || (rootId(world, r.to) === id && r.kind !== 'trip')) list.push({ id: r.id, kind: r.kind, from: r.from, to: r.to, units: { ...r.units }, state: r.state === 'leave' ? 'return' : r.state, eta: Math.round(r.state === 'attack' || r.state === 'leave' ? r.until : r.t1), x: Math.round(r.x), z: Math.round(r.z) }); if (list.length || p.raidN) p.session.send({ t: 'raids', list }); p.raidN = list.length; }
}
/** Gerçek varlıkları kaldır, sayılar r.units'te zaten güncel. */
function vanish(world, r) { for (const e of r.ents) removeEnt(world, e); r.ents.length = 0; r.real = false; r.out = {}; }

// ---------- Soyut savaş ----------
function abstract(world, S, r, from, to, now) {
  if (now < r.tick) return; r.tick = now + 2; let atk = 0; for (const t in r.units) atk += r.units[t] * UNITS[t].cost * researchMul(from.research?.[UNITS[t].branch]); r.x = to.x + Math.cos(r.ang) * 400; r.z = to.z + Math.sin(r.ang) * 400;
  const toRoot = rootOf(world, to), pw = Math.max(0.3, to.power?.ratio ?? 1); let def = 0; for (const b of to.buildings) if (DEFENSE[b.type] && isActive(world, b)) def += BUILDINGS[b.type].cost * 1.4 * b.level * pw; for (const t in to.units) if (UNITS[t]) def += to.units[t] * UNITS[t].cost * 0.6 * researchMul(toRoot.research?.[UNITS[t].branch]);
  const src = { owner: 0, pid: 0, nationId: from.id, wid: 'raid', ref: r }; const edge = atk / (atk + def + 1); const hits = 2; for (let k = 0; k < hits; k++) { const b = chooseBuilding(world, to, r.x, r.z, 0); if (b) damageBuilding(world, to, b, (12 + atk * 0.003) * (0.35 + edge) * (toRoot.isAI ? 1 : 0.45) * rnd(0.6, 1.4) / hits, from.id, src); if (!atWar(world, r.from, r.to)) return; }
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
  r.real = true; r.ents = []; r.out = {}; r.nextWave = world.time + 8; r.ang ??= Math.atan2(from.z - to.z, from.x - to.x); r.fresh = r.until - world.time > attackTime(r) - 5; wave(world, S, r, from, to);
}
function wave(world, S, r, from, to) {
  if (FIELD != null) { let busy = 0; for (const q of S.raids) if (q.real && q.to === r.to) busy += q.ents.length; if (busy >= FIELD) { r.until += 12; return; } }
  const R0 = standOff(world, from, to, r.fresh), c = Math.cos(r.ang), s = Math.sin(r.ang), cnt = { soldier: 0, land: 0, sea: 0, air: 0 }, free = (t) => (r.units[t] || 0) - (r.out[t] || 0), L = natInfo(world, to).landR; r.fresh = false;
  for (const e of r.ents) if (!e.removed) { const k = UNITS[e.type].cls; cnt[k === 'plane' || k === 'heli' ? 'air' : k]++; }
  const put = (t, x, y, z, yaw) => { const e = addEnt(world, t, from.id, x, y, z, yaw, { role: 'raid', ref: r }); r.out[t] = (r.out[t] || 0) + 1; r.ents.push(e); return e; }, inYaw = Math.atan2(c, s);
  // Stokta çıkarma gemisi yoksa kara birlikleri kiralık nakliye gemisiyle taşınır
  const landLeft = () => ['rifleman', 'jeep', 'apc', 'tank'].reduce((sum, t) => sum + Math.max(0, free(t)), 0);
  const landSlotsLeft = () => ['rifleman', 'jeep', 'apc', 'tank'].reduce((sum, t) => sum + Math.max(0, free(t)) * SLOTS[t], 0);
  const maxHire = HIRED_MAX == null ? Math.ceil(landSlotsLeft() / HOLD) : HIRED_MAX;
  let hire = r.units.landing > 0 ? 0 : Math.max(0, maxHire - r.ents.filter((e) => !e.removed && e.hired && e.ai.hold).length);
  for (const t of ['landing', 'destroyer', 'patrol']) while (free(t) > 0 || (t === 'landing' && hire > 0 && landLeft() > 0)) {
    const hired = t === 'landing' && !(r.units.landing > 0); if (hired) hire--; const k = cnt.sea++, off = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (t === 'destroyer' ? 150 : 70), dist = R0 + (t === 'destroyer' ? 250 : 0), x = to.x + c * dist - s * off, z = to.z + s * dist + c * off, e = put(t, x, 0, z, inYaw), a = r.ang + off / 900; e.hired = hired; initVehicle(e, { spd: UNITS[t].speed * 0.6, pad: 60 }); if (hired) e.ai.slow = 1;
    if (t === 'landing') { const b = beachPoint(world, to, r.ang + off / Math.max(120, L) * 0.6); Object.assign(e.ai, { beachP: b, beach: true, gx: b.lx, gz: b.lz, arrive: 4, slow: hired ? 1.35 : 0.95, hold: {} }); let room = HOLD; for (const u of ['tank', 'apc', 'jeep', 'rifleman']) while (free(u) > 0 && room >= SLOTS[u]) { room -= SLOTS[u]; e.ai.hold[u] = (e.ai.hold[u] || 0) + 1; r.out[u] = (r.out[u] || 0) + 1; cnt[UNITS[u].cls]++; } }
    else { const d = t === 'destroyer' ? Math.max(L + 330, 620) : L + 190; Object.assign(e.ai, { gx: to.x + Math.cos(a) * d, gz: to.z + Math.sin(a) * d, arrive: 40 }); }
  }
  for (const t of ['fighter', 'bomber', 'heli']) while (free(t) > 0) {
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
    const e = r.ents[i]; if (e.removed) continue; stepUnitAI(world, e, dt); const a = e.ai; if (e.hired && !a.hold && Math.hypot(e.x - to.x, e.z - to.z) > natInfo(world, to).landR + 170) { removeEnt(world, e); continue; } if (e.removed || !a.hold || !a.beach) continue;
    if ((a.blocked || Math.hypot(a.beachP.wx - e.x, a.beachP.wz - e.z) < e.hl + 8) && Math.abs(a.spd) < 1.5 && now > (a.unT || 0)) { // kapak açık: boşalt
      const t = ['rifleman', 'jeep', 'apc', 'tank'].find((q) => a.hold[q] > 0), D = Math.hypot(e.x - to.x, e.z - to.z); if (D > natInfo(world, to).landR + 90) { a.unT = now + 1; continue; }
      if (t) { a.unT = now + 0.7; a.hold[t]--; const q = Math.atan2(e.z - to.z, e.x - to.x); landUnit(world, r, from, to, t, beachPoint(world, to, q), false); } else { a.beach = false; a.hold = null; const q = Math.atan2(e.z - to.z, e.x - to.x); a.gx = to.x + Math.cos(q) * (D + 220); a.gz = to.z + Math.sin(q) * (D + 220); a.arrive = 40; } }
  }
}
