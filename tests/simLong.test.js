import test from 'node:test';
import assert from 'node:assert/strict';
import { WEAPONS, UNITS } from '../shared/config.js';
import { frontSpawn } from '../shared/terrain.js';
import { groundY, pushOut } from '../server/sim/collide.js';
import { addProj } from '../server/sim/projectiles.js';
import { initSoldier } from '../server/sim/ai.js';
import { sendCargo } from '../server/sim/front.js';
import { mkWorld, mkNation, join, rel, dummy, moveMsg, bld, sim, simOf, count, DT } from './simKit.test.js';

const FULL = { rifleman: 20, jeep: 4, apc: 3, tank: 3, patrol: 3, landing: 2, destroyer: 1, heli: 2, fighter: 2, bomber: 2 }, DEFS = () => [bld('sam', 14, 9), bld('radar', 10, 9), bld('flak', 8, 8), bld('bunker', 8, 14), bld('coastgun', 20, 24)];
function bigWorld(nations, players) { const w = mkWorld(); for (let i = 0; i < nations; i++) mkNation(w, i + 1, i, { isAI: i >= players, full: true, units: { ...FULL }, extra: DEFS(), score: 2000 }); const L = [...w.nations.values()]; return { w, L }; }

/** Rastgele davranan oyuncu: yürür, uçar, ateş eder, biner iner, ölür */
function bot(w, s, r) {
  const e = w.ents.get(s.vehId || s.entId), n = w.nations.get(s.nationId); if (!e) return; const foot = e.cls === 'soldier', b = s.bot ||= { yaw: Math.random() * 6, y: 0 };
  if (Math.random() < 0.01) b.yaw += (Math.random() - 0.5) * 3; const sp = foot ? 6 : UNITS[e.type].speed * 0.6; let x = e.x - Math.sin(b.yaw) * sp * DT, z = e.z - Math.cos(b.yaw) * sp * DT, y = groundY(w, x, z), air = e.def.branch === 'air'; if (e.cls === 'sea') { y = 0; if (groundY(w, x, z) > -3) { b.yaw += 2; x = e.x; z = e.z; } } if (e.cls === 'land' || foot) { if (y < 0.5) { b.yaw += 1.5; x = e.x; z = e.z; y = groundY(w, x, z); } const o = pushOut(w, x, z, e.hw, y); x = o.x; z = o.z; }
  if (air) y = Math.min(300, e.y + (e.y > 250 ? 0 : 20 * DT)); if (Math.hypot(x, z) > 5000) b.yaw = Math.atan2(x, z);
  const h = b.yaw / 2; sim.handleMove(w, s, { t: 'move', id: e.id, p: [x, y, z], q: [0, Math.sin(h), 0, Math.cos(h)], v: [-Math.sin(b.yaw) * sp, 0, -Math.cos(b.yaw) * sp], ay: foot ? b.yaw : 0, ap: 0, th: 0.5, f: air ? 512 : 0 });
  const wid = foot ? simOf(w).players.get(s.accountId).weapon : e.def.weapons[(Math.random() * e.def.weapons.length) | 0]; if (r < 0.4 && wid) { let tgt = 0; for (const u of simOf(w).units) if (u !== e && Math.hypot(u.x - e.x, u.z - e.z) < 900) { tgt = u.id; break; } sim.handleFire(w, s, { w: wid, o: [x, y + (foot ? 1.5 : e.hh), z], d: [-Math.sin(b.yaw), Math.random() * 0.06, -Math.cos(b.yaw)], tgt }); }
  if (foot && Math.random() < 0.02) sim.handleReload(w, s); if (Math.random() < 0.004) sim.handleFlare(w, s); if (Math.random() < 0.002) sim.handleWeapon(w, s, { w: ['rifle', 'rpg', 'manpads', 'sniper'][(Math.random() * 4) | 0] });
  if (Math.random() < 0.0012) { const T = Object.keys(FULL).slice(1), a = ['spawnVehicle', 'exit', 'storeVehicle', 'deploy', 'spawnVehicle'][(Math.random() * 5) | 0]; sim.simAct(w, n, a, { type: T[(Math.random() * T.length) | 0], where: Math.random() < 0.5 ? 'front' : 'home' }, s); b.yaw = Math.random() * 6; }
}
test('20 dakikalık karışık benzetim: istisna, NaN, varlık ve stok sızıntısı yok', () => {
  const P = 4, { w, L } = bigWorld(14, P); let ss = L.slice(0, P).map((n) => join(w, n)), max = 0, raids = 0; for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) { const q = Math.random(); if (q < 0.35) rel(w, L[i], L[j], 'war'); else if (q < 0.45) rel(w, L[i], L[j], 'enemy'); else if (q < 0.55) rel(w, L[i], L[j], 'ally'); }
  const cap = {}; for (const n of L) cap[n.id] = { ...n.units }; const steps = 20 * 60 / DT;
  for (let i = 0; i < steps; i++) {
    w.time += DT; w.tick++; for (const s of ss) bot(w, s, Math.random()); if (w.log.length > 5000) w.log.length = 0;
    if (i % 400 === 0) { const a = L[(Math.random() * L.length) | 0], b = L[(Math.random() * L.length) | 0], u = {}; for (const t in a.units) if (Math.random() < 0.5) u[t] = Math.min(a.units[t], 1 + (Math.random() * 5 | 0)); if (sim.simAct(w, a, 'raid', { to: b.id, units: u }, null).ok) raids++; }
    if (i % 3000 === 1500) { const k = (Math.random() * P) | 0, n = L[k]; sim.leavePlayer(w, ss[k]); w.sessions.delete(n.accountId); ss[k] = join(w, n); ss[k].msgs.length = 0; }
    sim.stepSim(w, DT); if (i % 2 === 0) for (const s of ss) { const m = sim.buildSnapshot(w, s); s.msgs.length = 0; if (i % 200 === 0) for (const r of m.e) for (const v of r) assert.ok(Number.isFinite(v), JSON.stringify(r)); }
    if (i % 20 === 0) { max = Math.max(max, w.ents.size); for (const e of w.ents.values()) { assert.ok(Number.isFinite(e.x + e.y + e.z + e.vx + e.vy + e.vz + e.qx + e.qy + e.qz + e.qw + e.hp + e.ay + e.ap), `${e.type} ${e.role} NaN`); assert.ok(Math.abs(Math.hypot(e.qx, e.qy, e.qz, e.qw) - 1) < 1e-3, `${e.type} quaternion`); assert.ok(e.y > -40 && e.y < 9500, `${e.type} y=${e.y}`); } }
    if (i % 600 === 0) for (const n of L) for (const t in cap[n.id]) { const held = simOf(w).raids.filter((r) => r.from === n.id).reduce((p, r) => p + (r.units[t] || 0), 0), c = held + (n.units[t] || 0) + [...w.ents.values()].filter((e) => e.type === t && e.owner === n.id && (e.role === 'player' || e.role === 'parked')).length; assert.ok(c <= cap[n.id][t], `${n.name} ${t}: ${c} > ${cap[n.id][t]}`); }
    for (const n of L) if (n.shieldUntil > w.time && i % 2400 === 0) n.shieldUntil = 0;
  }
  const S = simOf(w); assert.equal(S.units.length + S.guided.length + S.crates.length, w.ents.size); let g = 0; for (const l of S.grid.values()) g += l.length; assert.equal(g, S.units.length); assert.ok(max < 420, `en çok ${max}`); assert.ok(raids > 5);
  console.log(`  20 dk: en çok ${max} varlık, ${raids} baskın, ${S.shotId} izli atış, kalan mermi ${S.proj.length}`); sim.shutdownSim(w); assert.equal(S.raids.length, 0); assert.equal(S.units.filter((u) => u.role === 'parked' || u.role === 'player' || u.role === 'raid').length, 0); void count;
});

