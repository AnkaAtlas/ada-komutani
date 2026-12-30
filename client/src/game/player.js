// Yerel oyuncu: kullandığı varlığın fiziği, kumanda eşlemesi, sunucuya hareket iletisi.
import * as THREE from 'three';
import * as P from '../../../shared/physics/index.js';
import { UNITS } from '../../../shared/config.js';
import { F } from '../../../shared/protocol.js';
import { clamp, wrapPi } from '../../../shared/geom.js';
import { modelType } from './views.js';

const r2 = (v) => Math.round(v * 100) / 100, r4 = (v) => Math.round(v * 1e4) / 1e4;
const SEA = { clear: 0.28, cloudy: 0.45, rain: 0.7, storm: 1.15 }, TURB = { clear: 0.08, cloudy: 0.2, rain: 0.45, storm: 1 }, WET = { rain: 1, storm: 1 };
const f = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler();

export function createPlayer({ net, store, settings, world, cam, input, views, audio, engine }) {
  const env = { heightAt: world.heightAt, boxes: world.boxes, wind: [0, 0], turb: 0, sea: 0.3, wet: 0, wave: null };
  const pose = {}; let sendAt = 0;
  const p = {
    id: 0, type: null, cls: null, s: null, c: null, view: null, throttle: 0, gearDown: true, cockpit: false, aiming: false, collective: 0.4, stickX: 0, stickY: 0, crashT: 0, env, pose, turretBusy: false,
    get def() { return UNITS[modelType(p.type)]; },
  };
  const wave = engine.waveHeight || null; // görünen dalgayla aynı yüzey
  const wave2 = (x, z) => wave(x, z);
  const mk = { soldier: P.createSoldier, plane: P.createPlane, heli: P.createHeli, land: P.createLand, sea: P.createShip };

  /** Yeni varlığın denetimini alır. o: {type, p, q, v} */
  p.begin = (id, type, o) => {
    const def = UNITS[modelType(type)], cls = def.cls; p.id = id; p.type = type; p.cls = cls; p.crashT = 0; p.aiming = false;
    const st = { x: o.p[0], y: o.p[1], z: o.p[2], vx: o.v[0], vy: o.v[1], vz: o.v[2], qx: o.q[0], qy: o.q[1], qz: o.q[2], qw: o.q[3] }, a = P.toYPR(st);
    const speed = Math.hypot(st.vx, st.vy, st.vz), agl = st.y - Math.max(0, world.heightAt(st.x, st.z));
    if (cls === 'soldier') { p.s = mk.soldier({ ...st, yaw: a.yaw, ground: agl < 0.6 }); p.c = P.newSoldierCtl(); p.c.yaw = a.yaw; }
    else if (cls === 'plane') { const air = agl > 4; p.s = mk.plane(type, { ...st, rpm: air ? 0.9 : 0.62, gear: air ? 0 : 1, flap: air ? 0 : 1 }); p.c = P.newPlaneCtl(); p.throttle = air ? 0.8 : 0; p.gearDown = !air; p.c.brake = air ? 0 : 1; }
    else if (cls === 'heli') { p.s = mk.heli({ ...st, rpm: agl > 2 ? 1 : 0.35 }); p.c = P.newHeliCtl(); p.collective = agl > 2 ? 0.5 : 0; }
    else if (cls === 'land') { p.s = mk.land(type, { ...st, yaw: a.yaw, pitch: a.pitch, roll: a.roll }); p.c = P.newLandCtl(); }
    else { p.s = mk.sea(type, { ...st, yaw: a.yaw }); p.c = P.newShipCtl(); p.throttle = 0; }
    p.s.t = net.time() % 3600; cam.yaw = a.yaw; cam.pitch = cls === 'soldier' ? 0 : -0.05; cam.first = true; q.setFromEuler(e.set(cls === 'plane' ? (speed < 5 ? 0.02 : a.pitch) : 0, a.yaw, 0, 'YXZ')); cam.aimQ.copy(q); cam.dist = cls === 'soldier' ? 2.9 : def.size[2] * 1.3; cam.up = undefined; p.stickX = p.stickY = 0; p.t0 = performance.now() / 1000; p.sent = 0;
  };
  p.end = () => { p.id = 0; p.s = null; p.cls = null; p.type = null; };
  /** Sunucu düzeltmesi: konum/hız; bakış korunur */
  p.correct = (m) => {
    const s = p.s; s.x = m.p[0]; s.y = m.p[1]; s.z = m.p[2]; s.vx = m.v[0]; s.vy = m.v[1]; s.vz = m.v[2]; if (p.cls === 'soldier') { s.ground = false; s.fallFrom = 0; return; }
    s.qx = m.q[0]; s.qy = m.q[1]; s.qz = m.q[2]; s.qw = m.q[3]; s.wx = s.wy = s.wz = 0; const a = P.toYPR(s); if (s.yaw != null) { s.yaw = a.yaw; s.pitch = a.pitch; s.roll = a.roll; s.w = 0; } s.crash = null; s.impact = 0;
  };

  function look(dt, sens, inv) {
    if (!input.active()) return; const k = 0.0021 * settings.v.sens * sens, dx = input.dx * k, dy = input.dy * k * (inv ? -1 : 1);
    if (input.held('freeLook')) { cam.freeYaw = wrapPi(cam.freeYaw - dx); cam.freePitch = clamp(cam.freePitch - dy, -1.3, 1.3); return; }
    const m = Math.exp(-dt * 9); cam.freeYaw = Math.abs(cam.freeYaw) < 0.002 ? 0 : cam.freeYaw * m; cam.freePitch = Math.abs(cam.freePitch) < 0.002 ? 0 : cam.freePitch * m;
    if (p.cls === 'plane') { p.mx = dx; p.my = dy; return; } cam.yaw = wrapPi(cam.yaw - dx); cam.pitch = clamp(cam.pitch - dy, p.cls === 'soldier' ? -1.45 : -1.2, p.cls === 'soldier' ? 1.45 : 1.2);
  }

  /** ctx: {zoom, free (kumanda kapalı: inşaat/tablet)} */
  p.update = (dt, ctx) => {
    const s = p.s, c = p.c; if (!s) return; const wx = store.weather || {}, held = ctx.idle ? () => false : input.held, ax = ctx.idle ? () => 0 : input.axis;
    env.wind[0] = (wx.wind?.[0] || 0) * (p.cls === 'heli' || p.cls === 'plane' ? 1 : 0); env.wind[1] = (wx.wind?.[1] || 0) * (p.cls === 'heli' || p.cls === 'plane' ? 1 : 0); env.turb = TURB[wx.type] ?? 0.1; env.sea = SEA[wx.type] ?? 0.3; env.wet = WET[wx.type] || 0; env.wave = wave ? wave2 : null;
    p.mx = p.my = 0; const flying = p.cls === 'plane'; if (!ctx.idle) look(dt, (ctx.zoom > 1 ? settings.v.aimSens / Math.sqrt(ctx.zoom) : 1), flying ? settings.v.invertFlight : settings.v.invertY);
    const assist = settings.v.flightMode !== 'direct';
    if (p.cls === 'soldier') {
      c.mx = ax('right', 'left'); c.mz = ax('forward', 'back'); c.yaw = cam.yaw; c.jump = held('jump'); c.sprint = held('sprint'); c.crouch = held('crouch') || (!ctx.idle && input.code('KeyC')); c.aim = p.aiming; P.stepSoldier(s, c, env, dt);
      if (s.landed > 5) audio.play('step', { pos: [s.x, s.y, s.z], vol: Math.min(1, s.landed / 12) }); if (s.landed && p.view?.rig) p.view.rig.land = Math.min(1, s.landed / 9); s.landed = 0;
    } else if (p.cls === 'land') { c.throttle = ax('forward', 'back'); c.steer = ax('right', 'left'); c.brake = held('brake') || held('jump') ? 1 : 0; P.stepLand(s, c, env, dt); if (s.hit > 4) { engine.fx.addShake?.([s.x, s.y, s.z], Math.min(0.8, s.hit * 0.05)); audio.play('hit_metal', { pos: [s.x, s.y + 1, s.z], vol: Math.min(1, s.hit / 14) }); } s.hit = 0; }
    else if (p.cls === 'sea') { const a = ax('forward', 'back'); p.throttle = clamp(p.throttle + a * dt * 0.6, -1, 1); if (!a && Math.abs(p.throttle) < 0.06) p.throttle = 0; c.throttle = p.throttle; if (held('brake')) { p.throttle = 0; c.throttle = Math.abs(s.speed) > 0.7 ? -Math.sign(s.speed) : 0; } // Z: tornistanla dur
      c.steer = ax('right', 'left'); P.stepShip(s, c, env, dt); if (s.hit > 5) { engine.fx.addShake?.([s.x, 1, s.z], 0.5); audio.play('hit_metal', { pos: [s.x, 1, s.z] }); } s.hit = 0; }
    else if (p.cls === 'heli') heli(dt, s, c, assist, ax, held); else plane(dt, s, c, assist, ax, held);
    P.renderPose(s, pose); cam.buffet = Math.max(s.buffet || 0, (s.vrs || 0) * 0.8, s.ground && p.cls === 'plane' ? clamp(Math.hypot(s.vx, s.vz) / 90, 0, 0.25) : 0);
  };
  function heli(dt, s, c, assist, ax, held) {
    c.assist = assist; c.engine = !(p.hpK < 0.1); const agl = s.y - Math.max(0, world.heightAt(s.x, s.z)); c.climb = ax('jump', 'crouch');
    if (assist) { // fare burun yönü, WASD hız, boşluk/ctrl irtifa
      const y = P.toYPR(s).yaw; c.pitch = -ax('forward', 'back'); c.roll = ax('right', 'left') + ax('rollRight', 'rollLeft'); c.roll = clamp(c.roll, -1, 1); c.yawRate = clamp(wrapPi(cam.yaw - y) * 1.8, -1.2, 1.2) * (s.ground && agl < 0.4 ? 0 : 1);
    } else { stick(dt); c.pitch = clamp(p.stickY - ax('forward', 'back') * 0.8, -1, 1); c.roll = clamp(p.stickX + ax('rollRight', 'rollLeft'), -1, 1); c.yaw = ax('right', 'left'); c.yawRate = null; p.collective = clamp(p.collective + c.climb * dt * 0.55, 0, 1); c.collective = p.collective; }
    P.stepHeli(s, c, env, dt); if (s.crash && (p.crashT += dt) > 1.5) { s.crash = null; p.crashT = 0; }
  }
  /** Doğrudan kumandada fare, merkeze dönen sanal çubuktur */
  function stick(dt) { p.stickX = clamp(p.stickX + p.mx * 1.6, -1, 1); p.stickY = clamp(p.stickY - p.my * 1.6, -1, 1); const k = Math.exp(-dt * 1.6); p.stickX *= k; p.stickY *= k; }
  function plane(dt, s, c, assist, ax, held) {
    const v = Math.hypot(s.vx, s.vy, s.vz), a = ax('forward', 'back'), agl = s.y - Math.max(0, world.heightAt(s.x, s.z)); p.throttle = clamp(p.throttle + a * dt * 0.75, 0, 1);
    // art yakıcı: Shift ; assist'te kalkış koşusunda tam gazla kendiliğinden
    c.throttle = p.throttle; c.burner = held('sprint') || (assist && s.ground && p.throttle > 0.97); if (held('sprint')) p.throttle = c.throttle = Math.min(1, p.throttle + dt * 2);
    c.assist = assist; c.coord = settings.v.autoRudder || assist; c.airbrake = held('brake') && !s.ground ? 1 : 0; c.brake = s.ground && (held('brake') || (p.throttle < 0.02 && a <= 0)) ? 1 : 0;
    if (assist && p.gearDown && !s.ground && agl > 45 && v > 95 && s.vy > 1) p.gearDown = false; // otomatik toplama
    c.gear = p.gearDown; const kr = ax('rollRight', 'rollLeft'), ky = ax('right', 'left'), kp = ax('jump', 'crouch');
    if (assist) {
      cam.turnAim(p.mx, p.my, dt); f.set(0, 0, -1).applyQuaternion(cam.aimQ); p.aimErr = P.flyToward(s, f.x, f.y, f.z, c);
      if (kr) c.rollRate = kr * P.PLANES[p.type].pmax; else if (ky && !s.ground) c.rollRate = ky * P.PLANES[p.type].pmax * 0.6; if (ky && s.ground) c.yaw = ky; if (kp) c.n = kp > 0 ? P.PLANES[p.type].gmax : P.PLANES[p.type].gmin; // elle geçersiz kılma
      if ((kr || kp || (ky && !s.ground))) { p.manual = 0.35; } if (p.manual > 0) { p.manual -= dt; q.set(s.qx, s.qy, s.qz, s.qw); f.set(0, 0, -1).applyQuaternion(q); alignAim(dt); }
    } else { stick(dt); c.n = null; c.rollRate = null; c.pitch = clamp(p.stickY + kp, -1, 1); c.roll = clamp(p.stickX + kr + ky * 0.8, -1, 1); c.yaw = s.ground ? ky : 0; if (!s.ground && held('freeLook')) c.yaw = ky; }
    P.stepPlane(s, c, env, dt); if (s.crash && (p.crashT += dt) > 1.5) { s.crash = null; p.crashT = 0; }
  }
  const tq = new THREE.Quaternion(), tv = new THREE.Vector3();
  /** Elle kumanda sırasında nişan yönü burnu izler */
  function alignAim(dt) { tv.set(0, 0, -1).applyQuaternion(cam.aimQ); tq.setFromUnitVectors(tv, f); cam.aimQ.premultiply(q.identity().slerp(tq, Math.min(1, dt * 9))).normalize(); }

  p.flags = (firing) => {
    const s = p.s; let k = firing ? F.FIRING : 0; if (p.cls === 'soldier') { if (s.crouch > 0.5) k |= F.CROUCH; if (s.run) k |= F.SPRINT; if (s.swim) k |= F.SWIM; if (s.chute) k |= F.CHUTE; if (!s.ground && !s.swim) k |= F.AIR; return k; }
    k |= F.DRIVEN; if (p.cls === 'plane') { if (p.gearDown || s.gear > 0.5) k |= F.GEAR; if (s.burner > 0.3) k |= F.BURNER; if (!s.ground) k |= F.AIR; } else if (p.cls === 'heli' && !s.ground) k |= F.AIR; return k;
  };
  /** Benzetimi görünüme yazar */
  p.apply = (v, tur, firing) => {
    if (!v || !p.s) return; p.view = v; const s = p.s; v.x = pose.x; v.y = pose.y; v.z = pose.z; v.qx = pose.qx; v.qy = pose.qy; v.qz = pose.qz; v.qw = pose.qw; v.vx = s.vx; v.vy = s.vy; v.vz = s.vz; v.live = s; v.flags = p.flags(firing) | (v.flags & F.RELOAD); v.th = p.cls === 'plane' ? s.rpm : p.cls === 'heli' ? s.rpm : Math.abs(p.throttle);
    e.setFromQuaternion(q.set(v.qx, v.qy, v.qz, v.qw), 'YXZ'); v.yaw = p.cls === 'soldier' ? cam.yaw : e.y; v.pitchA = e.x; v.rollA = e.z; v.ay = p.cls === 'soldier' ? cam.yaw : tur.ay; v.ap = p.cls === 'soldier' ? cam.pitch : tur.ap;
  };
  p.send = (tur, firing) => {
    const t = performance.now(); if (!p.s || t < sendAt) return; sendAt = Math.max(sendAt + 50, t - 40); const s = p.s, foot = p.cls === 'soldier';
    net.send({ t: 'move', id: p.id, p: [r2(s.x), r2(s.y), r2(s.z)], q: foot ? [0, r4(Math.sin(cam.yaw / 2)), 0, r4(Math.cos(cam.yaw / 2))] : [r4(s.qx), r4(s.qy), r4(s.qz), r4(s.qw)], v: [r2(s.vx), r2(s.vy), r2(s.vz)], ay: r4(foot ? cam.yaw : tur.ay), ap: r4(foot ? cam.pitch : tur.ap), th: r2(p.cls === 'plane' ? s.rpm : p.cls === 'heli' ? (s.rpm > 0.5 ? 1 : 0) : clamp(Math.abs(p.cls === 'sea' ? s.eng : p.c.throttle || 0), 0, 1)), f: p.flags(firing) });
  };
  return p;
}
