// GLB yükleme ve ayrıştırma. Dosya yoksa kod içi yedek geometri. Çıktı: {lods:[{parts:[...]}], anchors, scene, skinned}
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { UNITS, BUILDINGS, BUILDING_TYPES, UNIT_TYPES, CELL } from '../../../shared/config.js';
import { PROP_TYPES } from '../../../shared/terrain.js';
import { missing } from './textures.js';
import { TIER, CheapMaterial, cheapen, lite, shrink, stripGlb } from './cheap.js';

export const EXTRA_TYPES = ['missile', 'torpedo', 'bomb', 'crate', 'w_rifle', 'w_sniper', 'w_rpg', 'w_manpads'];
export const PROP_DIM = { crate: [2, 2, 2], container: [2.5, 2.6, 6.1], sandbag: [4, 1.2, 1.2], ruin: [10, 5, 8], rock: [5, 3.4, 4.4], barrier: [3, 1.1, 0.7], tower: [4, 11, 4] };
export const ALL_MODELS = [...UNIT_TYPES, ...EXTRA_TYPES, ...BUILDING_TYPES.map((b) => 'b_' + b), 'b_scaffold', ...PROP_TYPES.map((p) => 'p_' + p)];

const loader = new GLTFLoader(); const cache = new Map();
export const getModel = (name) => cache.get(name);

export async function loadModel(name, aniso) {
  if (cache.has(name)) return cache.get(name); let m = null;
  try {
    const r = await fetch(`/models/${name}.glb`), buf = r.ok ? await r.arrayBuffer() : null;
    if (buf && buf.byteLength > 20 && new DataView(buf).getUint32(0, true) === 0x46546c67) { const g = await loader.parseAsync(TIER.potato ? stripGlb(buf) : buf, ''); m = parse(name, g.scene, aniso); }
  } catch (e) { console.warn(`Model okunamadı: ${name}: ${e.message}`); }
  if (!m) { missing.push(name + '.glb'); m = parse(name, fallback(name), aniso); m.fallback = true; }
  cache.set(name, m); return m;
}

