// Başkalarının ele geçirdiği adalara saldırı + AI müttefik asker talepleri (çift yönlü) testleri.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as rules from '../server/rules.js';
import * as sim from '../server/sim/sim.js';
import { damageBuilding, hurt, explode } from '../server/sim/damage.js';
import { startRaid } from '../server/sim/raids.js';
import { simOf, addEnt } from '../server/sim/state.js';
import { stepNationAI, handleTroopRequest, maybeRequestAllyTroops } from '../server/ai/nationAI.js';
import { createWorld, canDamage, relStatus, islandsOf, isEliminatedAI, isActiveAI, rootOf } from '../server/world.js';
import { initMarket } from '../server/market.js';
import { troopRequestsFor } from '../server/diplomacy.js';
import { hqOf } from '../shared/terrain.js';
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
  const n = rules.createNation(w, { name, accountId: id, color: '#2f6fde', emblem: id % 12 });
  n.shieldUntil = 0;
  const s = mkSession(w, n);
  sim.joinPlayer(w, s);
  return [n, s];
};

const destroyHQ = (w, attacker, target) => {
  target.shieldUntil = 0;
  rel(w, attacker, rootOf(w, target), 'war');
  const hq = hqOf(target);
  assert.ok(hq, 'karargâh bulunmalı');
  assert.ok(damageBuilding(w, target, hq, 1e9, attacker.id, {
    owner: 0, pid: attacker.accountId || 0, nationId: attacker.id, wid: 'tank_cannon',
  }) > 0);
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

test('başkasının ele geçirdiği koloniye baskın ve doğrudan saldırı yapılabilir, koloni el değiştirir', () => {
  const w = mkWorld();
  const [a, sa] = addHuman(w, 1, 'Fatih');
  const [b] = addHuman(w, 2, 'Savunan');
  rules.ensureAICount(w);

  // B bir AI ana adasını fetheder -> AI kalıcı elenir, ada B'nin kolonisi olur
  const ai = [...w.nations.values()].find((x) => isActiveAI(w, x));
  const aiId = ai.id;
  destroyHQ(w, b, ai);
  assert.equal(ai.owner, b.id);
  assert.equal(ai.isAI, false);
  assert.equal(isEliminatedAI(w, aiId), true);
  assert.equal(islandsOf(w, b).length, 2);

  // Kendi kolonisine saldıramaz
  b.units = { rifleman: 10, tank: 4 };
  ai.shieldUntil = 0;
  assert.equal(canDamage(w, b.id, ai.id, ai.x, ai.z, true), false);
  assert.equal(damageBuilding(w, ai, hqOf(ai), 500, b.id), 0);
  const ownRaid = startRaid(w, b, { to: ai.id, units: { rifleman: 4 } });
  assert.equal(ownRaid.ok, false);
  assert.match(ownRaid.err, /Kendi adana/);
  const ownActRaid = rules.act(w, b, 'raid', { to: ai.id, units: { rifleman: 4 } });
  assert.equal(ownActRaid.ok, false);

  // Kendi koloni garnizonu dost ateşiyle hasar almaz
  const ownGarr = addEnt(w, 'rifleman', ai.id, ai.x + 5, 2.2, ai.z + 5, 0, { role: 'garrison' });
  assert.equal(hurt(w, ownGarr, 50, { owner: 0, pid: b.accountId, nationId: b.id, wid: 'rifle' }), 0);
  explode(w, ai.x + 5, 2.2, ai.z + 5, { owner: 0, pid: b.accountId, nationId: b.id, wid: 'tank_cannon', mul: 1 }, null, null, 'shell');
  assert.equal(ownGarr.hp, ownGarr.maxHp);

  // A, B ile savaşa girer ve B'nin kolonisini hem doğrudan hem baskınla hedef alabilir
  rel(w, a, b, 'war');
  assert.equal(relStatus(w, a.id, ai.id), 'war');
  assert.equal(canDamage(w, a.id, ai.id, ai.x, ai.z, true), true);

  // Doğrudan birim hasarı ve bina hasarı
  assert.ok(hurt(w, ownGarr, 40, { owner: 0, pid: a.accountId, nationId: a.id, wid: 'rifle' }) > 0);
  const hp0 = hqOf(ai).hp;
  assert.ok(damageBuilding(w, ai, hqOf(ai), 200, a.id, { owner: 0, pid: a.accountId, nationId: a.id, wid: 'tank_cannon' }) > 0);
  assert.ok(hqOf(ai).hp < hp0);

  // Baskınla koloni fethi
  ai.buildings = [hqOf(ai)];
  hqOf(ai).hp = 150;
  ai.units = {};
  a.units = { bomber: 6, tank: 6 };
  const r = rules.act(w, a, 'raid', { to: ai.id, units: { bomber: 6, tank: 6 } }, sa);
  assert.equal(r.ok, true, r.err);
  for (let i = 0; i < 400 && ai.owner !== a.id; i++) stepAll(w, 1, 0.2);

  assert.equal(ai.owner, a.id, 'koloni baskınla A yönetimine geçmeli');
  assert.equal(islandsOf(w, a).length, 2);
  assert.equal(islandsOf(w, b).length, 1);
  // Kalıcı AI elemesi bozulmamış olmalı
  assert.equal(ai.isAI, false);
  assert.equal(isEliminatedAI(w, aiId), true);
  assert.equal([...w.nations.values()].filter((x) => isActiveAI(w, x)).length, 2 * AI_PER_PLAYER - 1);
  assert.equal(rules.ensureAICount(w), 0);
});

test('oyuncu AI müttefikten asker talep eder: tam gönderim, kısmi gönderim ve ret durumları', () => {
  const w = mkWorld();
  const [human, sh] = addHuman(w, 1, 'Komutan');
  rules.ensureAICount(w);
  const ai = [...w.nations.values()].find((x) => isActiveAI(w, x));

  // Müttefik değilken talep reddedilir
  assert.equal(rules.act(w, human, 'requestTroops', { to: ai.id, unit: 'rifleman', count: 5 }, sh).ok, false);

  // İttifak kur
  rel(w, human, ai, 'ally');

  // 1) AI bol stokla tam gönderim yapar
  ai.units = { rifleman: 20, tank: 6 };
  const resFull = rules.act(w, human, 'requestTroops', { to: ai.id, unit: 'rifleman', count: 5 }, sh);
  assert.equal(resFull.ok, true, resFull.err);
  assert.equal(resFull.data.accepted, true);
  assert.equal(resFull.data.sent, 5);
  assert.equal(ai.units.rifleman, 15, 'AI stoğundan düşülüp yardım filosu çıkmalı');
  assert.equal(simOf(w).raids.filter((r) => r.from === ai.id && r.kind === 'aid').length, 1);

  // 2) AI saldırı altındayken rezerv tutar (kısmi gönderim)
  w.time += 120;
  (w.raidedAt ||= new Map()).set(ai.id, w.time - 10);
  ai.units = { tank: 10 };
  const resPartial = rules.act(w, human, 'requestTroops', { to: ai.id, unit: 'tank', count: 8 }, sh);
  assert.equal(resPartial.ok, true, resPartial.err);
  assert.equal(resPartial.data.accepted, true);
  assert.ok(resPartial.data.sent > 0 && resPartial.data.sent < 8, `kısmi gönderim beklendi, gelen: ${resPartial.data.sent}`);

  // 3) AI stokta hiç birlik yoksa kibarca reddeder
  w.time += 120;
  ai.units = {};
  const resEmpty = handleTroopRequest(w, ai, human, 'fighter', 2, '');
  assert.equal(resEmpty.accepted, false);
  assert.equal(resEmpty.sent, 0);
  assert.ok(resEmpty.message.length > 0);
});

test('AI müttefik çevrimiçi oyuncudan proaktif asker talep eder; kabul/ret ve eleme temizliği çalışır', () => {
  const w = mkWorld();
  const [human, sh] = addHuman(w, 1, 'Komutan');
  rules.ensureAICount(w);
  const ais = [...w.nations.values()].filter((x) => isActiveAI(w, x));
  const aiAlly = ais[0];
  const aiEnemy = ais[1];

  rel(w, human, aiAlly, 'ally');
  rel(w, aiAlly, aiEnemy, 'war');
  aiAlly.units = { rifleman: 2 }; // savaşta + az birlik -> talep tetiklenir
  human.units = { rifleman: 20, jeep: 4, tank: 4 };

  const asked = maybeRequestAllyTroops(w, aiAlly, null);
  assert.ok(asked?.ok, 'AI müttefik oyuncudan asker talep etmeli');

  const pending = troopRequestsFor(w, human.id).incoming;
  assert.equal(pending.length, 1);
  assert.equal(pending[0].from, aiAlly.id);
  assert.equal(pending[0].fromAI, true);
  assert.ok(pending[0].reason.length > 0);

  // Oyuncu talebi kabul eder -> stoktan düşer ve yardım filosu AI'ye gider
  const req = pending[0];
  const before = human.units[req.unit];
  const ans = rules.act(w, human, 'respondTroopRequest', { id: req.id, accept: true }, sh);
  assert.equal(ans.ok, true, ans.err);
  assert.equal(human.units[req.unit], before - req.count);
  assert.equal(troopRequestsFor(w, human.id).incoming.length, 0);
  assert.equal(simOf(w).raids.filter((r) => r.from === human.id && r.to === aiAlly.id && r.kind === 'aid').length, 1);

  // Oyuncu yeni bir talebi reddedebilir -> stok değişmez ve talep kapanır
  w.time += 250;
  const askedReject = maybeRequestAllyTroops(w, aiAlly, null, { force: true });
  assert.ok(askedReject?.ok);
  const reqReject = troopRequestsFor(w, human.id).incoming[0];
  assert.ok(reqReject);
  const stockBeforeRej = human.units[reqReject.unit];
  const rej = rules.act(w, human, 'respondTroopRequest', { id: reqReject.id, accept: false }, sh);
  assert.equal(rej.ok, true, rej.err);
  assert.equal(human.units[reqReject.unit], stockBeforeRej, 'reddedilen talepte stok düşmemeli');
  assert.equal(troopRequestsFor(w, human.id).incoming.length, 0);

  // Yeni talep açılıp AI yok edildiğinde bekleyen talep otomatik temizlenmeli
  w.time += 250;
  const asked2 = maybeRequestAllyTroops(w, aiAlly, null, { force: true });
  assert.ok(asked2?.ok);
  assert.equal(troopRequestsFor(w, human.id).incoming.length, 1);

  destroyHQ(w, aiEnemy, aiAlly);
  assert.equal(isEliminatedAI(w, aiAlly.id), true);
  assert.equal(troopRequestsFor(w, human.id).incoming.length, 0, 'elenen AI talepleri temizlenmeli');
});

test('AI-1, AI-2 ana adasını aldığında ada etkin koloni olur; insan doğrudan o adaya savaş açıp fethedebilir', () => {
  const w = mkWorld();
  const [human, sh] = addHuman(w, 1, 'Fatih');
  rules.ensureAICount(w);

  const ais = [...w.nations.values()].filter((x) => isActiveAI(w, x));
  const ai1 = ais[0];
  const ai2 = ais[1];
  ai1.shieldUntil = 0;

  // AI-1, AI-2'nin ana adasını fetheder
  destroyHQ(w, ai1, ai2);
  assert.equal(ai2.owner, ai1.id, 'AI-2 adası AI-1 kolonisi olmalı');
  assert.ok(!ai2.eliminated, 'AI-1 tarafından alınan ada yok edilmiş ada olmamalı');
  assert.equal(ai2.isAI, false);
  assert.equal(isEliminatedAI(w, ai2.id), true, 'AI-2 kalıcı elenmeli');
  assert.equal(rules.ensureAICount(w), 0, 'AI-2 yerine yenisi gelmemeli');

  // İnsan, doğrudan AI-1'in aldığı AI-2 kolonisini hedefleyerek savaş ilan edebilir
  const warRes = rules.act(w, human, 'war', { to: ai2.id }, sh);
  assert.equal(warRes.ok, true, warRes.err);
  assert.equal(relStatus(w, human.id, ai1.id), 'war');
  assert.equal(relStatus(w, human.id, ai2.id), 'war');

  // Hazırlık süresi bitince insan o koloniye baskın atıp fethedebilir
  w.time = warRes.data.warAt + 5;
  assert.equal(canDamage(w, human.id, ai2.id, ai2.x, ai2.z, true), true);
  ai2.buildings = [hqOf(ai2)];
  hqOf(ai2).hp = 120;
  ai2.units = {};
  human.units = { bomber: 6, tank: 6 };
  const raidRes = rules.act(w, human, 'raid', { to: ai2.id, units: { bomber: 6, tank: 6 } }, sh);
  assert.equal(raidRes.ok, true, raidRes.err);

  for (let i = 0; i < 400 && ai2.owner !== human.id; i++) stepAll(w, 1, 0.2);
  assert.equal(ai2.owner, human.id, 'insan AI-1 kolonisini fethedebilmeli');
  assert.ok(!ai2.eliminated);
  assert.equal(isEliminatedAI(w, ai2.id), true);
});
