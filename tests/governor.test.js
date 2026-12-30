// Yöneticiler, müttefike asker gönderme, müttefik adasında çatışma ve işaret paylaşımı
import test from 'node:test';
import assert from 'node:assert/strict';
import * as rules from '../server/rules.js';
import * as core from '../server/sim/core.js';
import { canDamage, islandsOf } from '../server/world.js';
import { hurt } from '../server/sim/damage.js';
import { hqOf, countLand, inTerritory } from '../shared/terrain.js';
import { GOV, BUILDINGS } from '../shared/config.js';
import { mkWorld, mkNation, join, rel, run, quiet, simOf, last } from './simKit.test.js';

const setup = () => { const w = mkWorld(); w.simApi = core; const a = mkNation(w, 1, 0, { full: true, units: { rifleman: 20, tank: 3 }, score: 2000 }), c = mkNation(w, 2, 1, { full: true }), b = mkNation(w, 3, 2, { full: true, isAI: true }), d = mkNation(w, 4, 3, { full: true, isAI: true }); quiet(w); const s = join(w, a); return { w, a, b, c, d, s, act: (o, x = {}) => rules.act(w, a, o, x, s) }; };
const colony = (w, a, c) => { Object.assign(c, { owner: a.id, isAI: false, accountId: null, money: 0, units: {}, brain: undefined }); c.buildings = [hqOf(c)]; hqOf(c).hp = hqOf(c).maxHp; c.fillQueue = []; return c; };
const tick = (w, sec) => { for (let i = 0; i < sec * 2; i++) { w.time += 0.5; rules.stepRules(w, 0.5); } };

