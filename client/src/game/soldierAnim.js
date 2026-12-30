// Asker animasyonu: klip yok; kemikler model uzayında iki kemikli IK ile döndürülür. Kemik yerel eksenlerinden bağımsızdır.
import * as THREE from 'three';
import { lite } from '../engine/cheap.js';

const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();
const NAMES = ['hips', 'spine', 'chest', 'head', 'armUL', 'armLL', 'handL', 'armUR', 'armLR', 'handR', 'legUL', 'legLL', 'footL', 'legUR', 'legLR', 'footR'];
const norm = (n) => n.replace(/^L\d_/, '').replace(/[._]\d+$/, '');
const t1 = V(), t2 = V(), t3 = V(), t4 = V(), q1 = Q(), q2 = Q(), m1 = new THREE.Matrix4();
const lerp = (a, b, t) => a + (b - a) * t, S = Math.sin, C = Math.cos;

/** Kemikleri bulur, bekleme duruşunu model uzayında kaydeder. Kemik yoksa null. */
export function createRig(obj) {
  const rigs = []; const inv = new THREE.Matrix4(); THREE.Object3D.prototype.updateMatrixWorld.call(obj, true); /* izlenen birimde kendi yöntemi kapalıdır */ inv.copy(obj.matrixWorld).invert();
  const seen = new Map(); // iskelet kökü -> kemik haritası
  obj.traverse((o) => { if (!o.isBone) return; const n = norm(o.name); if (!NAMES.includes(n)) return; let r = o; while (r.parent && r.parent.isBone) r = r.parent; if (!seen.has(r)) seen.set(r, {}); const m = seen.get(r); if (!m[n]) m[n] = o; });
  for (const m of seen.values()) {
    if (!m.hips || !m.legUL || !m.armUR) continue; const b = {};
    for (const n of NAMES) { const bone = m[n]; if (!bone) continue; m1.multiplyMatrices(inv, bone.matrixWorld); const p = V(), q = Q(), s = V(); m1.decompose(p, q, s); b[n] = { bone, p, q, qi: q.clone().invert(), rl: bone.quaternion.clone(), pl: bone.position.clone(), W: Q(), pos: V() }; }
    const pq = Q(), pp = V(), ps = V(); m1.multiplyMatrices(inv, m.hips.parent.matrixWorld).decompose(pp, pq, ps); b.root = { qi: pq.clone().invert(), s: ps.x || 1 };
    rigs.push(b);
  }
  return rigs.length ? { rigs, phase: Math.random() * 6, land: 0, kick: 0, die: 0, hold: 1, walk: 0, crouch: 0, swim: 0, air: 0, lean: 0, dirx: 0, dirz: 1, dieDir: Math.random() < 0.5 ? 1 : -1, seed: Math.random() * 10 } : null;
}

