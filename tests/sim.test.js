import test from 'node:test';
import assert from 'node:assert/strict';
import { UNITS, WEAPONS, DAMAGE_MUL, HEADSHOT_MUL, RESPAWN_DELAY, LAND_Y } from '../shared/config.js';
import { FRONT_BOXES, frontHeight } from '../shared/terrain.js';
import { segBox, mulberry32, quatFromYaw } from '../shared/geom.js';
import { addProj } from '../server/sim/projectiles.js';
import { launch } from '../server/sim/missiles.js';
import { sweepStatic, groundY, FBOX, segB, segUnit, H, los } from '../server/sim/collide.js';
import { hurt, damageBuilding } from '../server/sim/damage.js';
import { dropFlares } from '../server/sim/players.js';
import { shipRoute, leadAim, AIM } from '../server/sim/ai.js';
import { decodeEnt } from '../shared/protocol.js';
import { setYPR } from '../server/sim/state.js';
import { mkWorld, mkNation, join, rel, run, quiet, dummy, moveMsg, last, bld, sim, simOf, count, DT } from './simKit.test.js';

const src = (e, wid) => ({ owner: e.id, pid: e.pid, nationId: e.nationId, wid });
/** Yüksekte, engelsiz cephe hava sahası: arazi ve siper karışmaz */
const SKY = 120;
function duel() { const w = mkWorld(), a = mkNation(w, 1, 0), b = mkNation(w, 2, 1), S = quiet(w); return { w, a, b, S }; }
const near = (a, b, e, m) => assert.ok(Math.abs(a - b) <= e, `${m || ''} ${a} ~ ${b}`);

// ---------- Çarpışma ----------
test('segB geom.segBox ile aynı; yükseklik tablosu gerçek araziye yakın', () => {
  const r = mulberry32(5); let hits = 0;
  for (let i = 0; i < 4000; i++) { const k = (r() * FBOX.length) | 0, b = FBOX[k], g = FRONT_BOXES[k], q = () => (r() - 0.5) * 24, o = [b.x + q(), b.y + q() * 0.4, b.z + q()], e = [b.x + q(), b.y + q() * 0.4, b.z + q()]; const t = segB(b, ...o, e[0] - o[0], e[1] - o[1], e[2] - o[2]), t2 = segBox(...o, ...e, g); near(t, t2, 1e-6); if (t >= 0) hits++; }
  assert.ok(hits > 300); let worst = 0; for (let i = 0; i < 4000; i++) { const x = (r() - 0.5) * 560, z = (r() - 0.5) * 560; worst = Math.max(worst, Math.abs(groundY(null, x, z) - frontHeight(x, z))); } assert.ok(worst < 0.35, `en kötü sapma ${worst}`);
});
test('süpürme siperleri, araziyi ve suyu bulur', () => {
  const w = mkWorld(); let n = 0; for (const b of FBOX.slice(0, 120)) { const t = sweepStatic(w, b.x, b.y + 90, b.z, b.x, b.y - 1, b.z); assert.ok(t <= 1); near(b.y + 90 - (91) * t, b.y + b.hy, 0.01); n++; } assert.equal(n, 120);
  assert.ok(sweepStatic(w, 700, 40, 0, 700, -5, 0) <= 1); assert.equal(H.kind, 'water'); assert.ok(sweepStatic(w, 0, 30, 0, 3, -5, 0) <= 1); assert.equal(H.kind, 'sand');
});

// ---------- Mermi ----------
test('tüfek hasarı ve kafa vuruşu', () => {
  for (const [dy, mul] of [[1.0, 1], [1.65, HEADSHOT_MUL]]) { const { w, a, b } = duel(), s = dummy(w, 'rifleman', a, 0, SKY, 0), t = dummy(w, 'rifleman', b, 0, SKY, -40); addProj(w, 'rifle', 0, SKY + dy, 0, 0, 0, -700, src(s, 'rifle')); run(w, 0.2); near(t.hp, 100 - 24 * mul, 1e-6); }
});
test('çarpan tablosu, araştırma ve bina seviyesi mermiye uygulanır', () => {
  const { w, a, b } = duel(), s = dummy(w, 'rifleman', a, 0, SKY, 0), t = dummy(w, 'tank', b, 0, SKY, -60); addProj(w, 'tank_cannon', 0, SKY + 1.5, 0, 0, 0, -1100, src(s, 'tank_cannon'), 1.2); run(w, 0.2);
  near(t.hp, 1800 - 620 * 1.2 * DAMAGE_MUL.shell.heavy, 0.01);
});
test('süratli mermi hiçbir açıda tünellemez; hızlı giden uçağı da kaçırmaz', () => {
  const r = mulberry32(3); let miss = 0;
  for (let i = 0; i < 200; i++) {
    const { w, a, b } = duel(), s = dummy(w, 'rifleman', a, 0, SKY, 0), d = 20 + r() * 260, an = r() * 6.283, tx = Math.cos(an) * d, tz = Math.sin(an) * d, air = i % 2, t = dummy(w, air ? 'fighter' : 'rifleman', b, tx, 200, tz, r() * 6.28);
    const sp = air ? 380 : 0, va = r() * 6.283; t.vx = Math.cos(va) * sp; t.vz = Math.sin(va) * sp; const c = air ? 2.4 : 1; leadAim(0, 201, 0, t.x, t.y + c, t.z, t.vx, 0, t.vz, 1050, 1); addProj(w, 'jet_cannon', 0, 201, 0, AIM.x * 1050, AIM.y * 1050, AIM.z * 1050, src(s, 'jet_cannon'));
    run(w, 0.8, () => { t.x += t.vx * DT; t.z += t.vz * DT; }); if (t.hp === t.maxHp) miss++;
  } assert.equal(miss, 0);
});
test('gemi kutusu gerçek yönelimle: 45° dönük muhribin burnuna isabet', () => {
  const { w, b } = duel(), t = dummy(w, 'destroyer', b, 0, 0, 0, Math.PI / 4), c = Math.SQRT1_2 * 45; assert.ok(segUnit(t, -c, 5, -c - 200, -c, 5, -c + 200, 0, 0, 0) >= 0); assert.equal(segUnit(t, c, 5, -c - 60, c, 5, -c + 30, 0, 0, 0), -1);
  setYPR(t, 0, Math.PI / 2, 0); assert.ok(segUnit(t, -200, 40, 0, 200, 40, 0, 0, 0, 0) >= 0, 'dik gövde');
});
test('sıçrama hasarı uzaklıkla azalır, siper arkasındaki askere daha az', () => {
  const { w, a, b } = duel(), s = dummy(w, 'rifleman', a, 0, SKY, 100), t1 = dummy(w, 'rifleman', b, 0, SKY, -30), t2 = dummy(w, 'jeep', b, 7, SKY, -30), t3 = dummy(w, 'jeep', b, 30, SKY, -30);
  launch(w, 'bomb', 0, SKY + 8, -30, 0, -1, 0, 0, 0, 0, src(s, 'bomb'), 0.1); run(w, 1.5); assert.ok(t1.removed || t1.hp < 100); assert.ok(t2.hp < t2.maxHp && t2.hp > 0); assert.ok(t3.hp > t2.hp && t3.hp <= t3.maxHp);
});

