// Yoldaki filo, güvertedeki askerler, gemiye binme ve gemiyle yolculuk
import test from 'node:test';
import assert from 'node:assert/strict';
import * as rules from '../server/rules.js';
import * as core from '../server/sim/core.js';
import { seaPath, pathAt } from '../server/sim/convoy.js';
import { groundY } from '../server/sim/collide.js';
import { hurt } from '../server/sim/damage.js';
import { inTerritory } from '../shared/terrain.js';
import { mkWorld, mkNation, join, rel, run, quiet, simOf, last, moveMsg } from './simKit.test.js';

const setup = (units, slotB = 1) => { const w = mkWorld(); w.simApi = core; const a = mkNation(w, 1, 0, { full: true, units, score: 2000 }), b = mkNation(w, 2, slotB, { full: true, isAI: true }); quiet(w); const s = join(w, a), act = (o, x = {}) => rules.act(w, a, o, x, s); act('deploy', { where: 'home' }); return { w, a, b, s, act, me: () => w.ents.get(s.entId) }; };

test('deniz rotası hiçbir adaya değmez', () => {
  for (let sl = 1; sl < 19; sl++) { const { w, a, b } = setup({}, sl); for (const m of [3, 5, 8, 12]) if (m !== sl) mkNation(w, 10 + m, m, { full: true }); const p = seaPath(w, a, b, 500); for (let s = 0; s <= p.len; s += 10) { const q = pathAt(p, s); assert.ok(groundY(w, q.x, q.z) < -5, `yuva ${sl}: ${Math.round(q.x)},${Math.round(q.z)}`); } const e = pathAt(p, p.len); assert.ok(Math.abs(Math.hypot(e.x - b.x, e.z - b.z) - 500) < 2); }
});
test('izlenen baskın yolda gemi ve güvertede askerle görünür, izlenmezse kalkar', () => {
  const { w, a, b, act, s } = setup({ rifleman: 20, tank: 1, destroyer: 1, fighter: 1 }); rel(w, a, b, 'war'); const r = act('raid', { to: 2, units: { rifleman: 20, tank: 1, destroyer: 1, fighter: 1 } }); assert.ok(r.ok, r.err); assert.ok(act('watch', { raid: r.data.id }).ok); run(w, 5);
  const R = simOf(w).raids[0], ships = R.conv.map((c) => c.e); assert.equal(ships.filter((e) => e.type === 'landing').length, 2, 'stokta gemi yoksa kiralık nakliye'); assert.equal(ships.filter((e) => e.type === 'destroyer').length, 1); const deck = simOf(w).units.filter((u) => u.role === 'deck'); assert.ok(deck.length >= 15, `güvertede ${deck.length}`); for (const d of deck) { const sh = ships.find((x) => Math.hypot(x.x - d.x, x.z - d.z) < 13); assert.ok(sh && d.y > 0.4 && d.y < 2, 'güvertede durmalı'); }
  const ids = new Set(core.buildSnapshot(w, s).e.map((x) => x[0])); assert.ok(deck.some((d) => ids.has(d.id))); let px = ships[0].x, pz = ships[0].z, max = 0; for (let i = 0; i < 200; i++) { run(w, 0.05); max = Math.max(max, Math.hypot(ships[0].x - px, ships[0].z - pz)); px = ships[0].x; pz = ships[0].z; } assert.ok(max > 0.1 && max < 5, `adım ${max}`); assert.equal(hurt(w, deck[0], 500, { owner: 0, pid: 0, nationId: 2, wid: 'rifle' }), 0, 'güverte vurulmaz');
  act('watch'); Object.assign(w.ents.get(s.entId), { x: 20000, z: 0 }); run(w, 1); assert.equal(simOf(w).units.filter((u) => u.role === 'deck').length, 0); assert.equal(R.conv, null); const all = { ...R.units }; assert.deepEqual(all, { rifleman: 20, tank: 1, destroyer: 1, fighter: 1 });
});
test('yolda batan nakliye içindekileri götürür', () => {
  const { w, a, b, act } = setup({ rifleman: 14 }); rel(w, a, b, 'war'); const r = act('raid', { to: 2, units: { rifleman: 14 } }); act('watch', { raid: r.data.id }); run(w, 3); const R = simOf(w).raids[0]; hurt(w, R.conv[0].e, 1e6, null); assert.equal(R.units.rifleman, 0); run(w, 1); assert.equal(simOf(w).raids.length, 0); assert.equal(simOf(w).units.filter((u) => u.role === 'deck').length, 0); assert.equal(a.units.rifleman, 0);
});
test('gemiye binen oyuncu baskınla birlikte karaya çıkar', () => {
  const { w, a, b, act, s, me } = setup({ rifleman: 10 }); rel(w, a, b, 'war'); b.shieldUntil = 0; const r = act('raid', { to: 2, units: { rifleman: 10 } }); assert.ok(act('watch', { raid: r.data.id, ride: true }).ok); run(w, 4); const R = simOf(w).raids[0], sh = R.conv[0].e, e = me(); assert.ok(Math.hypot(sh.x - e.x, sh.z - e.z) < 14 && e.y > 0.3, 'güvertede'); const x = e.x; core.handleMove(w, s, moveMsg(e, [a.x, 5, a.z])); assert.equal(me().x, x, 'istemci gemideyken konum yazamaz'); assert.equal(act('spawnVehicle', { type: 'jeep' }).ok, false);
  for (let i = 0; i < 400 && s.watch; i++) run(w, 1); assert.equal(s.watch, null); const m = me(); assert.ok(m && Math.hypot(m.x - b.x, m.z - b.z) < 420, 'hedef adada olmalı'); assert.ok(groundY(w, m.x, m.z) > 0, 'karada'); assert.equal(last(s, 'watch').on, false); assert.equal(last(s, 'watch').why, 'Kıyıya çıktın'); assert.ok(m.hp > 90, 'gemi değişimi hasar vermez');
});
test('gemiden ayrılan ya da filosu çağrılan oyuncu üssüne döner', () => {
  const { w, a, b, act, s, me } = setup({ rifleman: 10 }); rel(w, a, b, 'war'); const r = act('raid', { to: 2, units: { rifleman: 10 } }); act('watch', { raid: r.data.id, ride: true }); run(w, 20); assert.ok(act('watch').ok); assert.equal(s.watch, null); assert.ok(inTerritory(a, me().x, me().z)); assert.ok(act('watch', { raid: r.data.id, ride: true }).ok); run(w, 2); assert.ok(act('recallRaid', { id: r.data.id }).ok); run(w, 1); assert.equal(s.watch, null); assert.ok(inTerritory(a, me().x, me().z)); run(w, 120); assert.equal(a.units.rifleman, 10);
});
test('gemiyle barıştaki adaya yolculuk: gemi stoktan çıkar ve döner', () => {
  const { w, a, b, act, me, s } = setup({ landing: 1 }); assert.equal(act('sail', { to: 1 }).ok, false); assert.equal(act('sail', { to: 77 }).ok, false); const r = act('sail', { to: 2 }); assert.ok(r.ok, r.err); assert.equal(a.units.landing, 0); assert.match(act('sail', { to: 2 }).err, /Stokta|gemide/); run(w, 5); assert.ok(me().y > 0.3); for (let i = 0; i < 200 && s.watch; i++) run(w, 1); assert.ok(Math.hypot(me().x - b.x, me().z - b.z) < 420); assert.ok(groundY(w, me().x, me().z) > 0); run(w, 200); assert.equal(a.units.landing, 1); assert.equal(simOf(w).raids.length, 0);
});
