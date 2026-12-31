import test from 'node:test';
import assert from 'node:assert/strict';
import * as F from '../shared/physics/index.js';
import { UNITS } from '../shared/config.js';
import { FRONT_BOXES, frontHeight, frontSpawn } from '../shared/terrain.js';
import { mulberry32 } from '../shared/geom.js';

const G = 9.81, SKY = { heightAt: () => -14 }, FLAT = { heightAt: () => 2.2 }, DT = 1 / 60;
const speed = (s) => Math.hypot(s.vx, s.vy, s.vz), info = (t, m) => t.diagnostic(m);
const finite = (s) => { for (const k in s) if (typeof s[k] === 'number') assert.ok(Number.isFinite(s[k]), k + '=' + s[k]); };
const plane = (type, v, o = {}) => F.createPlane(type, { y: 1500, vz: -v, rpm: 1, gear: 0, ...o });
const airCtl = (o = {}) => ({ ...F.newPlaneCtl(), gear: false, throttle: 0.6, ...o });
/** Doğru yatayda uçuran basit pilot: irtifa tutar; phi: yatış */
function pilot(s, c, alt, phi = 0) {
  const e = F.toYPR(s), vs = Math.max(-15, Math.min(15, (alt - s.y) * 0.3)); c.rollRate = 2.5 * (phi + e.roll);
  c.n = (1 + (vs - s.vy) * 0.06) / Math.max(0.2, Math.cos(e.roll));
}