// ---------- İzin ----------
test('müttefike hasar yok; savaş ilan edilince var; cephede barıştaki devlet düşman', () => {
  const { w, a, b } = duel(), shot = (x, z) => { const s = dummy(w, 'rifleman', a, x, SKY, z), t = dummy(w, 'rifleman', b, x, SKY, z - 30); addProj(w, 'rifle', x, SKY + 1, z, 0, 0, -700, src(s, 'rifle')); run(w, 0.15); const d = 100 - t.hp; sim.removeEnt(w, s); sim.removeEnt(w, t); return d; };
  rel(w, a, b, 'ally'); assert.equal(shot(0, 0), 0); rel(w, a, b, 'peace'); near(shot(0, 0), 24, 1e-6); assert.equal(shot(a.x + 300, a.z), 0, 'cephe dışında barış'); rel(w, a, b, 'war'); near(shot(a.x + 300, a.z), 24, 1e-6);
  w.relations.values().next().value.warAt = w.time + 30; assert.equal(shot(a.x + 300, a.z), 0, 'hazırlık süresi');
});
test('kalkanlı ve çevrimdışı devletin binası hasar almaz; açıkken alır ve yıkılınca kural çağrılır', () => {
  const w = mkWorld(), a = mkNation(w, 1, 0), b = mkNation(w, 2, 1, { full: true }), c = mkNation(w, 3, 2, { isAI: true }); quiet(w); rel(w, a, b, 'war'); rel(w, a, c, 'war'); const oil = b.buildings.find((x) => x.type === 'oil');
  assert.equal(damageBuilding(w, b, oil, 100, a.id), 0, 'çevrimdışı'); const s = join(w, b); assert.equal(damageBuilding(w, b, oil, 100, a.id), 100); b.shieldUntil = w.time + 50; assert.equal(damageBuilding(w, b, oil, 100, a.id), 0, 'kalkan'); b.shieldUntil = 0;
  damageBuilding(w, b, oil, 1e6, a.id); assert.ok(!b.buildings.includes(oil)); assert.equal(damageBuilding(w, b, oil, 10, a.id), 0); sim.leavePlayer(w, s); w.sessions.delete(2);
  const hq = c.buildings[0]; damageBuilding(w, c, hq, 1e6, a.id); assert.equal(hq.hp, 1500); rel(w, a, c, 'peace'); c.shieldUntil = 0; assert.equal(damageBuilding(w, c, hq, 10, a.id), 0);
});
test('bomba binaya bir kez hasar verir (çok kutulu üs dahil)', () => {
  const w = mkWorld(), a = mkNation(w, 1, 0), c = mkNation(w, 3, 2, { isAI: true, full: true }); quiet(w); rel(w, a, c, 'war'); const ab = c.buildings.find((x) => x.type === 'airbase'), s = dummy(w, 'rifleman', a, 0, SKY, 0); ab.hp = ab.maxHp = 1e5;
  const bx = simOf(w); void bx; const hangar = { x: c.x - 320 + (22 + 1.5) * 20 + 19, z: c.z - 320 + (8 + 6) * 20 + 10 }; launch(w, 'bomb', hangar.x, 80, hangar.z, 0, -1, 0, 0, 0, 0, src(s, 'bomb'), 1); run(w, 5); near(ab.maxHp - ab.hp, 1800 * 1.2, 1);
});

