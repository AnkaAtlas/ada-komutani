// Stratejik devlet AI'ı: inşa, büyüme, yatırım, diplomasi, savaş, baskın. Aynı act() kapısını kullanır.
import * as CFG from '../../shared/config.js';
import {
  BUILDINGS, UNITS, STOCKS, GRID, AI_PERSONALITIES, HQ_UPGRADE, MAX_HQ, MAX_BUILDING_LEVEL, MAX_RESEARCH, buildingUpgradeCost, researchCost, fillCost,
} from '../../shared/config.js';
import { canPlace, footprintCells, footprintSize, hqLevel, hqOf, countLand } from '../../shared/terrain.js';
import { relation, relStatus, isShielded, isOnline, isActive, observed, buildingMaxHp, activeBuilding, islandsOf, isActiveAI, isEliminatedAI } from '../world.js';
import { act, addMoney, addScore, buildingDestroyed, nationPower, repairCost, repChange, stockCap, foldName } from '../rules.js';
import * as DIP from '../diplomacy.js';
import { withStatus, makePeace, banner, warBlock } from '../diplomacy.js';

export const AI_INCOME_MUL = 1;
const capOf = (v) => (v == null || !Number.isFinite(v) ? Infinity : v);
const hqCost = (targetLv) => (typeof CFG.hqUpgradeCost === 'function' ? CFG.hqUpgradeCost(targetLv) : HQ_UPGRADE[targetLv]);
export const aiMoneyCap = () => Infinity;
const LAND_MAX = GRID * GRID;
const THINK = 6, HUMAN_WAR_GAP = 15 * 60, MID = (GRID - 1) / 2;
const rnd = (a, b) => a + Math.random() * (b - a), pick = (l) => l[Math.floor(Math.random() * l.length)];
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const P = (n) => AI_PERSONALITIES[n.personality] || AI_PERSONALITIES.tuccar;
export const brainOf = (n) => n.brain ||= { mood: {}, plan: null, dipAt: 0, nextAt: 0 };

// ---------- Adlar ----------
const NAMES = ['Karabatak Krallığı', 'Poyraz Cumhuriyeti', 'Lodos Beyliği', 'Mercan Hanlığı', 'Kızılkaya Federasyonu', 'Gümüşburun', 'Yakamoz Birliği', 'Demirpençe', 'Fener Adası Meclisi', 'Kuzgun Amiralliği', 'Safir Kıyıları', 'Boraklı Sultanlığı', 'Akdalga Cumhuriyeti', 'Tuzkale', 'Yelkovan Konfederasyonu', 'Volkan Hanedanı', 'Martı Prensliği', 'Derinsu Direnişi', 'Çakmaktaşı', 'Ayışığı Emirliği', 'Barbaros Kaptanlığı', 'Zeytinburnu Ligi', 'Kehribar Tacirleri', 'Sisli Boğaz', 'Altınçapa', 'Karaçam Ordusu', 'Rüzgârgülü Halkı', 'Obsidyen Paktı', 'Turkuaz Körfezi', 'Yıldızkum', 'Çelikyelken', 'Baykuş Muhafızları', 'Ejderdişi', 'Kaplumbağa Senatosu', 'Mavi Hilal', 'Köpekbalığı Klanı', 'Defne Cumhuriyeti', 'Tufan Krallığı', 'Sakin Liman', 'Kartal Yuvası'];
const ADJ = ['Kızıl', 'Kara', 'Ak', 'Gök', 'Altın', 'Gümüş', 'Demir', 'Bakır', 'Yeşil', 'Mavi', 'Uzak', 'Eski', 'Yeni', 'Gizli', 'Fırtınalı', 'Issız', 'Yanık', 'Buzlu', 'Derin', 'Parlak'];
const NOUN = ['Kaya', 'Burun', 'Koy', 'Yelken', 'Çapa', 'Dalga', 'Fener', 'Mercan', 'Şahin', 'Yunus', 'Kale', 'Tepe', 'Kum', 'Liman', 'Boğaz', 'Kartal'];
const FORM = ['Beyliği', 'Birliği', 'Krallığı', 'Hanlığı', 'Cumhuriyeti', 'Adaları'];
export function aiNationName(world) {
  const used = new Set([...world.nations.values()].map((n) => foldName(n.name)));
  for (const e of world.eliminatedAIs?.values() || []) used.add(foldName(e.name));
  const free = NAMES.filter((n) => !used.has(foldName(n))); if (free.length) return pick(free);
  for (let i = 0; i < 400; i++) { let s = `${pick(ADJ)} ${pick(NOUN)} ${pick(FORM)}`; if (s.length > 24) s = s.slice(0, s.lastIndexOf(' ')); if (!used.has(foldName(s))) return s; }
  for (let i = 1; ; i++) if (!used.has(foldName(`Ada Devleti ${i}`))) return `Ada Devleti ${i}`;
}

