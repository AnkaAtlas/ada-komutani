import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, relStatus, eliminateAI } from '../server/world.js';
import * as R from '../server/rules.js';
import {
  setRel, stepDiplomacy, resetDiplomacy, troopRequestsFor, createTroopRequest,
  setTroopRequestHandler, TROOP_REQ_LIFE, TROOP_REQ_COOLDOWN, TROOP_REQ_REJECT_COOLDOWN,
} from '../server/diplomacy.js';
import { initMarket } from '../server/market.js';
import { branchMul, addEnt } from '../server/sim/state.js';
import { hqOf } from '../shared/terrain.js';
import { UNITS, researchMul } from '../shared/config.js';

let acc = 100;
function makeWorld({ withSim = true } = {}) {
  const w = createWorld();
  w.newsLog = [];
  w.banners = [];
  w.simCalls = [];
  w.meUpdates = [];
  w.out.news = (t, k, ids) => w.newsLog.push({ t, k, ids });
  w.out.to = (id, m) => w.banners.push({ id, m });
  w.out.me = (n) => { if (n) w.meUpdates.push(n.id); };
  if (withSim) {
    w.simApi = {
      simAct: (_w, n, a, args) => {
        w.simCalls.push({ from: n.id, a, args });
        if (a === 'aid') {
          const to = _w.nations.get(args.to);
          for (const [u, c] of Object.entries(args.units)) {
            n.units[u] = Math.max(0, (n.units[u] || 0) - c);
            if (!n.units[u]) delete n.units[u];
            if (to) to.units[u] = (to.units[u] || 0) + c;
          }
          return { ok: true, data: { id: 777 } };
        }
        return { ok: true, data: { a, args } };
      },
      islandLost: () => {},
    };
  }
  initMarket(w);
  return w;
}

function addHuman(w, name) {
  const accountId = acc++;
  const n = R.createNation(w, { name, color: '#2f6fde', emblem: 1, isAI: false, accountId });
  n.shieldUntil = 0;
  w.sessions.set(accountId, { accountId, nationId: n.id, entId: 0, vehId: 0 });
  return n;
}

function addAI(w, name = 'Poyraz AI') {
  const n = R.createNation(w, { name, color: '#d9534f', emblem: 2, isAI: true, personality: 'savunmaci' });
  n.shieldUntil = 0;
  n.brain = { mood: {}, plan: null, dipAt: 0, nextAt: 0 };
  return n;
}

function ally(w, a, b) {
  setRel(w, a.id, b.id, { status: 'ally', since: w.time, warAt: 0, by: 0, offer: null });
}

