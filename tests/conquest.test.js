// Fetih: karargâhı yıkan oyuncu adanın sahibi olur
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join as pjoin } from 'node:path';
import * as rules from '../server/rules.js';
import * as sim from '../server/sim/sim.js';
import { damageBuilding } from '../server/sim/damage.js';
import { simOf } from '../server/sim/state.js';
import { createWorld, relStatus, atWar, canDamage, isShielded, islandsOf, isEliminatedAI } from '../server/world.js';
import { initMarket } from '../server/market.js';
import { openDb } from '../server/db.js';
import { findPlace } from '../server/ai/nationAI.js';
import { hqOf, countLand, inTerritory, canPlace } from '../shared/terrain.js';
import { AI_PER_PLAYER, COLONY_MAX, BUILDINGS } from '../shared/config.js';
import { mkSession, rel } from './simKit.test.js';

const world = () => { const w = createWorld(); w.time = 1e5; w.simApi = sim; w.log = []; w.out.news = (t) => w.log.push(t); w.now = []; w.out.nationNow = (n) => w.now.push(n.id); initMarket(w); return w; };
const human = (w, id, name) => { const n = rules.createNation(w, { name, accountId: id, color: '#2f6fde', emblem: 3 }); n.shieldUntil = 0; const s = mkSession(w, n); sim.joinPlayer(w, s); return [n, s]; };
const fell = (w, by, n) => { n.shieldUntil = 0; rel(w, by, w.nations.get(n.owner) || n, 'war'); assert.ok(damageBuilding(w, n, hqOf(n), 1e9, by.id, { owner: 0, pid: by.accountId || 0, nationId: by.id, wid: 'tank_cannon' }) > 0, 'karargâh vurulamadı'); };
const step = (w, sec) => { for (let i = 0; i < sec / 0.05; i++) { w.time += 0.05; w.tick++; sim.stepSim(w, 0.05); rules.stepRules(w, 0.05); } };

