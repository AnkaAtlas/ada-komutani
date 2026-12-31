import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, canDamage, relStatus, isShielded, relation } from '../server/world.js';
import * as R from '../server/rules.js';
import { initMarket, stepMarket, marketImpact } from '../server/market.js';
import { stepDiplomacy } from '../server/diplomacy.js';
import { findPlace, chooseFill, planAirbase, mayAttackHuman } from '../server/ai/nationAI.js';
import { countLand, hqOf, canPlace, canFill, footprintCells } from '../shared/terrain.js';
import { fillCost, FILL_TIME, WAR_PREP, SELL_RATIO, BUILDINGS, UNITS, STOCKS, START_MONEY, LOOT_RATIO, BONDS } from '../shared/config.js';

let acc = 1;
function world() {
  const w = createWorld(); w.log = []; w.msgs = []; w.out.news = (t, k, ids) => w.log.push({ t, k, ids }); w.out.to = (id, m) => w.msgs.push({ id, m });
  w.simApi = { simAct: (_w, n, a, args) => ({ ok: true, data: { a, args } }) }; initMarket(w); return w;
}
const human = (w, name = 'İnsan' + acc, online = true) => { const accountId = acc++, n = R.createNation(w, { name, color: '#2f6fde', emblem: 1, isAI: false, accountId }); n.missions = ['kill', 'crate', 'raze'].map((k) => ({ k, n: 99, have: 0, pay: 1 })); /* rastgele görev ödülü para hesabını bozmasın */ if (online) w.sessions.set(accountId, { accountId, nationId: n.id, entId: 0, vehId: 0 }); return n; };
const ai = (w, personality = 'tuccar') => { const n = R.createNation(w, { name: 'Aİ ' + w.nations.size, isAI: true, personality }); n.shieldUntil = 0; return n; };
const run = (w, sec, dt = 0.5) => { for (let t = 0; t < sec; t += dt) { w.time += dt; R.stepRules(w, dt); } };
const act = (w, n, a, args, s = { entId: 0 }) => R.act(w, n, a, args, s);
const good = (r) => { assert.equal(r.ok, true, r.err); return r; };
const bad = (r, re) => { assert.equal(r.ok, false); assert.equal(typeof r.err, 'string'); if (re) assert.match(r.err, re); return r; };