test('oyuncu -> insan müttefik asker talebi: doğrulama, kabul, stok yetersizliği ve JSON güvenliği', () => {
  const w = makeWorld();
  const p1 = addHuman(w, 'Komutan A');
  const p2 = addHuman(w, 'Komutan B');
  p2.units = { rifleman: 5 };

  // Müttefik değilken reddedilir
  let r = R.act(w, p1, 'requestTroops', { to: p2.id, unit: 'rifleman', count: 3 });
  assert.equal(r.ok, false);
  assert.match(r.err, /müttefik/i);

  // Kendinden isteyemez
  r = R.act(w, p1, 'requestTroops', { to: p1.id, unit: 'rifleman', count: 3 });
  assert.equal(r.ok, false);

  ally(w, p1, p2);

  // Geçersiz birim ve miktarlar reddedilir
  assert.equal(R.act(w, p1, 'requestTroops', { to: p2.id, unit: 'cargo', count: 2 }).ok, false);
  assert.equal(R.act(w, p1, 'requestTroops', { to: p2.id, unit: 'rifleman', count: 0 }).ok, false);
  assert.equal(R.act(w, p1, 'requestTroops', { to: p2.id, unit: 'rifleman', count: -3 }).ok, false);
  assert.equal(R.act(w, p1, 'requestTroops', { to: p2.id, unit: 'rifleman', count: NaN }).ok, false);
  assert.equal(R.act(w, p1, 'requestTroops', { to: p2.id, unit: 'rifleman', count: Infinity }).ok, false);

  // 'soldier' takma adı 'rifleman' olarak kabul edilir
  r = R.act(w, p1, 'requestTroops', { to: p2.id, unit: 'soldier', count: 8, reason: 'Kuzey kıyısı' });
  assert.equal(r.ok, true, r.err);
  assert.equal(r.data.status, 'pending');
  assert.equal(r.data.request.unit, 'rifleman');
  assert.equal(r.data.request.count, 8);

  const view2 = troopRequestsFor(w, p2.id);
  const view1 = troopRequestsFor(w, p1.id);
  assert.equal(view2.incoming.length, 1);
  assert.equal(view1.outgoing.length, 1);

  // JSON serileştirme güvenli (Infinity/NaN yok)
  const serialized = JSON.stringify(view2);
  assert.ok(!serialized.includes('Infinity') && !serialized.includes('NaN'));
  const parsed = JSON.parse(serialized);
  assert.equal(parsed.incoming[0].id, r.data.request.id);
  assert.equal(parsed.incoming[0].from, p1.id);

  // Bekleme süresi dolmadan ikinci talep reddedilir
  assert.equal(R.act(w, p1, 'requestTroops', { to: p2.id, unit: 'rifleman', count: 2 }).ok, false);

  // Yetersiz stokta kabul hatası döner ve talep beklemeye devam eder
  const reqId = r.data.request.id;
  const low = R.act(w, p2, 'respondTroopRequest', { id: reqId, accept: true });
  assert.equal(low.ok, false);
  assert.match(low.err, /yeterli/i);
  assert.equal(troopRequestsFor(w, p2.id).incoming.length, 1);

  // Yeterli stokla kabul edilince birlikler sevk edilir ve itibar artar
  p2.units.rifleman = 10;
  const repBefore = p2.reputation;
  const accRes = R.act(w, p2, 'respondTroopRequest', { id: reqId, accept: true });
  assert.equal(accRes.ok, true, accRes.err);
  assert.equal(accRes.data.accepted, true);
  assert.equal(accRes.data.sent, 8);
  assert.equal(p2.units.rifleman, 2);
  assert.equal(p1.units.rifleman, 8);
  assert.equal(p2.reputation, repBefore + 1);
  assert.equal(troopRequestsFor(w, p2.id).incoming.length, 0);
  assert.equal(w.simCalls.at(-1).a, 'aid');
});

test('insan müttefik talebi reddettiğinde uzatılmış bekleme süresi uygulanır', () => {
  const w = makeWorld({ withSim: false });
  const p1 = addHuman(w, 'Komutan C');
  const p2 = addHuman(w, 'Komutan D');
  ally(w, p1, p2);

  const req = R.act(w, p1, 'requestTroops', { to: p2.id, unit: 'jeep', count: 2 });
  assert.equal(req.ok, true);
  const id = req.data.request.id;

  const rej = R.act(w, p2, 'respondTroopRequest', { id, accept: false });
  assert.equal(rej.ok, true);
  assert.equal(rej.data.accepted, false);
  assert.equal(troopRequestsFor(w, p2.id).incoming.length, 0);

  // Normal bekleme (45sn) yetmez, ret beklemesi (90sn) gerekir
  w.time += TROOP_REQ_COOLDOWN + 5;
  assert.equal(R.act(w, p1, 'requestTroops', { to: p2.id, unit: 'jeep', count: 1 }).ok, false);

  w.time += TROOP_REQ_REJECT_COOLDOWN;
  const again = R.act(w, p1, 'requestTroops', { to: p2.id, unit: 'jeep', count: 1 });
  assert.equal(again.ok, true);

  // simApi yokken doğrudan stok transferi çalışır
  p2.units.jeep = 3;
  const ok2 = R.act(w, p2, 'respondTroopRequest', { id: again.data.request.id, accept: true });
  assert.equal(ok2.ok, true);
  assert.equal(p2.units.jeep, 2);
  assert.equal(p1.units.jeep, 1);
});

