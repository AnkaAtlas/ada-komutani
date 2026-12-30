// Cephe birliği, yarı ödül, müttefik üssü ve uzaktan izleme
import test from 'node:test';
import assert from 'node:assert/strict';
import * as rules from '../server/rules.js';
import * as core from '../server/sim/core.js';
import { hurt } from '../server/sim/damage.js';
import { deps } from '../server/sim/deps.js';
import { ARMY_MAX, UNITS } from '../shared/config.js';
import { inTerritory, frontSpawn } from '../shared/terrain.js';
import { mkWorld, mkNation, join, rel, run, quiet, dummy, last, simOf } from './simKit.test.js';

const setup = (units = { rifleman: 20 }) => { const w = mkWorld(); w.simApi = core; const a = mkNation(w, 1, 0, { full: true, units, score: 2000 }), b = mkNation(w, 2, 1, { full: true, isAI: true }); quiet(w); const s = join(w, a); return { w, a, b, s, act: (o, x = {}) => rules.act(w, a, o, x, s) }; };
const men = (w, id = 1) => simOf(w).units.filter((u) => u.role === 'army' && u.nationId === id);

test('cepheye gönderme: stoktan düşer, sınır, geri çağırma, çıkışta stoğa dönüş', () => {
  const { w, a, s, act } = setup(); assert.equal(act('frontSend', { count: 21 }).ok, false); assert.equal(act('frontSend', { count: 0 }).ok, false); assert.equal(act('frontSend', { count: 1.5 }).ok, false); assert.equal(act('frontRecall').ok, false);
  const r = act('frontSend', { count: 8 }); assert.ok(r.ok, r.err); assert.equal(a.units.rifleman, 12); assert.equal(men(w).length, 8); assert.ok(act('frontSend', { count: 12 }).ok, 'sınır yok'); assert.equal(a.units.rifleman, 0); assert.equal(men(w).length, ARMY_MAX, 'fazlası sırada'); run(w, 1); assert.equal(last(s, 'army').n, ARMY_MAX); assert.equal(last(s, 'army').wait, 20 - ARMY_MAX); for (const e of men(w).slice(0, 5)) hurt(w, e, 1e6, null); run(w, 6); assert.ok(men(w).length > ARMY_MAX - 5, 'ölenin yerine sıradaki iner'); a.units.rifleman += 5; /* ölenler */
  assert.ok(act('frontRecall').ok); assert.equal(a.units.rifleman, 20); assert.equal(men(w).length, 0); assert.equal(last(s, 'army').n, 0);
  act('frontSend', { count: 5 }); hurt(w, men(w)[0], 1e6, null); run(w, 1); assert.equal(last(s, 'army').lost, 1); core.leavePlayer(w, s); assert.equal(a.units.rifleman, 19, 'ölen dönmez, kalan döner'); assert.equal(men(w).length, 0);
});
test('piyadenin vurduğu asker yarı ödül verir; oyuncunun kendi vuruşu tam', () => {
  const { w, a, b, s, act } = setup(); act('frontSend', { count: 1 }); const e = men(w)[0], half = UNITS.rifleman.reward / 2; let paid = 0; const add = deps.addMoney; deps.addMoney = (_w, n, m) => { if (n === a) paid += m; };
  try {
    const kill = (src) => { paid = 0; const v = dummy(w, 'rifleman', b, 5, 5, 5); w.time += 1; hurt(w, v, 1e6, src); assert.ok(v.removed); return paid; };
    assert.equal(kill({ owner: e.id, pid: 0, nationId: 1, wid: 'rifle', inf: true }), half); assert.equal(kill({ owner: 5, pid: 0, nationId: 1, wid: 'cannon' }), 0, 'araç AI ödül vermez'); assert.equal(kill({ owner: s.entId, pid: 1, nationId: 1, wid: 'rifle' }), UNITS.rifleman.reward);
  } finally { deps.addMoney = add; } run(w, 1); const m = last(s, 'army'); assert.deepEqual([m.kills, m.earned], [1, half]);
});
test('sahibi üssündeyken de cephedeki piyade savaşır', () => {
  const { w, b, act } = setup(); act('deploy', { where: 'home' }); act('frontSend', { count: 6 }); const foes = Array.from({ length: 4 }, (_, i) => { const [x, y, z] = frontSpawn(); void i; return dummy(w, 'rifleman', b, x, y, z); }) /* açık alan: engelin içine düşmesin */; for (let i = 0; i < 300 && !foes.some((f) => f.removed); i++) run(w, 1); assert.ok(foes.some((f) => f.removed), 'hiç düşman vurulmadı');
});
test('müttefik üssüne gitme yalnız ittifakta', () => {
  const { w, a, b, s, act } = setup(); assert.match(act('deploy', { where: 'ally', to: 2 }).err, /müttefik/); assert.equal(act('deploy', { where: 'ally' }).ok, false); rel(w, a, b, 'ally'); const r = act('deploy', { where: 'ally', to: 2 }); assert.ok(r.ok, r.err); const e = w.ents.get(s.entId); assert.ok(inTerritory(b, e.x, e.z)); assert.ok(act('deploy', { where: 'home' }).ok); assert.ok(inTerritory(a, w.ents.get(s.entId).x, w.ents.get(s.entId).z));
});
test('baskın izleme: birlikler gerçekleşir ve görünür, vurulunca biter', () => {
  const { w, a, b, s, act } = setup({ rifleman: 10 }); act('deploy', { where: 'home' }); assert.equal(act('watch', { raid: 1 }).ok, false); assert.equal(act('watch', { front: true }).ok, false); rel(w, a, b, 'war'); b.shieldUntil = 0; const r = act('raid', { to: 2, units: { rifleman: 10 } }); assert.ok(r.ok, r.err); const q = act('watch', { raid: r.data.id }); assert.ok(q.ok, q.err);
  const S = simOf(w), R = S.raids[0]; for (let i = 0; i < 400 && !R.real; i++) run(w, 1); assert.ok(R.real, 'izlenen baskın gerçek birliklerle sürmeli'); run(w, 0.2); const snap = core.buildSnapshot(w, s), ids = new Set(snap.e.map((x) => x[0])); assert.ok(R.ents.some((e) => ids.has(e.id)), 'baskın birliği görüntüde yok'); assert.ok(ids.has(s.entId), 'kendi askeri görüntüden düşmemeli');
  hurt(w, w.ents.get(s.entId), 5, { owner: 0, pid: 0, nationId: 2, wid: 'rifle' }); w.ents.get(s.entId).protUntil = 0; hurt(w, w.ents.get(s.entId), 5, { owner: 0, pid: 0, nationId: 2, wid: 'rifle' }); run(w, 0.1); assert.equal(s.watch, null); assert.equal(last(s, 'watch').on, false);
  w.time += 20; assert.ok(act('watch', { raid: r.data.id }).ok); assert.ok(act('watch').ok); assert.equal(s.watch, null);
});