test('yapay zekâ devletinin adası alınır, geliri ve yönetimi sahibine geçer, AI kalıcı elenir', () => {
  const w = world(), [a, s] = human(w, 1, 'Fatih'); rules.ensureAICount(w); const n = [...w.nations.values()].find((x) => x.isAI && x.buildings.length > 1), kinds = n.buildings.length, land = countLand(n.cells); n.money = 4000; n.units = { rifleman: 9 }; const m0 = a.money; fell(w, a, n);
  assert.equal(n.owner, a.id); assert.equal(n.isAI, false); assert.equal(n.color, a.color); assert.equal(n.buildings.length, kinds, 'binalar kalır'); assert.equal(countLand(n.cells), land); assert.deepEqual(n.units, {}); assert.ok(a.money >= m0 + 1000); assert.ok(hqOf(n).hp > 0); assert.ok(isShielded(w, n)); assert.equal(a.stats.wins, 1);
  assert.equal(relStatus(w, a.id, n.id), 'self'); assert.equal(atWar(w, a.id, n.id), false); assert.equal(canDamage(w, a.id, n.id, n.x, n.z, true), false); assert.ok(![...w.relations.keys()].some((k) => k.split(':').includes(String(n.id))));
  assert.equal(isEliminatedAI(w, n.id), true, 'elenen yapay zekâ kalıcı olarak kaydedilir');
  assert.equal([...w.nations.values()].filter((x) => x.isAI).length, AI_PER_PLAYER - 1, 'yerine yeni yapay zekâ gelmez');
  assert.equal(rules.ensureAICount(w), 0, 'ensureAICount elenen AI yerine yenisini üretmez');
  // gelir
  for (const b of n.buildings) b.doneAt = 0; rules.economy(w, n); a.income = 0; const inc = n.income; assert.ok(inc > 0); const m1 = a.money; for (let i = 0; i < 120; i++) { w.time += 0.5; rules.stepRules(w, 0.5); } assert.ok(a.money - m1 >= inc * 0.9, `${a.money - m1} < ${inc}`); assert.equal(n.money, 0);
  // uzaktan inşaat ana kasadan
  a.money = 50000; const act = (o, x) => rules.act(w, a, o, x, s); const at = findPlace(n, 'oil'); if (BUILDINGS.oil.max != null && n.buildings.filter((b) => b.type === 'oil').length >= BUILDINGS.oil.max) n.buildings.splice(n.buildings.findIndex((b) => b.type === 'oil'), 1); const p = at || findPlace(n, 'oil'), r = act('build', { type: 'oil', ...p, on: n.id }); assert.ok(r.ok, r.err); assert.equal(Math.round(50000 - a.money), BUILDINGS.oil.cost); assert.equal(n.money, 0); assert.ok(act('upgrade', { bid: hqOf(n).id, on: n.id }).ok || hqOf(n).level === 5);
  assert.equal(act('build', { type: 'oil', cx: 1, cz: 1, rot: 0, on: 999 }).ok, false); assert.equal(act('buyUnit', { type: 'rifleman', count: 1, on: n.id }).ok, false); const other = [...w.nations.values()].find((x) => x.isAI); assert.match(act('sell', { bid: 1, on: other.id }).err, /senin değil/); a.money = 10; assert.match(act('fill', { cells: [0], on: n.id }).err || '', /./);
  // adaya gitme
  assert.ok(act('deploy', { where: 'ally', to: n.id }).ok); const e = w.ents.get(s.entId); assert.ok(inTerritory(n, e.x, e.z)); step(w, 2); assert.equal(e.hp, e.maxHp, 'kendi taretleri vurmaz');
});
test('baskınla fetih: birlikler döner, benzetim sürer', () => {
  const w = world(), [a] = human(w, 1, 'Akıncı'); rules.ensureAICount(w); const n = [...w.nations.values()].find((x) => x.isAI); n.shieldUntil = 0; n.buildings = [hqOf(n)]; n.units = {}; hqOf(n).hp = 200; a.units = { bomber: 6, tank: 6 }; rel(w, a, n, 'war'); const r = rules.act(w, a, 'raid', { to: n.id, units: { bomber: 6, tank: 6 } }, w.sessions.get(1)); assert.ok(r.ok, r.err);
  for (let i = 0; i < 500 && n.owner !== a.id; i++) step(w, 1); assert.equal(n.owner, a.id); step(w, 300); assert.equal(simOf(w).raids.length, 0); assert.ok(a.units.bomber + a.units.tank > 0, 'sağ kalan birlik döner');
});
test('oyuncu adasını kaybedince parası ve birlikleriyle yeni adaya geçer; kayıttan aynen döner', (t) => {
  const w = world(), [a] = human(w, 1, 'Galip'), [b, sb] = human(w, 2, 'Mağlup'); b.money = 1000; b.units = { rifleman: 5 }; const slot = b.slot, oldX = b.x, B = b.buildings; fell(w, a, b); const c = islandsOf(w, a)[1];
  assert.ok(c); assert.notEqual(c.id, b.id); assert.equal(c.slot, slot); assert.equal(c.x, oldX); assert.equal(c.buildings, B); assert.equal(c.accountId, null); assert.notEqual(b.slot, slot); assert.equal(b.accountId, 2); assert.equal(b.buildings.length, 1); assert.equal(b.money, 750); assert.deepEqual(b.units, { rifleman: 5 }); assert.ok(isShielded(w, b)); assert.equal(relStatus(w, a.id, b.id), 'peace'); assert.deepEqual(w.now, [b.id, c.id], 'önce kaybeden yayınlanır'); assert.equal(w.slots.get(slot), c.id); assert.equal(w.slots.get(b.slot), b.id);
  const e = w.ents.get(sb.entId); assert.ok(e); step(w, 1);
  const dir = mkdtempSync(pjoin(tmpdir(), 'ada-')); t.after(() => rmSync(dir, { recursive: true, force: true })); const db = openDb(dir); db.addAccount('g', 'g', Buffer.alloc(1), Buffer.alloc(1), 1); db.addAccount('m', 'm', Buffer.alloc(1), Buffer.alloc(1), 1);
  // fetihten önceki durum kayıtlıyken yazılır: eski yuva çakışmamalı
  const w0 = createWorld(); w0.nations.set(b.id, { ...b, slot }); w0.nations.set(a.id, a); db.save(w0, true); w.dirty = new Set([c.id, b.id, a.id]); db.save(w); const w2 = createWorld(); db.load(w2); db.close(); assert.equal(w2.nations.get(c.id).owner, a.id); assert.equal(w2.nations.get(b.id).slot, b.slot); assert.equal(w2.slots.get(slot), c.id);
});
test('el değiştirme, yeniden dirilmeme ve sınırsız ada fethi', () => {
  const w = world(), [a] = human(w, 1, 'Bir'), [b] = human(w, 2, 'İki'); rules.ensureAICount(w); const n = [...w.nations.values()].find((x) => x.isAI); fell(w, a, n); fell(w, b, n); assert.equal(n.owner, b.id); assert.equal(islandsOf(w, a).length, 1);
  // Başka AI bu koloniyi aldığında ada o AI'nin etkin kolonisi olur; elenmiş eski AI asla dirilmez
  const ai = [...w.nations.values()].find((x) => x.isAI); fell(w, ai, n); assert.equal(n.owner, ai.id); assert.equal(n.isAI, false, 'elenen AI asla dirilmez'); assert.ok(!n.eliminated, 'AI tarafından alınan ada yok edilmiş sayılmaz'); assert.equal(isEliminatedAI(w, n.id), true);
  // İnsan oyuncu AI'nin aldığı bu adaya savaş açıp onu geri alabilir
  fell(w, a, n); assert.equal(n.owner, a.id);
  // Sınırsız ada fethi: COLONY_MAX kaldırıldığı için kalan bütün AI adaları alınabilir
  assert.equal(COLONY_MAX, null);
  const rest = [...w.nations.values()].filter((x) => x.isAI);
  assert.ok(rest.length >= 9, `beklenen en az 9 AI, bulunan ${rest.length}`);
  for (const x of rest) fell(w, a, x);
  assert.equal(islandsOf(w, a).length, 2 + rest.length, 'sınır olmadan tüm adalar fethedilebilir');
  assert.equal([...w.nations.values()].filter((x) => x.isAI).length, 0, 'tüm AI devletleri kalıcı elendi');
  step(w, 5); void canPlace;
});
