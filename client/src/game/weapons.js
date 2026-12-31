// Silahlar: seçim, nişan, taret takibi, atış, şarjör, füze kilidi, bomba düşüş noktası, flare.
import * as THREE from 'three';
import { UNITS, WEAPONS, INFANTRY_WEAPONS, FLARES } from '../../../shared/config.js';
import { inFrontZone, inTerritory, slotAt, buildingPose } from '../../../shared/terrain.js';
import { clamp, wrapPi, segBox } from '../../../shared/geom.js';
import { solveAim, impactPoint } from '../../../shared/physics/ballistics.js';
import { modelType } from './views.js';

// Taret sınırları: dönüş ve yükseliş hızı (rad/s), yükseliş aralığı, yanal sınır
const TURRET = {
  jeep: { r: 3.6, e: 2.6, lo: -0.25, hi: 0.9 }, apc: { r: 2.4, e: 1.8, lo: -0.18, hi: 0.95 }, tank: { r: 0.95, e: 0.6, lo: -0.17, hi: 0.36 },
  patrol: { r: 2.4, e: 1.8, lo: -0.25, hi: 1.2 }, landing: { r: 3, e: 2.4, lo: -0.35, hi: 1.1 }, destroyer: { r: 0.75, e: 0.6, lo: -0.12, hi: 1.05 }, heli: { r: 3.4, e: 3, lo: -1.05, hi: 0.3, y: 1.7 },
};
const PIVOT = { jeep: 2.3, apc: 2.5, tank: 1.9, patrol: 3.4, landing: 5.6, destroyer: 7, heli: 1.0 }; // boş düğüm yokken namlu yüksekliği
const SEEKER = { ir: 0.24, radar: 0.4, laser: 0.3 };
export const SHOT_SOUND = { rifle: 'shot_rifle', sniper: 'shot_sniper', rpg: 'shot_rocket', manpads: 'shot_missile', aam: 'shot_missile', agm: 'shot_missile', destroyer_sam: 'shot_missile', sam_missile: 'shot_missile', heli_rocket: 'shot_rocket', tank_cannon: 'shot_cannon', destroyer_gun: 'shot_cannon', coast_gun: 'shot_cannon', apc_cannon: 'shot_autocannon', patrol_gun: 'shot_autocannon', heli_gun: 'shot_autocannon', jet_cannon: 'shot_autocannon', flak_gun: 'shot_autocannon', torpedo: 'torpedo', bomb: 'bomb_drop' };
const RECOIL = { rifle: 0.0065, sniper: 0.045, rpg: 0.03, manpads: 0.03, tank_cannon: 0.03, destroyer_gun: 0.012, apc_cannon: 0.004, jeep_mg: 0.003, tank_mg: 0.0015 };
const dq = new THREE.Quaternion(), qi = new THREE.Quaternion(), a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3(), o = new THREE.Vector3(), nose = new THREE.Vector3(), eu = new THREE.Euler();
const arr = (v) => [v.x, v.y, v.z], r2 = (v) => Math.round(v * 100) / 100, r4 = (v) => Math.round(v * 1e4) / 1e4;

