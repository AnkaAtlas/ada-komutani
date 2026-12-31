// Tüm oyun içi sınırların kaldırıldığını ve JSON/güvenlik değişmezlerinin korunduğunu doğrular.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../shared/config.js';
import * as T from '../shared/terrain.js';
import { createWorld, islandsOf } from '../server/world.js';
import * as R from '../server/rules.js';
import { initMarket } from '../server/market.js';
import { MAX_ALLIES } from '../server/diplomacy.js';
import * as core from '../server/sim/core.js';
import { DECK_MAX, HIRED_MAX, convoyUp } from '../server/sim/convoy.js';
import { GARRISON_MAX } from '../server/sim/garrison.js';
import { MAX_VEHICLES_OUT } from '../server/sim/players.js';
import { bindMarks, MARK_MAX } from '../client/src/marks.js';
import { createStore } from '../client/src/store.js';
import { mkWorld, mkNation, join, rel, run, quiet, simOf } from './simKit.test.js';

function makeWorld() {
  const w = createWorld();
  w.time = 1e5;
  w.simApi = core;
  initMarket(w);
  return w;
}
const addHuman = (w, id, name = 'Oyuncu' + id) => {
  const n = R.createNation(w, { name, color: '#2f6fde', emblem: 1, isAI: false, accountId: id });
  n.shieldUntil = 0;
  const s = { accountId: id, nationId: n.id, name, send() {}, entId: 0, vehId: 0, respawnAt: 0, lastHurt: 0 };
  w.sessions.set(id, s);
  return [n, s];
};
const act = (w, n, a, args, s = { accountId: n.accountId, nationId: n.id, send() {} }) => R.act(w, n, a, args, s);

test('sınır sabitleri JSON-güvenli (null, asla Infinity/NaN değil)', () => {
  const caps = {
    COLONY_MAX: C.COLONY_MAX, ARMY_MAX: C.ARMY_MAX, ARMY_TOTAL: C.ARMY_TOTAL,
    MAX_HQ: C.MAX_HQ, MAX_BUILDING_LEVEL: C.MAX_BUILDING_LEVEL, MAX_RESEARCH: C.MAX_RESEARCH,
    MAX_BONDS: C.MAX_BONDS, TRADE: C.TRADE, BONDS: C.BONDS, GOV: C.GOV,
    MAX_ALLIES, DECK_MAX, HIRED_MAX, GARRISON_MAX, MAX_VEHICLES_OUT, MARK_MAX, OFFLINE_MAX: R.OFFLINE_MAX,
  };
  for (const [k, v] of Object.entries(caps)) {
    const raw = JSON.stringify(v);
    assert.ok(raw !== undefined, k);
    assert.ok(!raw.includes('Infinity') && !raw.includes('NaN'), `${k}: ${raw}`);
  }
  for (const [t, b] of Object.entries(C.BUILDINGS)) {
    assert.ok(Number.isInteger(b.max) && b.max > 0, `${t}.max`);
    const s = JSON.stringify(b);
    assert.ok(!s.includes('Infinity') && !s.includes('NaN'), t);
  }
  assert.equal(C.COLONY_MAX, null);
  assert.equal(C.ARMY_MAX, null);
  assert.equal(C.ARMY_TOTAL, null);
  assert.equal(C.MAX_HQ, null);
  assert.equal(C.MAX_BUILDING_LEVEL, null);
  assert.equal(C.MAX_RESEARCH, null);
  assert.equal(C.MAX_BONDS, null);
  assert.equal(MAX_ALLIES, null);
  assert.equal(MARK_MAX, null);
});

test('sınırsız ada fethi (eski 8 ada sınırı yok)', () => {
  const w = makeWorld();
  const [p] = addHuman(w, 1, 'Fatih');
  for (let i = 0; i < 12; i++) {
    const ai = R.createNation(w, { name: `Hedef ${i + 1}`, isAI: true, personality: 'tuccar' });
    ai.shieldUntil = 0;
    const ok = R.conquer(w, p, ai, T.hqOf(ai));
    assert.equal(ok, true, `ada ${i + 1} alınamadı`);
  }
  assert.equal(islandsOf(w, p).length, 13);
});