// Binalar ve dekorlar tek ortak atlas malzemesini paylaşır (docs/MODELS_BASE.md)
export let baseAtlas = new THREE.MeshStandardMaterial({ name: 'BaseAtlas', vertexColors: true, roughness: 0.85, metalness: 0, normalScale: new THREE.Vector2(1, -1), emissive: 0xffffff, emissiveIntensity: 0 });
export async function loadBaseAtlas(aniso) {
  if (TIER.potato) return loadCheapAtlas();
  const get = (f, srgb) => new Promise((res) => new THREE.TextureLoader().load('/textures/' + f, (t) => { t.flipY = false; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = aniso; res(t); }, undefined, () => { missing.push(f); res(null); }));
  const [c, n, o, e] = await Promise.all([get('base_color.jpg', true), get('base_normal.jpg'), get('base_orm.jpg'), get('base_emit.jpg', true)]);
  Object.assign(baseAtlas, { map: c, normalMap: n, roughnessMap: o, metalnessMap: o, aoMap: o, emissiveMap: e }); if (o) { baseAtlas.roughness = 1; baseAtlas.metalness = 1; } if (!e) baseAtlas.emissive.set(0); baseAtlas.needsUpdate = true;
}
async function loadCheapAtlas() {
  const get = (f) => new Promise((res) => new THREE.TextureLoader().load('/textures/' + f, (t) => { t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; res(shrink(t, 512)); }, undefined, () => { missing.push(f); res(null); }));
  const [c, e] = await Promise.all([get('base_color.jpg'), get('base_emit.jpg')]); baseAtlas.map = c; baseAtlas.nightMap = e; baseAtlas.needsUpdate = true;
}
/** Patates modu: modeller yüklenmeden önce çağrılır */
export function useCheapAtlas() { baseAtlas = new CheapMaterial({ name: 'BaseAtlas', vertexColors: true }); }
const role = (mat) => (/team/i.test(mat.name) ? 'team' : /glass|emissive|light/i.test(mat.name) ? 'glass' : 'main');
function tune(mat, aniso) { if (mat.name === 'BaseAtlas') return baseAtlas; if (TIER.potato) { const c = cheapen(mat); if (c.map) { shrink(c.map, 256); c.map.anisotropy = 1; } return c; } for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap']) if (mat[k]) mat[k].anisotropy = aniso; if (mat.transparent && mat.opacity < 1) mat.depthWrite = false; mat.shadowSide = THREE.FrontSide; mat.dithering = false; return mat; }
const clean = (s) => s.replace(/^L\d_/, '').replace(/\.\d+$/, '');

const FUSE = /^(wheel|idler|sprocket|track|aileron|elevator|flap|rudder)/; // patateste kıpırdamayan küçük parçalar
const multi = (o) => !!o.parent && !o.parent.isMesh && o.isMesh && o.name.startsWith(o.parent.name + '_') && /^L\d_/.test(o.parent.name), primsOf = (o) => (o.isMesh ? [o] : o.children.filter(multi)), keyOf = (o) => o.name.replace(/^L\d_/, ''); // çok malzemeli düğüm: Group + <ad>_1, <ad>_2
/** Uzak düzeyin (L2) camını gövde malzemesine katar: bir çizim eksilir */
function mergeGlass(scene) {
  // uzak düzeyde cam ayrı çizim olmasın: gövde malzemesine katılır
  const l2 = []; scene.traverse((o) => { if (multi(o) && /^L2_/.test(o.name)) l2.push(o); }); for (const g of l2) if (role(g.material) === 'glass') { const to = l2.find((o) => o.parent === g.parent && role(o.material) === 'main' && o.material.map); if (!to) continue; const c = g.geometry.clone(), n = c.attributes.position.count; if (!c.attributes.uv) c.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2).fill(0.5), 2)); const t = to.geometry.clone(); for (const x of [c, t]) for (const k of Object.keys(x.attributes)) if (!['position', 'normal', 'uv'].includes(k)) x.deleteAttribute(k); if (to.material.vertexColors) continue; const m = mergeGeometries([t, c]); if (m) { m.computeBoundingSphere(); to.geometry = m; g.removeFromParent(); } }
}
/** Küçük parçaları (tekerlek, kanatçık...) aynı malzemeli gövdeye kaynatır */
function fuse(scene, l0) {
  const body = l0.find((o) => keyOf(o) === 'body'), by = new Map(); if (!body || primsOf(body).some((p) => p.isSkinnedMesh)) return; for (const o of l0) if (FUSE.test(keyOf(o)) && o.isMesh && !o.children.length) { if (!by.has(o.material)) by.set(o.material, []); by.get(o.material).push(o); }
  scene.updateMatrixWorld(true); for (const [mat, list] of by) {
    const to = primsOf(body).find((x) => x.material === mat) || list.shift(), inv = to.matrixWorld.clone().invert(), all = [to.geometry, ...list.map((o) => o.geometry.clone().applyMatrix4(inv.clone().multiply(o.matrixWorld)))]; if (all.length < 2) continue;
    const keep = Object.keys(to.geometry.attributes).filter((k) => all.every((g) => g.attributes[k])), g = mergeGeometries(all.map((x) => { const c = x.clone(); for (const k of Object.keys(c.attributes)) if (!keep.includes(k)) c.deleteAttribute(k); return c; })); if (!g) continue;
    g.computeBoundingSphere(); to.geometry = g; for (const o of list) o.removeFromParent();
  }
}
/** Patates modu: L0 düğümleri L1 geometrisini kullanır, L1 düğümleri atılır (boş uçlar ve sıra düzeni korunur);
 *  küçük parçalar aynı malzemeli gövdeye kaynatılır. Tank 24 çizim yerine 5 çizimle biter. */
