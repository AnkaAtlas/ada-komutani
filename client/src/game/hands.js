// Birinci şahısta eldeki silah ve kollar. Kamerayla birlikte taşınır, sahnedeki ışığı kullanır.
import * as THREE from 'three';
import { lite } from '../engine/cheap.js';

// Silahın göz uzayındaki yeri: kalça ve nişan (gez-arpacık göz hizasında)
const POSE = {
  rifle: { hip: [0.17, -0.2, -0.42], aim: [0, -0.187, -0.34], g1: [0, -0.06, 0.02], g2: [0, 0.0, -0.3] },
  sniper: { hip: [0.18, -0.21, -0.42], aim: [0, -0.215, -0.34], g1: [0, -0.05, 0.03], g2: [0, 0.02, -0.26] },
  rpg: { hip: [0.2, -0.2, -0.34], aim: [0.12, -0.19, -0.3], g1: [0, -0.08, 0.02], g2: [-0.01, 0.05, -0.2] },
  manpads: { hip: [0.21, -0.25, -0.34], aim: [0.13, -0.23, -0.3], g1: [0, -0.08, 0.02], g2: [-0.01, 0.04, -0.28] },
};
const p = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler(), a = new THREE.Vector3(), b = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);

export function createHands({ engine, store }) {
  const root = new THREE.Group(); root.visible = false; root.name = 'eller'; engine.scene.add(root); const guns = {}; let cur = null, id = '', k = 0, rl = 0, sway = new THREE.Vector2(), last = new THREE.Quaternion();
  const cloth = lite(new THREE.MeshStandardMaterial({ name: 'kol', color: '#4d5538', roughness: 0.95 })), glove = lite(new THREE.MeshStandardMaterial({ name: 'eldiven', color: '#2b2c28', roughness: 0.9 }));
  const arm = () => { const g = new THREE.Group(), s = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.052, 1, 8).translate(0, 0.5, 0), cloth), h = new THREE.Mesh(new THREE.SphereGeometry(0.043, 8, 6).scale(0.85, 1, 1.15), glove); s.frustumCulled = h.frustumCulled = false; g.add(s, h); g.userData = { s, h }; root.add(g); return g; }, R = arm(), L = arm();
  /** Kolu dirsekten ele uzatır (yerel uzay) */
  function put(g, hand, elbow) { const { s, h } = g.userData; a.copy(hand).sub(elbow); const d = a.length(); s.position.copy(elbow); s.quaternion.setFromUnitVectors(up, a.divideScalar(d || 1)); s.scale.set(1, Math.max(0.05, d - 0.02), 1); h.position.copy(hand); }
  const H = {
    hide() { root.visible = false; },
    update(dt, o) {
      const P = POSE[o.weapon]; root.visible = !!(o.on && P && !o.swim); if (!root.visible) return; const cam = engine.camera;
      if (id !== o.weapon) { if (cur) cur.visible = false; id = o.weapon; cur = guns[id]; if (!cur) { cur = guns[id] = engine.createUnit('w_' + id, { color: store.mine()?.color || '#888888' }); cur.autoUpdate = false; cur.levels.forEach((l, i) => { l.object.visible = i === 0; }); cur.traverse((m) => { if (m.isMesh) { m.frustumCulled = false; m.castShadow = false; } }); root.add(cur); } cur.visible = true; k = 0; rl = 0.6; }
      k += ((o.aim ? 1 : 0) - k) * Math.min(1, dt * 13); const re = o.reload > 0 && o.reload < 1 ? Math.sin(o.reload * Math.PI) : 0; rl += (re - rl) * Math.min(1, dt * 10);
      // fare dönüşünde silah biraz geriden gelir
      q.copy(last).invert().multiply(cam.quaternion); e.setFromQuaternion(q, 'YXZ'); last.copy(cam.quaternion); sway.x += (Math.max(-0.05, Math.min(0.05, e.y * 0.9)) - sway.x) * Math.min(1, dt * 9); sway.y += (Math.max(-0.05, Math.min(0.05, e.x * 0.9)) - sway.y) * Math.min(1, dt * 9);
      const m = 1 - k * 0.85, run = o.speed > 6 ? 1 - k : 0, bx = Math.cos(o.bob) * 0.011 * o.amp * m, by = -Math.abs(Math.sin(o.bob)) * 0.014 * o.amp * m;
      p.set(P.hip[0] + (P.aim[0] - P.hip[0]) * k + bx + sway.x * m, P.hip[1] + (P.aim[1] - P.hip[1]) * k + by - sway.y * m - rl * 0.07 - run * 0.03, P.hip[2] + (P.aim[2] - P.hip[2]) * k + Math.min(0.07, o.kick * 2.2));
      cur.position.copy(p); cur.rotation.set(-rl * 0.55 + Math.min(0.12, o.kick * 1.5) - run * 0.12, sway.x * 1.4 + run * 0.35 + rl * 0.2, rl * 0.45 + run * 0.12, 'YXZ');
      q.setFromEuler(cur.rotation); b.set(...P.g1).applyQuaternion(q).add(p); put(R, b, a.set(0.3, -0.42, 0.12).clone()); b.set(...P.g2); b.y -= rl * 0.12; b.z += rl * 0.16; b.applyQuaternion(q).add(p); put(L, b, a.set(-0.24, -0.44, -0.02).clone());
      root.position.copy(cam.position); root.quaternion.copy(cam.quaternion);
    },
    /** Namlu ucu (dünya) */
    muzzle(out) { const n = cur?.userData.parts?.muzzle, g = Array.isArray(n) ? n[0] : n; if (!root.visible || !g) return out; g.updateWorldMatrix(true, false); return out.setFromMatrixPosition(g.matrixWorld); },
  };
  return H;
}