// Model uzayı dönüşü W (bekleme duruşuna göre toplam) verilen kemiğin yerel kuaterniyonunu yazar
function setW(b, name, parentW, W) { const n = b[name]; n.W.copy(W); q1.copy(parentW).invert().multiply(W); n.bone.quaternion.copy(n.rl).multiply(q2.copy(n.qi).multiply(q1).multiply(n.q)); }
const rest = (b, a, c, o) => o.copy(b[c].p).sub(b[a].p);
/** Eklem konumu: ebeveyn konumu + W * bekleme farkı */
const place = (b, parent, child) => b[child].pos.copy(b[child].p).sub(b[parent].p).applyQuaternion(b[parent].W).add(b[parent].pos);
const WA = Q(), WB = Q(), a1 = V(), a2 = V(), n1 = V(), n2 = V(), bm = new THREE.Matrix4(), bn = new THREE.Matrix4(), ax = V(), ay = V(), az = V();
/** from yönünü to yönüne, burulmayı ref (önerilen yan) ile sabitleyerek döndürür */
function aimQuat(from, fromRef, to, toRef, out) {
  const fr = (d, r, m) => { ay.copy(d).normalize(); ax.copy(r).addScaledVector(ay, -r.dot(ay)); if (ax.lengthSq() < 1e-6) ax.set(1, 0, 0).addScaledVector(ay, -ay.x); ax.normalize(); az.crossVectors(ax, ay); return m.makeBasis(ax, ay, az); };
  fr(from, fromRef, bm); fr(to, toRef, bn); return out.setFromRotationMatrix(bn.multiply(bm.transpose()));
}
const Q0 = new THREE.Quaternion(), k1 = V(), k2 = V(), hinge = V();
/** İki kemikli IK: up->lo->end ucunu target'a taşır; pole dirseğin/dizin baktığı yön. */
function ik(b, parent, up, lo, end, target, pole, restPole) {
  place(b, parent, up); const P = b[up].pos, l1 = rest(b, up, lo, a1).length(), l2 = rest(b, lo, end, a2).length();
  const d = t1.copy(target).sub(P); let L = d.length(); const max = (l1 + l2) * 0.998, min = Math.abs(l1 - l2) + 0.02; L = Math.min(max, Math.max(min, L)); d.normalize();
  const x = (L * L + l1 * l1 - l2 * l2) / (2 * L), h = Math.sqrt(Math.max(0, l1 * l1 - x * x)); // diz/dirsek
  const p = t2.copy(pole).addScaledVector(d, -pole.dot(d)); if (p.lengthSq() < 1e-6) p.set(0, 0, 1); p.normalize();
  k1.copy(d).multiplyScalar(x).addScaledVector(p, h); // P'ye göre dirsek
  k2.copy(d).multiplyScalar(L).sub(k1); hinge.crossVectors(d, p).normalize();
  n1.crossVectors(a1, restPole).normalize(); aimQuat(a1, n1, k1, hinge, WA); aimQuat(a2, n1, k2, hinge, WB);
  setW(b, up, b[parent].W, WA); place(b, up, lo); setW(b, lo, WA, WB); place(b, lo, end);
}
const Wh = Q(), Wc = Q(), Wm = Q(), Wk = Q(), Eu = new THREE.Euler(), eul = (x, y, z, o) => o.setFromEuler(Eu.set(x, y, z, 'YXZ'));
const FWD = new THREE.Vector3(0, 0, -1), BACK = new THREE.Vector3(0, 0, 1), foot = V(), hand = V(), pole = V(), gun = V(), gd = V(), gr = V(), gu = V();
const GRIP = { w_rifle: [0.05, -0.02, 0.36], w_sniper: [0.05, -0.02, 0.42], w_rpg: [0.02, 0.1, 0.22], w_manpads: [0.02, 0.1, 0.25] }; // [namlu yönünde geri, aşağı, sol el ileri]
export const shoulderFired = (w) => w === 'w_rpg' || w === 'w_manpads';

/**
 * st: {speed, vx, vz (model uzayında yerel hız: +x sağ, -z ileri), pitch, crouch, swim, air, chute, aim(0..1), vy, reload(0..1), dead}
 * weapon: Object3D ya da null (obj çocuğu; elde tutulur). lod: 0 ayrıntılı, 1 seyrek
 */