// ---------- Arazi ve yerleşim ----------
const planCells = (n) => { const p = n.brain?.plan; return p ? footprintCells(p.type, p.cx, p.cz, p.rot).map(([x, z]) => z * GRID + x) : []; };
function blockedMap(n, forType) {
  const m = new Uint8Array(GRID * GRID); for (const b of n.buildings) for (const [x, z] of footprintCells(b.type, b.cx, b.cz, b.rot)) m[z * GRID + x] = 1;
  if (n.brain?.plan && n.brain.plan.type !== forType) for (const i of planCells(n)) m[i] = 1; return m;
}
/** Uygun en iyi yer: {cx,cz,rot} | null. canPlace son sözü söyler. */
export function findPlace(n, type) {
  const plan = n.brain?.plan; if (plan?.type === type && canPlace(n, type, plan.cx, plan.cz, plan.rot).ok) return { cx: plan.cx, cz: plan.cz, rot: plan.rot };
  const block = blockedMap(n, type), d = BUILDINGS[type], far = d.cat === 'defense' ? -0.6 : 1, c = [];
  for (const rot of d.w === d.d ? [Math.floor(Math.random() * 4)] : [0, 1]) {
    const [w, h] = footprintSize(type, rot);
    for (let cz = 0; cz + h <= GRID; cz++) next: for (let cx = 0; cx + w <= GRID; cx++) {
      for (let z = 0; z < h; z++) for (let x = 0; x < w; x++) { const i = (cz + z) * GRID + cx + x; if (!n.cells[i] || block[i]) continue next; }
      c.push({ cx, cz, rot, s: far * Math.hypot(cx + (w - 1) / 2 - MID, cz + (h - 1) / 2 - MID) + Math.random() * 1.5 });
    }
  }
  c.sort((a, b) => a.s - b.s); const max = d.coastal ? c.length : 8;
  for (let i = 0; i < c.length && i < max; i++) if (canPlace(n, type, c[i].cx, c[i].cz, c[i].rot).ok) return { cx: c[i].cx, cz: c[i].cz, rot: c[i].rot };
  return null;
}
/** Hava üssü için en az dolgu isteyen dikdörtgeni ayırır. */
export function planAirbase(n) {
  const block = blockedMap(n, null); let best = null, bs = Infinity;
  for (const rot of [0, 1]) {
    const [w, h] = footprintSize('airbase', rot);
    for (let cz = 1; cz + h < GRID; cz++) next: for (let cx = 1; cx + w < GRID; cx++) {
      let miss = 0; for (let z = 0; z < h; z++) for (let x = 0; x < w; x++) { const i = (cz + z) * GRID + cx + x; if (block[i]) continue next; if (!n.cells[i]) miss++; }
      const s = miss + 0.3 * Math.hypot(cx + (w - 1) / 2 - MID, cz + (h - 1) / 2 - MID); if (s < bs) { bs = s; best = { type: 'airbase', cx, cz, rot }; }
    }
  }
  brainOf(n).plan = best; return best;
}
/** Doldurulacak kareler: önce plan alanına, sonra merkeze yakın. */
export function chooseFill(n, count) {
  const land = new Uint8Array(n.cells); for (const f of n.fillQueue) land[f.idx] = 1;
  const miss = planCells(n).filter((i) => !land[i]).map((i) => [i % GRID, (i / GRID) | 0]), out = [];
  for (let k = 0; k < count; k++) {
    let best = -1, bs = Infinity;
    for (let z = 0; z < GRID; z++) for (let x = 0; x < GRID; x++) {
      const i = z * GRID + x; if (land[i] || !DIRS.some(([a, b]) => x + a >= 0 && z + b >= 0 && x + a < GRID && z + b < GRID && land[(z + b) * GRID + x + a])) continue;
      let s = Math.hypot(x - MID, z - MID); if (miss.length) { let m = 99; for (const [a, b] of miss) m = Math.min(m, Math.abs(a - x) + Math.abs(b - z)); s = s * 0.02 + m; }
      if (s < bs) { bs = s; best = i; }
    }
    if (best < 0) break; land[best] = 1; out.push(best); const j = miss.findIndex(([a, b]) => b * GRID + a === best); if (j >= 0) miss.splice(j, 1);
  }
  return out;
}

