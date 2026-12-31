// Oyunun ekonomik ve idari kuralları. Tablet işlemlerinin tamamı act() içinden geçer; AI de aynı kapıyı kullanır.
import {
  BUILDINGS, UNITS, WEAPONS, INFANTRY_WEAPONS, STOCKS, BONDS, START_MONEY, NEWBIE_SHIELD, DEFEAT_SHIELD, LOOT_RATIO, FILL_TIME, fillCost,
  AI_PER_PLAYER, AI_PERSONALITIES, NATION_COLORS, MAX_BUILDING_LEVEL, buildingLevelMul, buildingUpgradeCost, HQ_UPGRADE, hqUpgradeCost, MAX_HQ, SELL_RATIO, COLONY_MAX, CONQUER_PLAYERS, invested,
  MAX_RESEARCH, researchCost, BRANCHES, SPY_COST, SPY_DURATION, GRID, MAX_SAFE_AMOUNT,
} from '../shared/config.js';
import { starterCells, slotPos, MAX_SLOTS, countLand, canPlace, canMove, fillOrder, hqOf, hqLevel } from '../shared/terrain.js';
import { isActive, isOnline, activeBuilding, buildingMaxHp, relStatus, relKey, rootOf, islandsOf, isActiveAI, eliminateAI } from './world.js';
import { stockBuy, stockSell, bondBuy, payBonds, stepMarket } from './market.js';
import { diploAct, stepDiplomacy, DIPLO_OPS, banner, withStatus, makePeace, createTroopRequest, respondTroopRequest } from './diplomacy.js';
import { progress, stepEarnings, trade, skipMission } from './missions.js';
import { govSet, govMoney, govFire, stepGovernor } from './governor.js';
import { developAI, aiNationName, AI_INCOME_MUL, aiMoneyCap } from './ai/nationAI.js';

const ok = (data) => ({ ok: true, data }), err = (e) => ({ ok: false, err: e });
const own = (o, k) => typeof k === 'string' && Object.hasOwn(o, k);
const posInt = (v, max) => Number.isSafeInteger(v) && v > 0 && v <= max;
const BAD_AMOUNT = 'Geçersiz miktar', NO_MONEY = (c) => err(`Yetersiz bakiye: ${Math.ceil(c)} $ gerekli`);
export const MAX_AMOUNT = MAX_SAFE_AMOUNT, OFFLINE_RATIO = 0.25, OFFLINE_MAX = null;
/** Birlik türleri kataloğu (stok sınırı kaldırıldı; server/index.js alan kaydı için anahtarlar korunur) */
export const STOCK_CAP = { rifleman: null, jeep: null, apc: null, tank: null, patrol: null, landing: null, destroyer: null, heli: null, fighter: null, bomber: null };
const ISLAND_ACTS = new Set(['build', 'fill', 'upgrade', 'move', 'sell', 'repair']);
const SIM_ACTS = new Set(['spawnVehicle', 'storeVehicle', 'enter', 'exit', 'deploy', 'raid', 'aid', 'pullBack', 'recallRaid', 'frontSend', 'frontRecall', 'watch', 'sail']);

// ---------- Küçük yardımcılar ----------
export function addMoney(world, n, amount) {
  n = rootOf(world, n); // fethedilmiş adanın kazancı sahibinindir
  if (!n || !Number.isFinite(amount) || !amount) return; n.money = Math.max(0, Math.min(Number.MAX_SAFE_INTEGER, n.money + amount)); world.dirty.add(n.id); world.out.me(n);
}
export function addScore(world, n, amount) { n = rootOf(world, n); if (!n || !Number.isFinite(amount) || !amount) return; n.score = Math.max(0, Math.round(n.score + amount)); world.dirty.add(n.id); world.out.me(n); }
export function repChange(world, n, d) { n = rootOf(world, n); if (!n || !Number.isFinite(d) || !d) return; n.reputation = Math.max(0, Math.min(100, n.reputation + d)); world.dirty.add(n.id); world.out.me(n); }
const changed = (world, n) => { economy(world, n); world.dirty.add(n.id); world.out.nation(n); world.out.me(n); };
const spend = (n, c) => { if (n.money < c) return false; n.money -= c; return true; };
const UNDER_FIRE = 60; // sn: bu süre içinde vurulan üste bina taşınamaz (gelen ateşten kaçırılmasın)
export const repairCost = (b) => Math.ceil(invested(b) * SELL_RATIO * Math.max(0, 1 - b.hp / b.maxHp));