export function animate(R, st, dt, weapon, wname) {
  const K = (v, t, r) => v + (t - v) * Math.min(1, dt * r), mv = st.speed;
  R.crouch = K(R.crouch, st.crouch ? 1 : 0, 10); R.swim = K(R.swim, st.swim ? 1 : 0, 6); R.air = K(R.air, st.air ? 1 : 0, 9); R.walk = K(R.walk, Math.min(1, mv / 1.2), 10); R.kick = K(R.kick, 0, 14); R.land = K(R.land, 0, 7);
  if (mv > 0.3) { R.dirx = K(R.dirx, st.vx / mv, 10); R.dirz = K(R.dirz, -st.vz / mv, 10); }
  if (st.dead) R.die = Math.min(1, R.die + dt * 1.7);
  const run = Math.max(0, Math.min(1, (mv - 4.6) / 1.8)), hold = R.swim > 0.4 || st.chute ? 0 : 1 - R.die; R.hold = K(R.hold, hold, 9);
  const freq = R.swim > 0.5 ? 3.2 : mv > 0.2 ? 3 + mv * 1.5 : 0; R.phase += freq * dt; const ph = R.phase, w = R.walk * (1 - R.air) * (1 - R.swim), T = (R.t = (R.t || R.seed) + dt);
  const step = Math.min(0.62, 0.16 + mv * 0.075) * w, lift = (0.09 + 0.2 * run) * w, bob = Math.abs(S(ph)) * (0.03 + 0.035 * run) * w;
  const dieE = R.die * R.die * (3 - 2 * R.die), lean = run * 0.24 * R.dirz + R.crouch * 0.18, breathe = S(T * 1.7) * 0.012;
  for (const b of R.rigs) {
    const hipY = b.hips.p.y, H = hipY;
    // --- Kalça: yükseklik, yüzmede yatay gövde, ölümde devrilme
    const drop = R.crouch * H * 0.42 + bob * 0.6 + R.land * 0.16 + R.air * 0.02;
    eul(R.swim * -1.05 + dieE * 1.45 * R.dieDir, S(ph) * 0.08 * w, C(ph) * 0.03 * w + dieE * 0.25, Wh);
    const hp = t4.set(0, (H - drop) * (1 - dieE) + dieE * 0.17 + R.swim * 0.42, dieE * R.dieDir * -0.45 + R.swim * 0.1); b.hips.pos.copy(hp);
    // kök uzayına çevir
    const hb = b.hips.bone; t3.copy(hp).sub(b.hips.p).applyQuaternion(b.root.qi).divideScalar(b.root.s); hb.position.copy(b.hips.pl).add(t3); setW(b, 'hips', Q0, Wh);
    // --- Gövde: nişan yüksekliği omurga ve göğse paylaşılır
    const ap = st.pitch * (1 - R.swim) * (1 - R.die);
    eul(ap * 0.35 - lean * 0.5 + breathe, -0.1 * R.hold, 0, Wk); Wm.copy(Wh).multiply(Wk); place(b, 'hips', 'spine'); setW(b, 'spine', b.hips.W, Wm);
    eul(ap * 0.8 - lean + breathe + R.kick * 0.05 + R.swim * -0.25, -0.32 * R.hold + S(ph) * 0.1 * w * (1 - R.hold), 0, Wk); Wc.copy(Wh).multiply(Wk); place(b, 'spine', 'chest'); setW(b, 'chest', b.spine.W, Wc);
    eul(ap * 0.95 + (R.swim > 0.1 ? 0.75 * R.swim : 0) + dieE * 0.3, 0, R.hold * (st.aim ? -0.12 : -0.03), Wk); if (R.swim > 0.4) Wk.premultiply(Wh); else if (dieE > 0.1) Wk.premultiply(Wh); place(b, 'chest', 'head'); setW(b, 'head', b.chest.W, Wk);
    // --- Bacaklar
    for (let i = 0; i < 2; i++) {
      const L = i ? 'R' : 'L', sg = i ? 1 : -1, f = ph + i * Math.PI, up = 'legU' + L, lo = 'legL' + L, ft = 'foot' + L; place(b, 'hips', up);
      const s0 = -C(f), l0 = Math.max(0, S(f)), base = b[ft].p; // ayak: ileri süpürme, geri dönüşte kalkma
      foot.set(base.x + R.dirx * s0 * step, base.y + l0 * lift, base.z - R.dirz * s0 * step);
      if (R.crouch > 0.01) { foot.x += sg * 0.05 * R.crouch; foot.z += (i ? 0.26 : -0.22) * R.crouch * (1 - w); }
      foot.x += sg * 0.05 * R.hold; foot.z += (i ? 0.1 : -0.1) * R.hold * (1 - w) * (1 - R.crouch);
      if (R.air > 0.01) { foot.y = lerp(foot.y, base.y + (i ? 0.34 : 0.12) + (st.chute ? -0.05 : 0), R.air); foot.z = lerp(foot.z, base.z + (i ? 0.3 : -0.12), R.air); if (st.chute) foot.x += sg * 0.05; }
      if (R.swim > 0.01 || dieE > 0.01) { t3.set(base.x - b.hips.p.x + sg * (0.05 + dieE * 0.12), base.y - b.hips.p.y, base.z - b.hips.p.z); t3.y += Math.abs(S(f)) * 0.12 * R.swim + dieE * (i ? 0.22 : 0.04); t3.z += S(f * 1.5) * 0.2 * R.swim; t3.applyQuaternion(Wh).add(b.hips.pos); foot.lerp(t3, Math.max(R.swim, dieE)); }
      pole.copy(FWD).applyQuaternion(R.swim > 0.4 || dieE > 0.3 ? Wh : Q0); pole.x += sg * 0.12; ik(b, 'hips', up, lo, ft, foot, pole, FWD);
      eul(-l0 * 0.5 * w * (s0 > 0 ? -0.4 : 1) - R.air * 0.5 - R.swim * 1.0, 0, 0, Wk); if (R.swim > 0.4 || dieE > 0.3) Wk.premultiply(Wh); setW(b, ft, b[lo].W, Wk);
    }
    // --- Silah ve kollar
    place(b, 'chest', 'armUR'); place(b, 'chest', 'armUL'); const G = GRIP[wname] || GRIP.w_rifle, sf = shoulderFired(wname);
    const hip = (1 - (st.aim || 0)) * (run > 0.3 && !st.fire ? 1 : 0.0), rl = st.reload > 0 ? S(Math.min(1, st.reload) * Math.PI) : 0;
    const gp = ap - hip * 0.55 - rl * 0.35; gd.set(-hip * 0.55 - rl * 0.1, S(gp), -C(gp) * (1 - hip * 0.35)).normalize();
    // kabza: sağ omzun önünde, gözle nişan çizgisinde
    gun.copy(b.armUR.pos); if (sf) gun.add(t3.set(-0.02, 0.09, -0.12)); else gun.add(t3.set(-0.13, -0.06 - hip * 0.16 - rl * 0.06, 0)).addScaledVector(gd, 0.27 - hip * 0.03 - R.kick * 0.06);
    hand.copy(gun); if (R.hold < 0.99) { armRest(b, st, R, 1, ph, w, t3); hand.lerp(t3, 1 - R.hold); }
    ik(b, 'chest', 'armUR', 'armLR', 'handR', hand, pole.set(0.75, -0.8, 0.35), BACK); setW(b, 'handR', b.armLR.W, b.armLR.W);
    hand.copy(gun).addScaledVector(gd, G[2]); hand.y += sf ? -0.02 : -0.01; if (rl > 0) { hand.addScaledVector(gd, -0.2 * rl); hand.y -= 0.14 * rl; }
    if (R.hold < 0.99) { armRest(b, st, R, -1, ph, w, t3); hand.lerp(t3, 1 - R.hold); }
    ik(b, 'chest', 'armUL', 'armLL', 'handL', hand, pole.set(-0.6, -0.95, 0.1), BACK); setW(b, 'handL', b.armLL.W, b.armLL.W);
    if (weapon && b === R.rigs[0]) { weapon.visible = R.hold > 0.5; weapon.position.copy(gun); gr.set(1, 0, 0).addScaledVector(gd, -gd.x).normalize(); gu.crossVectors(gr, gd).normalize(); m1.makeBasis(gr, gu, t3.copy(gd).negate()); weapon.quaternion.setFromRotationMatrix(m1); if (hip > 0 || rl > 0) weapon.rotateZ(-0.5 * hip + 0.5 * rl); }
  }
}
/** Silahsız kol: yüzmede kulaç, paraşütte ipleri tutma, ölümde serbest */
function armRest(b, st, R, sg, ph, w, o) {
  const sh = b[sg > 0 ? 'armUR' : 'armUL'].pos; if (st.chute) return o.set(sh.x + sg * 0.05, sh.y + 0.48, sh.z - 0.1);
  if (R.swim > 0.4) { const f = ph + (sg > 0 ? 0 : Math.PI); return o.set(sh.x + sg * (0.1 + 0.12 * Math.max(0, -S(f))), sh.y + 0.32 * S(f) - 0.1, sh.z - 0.28 - 0.35 * C(f)); }
  if (R.die > 0.05) { o.set(sg * 0.45, 0.1, -0.1 * sg).applyQuaternion(b.chest.W); return o.add(sh); }
  return o.set(sh.x + sg * 0.1, sh.y - 0.5, sh.z + S(ph + (sg > 0 ? 0 : Math.PI)) * 0.25 * w);
}