/** Yeni AI devletini gelişmişlik basamağına göre kurar (0 zayıf, 1 orta, 2 güçlü). */
export function developAI(world, n, tier) {
  if (!n || isEliminatedAI(world, n.id)) return;
  n.mainIslandId = n.id; n.eliminated = false;
  brainOf(n).nextAt = world.time + rnd(1, THINK); n.brain.tier = tier; const grow = (k) => { for (const i of chooseFill(n, k)) n.cells[i] = 1; };
  const hq = hqOf(n); hq.level = tier + 1; hq.maxHp = hq.hp = buildingMaxHp('hq', hq.level);
  if (tier === 2) planAirbase(n);
  grow([0, 28, 85][tier]);
  const list = [['oil'], ['oil', 'oil', 'oil', 'power', 'power', 'barracks', 'bunker', 'warfactory'], ['power', 'power', 'power', 'oil', 'oil', 'oil', 'barracks', 'warfactory', 'industry', 'port', 'radar', 'flak', 'coastgun', 'bunker', 'bunker', 'sam', 'airbase']][tier];
  for (const type of list) {
    let at = findPlace(n, type); for (let g = 0; !at && g < 12; g++) { grow(5); at = findPlace(n, type); } if (!at) continue;
    const hp = buildingMaxHp(type, 1); n.buildings.push({ id: n.nextId++, type, ...at, level: 1, hp, maxHp: hp, doneAt: 0 }); if (type === n.brain.plan?.type) n.brain.plan = null;
  }
  n.units = [{}, { rifleman: 8, jeep: 3, apc: 1 }, { rifleman: 16, jeep: 4, apc: 3, tank: 3, patrol: 2, landing: 1, fighter: 2 }][tier];
  n.research = { land: tier, sea: tier >> 1, air: tier >> 1 }; n.money = [750, 2500, 7000][tier] + Math.round(rnd(0, 500)); n.score = [0, 1200, 6000][tier] + Math.round(rnd(0, 400));
  n.shieldUntil = 0; n.reputation = Math.round(40 + P(n).loyalty * 30 + rnd(-5, 5));
}

// ---------- Ekonomi ----------
const WANT = [
  ['oil', 2, 1], ['power', 1, 1], ['barracks', 1, 1], ['market', 1, 1], ['oil', 3, 1], ['bunker', 1, 1], ['warfactory', 1, 1],
  ['oil', 4, 2], ['industry', 1, 2], ['fishery', 1, 2], ['radar', 1, 2], ['flak', 1, 2], ['port', 1, 2], ['bunker', 2, 2], ['coastgun', 1, 2], ['industry', 2, 2],
  ['airbase', 1, 3], ['sam', 1, 3], ['hotel', 1, 3], ['industry', 3, 3], ['helipad', 1, 3], ['flak', 2, 3], ['coastgun', 2, 3], ['oil', 6, 3],
  ['mine', 1, 4], ['nuclear', 1, 4], ['satellite', 1, 4], ['industry', 5, 4], ['sam', 3, 4], ['flak', 4, 4], ['bunker', 4, 4], ['bank', 2, 5], ['industry', 6, 5], ['oil', 10, 5], ['sam', 4, 5],
];
export function nextGoal(world, n, st) {
  const p = P(n), lv = hqLevel(n), have = {}; let prod = 0, use = 0;
  const maxHq = capOf(MAX_HQ), maxBldLv = capOf(MAX_BUILDING_LEVEL), hqLimit = Math.min(maxHq, st.hqCap);
  for (const b of n.buildings) { have[b.type] = (have[b.type] || 0) + 1; const w = BUILDINGS[b.type].power; if (w > 0) prod += w * (1 + 0.6 * (b.level - 1)); else use -= w; }
  let best = null, bs = Infinity, left = 0;
  WANT.forEach(([type, k, hq], i) => {
    const bMax = capOf(BUILDINGS[type].max);
    if (hq > lv || (have[type] || 0) >= Math.min(k, bMax)) return; const cat = BUILDINGS[type].cat; left++;
    const s = i - (cat === 'economy' ? p.economy * 4 : cat === 'defense' ? p.defense * 4 : p.aggression * 4); if (s < bs) { bs = s; best = type; }
  });
  if (best && prod < use - Math.min(0, BUILDINGS[best].power) && (have.power || 0) < capOf(BUILDINGS.power.max)) return { type: 'power', cost: BUILDINGS.power.cost };
  if (best && !(p.economy >= 0.6 && left <= 2 && lv < hqLimit)) return { type: best, cost: BUILDINGS[best].cost };
  const nextHqCost = hqCost(lv + 1);
  if (lv < hqLimit && Number.isFinite(nextHqCost) && hqOf(n)) return { up: hqOf(n), cost: nextHqCost };
  const u = n.buildings.filter((b) => b.type !== 'hq' && b.level < maxBldLv && b.doneAt <= world.time).sort((a, b) => buildingUpgradeCost(a.type, a.level) - buildingUpgradeCost(b.type, b.level))[0];
  return u ? { up: u, cost: buildingUpgradeCost(u.type, u.level) } : null;
}
function buildUp(world, n, st) {
  const b = brainOf(n), p = P(n), lv = hqLevel(n), hurt = n.buildings.find((x) => x.hp < x.maxHp * 0.85); if (hurt && n.money > repairCost(hurt)) return act(world, n, 'repair', { bid: hurt.id });
  if (!b.plan && lv >= 3 && !n.buildings.some((x) => x.type === 'airbase')) planAirbase(n); // karargâh 3 olunca yer ayır
  const g = nextGoal(world, n, st); if (!g) return null;
  // Ada görünür biçimde, sürekli azar azar büyür
  const size = countLand(n.cells); if (!n.fillQueue.length && size < LAND_MAX * 0.85 && n.money > 700 && Math.random() < 0.1 + p.economy * 0.08) { const c = chooseFill(n, Math.min(4, Math.floor(n.money * 0.3 / fillCost(size)))); if (c.length) act(world, n, 'fill', { cells: c }); }
  if (g.up) return n.money >= g.cost ? act(world, n, 'upgrade', { bid: g.up.id }) : null;
  const at = findPlace(n, g.type);
  if (at) { if (n.money < g.cost) return null; const r = act(world, n, 'build', { type: g.type, ...at }); if (r.ok && b.plan?.type === g.type) b.plan = null; return r; }
  if (n.fillQueue.length) return null; // önce sıradaki dolgu bitsin
  const land = countLand(n.cells); if (land >= LAND_MAX && !(b.plan?.type === g.type)) return null;
  const count = Math.min(6, Math.floor(n.money * 0.7 / fillCost(land))); if (count < 2) return null;
  const cells = chooseFill(n, count); return cells.length ? act(world, n, 'fill', { cells }) : null;
}
function military(world, n) {
  const p = P(n), lv = hqLevel(n), target = (600 + 1800 * lv ** 1.7) * (0.35 + p.aggression * 0.7 + p.defense * 0.3), atWarNow = withStatus(world, n.id, 'war').length > 0;
  let v = 0; for (const t in n.units) v += UNITS[t].cost * n.units[t]; if (v > target * (atWarNow ? 1.8 : 1)) return;
  const l = Object.keys(UNITS).filter((t) => { const u = UNITS[t], cap = capOf(stockCap(world, n, t)); return u.from && u.hq <= lv && u.cost <= n.money * 0.6 && activeBuilding(world, n, u.from) && (n.units[t] || 0) < cap; });
  if (!l.length) return; l.sort((a, b) => (n.units[a] || 0) * UNITS[a].cost - (n.units[b] || 0) * UNITS[b].cost); const t = Math.random() < 0.6 ? l[0] : pick(l);
  const cap = capOf(stockCap(world, n, t)), room = Number.isFinite(cap) ? cap - (n.units[t] || 0) : 4;
  act(world, n, 'buyUnit', { type: t, count: Math.max(1, Math.min(4, room, Math.floor(n.money * 0.4 / UNITS[t].cost))) });
}
function invest(world, n) {
  for (const s of Object.keys(n.stocks)) { const h = n.stocks[s], g = world.market.prices[s] * h.qty / h.cost; if (g > 1.08 || g < 0.85 || Math.random() < 0.02) { act(world, n, 'stockSell', { sym: s, qty: h.qty }); return; } }
  if (n.money > 3000 && n.bonds.length < 2 && Math.random() < 0.3) { act(world, n, 'bondBuy', { kind: 'short', amount: Math.floor(Math.min(4000, n.money * 0.25)) }); return; }
  if (n.money < 1500 || Object.keys(n.stocks).length >= 3) return;
  const l = Object.keys(STOCKS).filter((s) => !n.stocks[s]).sort((a, b) => world.market.prices[a] / STOCKS[a].price - world.market.prices[b] / STOCKS[b].price), s = l[0], qty = Math.floor(n.money * 0.2 / world.market.prices[s]);
  if (qty > 0) act(world, n, 'stockBuy', { sym: s, qty });
}