// ---------- Oyuncu ----------
const foot = (w, s) => w.ents.get(s.entId);
function armed() { const o = duel(); o.s = join(o.w, o.a); o.e = foot(o.w, o.s); o.e.x = 0; o.e.y = SKY; o.e.z = 0; return o; }
test('giriş: cephede doğar, 3 sn korumalı, ateş edince koruma biter, you/correct gelir', () => {
  const { w, a, b, s, e } = armed(); assert.ok(Math.hypot(e.x, e.z) < 330); assert.ok(last(s, 'correct')); run(w, 0.1); const y = last(s, 'you').you; assert.equal(y.entId, e.id); assert.equal(y.ammo.rifle, 30); assert.equal(y.dead, false);
  const foe = dummy(w, 'rifleman', b, 0, SKY, -30); assert.equal(hurt(w, e, 20, src(foe, 'rifle')), 0); sim.handleFire(w, s, { w: 'rifle', o: [e.x, e.y + 1.5, e.z], d: [0, 0, -1] }); assert.equal(hurt(w, e, 20, src(foe, 'rifle')), 20); assert.equal(last(s, 'dmg').amount, 20); near(last(s, 'dmg').dir, 0, 1e-6);
});
test('atış hızı ve cephane hilesi reddedilir; şarjör dolar', () => {
  const { w, s, e } = armed(), S = simOf(w), f = (o = {}) => sim.handleFire(w, s, { w: 'rifle', o: [e.x, e.y + 1.5, e.z], d: [0, 1, 0], ...o }); let ok = 0; for (let i = 0; i < 200; i++) if (f()) ok++; assert.ok(ok <= 3, `aynı anda ${ok}`);
  ok = 0; run(w, 2, () => { e.y = SKY; for (let i = 0; i < 20; i++) if (f()) ok++; }); assert.ok(ok <= 21 && ok >= 18, `2 sn'de ${ok}`); run(w, 3, () => { for (let i = 0; i < 5; i++) if (f()) ok++; }); const p = S.players.get(1); assert.ok(p.mag.rifle <= 30);
  assert.equal(f({ w: 'sniper' }), false, 'elde olmayan'); assert.equal(f({ w: 'tank_cannon' }), false); assert.equal(f({ w: 'toString' }), false); assert.equal(f({ o: [e.x + 30, e.y, e.z] }), false, 'uzak namlu'); assert.equal(f({ d: [NaN, 0, 1] }), false); assert.equal(f({ d: [0, 0, 0] }), false); assert.equal(f({ o: null }), false);
  sim.handleWeapon(w, s, { w: 'rpg' }); let r = 0; run(w, 40, () => { e.y = SKY; if (f({ w: 'rpg' })) r++; }); assert.equal(r, 7, 'rpg: 1 + 6 yedek');
});
test('sürekli yollanan reload iletisi dolumu baştan başlatmaz', () => {
  const { w, s, e } = armed(), p = simOf(w).players.get(1); p.mag.rifle = 0; run(w, 2.4, () => { e.y = SKY; sim.handleReload(w, s); }); assert.equal(p.mag.rifle, 30);
});
test('ışınlanma düzeltilir, olağan yürüyüş kabul edilir, bozuk ileti yok sayılır', () => {
  const { w, s, e } = armed(); w.time += 1; const y = groundY(w, 5, 5); e.x = 5; e.z = 5; e.y = y; s.msgs.length = 0; sim.handleMove(w, s, moveMsg(e, [205, 5, 5])); assert.equal(e.x, 5); assert.ok(last(s, 'correct')); s.msgs.length = 0;
  for (const p of [[NaN, 0, 0], [1, 2], null, ['a', 1, 1]]) sim.handleMove(w, s, moveMsg(e, p)); sim.handleMove(w, s, { ...moveMsg(e, [5, y, 5]), q: [0, 0, 0, 0] }); sim.handleMove(w, s, { ...moveMsg(e, [5.1, y, 5]), id: 9999 }); assert.equal(e.x, 5); assert.equal(s.msgs.length, 0);
  let x = 5; run(w, 4, () => { x += 6.8 * DT; sim.handleMove(w, s, moveMsg(e, [x, groundY(w, x, 5), 5], [6.8, 0, 0])); }); near(e.x, x, 0.8); assert.ok(!last(s, 'correct') || Math.abs(e.x - x) < 1);
  s.msgs.length = 0; let hop = 0; const x0 = e.x; run(w, 3, () => { hop += 2.5; sim.handleMove(w, s, moveMsg(e, [x0 + hop, groundY(w, x0 + hop, 5), 5], [50, 0, 0])); }); assert.ok(e.x - x0 < 45, `hız hilesi ${e.x - x0}`); assert.ok(last(s, 'correct'));
});
test('siperin içine girilemez, duvardan geçilemez, havada asılı kalınamaz', () => {
  const { w, s, e } = armed(), b = FBOX.find((q) => q.prop.type === 'ruin'); w.time += 1; const out = b.x + b.r + 1.2; e.x = out; e.z = b.z; e.y = groundY(w, out, b.z); sim.handleMove(w, s, moveMsg(e, [b.x, b.y - 1, b.z])); assert.equal(e.x, out);
  e.x = 0; e.z = 0; e.y = groundY(w, 0, 0); const gy = e.y; let y = gy; run(w, 6, () => { y = Math.min(gy + 25, y + 0.2); sim.handleMove(w, s, moveMsg(e, [0, y, 0])); }); assert.ok(e.y < gy + 8, `asılı ${e.y - gy}`);
});
test('ölüm, yeniden doğma, ödül, seri ve cephe intikali', () => {
  const { w, a, b, s, e } = armed(), s2 = join(w, b), v = foot(w, s2); v.x = 0; v.y = SKY; v.z = -30; v.protUntil = 0; e.protUntil = 0; const P2 = simOf(w).players.get(2); P2.fresh = false;
  hurt(w, v, 500, src(e, 'rifle')); assert.equal(a.money, 100); assert.equal(last(s, 'reward').amount, 100); assert.equal(last(s, 'hitmark').kill, true); assert.equal(s2.entId, 0); assert.ok(last(s2, 'died').respawnAt > w.time); assert.equal(b.stats.deaths, 1); assert.equal(a.stats.kills, 1); const k = w.log.find((m) => m.t === 'kill'); assert.equal(k.by, 'P1'); assert.equal(k.victim, 'P2');
  run(w, RESPAWN_DELAY - 0.5); assert.equal(s2.entId, 0); run(w, 1); assert.ok(s2.entId); assert.equal([...w.ents.values()].filter((q) => q.pid === 2).length, 1);
  for (let i = 0; i < 3; i++) hurt(w, dummy(w, 'rifleman', b, 0, SKY, -30), 500, src(e, 'rifle')); assert.ok(s.msgs.some((m) => m.t === 'reward' && /seri/.test(m.why))); assert.ok(a.score > 0);
  const act = (q, o) => sim.simAct(w, a, q, o, s); hurt(w, e, 5, src(foot(w, s2), 'rifle')); assert.equal(act('deploy', { where: 'home' }).ok, false, 'çatışmada'); run(w, 8.1); assert.equal(act('deploy', { where: 'home' }).ok, true); assert.ok(Math.hypot(e.x - a.x, e.z - a.z) < 100); assert.equal(act('deploy', { where: 'ay' }).ok, false); assert.equal(act('deploy', { where: 'front' }).ok, true);
  const hp = e.hp; e.hp = 40; run(w, 1); assert.ok(e.hp > 40, 'yenilenme'); void hp;
});
test('leave/join varlık ve araç çoğaltmaz; eski oturumun ayrılması yenisini silmez', () => {
  const w = mkWorld(), a = mkNation(w, 1, 0, { full: true, units: { jeep: 2 } }); quiet(w); let s = join(w, a);
  for (let i = 0; i < 12; i++) { assert.equal(sim.simAct(w, a, 'spawnVehicle', { type: 'jeep' }, s).ok, true); assert.equal(a.units.jeep, 1); run(w, 0.1); if (i % 3 === 0) sim.simAct(w, a, 'exit', {}, s); const old = s; s = i % 2 ? (sim.leavePlayer(w, old), w.sessions.delete(1), join(w, a)) : join(w, a); sim.leavePlayer(w, old); sim.leavePlayer(w, old); run(w, 0.1); assert.equal(count(a, w, 'jeep'), 2); assert.equal([...w.ents.values()].filter((e) => e.pid === 1).length, 1); assert.ok(w.ents.get(s.entId)); }
});

