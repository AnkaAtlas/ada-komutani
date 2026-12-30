// Birimler: GLB klonu + THREE.LOD, ortak malzeme, renge göre önbellekli TeamColor, havuzlama ve occlusion kaydı.
import * as THREE from 'three';
import { clone as skeletonClone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { UNITS } from '../../../shared/config.js';
import { getModel } from './models.js';
import { TIER } from './cheap.js';

const teamCache = new Map(), pools = new Map();
/** TeamColor malzemesi: taban malzeme + renk başına tek kopya */
export function teamMaterial(base, color) {
  const k = base.uuid + color; let m = teamCache.get(k); if (!m) { m = base.clone(); m.color.set(color); m.name = 'TeamColor'; teamCache.set(k, m); } return m;
}
const clean = (o) => { let n = o.name.replace(/^L\d_/, ''); if (o.isBone) n = n.replace(/_\d+$/, ''); return n; };
// LOD geçiş uzaklıkları: ekrandaki boyuta göre
export function lodDistances(size, mul) { const s = Math.max(size[0], size[1], size[2]) ; return [Math.max(14, s * 5.5) * mul, Math.max(38, s * 18) * mul]; }
const sizeOf = (type) => UNITS[type]?.size || (type.startsWith('w_') ? [0.2, 0.3, 1.1] : type === 'crate' ? [2, 2, 2] : [0.6, 0.6, 3.5]);

const NOP = () => {};
export function createUnits(scene, occ, settings, quality) {
  const tracked = new Set();

  function build(type, color) {
    const md = getModel(type) || getModel('crate'), lod = new THREE.LOD(), size = sizeOf(type), D = lodDistances(size, TIER.potato ? 0.5 : quality().lod), parts = {}; lod.name = type;
    const src = md.skinned ? skeletonClone(md.scene) : md.scene.clone(true), lv = [[], [], []]; const rest = [];
    src.updateMatrixWorld(true);
    // düzey kökleri: en üstteki L<n>_ düğümleri ; kemikler ve boş düğümler ortak kalır
    src.traverse((o) => { const m = o.name.match(/^L(\d)_/); if (m) { let p = o.parent, top = true; while (p) { if (/^L\d_/.test(p.name)) { top = false; break; } p = p.parent; } if (top) lv[+m[1]]?.push(o); } });
    if (!lv[0].length) lv[0] = [...src.children]; const groups = [0, 1, 2].map((l) => { const g = new THREE.Group(); g.name = 'lod' + l; return g; });
    const inv = src.matrixWorld.clone().invert();
    for (let l = 0; l < 3; l++) for (const o of lv[l]) { if (md.skinned && o.isBone) continue; const w = inv.clone().multiply(o.matrixWorld); o.removeFromParent(); w.decompose(o.position, o.quaternion, o.scale); groups[l].add(o); }
    for (let l = 0; l < 3; l++) if (groups[l].children.length) lod.addLevel(groups[l], l === 0 ? 0 : D[l - 1], 0.06);
    if (md.skinned) lod.add(src); // iskelet kökü
    lod.traverse((o) => {
      if (o === lod) return; const n = clean(o); if (n && !/^lod\d$/.test(o.name)) (parts[n] ||= []).push(o); rest.push(o, o.position.clone(), o.quaternion.clone(), o.scale.clone(), o.visible);
      if (o.isMesh) { const g = /glass|emissive/i.test(o.material.name); const tm = /team/i.test(o.material.name); if (tm) o.material = teamMaterial(o.material, color); o.castShadow = !g && (!tm || type === 'crate'); o.receiveShadow = !g; if (o.isSkinnedMesh) { o.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.6); o.boundingBox = new THREE.Box3(new THREE.Vector3(-1, 0, -1), new THREE.Vector3(1, 2, 1)); } }
    });
    const ud = lod.userData; ud.type = type; ud.color = color; ud.parts = parts; ud.size = size; ud.rest = rest; ud.levels = groups;
    ud.setPart = (name, fn) => { const l = parts[name]; if (l) for (let i = 0; i < l.length; i++) fn(l[i]); };
    return lod;
  }
  function createUnit(type, { color = '#888888' } = {}) {
    const k = type + color, p = pools.get(k); if (p?.length) { const o = p.pop(); o.visible = true; o.position.set(0, 0, 0); o.quaternion.identity(); o.scale.set(1, 1, 1); return o; } return build(type, color);
  }
  function disposeUnit(o) {
    if (!o?.userData.rest) return; untrack(o); o.removeFromParent(); const r = o.userData.rest; for (let i = 0; i < r.length; i += 5) { r[i].position.copy(r[i + 1]); r[i].quaternion.copy(r[i + 2]); r[i].scale.copy(r[i + 3]); if (!/^lod\d$/.test(r[i].name)) r[i].visible = r[i + 4]; }
    const k = o.userData.type + o.userData.color; let p = pools.get(k); if (!p) pools.set(k, p = []); if (p.length < 24 && !p.includes(o)) p.push(o);
  }
  const maxD = (size) => Math.max(420, Math.max(...size) * 260); // bundan uzakta birkaç pikselden küçük
  function track(o, { size, isStatic = false } = {}) { if (o.userData.occ) untrack(o); const s = size || o.userData.size || [2, 2, 2]; const n = occ.add({ x: 0, y: -1e4, z: 0, hx: 1, hy: 1, hz: 1, dyn: !isStatic, maxD: maxD(s) }); o.userData.occ = n; o.autoUpdate = false; o.updateMatrixWorld = NOP; /* sahne taraması atlar; sync + pose günceller */ o.userData.trk = { s, hyp: Math.hypot(s[0], s[2]) / 2, up: 0, stat: isStatic, set: false }; tracked.add(o); return n; }
  function untrack(o) { const n = o.userData.occ; if (n) { occ.remove(n); o.userData.occ = null; o.autoUpdate = true; delete o.updateMatrixWorld; o.userData.lodSet = false; tracked.delete(o); } }

  /** Kutuları nesne dönüşümünden günceller (render öncesi, matrisler güncelken) */
  function sync() {
    for (const o of tracked) { const n = o.userData.occ, t = o.userData.trk; o.updateMatrix(); o.matrixWorld.copy(o.matrix); if (t.stat && t.set) continue; const [w, h, l] = t.s, e = o.matrixWorld.elements;
      // yerel kutu (taban merkezli) -> dünya ekseninde sınır kutusu; her duruşta (takla dahil) kapsar
      const hx = w / 2 + 0.2, hy = h / 2 + 0.25, hz = l / 2 + 0.3, ex = Math.abs(e[0]) * hx + Math.abs(e[4]) * hy + Math.abs(e[8]) * hz, ey = Math.abs(e[1]) * hx + Math.abs(e[5]) * hy + Math.abs(e[9]) * hz, ez = Math.abs(e[2]) * hx + Math.abs(e[6]) * hy + Math.abs(e[10]) * hz, c = h / 2;
      occ.set(n, e[12] + e[4] * c, e[13] + e[5] * c, e[14] + e[6] * c, ex, ey, ez); t.set = true; }
  }
  /** LOD seçimi: dürbün/yakınlaştırma (fov) hesaba katılır, %6 histerezis. occ.begin'den sonra çağrılır. */
  function pickLods(zoomMul) { for (const o of tracked) { const L = o.levels, d = o.userData.occ.d / zoomMul, cur = o.userData.cur ?? 0; let k = 0; for (let i = 1; i < L.length; i++) if (d >= L[i].distance * (cur >= i ? 0.94 : 1)) k = i; if (k !== cur || !o.userData.lodSet) { for (let i = 0; i < L.length; i++) L[i].object.visible = i === k; o.userData.cur = k; o.userData.lodSet = true; } } }
  /** Alt düğüm matrisleri: yalnız görünen (ya da gölgesi düşebilecek) birimlerin çizilecek düzeyi. Birimler sahnenin doğrudan çocuğudur. */
  function pose(sh) {
    for (const o of tracked) { const n = o.userData.occ; if (!n.show && !(sh && (n.x - sh.x) ** 2 + (n.z - sh.z) ** 2 < (sh.r + n.r) ** 2)) continue; const L = o.levels, cur = o.userData.cur, last = L.length - 1;
      for (const c of o.children) { let k = -1; for (let i = 0; i <= last; i++) if (L[i].object === c) k = i; if (k < 0 || k === cur || (sh && (k === last || k === 0))) c.updateMatrixWorld(true); } }
  }
  /** Ana geçiş için gizle; geri açmak üzere oyunun kendi visible değerini saklar. */
  function hide() { for (const o of tracked) { const t = o.userData.trk; t.vis = o.visible; if (!o.userData.occ.show) o.visible = false; } }
  function unhide() { for (const o of tracked) o.visible = o.userData.trk.vis; }
  // Gölgede yakın olmayan birimler tek parçalı L2 ile çizilir: çok parçalı araçların gölge çağrısı 1-2'ye iner.
  const swap = (o, k) => { const L = o.levels; for (let i = 0; i < L.length; i++) L[i].object.visible = i === k; };
  function shadowOn(sh, far) { for (const o of tracked) { const n = o.userData.occ, t = o.userData.trk; o.visible = t.vis && (n.x - sh.x) ** 2 + (n.z - sh.z) ** 2 < (sh.r + n.r) ** 2; if (o.visible) swap(o, far || o.userData.cur >= 1 ? o.levels.length - 1 : 0); } }
  function shadowOff() { for (const o of tracked) { o.visible = o.userData.trk.vis && o.userData.occ.show; swap(o, o.userData.cur); } }
  return { createUnit, disposeUnit, track, untrack, sync, pickLods, pose, hide, unhide, shadowOn, shadowOff, tracked, clearPools() { pools.clear(); } };
}
