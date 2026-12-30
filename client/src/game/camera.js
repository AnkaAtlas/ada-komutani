// Kameralar: omuz üstü, araç dış/kokpit, ölüm. Engel çarpışması, FOV ve sarsıntı.
import * as THREE from 'three';
import { clamp, wrapPi } from '../../../shared/geom.js';

const UP = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), w = new THREE.Vector3(), piv = new THREE.Vector3(), f = new THREE.Vector3(), q = new THREE.Quaternion(), qa = new THREE.Quaternion(), m = new THREE.Matrix4(), e = new THREE.Euler();
const EXT = { jeep: [8.5, 3.1], apc: [11.5, 4.2], tank: [12, 4.4], patrol: [24, 7.5], landing: [30, 10], destroyer: [82, 25], heli: [17, 4.6], fighter: [21, 4.2], bomber: [25, 5], cargo: [45, 10] };
/** COD tarzı: ayar 4:3 yatay açı; dikey açıya çevrilir */
export const vfov = (h) => 2 * Math.atan(Math.tan(h * Math.PI / 360) * 0.75) * 180 / Math.PI;

export function createCam({ engine, settings, world }) {
  const cam = engine.camera; let fov = vfov(settings.v.fov), shakeT = 0;
  const C = {
    inside: false, hideOwn: false, zoom: 1, kick: 0, buffet: 0, dist: 3, side: 0.5, eye: 1.6,
    /** yaw/pitch bakış (yaya, kara, deniz, helikopter) */ yaw: 0, pitch: 0, freeYaw: 0, freePitch: 0,
    /** uçak nişan yönü ve kamera yönelimi */ aimQ: new THREE.Quaternion(), camQ: new THREE.Quaternion(), fwd: new THREE.Vector3(0, 0, -1), first: true,
    dir(out) { return out.set(-Math.sin(C.yaw) * Math.cos(C.pitch), Math.sin(C.pitch), -Math.cos(C.yaw) * Math.cos(C.pitch)); },
  };
  const solid = {};
  /** Pivottan geriye bakarken araya giren engele dek yaklaş */
  function pull(p, back, dist, pad = 0.25) { world.ray(p, back, dist + pad, true, solid); return Math.max(0.3, Math.min(dist, solid.t - pad)); }
  function shake(dt, amp) { shakeT += dt; const k = settings.v.reduceShake ? 0.25 : 1, a = amp * k; if (a < 1e-4) return; cam.rotateX((Math.sin(shakeT * 47) + Math.sin(shakeT * 31.3)) * 0.5 * a); cam.rotateY((Math.sin(shakeT * 41.7) + Math.sin(shakeT * 27.1)) * 0.5 * a); cam.rotateZ(Math.sin(shakeT * 36) * 0.6 * a); }
  function setFov(target, dt) { fov += (target - fov) * Math.min(1, dt * 12); if (Math.abs(cam.fov - fov) > 0.01) { cam.fov = fov; cam.updateProjectionMatrix(); } }
  const base = () => vfov(+settings.v.fov);

  C.foot = (vw, dt, o) => { // o: {aim, zoom, scope, crouch, swim}
    const ey = o.crouch ? 1.12 : o.swim ? 1.75 : 1.58; C.eye += (ey - C.eye) * Math.min(1, dt * 10); const yaw = C.yaw + C.freeYaw, pitch = clamp(C.pitch + C.freePitch, -1.5, 1.5);
    q.setFromEuler(e.set(pitch, yaw, 0, 'YXZ')); f.set(0, 0, -1).applyQuaternion(q); C.inside = !!o.scope; C.hideOwn = !!o.scope || !!o.first; C.fp = !!o.first && !o.scope;
    if (C.fp) { // birinci şahıs: göz hizası, yürürken hafif salınım
      const sp = Math.hypot(vw.vx || 0, vw.vz || 0); C.bobT = (C.bobT || 0) + dt * Math.min(12, 5 + sp * 1.1) * (sp > 0.6 ? 1 : 0); C.bobA = (C.bobA || 0) + ((sp > 0.6 && !o.swim ? Math.min(1, sp / 5) : 0) * (o.aim ? 0.25 : 1) - (C.bobA || 0)) * Math.min(1, dt * 8); const k = settings.v.reduceShake ? 0.25 : 1;
      cam.position.set(vw.x, vw.y + C.eye + 0.06 + Math.sin(C.bobT * 2) * 0.028 * C.bobA * k, vw.z).addScaledVector(f, 0.12); C.dist = 3.1; C.side = 0.68; const g = Math.max(world.heightAt(cam.position.x, cam.position.z), 0) + 0.2; if (cam.position.y < g) cam.position.y = g;
      cam.quaternion.copy(q); C.kick *= Math.exp(-dt * 12); cam.rotateX(C.kick); C.fwd.set(0, 0, -1).applyQuaternion(cam.quaternion); setFov(2 * Math.atan(Math.tan(base() * Math.PI / 360) / (o.zoom || 1)) * 180 / Math.PI, dt); shake(dt, 0); return;
    }
    const td = o.scope ? 0 : o.aim ? 1.35 : 3.1, ts = o.aim ? 0.5 : 0.68; C.dist += (td - C.dist) * Math.min(1, dt * 12); C.side += (ts - C.side) * Math.min(1, dt * 12);
    piv.set(vw.x, vw.y + C.eye, vw.z); if (o.scope) { cam.position.copy(piv).addScaledVector(f, 0.25); } else {
      v.set(1, 0, 0).applyQuaternion(q); const s = pull(piv, v, C.side, 0.2); piv.addScaledVector(v, s); piv.y += 0.12; w.copy(f).negate(); const d = pull(piv, w, C.dist); cam.position.copy(piv).addScaledVector(w, d); const g = Math.max(world.heightAt(cam.position.x, cam.position.z), 0) + 0.25; if (cam.position.y < g) cam.position.y = g; }
    cam.quaternion.copy(q); C.kick *= Math.exp(-dt * 12); cam.rotateX(C.kick); C.fwd.set(0, 0, -1).applyQuaternion(cam.quaternion); setFov(2 * Math.atan(Math.tan(base() * Math.PI / 360) / (o.zoom || 1)) * 180 / Math.PI, dt); shake(dt, 0);
  };
  /** Kara, deniz, helikopter: fareyle yörünge */
  C.orbit = (vw, dt, o) => { // {type, zoom, cockpit, speedK}
    C.fp = false;
    const [d0, h0] = EXT[vw.type] || [10, 3]; const yaw = C.yaw + C.freeYaw, pitch = clamp(C.pitch + C.freePitch, -1.35, 1.35); q.setFromEuler(e.set(pitch, yaw, 0, 'YXZ')); f.set(0, 0, -1).applyQuaternion(q); C.inside = !!o.cockpit; C.hideOwn = false;
    if (o.cockpit) { C.seat(vw, cam.position); if (vw.cls === 'heli') { /* gövdeyle sallan */ qa.set(vw.qx, vw.qy, vw.qz, vw.qw); } }
    else { const zk = o.zoom > 1 ? 0.55 : 1; C.dist += (d0 * zk - C.dist) * Math.min(1, dt * 6); C.up = (C.up ?? h0) + (h0 - (C.up ?? h0)) * Math.min(1, dt * 6); piv.set(vw.x, vw.y + C.up, vw.z); w.copy(f).negate(); const d = pull(piv, w, C.dist, 0.4); cam.position.copy(piv).addScaledVector(w, d); const g = Math.max(world.heightAt(cam.position.x, cam.position.z), 0) + 0.5; if (cam.position.y < g) cam.position.y = g; }
    cam.quaternion.copy(q); C.kick *= Math.exp(-dt * 9); cam.rotateX(C.kick); C.fwd.set(0, 0, -1).applyQuaternion(cam.quaternion); setFov(2 * Math.atan(Math.tan((base() + (o.speedK || 0) * 7) * Math.PI / 360) / (o.zoom || 1)) * 180 / Math.PI, dt); shake(dt, C.buffet * 0.006);
  };
  /** Pilot gözü: cockpit boş düğümü ya da ölçüden kestirim */
  C.seat = (vw, out) => { const n = vw.obj?.userData.parts?.cockpit, c = Array.isArray(n) ? n[0] : n; if (c) { c.updateWorldMatrix(true, false); return out.setFromMatrixPosition(c.matrixWorld); } const s = vw.def.size; q.set(vw.qx, vw.qy, vw.qz, vw.qw); const o = vw.cls === 'plane' ? [0, s[1] * 0.56, -s[2] * 0.25] : vw.cls === 'sea' ? [0, s[1] * 0.75, -s[2] * 0.05] : [0, s[1] * 0.95, -s[2] * 0.08]; return out.set(...o).applyQuaternion(q).add(w.set(vw.x, vw.y, vw.z)); };
  /** Uçak: assist'te kamera nişan yönünü, direct'te burnu izler */
  C.plane = (vw, dt, o) => { // {type, cockpit, assist, speedK, zoom, free}
    C.fp = false;
    qa.set(vw.qx, vw.qy, vw.qz, vw.qw); const [d0, h0] = EXT[vw.type]; if (C.first) { C.camQ.copy(o.assist ? C.aimQ : qa); C.first = false; }
    C.inside = !!o.cockpit; C.hideOwn = false; const tgt = o.assist ? C.aimQ : qa; C.camQ.slerp(tgt, 1 - Math.exp(-dt * (o.assist ? 14 : o.cockpit ? 40 : 5)));
    q.copy(C.camQ); if (C.freeYaw || C.freePitch) q.multiply(qa.setFromEuler(e.set(C.freePitch, C.freeYaw, 0, 'YXZ')));
    if (o.cockpit) { C.seat(vw, cam.position); if (o.assist) { /* baş, nişan yönüne bakar; ufuk uçakla yatar */ qa.set(vw.qx, vw.qy, vw.qz, vw.qw); f.set(0, 0, -1).applyQuaternion(q); w.set(0, 1, 0).applyQuaternion(qa); m.lookAt(v.set(0, 0, 0), f, w); q.setFromRotationMatrix(m); } }
    else { f.set(0, 0, -1).applyQuaternion(q); w.set(0, 1, 0).applyQuaternion(q); C.dist += (d0 * (1 + (o.speedK || 0) * 0.25) / (o.zoom > 1 ? 1.5 : 1) - C.dist) * Math.min(1, dt * 4); cam.position.set(vw.x, vw.y + vw.def.size[1] * 0.4, vw.z).addScaledVector(f, -C.dist).addScaledVector(w, h0); const g = Math.max(world.heightAt(cam.position.x, cam.position.z), 0) + 1; if (cam.position.y < g) cam.position.y = g; }
    cam.quaternion.copy(q); C.kick *= Math.exp(-dt * 10); C.fwd.set(0, 0, -1).applyQuaternion(cam.quaternion); setFov(2 * Math.atan(Math.tan((base() + (o.speedK || 0) * 12) * Math.PI / 360) / (o.zoom || 1)) * 180 / Math.PI, dt); shake(dt, C.buffet * 0.012);
  };
  /** Uçak nişan yönünü fareyle döndürür; ufku yavaşça düzeltir */
  C.turnAim = (dx, dy, dt) => {
    const A = C.aimQ; if (dx) A.multiply(qa.setFromAxisAngle(UP, -dx)); if (dy) A.multiply(qa.setFromAxisAngle(v.set(1, 0, 0), -dy));
    f.set(0, 0, -1).applyQuaternion(A); w.set(0, 1, 0).applyQuaternion(A); const k = 1 - Math.abs(f.y); if (k > 0.03) { v.crossVectors(f, UP).normalize(); piv.crossVectors(v, f); const a = Math.atan2(w.dot(v), w.dot(piv)); A.multiply(qa.setFromAxisAngle(v.set(0, 0, 1), a * Math.min(1, dt * 2.2 * Math.min(1, k * 4)))); } A.normalize();
  };
  C.death = (p, dt, t) => { C.fp = false; C.inside = C.hideOwn = false; const a = C.yaw + t * 0.16; piv.set(p.x, Math.max(p.y, 0) + 1.2, p.z); w.set(Math.sin(a) * 0.86, 0.5, Math.cos(a) * 0.86); const d = pull(piv, w, (p.r || 7) + Math.min(12, t * 2.5)); cam.position.copy(piv).addScaledVector(w, d); cam.lookAt(piv); C.fwd.set(0, 0, -1).applyQuaternion(cam.quaternion); setFov(base(), dt); };
  C.top = (cx, cz, h, yaw, dt) => { C.fp = false; cam.position.set(cx + Math.sin(yaw) * h * 0.55, h, cz + Math.cos(yaw) * h * 0.55); cam.lookAt(v.set(cx, 2, cz)); C.fwd.set(0, 0, -1).applyQuaternion(cam.quaternion); C.hideOwn = C.inside = false; setFov(50, dt); };
  /** Uzaktan izleme: noktanın çevresinde yörünge; duvara girmez */
  C.watch = (x, y, z, yaw, pitch, dist, dt) => { C.fp = false; C.inside = C.hideOwn = false; q.setFromEuler(e.set(pitch, yaw, 0, 'YXZ')); f.set(0, 0, -1).applyQuaternion(q); piv.set(x, y, z); w.copy(f).negate(); const d = dist > 40 ? dist : Math.max(Math.min(3, dist), pull(piv, w, dist, 0.4)); cam.position.copy(piv).addScaledVector(w, d); const g = Math.max(world.heightAt(cam.position.x, cam.position.z), 0) + 0.6; if (cam.position.y < g) cam.position.y = g; cam.quaternion.copy(q); C.fwd.copy(f); setFov(base(), dt); };
  C.settle = () => { const k = 0; C.freeYaw *= k; C.freePitch *= k; };
  C.wrap = () => { C.yaw = wrapPi(C.yaw); };
  return C;
}