// ---------- Araçlar ----------
test('araç çağır/in/bin/depola: stok korunur, uzaktan depolanmaz, müttefik aracına binilir', () => {
  const w = mkWorld(), a = mkNation(w, 1, 0, { full: true, units: { jeep: 1, fighter: 1, patrol: 1, heli: 1, destroyer: 1 } }), b = mkNation(w, 2, 1); quiet(w); const s = join(w, a), s2 = join(w, b), act = (q, o = {}, ses = s) => sim.simAct(w, w.nations.get(ses.nationId), q, o, ses);
  for (const t of ['jeep', 'fighter', 'patrol', 'heli', 'destroyer']) { const r = act('spawnVehicle', { type: t }); assert.equal(r.ok, true, t + (r.err || '')); assert.equal(s.entId, 0); const v = w.ents.get(s.vehId); assert.equal(v.type, t); assert.equal(a.units[t], 0); assert.equal(act('spawnVehicle', { type: t }).ok, false); if (t === 'fighter') assert.ok(v.flags & 32); run(w, 0.3); assert.equal(last(s, 'you').you.vehType, t); const q = act('storeVehicle'); assert.equal(q.ok, true, t + (q.err || '')); assert.equal(a.units[t], 1); assert.ok(foot(w, s)); assert.equal(count(a, w, t), 1); }
  assert.equal(act('spawnVehicle', { type: 'cargo' }).ok, false); assert.equal(act('spawnVehicle', { type: 'tank' }).ok, false); act('spawnVehicle', { type: 'jeep' }); const v = w.ents.get(s.vehId); assert.equal(act('exit').ok, true); assert.equal(v.driver, 0); assert.ok(Math.hypot(foot(w, s).x - v.x, foot(w, s).z - v.z) < 6);
  const e2 = foot(w, s2); e2.x = v.x + 3; e2.y = v.y; e2.z = v.z; assert.equal(act('enter', { id: v.id }, s2).ok, false); rel(w, a, b, 'ally'); assert.equal(act('enter', { id: v.id }, s2).ok, true); assert.equal(act('enter', { id: v.id }).ok, false, 'dolu'); assert.equal(v.nationId, 2); sim.leavePlayer(w, s2); assert.equal(a.units.jeep, 1, 'müttefik çıkınca sahibine döner'); assert.equal(count(a, w, 'jeep'), 1);
  act('spawnVehicle', { type: 'jeep' }); act('exit'); assert.equal(a.units.jeep, 0); run(w, 299); assert.equal(a.units.jeep, 0); run(w, 3); assert.equal(a.units.jeep, 1, '5 dk sonra stoğa'); assert.equal(count(a, w, 'jeep'), 1);
});
test('uçak: sert çakılma patlatır, yumuşak iniş geçer; havada atlayan paraşütle iner, araç kaybolur', () => {
  const fly = (vy, h) => { const w = mkWorld(), a = mkNation(w, 1, 0, { full: true, units: { fighter: 1 } }); quiet(w); const s = join(w, a); sim.simAct(w, a, 'spawnVehicle', { type: 'fighter' }, s); const e = w.ents.get(s.vehId); w.time += 1; e.protUntil = 0; let y = h, z = e.z; e.y = y; simOf(w).players.get(1).lastAgl = 50; run(w, h / -vy + 0.3, () => { if (e.removed) return; y = Math.max(LAND_Y, y + vy * DT); z -= 60 * DT; sim.handleMove(w, s, moveMsg(e, [e.x, y, z], [0, y > LAND_Y ? vy : 0, -60], { f: 32 })); }); return { w, a, s, e }; };
  assert.equal(fly(-25, 40).e.removed, true); const o = fly(-3, 8); assert.equal(o.e.removed, false); assert.equal(o.e.hp, o.e.maxHp);
  const w = mkWorld(), a = mkNation(w, 1, 0, { full: true, units: { fighter: 1 } }); quiet(w); const s = join(w, a); sim.simAct(w, a, 'spawnVehicle', { type: 'fighter' }, s); const v = w.ents.get(s.vehId); v.y = 400; v.vz = -150; assert.equal(sim.simAct(w, a, 'exit', {}, s).ok, true); const f = foot(w, s); assert.ok(f.flags & 256); assert.ok(f.y > 390); run(w, 15); assert.equal(v.removed, true); assert.equal(a.units.fighter, 0); assert.equal(count(a, w, 'fighter'), 0);
});
test('kara aracı derin suda hasar alır; gemi karaya çıkamaz', () => {
  const w = mkWorld(), a = mkNation(w, 1, 0, { full: true, units: { jeep: 1, patrol: 1 } }); quiet(w); const s = join(w, a); sim.simAct(w, a, 'spawnVehicle', { type: 'jeep' }, s); const v = w.ents.get(s.vehId); v.x = a.x + 212; v.z = a.z; v.y = -1.6; assert.ok(groundY(w, v.x, v.z) < -1.3); run(w, 2); assert.ok(v.hp < v.maxHp); run(w, 5); assert.equal(v.removed, true); assert.equal(s.vehId, 0); run(w, 6); assert.ok(s.entId);
  sim.simAct(w, a, 'spawnVehicle', { type: 'patrol' }, s); const p = w.ents.get(s.vehId); w.time += 1; let x = p.x, dir = Math.sign(a.x - p.x); run(w, 20, () => { x += dir * 20 * DT; sim.handleMove(w, s, moveMsg(p, [x, 0, p.z], [dir * 20, 0, 0])); }); assert.ok(p.removed || groundY(w, p.x, p.z) < 0);
});
test('ikmal: üretim binası yanında tamir ve cephane, uzakta yok', () => {
  const w = mkWorld(), a = mkNation(w, 1, 0, { full: true, units: { tank: 1 } }); quiet(w); const s = join(w, a); sim.simAct(w, a, 'spawnVehicle', { type: 'tank' }, s); const v = w.ents.get(s.vehId); v.hp = 900; v.ammo.tank_cannon = 0; run(w, 10); assert.ok(v.hp > 1300 && v.hp < 1800); assert.ok(v.ammo.tank_cannon > 10); const h = v.hp; v.x = 0; v.z = 0; run(w, 5); assert.equal(v.hp, h);
});

