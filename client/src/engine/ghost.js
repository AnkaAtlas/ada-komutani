// İnşaat önizlemesi, kare seçimi ve ızgara çizgileri.
import * as THREE from 'three';
import { CELL, GRID, ISLAND_SPAN, LAND_Y, BUILDINGS } from '../../../shared/config.js';
import { buildingPose, footprintCells, cellCenter } from '../../../shared/terrain.js';
import { getModel } from './models.js';

export function createGhost(scene) {
  const root = new THREE.Group(); root.name = 'onizleme'; scene.add(root); const cache = new Map(); let cur = null;
  const uCol = { value: new THREE.Color('#5dff8f') }, uTime = { value: 0 };
  const holo = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uCol, uTime }, vertexShader: 'varying vec3 vN; varying vec3 vV; varying float vY; void main(){ vec4 w=modelMatrix*vec4(position,1.); vY=w.y; vN=normalize(normalMatrix*normal); vec4 m=viewMatrix*w; vV=normalize(-m.xyz); gl_Position=projectionMatrix*m; }', fragmentShader: 'varying vec3 vN; varying vec3 vV; varying float vY; uniform vec3 uCol; uniform float uTime; void main(){ float d=abs(dot(normalize(vN),normalize(vV))); float s=.5+.5*sin(vY*9.-uTime*5.); gl_FragColor=vec4(uCol*(.3+.9*(1.-d)+s*.15), .13+.45*(1.-d)*(1.-d)); }' });
  const quads = (cap, mat) => { const m = new THREE.InstancedMesh(new THREE.PlaneGeometry(CELL - 0.8, CELL - 0.8).rotateX(-Math.PI / 2), mat, cap); m.count = 0; m.frustumCulled = false; m.renderOrder = 30; root.add(m); return m; };
  const flat = (o) => new THREE.MeshBasicMaterial({ transparent: true, opacity: o, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const foot = quads(64, flat(0.32)), sel = quads(GRID * GRID, flat(0.45)), m4 = new THREE.Matrix4();
  const lines = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: '#d9f2ff', transparent: true, opacity: 0.38, depthWrite: false, fog: false })); lines.frustumCulled = false; lines.visible = false; lines.renderOrder = 29; root.add(lines);
  const arrow = new THREE.Mesh(new THREE.ConeGeometry(1.6, 4, 3).rotateX(-Math.PI / 2).scale(1, 0.15, 1), holo); arrow.visible = false; arrow.renderOrder = 31; root.add(arrow); let gridKey = '';
  const g = {
    uTime,
    show({ type, cx, cz, rot = 0, ok = true, nation }) {
      if (!BUILDINGS[type]) return; let o = cache.get(type); if (!o) { o = new THREE.Group(); const md = getModel('b_' + type); if (md) for (const r of md.levels[1]) { const c = r.clone(true); c.traverse((q) => { if (q.isMesh) { q.material = holo; q.castShadow = q.receiveShadow = false; q.renderOrder = 31; } }); o.add(c); } o.visible = false; root.add(o); cache.set(type, o); }
      if (cur && cur !== o) cur.visible = false; cur = o; const p = buildingPose(nation, { type, cx, cz, rot }); o.position.set(p.x, p.y + 0.05, p.z); o.rotation.y = p.yaw; o.visible = true; uCol.value.set(ok ? '#4dff86' : '#ff4a3a');
      const cells = footprintCells(type, cx, cz, rot); cells.forEach(([x, z], i) => { const [wx, wz] = cellCenter(nation, x, z); m4.makeTranslation(wx, LAND_Y + 0.12, wz); foot.setMatrixAt(i, m4); }); foot.count = cells.length; foot.instanceMatrix.needsUpdate = true; foot.material.color.set(ok ? '#34d870' : '#ff3b2f'); foot.visible = true;
      const l = BUILDINGS[type].d * CELL / 2 + 3.5; arrow.position.set(p.x - Math.sin(p.yaw) * l, LAND_Y + 0.5, p.z - Math.cos(p.yaw) * l); arrow.rotation.y = p.yaw; arrow.visible = true;
    },
    cells(nation, idxs, color = '#ffd35a') { idxs.forEach((i, k) => { const [x, z] = cellCenter(nation, i % GRID, (i / GRID) | 0); m4.makeTranslation(x, nation.cells[i] ? LAND_Y + 0.1 : 1.0, z); sel.setMatrixAt(k, m4); }); sel.count = idxs.length; sel.visible = idxs.length > 0; sel.instanceMatrix.needsUpdate = true; sel.material.color.set(color); },
    grid(nation, on) {
      lines.visible = !!on; if (!on) return; let h = nation.id * 7; for (let i = 0; i < nation.cells.length; i++) if (nation.cells[i]) h = (Math.imul(h, 31) + i) | 0; const key = String(h); if (key === gridKey) return; gridKey = key;
      const p = [], c = nation.cells, X = nation.x - ISLAND_SPAN / 2, Z = nation.z - ISLAND_SPAN / 2, near = (x, z) => { for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (c[(z + j) * GRID + x + i] && x + i >= 0 && x + i < GRID && z + j >= 0 && z + j < GRID) return true; return false; };
      for (let z = 0; z < GRID; z++) for (let x = 0; x < GRID; x++) if (near(x, z)) { const y = c[z * GRID + x] ? LAND_Y + 0.14 : 1.0, a = X + x * CELL + 0.15, b = Z + z * CELL + 0.15, e = a + CELL - 0.3, f = b + CELL - 0.3; p.push(a, y, b, e, y, b, e, y, b, e, y, f, e, y, f, a, y, f, a, y, f, a, y, b); }
      lines.geometry.dispose(); lines.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(p), 3));
    },
    hide() { if (cur) cur.visible = false; cur = null; foot.count = 0; foot.visible = false; sel.count = 0; sel.visible = false; arrow.visible = false; lines.visible = false; },
  };
  g.hide(); return g;
}