// ---------- Diplomasi ----------
const say = (world, n, human, text) => world.out.to(human.accountId, { t: 'chat', c: { time: world.time, from: n.id, name: n.name, color: n.color, ch: relStatus(world, n.id, human.id) === 'ally' ? 'ally' : 'all', text } });
const HELLO = ['Komutan, denizler tek başına tehlikeli. Omuz omuza duralım mı?', 'Üssünü izliyoruz; güçlü bir ortak olursun. İttifaka ne dersin?', 'Ortak düşmana karşı ortak sancak. Teklifimiz masada.'];
const TRADE = ['Tüccar gemilerimiz limanından memnun ayrıldı. Payın hesabında.', 'Ortak ticaret rotamız kâr etti, hisseni gönderdik.', 'Bu seferki yük iyi para etti komutan. Bereketli olsun.'];
const NO = ['Şimdilik kendi yolumuzda yürüyeceğiz.', 'Önce itibarını ve gücünü görelim, sonra konuşuruz.', 'Halkımız bu ittifaka hazır değil.'];
export function allyScore(world, n, o) {
  const p = P(n), foes = new Set([...withStatus(world, n.id, 'war'), ...withStatus(world, n.id, 'enemy')]), common = [...withStatus(world, o.id, 'war'), ...withStatus(world, o.id, 'enemy')].some((i) => foes.has(i));
  return 0.3 * o.reputation / 100 + 0.3 * p.loyalty + 0.2 * Math.min(1, nationPower(o) / (nationPower(n) + 1000)) + (common ? 0.25 : 0) + 0.4 * (brainOf(n).mood[o.id] || 0) - 0.25 * p.aggression - 0.08 * withStatus(world, n.id, 'ally').length;
}
function answer(world, n, o, r) {
  if (r.offer.type === 'ally') {
    if (allyScore(world, n, o) + rnd(-0.05, 0.05) > 0.38) return act(world, n, 'accept', { from: o.id });
    if (!o.isAI) say(world, n, o, pick(NO)); return act(world, n, 'reject', { from: o.id });
  }
  const ratio = nationPower(o) / (nationPower(n) + 1), age = world.time - r.since, want = 0.25 + (ratio > 1 ? 0.3 : 0) + (age > 240 ? 0.3 : 0) + P(n).loyalty * 0.2 - P(n).aggression * 0.25 + o.reputation / 400;
  return act(world, n, Math.random() < want ? 'accept' : 'reject', { from: o.id });
}
function diplomacy(world, n, st) {
  if (!isActiveAI(world, n)) return;
  const b = brainOf(n), p = P(n); if (world.time < b.dipAt) return; b.dipAt = world.time + rnd(70, 180);
  for (const k in b.mood) if (Math.abs(b.mood[k] *= 0.97) < 0.02) delete b.mood[k];
  const allies = withStatus(world, n.id, 'ally'), wars = withStatus(world, n.id, 'war');
  // İnsanla temas: aynı insana 4 dakikada en çok bir girişim
  const h = pick([...st.humans.filter((x) => !x.eliminated && isOnline(world, x) && (Math.hypot(x.x - n.x, x.z - n.z) < 3300 || allies.includes(x.id))), null]);
  if (h && !(h.aiTalkAt > world.time)) {
    const s = relStatus(world, n.id, h.id);
    if ((s === 'ally' || (s === 'peace' && n.personality === 'tuccar')) && Math.random() < 0.5) {
      h.aiTalkAt = world.time + 360; const sum = Math.round((s === 'ally' ? 160 : 100) * hqLevel(h) * rnd(0.8, 1.4)); addMoney(world, h, sum); addMoney(world, n, sum);
      say(world, n, h, pick(TRADE)); banner(world, h, 'Ticaret geliri', `${n.name} ile ticaretten ${sum} $ kazandın.`, 'money'); return;
    }
    if (s === 'peace' && allyScore(world, n, h) > 0.4 && act(world, n, 'ally', { to: h.id }).ok) { h.aiTalkAt = world.time + 240; say(world, n, h, pick(HELLO)); return; }
  }
  // Müttefik insandan asker talebi: savaşta, saldırı altında veya ordusu zayıflamışsa (wars.length dönüşünden ÖNCE!)
  if (maybeRequestAllyTroops(world, n, st)) return;
  if (wars.length) return;
  if (Math.random() < p.aggression * 0.35 && tryWar(world, n, st)) return;
  if (allies.length < 2 && Math.random() < p.loyalty * 0.3) { const o = pick(st.ais); if (o && o !== n && isActiveAI(world, o) && relStatus(world, n.id, o.id) === 'peace' && allyScore(world, n, o) > 0.3) act(world, n, 'ally', { to: o.id }); }
  else if (allies.length && Math.random() < 0.03 * (1 - p.loyalty)) act(world, n, 'breakAlly', { to: pick(allies) });
}
/** İnsana AI savaşı açılabilir mi: ölçülü olma kuralları */
export function mayAttackHuman(world, n, h) {
  if (!isActiveAI(world, n) || !h || h.eliminated || !isOnline(world, h) || isShielded(world, h) || hqLevel(h) < 2 || (h.aiWarAt || 0) + HUMAN_WAR_GAP > world.time) return false;
  if (withStatus(world, h.id, 'war').some((i) => isActiveAI(world, world.nations.get(i)))) return false;
  const r = nationPower(n) / (nationPower(h) + 1500); return r > 0.4 && r < 1.8;
}
function tryWar(world, n, st) {
  if (!isActiveAI(world, n) || nationPower(n) < 2500 || n.shieldUntil > world.time) return false; const betray = P(n).loyalty < 0.2;
  const fit = (o) => o && o !== n && !o.eliminated && (!o.isAI || isActiveAI(world, o)) && !warBlock(world, n, o) && (relStatus(world, n.id, o.id) !== 'ally' || (betray && Math.random() < 0.3));
  const hs = st.humans.filter((h) => mayAttackHuman(world, n, h) && fit(h) && Math.hypot(h.x - n.x, h.z - n.z) < 4600);
  if (hs.length && Math.random() < 0.4) { const h = pick(hs); if (act(world, n, 'war', { to: h.id }).ok) { h.aiWarAt = world.time; world.dirty.add(h.id); return true; } }
  if (st.aiWars >= Math.max(1, Math.ceil(st.ais.length / 20))) return false;
  const l = st.ais.filter((o) => fit(o) && !withStatus(world, o.id, 'war').length && nationPower(o) < nationPower(n) * 1.25); if (!l.length) return false;
  l.sort((a, b) => Math.hypot(a.x - n.x, a.z - n.z) - Math.hypot(b.x - n.x, b.z - n.z)); const o = l[Math.floor(Math.random() * Math.min(4, l.length))];
  if (act(world, n, 'war', { to: o.id }).ok) { st.aiWars++; return true; } return false;
}