// ---------- Hava savunma ----------
function samRun({ flare = false, alt = 300, dist = 1500, radar = true, status = 'war', turn = 0 } = {}) {
  const w = mkWorld(), a = mkNation(w, 1, 0), c = mkNation(w, 3, 2, { isAI: true, full: true, extra: [bld('sam', 14, 9), ...(radar ? [bld('radar', 10, 9)] : [])] }); quiet(w); rel(w, a, c, status); const d = Math.hypot(c.x, c.z), ux = c.x / d, uz = c.z / d; // cephe dışından yaklaş
  const t = dummy(w, 'fighter', a, c.x + ux * dist, alt, c.z + uz * dist, Math.atan2(ux, uz)); t.vx = -ux * 200; t.vz = -uz * 200; let fired = 0, an = 0; run(w, dist / 200 + 4, (i) => { if (t.removed) return; if (turn) { an += turn * DT; } const c1 = Math.cos(an), s1 = Math.sin(an); t.vx = (-ux * c1 - uz * s1) * 200; t.vz = (-uz * c1 + ux * s1) * 200; t.x += t.vx * DT; t.z += t.vz * DT; for (const m of simOf(w).guided) if (m.wid === 'sam_missile' && !m.c1) { m.c1 = 1; fired++; } if (flare && i % 26 === 0) dropFlares(w, t); }); return { t, fired, w };
}
test('SAM düz uçan hedefi vurur; barışta ateş etmez; flare bazen kandırır; alçaktan geç görülür', () => {
  const o = samRun(); assert.ok(o.fired >= 1); assert.ok(o.t.hp < o.t.maxHp, 'isabet'); assert.equal(samRun({ status: 'peace' }).fired, 0); assert.equal(samRun({ status: 'ally' }).fired, 0);
  let clean = 0, fooled = 0, lost = 0; for (let i = 0; i < 24; i++) { const p = samRun(), q = samRun({ flare: true }); clean += p.t.maxHp - p.t.hp; lost += q.t.maxHp - q.t.hp; if (q.t.hp === q.t.maxHp) fooled++; } assert.ok(clean > 24 * 400, `flaresiz toplam hasar ${clean}`); assert.ok(lost < clean * 0.85, `${lost} < ${clean}`); assert.ok(fooled > 0 && fooled < 24, `kandırılan ${fooled}`);
  assert.ok(samRun({ alt: 45, dist: 1300 }).fired <= samRun({ alt: 300, dist: 1300 }).fired);
});
test('uçaksavar alçak helikopteri hasarlar, korugan piyadeyi vurur, kalkanla ilgisi yok', () => {
  const w = mkWorld(), a = mkNation(w, 1, 0), c = mkNation(w, 3, 2, { isAI: true, full: true, extra: [bld('flak', 8, 8), bld('bunker', 8, 14)] }); quiet(w); rel(w, a, c, 'war'); const h = dummy(w, 'heli', a, c.x - 160, 90, c.z - 350); h.hp = h.maxHp = 5000; h.vx = 20; const m = dummy(w, 'rifleman', a, c.x - 185, 2.2, c.z + 10); m.hp = m.maxHp = 1e4; run(w, 12, () => { h.x += h.vx * DT; }); assert.ok(h.hp < 4700, `heli ${h.hp}`); assert.ok(m.hp < 9900, `asker ${m.hp}`);
});
test('radar temasları: radarla uzaktan, radarsız yalnız yakın; alçaktan yarı menzil', () => {
  const see = (radar, y, d) => { const w = mkWorld(), a = mkNation(w, 1, 0, { score: 5000, full: true, extra: radar ? [bld('radar', 10, 9)] : [] }), b = mkNation(w, 2, 5); quiet(w); const s = join(w, a); dummy(w, 'fighter', b, a.x + (a.x > 0 ? d : -d), y, a.z); run(w, 1.3); return (last(s, 'contacts')?.list.length || 0) > 0; };
  assert.equal(see(true, 300, 1800), true); assert.equal(see(false, 300, 1800), false); assert.equal(see(true, 40, 1800), false); assert.equal(see(true, 40, 850), true); assert.equal(see(false, 300, 500), true);
});
test('füze G sınırı: aam düz hedefi vurur; agm binaya, torpido gemiye çarpar', () => {
  const { w, a, b } = duel(); rel(w, a, b, 'war'); const s = dummy(w, 'fighter', a, 0, 500, 0), t = dummy(w, 'fighter', b, 200, 520, -1800); t.vx = 220; launch(w, 'aam', 0, 500, -10, 0, 0, -1, 0, 0, -200, src(s, 'aam'), 1, { id: t.id }); run(w, 6, () => { if (!t.removed) t.x += t.vx * DT; }); assert.ok(t.hp < 250, `aam ${t.hp}`);
  const c = mkNation(w, 3, 2, { isAI: true, full: true }); rel(w, a, c, 'war'); const oil = c.buildings.find((q) => q.type === 'oil'); launch(w, 'agm', c.x - 1500, 300, c.z, 1, 0, 0, 150, 0, 0, src(s, 'agm'), 1, { b: oil, n: c }); run(w, 10); assert.ok(oil.hp <= 0, `agm ${oil.hp}`);
  const sh = dummy(w, 'destroyer', b, 600, 0, 0, 0); launch(w, 'torpedo', 600, 0, 300, 0, 0, -1, 0, 0, 0, src(s, 'torpedo'), 1); run(w, 12); near(sh.maxHp - sh.hp, 2200, 1); assert.equal(simOf(w).guided.length, 0);
});

