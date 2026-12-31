// Kalıcı yapay zekâ elemesi: ana adası yıkılan AI bir daha asla geri gelemez, dirilemez, aksiyon alamaz.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join as pjoin } from 'node:path';
import * as rules from '../server/rules.js';
import * as sim from '../server/sim/sim.js';
import { damageBuilding } from '../server/sim/damage.js';
import { startRaid, AI_RAIDS, FIELD } from '../server/sim/raids.js';
import { simOf, addEnt } from '../server/sim/state.js';
import { stepNationAI, think, aiNationName } from '../server/ai/nationAI.js';
import { createWorld, isActiveAI, isEliminatedAI, isMainIsland, isOnline, canDamage, relStatus } from '../server/world.js';
import { initMarket } from '../server/market.js';
import { openDb } from '../server/db.js';
import { resetWorld } from '../server/admin.js';
import { hqOf, packCells, starterCells } from '../shared/terrain.js';
import { AI_PER_PLAYER } from '../shared/config.js';
import { mkSession, rel } from './simKit.test.js';

const mkWorld = () => {
  const w = createWorld();
  w.time = 1e5;
  w.simApi = sim;
  w.log = [];
  w.out.news = (t) => w.log.push(t);
  w.out.nationNow = () => {};
  initMarket(w);
  return w;
};

const addHuman = (w, id, name) => {
  const n = rules.createNation(w, { name, accountId: id, color: '#2f6fde', emblem: 1 });
  n.shieldUntil = 0;
  const s = mkSession(w, n);
  sim.joinPlayer(w, s);
  return [n, s];
};

const destroyHQ = (w, attacker, target) => {
  target.shieldUntil = 0;
  rel(w, attacker, w.nations.get(target.owner) || target, 'war');
  const hq = hqOf(target);
  assert.ok(hq, 'hedef adada karargâh bulunmalı');
  const dmg = damageBuilding(w, target, hq, 1e9, attacker.id, {
    owner: 0, pid: attacker.accountId || 0, nationId: attacker.id, wid: 'tank_cannon',
  });
  assert.ok(dmg > 0, 'karargâha hasar verilmeli');
};

const stepAll = (w, sec, dt = 0.05) => {
  const steps = Math.round(sec / dt);
  for (let i = 0; i < steps; i++) {
    w.time += dt;
    w.tick++;
    sim.stepSim(w, dt);
    rules.stepRules(w, dt);
    stepNationAI(w, dt);
  }
};

test('insan AI ana adasını yıktığında AI kalıcı elenir, yeni adaya taşınmaz ve yerine yenisi gelmez', () => {
  const w = mkWorld();
  const [human] = addHuman(w, 1, 'Fatih');
  rules.ensureAICount(w);

  const activeBefore = [...w.nations.values()].filter((n) => isActiveAI(w, n));
  assert.equal(activeBefore.length, AI_PER_PLAYER);
  const ai = activeBefore[0];
  assert.equal(ai.mainIslandId, ai.id, 'AI ana adası açıkça izlenmeli');
  assert.equal(isMainIsland(ai), true);
  const aiId = ai.id;
  const aiName = ai.name;
  const totalSlotsBefore = w.slots.size;

  destroyHQ(w, human, ai);

  assert.equal(isEliminatedAI(w, aiId), true, 'AI kalıcı elendi olarak işaretlenmeli');
  assert.equal(isActiveAI(w, ai), false, 'AI artık etkin AI olmamalı');
  assert.equal(w.eliminatedAIs.has(aiId), true, 'eliminatedAIs kaydı oluşmalı');
  assert.equal(w.eliminatedAIs.get(aiId).mainIslandId, aiId);
  assert.equal(w.slots.size, totalSlotsBefore, 'AI yeni bir adaya taşınmamalı veya yeni AI üretilmemeli');
  assert.equal([...w.nations.values()].filter((n) => isActiveAI(w, n)).length, AI_PER_PLAYER - 1);
  assert.equal(rules.ensureAICount(w), 0, 'ensureAICount elenen AI yerine yeni AI üretmemeli');

  // Elenen AI adı yeniden kullanılmamalı
  for (let i = 0; i < 60; i++) assert.notEqual(aiNationName(w).toLowerCase(), aiName.toLowerCase());
});