// ---------- Savaş ----------
/** Karşı tarafın gücüne göre ölçülü baskın kolu */
export function raidForce(n, foe) {
  let own = 0; for (const t in n.units) own += UNITS[t].cost * n.units[t];
  let budget = Math.min(own * 0.6, foe.isAI ? own * 0.5 : 900 + nationPower(foe) * 0.55); const units = {};
  const l = Object.keys(n.units).filter((t) => n.units[t] > 0).sort(() => Math.random() - 0.5);
  for (const t of l) { const k = Math.min(n.units[t], t === 'rifleman' ? 8 : 3, Math.floor(budget / UNITS[t].cost)); if (k > 0) { units[t] = k; budget -= k * UNITS[t].cost; } }
  return Object.keys(units).length ? units : null;
}
function loseUnits(n, frac) { for (const t in n.units) { const k = Math.min(n.units[t], Math.floor(n.units[t] * frac + Math.random())); if (k) n.units[t] -= k; if (!n.units[t]) delete n.units[t]; } }
/** Kimse izlemezken AI-AI çatışması: güç zarı, kayıp, ganimet. */
export function abstractBattle(world, a, b, tally) {
  if (!isActiveAI(world, a) || !isActiveAI(world, b)) return;
  const sa = (nationPower(a) + 800) * rnd(0.55, 1.45), sb = (nationPower(b) + 800) * rnd(0.55, 1.45), [w, l] = sa > sb ? [a, b] : [b, a], edge = Math.min(3, Math.max(sa, sb) / Math.min(sa, sb));
  loseUnits(l, Math.min(0.5, 0.14 * edge)); loseUnits(w, 0.09); const loot = Math.floor(Math.max(0, l.money) * 0.06); addMoney(world, l, -loot); addMoney(world, w, loot);
  addScore(world, w, 60); w.stats.kills += 2; l.stats.deaths += 2; world.dirty.add(w.id); world.dirty.add(l.id); tally[w.id] = (tally[w.id] || 0) + edge; tally.n = (tally.n || 0) + 1;
  if (Math.random() < 0.15) { const v = l.buildings.filter((x) => x.type !== 'hq' && isActive(world, x)); if (v.length) buildingDestroyed(world, l, pick(v), w.id); }
  const lead = (tally[w.id] || 0) - (tally[l.id] || 0);
  const hq = hqOf(l);
  if ((lead > 4.5 || (tally.n >= 4 && lead > 2)) && hq) buildingDestroyed(world, l, hq, w.id);
  else if (tally.n >= 6) makePeace(world, a, b, `${a.name} ile ${b.name} arasındaki savaş sonuçsuz bitti; taraflar ateşkes yaptı.`);
}
function wars(world, st) {
  st.aiWars = 0;
  for (const [k, r] of [...world.relations]) {
    if (r.status !== 'war' && !r.offer) continue; const i = k.indexOf(':'), a = world.nations.get(+k.slice(0, i)), b = world.nations.get(+k.slice(i + 1));
    if (!a || !b || a.eliminated || b.eliminated || (a.isAI && !isActiveAI(world, a)) || (b.isAI && !isActiveAI(world, b))) { world.relations.delete(k); world.dirtyRel = true; continue; }
    if (r.offer) { const from = r.offer.from === a.id ? a : b, to = from === a ? b : a; if (isActiveAI(world, to) && world.time - r.offer.at > 4) answer(world, to, from, r); if (relation(world, a.id, b.id).status !== 'war') continue; }
    if (isActiveAI(world, a) && isActiveAI(world, b)) st.aiWars++; if (world.time < r.warAt || (!isActiveAI(world, a) && !isActiveAI(world, b))) { continue; }
    const key = k + '@' + r.since; let f = st.fights.get(key); if (!f) st.fights.set(key, f = { at: world.time + rnd(5, 25), tally: {}, seen: 0 }); f.seen = world.time;
    if (world.time < f.at) continue;
    const seen = !a.isAI || !b.isAI || observed(world, a.x, a.z) || observed(world, b.x, b.z);
    if (!seen) { f.at = world.time + rnd(60, 120); abstractBattle(world, a, b, f.tally); continue; }
    const n = !a.isAI ? b : !b.isAI ? a : Math.random() < 0.5 ? a : b, foe = n === a ? b : a; f.at = world.time + rnd(150, 240);
    if (!isActiveAI(world, n) || foe.eliminated) continue;
    if (isShielded(world, foe) && !islandsOf(world, foe).some((c) => !isShielded(world, c))) continue;
    if (world.time - r.since > 480 && Math.random() < 0.6) { if (foe.isAI) makePeace(world, a, b); else act(world, n, 'peace', { to: foe.id }); continue; }
    const aims = islandsOf(world, foe).filter((c) => !(c.eliminated && !c.owner) && !isShielded(world, c)), aim = aims.length ? pick(aims) : foe; // fethedilmiş adalar da hedeftir
    const units = raidForce(n, foe), res = units ? act(world, n, 'raid', { to: aim.id, units }) : { ok: false };
    if (res.ok) { if (!foe.isAI) say(world, n, foe, pick(['Filomuz yola çıktı. Teslim ol, komutan!', 'Bu gece adan bizim olacak.', 'Savunmanı görelim bakalım.'])); } else f.at = world.time + 45;
  }
  if (st.fights.size > 200) for (const [k, f] of st.fights) if (world.time - f.seen > 60) st.fights.delete(k);
}