export function createWeapons({ engine, net, store, audio, world, views, cam, player, input }) {
  const W = {
    /** gerçek taret açıları (gövdeye göre) */ tur: { ay: 0, ap: 0 }, id: 'rifle', ammo: {}, bloom: 0, firingUntil: 0, nextAt: {}, switchT: 0, idx: 0,
    aimPoint: new THREE.Vector3(), aimDist: 1000, aimKind: null, /** fiilen vurulacak yön ve nokta */ fireDir: new THREE.Vector3(0, 0, -1), firePoint: new THREE.Vector3(), lead: null, ccip: null, lock: { state: 'none', progress: 0, target: null, kind: null, x: 0, y: 0, z: 0 }, cycle: 0, reloadUntil: 0, flareAt: 0, beep: 0, semi: false, aligned: true, count: 0,
  };
  const solid = {}, sol = {}; let reloadShown = false;
  const now = () => performance.now() / 1000;
  store.on('you', (y) => {
    const recent = now() - W.lastShot < 0.35; for (const k in y.ammo || {}) W.ammo[k] = recent && k === W.id && W.ammo[k] != null ? Math.min(W.ammo[k], y.ammo[k]) : y.ammo[k];
    W.reserve = y.reserve || {}; W.reloadUntil = y.reloadUntil || 0; if (y.entId && y.weapon && y.weapon !== W.id && now() - W.switchT > 0.5) W.id = y.weapon;
  });
  W.lastShot = -9;
  W.list = () => { if (!player.cls) return []; if (player.cls === 'soldier') { const own = store.me?.weapons || []; return INFANTRY_WEAPONS.filter((w) => w === 'rifle' || own.includes(w)); } return UNITS[player.type].weapons; };
  W.reset = () => { const l = W.list(); W.id = player.cls === 'soldier' ? store.you?.weapon || 'rifle' : l[0] || null; W.tur.ay = 0; W.tur.ap = 0; W.lock.state = 'none'; W.lock.target = null; W.ammo = { ...(store.you?.ammo || {}) }; W.bloom = 0; W.nextAt = {}; };
  W.select = (i) => { const l = W.list(), w = l[i]; if (!w || w === W.id) return; W.id = w; W.switchT = now(); W.lock.state = 'none'; W.lock.target = null; W.bloom = 0; audio.ui('click'); if (player.cls === 'soldier') { net.send({ t: 'weapon', w }); W.nextAt[w] = now() + 0.45; const v = views.ownView(); if (v?.obj) views.setGun(v, w); } };
  W.next = (dir) => { const l = W.list(); if (l.length > 1) W.select((l.indexOf(W.id) + dir + l.length) % l.length); };
  W.reload = () => { if (player.cls !== 'soldier' || !W.id || W.reloading()) return; if ((W.ammo[W.id] ?? 0) < WEAPONS[W.id].mag) net.send({ t: 'reload' }); };
  W.reloading = () => player.cls === 'soldier' && W.reloadUntil > net.time();
  W.flare = () => { if (UNITS[modelType(player.type)]?.branch !== 'air' || now() < W.flareAt || !(store.you?.flares > 0)) return; W.flareAt = now() + FLARES.cooldown; net.send({ t: 'flare' }); };

  /** Bu devlete ateş edilebilir mi (yer: x,z) */
  W.hostile = (nid, x, z) => { if (!nid || nid === store.nationId) return false; const r = store.relTo(nid); if (r.status === 'self') return false; if (r.status === 'war' && net.time() >= (r.warAt || 0)) return true; if (inFrontZone(x, z)) return r.status !== 'ally'; if (r.status !== 'peace') return r.status === 'enemy'; const h = store.bySlot(slotAt(x, z)); /* müttefikin adasında onun düşmanı bana da düşman */ return !!h && inTerritory(h, x, z) && ((store.relTo(h.id).status === 'ally' && foe(store.rel(nid, h.id))) || (store.rel(nid, h.id).status === 'ally' && foe(store.relTo(h.id)))); };
  const foe = (r) => r.status === 'enemy' || (r.status === 'war' && net.time() >= (r.warAt || 0));
  const live = (v) => v && v.def && v.obj && v.hp > 0 && !v.own;

  /** Işını birim kutularına karşı sınar; en yakın t */
  function rayUnits(org, dir, max) {
    let best = max, hit = null; for (const v of views.map.values()) { if (!live(v)) continue; const s = v.def.size, R = Math.hypot(s[0], s[1], s[2]) / 2, wx = v.x - org.x, wy = v.y + s[1] / 2 - org.y, wz = v.z - org.z, k = wx * dir.x + wy * dir.y + wz * dir.z; if (k < 0 || k > best + R) continue; if (wx * wx + wy * wy + wz * wz - k * k > R * R) continue;
      const t = segBox(org.x, org.y, org.z, org.x + dir.x * best, org.y + dir.y * best, org.z + dir.z * best, { x: v.x, y: v.y + s[1] / 2, z: v.z, yaw: v.yaw, hx: s[0] / 2, hy: s[1] / 2, hz: s[2] / 2 }); if (t >= 0) { best *= t; hit = v; } }
    W.rayHit = hit; return best;
  }
  /** Kameranın baktığı nokta */
  W.updateAim = () => {
    const c = engine.camera, w = WEAPONS[W.id], far = Math.max(600, Math.min(3000, (w?.range || 1000) * 1.1)); d.copy(cam.fwd); const skip = cam.inside ? 0.5 : Math.max(0, cam.dist - 0.2); o.copy(c.position).addScaledVector(d, skip);
    world.ray(o, d, far, true, solid); let t = solid.t; W.aimKind = solid.kind; W.aimBox = solid.box; const u = rayUnits(o, d, t); if (u < t) { t = u; W.aimKind = 'unit'; } W.aimUnit = W.aimKind === 'unit' ? W.rayHit : null; W.aimPoint.copy(o).addScaledVector(d, t); W.aimDist = t + skip;
  };

  const muzzleOf = (v, w, out) => {
    if (player.cls === 'soldier') { out.set(player.pose.x, player.pose.y + (player.s.crouch > 0.5 ? 1.0 : player.s.swim ? 1.5 : 1.42), player.pose.z); b.set(Math.cos(cam.yaw), 0, -Math.sin(cam.yaw)); return out.addScaledVector(b, 0.18).addScaledVector(cam.fwd, 0.55); }
    if (w === 'torpedo') { const sd = Math.sign(wrapPi(v.yaw - Math.atan2(-(W.aimPoint.x - v.x), -(W.aimPoint.z - v.z)))) || 1; return out.set(v.x - v.fz * sd * (v.def.size[0] / 2 + 0.8), 0.6, v.z + v.fx * sd * (v.def.size[0] / 2 + 0.8)); }
    if (w === 'destroyer_sam') return out.set(v.x - v.fx * 12, v.y + 13, v.z - v.fz * 12);
    if (w === 'bomb' || w === 'aam' || w === 'agm' || w === 'heli_rocket') { const sd = W.count & 1 ? 1 : -1, s = v.def.size; dq.set(v.qx, v.qy, v.qz, v.qw); return out.set(sd * s[0] * (v.cls === 'heli' ? 0.36 : 0.26), v.cls === 'heli' ? 1.5 : 1.0, -s[2] * 0.05).applyQuaternion(dq).add(a.set(v.x, v.y, v.z)); }
    return views.muzzle(v, out);
  };
  const carrier = (v) => [v.vx, v.vy, v.vz];

  /** Tareti nişan noktasına sınırlı hızla çevirir; gerçek namlu yönünü hesaplar */
  function turret(v, dt) {
    const T = TURRET[player.type], w = WEAPONS[W.id]; dq.set(v.qx, v.qy, v.qz, v.qw); if (!T) return; qi.copy(dq).invert();
    a.set(0, PIVOT[player.type] || 2, player.type === 'heli' ? -4 : 0).applyQuaternion(dq).add(b.set(v.x, v.y, v.z)); if (v.obj && v.muzzleY) a.y = v.y + v.muzzleY;
    const gun = w && (w.kind === 'bullet' || w.kind === 'shell'), sp = gun ? w.speed : 900; solveAim(arr(a), arr(W.aimPoint), [0, 0, 0], carrier(v), sp, gun ? w.gravity : 0, sol); d.set(...sol.d).applyQuaternion(qi);
    let ty = Math.atan2(-d.x, -d.z); const tp = clamp(Math.asin(clamp(d.y, -1, 1)), T.lo, T.hi); if (T.y) ty = clamp(ty, -T.y, T.y);
    const g = W.tur, dy = T.y ? ty - g.ay : wrapPi(ty - g.ay); g.ay = wrapPi(g.ay + clamp(dy, -T.r * dt, T.r * dt)); g.ap += clamp(tp - g.ap, -T.e * dt, T.e * dt); W.aligned = Math.abs(dy) < 0.05 && Math.abs(tp - g.ap) < 0.05;
    W.barrel ||= new THREE.Vector3(); W.barrel.set(0, 0, -1).applyEuler(eu.set(g.ap, g.ay, 0, 'YXZ')).applyQuaternion(dq);
  }

  /** Seçili silahın fiili atış yönü (saçılmasız) */
  function direction(v) {
    const w = WEAPONS[W.id]; if (!w) return; dq.set(v.qx, v.qy, v.qz, v.qw); nose.set(0, 0, -1).applyQuaternion(dq); const D = W.fireDir; muzzleOf(v, W.id, o); W.muzzle ||= new THREE.Vector3(); W.muzzle.copy(o);
    if (player.cls === 'soldier') { solveAim(arr(o), arr(W.aimPoint), [0, 0, 0], carrier(v), w.kind === 'missile' ? 200 : w.speed, w.kind === 'missile' ? 0 : w.gravity, sol); D.set(...sol.d); if (Math.acos(clamp(D.dot(cam.fwd), -1, 1)) > 0.5) D.copy(cam.fwd); W.firePoint.copy(W.aimPoint); return; }
    if (W.id === 'jet_cannon') { D.copy(nose); far(v, D, w); return; }
    if (W.id === 'heli_rocket') { // podlar burunla; küçük açıda nişan noktasına yaklaştırılır
      solveAim(arr(o), arr(W.aimPoint), [0, 0, 0], carrier(v), w.speed, w.gravity, sol); D.set(...sol.d); const an = Math.acos(clamp(D.dot(nose), -1, 1)), mx = 0.3; if (an > mx) { D.lerp(nose, 1 - mx / an).normalize(); far(v, D, w); } else W.firePoint.copy(W.aimPoint); return; }
    if (w.kind === 'missile') { if (player.type === 'destroyer') { const t = W.lock.target; if (t) D.set(t.x - o.x, t.y + 2 - o.y, t.z - o.z).normalize(); else D.copy(cam.fwd); D.y = Math.max(D.y, 0.12); D.normalize(); } else D.copy(nose); W.firePoint.copy(o).addScaledVector(player.type === 'destroyer' ? D : nose, 900); return; }
    if (w.kind === 'bomb') { D.set(0, -1, 0); return; }
    if (w.kind === 'torpedo') { D.set(W.aimPoint.x - o.x, 0, W.aimPoint.z - o.z).normalize(); W.firePoint.copy(W.aimPoint); return; }
    D.copy(W.barrel || nose); far(v, D, w);
  }
  /** Namlu yönünde merminin nişan uzaklığında geçeceği nokta */
  function far(v, D, w) { const t = Math.min(W.aimDist, w.range) / w.speed, V = v; W.firePoint.set(W.muzzle.x + (D.x * w.speed + V.vx) * t, W.muzzle.y + (D.y * w.speed + V.vy) * t - 4.905 * w.gravity * t * t, W.muzzle.z + (D.z * w.speed + V.vz) * t); if (player.type === 'fighter' || player.type === 'bomber') W.firePoint.sub(b.set(V.vx * t, V.vy * t, V.vz * t)); }

  // --- Kilit
  function candidates(v, w) {
    const dir = player.cls === 'plane' || player.cls === 'heli' ? nose : cam.fwd, cone = Math.cos(SEEKER[w.seeker] || 0.25), out = []; o.set(v.x, v.y + 1, v.z);
    for (const u of views.map.values()) { if (!live(u) || !w.targets.includes(u.def.armor) || !W.hostile(u.nationId, u.x, u.z)) continue; if (u.def.armor === 'air' && u.y - Math.max(0, world.heightAt(u.x, u.z)) < 2 && u.speed < 20) continue; a.set(u.x - o.x, u.y + u.def.size[1] / 2 - o.y, u.z - o.z); const D = a.length(); if (D > w.range || D < 25) continue; const k = a.dot(dir) / D; if (k > cone) out.push({ ang: Math.acos(clamp(k, -1, 1)), v: u, D }); }
    if (w.targets.includes('building')) for (const n of store.nations.values()) { if ((n.eliminated && !n.owner) || !n.buildings || Math.hypot(n.x - o.x, n.z - o.z) > w.range + 500) continue; const r = store.relTo(n.id); if (!(r.status === 'war' && net.time() >= (r.warAt || 0))) continue; for (const q of n.buildings) { const p = buildingPose(n, q); a.set(p.x - o.x, p.y + 3 - o.y, p.z - o.z); const D = a.length(), k = a.dot(dir) / D; if (D < w.range && k > cone) out.push({ ang: Math.acos(clamp(k, -1, 1)) + 0.02, n, q, p: { x: p.x, y: p.y + 3, z: p.z }, D }); } }
    return out.sort((x, y) => x.ang - y.ang);
  }
  const keyOf = (c) => (c.v ? 'u' + c.v.id : 'b' + c.n.id + ':' + c.q.id);
  function locking(v, dt) {
    const w = WEAPONS[W.id], L = W.lock; if (!w || w.kind !== 'missile' || (W.ammo[W.id] ?? 1) <= 0 || (player.cls === 'soldier' && !player.aiming)) { L.state = 'none'; L.target = null; L.progress = 0; L.key = null; return; }
    const c = candidates(v, w); let cur = c.find((x) => keyOf(x) === L.key); if (W.cycle && c.length) { const i = cur ? c.indexOf(cur) : -1; cur = c[(i + 1) % c.length]; L.progress = 0; L.key = keyOf(cur); } W.cycle = 0;
    if (!cur && c.length) { cur = c[0]; L.progress = 0; L.key = keyOf(cur); }
    if (!cur && w.seeker === 'laser' && W.aimKind && W.aimKind !== 'unit' && W.aimDist < w.range && W.aimDist > 60) { // yer noktası
      if (L.key !== 'p') { L.key = 'p'; L.progress = 0; } L.target = { x: W.aimPoint.x, y: W.aimPoint.y, z: W.aimPoint.z }; L.kind = 'point'; a.set(L.target.x - v.x, L.target.y - v.y, L.target.z - v.z).normalize(); if (a.dot(nose) < Math.cos(0.6)) { L.state = 'none'; L.target = null; L.progress = 0; return; }
    } else if (cur) { L.kind = cur.v ? 'unit' : 'building'; L.target = cur.v ? cur.v : cur.p; L.ref = cur; } else { L.progress = Math.max(0, L.progress - dt * 2); if (L.progress <= 0) { L.state = 'none'; L.target = null; L.key = null; } return; }
    L.progress = Math.min(1, L.progress + dt / w.lock); L.state = L.progress >= 1 ? 'locked' : 'locking'; W.beep -= dt; if (W.beep <= 0) { W.beep = L.state === 'locked' ? 0.24 : 0.36 - L.progress * 0.16; audio.play(L.state === 'locked' ? 'locked_tone' : 'lock_tone', { vol: 0.45 }); }
  }
  /** Önleme işareti: nişana en yakın düşman için */
  function leading(v) {
    W.lead = null; const w = WEAPONS[W.id]; if (!w || player.cls === 'soldier' || !(w.kind === 'bullet' || w.kind === 'shell' || w.kind === 'rocket' || w.kind === 'torpedo')) return; const fixed = W.id === 'jet_cannon', dir = fixed ? nose : cam.fwd; let best = null, bs = fixed ? 0.5 : 0.3;
    for (const u of views.map.values()) { if (!live(u) || !W.hostile(u.nationId, u.x, u.z)) continue; if (w.kind === 'torpedo' ? u.cls !== 'sea' : u.def.armor === 'flesh' && u.speed < 1) continue; a.set(u.x - v.x, u.y - v.y, u.z - v.z); const D = a.length(); if (D > w.range * 1.3 || D < 15) continue; const s = Math.acos(clamp(a.dot(dir) / D, -1, 1)) + D * 2e-5; if (s < bs) { bs = s; best = u; } }
    if (!best) return; const h = best.def.size[1] / 2, p = [best.x, w.kind === 'torpedo' ? 0 : best.y + h, best.z]; solveAim(arr(W.muzzle), p, [best.vx, w.kind === 'torpedo' ? 0 : best.vy, best.vz], w.kind === 'torpedo' ? [0, 0, 0] : carrier(v), w.speed, w.gravity, sol); if (!Number.isFinite(sol.t) || sol.t * w.speed > w.range * 1.25) return;
    if (fixed) { const D = Math.hypot(p[0] - W.muzzle.x, p[1] - W.muzzle.y, p[2] - W.muzzle.z); W.aimDist = D; W.lead = { x: W.muzzle.x + sol.d[0] * D, y: W.muzzle.y + sol.d[1] * D, z: W.muzzle.z + sol.d[2] * D, u: best }; } else W.lead = { x: sol.hit[0], y: sol.hit[1], z: sol.hit[2], u: best };
  }

  function shoot(v) {
    const w = WEAPONS[W.id], id = W.id, foot = player.cls === 'soldier'; direction(v); const O = W.muzzle, D = d.copy(W.fireDir);
    const spr = (w.spread || 0) * (foot ? (player.aiming ? 0.35 : 1.4) * (player.s.crouch > 0.5 ? 0.7 : 1) + W.bloom * 1.6 : 1); if (spr) { const r = Math.sqrt(Math.random()) * spr, t = Math.random() * 6.283; a.set(D.z, 0, -D.x).normalize(); b.crossVectors(D, a); D.addScaledVector(a, Math.cos(t) * r).addScaledVector(b, Math.sin(t) * r).normalize(); }
    const m = { t: 'fire', w: id, o: [r2(O.x), r2(O.y), r2(O.z)], d: [r4(D.x), r4(D.y), r4(D.z)] }, L = W.lock; if ((w.kind === 'missile') && L.target) { if (L.kind === 'unit') m.tgt = L.target.id; else if (L.kind === 'building') m.tgtB = [L.ref.n.id, L.ref.q.id]; else m.tgtP = [r2(L.target.x), r2(L.target.y), r2(L.target.z)]; } if (w.kind === 'torpedo' && W.lead?.u) m.tgt = W.lead.u.id;
    net.send(m); W.count++; W.lastShot = now(); W.firingUntil = now() + 0.12; if (W.ammo[id] != null) W.ammo[id] = Math.max(0, W.ammo[id] - 1);
    if (w.kind === 'bullet' || w.kind === 'shell' || w.kind === 'rocket') { const x = D.x * w.speed + v.vx, y = D.y * w.speed + v.vy, z = D.z * w.speed + v.vz, sp = Math.hypot(x, y, z); if (w.rpm < 1000 || W.count % 2 === 0) engine.fx.shot({ o: arr(O), d: [x / sp, y / sp, z / sp], v: sp, w: id }); }
    if (w.kind !== 'bomb') { if (foot && !cam.hideOwn) { const g = v.gun?.userData.parts?.muzzle, n = Array.isArray(g) ? g[0] : g; if (n) { n.updateWorldMatrix(true, false); O.setFromMatrixPosition(n.matrixWorld); } } else if (foot && cam.fp) W.fpMuzzle?.(O); engine.fx.muzzle(O, D, id); }
    if (id !== 'jet_cannon' || W.count % 3 === 0) audio.play(SHOT_SOUND[id] || 'shot_mg', { pos: arr(O), rate: 0.96 + Math.random() * 0.08 });
    v.kick = 1; const rc = RECOIL[id] || 0; if (foot) { cam.pitch = Math.min(1.45, cam.pitch + rc * (player.aiming ? 0.7 : 1)); cam.yaw += (Math.random() - 0.5) * rc * 0.9; cam.kick += rc * 0.5; W.bloom = Math.min(1, W.bloom + (id === 'rifle' ? 0.09 : 0.5)); } else { cam.kick += rc; if (player.cls === 'land' && id === 'tank_cannon') { const s = player.s; s.pv += Math.cos(W.tur.ay) * 0.5; s.rv += Math.sin(W.tur.ay) * -0.3; s.vx -= D.x * 0.5; s.vz -= D.z * 0.5; } if (id === 'tank_cannon' || id === 'destroyer_gun') engine.fx.dust?.({ x: O.x, y: Math.max(0.3, v.y + 0.2), z: O.z }, 1.6); }
    if (foot && W.ammo[id] === 0 && !(W.reserve?.[id] === 0)) net.send({ t: 'reload' });
    if (w.kind === 'missile') { L.progress = player.type === 'destroyer' || w.seeker === 'ir' ? 0.35 : 0; }
  }

  /** can: ateş serbest mi */
  W.update = (dt, v, can) => {
    if (!v || !player.s) return; W.updateAim(); turret(v, dt); direction(v); leading(v); locking(v, dt); W.bloom = Math.max(0, W.bloom - dt * (W.id === 'rifle' ? 1.5 : 1)); W.ccip = null; const w = WEAPONS[W.id]; if (!w) return;
    if (w.kind === 'bomb') W.ccip = impactPoint(arr(W.muzzle), carrier(v), 1, world.terrain);
    const trig = can && input.left && (input.active()), t = now(); if (!trig) W.semi = false; if (!trig) return;
    if (!w.auto && W.semi && w.kind !== 'bomb') return; // tek atışlık: her atış için yeniden bas
    if (t < (W.nextAt[W.id] || 0) || W.reloading()) return; const n = W.ammo[W.id];
    if (n != null && n <= 0) { if (!W.semi) { audio.play('empty', { vol: 0.6 }); W.semi = true; if (player.cls === 'soldier') W.reload(); W.nextAt[W.id] = t + 0.3; } return; }
    if (player.cls === 'soldier' && (player.s.chute || (player.s.swim && w.kind !== 'bullet'))) return; if (w.kind === 'missile' && W.lock.state !== 'locked') { if (!W.semi) { audio.play('empty', { vol: 0.5 }); W.semi = true; W.needLock = t; } return; }
    if (w.kind === 'bomb' && v.y - Math.max(0, world.heightAt(v.x, v.z)) < 8) return; if (player.cls === 'plane' && player.s.ground) return;
    const iv = 60 / w.rpm; let k = 0; W.nextAt[W.id] = Math.max(W.nextAt[W.id] || 0, t - Math.min(dt, 0.1)); while (W.nextAt[W.id] <= t && k++ < 5) { shoot(v); W.nextAt[W.id] += iv; if ((W.ammo[W.id] ?? 1) <= 0) break; } W.semi = true;
  };
  W.reloadProgress = () => { if (!W.reloading()) { reloadShown = false; return 0; } if (!reloadShown) { reloadShown = true; audio.play('reload', { vol: 0.7 }); } return clamp(1 - (W.reloadUntil - net.time()) / WEAPONS[W.id].reload, 0.01, 1); };
  return W;
}