test('AI başka bir AI tarafından fethedildiğinde kalıcı elenir; tüm baskın, birlik ve ikincil adaları durur, ada fethedenin etkin kolonisi olur', () => {
  const w = mkWorld();
  const [human] = addHuman(w, 1, 'Gözlemci');
  rules.ensureAICount(w);

  const ais = [...w.nations.values()].filter((n) => isActiveAI(w, n));
  const aiVictim = ais[0];
  const aiKiller = ais[1];
  const aiMeltdown = ais[2];
  aiVictim.money = 50000;
  aiVictim.units = { rifleman: 25, tank: 6, bomber: 4, landing: 2 };
  aiVictim.shieldUntil = 0;

  // Elenen AI'ye bağlı bir ikincil ada ve etkin bir dış baskın oluştur
  const secIsland = rules.createNation(w, { name: 'İkincil Ada', isAI: false, color: aiVictim.color });
  secIsland.owner = aiVictim.id;
  secIsland.units = { rifleman: 10 };
  secIsland.money = 0;

  rel(w, aiVictim, human, 'war');
  const raidRes = startRaid(w, aiVictim, { to: human.id, units: { rifleman: 10, tank: 2, bomber: 1 } });
  assert.equal(raidRes.ok, true, raidRes.err);
  assert.equal(simOf(w).raids.filter((r) => r.from === aiVictim.id).length, 1);

  // Sahada AI'ye ait aktif bir birim de bulunsun
  const strayUnit = addEnt(w, 'rifleman', aiVictim.id, aiVictim.x + 10, 2.2, aiVictim.z + 10, 0, { role: 'garrison' });
  assert.equal(strayUnit.removed, false);

  const nationCountBefore = w.nations.size;
  destroyHQ(w, aiKiller, aiVictim);

  // Kalıcı eleme + ada aiKiller'ın etkin kolonisi olur (yok edilmiş ada DEĞİL)
  assert.equal(aiVictim.owner, aiKiller.id, 'fetheden AI adanın sahibi olmalı');
  assert.ok(!aiVictim.eliminated, 'AI tarafından fethedilen ada yok edilmiş işaretlenmemeli');
  assert.equal(aiVictim.isAI, false);
  assert.equal(isEliminatedAI(w, aiVictim.id), true, 'eski AI kalıcı elendi kaydında kalmalı');
  assert.equal(isActiveAI(w, aiVictim), false);
  assert.equal(isOnline(w, aiVictim), true, 'sahibi aktif AI olduğundan ada çevrimiçi ve saldırılabilir');
  assert.equal(aiVictim.money, 0);
  assert.deepEqual(aiVictim.units, {});
  assert.ok(hqOf(aiVictim)?.hp > 0, 'fethedilen adanın karargâhı ayakta kalır');
  assert.equal(w.nations.size, nationCountBefore, 'elenen AI yeni adaya taşınmamalı');

  // Aktif baskınlar ve saha birlikleri anında iptal edilip temizlenmeli
  assert.equal(simOf(w).raids.filter((r) => r.from === aiVictim.id).length, 0, 'aktif AI baskınları iptal edilmeli');
  assert.equal(simOf(w).units.filter((u) => u.nationId === aiVictim.id).length, 0, 'AI birlikleri temizlenmeli');
  assert.equal(relStatus(w, aiVictim.id, human.id), 'peace', 'eski AI ilişkileri temizlenmeli');

  // İkincil ada etkisizleştirilmeli ve AI'yi diriltememeli
  assert.equal(secIsland.owner, 0);
  assert.equal(secIsland.isAI, false);
  assert.equal(secIsland.eliminated, true);
  assert.deepEqual(secIsland.units, {});
  assert.equal(secIsland.buildings.length, 0);

  // Fetheden olmadan (ör. nükleer patlama / null saldırgan) yıkılan AI adası tamamen yok olur
  rules.buildingDestroyed(w, aiMeltdown, hqOf(aiMeltdown), 0);
  assert.equal(aiMeltdown.eliminated, true);
  assert.equal(aiMeltdown.owner, 0);
  assert.equal(aiMeltdown.isAI, false);
  assert.equal(isOnline(w, aiMeltdown), false);
  assert.equal(aiMeltdown.buildings.length, 0);
  assert.equal(canDamage(w, aiMeltdown.id, human.id, human.x, human.z, false), false);
  assert.equal(rules.act(w, aiMeltdown, 'buyUnit', { type: 'rifleman', count: 1 }).ok, false);
  assert.equal(rules.act(w, aiMeltdown, 'war', { to: human.id }).ok, false);
  assert.equal(startRaid(w, aiMeltdown, { to: human.id, units: { rifleman: 1 } }).ok, false);

  // Uzun süre tikler akıtılsa da elenen AI'ler asla dirilmez veya aksiyon almaz
  aiVictim.brain = { mood: {}, plan: null, dipAt: 0, nextAt: 0 };
  aiMeltdown.brain = { mood: {}, plan: null, dipAt: 0, nextAt: 0 };
  think(w, aiVictim, { ais: [aiVictim], humans: [human], hqCap: 5, aiWars: 0, fights: new Map() });
  think(w, aiMeltdown, { ais: [aiMeltdown], humans: [human], hqCap: 5, aiWars: 0, fights: new Map() });
  stepAll(w, 30, 0.2);

  assert.equal(aiVictim.isAI, false);
  assert.equal(aiMeltdown.eliminated, true);
  assert.equal(aiMeltdown.money, 0);
  assert.equal(aiMeltdown.buildings.length, 0);
  assert.equal(simOf(w).raids.filter((r) => r.from === aiVictim.id || r.from === aiMeltdown.id).length, 0);
  assert.equal(rules.ensureAICount(w), 0);
});