// ---------- Müttefik Asker Talepleri ----------
/**
 * Oyuncu veya müttefik bir AI'den asker istediğinde AI'nin vereceği yanıtı değerlendirir.
 * Stok ve ev savunma rezervini (saldırı altında / savaşta / barışta) hesaba katarak tam, kısmi veya ret kararı verir.
 */
export function handleTroopRequest(world, ai, requester, unit = 'rifleman', count = 1, _reason = '') {
  const u = unit === 'soldier' ? 'rifleman' : unit;
  if (!isActiveAI(world, ai)) return { accepted: false, sent: 0, unit: u, message: 'Bu devlet artık aktif değil.' };
  if (!requester || requester.eliminated || relStatus(world, ai.id, requester.id) !== 'ally') {
    return { accepted: false, sent: 0, unit: u, message: 'Yalnız müttefiklerine asker gönderebilir.' };
  }
  const def = UNITS[u];
  if (!def || !def.from) return { accepted: false, sent: 0, unit: u, message: 'Geçersiz birlik türü.' };
  const want = Math.max(1, Math.floor(Number(count) || 1));
  const have = ai.units?.[u] || 0;
  if (have <= 0) {
    if (!requester.isAI) say(world, ai, requester, `Elimizde hiç ${def.name} kalmadı komutan, şu an gönderemiyoruz.`);
    return { accepted: false, sent: 0, unit: u, message: `${ai.name} stokta ${def.name} olmadığı için takviye gönderemedi.` };
  }
  const p = P(ai), mood = brainOf(ai).mood[requester.id] || 0;
  const atWarNow = withStatus(world, ai.id, 'war').length > 0;
  const underAttack = world.time - (world.raidedAt?.get(ai.id) ?? -1e9) < 120;
  let reserve;
  if (underAttack) {
    reserve = have <= 2 ? have : Math.max(2, Math.ceil(have * (0.65 - p.loyalty * 0.1)));
  } else if (atWarNow) {
    reserve = have <= 1 ? have : Math.ceil(have * Math.max(0.25, 0.45 - p.loyalty * 0.15 - Math.max(0, mood) * 0.05));
  } else {
    reserve = Math.floor(have * Math.max(0.1, 0.3 - p.loyalty * 0.15 - Math.max(0, mood) * 0.1));
  }
  const spare = Math.max(0, have - reserve);
  const sendCount = Math.min(want, spare);
  if (sendCount <= 0) {
    const msg = underAttack
      ? `${ai.name} şu an saldırı altında olduğu için ${def.name} ayıramadı.`
      : atWarNow
        ? `${ai.name} kendi cephesi için ${def.name} birliklerini tutmak zorunda kaldı.`
        : `${ai.name} savunma rezervi nedeniyle şu an ${def.name} ayıramadı.`;
    if (!requester.isAI) say(world, ai, requester, underAttack ? 'Adamız saldırı altında komutan, şu an birlik ayıramıyoruz!' : 'Mevcut savunmamız sınırda, şu an birlik gönderemiyoruz.');
    return { accepted: false, sent: 0, unit: u, message: msg };
  }
  let raidId = 0;
  if (world.simApi) {
    const r = act(world, ai, 'aid', { to: requester.id, units: { [u]: sendCount } });
    if (!r.ok) return { accepted: false, sent: 0, unit: u, message: r.err || 'Takviye gönderilemedi.' };
    raidId = r.data?.id || 0;
  } else {
    ai.units[u] = have - sendCount;
    if (ai.units[u] <= 0) delete ai.units[u];
    requester.units[u] = (requester.units[u] || 0) + sendCount;
    world.dirty.add(ai.id); world.dirty.add(requester.id);
    world.out.me(requester);
  }
  const partial = sendCount < want;
  const chatMsg = partial
    ? `İstediğin ${want} ${def.name} yerine elimizden gelen ${sendCount} birliği yola çıkardık komutan!`
    : `${sendCount} ${def.name} takviyesi yola çıktı, yanındayız komutan!`;
  if (!requester.isAI) say(world, ai, requester, chatMsg);
  return {
    accepted: true, sent: sendCount, unit: u, raidId,
    message: partial
      ? `${ai.name} talebine karşılık ${sendCount}/${want} ${def.name} gönderdi.`
      : `${ai.name} talebine karşılık ${sendCount} ${def.name} gönderdi.`,
  };
}