test('oyuncu -> AI müttefik asker talebi: AI işleyici kabul/ret ve bekleme süresi', () => {
  const w = makeWorld();
  const p = addHuman(w, 'Oyuncu');
  const bot = addAI(w, 'Dost AI');
  ally(w, p, bot);

  let called = 0;
  w.aiApi = {
    onTroopRequest: (_w, aiN, fromN, unit, count) => {
      called++;
      assert.equal(aiN.id, bot.id);
      assert.equal(fromN.id, p.id);
      if (count <= 4) {
        return { accepted: true, sent: count, unit, message: `${aiN.name} ${count} ${UNITS[unit].name} yolladı.`, raidId: 42 };
      }
      return { accepted: false, sent: 0, unit, message: `${aiN.name} şu an destek veremiyor.` };
    },
  };

  const r1 = R.act(w, p, 'requestTroops', { to: bot.id, unit: 'tank', count: 3 });
  assert.equal(r1.ok, true, r1.err);
  assert.equal(r1.data.status, 'sent');
  assert.equal(r1.data.sent, 3);
  assert.equal(r1.data.raidId, 42);
  assert.equal(called, 1);
  assert.ok(w.newsLog.some((x) => x.t.includes(bot.name) && x.t.includes(p.name)));

  // Bekleme süresinde tekrar çağrılamaz
  const blocked = R.act(w, p, 'requestTroops', { to: bot.id, unit: 'tank', count: 2 });
  assert.equal(blocked.ok, false);
  assert.equal(called, 1);

  // Süre geçince ret durumu
  w.time += TROOP_REQ_COOLDOWN + 1;
  const r2 = R.act(w, p, 'requestTroops', { to: bot.id, unit: 'tank', count: 10 });
  assert.equal(r2.ok, true);
  assert.equal(r2.data.status, 'declined');
  assert.equal(r2.data.sent, 0);
  assert.equal(called, 2);

  // Global handler fallback da çalışır
  delete w.aiApi;
  const prevHandler = setTroopRequestHandler((_w, aiN, _fromN, unit, count) => ({ accepted: true, sent: count, unit, message: 'Fallback destek' }));
  try {
    w.time += TROOP_REQ_COOLDOWN + 1;
    const r3 = R.act(w, p, 'requestTroops', { to: bot.id, unit: 'rifleman', count: 2 });
    assert.equal(r3.ok, true);
    assert.equal(r3.data.status, 'sent');
    assert.equal(r3.data.sent, 2);
  } finally {
    setTroopRequestHandler(prevHandler);
  }
});

test('AI müttefik -> oyuncu asker talebi: talep oluşturma, kabulde mood artışı, rette düşüş', () => {
  const w = makeWorld();
  const p = addHuman(w, 'İnsan Komutan');
  const bot = addAI(w, 'Müttefik Bot');
  ally(w, p, bot);
  p.units = { tank: 4, rifleman: 10 };

  const results = [];
  w.aiApi = {
    onTroopRequestResult: (_w, fromN, toN, req, accepted) => results.push({ from: fromN.id, to: toN.id, id: req.id, accepted }),
  };

  // AI oyuncudan asker talep eder
  const r = R.act(w, bot, 'requestTroops', { to: p.id, unit: 'tank', count: 2, reason: 'Savaş desteği' });
  assert.equal(r.ok, true, r.err);
  assert.equal(r.data.status, 'pending');
  assert.equal(r.data.request.fromAI, true);

  const inc = troopRequestsFor(w, p.id).incoming;
  assert.equal(inc.length, 1);
  assert.equal(inc[0].from, bot.id);
  assert.equal(inc[0].reason, 'Savaş desteği');
  assert.ok(w.banners.some((b) => b.id === p.accountId && b.m.title === 'Asker talebi'));

  // Oyuncu kabul eder -> AI mood yükselir ve birlikler gider
  const mood0 = bot.brain.mood[p.id] || 0;
  const accRes = R.act(w, p, 'respondTroopRequest', { id: inc[0].id, accept: true });
  assert.equal(accRes.ok, true, accRes.err);
  assert.equal(p.units.tank, 2);
  assert.equal(bot.units.tank, 2);
  assert.ok(bot.brain.mood[p.id] > mood0);
  assert.deepEqual(results[0], { from: bot.id, to: p.id, id: inc[0].id, accepted: true });

  // Süre geçince yeni AI talebi reddedilir -> AI mood hafif düşer
  w.time += TROOP_REQ_COOLDOWN + 1;
  const r2 = createTroopRequest(w, bot, p, 'rifleman', 5, 'Cephe takviyesi');
  assert.equal(r2.ok, true);
  const mood1 = bot.brain.mood[p.id];
  const rejRes = R.act(w, p, 'respondTroopRequest', { id: r2.data.request.id, accept: false });
  assert.equal(rejRes.ok, true);
  assert.ok(bot.brain.mood[p.id] < mood1);
  assert.equal(results[1].accepted, false);
});