/** Harf büyüklüğü ve ı/i farkı gözetmeyen anahtar */
export const foldName = (s) => String(s).normalize('NFKC').toLocaleLowerCase('tr').replace(/ı/g, 'i').replace(/\s+/g, ' ').trim();
const NATION_RE = /^[A-Za-z0-9çğıöşüÇĞİÖŞÜâîûÂÎÛ][A-Za-z0-9çğıöşüÇĞİÖŞÜâîûÂÎÛ_ '.\-]{2,23}$/;
export const cleanNationName = (v) => { if (typeof v !== 'string') return null; const s = v.normalize('NFC').replace(/\s+/g, ' ').trim(); return NATION_RE.test(s) ? s : null; };
export const nationNameTaken = (world, name, exceptId = 0) => { const k = foldName(name); for (const n of world.nations.values()) if (n.id !== exceptId && foldName(n.name) === k) return true; return false; };

/** Enerji ve gelir özetini yeniler; değişti mi döndürür. */
export function economy(world, n) {
  if (n.eliminated && !n.owner) { n.income = 0; n.power = { prod: 0, use: 0, ratio: 1 }; return false; }
  let prod = 0, use = 0, base = 0, dep = 0;
  for (const b of n.buildings) {
    if (!isActive(world, b)) continue; const d = BUILDINGS[b.type], m = buildingLevelMul(b.level);
    if (d.power > 0) prod += d.power * m; else use -= d.power;
    if (d.power < 0) dep += d.income * m; else base += d.income * m;
  }
  const ratio = use > 0 ? Math.min(1, prod / use) : 1, income = Math.round((base + dep * ratio) * (n.isAI ? AI_INCOME_MUL : 1));
  prod = Math.round(prod * 10) / 10;
  const diff = n.income !== income || n.power.prod !== prod || n.power.use !== use; n.income = income; n.power = { prod, use, ratio }; return diff;
}
/** Kaba askeri güç: birlik + savunma değeri. AI kararları ve casusluk için. */
export function nationPower(n) {
  let p = 0; for (const [t, c] of Object.entries(n.units)) if (own(UNITS, t)) p += UNITS[t].cost * c * (1 + 0.1 * (n.research[UNITS[t].branch] || 0));
  for (const b of n.buildings) if (BUILDINGS[b.type].cat === 'defense') p += BUILDINGS[b.type].cost * 0.6 * buildingLevelMul(b.level); return Math.round(p);
}

// ---------- Devlet kurma ----------
export function freeSlot(world) { for (let i = 0; i < MAX_SLOTS; i++) if (!world.slots.has(i)) return i; return -1; }
export function createNation(world, { name, color, emblem, isAI = false, personality = null, accountId = null }) {
  const slot = freeSlot(world); if (slot < 0) throw new Error('Boş ada yuvası kalmadı');
  let id = 1; for (const k of world.nations.keys()) if (k >= id) id = k + 1;
  const [x, z] = slotPos(slot), hp = buildingMaxHp('hq', 1);
  const n = {
    id, name, color: color || NATION_COLORS[id % NATION_COLORS.length], emblem: emblem ?? id % 12, isAI, ...(isAI && { mainIslandId: id }), personality, accountId, slot, x, z,
    money: START_MONEY, score: 0, reputation: 50, cells: starterCells(slot * 0.73 + 1), fillQueue: [],
    buildings: [{ id: 1, type: 'hq', cx: 15, cz: 15, rot: 0, level: 1, hp, maxHp: hp, doneAt: 0 }], nextId: 2,
    units: {}, research: { land: 0, sea: 0, air: 0 }, weapons: ['rifle'], stocks: {}, bonds: [], shieldUntil: world.time + NEWBIE_SHIELD,
    power: { prod: 0, use: 0, ratio: 1 }, income: 0, intel: {}, stats: { kills: 0, deaths: 0, wins: 0, losses: 0 }, createdAt: world.time, lastOnline: world.time,
  };
  economy(world, n); world.nations.set(id, n); world.slots.set(slot, id); world.dirty.add(id); world.out.nation(n); return n;
}
const SLOT_RESERVE = 60; // insanlara ayrılan son adalar
/** AI sayısını en az AI_PER_PLAYER x insan yapar. */
export function ensureAICount(world) {
  let humans = 0, ai = 0;
  for (const n of world.nations.values()) { if (n.owner || n.eliminated) continue; if (isActiveAI(world, n)) ai++; else if (!n.isAI) humans++; }
  const kinds = Object.keys(AI_PERSONALITIES), tiers = [0, 1, 0, 2, 1]; let made = 0;
  while (ai + (world.eliminatedAIs?.size || 0) < humans * AI_PER_PLAYER && world.slots.size < MAX_SLOTS - SLOT_RESERVE) {
    const n = createNation(world, { name: aiNationName(world), color: NATION_COLORS[(ai * 5 + 3) % NATION_COLORS.length], emblem: (ai * 7 + 2) % 12, isAI: true, personality: kinds[(ai * 3 + ((ai / 5) | 0)) % kinds.length] });
    developAI(world, n, tiers[ai % tiers.length]); economy(world, n); world.dirty.add(n.id); world.out.nation(n); ai++; made++;
  }
  return made;
}

// ---------- İşlemler ----------
const ownBuilding = (n, bid) => (Number.isSafeInteger(bid) ? n.buildings.find((b) => b.id === bid) : null);
const ACTS = {
  build(world, n, { type, cx, cz, rot }) {
    if (!own(BUILDINGS, type)) return err('Bilinmeyen bina'); const d = BUILDINGS[type];
    const c = canPlace(n, type, cx, cz, rot); if (!c.ok) return err(c.err);
    if (!spend(n, d.cost)) return NO_MONEY(d.cost);
    const hp = buildingMaxHp(type, 1), b = { id: n.nextId++, type, cx, cz, rot, level: 1, hp, maxHp: hp, doneAt: world.time + d.time };
    n.buildings.push(b); progress(world, n, 'build'); addScore(world, n, d.cost / 40); changed(world, n); return ok({ bid: b.id, doneAt: b.doneAt });
  },
  fill(world, n, { cells }) {
    if (!Array.isArray(cells) || !cells.length || cells.length > GRID * GRID) return err('Doldurulacak kare seç');
    if (!cells.every((i) => Number.isInteger(i) && i >= 0 && i < GRID * GRID)) return err('Geçersiz kare');
    const order = fillOrder(n, cells); if (order.length !== new Set(cells).size) return err('Yalnız karaya bitişik deniz kareleri doldurulabilir');
    const land = countLand(n.cells) + n.fillQueue.length; let cost = 0; for (let k = 0; k < order.length; k++) cost += fillCost(land + k);
    if (!spend(n, cost)) return NO_MONEY(cost);
    let at = Math.max(world.time, n.fillQueue.at(-1)?.at || 0); for (const idx of order) n.fillQueue.push({ idx, at: at += FILL_TIME });
    changed(world, n); return ok({ cost, doneAt: at });
  },
  upgrade(world, n, { bid }) {
    const b = ownBuilding(n, bid); if (!b) return err('Bina bulunamadı'); if (b.doneAt > world.time) return err('İnşaat sürüyor');
    const hq = b.type === 'hq', cap = hq ? MAX_HQ : MAX_BUILDING_LEVEL; if (cap != null && b.level >= cap) return err('Bina en üst seviyede');
    const cost = hq ? hqUpgradeCost(b.level + 1) : buildingUpgradeCost(b.type, b.level); if (!spend(n, cost)) return NO_MONEY(cost);
    const max = buildingMaxHp(b.type, b.level + 1); b.hp = Math.min(max, b.hp + max - b.maxHp); b.maxHp = max; b.level++;
    b.doneAt = hq ? 0 : world.time + Math.round(BUILDINGS[b.type].time * 0.7); addScore(world, n, cost / 40); progress(world, n, 'build'); changed(world, n);
    if (hq) { banner(world, n, `Karargâh seviye ${b.level}`, 'Karargâh canı, geliri ve enerjisi arttı.', 'good'); if (b.level >= 3) world.out.news(`${n.name} karargâhını ${b.level}. seviyeye yükseltti.`, 'econ', [n.id]); }
    return ok({ level: b.level, cost });
  },
  sell(world, n, { bid }) {
    const b = ownBuilding(n, bid); if (!b) return err('Bina bulunamadı'); if (b.type === 'hq') return err('Karargâh satılamaz');
    const gain = Math.floor(invested(b) * SELL_RATIO * Math.max(0, Math.min(1, b.hp / b.maxHp)));
    n.buildings.splice(n.buildings.indexOf(b), 1); n.money += gain; addScore(world, n, -invested(b) / 40); changed(world, n); return ok({ gain });
  },
  /** Bedava ve anında */
  move(world, n, { bid, cx, cz, rot }) {
    const b = ownBuilding(n, bid); if (!b) return err('Bina bulunamadı'); if (b.doneAt > world.time) return err('İnşaat sürüyor'); if (b.hp <= 0) return err('Yıkık bina taşınamaz');
    const c = canMove(n, b, cx, cz, rot); if (!c.ok) return err(c.err); if (world.time - (world.raidedAt?.get(n.id) ?? -1e9) < UNDER_FIRE) return err('Üssün ateş altında: saldırı bitince taşı');
    // yeni nesne: taret, füze ve baskın kayıtları eski yeri tutmasın
    n.buildings[n.buildings.indexOf(b)] = { ...b, cx, cz, rot }; changed(world, n); return ok();
  },
  repair(world, n, { bid }) {
    const b = ownBuilding(n, bid); if (!b) return err('Bina bulunamadı'); if (b.hp >= b.maxHp) return err('Bina zaten sağlam');
    const cost = repairCost(b); if (!spend(n, cost)) return NO_MONEY(cost); b.hp = b.maxHp; changed(world, n); return ok({ cost });
  },
  buyUnit(world, n, { type, count = 1 }) {
    if (!own(UNITS, type) || !UNITS[type].from) return err('Bilinmeyen birlik'); if (!posInt(count, MAX_AMOUNT)) return err(BAD_AMOUNT);
    const u = UNITS[type];
    if (!islandsOf(world, n).some((c) => activeBuilding(world, c, u.from))) return err(`Çalışan bir ${BUILDINGS[u.from].name} gerekli`);
    const have = n.units[type] || 0, cost = u.cost * count;
    if (!Number.isSafeInteger(cost) || cost <= 0 || !Number.isSafeInteger(have + count)) return err(BAD_AMOUNT);
    if (!spend(n, cost)) return NO_MONEY(cost); n.units[type] = have + count; addScore(world, n, cost / 100); changed(world, n); return ok({ cost, have: have + count });
  },
  sellUnit(world, n, { type, count = 1 }) {
    if (!own(UNITS, type)) return err('Bilinmeyen birlik'); if (!posInt(count, MAX_AMOUNT)) return err(BAD_AMOUNT);
    const have = n.units[type] || 0; if (have < count) return err('Stokta bu kadar birlik yok');
    const gain = Math.floor(UNITS[type].cost * SELL_RATIO) * count; if (have === count) delete n.units[type]; else n.units[type] = have - count;
    n.money = Math.min(Number.MAX_SAFE_INTEGER, n.money + gain); addScore(world, n, -UNITS[type].cost * count / 100); changed(world, n); return ok({ gain });
  },
  research(world, n, { branch }) {
    if (!own(BRANCHES, branch)) return err('Bilinmeyen araştırma dalı'); const l = n.research[branch] || 0; if (MAX_RESEARCH != null && l >= MAX_RESEARCH) return err('Bu dal tamamlandı');
    const cost = researchCost(l); if (!spend(n, cost)) return NO_MONEY(cost); n.research[branch] = l + 1; addScore(world, n, cost / 40); changed(world, n); return ok({ level: l + 1, cost });
  },
  buyWeapon(world, n, { id }) {
    if (typeof id !== 'string' || !INFANTRY_WEAPONS.includes(id)) return err('Bilinmeyen silah'); const w = WEAPONS[id];
    if (n.weapons.includes(id)) return err('Bu silaha zaten sahipsin');
    if (!spend(n, w.cost)) return NO_MONEY(w.cost); n.weapons.push(id); changed(world, n); return ok({ cost: w.cost });
  },
  govSet: (world, n, g) => govSet(world, n, g), govMoney: (world, n, g) => govMoney(world, n, g), govFire: (world, n, g) => govFire(world, n, g),
  /** Haritadaki işareti çevrimiçi müttefiklere duyurur; sunucuda saklanmaz */
  mark(world, n, { x, z }) {
    if (![x, z].every((v) => Number.isFinite(v) && Math.abs(v) <= 1e5)) return err('Geçersiz yer'); let c = 0;
    for (const s of world.sessions.values()) if (s.nationId !== n.id && relStatus(world, n.id, s.nationId) === 'ally') { s.send({ t: 'mark', from: n.id, name: world.sessions.get(n.accountId)?.name || n.name, color: n.color, x: Math.round(x), z: Math.round(z) }); c++; } return ok({ seen: c });
  },
  trade: (world, n, g) => trade(world, n, g), skipMission: (world, n, g) => skipMission(world, n, g),
  stockBuy(world, n, { sym, qty }) { if (!own(STOCKS, sym)) return err('Bilinmeyen hisse'); if (!posInt(qty, MAX_AMOUNT)) return err(BAD_AMOUNT); return money(world, n, stockBuy(world, n, sym, qty)); },
  stockSell(world, n, { sym, qty }) { if (!own(STOCKS, sym)) return err('Bilinmeyen hisse'); if (!posInt(qty, MAX_AMOUNT)) return err(BAD_AMOUNT); return money(world, n, stockSell(world, n, sym, qty)); },
  bondBuy(world, n, { kind, amount }) { if (!own(BONDS, kind)) return err('Bilinmeyen tahvil'); if (!posInt(amount, MAX_AMOUNT)) return err(BAD_AMOUNT); return money(world, n, bondBuy(world, n, kind, amount)); },
  gift(world, n, { to, amount }) {
    const o = Number.isSafeInteger(to) ? world.nations.get(to) : null; if (!o) return err('Böyle bir devlet yok'); if (o.eliminated) return err('Bu devlet yok edildi'); if (o === n) return err('Kendine hediye gönderemezsin');
    if (!posInt(amount, MAX_AMOUNT)) return err(BAD_AMOUNT); if (relStatus(world, n.id, o.id) === 'war') return err('Savaştığın devlete hediye gönderilemez');
    if (!spend(n, amount)) return NO_MONEY(amount); addMoney(world, o, amount);
    if (o.isAI) { const mood = o.brain?.mood; if (mood) mood[n.id] = Math.min(1, (mood[n.id] || 0) + amount / (2500 * hqLevel(o))); }
    if (amount >= 500 && !(n.giftRepAt > world.time)) { n.giftRepAt = world.time + 300; repChange(world, n, 1); }
    banner(world, o, 'Hediye geldi', `${n.name} sana ${amount} $ gönderdi.`, 'money'); changed(world, n); return ok({ amount });
  },
  spy(world, n, { to }) {
    const o = Number.isSafeInteger(to) ? world.nations.get(to) : null; if (!o) return err('Böyle bir devlet yok'); if (o.eliminated) return err('Bu devlet yok edildi'); if (o === n) return err('Kendini gözetleyemezsin');
    if (!activeBuilding(world, n, 'satellite')) return err('Çalışan bir Uydu Merkezi gerekli');
    if (n.intel[o.id] > world.time) return ok(intelOf(world, n, o)); // açık istihbarat ücretsiz tazelenir
    if (!spend(n, SPY_COST)) return NO_MONEY(SPY_COST);
    if (Math.random() < (activeBuilding(world, o, 'radar') ? 0.35 : 0.15)) {
      changed(world, n); banner(world, o, 'Casus uydu saptandı', `${n.name} üssünü uydudan gözetlemeye çalıştı.`, 'bad'); return err('Uydu geçişi başarısız: hedef gözlemi engelledi');
    }
    n.intel[o.id] = world.time + SPY_DURATION; changed(world, n); return ok(intelOf(world, n, o));
  },
  requestTroops(world, n, { to, unit = 'rifleman', count = 1, reason = '' }) {
    const o = Number.isSafeInteger(to) ? world.nations.get(to) : null;
    return createTroopRequest(world, n, o, unit, count, reason);
  },
  respondTroopRequest(world, n, { id, accept }) {
    return respondTroopRequest(world, n, { id, accept });
  },
  setProfile(world, n, { name, color, emblem }) {
    let nm = n.name; if (name !== undefined) { nm = cleanNationName(name); if (!nm) return err('Devlet adı 3-24 karakter olmalı; harf, rakam ve boşluk kullan'); if (nationNameTaken(world, nm, n.id)) return err('Bu devlet adı kullanılıyor'); }
    if (color !== undefined && !NATION_COLORS.includes(color)) return err('Geçersiz renk'); if (emblem !== undefined && !(Number.isInteger(emblem) && emblem >= 0 && emblem < 12)) return err('Geçersiz amblem');
    n.name = nm; if (color !== undefined) n.color = color; if (emblem !== undefined) n.emblem = emblem; for (const c of islandsOf(world, n)) if (c !== n) { c.color = n.color; c.emblem = n.emblem; changed(world, c); } changed(world, n); return ok();
  },
};
const money = (world, n, r) => { if (r.ok) { world.dirty.add(n.id); world.out.me(n); } return r; };
export function stockCap(world, n, type) { void world; void n; void type; return MAX_AMOUNT; }
const intelOf = (world, n, o) => { const b = {}; for (const x of o.buildings) b[x.type] = (b[x.type] || 0) + 1; return { id: o.id, name: o.name, until: n.intel[o.id], money: Math.round(o.money), income: o.income, units: { ...o.units }, buildings: b, research: { ...o.research }, power: nationPower(o), hqLevel: hqLevel(o) }; };

/** Sim'e gidecek değişkenlerin biçimini denetler. */
function cleanSimArgs(world, n, a, g, session) {
  if (a !== 'raid' && a !== 'aid' && a !== 'recallRaid' && !session) return { err: 'Bu işlem yalnız oyuncular içindir' };
  if (a === 'spawnVehicle') return own(UNITS, g.type) && UNITS[g.type].from && g.type !== 'rifleman' ? { args: { type: g.type } } : { err: 'Bilinmeyen araç' };
  if (a === 'enter' || a === 'recallRaid') return Number.isSafeInteger(g.id) ? { args: { id: g.id } } : { err: 'Geçersiz hedef' };
  if (a === 'deploy') return g.where === 'ally' ? (Number.isSafeInteger(g.to) ? { args: { where: 'ally', to: g.to } } : { err: 'Geçersiz bölge' }) : g.where === 'front' || g.where === 'home' ? { args: { where: g.where } } : { err: 'Geçersiz bölge' };
  if (a === 'pullBack') return Number.isSafeInteger(g.from) ? { args: { from: g.from } } : { err: 'Böyle bir ada yok' };
  if (a === 'frontSend') return posInt(g.count, MAX_AMOUNT) ? { args: { count: g.count } } : { err: BAD_AMOUNT };
  if (a === 'sail') return Number.isSafeInteger(g.to) && world.nations.has(g.to) && g.to !== n.id ? { args: { to: g.to } } : { err: 'Böyle bir ada yok' };
  if (a === 'watch') return { args: Number.isSafeInteger(g.raid) && g.raid > 0 ? { raid: g.raid, ride: g.ride === true } : g.front === true ? { front: true } : {} };
  if (a !== 'raid' && a !== 'aid') return { args: {} };
  const toN = Number.isSafeInteger(g.to) ? world.nations.get(g.to) : null;
  if (!toN || g.to === n.id) return { err: 'Böyle bir devlet yok' };
  if ((toN.eliminated && !toN.owner) || rootOf(world, toN)?.eliminated) return { err: 'Bu ada yok edilmiş' };
  if (a === 'raid' && rootOf(world, toN)?.id === n.id) return { err: 'Kendi adana saldıramazsın' };
  if (!g.units || typeof g.units !== 'object' || Array.isArray(g.units)) return { err: 'Birlik seçilmedi' };
  const units = {}; for (const t of Object.keys(g.units).slice(0, 20)) {
    const c = g.units[t]; if (c === 0) continue; if (!own(UNITS, t) || !UNITS[t].from) return { err: 'Bilinmeyen birlik' };
    if (!posInt(c, MAX_AMOUNT)) return { err: BAD_AMOUNT }; if ((n.units[t] || 0) < c) return { err: `Stokta yeterli ${UNITS[t].name} yok` }; units[t] = c;
  }
  return Object.keys(units).length ? { args: { to: g.to, units } } : { err: 'Birlik seçilmedi' };
}

/** Tek işlem kapısı. Hiçbir koşulda fırlatmaz. session: oyuncunun oturumu ya da AI için null */
export function act(world, nation, a, args, session = null) {
  const g = args && typeof args === 'object' && !Array.isArray(args) ? args : {};
  try {
    if (!nation || typeof a !== 'string') return err('Geçersiz işlem');
    if (nation.eliminated || (nation.isAI && !isActiveAI(world, nation))) return err('Bu devlet yok edildi');
    if (DIPLO_OPS.has(a)) return diploAct(world, nation, a, g.to ?? g.from);
    if (SIM_ACTS.has(a)) {
      if (!world.simApi) return err('Harekât sistemi hazır değil'); const c = cleanSimArgs(world, nation, a, g, session); if (c.err) return err(c.err);
      return world.simApi.simAct(world, nation, a, c.args, session) || err('İşlem yapılamadı');
    }
    if (g.on !== undefined && g.on !== nation.id) { // fethedilmiş ada üzerinde işlem: kasa ana devletindir
      const c = Number.isSafeInteger(g.on) ? world.nations.get(g.on) : null; if (!c || c.owner !== nation.id) return err('Bu ada senin değil'); if (!ISLAND_ACTS.has(a)) return err('Bu işlem ana adandan yapılır');
      c.money = nation.money; try { return ACTS[a](world, c, g); } finally { nation.money = c.money; c.money = 0; world.dirty.add(nation.id); world.out.me(nation); }
    }
    if ((a === 'gift' || a === 'spy') && Number.isSafeInteger(g.to)) g.to = world.nations.get(g.to)?.owner || g.to;
    return Object.hasOwn(ACTS, a) ? ACTS[a](world, nation, g) : err('Bilinmeyen işlem');
  } catch (e) { console.error('[işlem]', a, e); return err('İşlem yapılamadı'); }
}

// ---------- Yıkım ve yenilgi ----------
export function buildingDestroyed(world, n, b, attackerId) {
  const by = attackerId === n.id ? null : world.nations.get(attackerId) || null;
  if (b.type !== 'hq') {
    const i = n.buildings.indexOf(b); if (i < 0) return; n.buildings.splice(i, 1); addScore(world, by, 20 + BUILDINGS[b.type].cost / 50); changed(world, n);
    banner(world, n, `${BUILDINGS[b.type].name} yıkıldı`, by ? `${by.name} binanı yok etti.` : 'Binan yok edildi.', 'bad'); return;
  }
  const top = by && rootOf(world, by);
  if (top && !top.eliminated && (!top.isAI || isActiveAI(world, top)) && top !== rootOf(world, n) && conquer(world, top, n, b)) return;
  if (n.owner && !top) return liberate(world, n, b, top);
  if (n.isAI && !n.owner) {
    const loot = by && !by.eliminated ? Math.floor(n.money * LOOT_RATIO) : 0;
    if (by && !by.eliminated) { by.stats.wins++; addMoney(world, by, loot); addScore(world, by, 400 + 200 * b.level); }
    eliminateAI(world, n, top || by, { conquered: false });
    world.out.news(by ? `${by.name}, ${n.name} devletini kalıcı olarak yok etti${loot ? ` ve ${loot} $ ganimet aldı` : ''}!` : `${n.name} devleti yok edildi!`, 'defeat', by ? [by.id, n.id] : [n.id]);
    banner(world, by, 'Zafer!', `${n.name} devleti kalıcı olarak yok edildi.${loot ? ` Ganimet: ${loot} $` : ''}`, 'good');
    return;
  }
  const loot = by ? Math.floor(n.money * LOOT_RATIO) : 0; n.money -= loot; b.hp = Math.round(b.maxHp / 2); n.shieldUntil = world.time + DEFEAT_SHIELD; n.stats.losses++;
  if (by) { by.stats.wins++; addMoney(world, by, loot); addScore(world, by, 400 + 200 * b.level); }
  for (const id of withStatus(world, n.id, 'war')) { const o = world.nations.get(id); if (o) makePeace(world, o, n, null); }
  world.out.news(by ? `${by.name}, ${n.name} karargâhını düşürdü ve ${loot} $ ganimet aldı!` : `${n.name} karargâhı yıkıldı!`, 'defeat', by ? [by.id, n.id] : [n.id]);
  banner(world, n, 'Yenilgi', `Karargâhın düştü${by ? `, ${by.name} hazinenden ${loot} $ aldı` : ''}. ${DEFEAT_SHIELD / 60} dakika koruma altındasın; toparlan!`, 'defeat');
  banner(world, by, 'Zafer!', `${n.name} karargâhını düşürdün. Ganimet: ${loot} $`, 'good'); changed(world, n);
}

// ---------- Fetih ----------
/** Ada el değiştirir. Yapay zekâ devleti bütünüyle ortadan kalkar; oyuncu yeni bir adada, parası ve birlikleriyle sürdürür. false: alınamaz, eski kural işler */
export function conquer(world, by, n, hq) {
  const was = rootOf(world, n), human = !n.owner && !n.isAI && !n.eliminated; if (human && (!CONQUER_PLAYERS || by.isAI)) return false;
  if (COLONY_MAX != null && !by.isAI && islandsOf(world, by).length > COLONY_MAX) { banner(world, by, 'Ada sınırına ulaştın', `En çok ${COLONY_MAX} ada alabilirsin; bu kez yalnız ganimet var.`, 'info'); return false; }
  const slot = human ? freeSlot(world) : -1; if (human && slot < 0) return false; const name = n.name, loot = n.owner ? Math.floor(n.gov?.purse || 0) : Math.floor(n.money * LOOT_RATIO), lv = hq.level;
  if (n.isAI && !n.owner) {
    eliminateAI(world, n, by, { conquered: true });
  } else {
    world.simApi?.islandLost?.(world, n.id); // yoldaki baskınlar, garnizon ve cephe birliği kapanır
  }
  let c = n;
  if (human) {
    let id = 1; for (const k of world.nations.keys()) if (k >= id) id = k + 1; c = { ...n, id, name: `Eski ${name}`.slice(0, 24), accountId: null, isAI: false, personality: null }; world.nations.set(id, c); world.slots.set(c.slot, id);
    const [x, z] = slotPos(slot), hp = buildingMaxHp('hq', 1); Object.assign(n, { slot, x, z, cells: starterCells(slot * 0.73 + 1), fillQueue: [], buildings: [{ id: 1, type: 'hq', cx: 15, cz: 15, rot: 0, level: 1, hp, maxHp: hp, doneAt: 0 }], nextId: 2, shieldUntil: world.time + DEFEAT_SHIELD, money: n.money - loot }); world.slots.set(slot, n.id); n.stats.losses++;
    for (const id2 of withStatus(world, n.id, 'war')) { const o = world.nations.get(id2); if (o) makePeace(world, o, n, null); } economy(world, n);
  } else if (!n.owner && !n.wasAI) { // ilişkileri silinir
    for (const [k, r] of [...world.relations]) { const [p, q] = k.split(':').map(Number); if (p !== n.id && q !== n.id) continue; world.relations.delete(k); world.dirtyRel = true; world.out.all({ t: 'rel', k, r: { ...r, status: 'peace', warAt: 0, by: 0, offer: null } }); }
  }
  Object.assign(c, { owner: by.id, isAI: false, eliminated: false, personality: null, accountId: null, brain: undefined, gov: undefined, money: 0, score: 0, units: {}, stocks: {}, bonds: [], intel: {}, research: { land: 0, sea: 0, air: 0 }, weapons: ['rifle'], stats: { kills: 0, deaths: 0, wins: 0, losses: 0 }, color: by.color, emblem: by.emblem });
  delete c.eliminatedAt; delete c.eliminatedBy;
  c.shieldUntil = by.isAI ? 0 : world.time + DEFEAT_SHIELD; hq.hp = Math.round(hq.maxHp / 2); hq.doneAt = 0; economy(world, c); by.stats.wins++; if (loot) addMoney(world, by, loot); addScore(world, by, 400 + 200 * lv);
  for (const o of human ? [n, c] : [c]) { world.dirty.add(o.id); world.out.nation(o); world.out.nationNow?.(o); } world.dirty.add(by.id); world.out.me(by); if (was !== c) world.out.me(was);
  world.out.news(was !== c && !human ? `${by.name}, ${was.name} yönetimindeki ${name} adasını ele geçirdi${loot ? ` ve ${loot} $ ganimet aldı` : ''}!` : `${by.name}, ${name} adasını ele geçirdi${loot ? ` ve ${loot} $ ganimet aldı` : ''}!`, 'defeat', [by.id, was.id]);
  banner(world, by, 'Ada senin!', `${name} artık sana ait${loot ? `, ganimet ${loot} $` : ''}. Tablet > Üs ekranından yönet.`, 'good');
  if (human) { banner(world, n, 'Adan düştü', `${by.name} adanı ele geçirdi. Yeni bir adadasın; paran ve birliklerin seninle, ${DEFEAT_SHIELD / 60} dakika koruma altındasın.`, 'defeat'); world.simApi?.relocate?.(world, n); }
  else if (was !== c) banner(world, was, 'Bir adan düştü', `${by.name}, ${name} adasını senden aldı.`, 'defeat');
  return true;
}
/** Fethedilmiş adayı yapay zekâ yıkarsa ada etkisizleşir; elenen yapay zekâ asla geri dönmez */
function liberate(world, n, hq, by) {
  const was = rootOf(world, n); world.simApi?.islandLost?.(world, n.id);
  Object.assign(n, { owner: 0, isAI: false, eliminated: true, eliminatedAt: world.time, eliminatedBy: by?.id || 0, personality: null, brain: undefined, gov: undefined, money: 0, income: 0, power: { prod: 0, use: 0, ratio: 1 }, units: {}, buildings: [], fillQueue: [], shieldUntil: 0 });
  world.dirty.add(n.id); world.out.nation(n); world.out.me(was); world.out.news(`${n.name} adası ${was.name} yönetiminden düştü ve harabeye döndü.`, 'defeat', [was.id, n.id]); banner(world, was, 'Bir adan düştü', `${by ? by.name + ' kuvvetleri ' : ''}${n.name} adasını yok etti.`, 'defeat');
  void hq;
}

// ---------- Zaman ----------
/** Sahibi yokken biriken gelir. Girişte bir kez çağrılır, eklenen tutarı döndürür. */
export function settleOffline(world, n) {
  economy(world, n); const raw = Math.max(0, world.time - (n.lastOnline || world.time)), away = Number.isFinite(raw) ? (OFFLINE_MAX != null ? Math.min(OFFLINE_MAX, raw) : raw) : 0; n.lastOnline = world.time; world.dirty.add(n.id);
  let inc = 0; for (const c of islandsOf(world, n)) { if (c !== n) economy(world, c); inc += c.income; } const gain = Math.min(Number.MAX_SAFE_INTEGER, Math.floor(inc / 60 * away * OFFLINE_RATIO)); if (gain > 0) addMoney(world, n, gain); return { gain, away };
}
const WEATHERS = [['clear', 5], ['cloudy', 4], ['rain', 2], ['storm', 1]];
function stepWeather(world) {
  const w = world.weather; if (world.time < (w.until || 0)) return;
  let r = Math.random() * 12, type = 'clear'; for (const [t, p] of WEATHERS) { if (r < p) { type = t; break; } r -= p; }
  const a = Math.random() * Math.PI * 2, s = { clear: 3, cloudy: 5, rain: 8, storm: 14 }[type] * (0.7 + Math.random() * 0.6);
  world.weather = { type, wind: [Math.round(Math.cos(a) * s * 10) / 10, Math.round(Math.sin(a) * s * 10) / 10], until: world.time + 240 + Math.random() * 360 };
  world.out.all({ t: 'weather', weather: world.weather });
}
const STEP = 0.5;
export function stepRules(world, dt) {
  world.startedAt ||= world.time; stepMarket(world, dt); world.rulesAcc = (world.rulesAcc || 0) + dt; if (world.rulesAcc < STEP) return;
  const el = world.rulesAcc; world.rulesAcc = 0; stepWeather(world); stepDiplomacy(world);
  for (const n of world.nations.values()) {
    if (n.eliminated && !n.owner) continue;
    if (n.fillQueue.length && n.fillQueue[0].at <= world.time) {
      let k = 0; while (n.fillQueue.length && n.fillQueue[0].at <= world.time) { n.cells[n.fillQueue.shift().idx] = 1; k++; }
      addScore(world, n, k * 3); progress(world, n, 'fill', k); world.out.nation(n); if (!n.fillQueue.length) banner(world, n, 'Doldurma tamamlandı', 'Yeni arazin inşaata hazır.', 'info');
    }
    if (economy(world, n)) { world.dirty.add(n.id); world.out.me(n); }
    if (n.gov) stepGovernor(world, n, el); stepEarnings(world, n); const paid = payBonds(world, n); if (paid) { world.dirty.add(n.id); world.out.me(n); banner(world, n, 'Tahvil vadesi doldu', `Hesabına ${paid} $ yatırıldı.`, 'money'); }
    if (!isOnline(world, n)) continue; // çevrimdışı gelir girişte hesaplanır
    if (!n.isAI) n.lastOnline = world.time;
    const gain = n.income / 60 * el, o = rootOf(world, n), aiCap = n.isAI ? aiMoneyCap(n) : null; if (n.isAI && aiCap != null && Number.isFinite(aiCap) && n.money + gain > aiCap) continue;
    o.money = Math.min(Number.MAX_SAFE_INTEGER, o.money + gain); world.dirty.add(o.id); if (!o.isAI) world.out.me(o);
  }
}
export { hqOf };