for (const type of ['fighter', 'bomber']) {
  const P = F.PLANES[type], m = P.m;
  test(type + ': düz uçuşta kaldırma = ağırlık', (t) => {
    const s = plane(type, 170), c = airCtl(); for (let i = 0; i < 60 * 40; i++) { pilot(s, c, 1500); F.stepPlane(s, c, SKY, DT); }
    const rho = F.airDensity(s.y), cl = P.cl0 + P.cla * s.alpha + P.flapCl * s.flap, L = 0.5 * rho * s.tas ** 2 * P.S * cl * (1 + 0.25 * s.mach ** 2);
    assert.ok(Math.abs(L / (m * G) - 1) < 0.05, 'L/W ' + L / (m * G)); assert.ok(Math.abs(s.y - 1500) < 6); assert.ok(Math.abs(s.g - 1) < 0.04);
    info(t, `L/W ${(L / m / G).toFixed(3)}, hücum açısı ${(s.alpha * 57.3).toFixed(1)}°, hız ${s.tas.toFixed(0)} m/s`);
  });
  test(type + ': süzülüş oranı makul, motorsuz enerji artmaz', (t) => {
    const s = plane(type, 120, { y: 3000, rpm: 0 }), c = airCtl({ engine: false, throttle: 0, flap: 0 }), E = () => 0.5 * m * speed(s) ** 2 + m * G * s.y;
    let e0 = E(), best = 0, y0 = 0, z0 = 0;
    for (let i = 0; i < 60 * 60; i++) {
      const v = s.tas, e = F.toYPR(s); c.rollRate = 2.5 * e.roll; const want = -0.1 + (v - (type === 'fighter' ? 105 : 95)) * 0.006; c.n = 1 + (want * v - s.vy) * 0.03;
      F.stepPlane(s, c, SKY, DT); const e1 = E(); assert.ok(e1 <= e0 + m * G * 0.02, 'enerji arttı ' + (e1 - e0)); e0 = e1; if (i === 60 * 20) { y0 = s.y; z0 = s.z; }
    }
    best = (z0 - s.z) / (y0 - s.y); info(t, 'süzülüş oranı ' + best.toFixed(1)); assert.ok(best > 5 && best < 14, String(best));
  });
  test(type + ': 1 g stall hızı formülle uyumlu', (t) => {
    for (const flap of [0, 1]) {
      const s = plane(type, 95, { flap }), c = airCtl({ assist: false, throttle: 0.1, flap }); let vs = 0;
      for (let i = 0; i < 60 * 90; i++) { const e = F.toYPR(s); c.roll = Math.max(-1, Math.min(1, e.roll * 2)); c.pitch = Math.max(-0.4, Math.min(1, -s.vy * 0.12 - s.wx * 0.8 + (s.integ = Math.max(0, Math.min(1, (s.integ || 0) - s.vy * 0.0025))))); F.stepPlane(s, c, SKY, DT); if (s.stall) { vs = s.tas; break; } }
      const th = F.planeStallSpeed(type, flap, s.y); info(t, `flap ${flap}: ${vs.toFixed(1)} m/s (${(vs * 3.6).toFixed(0)} km/sa), formül ${th.toFixed(1)}`);
      assert.ok(vs > 0 && Math.abs(vs / th - 1) < 0.12, `${vs} / ${th}`);
    }
  });
  test(type + ': yatışlı dönüş yarıçapı v²/(g tan φ)', (t) => {
    for (const phi of [0.6, 1.05]) {
      const s = plane(type, 170), c = airCtl({ throttle: 0.8 }); for (let i = 0; i < 60 * 25; i++) { pilot(s, c, 1500, phi); F.stepPlane(s, c, SKY, DT); }
      const h0 = Math.atan2(s.vx, s.vz); let v = 0; for (let i = 0; i < 120; i++) { pilot(s, c, 1500, phi); F.stepPlane(s, c, SKY, DT); v += Math.hypot(s.vx, s.vz) / 120; }
      let d = Math.abs(Math.atan2(s.vx, s.vz) - h0); if (d > Math.PI) d = 2 * Math.PI - d; const R = v / (d / 2), th = v * v / (G * Math.tan(phi));
      info(t, `φ=${(phi * 57.3).toFixed(0)}° R=${R.toFixed(0)} m, formül ${th.toFixed(0)} m`); assert.ok(Math.abs(R / th - 1) < 0.08, R + ' ' + th);
    }
  });
  test(type + ': azami hız config değerini aşmaz', (t) => {
    let top = 0; for (const y of [300, 3000, 7000]) { const s = plane(type, 200, { y }), c = airCtl({ throttle: 1, burner: true }); for (let i = 0; i < 60 * 150; i++) { pilot(s, c, y); F.stepPlane(s, c, SKY, DT); } top = Math.max(top, speed(s)); info(t, `${y} m: ${speed(s).toFixed(0)} m/s`); }
    const s = plane(type, 220, { y: 6000 }), c = airCtl({ throttle: 1, burner: true }); let mx = 0; for (let i = 0; i < 60 * 14; i++) { F.flyToward(s, 0, -0.9, -0.436, c); F.stepPlane(s, c, SKY, DT); mx = Math.max(mx, speed(s)); }
    info(t, 'dalışta ' + mx.toFixed(0)); assert.ok(mx <= UNITS[type].speed + 1e-6); assert.ok(top > UNITS[type].speed * 0.9 && top <= UNITS[type].speed);
  });
  test(type + ': kalkış mesafesi < 215 m', (t) => {
    for (const assist of [true, false]) {
      const s = F.createPlane(type, { y: 2.2 }), c = { ...F.newPlaneCtl(), assist, throttle: 1, burner: true }; let roll = 0;
      for (let i = 0; i < 60 * 20; i++) { c.pitch = speed(s) > F.planeStallSpeed(type, 1) * 0.95 ? 0.8 : 0; F.stepPlane(s, c, FLAT, DT); if (!s.ground && s.y > 2.4) { roll = -s.z; break; } }
      info(t, `${assist ? 'assist' : 'doğrudan'}: ${roll.toFixed(0)} m, ${speed(s).toFixed(0)} m/s`); assert.ok(roll > 60 && roll < 215, String(roll)); assert.equal(s.crash, null);
      for (let i = 0; i < 60 * 8; i++) { c.pitch = 0.1; F.stepPlane(s, c, FLAT, DT); } assert.ok(s.y > 30, 'tırmandı ' + s.y);
    }
  });
  test(type + ': 30/60/144 fps aynı sonuç', () => {
    const out = [30, 60, 144].map((fps) => { const s = plane(type, 180), c = airCtl(), n = fps * 12, r = {}; for (let i = 0; i < n; i++) { const T = Math.floor(i / fps * 2 + 1e-9); c.pitch = [0.3, 0, -0.1, 0.5][T % 4]; c.roll = [0, 0.4, -0.4][T % 3]; F.stepPlane(s, c, { ...SKY, wind: [8, 3], turb: 0.6 }, 1 / fps); } return F.renderPose(s, r); });
    for (const o of out.slice(1)) assert.ok(Math.hypot(o.x - out[0].x, o.y - out[0].y, o.z - out[0].z) < 6, JSON.stringify(out));
  });
  test(type + ': 10 dakika rastgele kumanda, NaN yok', () => {
    const rnd = mulberry32(5), s = plane(type, 180), e = { ...SKY, wind: [12, -5], turb: 1 }, c = airCtl();
    for (let i = 0; i < 60 * 600; i++) {
      if (i % 45 === 0) Object.assign(c, { pitch: rnd() * 2 - 1, roll: rnd() * 2 - 1, yaw: rnd() * 2 - 1, throttle: rnd(), burner: rnd() > 0.5, assist: rnd() > 0.5, gear: rnd() > 0.7, airbrake: rnd() > 0.7 ? 1 : 0, coord: rnd() > 0.3 });
      F.stepPlane(s, c, e, DT); if (s.y < 100) { s.y = 4000; s.crash = null; } finite(s); assert.ok(speed(s) <= P.vmax + 1e-6);
    }
    assert.ok(Math.abs(Math.hypot(s.qx, s.qy, s.qz, s.qw) - 1) < 1e-9);
  });
  test(type + ': fare otopilotu hedef yöne oturur, G sınırını korur', (t) => {
    for (const d of [[1, 0, 0], [0.1, 0.05, -1], [0, -0.3, -1], [-0.7, 0.3, 0.7]]) {
      const l = Math.hypot(...d), s = plane(type, 200, { y: 4000 }), c = airCtl({ throttle: 1 }); let a = 9, mg = 0, when = 0; for (let i = 0; i < 60 * 26; i++) { a = F.flyToward(s, d[0] / l, d[1] / l, d[2] / l, c); F.stepPlane(s, c, SKY, DT); mg = Math.max(mg, s.g); if (a > 0.05) when = i / 60; }
      info(t, `${d}: ${when.toFixed(1)} sn, en çok ${mg.toFixed(1)} g`); assert.ok(a < 0.03, 'hata ' + a); assert.ok(mg < P.gmax + 0.9);
    }
  });
  test(type + ': iniş ve fren', (t) => {
    const s = F.createPlane(type, { y: 12, vz: -62, vy: -2.5, rpm: 0.4, flap: 1, pitch: 0.12 }), c = { ...F.newPlaneCtl(), throttle: 0.12 }; let td = null;
    for (let i = 0; i < 60 * 40; i++) { if (!s.ground && td == null) { c.n = 1 + (-2 - s.vy) * 0.15; c.rollRate = 2 * F.toYPR(s).roll; } else { td ??= s.z; c.n = null; c.rollRate = null; c.throttle = 0; c.brake = 1; c.airbrake = 1; } F.stepPlane(s, c, FLAT, DT); }
    info(t, `teker sonrası durma ${(td - s.z).toFixed(0)} m`); assert.equal(s.crash, null); assert.ok(speed(s) < 0.3); assert.ok(Math.abs(s.y - 2.2) < 0.12, 'y ' + s.y); assert.ok(td - s.z < 420);
  });
}
test('stall: çekince ayrılır, bırakınca toparlar (histerezis)', () => {
  const s = plane('fighter', 100, { y: 3000 }), c = airCtl({ assist: false, throttle: 0.3, pitch: 1 }); let st = 0, bf = 0; for (let i = 0; i < 60 * 6; i++) { F.stepPlane(s, c, SKY, DT); st += s.stall; bf = Math.max(bf, s.buffet); }
  assert.ok(st > 10, 'stall yok'); assert.ok(bf > 0.3); c.pitch = 0; c.throttle = 1; for (let i = 0; i < 60 * 15; i++) F.stepPlane(s, c, SKY, DT); assert.equal(s.stall, false); assert.ok(s.tas > 80);
});