test('stepDiplomacy: süresi dolan, ittifakı bozulan veya elenen devletin asker talepleri temizlenir', () => {
  const w = makeWorld();
  const p1 = addHuman(w, 'Komutan E');
  const p2 = addHuman(w, 'Komutan F');
  const bot = addAI(w, 'Batan AI');
  ally(w, p1, p2);
  ally(w, p1, bot);

  // 1) Zaman aşımı
  const r1 = createTroopRequest(w, p1, p2, 'rifleman', 2);
  assert.equal(r1.ok, true);
  assert.equal(troopRequestsFor(w, p2.id).incoming.length, 1);
  w.time += TROOP_REQ_LIFE + 1;
  stepDiplomacy(w);
  assert.equal(troopRequestsFor(w, p2.id).incoming.length, 0);

  // 2) İttifak bozulması
  const r2 = createTroopRequest(w, p1, p2, 'rifleman', 2);
  assert.equal(r2.ok, true);
  R.act(w, p1, 'breakAlly', { to: p2.id });
  stepDiplomacy(w);
  assert.equal(troopRequestsFor(w, p2.id).incoming.length, 0);

  // 3) AI elenmesi
  const r3 = createTroopRequest(w, bot, p1, 'rifleman', 3);
  assert.equal(r3.ok, true);
  assert.equal(troopRequestsFor(w, p1.id).incoming.length, 1);
  eliminateAI(w, bot, p2, { conquered: false });
  stepDiplomacy(w);
  assert.equal(troopRequestsFor(w, p1.id).incoming.length, 0);

  // 4) resetDiplomacy temizliği
  ally(w, p1, p2);
  w.time += TROOP_REQ_COOLDOWN + 1;
  assert.equal(createTroopRequest(w, p1, p2, 'rifleman', 1).ok, true);
  resetDiplomacy(w);
  assert.equal(troopRequestsFor(w, p2.id).incoming.length, 0);
});

