import test from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../server/rules.js';
import * as sim from '../server/sim/sim.js';
import { createWorld } from '../server/world.js';
import { initMarket } from '../server/market.js';
import { progress, ensureMissions } from '../server/missions.js';
import { hurt } from '../server/sim/damage.js';
import { TRADE } from '../shared/config.js';
import { mkSession, dummy } from './simKit.test.js';

const setup = () => { const w = createWorld(); w.time = 1e5; w.simApi = sim; initMarket(w); const a = R.createNation(w, { name: 'Bir', accountId: 1 }), b = R.createNation(w, { name: 'İki', isAI: true, personality: 'tuccar' }), s = mkSession(w, a); sim.joinPlayer(w, s); return { w, a, b, s, act: (o, x) => R.act(w, a, o, x, s) }; };
test('görevler: üç farklı görev, bitince ödül ve yenisi, değiştirme', () => {
  const { w, a, act } = setup(); ensureMissions(w, a); assert.equal(new Set(a.missions.map((m) => m.k)).size, 3); a.missions[0] = { k: 'kill', n: 2, have: 0, pay: 100 }; a.missions[1] = { k: 'crate', n: 1, have: 0, pay: 10 }; a.missions[2] = { k: 'fill', n: 9, have: 0, pay: 10 }; const m0 = a.money; progress(w, a, 'kill'); assert.equal(a.money, m0); progress(w, a, 'kill'); assert.equal(a.money, m0 + 100); assert.equal(a.missions.length, 3); assert.ok(!a.missions.some((m) => m.k === 'kill'));
  progress(w, a, 'vehicle', 0); assert.ok(act('skipMission', { i: 0 }).ok); assert.ok(act('skipMission', { i: 0 }).ok, 'bekleme sınırı yok'); assert.equal(act('skipMission', { i: 9 }).ok, false); assert.equal(a.missions.length, 3);
});
test('oyuncunun vuruşu görevi ilerletir', () => { const { w, a, b, s } = setup(); a.missions = [{ k: 'kill', n: 5, have: 0, pay: 10 }, { k: 'crate', n: 1, have: 0, pay: 1 }, { k: 'fill', n: 1, have: 0, pay: 1 }]; const v = dummy(w, 'rifleman', b, 5, 5, 5); hurt(w, v, 1e5, { owner: s.entId, pid: 1, nationId: a.id, wid: 'rifle' }); assert.equal(a.missions[0].have, 1); });
test('ticaret: sınırsız sefer/yük, kâr, korsan, düşmanla olmaz', (t) => {
  const { w, a, b, act } = setup(); a.money = 5000; let dice = 0.9; t.mock.method(Math, 'random', () => dice); for (const x of [{ to: b.id, amount: 0 }, { to: b.id, amount: -5 }, { to: a.id, amount: 500 }, { to: 99, amount: 500 }, { to: b.id, amount: 1.5 }]) assert.equal(act('trade', x).ok, false);
  assert.ok(act('trade', { to: b.id, amount: 1500 }).ok); assert.equal(a.money, 3500); assert.ok(act('trade', { to: b.id, amount: 1000 }).ok); assert.ok(act('trade', { to: b.id, amount: 1000 }).ok, 'eşzamanlı sefer sınırı yok'); const rate = a.trades[0].rate, inc = () => { const m = a.money; w.time += 400; R.stepRules(w, 0.5); return a.money - m; }; a.missions = [{ k: 'kill', n: 99, have: 0, pay: 1 }, { k: 'crate', n: 9, have: 0, pay: 1 }, { k: 'fill', n: 9, have: 0, pay: 1 }]; const g = inc(); assert.ok(Math.abs(g - 3500 * (1 + rate)) < 3, String(g)); assert.equal(a.trades.length, 0);
  act('trade', { to: b.id, amount: 1000 }); dice = 0.001; const l = inc(); assert.ok(Math.abs(l - 1000 * (1 - TRADE.loss)) < 3, String(l)); act('enemy', { to: b.id }); assert.match(act('trade', { to: b.id, amount: 500 }).err, /Düşman/);
});
