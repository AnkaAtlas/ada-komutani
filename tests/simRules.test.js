// Gerçek rules.js + strateji AI'ı + gerçek sim.js birlikte
import test from 'node:test';
import assert from 'node:assert/strict';
import * as sim from '../server/sim/sim.js';
import * as rules from '../server/rules.js';
import { stepNationAI } from '../server/ai/nationAI.js';
import { initMarket } from '../server/market.js';
import { atWar, relation } from '../server/world.js';
import { mkWorld, mkSession, rel, DT } from './simKit.test.js';

test('gerçek kurallarla: ödül, baskınla yenilgi, 10 dakika istisnasız yaşam', () => {
  const w = mkWorld(); w.simApi = sim; w.market = { prices: {}, history: {} }; initMarket(w); const a = rules.createNation(w, { name: 'Test Devleti', color: '#2f6fde', emblem: 1, accountId: 1 }); a.score = 5000; rules.ensureAICount(w); assert.equal(w.nations.size, 6);
  const s = mkSession(w, a); sim.joinPlayer(w, s); const step = () => { w.time += DT; w.tick++; sim.stepSim(w, DT); rules.stepRules(w, DT); stepNationAI(w, DT); if (w.tick % 2) sim.buildSnapshot(w, s); w.log.length = 0; if (s.msgs.length > 5000) s.msgs.length = 0; };
  const foe = [...w.nations.values()].find((n) => n.isAI); a.shieldUntil = foe.shieldUntil = 0; a.units = { rifleman: 10, tank: 6, bomber: 3, destroyer: 2 }; foe.money = 4000; rel(w, a, foe, 'war'); const m0 = a.money, r = rules.act(w, a, 'raid', { to: foe.id, units: { ...a.units } }, s); assert.equal(r.ok, true, r.err); assert.equal(rules.act(w, a, 'raid', { to: foe.id, units: { tank: 1 } }, s).ok, false);
  let fell = false; for (let i = 0; i < 600 / DT; i++) { step(); if (!fell && foe.stats.losses > 0) { fell = true; assert.ok(a.money > m0, 'ganimet'); assert.ok(!atWar(w, a.id, foe.id)); assert.ok(foe.shieldUntil > w.time); } }
  assert.ok(fell, `karargâh düşmedi: ${JSON.stringify(foe.buildings.map((b) => [b.type, b.hp]))} ${relation(w, a.id, foe.id).status}`); for (const n of w.nations.values()) { assert.ok(Number.isFinite(n.money + n.score) && n.money >= 0); for (const t in n.units) assert.ok(Number.isInteger(n.units[t]) && n.units[t] >= 0); for (const b of n.buildings) assert.ok(b.hp > 0 && b.hp <= b.maxHp); }
  assert.equal(rules.act(w, a, 'exit', {}, s).ok, false); assert.equal(rules.act(w, a, 'deploy', { where: 'home' }, s).ok, true); sim.leavePlayer(w, s); w.sessions.delete(1); assert.equal([...w.ents.values()].filter((e) => e.pid).length, 0);
});