/**
 * Aktif AI müttefik; savaşta, saldırı altında veya ordusu zayıfladığında çevrimiçi insan müttefikinden asker talep eder.
 */
export function maybeRequestAllyTroops(world, n, _st, { force = false } = {}) {
  if (!isActiveAI(world, n) || typeof DIP.createTroopRequest !== 'function') return null;
  const b = brainOf(n);
  if (!force && world.time < (b.reqAt || 0)) return null;
  const warsNow = withStatus(world, n.id, 'war');
  const underAttack = world.time - (world.raidedAt?.get(n.id) ?? -1e9) < 120;
  let totalUnits = 0;
  for (const t in n.units) if (n.units[t] > 0) totalUnits += n.units[t];
  const lowTroops = totalUnits < (hqLevel(n) >= 3 ? 10 : 6);
  if (!force && !underAttack && !warsNow.length && !lowTroops) return null;

  const allies = withStatus(world, n.id, 'ally')
    .map((id) => world.nations.get(id))
    .filter((o) => o && !o.isAI && !o.owner && !o.eliminated && isOnline(world, o));
  if (!allies.length) return null;

  const eligible = allies.filter((h) => {
    const reqs = typeof DIP.troopRequestsFor === 'function' ? DIP.troopRequestsFor(world, h.id) : null;
    return !reqs?.incoming?.some((r) => r.from === n.id);
  });
  if (!eligible.length) return null;
  const target = pick(eligible);

  // Makul birlik ve adet seç (insanın elinde araç varsa bazen araç, çoğunlukla piyade)
  let unit = 'rifleman', count = underAttack ? 8 : warsNow.length ? 6 : 4;
  if (underAttack && (target.units?.tank || 0) >= 2 && Math.random() < 0.3) { unit = 'tank'; count = Math.min(2, target.units.tank); }
  else if ((warsNow.length || underAttack) && (target.units?.jeep || 0) >= 2 && Math.random() < 0.25) { unit = 'jeep'; count = Math.min(2, target.units.jeep); }
  else if ((warsNow.length || underAttack) && (target.units?.apc || 0) >= 2 && Math.random() < 0.2) { unit = 'apc'; count = Math.min(2, target.units.apc); }

  const reason = underAttack
    ? 'Adamız saldırı altında, acil takviye gerekiyor!'
    : warsNow.length
      ? 'Savaştayız, cepheye takviye gerekiyor.'
      : 'Savunmamız zayıfladı, destek birlik talep ediyoruz.';

  const res = DIP.createTroopRequest(world, n, target, unit, count, reason);
  if (res?.ok) {
    b.reqAt = world.time + rnd(100, 180);
    say(world, n, target, `Komutan, ${reason} (${count} ${UNITS[unit].name})`);
    return res;
  }
  return null;
}