test('SQLite yeniden başlatmada elenen AI kalıcı kalır ve yeniden tohumlanmaz; tam sıfırlama normal tohumlar', (t) => {
  const dir = mkdtempSync(pjoin(tmpdir(), 'ada-elim-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const db = openDb(dir);
  const w = mkWorld();
  const accId = db.addAccount('komutan', 'komutan', Buffer.alloc(1), Buffer.alloc(1), 1);
  const [human] = addHuman(w, accId, 'Komutan');
  rules.ensureAICount(w);

  const allAIs = [...w.nations.values()].filter((n) => isActiveAI(w, n));
  assert.equal(allAIs.length, AI_PER_PLAYER);

  // 1 AI'yi insan fethetsin, 1 AI'yi başka AI yok etsin, kalanları da insan temizlesin
  const conqueredAI = allAIs[0];
  const destroyedAI = allAIs[1];
  const killerAI = allAIs[2];

  destroyHQ(w, human, conqueredAI);
  destroyHQ(w, killerAI, destroyedAI);
  for (const rest of allAIs.slice(2)) destroyHQ(w, human, rest);

  assert.equal([...w.nations.values()].filter((n) => isActiveAI(w, n)).length, 0);
  assert.equal(w.eliminatedAIs.size, AI_PER_PLAYER);

  db.save(w, true);
  db.close();

  // Sunucu yeniden başlatma benzetimi
  const db2 = openDb(dir);
  const w2 = mkWorld();
  db2.load(w2);

  assert.equal(w2.eliminatedAIs.size, AI_PER_PLAYER, 'elenen AI kayıtları SQLite üzerinden korunmalı');
  for (const old of allAIs) {
    assert.equal(isEliminatedAI(w2, old.id), true, `AI #${old.id} yeniden yüklemede elenmiş kalmalı`);
    assert.equal(isActiveAI(w2, w2.nations.get(old.id)), false);
  }
  assert.equal(w2.nations.get(destroyedAI.id).eliminated, true);
  assert.equal(w2.nations.get(conqueredAI.id).owner, human.id);
  assert.equal(w2.nations.get(conqueredAI.id).isAI, false);

  // Yeniden başlatmada ensureAICount çağrılsa bile elenen AI'ler yerine yenisi gelmemeli!
  assert.equal(rules.ensureAICount(w2), 0, 'restart sonrası elenen AI yeniden üretilmemeli');
  assert.equal([...w2.nations.values()].filter((n) => isActiveAI(w2, n)).length, 0);

  // Tam yönetici sıfırlaması (fresh DB) ilk AI'leri normal şekilde tohumlamalı
  resetWorld(w2, [{ accountId: accId, name: 'Komutan', color: '#2f6fde', emblem: 1 }]);
  db2.wipe(w2, false);
  assert.equal(w2.eliminatedAIs.size, 0);
  assert.equal([...w2.nations.values()].filter((n) => isActiveAI(w2, n)).length, AI_PER_PLAYER, 'tam sıfırlama sonrası AI yeniden tohumlanmalı');
  db2.close();
});

test('eski SQLite şemasından geriye dönük göç (migration) ve özel dbPath desteği sorunsuz çalışır', (t) => {
  const dir = mkdtempSync(pjoin(tmpdir(), 'ada-mig-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const customPath = pjoin(dir, 'custom', 'legacy.db');

  // Eski şemayı (main_island_id, eliminated sütunları ve eliminated_ais tablosu olmadan) kur
  const raw = new DatabaseSync(pjoin(dir, 'ada.db'));
  raw.exec(`
    CREATE TABLE accounts(id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, name_key TEXT NOT NULL UNIQUE, salt BLOB NOT NULL, hash BLOB NOT NULL, created_at REAL NOT NULL, last_login REAL NOT NULL DEFAULT 0);
    CREATE TABLE sessions(token_hash TEXT PRIMARY KEY, account_id INTEGER NOT NULL REFERENCES accounts(id), created_at REAL NOT NULL, expires_at REAL NOT NULL);
    CREATE TABLE nations(id INTEGER PRIMARY KEY, account_id INTEGER UNIQUE REFERENCES accounts(id), slot INTEGER NOT NULL UNIQUE, name TEXT NOT NULL, is_ai INTEGER NOT NULL, score REAL NOT NULL, data TEXT NOT NULL);
    CREATE TABLE relations(k TEXT PRIMARY KEY, data TEXT NOT NULL);
    CREATE TABLE meta(k TEXT PRIMARY KEY, v TEXT NOT NULL);
  `);
  const legacyData = JSON.stringify({
    color: '#d8443c', emblem: 2, personality: 'savasci', x: 1500, z: 0, money: 1000, reputation: 50,
    cells: packCells(starterCells(1.73)), fillQueue: [],
    buildings: [{ id: 1, type: 'hq', cx: 15, cz: 15, rot: 0, level: 1, hp: 3000, maxHp: 3000, doneAt: 0 }],
    nextId: 2, units: {}, research: { land: 0, sea: 0, air: 0 }, weapons: ['rifle'], stocks: {}, bonds: [],
    shieldUntil: 0, power: { prod: 12, use: 0, ratio: 1 }, income: 60, intel: {}, stats: { kills: 0, deaths: 0, wins: 0, losses: 0 },
  });
  raw.prepare('INSERT INTO nations VALUES(?,?,?,?,?,?,?)').run(7, null, 1, 'Eski AI', 1, 100, legacyData);
  raw.close();

  // Yeni openDb eski veritabanını göç ettirmeli
  const db = openDb(dir);
  const w = mkWorld();
  db.load(w);
  const ai = w.nations.get(7);
  assert.ok(ai);
  assert.equal(ai.isAI, true);
  assert.equal(ai.mainIslandId, 7, 'eski AI ana adası otomatik doldurulmalı');
  db.close();

  // Özel dbPath 2. argüman desteği
  const dbCustom = openDb(dir, customPath);
  const wCustom = mkWorld();
  dbCustom.save(wCustom, true);
  dbCustom.close();
});

test('SQLite yüklemede owner>0 ve eliminated=1 bozuk kayıtları otomatik onarır, elenen AI kaydını korur', (t) => {
  const dir = mkdtempSync(pjoin(tmpdir(), 'ada-heal-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const db = openDb(dir);
  const w = mkWorld();
  const accId = db.addAccount('komutan', 'komutan', Buffer.alloc(1), Buffer.alloc(1), 1);
  addHuman(w, accId, 'Komutan');
  rules.ensureAICount(w);

  const ais = [...w.nations.values()].filter((n) => isActiveAI(w, n));
  const ai1 = ais[0];
  const ai2 = ais[1];
  destroyHQ(w, ai1, ai2);
  assert.equal(ai2.owner, ai1.id);
  assert.ok(!ai2.eliminated);
  db.save(w, true);

  // Eski/bozuk DB durumunu benzet: owner = ai1.id iken eliminated = 1 ve data içinde eliminated: true
  const row = db.raw.prepare('SELECT data FROM nations WHERE id=?').get(ai2.id);
  const corrupted = JSON.stringify({ ...JSON.parse(row.data), eliminated: true, eliminatedAt: 123 });
  db.raw.prepare('UPDATE nations SET eliminated=1, data=? WHERE id=?').run(corrupted, ai2.id);
  db.close();

  const db2 = openDb(dir);
  const w2 = mkWorld();
  db2.load(w2);
  const healed = w2.nations.get(ai2.id);
  assert.equal(healed.owner, ai1.id, 'sahibi korunmalı');
  assert.ok(!healed.eliminated, 'owner>0 kolonide eliminated otomatik temizlenmeli');
  assert.equal(w2.eliminatedAIs.has(ai2.id), true, 'eski AI2 kalıcı elenmiş listesinde kalmalı');
  assert.equal(isActiveAI(w2, healed), false);
  assert.equal(rules.ensureAICount(w2), 0, 'yeniden tohumlama olmamalı');
  db2.close();
});

test('raids.js oyun sınırları kaldırıldı (AI_RAIDS=null, FIELD=null)', () => {
  assert.equal(AI_RAIDS, null);
  assert.equal(FIELD, null);
  const w = mkWorld();
  const [human] = addHuman(w, 1, 'Komutan');
  rules.ensureAICount(w);
  const ai = [...w.nations.values()].find((n) => isActiveAI(w, n));
  ai.units = { rifleman: 50 };
  rel(w, ai, human, 'war');
  // Eskiden 3 ile sınırlıydı; artık 5 eşzamanlı filo gönderilebilir
  for (let i = 0; i < 5; i++) {
    const r = startRaid(w, ai, { to: human.id, units: { rifleman: 2 } });
    assert.equal(r.ok, true, `baskın #${i + 1}: ${r.err}`);
  }
  assert.equal(simOf(w).raids.filter((r) => r.from === ai.id).length, 5);
});