test('yönetici yalnız ele geçirilen adaya atanır, ayarları denetlenir', () => {
  const { w, a, c, b, act } = setup(); assert.equal(act('govSet', { id: b.id }).ok, false); assert.equal(act('govSet', { id: a.id }).ok, false); assert.equal(act('govMoney', { id: c.id, amount: 100 }).ok, false); colony(w, a, c); assert.equal(act('govMoney', { id: c.id, amount: 100 }).ok, false, 'önce atanmalı'); const r = act('govSet', { id: c.id }); assert.ok(r.ok, r.err); assert.ok(c.gov.name.length > 2);
  for (const bad of [{ prio: ['yok'] }, { prio: ['oil', 'oil'] }, { prio: 'oil' }, { prio: ['__proto__'] }, { auto: -1 }, { auto: 1.5 }, { auto: GOV.autoMax + 1 }, { name: '<b>' }, { prio: Object.keys(BUILDINGS).slice(0, GOV.prioMax + 1) }]) assert.equal(act('govSet', { id: c.id, ...bad }).ok, false, JSON.stringify(bad));
  a.money = 1000; for (const n of [0, 1.5, -1, 1001, NaN, 'x']) assert.equal(act('govMoney', { id: c.id, amount: n }).ok, false, String(n)); assert.ok(act('govMoney', { id: c.id, amount: 700 }).ok); assert.equal(Math.round(a.money), 300); assert.equal(c.gov.purse, 700); assert.ok(act('govMoney', { id: c.id, amount: -200 }).ok); assert.equal(Math.round(a.money), 500); const f = act('govFire', { id: c.id }); assert.ok(f.ok); assert.equal(f.data.back, 500); assert.equal(Math.round(a.money), 1000); assert.equal(c.gov, undefined);
});
test('yönetici seçilen binaları önce kurar, yalnız kendi kasasını harcar', () => {
  const { w, a, c, act } = setup(); colony(w, a, c); a.money = 90000; act('govSet', { id: c.id, prio: ['bunker', 'oil'], only: true }); act('govMoney', { id: c.id, amount: 40000 }); const cnt = (t) => c.buildings.filter((b) => b.type === t).length, inc0 = 50000; tick(w, 90);
  assert.ok(cnt('bunker') >= 2 && cnt('oil') >= 2, `korugan ${cnt('bunker')}, petrol ${cnt('oil')}`); assert.ok(c.buildings.every((b) => ['hq', 'bunker', 'oil', 'power'].includes(b.type)), 'seçilmeyen bina kurdu'); assert.ok(c.gov.purse < 40000); assert.ok(a.money >= inc0, 'ana hazineye dokunulmaz'); assert.equal(c.money, 0); assert.ok(c.gov.spent > 0 && Math.abs(40000 - c.gov.purse - c.gov.spent) < 2); assert.ok(c.gov.log.length > 0 && c.gov.log.length <= 6);
});
test('öncelik yoksa kendi dengeler; hasarlı binayı önce onarır; parası yoksa bekler', () => {
  const { w, a, c, act } = setup(); colony(w, a, c); a.money = 60000; act('govSet', { id: c.id }); tick(w, 20); assert.equal(c.buildings.length, 1); assert.match(c.gov.say, /para bekliyor/); hqOf(c).hp = hqOf(c).maxHp * 0.4; const h0 = hqOf(c).hp; act('govMoney', { id: c.id, amount: 30000 }); tick(w, 1); assert.ok(hqOf(c).hp > h0, 'önce onarım'); tick(w, 120); assert.ok(new Set(c.buildings.map((b) => b.type)).size >= 4, c.buildings.map((b) => b.type).join());
});
test('dakikalık ödeme hazineden gider, para yoksa atlanır', () => {
  const { w, a, c, act } = setup(); colony(w, a, c); a.buildings = [hqOf(a)]; act('govSet', { id: c.id, auto: 600, prio: ['airbase'], only: true }); a.money = 1e5; const p0 = c.gov.purse + c.gov.spent; tick(w, 60); const got = c.gov.purse + c.gov.spent - p0; assert.ok(Math.abs(got - 600) < 12, `gelen ${got}`); a.money = 0; a.income = 0; act('govSet', { id: c.id, auto: 90000 }); const q = c.gov.purse + c.gov.spent; tick(w, 5); assert.ok(a.money >= 0); assert.ok(c.gov.purse + c.gov.spent - q < 200);
});
test('hava üssü gibi yer isteyen öncelikte ada doldurulur; sonsuza dek para yakmaz', () => {
  const { w, a, c, act } = setup(); colony(w, a, c); hqOf(c).level = 3; for (let i = 0; i < c.cells.length; i++) if (Math.hypot(i % 32 - 15.5, (i >> 5) - 15.5) > 5) c.cells[i] = 0; const l0 = countLand(c.cells); a.money = 1e6; act('govSet', { id: c.id, prio: ['airbase'], only: true }); act('govMoney', { id: c.id, amount: 300000 }); tick(w, 1500); assert.ok(countLand(c.cells) > l0); assert.ok(c.buildings.some((b) => b.type === 'airbase'), `${c.gov.say} | kare ${countLand(c.cells)}`);
});
test('ada el değiştirince yönetici gider, kasası alana ganimet olur', () => {
  const { w, a, c, act } = setup(); colony(w, a, c); act('govSet', { id: c.id }); a.money = 5000; act('govMoney', { id: c.id, amount: 3000 }); const e = rules.createNation(w, { name: 'Alan', accountId: 9 }), m0 = e.money; assert.ok(rules.conquer(w, e, c, hqOf(c))); assert.equal(c.owner, e.id); assert.equal(c.gov, undefined); assert.ok(e.money >= m0 + 3000);
});
test('müttefike asker: stoktan düşer, varınca onun ordusuna katılır', () => {
  const { w, a, b, act } = setup(), had = b.units.rifleman || 0; rel(w, a, b, 'enemy'); assert.match(act('aid', { to: b.id, units: { rifleman: 5 } }).err, /Düşman/); rel(w, a, b, 'ally'); assert.equal(act('aid', { to: b.id, units: { rifleman: 99 } }).ok, false); assert.equal(act('aid', { to: b.id, units: {} }).ok, false); const r = act('aid', { to: b.id, units: { rifleman: 5, tank: 1 } }); assert.ok(r.ok, r.err); assert.equal(a.units.rifleman, 15); assert.equal(simOf(w).raids[0].kind, 'aid');
  const t0 = b.units.tank || 0; for (let i = 0; i < 400 && simOf(w).raids.length; i++) run(w, 1); assert.equal(simOf(w).raids.length, 0); assert.equal(b.units.rifleman, had + 5); assert.equal(b.units.tank, t0 + 1); assert.equal(a.units.rifleman, 15); assert.equal(a.units.tank, 2);
});
test('yolda ittifak bozulursa askerler eve döner; geri çağrılabilir', () => {
  const { w, a, b, act } = setup(); rel(w, a, b, 'ally'); const h0 = b.units.rifleman || 0; act('aid', { to: b.id, units: { rifleman: 6 } }); run(w, 10); rel(w, a, b, 'peace'); for (let i = 0; i < 400 && simOf(w).raids.length; i++) run(w, 1); assert.equal(a.units.rifleman, 20); assert.equal(b.units.rifleman || 0, h0);
  rel(w, a, b, 'ally'); const r = act('aid', { to: b.id, units: { rifleman: 6 } }); run(w, 5); assert.ok(act('recallRaid', { id: r.data.id }).ok); for (let i = 0; i < 400 && simOf(w).raids.length; i++) run(w, 1); assert.equal(a.units.rifleman, 20);
});
test('müttefikin adasında onun düşmanıyla çatışılır, başka yerde ve binalarda olmaz', () => {
  const { w, a, b, d } = setup(); rel(w, a, b, 'ally'); assert.equal(canDamage(w, a.id, d.id, b.x, b.z), false, 'düşman değilken'); rel(w, b, d, 'war'); assert.ok(canDamage(w, a.id, d.id, b.x, b.z)); assert.ok(canDamage(w, d.id, a.id, b.x, b.z), 'karşılıklı'); assert.equal(canDamage(w, a.id, d.id, a.x, a.z), false); assert.equal(canDamage(w, a.id, d.id, d.x, d.z), false); assert.equal(canDamage(w, a.id, d.id, b.x, b.z, true), false); assert.equal(canDamage(w, a.id, b.id, b.x, b.z), false, 'müttefik vurulamaz'); rel(w, a, d, 'ally'); assert.equal(canDamage(w, a.id, d.id, b.x, b.z), false, 'iki tarafın da müttefiki');
});
test('müttefikin adasında araç çıkarılır ve düşünce orada doğulur', () => {
  const { w, a, b, s, act } = setup(); rel(w, a, b, 'ally'); a.buildings = [hqOf(a)]; run(w, 1); assert.equal(act('spawnVehicle', { type: 'tank' }).ok, false); assert.ok(act('deploy', { where: 'ally', to: b.id }).ok); const r = act('spawnVehicle', { type: 'tank' }); assert.ok(r.ok, r.err); const v = w.ents.get(s.vehId); assert.ok(inTerritory(b, v.x, v.z)); assert.equal(a.units.tank, 2); run(w, 0.5); hurt(w, v, 1e6, null); assert.equal(last(s, 'died').host, b.id); for (let i = 0; i < 40 && !s.entId; i++) run(w, 1); const e = w.ents.get(s.entId); assert.ok(e && inTerritory(b, e.x, e.z), 'müttefikin adasında doğmalı');
  hurt(w, e, 1e6, null); rel(w, a, b, 'peace'); for (let i = 0; i < 40 && !s.entId; i++) run(w, 1); const f = w.ents.get(s.entId); assert.ok(inTerritory(a, f.x, f.z), 'ittifak bittiyse üssünde');
});
test('oyuncunun filo ve birlik sayısı sınırsız; hepsi eksiksiz döner', () => {
  const { w, a, d, s, act } = setup(); a.units = { rifleman: 400, tank: 60 }; rel(w, a, d, 'war'); d.shieldUntil = 0; for (const b of d.buildings) { b.hp = b.maxHp = 1e9; } d.units = {}; const big = act('raid', { to: d.id, units: { rifleman: 300, tank: 40 } }); assert.ok(big.ok, big.err); for (let i = 0; i < 10; i++) { const r = act('raid', { to: d.id, units: { rifleman: 10, tank: 2 } }); assert.ok(r.ok, `${i}: ${r.err}`); }
  assert.equal(simOf(w).raids.length, 11); assert.equal(act('raid', { to: d.id, units: { rifleman: 1 } }).ok, false, 'stok biter'); for (const r of simOf(w).raids) r.t1 = w.time + 1, r.t0 = w.time - r.travel; Object.assign(w.ents.get(s.entId), { x: d.x + 500, z: d.z }); run(w, 3);
  let most = 0, t0 = performance.now(), slow = 0; for (let i = 0; i < 60; i++) { Object.assign(w.ents.get(s.entId), { x: d.x + 500, z: d.z, hp: 100 }); const q = performance.now(); run(w, 1); slow = Math.max(slow, (performance.now() - q) / 20); most = Math.max(most, simOf(w).units.filter((u) => u.role === 'raid').length); } console.log(`sahada en çok ${most}, tik ort ${((performance.now() - t0) / 1200).toFixed(2)} ms, en ağır saniyede ${slow.toFixed(2)} ms`); assert.ok(most > 60 && most < 260, `sahada ${most}`);
  const left = (t) => simOf(w).raids.reduce((k, r) => k + (r.units[t] || 0), 0), want = left('rifleman'); assert.ok(want > 200); core.shutdownSim(w); assert.equal(a.units.rifleman, want);
});
test('yapay zekâ en çok üç baskın yollar', () => { const { w, b, d } = setup(); b.units = { rifleman: 50 }; rel(w, b, d, 'war'); d.shieldUntil = 0; for (let i = 0; i < 3; i++) assert.ok(rules.act(w, b, 'raid', { to: d.id, units: { rifleman: 2 } }).ok); assert.equal(rules.act(w, b, 'raid', { to: d.id, units: { rifleman: 2 } }).ok, false); });
test('kendi adana asker yerleşir, adayı savunur, geri çekilir', () => {
  const { w, a, c, d, s, act } = setup(); colony(w, a, c); assert.equal(act('pullBack', { from: c.id }).ok, false); const r = act('aid', { to: c.id, units: { rifleman: 12, tank: 1 } }); assert.ok(r.ok, r.err); for (let i = 0; i < 400 && simOf(w).raids.length; i++) run(w, 1); assert.equal(c.units.rifleman, 12); assert.equal(a.units.rifleman, 8); assert.equal(last(s, 'banner').title, 'Askerlerin yerleşti');
  Object.assign(w.ents.get(s.entId), { x: c.x + 60, z: c.z }); run(w, 5); const g = simOf(w).units.filter((u) => u.role === 'garrison' && u.nationId === c.id); assert.ok(g.length >= 3, `garnizon ${g.length}`); rel(w, a, d, 'war'); assert.ok(canDamage(w, c.id, d.id, c.x, c.z)); hurt(w, g.find((u) => u.type === 'rifleman'), 1e6, null); assert.equal(c.units.rifleman, 11, 'ölen adanın stoğundan düşer');
  assert.equal(act('pullBack', { from: d.id }).ok, false); assert.ok(act('pullBack', { from: c.id }).ok); assert.equal(c.units.rifleman, 0); for (let i = 0; i < 400 && simOf(w).raids.length; i++) run(w, 1); assert.equal(a.units.rifleman, 19); assert.equal(a.units.tank, 3);
});
test('barıştaki devlete asker verilir; ada yolda düşmana geçerse askerler döner', () => {
  const { w, a, b, c, d, act } = setup(), h = b.units.rifleman || 0; assert.ok(act('aid', { to: b.id, units: { rifleman: 4 } }).ok); for (let i = 0; i < 400 && simOf(w).raids.length; i++) run(w, 1); assert.equal(b.units.rifleman, h + 4);
  colony(w, a, c); assert.ok(act('aid', { to: c.id, units: { rifleman: 6 } }).ok); run(w, 5); Object.assign(c, { owner: 0, isAI: true }); for (let i = 0; i < 400 && simOf(w).raids.length; i++) run(w, 1); assert.equal(a.units.rifleman, 16, 'bağımsız olan adaya bırakılmaz'); void d;
});
test('savaş ilan edilir edilmez baskın yola çıkar, hazırlık bitmeden varmaz', () => {
  const { w, a, d, act } = setup(); d.shieldUntil = 0; a.shieldUntil = 0; assert.match(act('raid', { to: d.id, units: { tank: 1 } }).err, /savaş/); const q = act('war', { to: d.id }); assert.ok(q.ok, q.err); const r = act('raid', { to: d.id, units: { tank: 1 } }); assert.ok(r.ok, r.err); const R = simOf(w).raids[0], at = [...w.relations.values()].find((x) => x.status === 'war').warAt; assert.ok(R.t1 > at); for (let i = 0; i < 300 && R.state === 'out'; i++) run(w, 1); assert.equal(R.state, 'attack'); assert.ok(w.time >= at);
});
test('işaret yalnız çevrimiçi müttefike gider', () => {
  const { w, a, act } = setup(), e = mkNation(w, 7, 5, { full: true }), s2 = join(w, e); assert.equal(act('mark', { x: 10, z: 20 }).data.seen, 0); assert.equal(last(s2, 'mark'), undefined); rel(w, a, e, 'ally'); assert.equal(act('mark', { x: 10.4, z: -20 }).data.seen, 1); const m = last(s2, 'mark'); assert.equal(m.x, 10); assert.equal(m.from, a.id); for (const x of [NaN, 'a', 1e9, null]) assert.equal(act('mark', { x, z: 0 }).ok, false); assert.ok(islandsOf(w, a).length === 1);
});
test('oyuncu parası yettiği kadar asker alır ve satar; yapay zekâda stok sınırı sürer', () => {
  const { w, a, b, act } = setup(); a.units = {}; hqOf(a).level = 3; a.money = 1e8; const c0 = a.money, r = act('buyUnit', { type: 'rifleman', count: 5000 }); assert.ok(r.ok, r.err); assert.equal(a.units.rifleman, 5000); assert.equal(Math.round(c0 - a.money), r.data.cost); assert.ok(act('buyUnit', { type: 'tank', count: 300 }).ok); assert.ok(act('sellUnit', { type: 'rifleman', count: 4000 }).ok); assert.equal(a.units.rifleman, 1000);
  for (const k of [0, -1, 1.5, 1e6 + 1, '5', NaN]) assert.equal(act('buyUnit', { type: 'rifleman', count: k }).ok, false, String(k)); a.money = 10; assert.match(act('buyUnit', { type: 'rifleman', count: 50 }).err, /bakiye/i); assert.equal(a.units.rifleman, 1000); b.money = 1e8; assert.match(rules.act(w, b, 'buyUnit', { type: 'rifleman', count: 5000 }).err, /Stok sınırı/);
});