/** Paraşüt kubbesi (tek geometri paylaşılır) */
let chuteGeo = null, chuteMat = null, lineMat = null, lineGeo = null;
export function createChute() {
  if (!chuteGeo) {
    chuteGeo = new THREE.SphereGeometry(3.1, 20, 8, 0, Math.PI * 2, 0, Math.PI * 0.42); chuteGeo.scale(1, 0.62, 1); const c = [], n = chuteGeo.attributes.position; for (let i = 0; i < n.count; i++) { const k = Math.floor((Math.atan2(n.getZ(i), n.getX(i)) / Math.PI + 1) * 5 + 0.01) & 1; c.push(...(k ? [0.72, 0.68, 0.5] : [0.36, 0.4, 0.28])); } chuteGeo.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
    chuteMat = lite(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.9 })); lineMat = new THREE.LineBasicMaterial({ color: 0x2c2c26 });
    const p = []; for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2, r = 3.1 * S(Math.PI * 0.42), y = 3.1 * 0.62 * C(Math.PI * 0.42); p.push(C(a) * r, y, S(a) * r, 0.2 * Math.sign(C(a) || 1), -3.4, 0); } lineGeo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  }
  const g = new THREE.Group(); g.add(new THREE.Mesh(chuteGeo, chuteMat), new THREE.LineSegments(lineGeo, lineMat)); g.position.y = 5.3; return g;
}