test('yapı adet sınırı geçerli, karargâh seviye kilidi yok', () => {
  const w = makeWorld();
  const [p, s] = addHuman(w, 1);
  p.cells.fill(1);
  for (let z = 0; z < C.GRID; z++) p.cells[z * C.GRID + 31] = 0; // kıyı kenarı
  p.money = 1e12;
  // Karargâh seviye 1 iken yüksek seviye binalar kurulabilir, ancak adet sınırı (max) uygulanır
  assert.equal(T.hqLevel(p), 1);
  assert.ok(act(w, p, 'build', { type: 'airbase', cx: 0, cz: 0, rot: 0 }, s).ok);
  assert.match(act(w, p, 'build', { type: 'airbase', cx: 4, cz: 0, rot: 0 }, s).err, /daha fazla kurulamaz/);
  assert.ok(act(w, p, 'build', { type: 'satellite', cx: 8, cz: 0, rot: 0 }, s).ok);
  assert.match(act(w, p, 'build', { type: 'satellite', cx: 10, cz: 0, rot: 0 }, s).err, /daha fazla kurulamaz/);
  assert.ok(act(w, p, 'build', { type: 'nuclear', cx: 12, cz: 0, rot: 0 }, s).ok);
  assert.ok(act(w, p, 'build', { type: 'nuclear', cx: 14, cz: 0, rot: 0 }, s).ok);
  assert.match(act(w, p, 'build', { type: 'nuclear', cx: 16, cz: 0, rot: 0 }, s).err, /daha fazla kurulamaz/);
  // En çok 12 adet petrol kuyusu (eski sınır geri geldi)
  for (let i = 0; i < C.BUILDINGS.oil.max; i++) {
    const r = act(w, p, 'build', { type: 'oil', cx: i, cz: 20, rot: 0 }, s);
    assert.ok(r.ok, `oil ${i}: ${r.err}`);
  }
  assert.equal(p.buildings.filter((b) => b.type === 'oil').length, 12);
  assert.match(act(w, p, 'build', { type: 'oil', cx: 12, cz: 20, rot: 0 }, s).err, /daha fazla kurulamaz/);
  // Silah ve uçak da HQ 1 iken açılır
  for (const b of p.buildings) b.doneAt = 0;
  assert.ok(act(w, p, 'buyWeapon', { id: 'manpads' }, s).ok);
  assert.ok(act(w, p, 'buyUnit', { type: 'bomber', count: 5 }, s).ok);
});

test('sınırsız bina seviyesi, karargâh seviyesi ve araştırma seviyesi', () => {
  const w = makeWorld();
  const [p, s] = addHuman(w, 1);
  p.money = 1e14;
  for (let lv = 2; lv <= 8; lv++) {
    const r = act(w, p, 'upgrade', { bid: 1 }, s);
    assert.ok(r.ok, `HQ ${lv}: ${r.err}`);
    assert.equal(T.hqLevel(p), lv);
  }
  assert.ok(Number.isFinite(C.invested(T.hqOf(p))));
  p.cells.fill(1);
  const bRes = act(w, p, 'build', { type: 'oil', cx: 5, cz: 5, rot: 0 }, s);
  assert.ok(bRes.ok);
  for (let lv = 2; lv <= 6; lv++) {
    w.time += 100;
    const r = act(w, p, 'upgrade', { bid: bRes.data.bid }, s);
    assert.ok(r.ok, `oil lv ${lv}: ${r.err}`);
    assert.equal(r.data.level, lv);
  }
  for (let rl = 1; rl <= 10; rl++) {
    const r = act(w, p, 'research', { branch: 'air' }, s);
    assert.ok(r.ok, `research ${rl}: ${r.err}`);
    assert.equal(p.research.air, rl);
  }
  assert.equal(C.researchMul(p.research.air), 2);
});

