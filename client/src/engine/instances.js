// Tür + LOD bazında örnekli çizim. Örnek arabelleği [görünenler | yalnız gölge düşürenler] sırasında tutulur:
// ana geçiş ilk `vis` örneği, gölge geçişi hepsini çizer. Küme değişmedikçe GPU'ya hiçbir şey gönderilmez.
import * as THREE from 'three';

const _m = new THREE.Matrix4(), _p = [], WHITE = new THREE.Color(1, 1, 1);
for (let i = 0; i < 12; i++) _p.push(new THREE.Matrix4());

export class InstanceSet {
  static planes = null; // görüş konisinin 4 yan düzlemi (motor her karede verir)
  static far = 1e9; // sisin tamamen kapattığı uzaklık; motor her karede günceller
  /** dist: [L0->L1, L1->L2, yok olma] metre ; anim(item, partName, matrix, time) -> bool: hareketli parçaya yerel dönüş uygular */
  constructor(scene, model, { dist, castShadow = true, receiveShadow = true, anim = null, live = false, shadowLod = 2, pad = 1, name = '' }) {
    this.model = model; this.dist = dist; this.anim = anim; this.live = live; this.items = []; this.sig = [0, 0, 0]; this.lists = [0, 1, 2].map(() => ({ data: new Int32Array(64), n: 0, vis: 0 })); this.shadowLod = shadowLod; this.pad = pad; /* görüş elemesinde ek pay (m) */ this.dirty = true; this.scene = scene; this.casts = castShadow;
    this.cap = 16; this.same = model.lods[1] === model.lods[0]; this.meshes = []; // {lod, part, mesh, team}
    model.lods.forEach((lod, l) => { if (l > 0 && model.lods[l] === model.lods[l - 1]) return; lod.parts.forEach((part, pi) => { let shared = null; for (const q of part.prims) {
      const mesh = new THREE.InstancedMesh(q.geometry, q.material, this.cap); mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.count = 0; mesh.visible = false; mesh.castShadow = castShadow && q.role === 'main'; mesh.receiveShadow = receiveShadow && q.role !== 'glass'; mesh.name = name;
      if (shared) mesh.instanceMatrix = shared; else shared = mesh.instanceMatrix; if (q.role === 'team') mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(this.cap * 3), 3); scene.add(mesh); this.meshes.push({ lod: l, part: pi, mesh, team: q.role === 'team' }); } }); });
  }
  /** item: {m:Matrix4, x,y,z,r, color, node, hide} */
  add(item) { this.items.push(item); this.dirty = true; return item; }
  remove(item) { const i = this.items.indexOf(item); if (i >= 0) { this.items[i] = this.items[this.items.length - 1]; this.items.pop(); this.dirty = true; } }
  grow(n) { while (this.cap < n) this.cap *= 2; let last = null, lm = null; for (const e of this.meshes) { const k = e.lod * 100 + e.part; if (k !== last) { lm = new THREE.InstancedBufferAttribute(new Float32Array(this.cap * 16), 16); last = k; } e.mesh.dispose(); e.mesh.instanceMatrix = lm; if (e.team) e.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(this.cap * 3), 3); } this.dirty = true; }

  update(cam, lodMul, time, sh) {
    const P = InstanceSet.planes;
    const L = this.lists, D = this.dist, items = this.items; for (let l = 0; l < 3; l++) { L[l].n = 0; L[l].vis = 0; L[l].h = 7; }
    const d2max = Math.min(D[2] * lodMul, InstanceSet.far) ** 2, same = this.same, sr = sh ? sh.r : 0;
    for (let pass = 0; pass < 2; pass++) { if (pass && (!sr || !this.casts)) break;
      for (let i = 0; i < items.length; i++) { const it = items[i]; if (it.hide) continue; const dx = it.x - cam.x, dy = it.y - cam.y, dz = it.z - cam.z, d2 = dx * dx + dy * dy + dz * dz; if (d2 > d2max) continue; let vis = it.node ? it.node.show && (!it.parent || it.parent.show) : true; if (vis && P) { const r = it.r * 1.3 + this.pad; for (let k = 0; k < 4; k++) { const p = P[k]; if (p.normal.x * it.x + p.normal.y * it.y + p.normal.z * it.z + p.constant < -r) { vis = false; break; } } }
        if (pass === 0 ? !vis : vis) continue; if (pass && (it.x - sh.x) ** 2 + (it.z - sh.z) ** 2 > (sr + it.r) ** 2) continue;
        const d = Math.sqrt(d2) - it.r * 0.5, l = d < D[0] * lodMul ? 0 : d < D[1] * lodMul ? (same ? 0 : 1) : 2, q = L[l]; if (q.n >= q.data.length) { const o = q.data; q.data = new Int32Array(o.length * 2); q.data.set(o); } q.data[q.n++] = i; q.h = Math.imul(q.h ^ (i + 1), 16777619); if (!pass) q.vis = q.n; } }
    let max = 0; for (let l = 0; l < 3; l++) max = Math.max(max, L[l].n); if (max > this.cap) this.grow(max);
    for (let l = 0; l < 3; l++) { const q = L[l], sig = (q.h ^ (q.n << 20) ^ (q.vis << 8)) | 0, ch = this.dirty || sig !== this.sig[l] || (this.live && q.vis > 0); this.sig[l] = sig; if (ch && q.n) this.write(l, q, time); }
    this.dirty = false;
    for (const e of this.meshes) { const q = L[e.lod], m = e.mesh; m.visible = q.n > 0; m.count = q.vis; }
  }
  write(l, q, time) {
    const parts = this.model.lods[l].parts;
    for (let k = 0; k < q.n; k++) { const it = this.items[q.data[k]];
      for (let p = 0; p < parts.length; p++) { const P = parts[p]; const w = _p[p] || (_p[p] = new THREE.Matrix4()); w.multiplyMatrices(P.parent < 0 ? it.m : _p[P.parent], P.rest); if (this.anim && P.name !== 'body' && this.anim(it, P.name, _m, time)) w.multiply(_m); }
      for (const e of this.meshes) if (e.lod === l) { const a = e.mesh; if (e.first === undefined) e.first = this.meshes.find((x) => x.lod === l && x.part === e.part) === e; if (e.first) _p[e.part].toArray(a.instanceMatrix.array, k * 16); if (e.team) (it.color || WHITE).toArray(a.instanceColor.array, k * 3); } }
    for (const e of this.meshes) if (e.lod === l) { const a = e.mesh.instanceMatrix; if (e.first) { a.clearUpdateRanges(); a.addUpdateRange(0, q.n * 16); a.needsUpdate = true; } if (e.team) { const c = e.mesh.instanceColor; c.clearUpdateRanges(); c.addUpdateRange(0, q.n * 3); c.needsUpdate = true; } }
  }
  /** Gölge geçişi: bütün örnekler; ana geçişte yalnız görünenler. */
  shadowPass(on, maxLod = 2) { for (const e of this.meshes) { const q = this.lists[e.lod], m = e.mesh; if (on) { m.visible = m.castShadow && q.n > 0 && e.lod <= this.shadowLod && e.lod <= maxLod; m.count = q.n; } else { m.visible = q.n > 0; m.count = q.vis; } } }
  dispose() { for (const e of this.meshes) { this.scene.remove(e.mesh); e.mesh.dispose(); } }
}