function slim(scene) {
  const key = (o) => o.name.replace(/^L\d_/, ''), multi = (o) => !!o.parent && !o.parent.isMesh && o.isMesh && o.name.startsWith(o.parent.name + '_') && /^L\d_/.test(o.parent.name), prims = (o) => (o.isMesh ? [o] : o.children.filter(multi)); // çok malzemeli düğüm: Group + <ad>_1, <ad>_2
  const l1 = new Map(), l0 = []; scene.traverse((o) => { if (/^L1_/.test(o.name) && !multi(o)) l1.set(key(o), o); }); if (!l1.size) return;
  scene.traverse((o) => { if (/^L0_/.test(o.name) && !multi(o) && l1.has(key(o))) l0.push(o); });
  const pairs = []; for (const o of l0) { const a = prims(o), b = prims(l1.get(key(o))); for (const p of a) { const q = b.find((x) => x.material === p.material); if (!q) return; pairs.push([p, q]); } if (a.length !== b.length) return; }
  if (l0.length !== l1.size) return; for (const [p, q] of pairs) p.geometry = q.geometry; const drop = []; scene.traverse((o) => { if (/^L1_/.test(o.name) && !/^L1_/.test(o.parent?.name || '')) drop.push(o); }); for (const o of drop) o.removeFromParent();
  scene.traverse((o) => { if (o.isMesh) o.geometry.deleteAttribute('tangent'); }); scene.userData.slim = true;
  mergeGlass(scene);
  fuse(scene, l0);
}

/** Sahneyi LOD düzeylerine ayırır. Örnekli çizim için düz parça listesi de çıkarır. */
export function parse(name, scene, aniso = 4) {
  scene.updateMatrixWorld(true); let skinned = false;
  scene.traverse((o) => { if (o.isMesh) { o.material = Array.isArray(o.material) ? o.material.map((m) => tune(m, aniso)) : tune(o.material, aniso); if (o.isSkinnedMesh) skinned = true; if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere(); } });
  if (TIER.potato) slim(scene); else { const l1 = []; scene.traverse((o) => { if (/^L1_/.test(o.name) && !multi(o)) l1.push(o); }); fuse(scene, l1); mergeGlass(scene); }
  const levels = [0, 1, 2].map((l) => { const out = []; scene.traverse((o) => { const m = o.name.match(/^L(\d)_/); if (m && +m[1] === l) { let p = o.parent, top = true; while (p) { if (p.name && /^L\d_/.test(p.name)) { top = false; break; } p = p.parent; } if (top) out.push(o); } }); return out; });
  if (!levels[0].length) levels[0] = [...scene.children]; if (!levels[1].length) levels[1] = levels[0]; if (!levels[2].length) levels[2] = levels[1];
  const lods = levels.map((roots) => {
    const parts = []; // {name, parent, rest:Matrix4, prims:[{geometry, material, role}]}
    const walk = (o, parent, acc) => { // acc: parçaya göre birikmiş dönüşüm
      const nm = clean(o.name), moving = parent < 0 || /^(turret|barrel|radar|rotor|launcher|dish|crane|pump|fan)/.test(nm); let idx = parent, local = new THREE.Matrix4().multiplyMatrices(acc, o.matrix);
      if (moving) { idx = parts.length; parts.push({ name: parent < 0 && !/^(turret|radar|rotor|launcher|dish|crane|pump|fan)/.test(nm) ? 'body' : nm, parent, rest: local, prims: [] }); local = new THREE.Matrix4(); }
      const prim = (mesh, m) => parts[idx].prims.push({ geometry: mesh.geometry, material: mesh.material, role: role(mesh.material), m: m.clone() }); if (o.isMesh) prim(o, local);
      for (const c of o.children) walk(c, idx, local);
    };
    const I = new THREE.Matrix4(); for (const r of roots) { const acc = new THREE.Matrix4(); const chain = []; let p = r.parent; while (p) { chain.unshift(p); p = p.parent; } for (const c of chain) acc.multiply(c.matrix); walk(r, -1, acc); }
    // aynı parçada aynı malzemeyi tek geometride birleştir
    for (const p of parts) { const by = new Map(); for (const q of p.prims) { if (!by.has(q.material)) by.set(q.material, []); by.get(q.material).push(q); } p.prims = [...by.values()].map((l) => { if (l.length === 1 && l[0].m.equals(I)) return l[0]; const gs = l.map((q) => { const g = q.geometry.clone().applyMatrix4(q.m); for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'tangent', 'color'].includes(k)) g.deleteAttribute(k); return g; }); const g = gs.length > 1 ? mergeGeometries(gs) : gs[0]; g.computeBoundingSphere(); return { geometry: g, material: l[0].material, role: l[0].role, m: I }; }); }
    return { parts, tris: parts.reduce((s, p) => s + p.prims.reduce((a, q) => a + (q.geometry.index ? q.geometry.index.count : q.geometry.attributes.position.count) / 3, 0), 0) };
  });
  if (scene.userData.slim) lods[1] = lods[0];
  // boş düğümler (muzzle, flag, smoke): kök uzayında konum
  const anchors = {}; scene.traverse((o) => { if (/^L0_/.test(o.name) && !o.isMesh && !o.children.length) anchors[clean(o.name)] = new THREE.Vector3().setFromMatrixPosition(o.matrixWorld); });
  return { name, scene, levels, lods, skinned, anchors };
}