// ---------- Cephe ----------
test('cephe: asker sayısı sınırda, takımlar birbirini vurur, yeni oyuncu ilk 2 dakikada para kazanır', () => {
  let earned = 0, deaths = 0; const N = 6;
  for (let k = 0; k < N; k++) {
    const w = mkWorld(), a = mkNation(w, 1, 0); for (let i = 0; i < 5; i++) mkNation(w, 10 + i, 1 + i, { isAI: true }); const s = join(w, a), S = simOf(w); let max = 0, hold = 0;
    // Vasat bir oyuncu: 90 m içinde gördüğüne 0.6 sn sonra seriyle ateş eder, yoksa en yakın düşmana yürür
    run(w, 120, () => {
      max = Math.max(max, S.units.filter((u) => u.role === 'front' && u.cls === 'soldier').length); const e = foot(w, s); if (!e) { hold = 0; return; } let t = null, bd = 1e9; for (const u of S.units) { if (u === e || u.cls !== 'soldier') continue; const d = Math.hypot(u.x - e.x, u.z - e.z); if (d < bd) { bd = d; t = u; } } if (!t) return;
      const sees = bd < 90 && los(w, e.x, e.y + 1.5, e.z, t.x, t.y + 1.1, t.z); hold = sees ? hold + DT : 0; const p = S.players.get(1); if (p.mag.rifle === 0) sim.handleReload(w, s);
      if (sees) { if (hold > 0.6 && w.tick % 24 < 8) { leadAim(e.x, e.y + 1.5, e.z, t.x, t.y + 1.05, t.z, t.vx, 0, t.vz, 700, 1); const j = () => (Math.random() - 0.5) * 0.034; sim.handleFire(w, s, { w: 'rifle', o: [e.x, e.y + 1.5, e.z], d: [AIM.x + j(), AIM.y + j(), AIM.z + j()] }); } sim.handleMove(w, s, moveMsg(e, [e.x, e.y, e.z])); }
      else { const d = bd || 1, a0 = Math.atan2(t.z - e.z, t.x - e.x) + (w.tick % 200 < 60 ? 1 : 0), x = e.x + Math.cos(a0) * 5 * DT, z = e.z + Math.sin(a0) * 5 * DT; void d; sim.handleMove(w, s, moveMsg(e, [x, groundY(w, x, z), z], [Math.cos(a0) * 5, 0, Math.sin(a0) * 5])); }
    }); assert.ok(max >= 14 && max <= 40, `asker ${max}`); assert.ok(S.front.kills > 0); earned += a.money > 0 ? 1 : 0; deaths += a.stats.deaths; w.money = a.money;
  } console.log(`  yeni oyuncu: ${earned}/${N} denemede para kazandı, ortalama ölüm ${(deaths / N).toFixed(1)}`); assert.ok(earned >= N - 2, `kazanan ${earned}`); /* nişan rastgele: altıda iki şanssız deneme olağan */ assert.ok(deaths / N <= 5);
});
test('ikmal uçağı sandık bırakır, oyuncu alınca ödül', () => {
  const { w, a, s, e } = armed(); simOf(w).supplyAt = w.time + 1; run(w, 45, () => { e.hp = 100; e.x = 250; e.y = 60; e.z = 250; }); const c = simOf(w).crates; assert.ok(c.length >= 3 && c.length <= 5, String(c.length)); assert.ok(w.log.some((m) => m.t === 'banner')); run(w, 45, () => { e.x = 250; e.z = 250; }); a.money = 0; const q = c[0]; assert.equal(q.fall, false); const n = c.length; e.x = q.x; e.y = q.y; e.z = q.z; run(w, 0.1); assert.equal(simOf(w).crates.length, n - 1); simOf(w).supplyAt = 1e18; assert.ok(a.money >= 250 && a.money <= 900); run(w, 300); assert.equal(simOf(w).crates.length, 0); assert.equal([...w.ents.values()].filter((u) => u.type === 'cargo').length, 0); void s;
});