test('sınırsız para, çevrimdışı gelir, birlik alımı, borsa, tahvil, ticaret, görev ve yönetici', () => {
  const w = makeWorld();
  const [p, s] = addHuman(w, 1);
  const partner = R.createNation(w, { name: 'Ortak', isAI: true, personality: 'tuccar' });
  const col = R.createNation(w, { name: 'Koloni', isAI: true, personality: 'tuccar' });
  R.conquer(w, p, col, T.hqOf(col));

  // Eski 1e10 para sınırı aşılsın
  R.addMoney(w, p, 5e13);
  assert.ok(p.money >= 5e13 && Number.isFinite(p.money));

  // 48 saat çevrimdışı gelir (eski 8 saat sınırı yok)
  p.lastOnline = w.time - 48 * 3600;
  const off = R.settleOffline(w, p);
  assert.ok(off.away >= 48 * 3600);
  assert.ok(off.gain > 8 * 3600 * (p.income / 60) * R.OFFLINE_RATIO);

  // 2 milyon piyade tek seferde (eski 1e6 sınırı yok)
  p.cells.fill(1);
  p.buildings.push({ id: p.nextId++, type: 'barracks', cx: 5, cz: 5, rot: 0, level: 1, hp: 900, maxHp: 900, doneAt: 0 });
  assert.ok(act(w, p, 'buyUnit', { type: 'rifleman', count: 2_000_000 }, s).ok);
  assert.equal(p.units.rifleman, 2_000_000);

  // Borsa 50.000 adet (eski MAX_HOLD=20000 yok)
  assert.ok(act(w, p, 'stockBuy', { sym: 'KUM', qty: 50_000 }, s).ok);
  assert.equal(p.stocks.KUM.qty, 50_000);

  // 10 tahvil ve yüksek tutar (eski MAX_BONDS=5 ve 20.000 üst sınırı yok)
  for (let i = 0; i < 10; i++) {
    const r = act(w, p, 'bondBuy', { kind: 'short', amount: 500_000 }, s);
    assert.ok(r.ok, `bond ${i}: ${r.err}`);
  }
  assert.equal(p.bonds.length, 10);

  // 5 eşzamanlı ticaret ve yüksek yük (eski max=2, perLevel=1000 yok)
  for (let i = 0; i < 5; i++) {
    const r = act(w, p, 'trade', { to: partner.id, amount: 50_000 }, s);
    assert.ok(r.ok, `trade ${i}: ${r.err}`);
  }
  assert.equal(p.trades.length, 5);

  // Arka arkaya beklemesiz görev değiştirme
  assert.ok(act(w, p, 'skipMission', { i: 0 }, s).ok);
  assert.ok(act(w, p, 'skipMission', { i: 0 }, s).ok);

  // Yönetici: 10 öncelik (eski prioMax=6) ve 500.000 $/dk (eski autoMax=100.000)
  const manyPrios = ['oil', 'power', 'barracks', 'bunker', 'warfactory', 'industry', 'port', 'radar', 'flak', 'sam'];
  assert.ok(act(w, p, 'govSet', { id: col.id, prio: manyPrios, auto: 500_000 }, s).ok);
  assert.equal(col.gov.prio.length, 10);
  assert.equal(col.gov.auto, 500_000);

  // JSON serileştirme temiz
  const payload = JSON.stringify({ money: p.money, units: p.units, stocks: p.stocks, bonds: p.bonds, trades: p.trades, gov: col.gov });
  assert.ok(!payload.includes('Infinity') && !payload.includes('NaN'));
});

test('sınırsız ittifak (eski 6 müttefik sınırı yok)', () => {
  const w = makeWorld();
  const [p, s] = addHuman(w, 1);
  for (let i = 0; i < 10; i++) {
    const [o, so] = addHuman(w, 10 + i, `Dost ${i + 1}`);
    assert.ok(act(w, p, 'ally', { to: o.id }, s).ok, `ally ${i}`);
    assert.ok(act(w, o, 'accept', { from: p.id }, so).ok, `accept ${i}`);
  }
  assert.equal([...w.relations.values()].filter((r) => r.status === 'ally').length, 10);
});