// ---------- Yedek geometriler ----------
const mats = {}; const M = (n, c, r = 0.8, m = 0.1) => (mats[n] ||= Object.assign(new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m }), { name: n }));
const bx = (w, h, d, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const cy = (r, h, x = 0, y = 0, z = 0, r2 = r, axis = 'y') => { const g = new THREE.CylinderGeometry(r2, r, h, 12); if (axis === 'z') g.rotateX(Math.PI / 2); if (axis === 'x') g.rotateZ(Math.PI / 2); return g.translate(x, y, z); };
const node = (nm, list, mat, pos) => { const g = list.length > 1 ? mergeGeometries(list) : list[0], m = new THREE.Mesh(g, mat); m.name = nm; if (pos) m.position.set(...pos); return m; };
function fallback(name) {
  const s = new THREE.Group(), army = M('ana', '#6d7450'), steel = M('celik', '#7c868c', 0.6, 0.4), wall = M('duvar', '#a89f8c'), team = M('TeamColor', '#ffffff', 0.7), dark = M('koyu', '#33373a', 0.7, 0.3);
  const lv = (fn) => { for (let l = 0; l < 3; l++) for (const o of fn(l)) { o.name = `L${l}_${o.name}`; o.traverse((c) => { if (c !== o && c.name) c.name = `L${l}_${c.name}`; }); s.add(o); } };
  const mark = (nm, x, y, z) => { const o = new THREE.Object3D(); o.name = 'L0_' + nm; o.position.set(x, y, z); s.add(o); };
  if (UNITS[name]) {
    const [w, h, d] = UNITS[name].size, cls = UNITS[name].cls;
    if (cls === 'soldier') { lv(() => [node('body', [bx(0.42, 0.62, 0.26, 0, 1.12, 0), cy(0.13, 0.26, 0, 1.64, 0), bx(0.16, 0.8, 0.2, -0.12, 0.4, 0), bx(0.16, 0.8, 0.2, 0.12, 0.4, 0), bx(0.13, 0.6, 0.15, -0.3, 1.12, -0.05), bx(0.13, 0.6, 0.15, 0.3, 1.12, -0.05)], army), node('serit', [bx(0.15, 0.1, 0.17, 0.3, 1.3, -0.05)], team)]); return s; }
    if (cls === 'land') { lv((l) => { const t = node('turret', [bx(w * 0.6, h * 0.28, d * 0.36, 0, h * 0.14, 0)], army, [0, h * 0.62, 0]); if (l < 2) t.add(node('barrel', [cy(w * 0.03, d * 0.55, 0, 0, -d * 0.36, w * 0.03, 'z')], dark, [0, h * 0.16, -d * 0.1])); else t.add(node('namlu', [bx(0.15, 0.15, d * 0.5, 0, h * 0.14, -d * 0.4)], dark)); return [node('body', [bx(w, h * 0.38, d, 0, h * 0.4, 0), bx(w * 0.25, h * 0.4, d * 0.95, -w * 0.38, h * 0.2, 0), bx(w * 0.25, h * 0.4, d * 0.95, w * 0.38, h * 0.2, 0)], army), t, node('serit', [bx(w * 1.01, h * 0.06, d * 0.3, 0, h * 0.5, d * 0.2)], team)]; }); mark('muzzle', 0, h * 0.78, -d * 0.7); return s; }
    if (cls === 'sea') { const hull = new THREE.BoxGeometry(w, h * 0.3, d, 1, 1, 6), p = hull.attributes.position; for (let i = 0; i < p.count; i++) { const z = p.getZ(i) / d + 0.5, k = Math.min(1, 0.12 + z * 3); p.setX(i, p.getX(i) * k * (p.getY(i) < 0 ? 0.7 : 1)); p.setY(i, p.getY(i) + h * 0.06); } hull.computeVertexNormals(); lv(() => [node('body', [hull, bx(w * 0.55, h * 0.3, d * 0.28, 0, h * 0.33, d * 0.08), bx(w * 0.35, h * 0.16, d * 0.14, 0, h * 0.55, d * 0.05), cy(0.12, h * 0.4, 0, h * 0.8, d * 0.08)], steel), node('turret', [bx(w * 0.3, h * 0.1, d * 0.08, 0, h * 0.05, 0), cy(0.12, d * 0.12, 0, h * 0.07, -d * 0.08, 0.12, 'z')], steel, [0, h * 0.21, -d * 0.24]), node('serit', [bx(w * 0.56, h * 0.05, d * 0.281, 0, h * 0.4, d * 0.08)], team)]); return s; }
    if (cls === 'heli') { lv((l) => [node('body', [bx(w * 0.35, h * 0.45, d * 0.45, 0, h * 0.42, -d * 0.1), bx(w * 0.1, h * 0.14, d * 0.5, 0, h * 0.5, d * 0.3), bx(w * 0.05, h * 0.35, d * 0.07, 0, h * 0.65, d * 0.5), bx(w * 0.8, h * 0.05, d * 0.07, 0, h * 0.4, 0)], army), node('rotor', [bx(0.3, 0.06, d * 0.95), bx(d * 0.95, 0.06, 0.3)], dark, [0, h * 0.85, -d * 0.08]), node('serit', [bx(w * 0.36, h * 0.07, d * 0.1, 0, h * 0.5, d * 0.05)], team)]); return s; }
    const wing = new THREE.BoxGeometry(w, 0.14, d * 0.32, 8, 1, 1), p = wing.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) * (1 - Math.abs(p.getX(i)) / w * 1.2) + Math.abs(p.getX(i)) * 0.55); wing.translate(0, h * 0.42, 0); wing.computeVertexNormals();
    lv(() => [node('body', [cy(h * 0.17, d * 0.62, 0, h * 0.42, d * 0.12, h * 0.17, 'z'), cy(h * 0.17, d * 0.3, 0, h * 0.42, -d * 0.34, 0.05, 'z').rotateY(0), wing, bx(w * 0.42, 0.1, d * 0.14, 0, h * 0.45, d * 0.4), bx(0.12, h * 0.42, d * 0.16, 0, h * 0.75, d * 0.36)], steel), node('serit', [bx(0.14, h * 0.12, d * 0.13, 0, h * 0.86, d * 0.38)], team)]); return s;
  }
  if (name.startsWith('b_')) {
    const t = name.slice(2), b = BUILDINGS[t] || { w: 1, d: 1, h: 10 }, W = b.w * CELL, D = b.d * CELL, h = b.h;
    if (t === 'scaffold') { const o = []; for (const x of [-9, 0, 9]) for (const z of [-9, 0, 9]) if (x || z) o.push(bx(0.16, 9, 0.16, x, 4.5, z)); for (const y of [3, 6, 9]) o.push(bx(18, 0.12, 1, 0, y, -9), bx(18, 0.12, 1, 0, y, 9), bx(1, 0.12, 18, -9, y, 0), bx(1, 0.12, 18, 9, y, 0)); lv(() => [node('body', o, M('iskele', '#b98b4a'))]); return s; }
    if (t === 'airbase') { lv(() => [node('body', [bx(20, 10, 44, 19, 5, 55), bx(20, 10, 44, 19, 5, 5), bx(9, 20, 9, 21, 10, -45)], wall), node('pist', [bx(30, 0.1, 236, -12, 0.05, 0)], dark), node('serit', [bx(20.2, 1, 44.2, 19, 8, 55)], team)]); return s; }
    if (['bunker', 'flak', 'coastgun', 'sam'].includes(t)) { lv(() => { const u = node('turret', [bx(3.4, 1.4, 4, 0, 0.7, 0)], army, [0, h * 0.5, 0]); u.add(node('barrel', [cy(0.16, 6, 0.5, 0, -3.5, 0.12, 'z'), cy(0.16, 6, -0.5, 0, -3.5, 0.12, 'z')], dark, [0, 0.8, -1])); return [node('body', [cy(6, h * 0.5, 0, h * 0.25, 0, 5)], wall), u, node('serit', [cy(5.6, 0.3, 0, h * 0.45, 0)], team)]; }); return s; }
    lv(() => [node('body', [bx(W - 7, h * 0.62, D - 7, 0, h * 0.31, 0), bx(W * 0.4, h * 0.3, D * 0.4, W * 0.1, h * 0.75, 0), bx(1, h * 0.5, 1, -W * 0.3, h * 0.75, D * 0.25)], wall), node('serit', [bx(W - 6.8, 0.6, D - 6.8, 0, h * 0.55, 0)], team)]); return s;
  }
  if (name.startsWith('p_') || name === 'crate') { const t = name.replace('p_', ''), [w, h, d] = PROP_DIM[t]; const g = t === 'rock' ? new THREE.IcosahedronGeometry(1, 1).scale(w / 2, h / 2, d / 2).translate(0, h * 0.4, 0) : bx(w, h, d, 0, h / 2, 0); lv(() => [node('body', [g.clone()], t === 'rock' ? M('kaya', '#8a8274') : t === 'container' ? M('kont', '#8a4b36') : t === 'crate' ? M('sandik', '#8d6f43') : wall)]); return s; }
  if (name.startsWith('w_')) { lv(() => [node('body', [bx(0.05, 0.09, 0.8, 0, 0, -0.15), bx(0.04, 0.16, 0.06, 0, -0.1, 0), bx(0.05, 0.12, 0.25, 0, -0.03, 0.3)], dark)]); mark('muzzle', 0, 0, -0.6); return s; }
  const L = { missile: 3.2, torpedo: 5.5, bomb: 2.2 }[name] || 2, r = { missile: 0.09, torpedo: 0.27, bomb: 0.16 }[name] || 0.2; lv(() => [node('body', [cy(r, L * 0.8, 0, 0, L * 0.08, r, 'z'), cy(r, L * 0.2, 0, 0, -L * 0.42, 0.02, 'z'), bx(r * 5, 0.03, L * 0.12, 0, 0, L * 0.4), bx(0.03, r * 5, L * 0.12, 0, 0, L * 0.4)], steel)]); return s;
}