if (typeof DIP.setTroopRequestHandler === 'function') DIP.setTroopRequestHandler(handleTroopRequest);

// ---------- Zamanlama ----------
const states = new WeakMap();
export const resetAI = (world) => states.delete(world);
export function think(world, n, st) {
  if (!isActiveAI(world, n)) return;
  const b = brainOf(n); b.nextAt = world.time + THINK * rnd(0.8, 1.3); const p = P(n);
  buildUp(world, n, st); if (Math.random() < 0.25 + p.aggression * 0.3) military(world, n); if (Math.random() < p.economy * 0.12) invest(world, n);
  if (Math.random() < 0.04) { const br = pick(['land', 'sea', 'air']), l = n.research[br], rc = researchCost(l); if (l < Math.min(capOf(MAX_RESEARCH), hqLevel(n)) && Number.isFinite(rc) && n.money > rc * 1.4) act(world, n, 'research', { branch: br }); }
  diplomacy(world, n, st); if (n.reputation < 50 && Math.random() < 0.02) repChange(world, n, 1);
}
export function stepNationAI(world, dt) {
  (world.aiApi ||= {}).onTroopRequest ||= handleTroopRequest;
  let st = states.get(world); if (!st) states.set(world, st = { cursor: 0, size: -1, elimSize: -1, slowAt: 0, warsAt: 0, ais: [], humans: [], fights: new Map(), aiWars: 0, hqCap: 3 });
  const elimSize = world.eliminatedAIs?.size || 0;
  if (st.size !== world.nations.size || st.elimSize !== elimSize || world.time >= st.slowAt) {
    st.size = world.nations.size; st.elimSize = elimSize; st.slowAt = world.time + 10; st.ais = []; st.humans = [];
    for (const n of world.nations.values()) {
      if (n.owner || n.eliminated) continue;
      if (isActiveAI(world, n)) st.ais.push(n);
      else if (!n.isAI) st.humans.push(n);
    }
    const maxHq = capOf(MAX_HQ);
    st.hqCap = 3; for (const h of st.humans) st.hqCap = Math.max(st.hqCap, Math.min(maxHq, hqLevel(h) + 1)); // AI en gelişmiş oyuncunun en çok bir seviye önünde
  }
  if (world.time >= st.warsAt) { st.warsAt = world.time + 1; wars(world, st); return; } // ağır taramayı düşünmeyle aynı tike koyma
  let budget = 1 + Math.floor(st.ais.length * dt / THINK);
  for (let k = 0; k < st.ais.length && budget > 0; k++) { const n = st.ais[st.cursor = (st.cursor + 1) % st.ais.length]; if (isActiveAI(world, n) && world.time >= brainOf(n).nextAt) { think(world, n, st); budget--; } }
}