test('helikopter: assist rüzgârda asılı kalır', (t) => {
  const s = F.createHeli({ y: 60, vz: -12 }), c = F.newHeliCtl(), e = { ...SKY, wind: [6, 2], turb: 0.3 }; for (let i = 0; i < 60 * 25; i++) F.stepHeli(s, c, e, DT);
  const x = s.x, y = s.y, z = s.z; for (let i = 0; i < 60 * 20; i++) F.stepHeli(s, c, e, DT); const d = Math.hypot(s.x - x, s.z - z); info(t, `20 sn'de kayma ${d.toFixed(1)} m, irtifa farkı ${(s.y - y).toFixed(2)} m`);
  assert.ok(d < 30 && Math.abs(s.y - y) < 1.5); assert.ok(Math.abs(F.toYPR(s).roll) < 0.2);
});
test('helikopter: tırmanma, azami hız, yer etkisi, autorotation', (t) => {
  const s = F.createHeli({ y: 2.2, rpm: 1 }), c = { ...F.newHeliCtl(), climb: 1 }; for (let i = 0; i < 600; i++) F.stepHeli(s, c, FLAT, DT); info(t, 'tırmanma ' + s.vy.toFixed(1) + ' m/s'); assert.ok(s.vy > 7 && s.y > 50 && !s.crash);
  c.climb = 0; c.pitch = -1; for (let i = 0; i < 60 * 40; i++) F.stepHeli(s, c, FLAT, DT); info(t, 'azami ' + speed(s).toFixed(1) + ' m/s, devir ' + s.rpm.toFixed(2)); assert.ok(speed(s) > 62 && speed(s) <= 75.01); assert.ok(s.y > 40);
  // motor durur: rotor devri korunur, sağ inilir
  const h = F.createHeli({ y: 400, vz: -30 }), k = { ...F.newHeliCtl(), engine: false, pitch: -0.4 }; let mr = 1, sink = 0;
  for (let i = 0; i < 60 * 120 && !h.ground; i++) { const a = h.y - 2.2; if (a < 28) { k.climb = 1; k.pitch = 0; } F.stepHeli(h, k, FLAT, DT); if (a > 60) { mr = Math.min(mr, h.rpm); sink = h.vy; } }
  info(t, `autorotation: en düşük devir ${mr.toFixed(2)}, alçalma ${sink.toFixed(1)} m/s, temas ${h.impact.toFixed(1)} m/s`); assert.ok(mr > 0.7); assert.ok(sink > -22); assert.equal(h.crash, null);
});
test('helikopter: 10 dakika rastgele, NaN yok; kare hızından bağımsız', () => {
  const rnd = mulberry32(9), s = F.createHeli({ y: 300 }), c = F.newHeliCtl(); for (let i = 0; i < 60 * 600; i++) { if (i % 40 === 0) Object.assign(c, { pitch: rnd() * 2 - 1, roll: rnd() * 2 - 1, yaw: rnd() * 2 - 1, climb: rnd() * 2 - 1, collective: rnd(), assist: rnd() > 0.4, engine: rnd() > 0.1 }); F.stepHeli(s, c, { ...SKY, wind: [5, 5], turb: 1 }, DT); if (s.y < 50) { s.y = 600; s.crash = null; } finite(s); }
  const out = [30, 144].map((f) => { const q = F.createHeli({ y: 100 }), k = { ...F.newHeliCtl(), pitch: -0.6, roll: 0.3 }; for (let i = 0; i < f * 10; i++) F.stepHeli(q, k, SKY, 1 / f); return q; }); assert.ok(Math.hypot(out[0].x - out[1].x, out[0].z - out[1].z) < 2);
});
test('kara: azami hız, fren, tank yerinde döner, duvardan geçmez, yokuş', (t) => {
  for (const type of ['jeep', 'apc', 'tank']) {
    const s = F.createLand(type, { y: 2.2 }), c = { throttle: 1, steer: 0, brake: 0 }; for (let i = 0; i < 60 * 40; i++) F.stepLand(s, c, FLAT, DT); const v = s.speed, z = s.z; c.throttle = 0; c.brake = 1; for (let i = 0; i < 600; i++) F.stepLand(s, c, FLAT, DT);
    info(t, `${type}: ${v.toFixed(1)} m/s, fren ${(z - s.z).toFixed(0)} m`); assert.ok(v > UNITS[type].speed * 0.88 && v <= UNITS[type].speed * 1.001); assert.equal(s.speed, 0); finite(s); assert.ok(Math.abs(s.y - 2.2) < 0.02);
  }
  const k = F.createLand('tank', { y: 2.2 }); for (let i = 0; i < 180; i++) F.stepLand(k, { throttle: 0, steer: 1, brake: 0 }, FLAT, DT); assert.ok(k.yaw < -1.5 && Math.hypot(k.x, k.z) < 0.5);
  const wall = { x: 0, y: 4, z: -40, yaw: 0.3, hx: 20, hy: 3, hz: 1 }, e = { ...FLAT, boxes: () => [wall] }, j = F.createLand('jeep', { y: 2.2 }); for (let i = 0; i < 900; i++) F.stepLand(j, { throttle: 1, steer: 0, brake: 0 }, e, DT); assert.ok(j.hit > 3); assert.ok(Math.sin(0.3) * j.x + Math.cos(0.3) * (j.z + 40) > 1, 'duvar geçildi');
  const hill = { heightAt: (x, z) => 3 - z * 0.3 }, u = F.createLand('tank', { y: 3 }); for (let i = 0; i < 600; i++) F.stepLand(u, { throttle: 1, steer: 0, brake: 0 }, hill, DT); assert.ok(u.z < -15 && u.pitch > 0.2, `${u.z} ${u.pitch}`);
  const sea = { heightAt: (x, z) => 2 + z * 0.1 }, w = F.createLand('jeep', { y: 2 }); for (let i = 0; i < 1200; i++) F.stepLand(w, { throttle: 1, steer: 0, brake: 0 }, sea, DT); assert.ok(sea.heightAt(w.x, w.z) > -1.3, 'denize girdi ' + sea.heightAt(w.x, w.z));
});
test('gemi: azami hız, durma mesafesi, dönüş, oturma', (t) => {
  for (const type of ['patrol', 'landing', 'destroyer']) {
    const s = F.createShip(type), c = { throttle: 1, steer: 0 }; for (let i = 0; i < 60 * 120; i++) F.stepShip(s, c, SKY, DT); const v = s.speed, z = s.z; c.throttle = -1; let i = 0; for (; i < 60 * 120 && s.speed > 0.2; i++) F.stepShip(s, c, SKY, DT); const stop = z - s.z;
    const r = F.createShip(type, { vz: -UNITS[type].speed }); let w = 0; for (let k = 0; k < 60 * 40; k++) { F.stepShip(r, { throttle: 1, steer: 1 }, SKY, DT); w = r.w; }
    info(t, `${type}: ${v.toFixed(1)} m/s, tam geri durma ${stop.toFixed(0)} m / ${(i / 60).toFixed(0)} sn, dönüş yarıçapı ${(speed(r) / -w).toFixed(0)} m`); assert.ok(v > UNITS[type].speed * 0.85 && v <= UNITS[type].speed + 0.01, String(v)); assert.ok(stop > UNITS[type].size[2] * 0.8 && stop < 700); assert.ok(w < 0); finite(s); finite(r);
  }
  const shore = { heightAt: (x, z) => Math.max(-14, -14 + Math.max(0, -z - 200) * 0.2) }, s = F.createShip('destroyer'); for (let i = 0; i < 60 * 90; i++) F.stepShip(s, { throttle: 1, steer: 0 }, shore, DT); assert.ok(s.aground); assert.ok(s.z > -245 + 40 - 60, 'karaya çıktı ' + s.z);
});
test('asker: duvardan geçmez, kutuya çıkar, zıplar, yüzer, paraşüt', (t) => {
  const wall = { x: 0, y: 3.7, z: -10, yaw: 0, hx: 30, hy: 1.5, hz: 0.3 }, e = { ...FLAT, boxes: () => [wall] };
  for (const fps of [30, 60, 144]) for (const yaw of [0, 0.7]) { const s = F.createSoldier({ y: 2.2 }), c = { ...F.newSoldierCtl(), mz: 1, sprint: true, yaw }; for (let i = 0; i < fps * 6; i++) { c.jump = i % fps === 0; F.stepSoldier(s, c, e, 1 / fps); } assert.ok(s.z > -9.7 + 0.3, 'geçti ' + s.z); }
  const low = { x: 0, y: 2.6, z: -4, yaw: 0.4, hx: 1, hy: 0.4, hz: 1 }, s = F.createSoldier({ y: 2.2 }), c = { ...F.newSoldierCtl(), mz: 1 }; let top = 0; for (let i = 0; i < 90; i++) { c.jump = i > 25 && i < 40; c.aim = true; F.stepSoldier(s, c, { ...FLAT, boxes: () => [low] }, DT); if (s.ground) top = Math.max(top, s.y); } assert.ok(Math.abs(top - 3) < 0.01, 'üstüne çıkmadı ' + top);
  const j = F.createSoldier({ y: 2.2 }); let h = 0; for (let i = 0; i < 120; i++) { F.stepSoldier(j, { ...F.newSoldierCtl(), jump: i === 0 }, FLAT, DT); h = Math.max(h, j.y - 2.2); } assert.ok(h > 1 && h < 1.6, 'zıplama ' + h); assert.ok(j.ground);
  const w = F.createSoldier({ y: 0 }); for (let i = 0; i < 600; i++) F.stepSoldier(w, { ...F.newSoldierCtl(), mz: 1 }, SKY, DT); assert.ok(w.swim && w.y > -1.7 && w.y < -1.1); assert.ok(w.z < -10);
  const p = F.createSoldier({ y: 500, ground: false, vz: -80 }); let ch = false; for (let i = 0; i < 60 * 60 && !p.ground; i++) { F.stepSoldier(p, F.newSoldierCtl(), FLAT, DT); ch ||= p.chute; } assert.ok(ch && p.ground && p.landed === 0, `paraşüt ${ch} ${p.landed}`);
  info(t, `zıplama ${h.toFixed(2)} m`);
});
test('asker: Shift basılıyken her yöne (ileri, geri, sağ, sol, çapraz) koşar', () => {
  const dirs = [
    ['ileri', 0, 1],
    ['geri', 0, -1],
    ['sağ', 1, 0],
    ['sol', -1, 0],
    ['ileri-sağ', 1, 1],
    ['geri-sol', -1, -1],
    ['geri-sağ', 1, -1],
  ];
  for (const [label, mx, mz] of dirs) {
    const sr = F.createSoldier({ y: 2.2 }), cr = { ...F.newSoldierCtl(), mx, mz, sprint: true };
    const sw = F.createSoldier({ y: 2.2 }), cw = { ...F.newSoldierCtl(), mx, mz, sprint: false };
    for (let i = 0; i < 60; i++) { F.stepSoldier(sr, cr, FLAT, DT); F.stepSoldier(sw, cw, FLAT, DT); }
    assert.equal(sr.run, true, `${label}: Shift ile s.run true olmalı`);
    assert.equal(sw.run, false, `${label}: Shift olmadan s.run false olmalı`);
    assert.ok(Math.abs(sr.moving - F.SOLDIER.run) < 0.05, `${label}: koşma hızı ${sr.moving} != ${F.SOLDIER.run}`);
    const expectedWalk = mz < -0.1 ? F.SOLDIER.walk * 0.75 : F.SOLDIER.walk;
    assert.ok(Math.abs(sw.moving - expectedWalk) < 0.05, `${label}: yürüme hızı ${sw.moving} != ${expectedWalk}`);
    assert.ok(sr.moving > sw.moving + 1, `${label}: koşma yürümeden belirgin hızlı olmalı`);
  }
  // Dururken, çömelirken ve nişan alırken Shift koşmayı açmaz
  for (const [label, extra] of [['dururken', { mx: 0, mz: 0 }], ['çömelirken', { mx: 1, mz: 0, crouch: true }], ['nişan alırken', { mx: 0, mz: -1, aim: true }]]) {
    const s = F.createSoldier({ y: 2.2 }), c = { ...F.newSoldierCtl(), sprint: true, ...extra };
    for (let i = 0; i < 30; i++) F.stepSoldier(s, c, FLAT, DT);
    assert.equal(s.run, false, `${label}: koşma kapalı olmalı`);
  }
});
test('asker: cephede 5 dakika rastgele koşu; kutuların içinde kalmaz, NaN yok', () => {
  const rnd = mulberry32(3), [x, y, z] = frontSpawn(rnd), s = F.createSoldier({ x, y, z }), c = F.newSoldierCtl(), e = { heightAt: frontHeight, boxes: (X, Z, r) => FRONT_BOXES.filter((b) => Math.hypot(b.x - X, b.z - Z) < r + 8) };
  for (let i = 0; i < 60 * 300; i++) { if (i % 50 === 0) Object.assign(c, { yaw: s.x * s.x + s.z * s.z > 6e4 ? Math.atan2(s.x, s.z) : rnd() * 6.28, mz: rnd() > 0.2 ? 1 : -1, mx: rnd() * 2 - 1, sprint: rnd() > 0.4, jump: rnd() > 0.6, crouch: rnd() > 0.9 }); F.stepSoldier(s, c, e, DT); finite(s);
    for (const b of FRONT_BOXES) { const C = Math.cos(b.yaw), S = Math.sin(b.yaw), wx = s.x - b.x, wz = s.z - b.z; if (Math.abs(C * wx - S * wz) < b.hx - 0.05 && Math.abs(S * wx + C * wz) < b.hz - 0.05) assert.ok(s.y > b.y + b.hy - 0.7 || s.y + 1.8 < b.y - b.hy, 'kutunun içinde'); } }
});