// Kod ile bitki örtüsü: palmiye ve çalı (tek geometri, köşe rengi)
export function vegetation() {
  const tint = (g, c) => { const n = g.attributes.position.count, a = new Float32Array(n * 3), k = new THREE.Color(c); for (let i = 0; i < n; i++) { const v = 0.8 + 0.35 * ((i * 7919) % 13) / 13; a[i * 3] = k.r * v; a[i * 3 + 1] = k.g * v; a[i * 3 + 2] = k.b * v; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); if (g.index) g = g.toNonIndexed(); g.deleteAttribute('uv'); return g; };
  const frond = (len, w, yaw, droop, segs) => { const g = new THREE.PlaneGeometry(w, len, 2, segs).rotateX(-Math.PI / 2).translate(0, 0, -len / 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const z = -p.getZ(i) / len, x = p.getX(i); p.setX(i, x * Math.sin(Math.PI * Math.min(1, z * 0.9 + 0.1)) ** 0.7); p.setY(i, z * len * 0.34 - z * z * len * droop - Math.abs(x) * 0.45); } return g.rotateY(yaw); };
  const palm = (n, segs, tr) => { const parts = [], H = 7; for (let i = 0; i < tr; i++) { const y0 = i / tr * H, y1 = (i + 1) / tr * H, off = (y) => (y / H) ** 2 * 1.1; const g = new THREE.CylinderGeometry(0.17 + 0.1 * (1 - y1 / H), 0.2 + 0.12 * (1 - y0 / H), y1 - y0, tr > 2 ? 7 : 4, 1, true), p = g.attributes.position; for (let k = 0; k < p.count; k++) p.setX(k, p.getX(k) + (p.getY(k) > 0 ? off(y1) : off(y0))); parts.push(tint(g.translate(0, (y0 + y1) / 2, 0), '#8a7455')); } for (let i = 0; i < n; i++) parts.push(tint(frond(3.3 + (i % 3) * 0.35, 0.95, i / n * 6.283 + (i % 2) * 0.2, 0.62 + (i % 3) * 0.16, segs).translate(1.1, H, 0), i % 2 ? '#66753a' : '#7e8a48')); const g = mergeGeometries(parts); g.computeVertexNormals(); return g; };
  // çalı: dışa açılan yaprak şeritleri; normaller yukarı bakar ki yumuşak aydınlansın
  const bush = (n, w) => { const parts = []; for (let i = 0; i < n; i++) { const a = i * 2.39996, t = (i + 0.5) / n, lean = 0.25 + t * 1.05, len = 1.15 - t * 0.35, g = new THREE.PlaneGeometry(w, len, 1, 2).translate(0, len / 2, 0), p = g.attributes.position; for (let k = 0; k < p.count; k++) { const y = p.getY(k) / len; p.setX(k, p.getX(k) * (1 - y * y * 0.85)); p.setZ(k, y * y * 0.28); } g.rotateX(lean).rotateY(a).translate(Math.sin(a) * t * 0.35, -0.03, Math.cos(a) * t * 0.35); parts.push(tint(g, ['#75804a', '#5f6b3a', '#87864f'][i % 3])); } const g = mergeGeometries(parts); g.computeVertexNormals(); const q = g.attributes.normal; for (let i = 0; i < q.count; i++) { const v = new THREE.Vector3(q.getX(i) * 0.3, 1, q.getZ(i) * 0.3).normalize(); q.setXYZ(i, v.x, v.y, v.z); } return g; };
  const mat = lite(new THREE.MeshLambertMaterial({ name: 'bitki', vertexColors: true, side: THREE.DoubleSide }));
  const mk = (list) => ({ lods: list.map((geometry) => ({ parts: [{ name: 'body', parent: -1, rest: new THREE.Matrix4(), prims: [{ geometry, material: mat, role: 'main' }] }] })) });
  return { palm: mk(TIER.potato ? [palm(7, 2, 2), palm(7, 2, 2), palm(5, 1, 1)] : [palm(11, 4, 5), palm(7, 2, 2), palm(5, 1, 1)]), bush: mk(TIER.potato ? [bush(9, 0.45), bush(9, 0.45), bush(6, 0.6)] : [bush(34, 0.2), bush(14, 0.34), bush(6, 0.6)]) };
}