test('ele geçirilmiş adalara saldırı kuralları: kendi kolonine saldırı engeli, düşman kolonisi fethi ve araştırma mirası', () => {
  const w = makeWorld();
  const owner = addHuman(w, 'Sahip');
  const attacker = addHuman(w, 'Saldırgan');
  const bot = addAI(w, 'Eski AI');
  const dead = addAI(w, 'Yok Edilen');
  eliminateAI(w, dead, owner, { conquered: false });

  owner.research.land = 3;
  owner.units = { rifleman: 5 };
  attacker.units = { rifleman: 5 };

  // Sahip, bot adasını ele geçirir -> bot artık owner'ın kolonisi olur
  R.conquer(w, owner, bot, hqOf(bot));
  assert.equal(bot.owner, owner.id);
  assert.equal(bot.eliminated, false);
  assert.equal(relStatus(w, owner.id, bot.id), 'self');

  // Koloni savunması ve garnizonu sahibinin araştırma çarpanını miras alır
  assert.equal(branchMul(w, bot.id, 'land'), researchMul(3));
  const garr = addEnt(w, 'rifleman', bot.id, bot.x, 3, bot.z, 0);
  assert.equal(garr.maxHp, Math.round(UNITS.rifleman.hp * researchMul(3)));

  // Kendi kolonine raid atılamaz, ama aid (garnizon gönderimi) serbesttir
  const selfRaid = R.act(w, owner, 'raid', { to: bot.id, units: { rifleman: 2 } });
  assert.equal(selfRaid.ok, false);
  assert.match(selfRaid.err, /Kendi adana/i);

  const selfAid = R.act(w, owner, 'aid', { to: bot.id, units: { rifleman: 2 } });
  assert.equal(selfAid.ok, true, selfAid.err);

  // Yok edilmiş adaya saldırı engellenir
  const deadRaid = R.act(w, attacker, 'raid', { to: dead.id, units: { rifleman: 2 } });
  assert.equal(deadRaid.ok, false);
  assert.match(deadRaid.err, /yok edilmiş/i);

  // Saldırgan, düşman kolonisine doğrudan raid gönderebilir
  setRel(w, attacker.id, owner.id, { status: 'war', since: w.time, warAt: w.time, by: attacker.id, offer: null });
  bot.shieldUntil = 0;
  const colRaid = R.act(w, attacker, 'raid', { to: bot.id, units: { rifleman: 2 } });
  assert.equal(colRaid.ok, true, colRaid.err);
  assert.equal(w.simCalls.at(-1).a, 'raid');
  assert.equal(w.simCalls.at(-1).args.to, bot.id);

  // Düşman kolonisinin karargâhı yıkılınca ada saldırgana geçer ve vali kasası ganimet olur
  bot.gov = { purse: 1000, enabled: true };
  const moneyBefore = attacker.money;
  R.buildingDestroyed(w, bot, hqOf(bot), attacker.id);
  assert.equal(bot.owner, attacker.id);
  assert.equal(bot.gov, undefined);
  assert.equal(attacker.money, moneyBefore + 1000);
  assert.ok(w.newsLog.some((x) => x.t.includes(attacker.name) && x.t.includes(owner.name)));
});

test('AI tarafından ele geçirilen ada yok edilmiş sayılmaz: oyuncu savaş açıp saldırabilir ve fethedebilir', () => {
  const w = makeWorld();
  const human = addHuman(w, 'Komutan');
  const ai1 = addAI(w, 'Galip AI');
  const ai2 = addAI(w, 'Yenilen AI');
  human.units = { rifleman: 6 };

  // AI-1, AI-2'nin karargâhını yıkar -> AI-2 kalıcı elenir, ada AI-1'in aktif kolonisi olur
  R.buildingDestroyed(w, ai2, hqOf(ai2), ai1.id);
  assert.equal(w.eliminatedAIs.has(ai2.id), true, 'yenilen AI kalıcı elenmiş sayılmalı');
  assert.equal(ai2.owner, ai1.id, 'ada galip AI yönetiminde olmalı');
  assert.equal(ai2.isAI, false);
  assert.equal(ai2.eliminated, false, 'ele geçirilen ada yok edilmiş sayılmamalı');
  assert.equal(ai2.shieldUntil, 0, 'AI kolonisi hemen saldırılabilir olmalı');
  assert.ok(hqOf(ai2) && hqOf(ai2).hp > 0);

  // Oyuncu doğrudan AI-1'in aldığı adaya savaş ilan edebilir -> savaş AI-1 ile açılır
  const warRes = R.act(w, human, 'war', { to: ai2.id });
  assert.equal(warRes.ok, true, warRes.err);
  assert.equal(relStatus(w, human.id, ai1.id), 'war');
  assert.equal(relStatus(w, human.id, ai2.id), 'war');

  // Oyuncu AI-1'in aldığı adaya baskın gönderebilir
  const raidRes = R.act(w, human, 'raid', { to: ai2.id, units: { rifleman: 4 } });
  assert.equal(raidRes.ok, true, raidRes.err);
  assert.equal(w.simCalls.at(-1).a, 'raid');
  assert.equal(w.simCalls.at(-1).args.to, ai2.id);

  // Oyuncu AI-1'in kolonisinin karargâhını yıkınca ada oyuncuya geçer
  R.buildingDestroyed(w, ai2, hqOf(ai2), human.id);
  assert.equal(ai2.owner, human.id);
  assert.equal(ai2.eliminated, false);
});