// ---------- Garnizon ve baskın ----------
test('garnizon stoktan çıkar, ölünce düşer, izlenmeyince döner', () => {
  const w = mkWorld(), a = mkNation(w, 1, 0, { score: 1e4 }), c = mkNation(w, 3, 1, { isAI: true, full: true, units: { rifleman: 20, tank: 3, jeep: 4, patrol: 4, heli: 3, fighter: 2 } }); quiet(w); const s = join(w, a), e = foot(w, s); rel(w, a, c, 'war'); const hold = () => { if (!e.removed) { e.x = c.x + 330; e.z = c.z; e.y = 2.2; e.hp = 100; } }; run(w, 12, hold);
  const g = () => [...w.ents.values()].filter((u) => u.role === 'garrison'), by = (f) => g().filter(f).length; assert.ok(by((u) => u.cls === 'soldier') >= 6 && by((u) => u.cls === 'soldier') <= 10); assert.ok(by((u) => u.cls === 'land') >= 1 && by((u) => u.cls === 'land') <= 4); assert.ok(by((u) => u.def.branch === 'air') <= 2); assert.equal(c.units.rifleman, 20);
  const v = g().find((u) => u.cls === 'soldier'); hurt(w, v, 1e4, src(e, 'rifle')); assert.equal(c.units.rifleman, 19); if (!e.removed) { e.x = 0; e.z = 0; } a.x; run(w, 0.1); sim.leavePlayer(w, s); run(w, 3); assert.equal(g().length, 0); assert.equal(c.units.rifleman, 19);
});
test('gemi rotası adaların çevresinden dolaşır', () => {
  const w = mkWorld(); for (let i = 0; i < 18; i++) mkNation(w, i + 1, i, { isAI: true, full: true }); const a = w.nations.get(1), b = w.nations.get(4); let x = a.x * 1.28, z = a.z * 1.28 , gx = b.x * 1.3, gz = b.z * 1.3, k = 0; for (; k < 9000 && Math.hypot(gx - x, gz - z) > 40; k++) { const r = shipRoute(w, x, z, gx, gz), d = Math.hypot(r.x - x, r.z - z) || 1; x += (r.x - x) / d * 2; z += (r.z - z) / d * 2; assert.ok(groundY(w, x, z) < -5, `karaya oturdu ${x},${z}`); } assert.ok(Math.hypot(gx - x, gz - z) <= 40, `varamadı ${k}`);
});
const sum = (o) => Object.values(o).reduce((p, c) => p + c, 0);
test('baskın uçtan uca (izlenmeden): stok düşer, bina hasarı, kalanlar döner, birlik çoğalmaz', () => {
  const w = mkWorld(), a = mkNation(w, 1, 0, { isAI: true, full: true, units: { rifleman: 10, tank: 4, landing: 2, bomber: 2 } }), b = mkNation(w, 2, 1, { isAI: true, full: true, units: { rifleman: 5 } }); quiet(w); const act = (o) => sim.simAct(w, a, 'raid', o, null);
  assert.equal(act({ to: 2, units: { tank: 1 } }).ok, false, 'savaş yok'); rel(w, a, b, 'war'); for (const u of [{}, { tank: -1 }, { tank: 1.5 }, { tank: 99 }, { cargo: 1 }, { __proto__: null, hq: 1 }]) assert.equal(act({ to: 2, units: u }).ok, false); assert.equal(act({ to: 1, units: { tank: 1 } }).ok, false); b.shieldUntil = w.time + 5; assert.equal(act({ to: 2, units: { tank: 1 } }).ok, false); b.shieldUntil = 0;
  const hp0 = b.buildings.reduce((p, q) => p + q.hp, 0); assert.equal(act({ to: 2, units: { rifleman: 6, tank: 3, landing: 1, bomber: 1 } }).ok, true); assert.equal(sum(a.units), 7); let state = new Set(); run(w, 520, () => { for (const r of simOf(w).raids) state.add(r.state); }); assert.ok(state.has('out') && state.has('attack') && state.has('return')); assert.equal(simOf(w).raids.length, 0); assert.ok(b.buildings.reduce((p, q) => p + q.hp, 0) < hp0); assert.ok(sum(a.units) >= 7 && sum(a.units) <= 18, JSON.stringify(a.units)); assert.equal(w.ents.size, 0);
});
test('baskın uçtan uca (izlenirken): gemi yanaşır, asker iner, uçak saldırır, dönenler stokta; geri çağırma', () => {
  const w = mkWorld(), a = mkNation(w, 1, 0, { isAI: true, full: true, units: { rifleman: 12, jeep: 1, landing: 1, patrol: 1, bomber: 1, heli: 1, destroyer: 1 } }), b = mkNation(w, 2, 1, { full: true, score: 1e4 }); for (const q of b.buildings) q.hp = q.maxHp *= 4; quiet(w); rel(w, a, b, 'war'); const s = join(w, b), r = sim.simAct(w, a, 'raid', { to: 2, units: { ...a.units } }, null); assert.equal(r.ok, true); assert.equal(sum(a.units), 0); const seen = {}, hp0 = b.buildings.reduce((p, q) => p + q.hp, 0); let landed = 0, max = 0, bombs = 0;
  run(w, 230, () => { const e = foot(w, s); if (e) { e.hp = e.maxHp; } let n = 0; for (const u of simOf(w).units) if (u.role === 'raid') { n++; seen[u.type] = 1; if (u.cls === 'soldier') landed = Math.max(landed, 1); if (u.cls === 'land' || u.cls === 'soldier') assert.ok(groundY(w, u.x, u.z) > 0, 'karada'); if (u.cls === 'sea') assert.ok(groundY(w, u.x, u.z) < 0.5, `${u.type} suda ${groundY(w, u.x, u.z)}`); } max = Math.max(max, n); for (const m of simOf(w).guided) if (m.type === 'bomb') bombs++; });
  assert.ok(seen.landing && seen.rifleman && seen.bomber && seen.heli && seen.destroyer && seen.patrol && seen.jeep, JSON.stringify(seen)); assert.ok(bombs > 0, 'bomba'); assert.ok(b.buildings.reduce((p, q) => p + q.hp, 0) < hp0); assert.ok(s.msgs.some((m) => m.t === 'raids' && m.list.length)); assert.ok(s.msgs.some((m) => m.t === 'banner')); const rd = simOf(w).raids[0]; if (rd) { const left = sum(rd.units); sim.simAct(w, a, 'recallRaid', { id: rd.id }, null); run(w, 340, () => { const e = foot(w, s); if (e) e.hp = e.maxHp; }); assert.equal(simOf(w).raids.length, 0); assert.ok(sum(a.units) <= left); } assert.ok(sum(a.units) <= 18); assert.equal([...w.ents.values()].filter((e) => e.role === 'raid').length, 0);
});