test('createNation: en küçük boş yuva, başlangıç parası, karargâh, kalkan', () => {
  const w = world(), a = human(w), b = human(w); assert.deepEqual([a.slot, b.slot], [0, 1]); assert.equal(a.money, START_MONEY); assert.ok(isShielded(w, a));
  assert.deepEqual([hqOf(a).cx, hqOf(a).cz], [15, 15]); w.slots.delete(0); w.nations.delete(a.id); assert.equal(human(w).slot, 0);
});
test('taşıma: bedava, anında, eski yerle çakışabilir, kurallar', () => {
  const w = world(), n = human(w); n.money = 5000; const at = findPlace(n, 'oil'), bid = good(act(w, n, 'build', { type: 'oil', ...at })).data.bid, b = () => n.buildings.find((q) => q.id === bid);
  const spot = (type) => { for (let cz = 0; cz < 32; cz++) for (let cx = 0; cx < 32; cx++) if (canPlace(n, type, cx, cz, 0).ok) return { cx, cz, rot: 0 }; };
  bad(act(w, n, 'move', { bid, ...spot('oil') }), /İnşaat/); w.time += 100; R.economy(w, n); b().level = 2; b().hp -= 10; const old = b(), hp = old.hp, money = n.money, inc = n.income, to = spot('oil');
  good(act(w, n, 'move', { bid, ...to })); assert.equal(n.money, money); assert.deepEqual([b().cx, b().cz, b().level, b().hp], [to.cx, to.cz, 2, hp]); assert.notEqual(b(), old, 'taret ve füze kayıtları için yeni nesne'); R.economy(w, n); assert.ok(n.income >= inc, 'üretim durmaz'); assert.ok(canPlace(n, 'oil', at.cx, at.cz, at.rot).ok, 'eski yer boşalır');
  bad(act(w, n, 'move', { bid, ...to }), /zaten/); bad(act(w, n, 'move', { bid, cx: 0, cz: 0, rot: 0 }), /kara/); bad(act(w, n, 'move', { bid, cx: 15, cz: 15, rot: 0 }), /başka bina/); bad(act(w, n, 'move', { bid, cx: 1.5, cz: 'a', rot: 9 }), /Geçersiz/); bad(act(w, n, 'move', { bid: 99 }), /bulunamadı/);
  w.raidedAt = new Map([[n.id, w.time - 5]]); bad(act(w, n, 'move', { bid, ...at }), /ateş/); w.time += 61; good(act(w, n, 'move', { bid, ...at }));
  const hq = hqOf(n), near = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([x, z]) => ({ cx: hq.cx + x, cz: hq.cz + z, rot: hq.rot })); assert.ok(near.some((q) => act(w, n, 'move', { bid: 1, ...q }).ok), 'karargâh da taşınır, kendi eski karelerine kayabilir'); assert.equal(hqOf(n).level, 1);
});
test('inşaat: para düşer, süre dolunca gelir artar, satış yarısını verir', () => {
  const w = world(), n = human(w); n.money = 1000; const at = findPlace(n, 'oil'), r = good(act(w, n, 'build', { type: 'oil', ...at })); assert.equal(n.money, 400);
  const i0 = n.income; w.time += BUILDINGS.oil.time + 1; R.economy(w, n); assert.equal(n.income, i0 + 60); bad(act(w, n, 'build', { type: 'oil', ...at }), /başka bina/);
  good(act(w, n, 'sell', { bid: r.data.bid })); assert.equal(n.money, 400 + 600 * SELL_RATIO); bad(act(w, n, 'sell', { bid: 1 }), /Karargâh/); bad(act(w, n, 'build', { type: 'industry', cx: 1, cz: 1, rot: 0 }), /kara/);
});
test('gelir dakikaya oranlı akar; enerji açığı geliri düşürür', () => {
  const w = world(), n = human(w); n.money = 0; run(w, 60); assert.ok(Math.abs(n.money - 60) < 1.5, String(n.money));
  n.cells.fill(1); hqOf(n).level = 2; for (let i = 0; i < 4; i++) n.buildings.push({ id: 50 + i, type: 'industry', cx: 1 + i * 3, cz: 1, rot: 0, level: 1, hp: 1200, maxHp: 1200, doneAt: 0 });
  R.economy(w, n); assert.ok(n.power.ratio < 1); assert.ok(n.income < 60 * 1.6 + 4 * 260);
});
test('doldurma sınırı yok: bütün ada tek seferde sıraya girer', () => {
  const w = world(), n = human(w); n.money = 1e9; const all = []; n.cells.forEach((k, i) => { if (!k) all.push(i); }); assert.ok(all.length > 900); const t = performance.now(); good(act(w, n, 'fill', { cells: [...all].reverse() })); const ms = performance.now() - t; assert.ok(ms < 250, `${ms} ms`); assert.equal(n.fillQueue.length, all.length); assert.equal(new Set(n.fillQueue.map((f) => f.idx)).size, all.length);
  const have = Uint8Array.from(n.cells); for (const f of n.fillQueue) { const x = f.idx % 32, z = f.idx >> 5; assert.ok([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => x + a >= 0 && x + a < 32 && z + b >= 0 && z + b < 32 && have[(z + b) * 32 + x + a]), 'her kare karaya bitişik dolar'); have[f.idx] = 1; } bad(act(w, n, 'fill', { cells: [all[0]] }));
});
test('doldurma: sırayla FILL_TIME, fiyat sıradakileri sayar, karışık sıra kabul', () => {
  const w = world(), n = human(w); n.money = 5000; const land = countLand(n.cells), cells = chooseFill(n, 6); let cost = 0; for (let k = 0; k < 6; k++) cost += fillCost(land + k);
  good(act(w, n, 'fill', { cells: [...cells].reverse() })); assert.equal(n.money, 5000 - cost); assert.equal(n.fillQueue.length, 6);
  run(w, FILL_TIME * 3 + 0.6); assert.equal(countLand(n.cells), land + 3); run(w, FILL_TIME * 3 + 1); assert.equal(countLand(n.cells), land + 6); assert.equal(n.fillQueue.length, 0);
  bad(act(w, n, 'fill', { cells: [0] }), /bitişik/); bad(act(w, n, 'fill', { cells: [] })); bad(act(w, n, 'fill', { cells: [1.5] })); bad(act(w, n, 'fill', { cells: 'x' }));
});
test('yükseltme, tamir, birlik, araştırma, silah', () => {
  const w = world(), n = human(w); n.money = 1e6; good(act(w, n, 'upgrade', { bid: 1 })); assert.equal(hqOf(n).level, 2); assert.equal(hqOf(n).maxHp, Math.round(3000 * 1.6));
  bad(act(w, n, 'buyUnit', { type: 'rifleman', count: 1 }), /Kışla/); good(act(w, n, 'build', { type: 'barracks', ...findPlace(n, 'barracks') })); bad(act(w, n, 'buyUnit', { type: 'rifleman', count: 1 }), /Çalışan/); w.time += 20;
  good(act(w, n, 'buyUnit', { type: 'rifleman', count: 5 })); assert.equal(n.units.rifleman, 5); bad(act(w, n, 'buyUnit', { type: 'rifleman', count: 1e16 })); bad(act(w, n, 'buyUnit', { type: 'cargo', count: 1 })); bad(act(w, n, 'buyUnit', { type: 'fighter', count: 1 }), /Hava Üssü/);
  good(act(w, n, 'sellUnit', { type: 'rifleman', count: 5 })); assert.equal(n.units.rifleman, undefined);
  const b = hqOf(n); bad(act(w, n, 'repair', { bid: 1 })); b.hp = b.maxHp / 2; const half = R.repairCost(b); b.hp = b.maxHp * 0.75; assert.ok(Math.abs(R.repairCost(b) - half / 2) <= 1); good(act(w, n, 'repair', { bid: 1 })); assert.equal(b.hp, b.maxHp);
  good(act(w, n, 'research', { branch: 'air' })); assert.equal(n.research.air, 1); good(act(w, n, 'buyWeapon', { id: 'rpg' })); bad(act(w, n, 'buyWeapon', { id: 'rpg' })); bad(act(w, n, 'buyWeapon', { id: 'tank_cannon' }));
});
test('borsa ve tahvil: al-sat kazandırmaz, vade öder', () => {
  const w = world(), n = human(w); n.money = 10000; good(act(w, n, 'stockBuy', { sym: 'KUM', qty: 50 })); good(act(w, n, 'stockSell', { sym: 'KUM', qty: 50 })); assert.ok(n.money < 10000); assert.deepEqual(n.stocks, {}); bad(act(w, n, 'stockSell', { sym: 'KUM', qty: 1 }));
  const m = n.money; good(act(w, n, 'bondBuy', { kind: 'short', amount: 1000 })); bad(act(w, n, 'bondBuy', { kind: 'short', amount: 0 }), /Geçersiz/); assert.equal(n.money, m - 1000); hqOf(n).doneAt = Infinity; run(w, BONDS.short.time + 1); assert.equal(Math.round(n.money), Math.round(m + 60)); assert.equal(n.bonds.length, 0);
});
test('piyasa uzun koşuda pozitif, sonlu ve 240 noktalı', () => {
  const w = world(); for (let i = 0; i < 20000; i++) { w.time += 5; stepMarket(w, 5); if (i % 50 === 0) marketImpact(w, i % 100 ? 'war' : 'peace'); }
  for (const s in STOCKS) { assert.ok(w.market.prices[s] > 0 && Number.isFinite(w.market.prices[s])); assert.equal(w.market.history[s].length, 240); assert.ok(w.market.prices[s] <= STOCKS[s].price * 8); } assert.ok(w.log.length > 20);
});
test('casusluk uydu ister ve özet verir; hediye el değiştirir', () => {
  const w = world(), a = human(w), b = human(w); a.money = 50000; bad(act(w, a, 'spy', { to: b.id }), /Uydu/); a.cells.fill(1); a.buildings.push({ id: 9, type: 'satellite', cx: 2, cz: 2, rot: 0, level: 1, hp: 900, maxHp: 900, doneAt: 0 });
  let r; for (let i = 0; i < 15 && !r?.ok; i++) r = act(w, a, 'spy', { to: b.id }); good(r); assert.equal(r.data.money, START_MONEY); assert.equal(r.data.buildings.hq, 1); assert.ok(a.intel[b.id] > w.time);
  const m = a.money; good(act(w, a, 'gift', { to: b.id, amount: 100 })); assert.equal(a.money, m - 100); assert.equal(b.money, START_MONEY + 100); bad(act(w, a, 'gift', { to: a.id, amount: 100 }));
});
test('kötü miktarlar ve anahtarlar hiçbir işlemde değer üretemez', () => {
  const w = world(), n = human(w), o = human(w); n.money = 3000; n.stocks = { KUM: { qty: 3, cost: 120 } }; n.units = { rifleman: 2 }; n.cells.fill(1); n.buildings.push({ id: 2, type: 'barracks', cx: 2, cz: 2, rot: 0, level: 1, hp: 900, maxHp: 900, doneAt: 0 }); n.nextId = 3;
  const evil = [NaN, Infinity, -Infinity, -1, -1e9, 0, 0.5, 1.0000001, 1e308, 2 ** 53, '5', '1e3', '', null, undefined, true, {}, [], [5], { valueOf: 5 }, '__proto__', 'constructor', 'toString', 'hasOwnProperty'];
  const base = { build: { type: 'oil', cx: 5, cz: 5, rot: 0 }, fill: { cells: [1] }, upgrade: { bid: 1 }, sell: { bid: 2 }, repair: { bid: 1 }, buyUnit: { type: 'rifleman', count: 1 }, sellUnit: { type: 'rifleman', count: 1 }, research: { branch: 'land' }, buyWeapon: { id: 'rpg' }, stockBuy: { sym: 'KUM', qty: 1 }, stockSell: { sym: 'KUM', qty: 1 }, bondBuy: { kind: 'short', amount: 500 }, gift: { to: o.id, amount: 1 }, spy: { to: o.id }, ally: { to: o.id }, war: { to: o.id }, setProfile: { name: 'Yeni Ad', color: '#2f6fde', emblem: 1 }, raid: { to: o.id, units: { rifleman: 1 } }, spawnVehicle: { type: 'jeep' }, enter: { id: 1 } };
  const wealth = () => { let v = n.money; for (const s in n.stocks) v += n.stocks[s].qty * w.market.prices[s]; for (const b of n.bonds) v += b.amount; for (const u in n.units) v += n.units[u] * UNITS[u].cost; for (const b of n.buildings) v += BUILDINGS[b.type].cost; return v; };
  let count = 0;
  for (const [a, args] of Object.entries(base)) for (const key of Object.keys(args)) for (const e of evil) {
    const snap = structuredClone({ money: n.money, stocks: n.stocks, units: n.units, bonds: n.bonds, buildings: n.buildings, weapons: n.weapons, research: n.research, cells: n.cells, fillQueue: n.fillQueue, name: n.name, emblem: n.emblem }), before = wealth();
    const r = act(w, n, a, { ...args, [key]: e }); count++; assert.equal(typeof r.ok, 'boolean'); assert.ok(wealth() <= before + 1e-6, `${a}.${key}=${String(e)} servet üretti`); assert.ok(Number.isFinite(n.money) && n.money >= 0);
    for (const v of Object.values(n.units)) assert.ok(Number.isInteger(v) && v >= 0); for (const s of Object.values(n.stocks)) assert.ok(Number.isInteger(s.qty) && s.qty > 0);
    Object.assign(n, snap); w.relations.clear();
  }
  for (const a of ['__proto__', 'constructor', 'toString', '', null, 5, {}, 'raidd']) bad(act(w, n, a, {})); for (const g of [null, undefined, 5, 'x', [], [1]]) for (const a in base) assert.equal(act(w, n, a, g).ok, a === 'setProfile', a);
  const raid = act(w, n, 'raid', JSON.parse(`{"to":${o.id},"units":{"__proto__":5,"rifleman":1}}`)); assert.equal(raid.ok, false); assert.ok(count > 500); assert.equal({}.polluted, undefined);
});
test('savaş: hazırlık süresi, bina hasarı, kalkan ve çevrimdışı koruması', () => {
  const w = world(), a = human(w), b = human(w), off = human(w, 'Yok', false); bad(act(w, a, 'war', { to: b.id }), /kalkan/); b.shieldUntil = 0; off.shieldUntil = 0; bad(act(w, a, 'war', { to: off.id }), /çevrimdışı/);
  assert.ok(isShielded(w, a)); good(act(w, a, 'war', { to: b.id })); assert.equal(a.shieldUntil, 0, 'ilan edenin kalkanı düşer'); assert.equal(canDamage(w, a.id, b.id, b.x, b.z, true), false);
  w.time += WAR_PREP + 0.1; assert.ok(canDamage(w, a.id, b.id, b.x, b.z, true)); assert.ok(canDamage(w, b.id, a.id, a.x, a.z, true)); bad(act(w, a, 'war', { to: b.id }), /zaten/); bad(act(w, a, 'ally', { to: b.id })); bad(act(w, a, 'gift', { to: b.id, amount: 5 }));
  w.sessions.delete(b.accountId); assert.equal(canDamage(w, a.id, b.id, b.x, b.z, true), false); w.sessions.set(b.accountId, {});
  good(act(w, b, 'peace', { to: a.id })); assert.equal(relStatus(w, a.id, b.id), 'war'); good(act(w, a, 'accept', { from: b.id })); assert.equal(relStatus(w, a.id, b.id), 'peace'); bad(act(w, a, 'war', { to: b.id }), /Ateşkes/);
});
test('müttefike savaş: izinli, -30 itibar, ortak müttefik tepki verir', () => {
  const w = world(), a = human(w), b = human(w), c = ai(w, 'diplomat'); b.shieldUntil = 0; const join = (x, y) => { good(act(w, x, 'ally', { to: y.id })); good(act(w, y, 'accept', { from: x.id })); };
  join(a, b); join(a, c); join(b, c); assert.equal(canDamage(w, a.id, b.id, 0, 0), false); a.reputation = 80; good(act(w, a, 'war', { to: b.id })); assert.equal(a.reputation, 50); assert.equal(relStatus(w, a.id, b.id), 'war'); assert.notEqual(relStatus(w, a.id, c.id), 'ally');
  assert.ok(w.log.some((l) => /İHANET/.test(l.t))); assert.ok(w.msgs.some((m) => m.id === b.accountId && m.m.t === 'banner' && m.m.kind === 'war'));
});
test('ittifak teklifi: spam, ret, zaman aşımı; düşmanlık tek taraflı', () => {
  const w = world(), a = human(w), b = human(w); good(act(w, a, 'ally', { to: b.id })); bad(act(w, a, 'ally', { to: b.id })); bad(act(w, a, 'accept', { from: b.id })); good(act(w, b, 'reject', { from: a.id })); bad(act(w, a, 'ally', { to: b.id }), /bekle/);
  w.time += 200; good(act(w, a, 'ally', { to: b.id })); w.time += 130; stepDiplomacy(w); assert.equal(relation(w, a.id, b.id).offer, null); bad(act(w, b, 'accept', { from: a.id }));
  good(act(w, a, 'enemy', { to: b.id })); assert.ok(canDamage(w, b.id, a.id, 9000, 9000)); bad(act(w, b, 'unenemy', { to: a.id })); good(act(w, a, 'unenemy', { to: b.id })); assert.equal(relStatus(w, a.id, b.id), 'peace');
});
test('karargâh düşünce: ganimet, barış, yenilgi kalkanı, yarı can', () => {
  const w = world(), a = ai(w), b = human(w); b.shieldUntil = 0; b.money = 4000; a.money = 0; good(act(w, a, 'war', { to: b.id })); w.time += 40; /* oyuncu yıkarsa ada el değiştirir: conquest.test.js */ hqOf(b).hp = 0; R.buildingDestroyed(w, b, hqOf(b), a.id);
  assert.equal(a.money, 4000 * LOOT_RATIO); assert.equal(b.money, 3000); assert.equal(relStatus(w, a.id, b.id), 'peace'); assert.ok(isShielded(w, b)); assert.equal(hqOf(b).hp, 1500); assert.equal(a.stats.wins, 1); assert.equal(b.stats.losses, 1);
  b.buildings.push({ id: 7, type: 'oil', cx: 14, cz: 14, rot: 0, level: 1, hp: 0, maxHp: 500, doneAt: 0 }); R.buildingDestroyed(w, b, b.buildings[1], a.id); assert.equal(b.buildings.length, 1);
});
test('çevrimdışı gelir: %25, süre sınırı yok, yokken akmaz', () => {
  const w = world(), n = human(w, 'Uyuyan', false), m = n.money; n.lastOnline = w.time; run(w, 60); assert.equal(n.money, m); n.lastOnline = w.time - 3600; assert.equal(R.settleOffline(w, n).gain, 60 * 60 * 0.25); assert.equal(R.settleOffline(w, n).gain, 0);
  n.lastOnline = w.time - 1e6; assert.equal(R.settleOffline(w, n).gain, Math.floor(1e6 * 0.25));
});
test('çevrimdışı tarafla süren savaş dondurulur', () => { const w = world(), a = human(w), b = human(w); b.shieldUntil = 0; good(act(w, a, 'war', { to: b.id })); w.sessions.delete(b.accountId); run(w, 500); assert.equal(relStatus(w, a.id, b.id), 'war'); run(w, 150); assert.equal(relStatus(w, a.id, b.id), 'peace'); });
test('AI sayısı insanın 5 katı; ilk halka karışık güçte, adlar benzersiz, binalar geçerli', () => {
  const w = world(); assert.equal(R.ensureAICount(w), 0); human(w); assert.equal(R.ensureAICount(w), 5); const a = [...w.nations.values()].filter((n) => n.isAI); assert.ok(new Set(a.map((n) => hqOf(n).level)).size >= 3);
  for (let i = 0; i < 14; i++) { human(w); R.ensureAICount(w); } const l = [...w.nations.values()], ais = l.filter((n) => n.isAI); assert.equal(ais.length, 75); assert.equal(new Set(l.map((n) => R.foldName(n.name))).size, 90); assert.equal(new Set(l.map((n) => n.slot)).size, 90);
  for (const n of ais) { const used = new Set(); for (const b of n.buildings) for (const [x, z] of footprintCells(b.type, b.cx, b.cz, b.rot)) { const i = z * 32 + x; assert.ok(n.cells[i] && !used.has(i), n.name + ' ' + b.type); used.add(i); } }
  assert.ok(ais.some((n) => n.buildings.some((b) => b.type === 'airbase')), 'güçlü AI hava üssüyle başlar');
});
test('hava üssü planı dolgu ile gerçekten kurulabilir hale gelir', () => {
  const w = world(), n = ai(w); hqOf(n).level = 3; planAirbase(n); n.money = 1e6; let g = 0;
  while (!findPlace(n, 'airbase') && g++ < 20) { const c = chooseFill(n, 6); const s = new Set(); for (const i of c) { assert.ok(canFill(n, i, s), 'geçerli dolgu'); s.add(i); } for (const i of c) n.cells[i] = 1; }
  const p = findPlace(n, 'airbase'); assert.ok(p && canPlace(n, 'airbase', p.cx, p.cz, p.rot).ok);
});
test('AI insana ölçülü davranır', () => {
  const w = world(), h = human(w), n = ai(w, 'savasci'), o = ai(w, 'savasci'); n.units = { rifleman: 20 }; h.shieldUntil = 0; assert.equal(mayAttackHuman(w, n, h), false, 'HQ1 korunur'); hqOf(h).level = 2; h.units = { rifleman: 10 }; assert.equal(mayAttackHuman(w, n, h), true);
  h.aiWarAt = w.time - 60; assert.equal(mayAttackHuman(w, n, h), false); h.aiWarAt = 0; good(R.act(w, o, 'war', { to: h.id })); assert.equal(mayAttackHuman(w, n, h), false, 'aynı anda tek AI savaşı');
});