test('başarım: 60 devlet, 8 oyuncu, 150+ varlık, 200 mermi ile stepSim ortalaması < 5 ms', () => {
  const { w, L } = bigWorld(60, 8), S = simOf(w); for (let i = 0; i < 60; i++) for (let j = i + 1; j < 60; j++) if ((i * 7 + j) % 5 === 0) rel(w, L[i], L[j], 'war'); const ss = L.slice(0, 8).map((n) => join(w, n)); sendCargo(w);
  const place = (s, k) => { const e = w.ents.get(s.entId); if (!e) return; e.hp = e.maxHp; if (k >= 5) { const n = L[20 + k]; if (Math.hypot(e.x - n.x, e.z - n.z) > 500) { e.x = n.x + 190; e.z = n.z; e.y = 2.2; } } };
  while (S.units.length < 170) { const p = frontSpawn(), u = dummy(w, 'rifleman', L[8 + S.units.length % 40], p[0], p[1], p[2], 0, { role: 'front' }); initSoldier(u, {}); }
  const step = () => { w.time += DT; w.tick++; w.log.length = 0; ss.forEach((s, k) => { place(s, k); s.msgs.length = 0; }); while (S.proj.length < 200) { const a = Math.random() * 6.28, p = frontSpawn(); addProj(w, 'rifle', p[0], p[1] + 1.4, p[2], Math.cos(a) * 700, 6, Math.sin(a) * 700, { owner: 0, pid: 0, nationId: L[9].id, wid: 'rifle' }); } while (S.units.length < 150) { const p = frontSpawn(); initSoldier(dummy(w, 'rifleman', L[8 + S.units.length % 40], p[0], p[1], p[2], 0, { role: 'front' }), {}); } };
  for (let i = 0; i < 300; i++) { step(); sim.stepSim(w, DT); } let t = 0, worst = 0, ents = 0, ts = 0; const N = 1000, all = []; for (let i = 0; i < N; i++) { step(); const a = performance.now(); sim.stepSim(w, DT); const d = performance.now() - a; t += d; all.push(d); worst = Math.max(worst, d); ents += w.ents.size; if (i % 4 !== 0) { const b = performance.now(); for (const s of ss) sim.buildSnapshot(w, s); ts += performance.now() - b; } }
  all.sort((a, b) => a - b); console.log(`  stepSim ort ${(t / N).toFixed(2)} ms, p95 ${all[N * 0.95 | 0].toFixed(2)}, en kötü ${worst.toFixed(1)}; ort. varlık ${(ents / N).toFixed(0)}, mermi ≥200; 8 oyuncu snapshot ${(ts / (N * 0.75)).toFixed(2)} ms`); assert.ok(t / N < 5); void WEAPONS; void moveMsg;
});