// ---------- Görüntü ----------
test('snapshot: ilgi alanı, duran varlık seyrek, gone doğru', () => {
  const { w, b, s, e } = armed(); const near1 = dummy(w, 'rifleman', b, 100, SKY, 0), far = dummy(w, 'rifleman', b, 1100, SKY, 0), plane = dummy(w, 'fighter', b, 3500, 500, 0); run(w, 0.05); let m = sim.buildSnapshot(w, s); const ids = m.e.map((r) => decodeEnt(r).id); assert.ok(ids.includes(e.id) && ids.includes(near1.id) && ids.includes(plane.id) && !ids.includes(far.id));
  let sent = 0; run(w, 3, () => { if (sim.buildSnapshot(w, s).e.some((r) => r[0] === near1.id)) sent++; }); assert.ok(sent <= 10, `duran ${sent}`); sent = 0; run(w, 1, () => { near1.x += 0.1; if (sim.buildSnapshot(w, s).e.some((r) => r[0] === near1.id)) sent++; }); assert.ok(sent >= 18); near1.x = 1200; run(w, 0.05); assert.deepEqual(sim.buildSnapshot(w, s).gone, [near1.id]); hurt(w, plane, 1e5, null); assert.deepEqual(sim.buildSnapshot(w, s).gone, [plane.id]); assert.deepEqual(sim.buildSnapshot(w, s).gone, []);
});
test('oturum değişkenleri ve bozuk girdiler benzetimi düşürmez', () => {
  const { w, a, s } = armed(); for (const m of [null, undefined, {}, { w: 'rifle' }, { w: 5, o: 1, d: 2 }, { id: 'x', p: {} }]) for (const f of ['handleMove', 'handleFire', 'handleReload', 'handleWeapon', 'handleFlare']) sim[f](w, s, m); sim.handleMove(w, { accountId: 99, nationId: 1 }, {}); for (const q of ['spawnVehicle', 'storeVehicle', 'enter', 'exit', 'deploy', 'raid', 'recallRaid', 'yok']) assert.equal(sim.simAct(w, a, q, undefined, s).ok, false); assert.equal(sim.simAct(w, a, 'exit', {}, null).ok, false); void UNITS; void WEAPONS; void quatFromYaw;
});
