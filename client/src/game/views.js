// Varlık görünümleri: snap tamponu, yumuşatma (Hermite + slerp), parçalar, efektler, motor sesleri, enkaz.
import * as THREE from 'three';
import { UNITS, WEAPONS } from '../../../shared/config.js';
import { decodeEnt, F, WEAPON_IDS } from '../../../shared/protocol.js';
import { clamp, wrapPi } from '../../../shared/geom.js';
import { createRig, animate, createChute } from './soldierAnim.js';

export const DELAY = 0.12; // yumuşatma gecikmesi (sn)
const LOOP = { jeep: 'jeep', apc: 'apc', tank: 'tank', patrol: 'boat', landing: 'boat', destroyer: 'ship', heli: 'heli', fighter: 'jet', bomber: 'jet', cargo: 'prop' };
const MAX_LOOPS = 7, MAX_NEW = 5;
const WHEEL_R = { jeep: 0.45, apc: 0.55, tank: 0.35 };
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), e1 = new THREE.Euler();
export const modelType = (t) => (t === 'player' ? 'rifleman' : t);

export function createViews({ engine, net, store, audio, settings, world }) {
  const views = new Map(), wrecks = [], booms = [], off = [], darkMats = new Map(); let ownId = 0, animTick = 0, rt = 0;
  const color = (nid) => store.nations.get(nid)?.color || '#8a8a8a';
  const now = () => net.time();

  function add(d, t) {
    const v = { id: d.id, type: d.type, nationId: d.nationId, pid: d.pid, sub: d.sub, hp: d.hp, maxHp: d.maxHp, flags: d.flags, def: UNITS[modelType(d.type)] || null, buf: [], obj: null, seen: t, x: d.x, y: d.y, z: d.z, vx: d.vx, vy: d.vy, vz: d.vz, qx: d.qx, qy: d.qy, qz: d.qz, qw: d.qw, ay: d.ay, ap: d.ap, th: d.th, dist: 1e9, yaw: 0, spinA: Math.random() * 6, wheel: 0, kick: 0, gear: 1, burner: 0, flap: 0, rig: null, trails: {}, loop: null, own: false, dying: 0, sw: 0 };
    v.cls = v.def ? v.def.cls : d.type; views.set(d.id, v); return v;
  }
  function build(v) {
    const t = modelType(v.type); v.obj = engine.createUnit(t, { color: color(v.nationId) }); engine.scene.add(v.obj);
    const s = v.def ? v.def.size : v.type === 'crate' ? [1.4, 1.4, 1.4] : [0.6, 0.6, 3]; engine.track(v.obj, { size: s, isStatic: false }); v.obj.position.set(v.x, v.y, v.z); v.obj.quaternion.set(v.qx, v.qy, v.qz, v.qw);
    if (v.cls === 'soldier') { v.rig = createRig(v.obj); setGun(v, WEAPON_IDS[v.sub] || 'rifle'); }
    if (v.type === 'missile') v.trails.m = engine.fx.trail(v.obj, 'missile'); else if (v.type === 'torpedo') v.trails.m = engine.fx.trail(v.obj, 'wake'); else if (v.cls === 'sea') v.trails.wake = engine.fx.trail(v.obj, 'wake');
    const k = LOOP[v.type]; v.loopKind = k || null;
  }
  function setGun(v, w) {
    const name = 'w_' + (WEAPONS[w]?.mag ? w : 'rifle'); if (v.gunName === name) return; if (v.gun) { v.obj.remove(v.gun); engine.disposeUnit(v.gun); }
    v.gunName = name; v.gun = engine.createUnit(name, { color: color(v.nationId) }); if (v.gun) v.obj.add(v.gun);
  }
  function drop(v) { for (const k in v.trails) v.trails[k]?.stop?.(); v.trails = {}; v.loop?.stop(); v.loop = null; if (v.chute) { v.obj.remove(v.chute); v.chute = null; } if (v.gun) { v.obj?.remove(v.gun); engine.disposeUnit(v.gun); v.gun = null; } if (v.mats) { for (const [o, m] of v.mats) o.material = m; v.mats = null; } /* havuza temiz dönsün */ if (v.pop) v.obj?.userData.setPart?.('turret', (n) => { n.position.y = n.userData.y0 ?? n.position.y; n.rotation.z = 0; }); if (v.obj) { engine.untrack(v.obj); engine.scene.remove(v.obj); engine.disposeUnit(v.obj); v.obj = null; } }

  const onSnap = (m) => {
    for (const row of m.e) {
      const d = decodeEnt(row); let v = views.get(d.id); if (v && v.type !== d.type) { drop(v); views.delete(d.id); v = null; } v ||= add(d, m.time);
      v.seen = m.time; v.hp = d.hp; v.maxHp = d.maxHp; v.flags = d.flags; v.pid = d.pid; if (v.nationId !== d.nationId) { v.nationId = d.nationId; if (v.obj) { drop(v); v.gunName = null; } }
      if (d.sub !== v.sub) { v.sub = d.sub; if (v.cls === 'soldier' && v.obj) setGun(v, WEAPON_IDS[d.sub]); }
      v.srv = d; if (v.own) continue; d.t = m.time; const b = v.buf; if (b.length && b[b.length - 1].t >= d.t) continue;
      const l = b[b.length - 1]; if (l && Math.hypot(d.x - l.x, d.y - l.y, d.z - l.z) > 60 + Math.hypot(d.vx, d.vy, d.vz) * (d.t - l.t) * 2) b.length = 0; // ışınlanma
      b.push(d); if (b.length > 20) b.shift();
    }
    for (const id of m.gone || []) gone(id);
  };
  function gone(id) {
    const v = views.get(id); if (!v) return; views.delete(id); if (!v.obj || v.own && v.cls === 'soldier') return kill(v);
    const t = now(); if (v.cls === 'soldier') { if (v.dist < 700 && !(v.type === 'player' && t - (v.boarded || 0) < 1)) { const near = [...views.values()].some((q) => q.cls !== 'soldier' && q.def && Math.hypot(q.x - v.x, q.z - v.z) < q.def.size[2] + 4 && q.flags & F.DRIVEN && Math.hypot(q.vx, q.vz) < 3); if (!near || v.hp <= 0) { v.dying = 7; v.loop?.stop(); v.loop = null; wrecks.push(v); trim(); return; } } return kill(v); }
    if (v.def) { const b = booms.find((q) => t - q.t < 0.8 && Math.hypot(q.x - v.x, q.y - v.y, q.z - v.z) < v.def.size[2] + 25); if (b || v.hp <= 0) return wreck(v); }
    kill(v);
  }
  const kill = (v) => { drop(v); };
  const trim = () => { while (wrecks.length > 22) kill(wrecks.shift()); };
  /** Yıkılan araç: kararmış gövde, duman/ateş; hava aracı düşer, gemi batar */
  function wreck(v) {
    v.loop?.stop(); v.loop = null; for (const k in v.trails) v.trails[k]?.stop?.(); v.trails = {}; const air = v.cls === 'plane' || v.cls === 'heli';
    v.obj.traverse((o) => { if (o.isMesh && o.material) { const f = (m) => { let d = darkMats.get(m); if (!d) { d = m.clone(); if (d.color) d.color.multiplyScalar(0.16); if (d.emissive) d.emissive.set(0); d.metalness = 0.2; darkMats.set(m, d); } return d; }; (v.mats ||= []).push([o, o.material]); o.material = Array.isArray(o.material) ? o.material.map(f) : f(o.material); } });
    v.trails.f = engine.fx.trail(v.obj, 'fire'); v.trails.s = engine.fx.trail(v.obj, 'smoke'); v.dying = air ? 14 : v.cls === 'sea' ? 14 : 10; v.wreck = true; v.t0 = 0; v.w = [(Math.random() - 0.5) * 2.4, (Math.random() - 0.5) * 1.6, (Math.random() - 0.5) * 4];
    if (!air) v.vy = v.cls === 'land' ? 3.2 : 0; if (v.cls === 'land') v.pop = { y: 0, v: 9 + Math.random() * 5, r: 0 }; wrecks.push(v); trim();
  }
  function stepWreck(v, dt) {
    v.dying -= dt; v.t0 += dt; const o = v.obj; if (!o) return false;
    if (v.cls === 'soldier') { v.vy = (v.vy || 0) - 9.81 * dt; const g = world.heightAt(o.position.x, o.position.z); o.position.y = Math.max(g < -0.5 ? -0.7 : Math.min(g, o.position.y), o.position.y + v.vy * dt); if (o.position.y <= g + 0.01) v.vy = 0; if (v.dist < 260 && v.rig) animate(v.rig, { speed: 0, vx: 0, vz: 0, pitch: 0, dead: true }, dt, v.gun, v.gunName); if (v.dying < 1.2) o.position.y -= (1.2 - v.dying) * 0.4; if (v.chute) { o.remove(v.chute); v.chute = null; } return v.dying > 0; }
    if (v.cls === 'sea') { o.position.y -= dt * Math.min(1.2, v.t0 * 0.12); o.rotateZ(v.w[0] * 0.03 * dt); o.rotateX(-0.03 * dt); o.position.x += v.vx * dt * Math.exp(-v.t0 * 0.3); o.position.z += v.vz * dt * Math.exp(-v.t0 * 0.3); return v.dying > 0; }
    const g = Math.max(0, world.heightAt(o.position.x, o.position.z)), air = v.cls !== 'land';
    if (!v.rest) {
      v.vy -= 9.81 * dt; o.position.x += v.vx * dt; o.position.y += v.vy * dt; o.position.z += v.vz * dt; if (air) { o.rotateX(v.w[0] * dt); o.rotateY(v.w[1] * dt); o.rotateZ(v.w[2] * dt); }
      if (o.position.y <= g) { o.position.y = g; if (air && v.t0 > 0.25) { engine.fx.boom({ x: o.position.x, y: g, z: o.position.z }, 12, world.heightAt(o.position.x, o.position.z) < 0 ? 'water' : 'vehicle'); audio.play('boom_big', { pos: o.position.toArray() }); v.dying = 0; return false; } v.rest = true; }
    }
    if (v.pop && v.pop.y >= 0) { const p = v.pop; p.y += p.v * dt; p.v -= 12 * dt; p.r += dt * 2.2; if (p.y < 0.1 && p.v < 0) { p.y = -1; } else o.userData.setPart?.('turret', (n) => { n.userData.y0 ??= n.position.y; n.position.y = n.userData.y0 + p.y; n.rotation.z = p.r * 0.35; }); }
    if (v.dying < 2 && !air) o.position.y -= dt * 0.9; else if (v.rest && air) o.position.y -= dt * (world.heightAt(o.position.x, o.position.z) < 0 ? 0.7 : 0); return v.dying > 0;
  }

  // --- Örnekleme: t anındaki poz
  function sample(v, t) {
    const b = v.buf, n = b.length; if (!n) return; while (b.length > 2 && b[1].t <= t) b.shift(); const a = b[0], c = b[1];
    if (!c || t <= a.t) { const h = clamp(t - a.t, 0, 0.25); v.x = a.x + a.vx * h; v.y = a.y + a.vy * h; v.z = a.z + a.vz * h; if (v.cls === 'soldier' && h > 0) v.y = Math.max(v.y, a.y - 0.5); setRest(v, a, a, 0); return; }
    const dt = c.t - a.t, s = clamp((t - a.t) / dt, 0, 1);
    if (t > c.t) { const h = Math.min(0.25, t - c.t); v.x = c.x + c.vx * h; v.y = c.y + c.vy * h; v.z = c.z + c.vz * h; setRest(v, a, c, 1); return; }
    if (dt < 0.45) { const s2 = s * s, s3 = s2 * s, h0 = 2 * s3 - 3 * s2 + 1, h1 = s3 - 2 * s2 + s, h2 = -2 * s3 + 3 * s2, h3 = s3 - s2; v.x = h0 * a.x + h1 * dt * a.vx + h2 * c.x + h3 * dt * c.vx; v.y = h0 * a.y + h1 * dt * a.vy + h2 * c.y + h3 * dt * c.vy; v.z = h0 * a.z + h1 * dt * a.vz + h2 * c.z + h3 * dt * c.vz; }
    else { v.x = a.x + (c.x - a.x) * s; v.y = a.y + (c.y - a.y) * s; v.z = a.z + (c.z - a.z) * s; }
    setRest(v, a, c, s);
  }
  function setRest(v, a, c, s) {
    q1.set(a.qx, a.qy, a.qz, a.qw); if (s > 0) q1.slerp(q2.set(c.qx, c.qy, c.qz, c.qw), s); v.qx = q1.x; v.qy = q1.y; v.qz = q1.z; v.qw = q1.w;
    v.vx = a.vx + (c.vx - a.vx) * s; v.vy = a.vy + (c.vy - a.vy) * s; v.vz = a.vz + (c.vz - a.vz) * s; v.ay = a.ay + wrapPi(c.ay - a.ay) * s; v.ap = a.ap + (c.ap - a.ap) * s; v.th = a.th + (c.th - a.th) * s;
  }

  const rx = (a) => (n) => { n.rotation.x = a; }, ry = (a) => (n) => { n.rotation.y = a; };
  function parts(v, dt) {
    const set = v.obj.userData.setPart; if (!set) return; const L = v.live, sp = v.fwd, near = v.dist < 900; // live: yerel benzetimin gerçek değerleri
    v.kick = Math.max(0, v.kick - dt * 3.2);
    if (v.cls === 'land' || v.cls === 'sea' || v.cls === 'heli' || v.turret) { set('turret', ry(v.ay || 0)); set('barrel', (n) => { n.rotation.x = v.ap || 0; n.userData.z0 ??= n.position.z; n.position.z = n.userData.z0 + v.kick * (v.type === 'tank' ? 0.55 : v.type === 'destroyer' ? 0.7 : 0.12); }); }
    if (v.cls === 'land' && near) {
      const st = L ? -L.steer * (v.type === 'tank' ? 0 : 0.5) : clamp(-v.yawRate * 3.2 / Math.max(2, Math.abs(sp)), -0.5, 0.5); v.wheel -= sp / (WHEEL_R[v.type] || 0.5) * dt; if (Math.abs(v.wheel) > 1e4) v.wheel = 0;
      const nm = v.wheelNames ||= Object.keys(v.obj.userData.parts || {}).filter((k) => k.startsWith('wheel')); for (const k of nm) set(k, (n) => { n.rotation.order = 'YXZ'; n.rotation.x = v.wheel; if (/_F[LR]/.test(k)) n.rotation.y = st; });
    } else if (v.cls === 'heli') {
      v.spinA += dt * (L ? L.rpm : v.flags & F.DRIVEN || v.speed > 3 ? 1 : 0) * 30; set('rotor', ry(v.spinA)); set('tailrotor', rx(v.spinA * 4.6));
    } else if (v.cls === 'plane') {
      const gd = v.flags & F.GEAR ? 1 : 0; v.gear = L ? L.gear : v.gear + clamp(gd - v.gear, -dt / 2, dt / 2); const g = v.gear; if (near) set('gear', (n) => { n.visible = g > 0.03; n.scale.y = 0.05 + 0.95 * g; n.userData.y0 ??= n.position.y; });
      const bt = v.type === 'fighter' ? (L ? L.burner : v.flags & F.BURNER ? 1 : 0) : 0; v.burner += (bt - v.burner) * Math.min(1, dt * 8); const fl = 0.85 + Math.random() * 0.3; set('burner', (n) => { n.visible = v.burner > 0.04; n.scale.set(1, 1, Math.max(0.01, v.burner * fl)); });
      if (near) {
        const de = L ? L.de : clamp(v.pitchRate * 0.6, -1, 1), da = L ? L.da : clamp(-v.rollRate * 0.3, -1, 1), dr = L ? L.dr : 0, fp = v.flap = L ? L.flap : v.flap + ((v.speed < 95 ? 1 : 0) - v.flap) * Math.min(1, dt);
        set('elevator_L', rx(de * 0.4 + da * 0.1)); set('elevator_R', rx(de * 0.4 - da * 0.1)); set('aileron_L', rx(da * -0.38)); set('aileron_R', rx(da * 0.38)); set('flap_L', rx(-fp * 0.55)); set('flap_R', rx(-fp * 0.55)); set('rudder', ry(-dr * 0.4)); set('rudder_L', ry(-dr * 0.4)); set('rudder_R', ry(-dr * 0.4));
        set('prop_1', (n) => { n.rotation.z = v.spinA; }); set('prop_2', (n) => { n.rotation.z = v.spinA; }); set('prop_3', (n) => { n.rotation.z = v.spinA; }); set('prop_4', (n) => { n.rotation.z = v.spinA; }); v.spinA += dt * 40;
      }
    } else if (v.cls === 'sea') { v.spinA += dt * 1.6; set('radar', ry(v.spinA)); if (v.type === 'landing') set('ramp', rx(v.ramp = (v.ramp || 0) + ((v.speed < 1.5 && world.heightAt(v.x + v.fx * 16, v.z + v.fz * 16) > -1.6 ? -1.25 : 0) - (v.ramp || 0)) * Math.min(1, dt))); }
  }
  function effects(v, dt) {
    const T = v.trails, r = v.hp / (v.maxHp || 1), low = v.def && v.cls !== 'soldier' && v.dist < 3000;
    if (low && r < 0.4) { T.s ||= engine.fx.trail(v.obj, 'smoke'); T.s.setPower?.(clamp(1.2 - r * 2, 0.3, 1)); } else if (T.s) { T.s.stop(); T.s = null; }
    if (low && r < 0.16) T.f ||= engine.fx.trail(v.obj, 'fire'); else if (T.f) { T.f.stop(); T.f = null; }
    if (T.wake) T.wake.setPower(clamp(v.speed / v.def.speed, 0, 1));
    if (v.cls === 'plane') { const g = v.live ? v.live.g : v.gEst || 1, on = v.dist < 4500 && v.speed > 90 && (v.y > 1800 || g > 5.2); if (on) { T.c ||= engine.fx.trail(v.obj, 'contrail'); T.c.setPower(v.y > 1800 ? 0.8 : clamp((g - 5) / 3, 0.2, 1)); } else if (T.c) { T.c.stop(); T.c = null; } }
    if (v.cls === 'land' && v.dist < 260 && Math.abs(v.fwd) > 4) { v.dustT = (v.dustT || 0) - dt; if (v.dustT <= 0) { v.dustT = 0.09; const g = world.terrain(v.x, v.z); engine.fx.dust({ x: v.x - v.fx * v.def.size[2] * 0.45 + (Math.random() - 0.5) * v.def.size[0], y: v.y + 0.15, z: v.z - v.fz * v.def.size[2] * 0.45 }, (g < 2 ? 1.1 : 0.7) * clamp(v.speed / 12, 0.4, 1.3)); } }
    if (v.cls === 'heli' && v.dist < 400) { const a = v.y - Math.max(0, world.heightAt(v.x, v.z)); if (a < 13 && (v.live ? v.live.rpm : v.flags & F.DRIVEN ? 1 : 0) > 0.6) { v.dustT = (v.dustT || 0) - dt; if (v.dustT <= 0) { v.dustT = 0.1; const an = Math.random() * 6.28, R = 3 + Math.random() * 4, x = v.x + Math.cos(an) * R, z = v.z + Math.sin(an) * R, h = world.heightAt(x, z); if (h < 0) engine.fx.splash({ x, y: 0, z }, 0.5); else engine.fx.dust({ x, y: h + 0.1, z }, 0.9 * (1 - a / 15)); } } }
  }

  function soldier(v, dt) {
    if (!v.rig) return; const far = v.dist; if (far > 420) { if (v.posed && (v.fr = (v.fr || 0) + 1) % 20) return; } else if (far > 130 && !v.own) { v.acc = (v.acc || 0) + dt; if ((v.fr = (v.fr || 0) + 1) % (far > 240 ? 4 : 2)) return; dt = v.acc; v.acc = 0; }
    v.posed = true; const c = Math.cos(v.yaw), s = Math.sin(v.yaw), f = v.flags, st = v.st ||= {}; st.vx = c * v.vx - s * v.vz; st.vz = s * v.vx + c * v.vz; st.speed = Math.hypot(v.vx, v.vz); st.pitch = clamp(v.ap || 0, -1.3, 1.3);
    st.crouch = !!(f & F.CROUCH); st.swim = !!(f & F.SWIM); st.chute = !!(f & F.CHUTE); st.air = !!(f & F.AIR) || st.chute; st.fire = !!(f & F.FIRING) || v.kick > 0; st.aim = v.aiming ?? (st.fire || st.speed < 0.5 ? 1 : 0.2); st.reload = f & F.RELOAD ? (v.rlT = (v.rlT || 0) + dt / 2.2) % 1 : (v.rlT = 0);
    if (st.fire && !v.live) v.rig.kick = Math.max(v.rig.kick, 0.5); if (v.kick > 0) { v.rig.kick = Math.max(v.rig.kick, v.kick); v.kick = 0; }
    animate(v.rig, st, dt, v.gun, v.gunName); if (st.speed > 1 && !st.air && !st.swim && far < 45) { const k = Math.floor(v.rig.phase / Math.PI); if (k !== v.stepK) { v.stepK = k; audio.play('step', { pos: [v.x, v.y, v.z], vol: v.own ? 0.35 : 0.5, rate: 0.9 + Math.random() * 0.2 }); } }
    if (st.chute) { if (!v.chute) { v.chute = createChute(); v.obj.add(v.chute); } } else if (v.chute) { v.obj.remove(v.chute); v.chute = null; }
  }

  function loops(cam) {
    const l = []; for (const v of views.values()) if (v.loopKind && v.obj && (v.own || v.flags & F.DRIVEN || v.speed > 1.5 || (v.pid === 0 && v.th > 0.05))) { v.sd = v.own ? -1 : v.dist * (v.cls === 'plane' ? 0.35 : v.cls === 'sea' ? 0.7 : 1); if (v.sd < 1100) l.push(v); } else if (v.loop) { v.loop.stop(); v.loop = null; }
    l.sort((a, b) => a.sd - b.sd); for (let i = 0; i < l.length; i++) { const v = l[i]; if (i < MAX_LOOPS) { v.loop ||= audio.loop(v.loopKind); const L = v.live, p = L ? (v.cls === 'plane' ? L.rpm : v.cls === 'heli' ? L.rpm * (0.75 + 0.25 * L.coll) : v.cls === 'sea' ? Math.abs(L.eng) : L.rpm) : Math.max(v.th || 0, clamp(v.speed / v.def.speed, 0, 1)); v.loop?.set({ pos: [v.x, v.y, v.z], power: clamp(p + (v.burner || 0) * 0.3, 0, 1.3), vol: v.own && cam.inside ? 0.7 : 1 }); } else if (v.loop) { v.loop.stop(); v.loop = null; } }
  }

  off.push(net.on('snap', onSnap), net.on('boom', (m) => { booms.push({ x: m.p[0], y: m.p[1], z: m.p[2], t: now(), k: m.k }); if (booms.length > 24) booms.shift(); }));
  off.push(net.on('hello', () => api.clear()));
  const api = {
    map: views, get: (id) => views.get(id), color,
    /** Kendi kullandığı varlık: tampon yerine yerel benzetim yazar */
    setOwn(id) { if (ownId === id) return; const o = views.get(ownId); if (o) { o.own = false; o.live = null; o.buf.length = 0; if (o.srv) { o.srv.t = now(); } } ownId = id; const v = views.get(id); if (v) { v.own = true; v.buf.length = 0; } },
    ownView: () => { const v = views.get(ownId); if (v && !v.own) { v.own = true; v.buf.length = 0; } return v; },
    /** Yerel oyuncu bir araca bindi/indi: yakındaki asker cesedi sayılmasın */
    boarded(id) { const v = views.get(id); if (v) v.boarded = now(); },
    setGun, boomNear: (x, y, z, r) => booms.some((b) => now() - b.t < 1 && Math.hypot(b.x - x, b.y - y, b.z - z) < r),
    time: () => rt,
    clear() { for (const v of views.values()) drop(v); views.clear(); for (const w of wrecks) drop(w); wrecks.length = 0; booms.length = 0; },
    stop() { for (const f of off) f(); api.clear(); },
    /** Konumlar: kamera hesabından önce. */
    move(dt) {
      // Çizim saati: sunucu saati kestirimi her ping'de birkaç ms oynar; hızlı uçaklarda titreme olmasın diye yumuşak izlenir
      const goal = now() - DELAY, err = goal - (rt + dt); rt = Math.abs(err) > 0.3 ? goal : rt + dt + clamp(err * Math.min(1, dt * 3), -dt * 0.1, dt * 0.1);
      const t = rt, cx = engine.camera.position.x, cy = engine.camera.position.y, cz = engine.camera.position.z;
      for (const v of views.values()) {
        if (!v.own) { const py = v.yaw, pp = v.pitchA || 0, pr = v.rollA || 0, vx = v.vx, vy = v.vy, vz = v.vz; sample(v, t); e1.setFromQuaternion(q1.set(v.qx, v.qy, v.qz, v.qw), 'YXZ'); v.yaw = v.cls === 'soldier' ? v.ay : e1.y; v.pitchA = e1.x; v.rollA = e1.z; if (dt > 0) { v.yawRate = wrapPi(v.yaw - py) / dt; v.pitchRate = wrapPi(e1.x - pp) / dt; v.rollRate = wrapPi(e1.z - pr) / dt; const a = Math.hypot(v.vx - vx, v.vy - vy + 9.81 * dt, v.vz - vz) / dt / 9.81; v.gEst = (v.gEst || 1) + (Math.min(a, 12) - (v.gEst || 1)) * Math.min(1, dt * 3); } if (now() - v.seen > 6) { gone(v.id); continue; } }
        v.fx = -Math.sin(v.yaw); v.fz = -Math.cos(v.yaw); v.fwd = v.vx * v.fx + v.vz * v.fz; v.speed = Math.hypot(v.vx, v.vy, v.vz); v.dist = Math.hypot(v.x - cx, v.y - cy, v.z - cz);
      }
    },
    /** Görünür nesneler, parçalar, efektler, sesler */
    render(dt, cam) {
      let made = 0; const lack = []; animTick++;
      for (const v of views.values()) { if (!v.obj) lack.push(v); }
      if (lack.length) { lack.sort((a, b) => (b.own - a.own) || a.dist - b.dist); for (const v of lack) { if (made++ >= MAX_NEW) break; build(v); } }
      for (const v of views.values()) {
        const o = v.obj; if (!o) continue; o.position.set(v.x, v.y, v.z);
        if (v.cls === 'soldier') { o.quaternion.setFromAxisAngle(v1.set(0, 1, 0), v.yaw); soldier(v, dt); }
        else { o.quaternion.set(v.qx, v.qy, v.qz, v.qw); if (v.def && (v.dist < 2500 || (animTick + v.id) % 6 === 0)) parts(v, dt); }
        if (v.def) effects(v, dt); if (v.type === 'crate') o.rotation.y = v.yaw;
        o.visible = !(v.own && cam.hideOwn);
      }
      for (let i = wrecks.length - 1; i >= 0; i--) { const w = wrecks[i]; w.dist = w.obj ? w.obj.position.distanceTo(engine.camera.position) : 1e9; if (!stepWreck(w, dt)) { kill(w); wrecks.splice(i, 1); } }
      loops(cam);
    },
    /** Namlu ucu (dünya). Boş düğüm yoksa ölçüden kestirir. */
    muzzle(v, out, i = 0) {
      const p = v.obj?.userData.parts, n = p && ((i && p['muzzle' + (i + 1)]) || p.muzzle); const e = n && (Array.isArray(n) ? n[0] : n); if (e) { e.updateWorldMatrix(true, false); return out.setFromMatrixPosition(e.matrixWorld); }
      const s = v.def ? v.def.size : [1, 1, 1]; q1.set(v.qx, v.qy, v.qz, v.qw); out.set(0, s[1] * 0.75, v.cls === 'plane' ? -s[2] * 0.4 : -Math.min(s[2] * 0.45, 5)); if (v.cls !== 'plane') { v2.set(0, 1, 0); out.applyAxisAngle(v2, v.ay || 0); } return out.applyQuaternion(q1).add(v1.set(v.x, v.y, v.z));
    },
  };
  void settings; return api;
}