test('sınırsız cephe piyadesi, garnizon, filo gemileri ve dışarıda park edilen araç', () => {
  const w = mkWorld();
  w.simApi = core;
  const a = mkNation(w, 1, 0, { full: true, units: { rifleman: 80, jeep: 12, destroyer: 5, patrol: 5, heli: 4 }, score: 5000 });
  const b = mkNation(w, 2, 1, { full: true, isAI: true, units: { rifleman: 25, tank: 6 } });
  quiet(w);
  const s = join(w, a);

  // Cepheye 60 piyade (eski ARMY_MAX=12, ARMY_TOTAL=48 sınırı yok)
  const fr = R.act(w, a, 'frontSend', { count: 60 }, s);
  assert.ok(fr.ok, fr.err);
  assert.equal(fr.data.n, 60);
  assert.equal(fr.data.wait, 0);
  assert.equal(simOf(w).units.filter((u) => u.role === 'army' && u.nationId === a.id).length, 60);

  // 10 park edilmiş araç dışarıda (eski MAX_VEHICLES_OUT=6 yok)
  R.act(w, a, 'deploy', { where: 'home' }, s);
  for (let i = 0; i < 10; i++) {
    const sp = R.act(w, a, 'spawnVehicle', { type: 'jeep' }, s);
    assert.ok(sp.ok, `spawn ${i}: ${sp.err}`);
    const v = w.ents.get(s.vehId);
    v.x += (i + 1) * 14;
    assert.ok(R.act(w, a, 'exit', {}, s).ok);
  }
  assert.equal(simOf(w).units.filter((u) => u.owner === a.id && u.role === 'parked').length, 10);

  // Konvoy: 5 destroyer + 5 patrol + 4 heli + 6 kiralık çıkarma gemisi (eski 2/2/2/3 sınırları yok)
  const r = { id: 99, from: a.id, to: b.id, x: a.x, z: a.z, units: { rifleman: 80, destroyer: 5, patrol: 5, heli: 4 }, path: { p: [[a.x, a.z, 0], [b.x, b.z, 1000]], len: 1000 }, k: 0.2 };
  convoyUp(w, r, a);
  assert.equal(r.conv.filter((c) => c.e.type === 'landing').length, Math.ceil(80 / 14));
  assert.equal(r.conv.filter((c) => c.e.type === 'destroyer').length, 5);
  assert.equal(r.conv.filter((c) => c.e.type === 'patrol').length, 5);
  assert.equal(r.conv.filter((c) => c.e.type === 'heli').length, 4);

  // Garnizon alarmda >10 asker çıkarır (eski GARRISON_MAX.soldier=10 yok)
  rel(w, a, b, 'war');
  const e = w.ents.get(s.entId);
  const hold = () => { if (e && !e.removed) { e.x = b.x + 330; e.z = b.z; e.y = 2.2; e.hp = 100; } };
  run(w, 6, hold);
  const gMen = simOf(w).units.filter((u) => u.role === 'garrison' && u.nationId === b.id && u.cls === 'soldier').length;
  assert.ok(gMen > 10, `garnizon askeri ${gMen} (>10 olmalı)`);
});

test('sınırsız harita işareti ve güvenlik korumaları', async () => {
  const store = createStore();
  store.accountId = 1;
  store.nationId = 1;
  const listeners = new Map();
  const net = {
    time: () => 1000,
    on: (t, f) => { (listeners.get(t) || listeners.set(t, []).get(t)).push(f); },
    act: async () => ({ ok: true, data: { seen: 0 } }),
  };
  const mem = new Map();
  const box = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  bindMarks(store, net, { v: { shareMarks: false } }, box);
  for (let i = 0; i < 15; i++) {
    const r = await store.addMark(i * 100, i * 50);
    assert.ok(r.ok, `mark ${i}: ${r.err}`);
  }
  assert.equal(store.marks.filter((m) => m.mine).length, 15);

  // Güvenlik: NaN, Infinity, negatif, 0, taşma hâlâ reddedilir
  const w = makeWorld();
  const [p, s] = addHuman(w, 1);
  p.money = 1e6;
  for (const bad of [NaN, Infinity, -Infinity, -5, 0, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
    assert.equal(act(w, p, 'bondBuy', { kind: 'short', amount: bad }, s).ok, false);
    assert.equal(act(w, p, 'stockBuy', { sym: 'KUM', qty: bad }, s).ok, false);
    assert.equal(act(w, p, 'gift', { to: 999, amount: bad }, s).ok, false);
  }
  assert.ok(Number.isFinite(p.money) && p.money >= 0);
});
