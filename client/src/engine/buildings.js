// Binalar: örnekli çizim, inşaat iskelesi, taret nişanı, bayrak, seviye direği, hasar dumanı; ada bitkileri.
import * as THREE from 'three';
import { BUILDINGS, BUILDING_TYPES, CELL, GRID, ISLAND_SPAN, LAND_Y } from '../../../shared/config.js';
import { buildingPose, footprintCells, footprintSize, cellIdx, hash2 } from '../../../shared/terrain.js';
import { wrapPi } from '../../../shared/geom.js';
import { getModel, baseAtlas } from './models.js';
import { InstanceSet } from './instances.js';
import { G } from './shaderlib.js';
import { lite, TIER } from './cheap.js';

const TURN = 1.8; // rad/sn, taret dönüş hızı

export function createBuildings(scene, occ, terrain, veg) {
  const sets = new Map(), nations = new Map(), list = []; let clock = 0;
  const anim = (it, part, m, time) => {
    if (part === 'turret' || part === 'launcher') { m.makeRotationY(it.b.yawL); return true; } if (part === 'barrel') { m.makeRotationX(it.b.pitch); return true; }
    if (part === 'radar' || part === 'dish') { m.makeRotationY((time * 0.9 + it.b.seed) % 6.283); return true; } if (part === 'rotor' || part === 'fan') { m.makeRotationY(time * 5 % 6.283); return true; }
    if (part === 'pump') { m.makeRotationX(Math.sin(time * 1.6 + it.b.seed) * 0.3); return true; } if (part === 'crane') { m.makeRotationY(Math.sin(time * 0.12 + it.b.seed) * 0.7); return true; } return false;
  };
  function init() {
    for (const t of BUILDING_TYPES) { const b = BUILDINGS[t], s = Math.max(b.w, b.d) * CELL, md = getModel('b_' + t), live = md.lods.some((l) => l.parts.some((p) => /^(radar|dish|rotor|fan|pump|crane)/.test(p.name))); sets.set(t, new InstanceSet(scene, md, { dist: [70 + s * 1.6, 260 + s * 4, 7000], anim, live, pad: 8, name: 'bina:' + t })); }
    sets.set('scaffold', new InstanceSet(scene, getModel('b_scaffold'), { dist: [80, 260, 1800], pad: 4, name: 'iskele' }));
    sets.set('palm', new InstanceSet(scene, veg.palm, { dist: [55, 170, 900], name: 'palmiye', shadowLod: 1, pad: 8 })); sets.set('bush', new InstanceSet(scene, veg.bush, { dist: [30, 90, 420], name: 'cali', shadowLod: 0 }));
    // bayrak: gölgelendiricide dalgalanır
    const pole = new THREE.CylinderGeometry(0.07, 0.11, 15, 6).translate(0, 7.5, 0), cloth = new THREE.PlaneGeometry(3.6, 2.25, 14, 6).translate(1.85, -1.15, 0);
    const pm = lite(new THREE.MeshLambertMaterial({ name: 'direk', color: '#c9ced2' })), fm = lite(new THREE.MeshLambertMaterial({ name: 'TeamColor', color: '#ffffff', side: THREE.DoubleSide }));
    const wave = (s) => { s.uniforms.uTime = G.uTime; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime; varying vec2 vF;').replace('#include <begin_vertex>', `#include <begin_vertex>
      vF=uv; float fx=position.x; float ph=instanceMatrix[3].x*.7+uTime*6.5-fx*1.7; transformed.z+=sin(ph)*.16*fx*.5; transformed.y+=sin(ph*.7+1.)*.05*fx-fx*fx*.012;`); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vF;').replace('#include <color_fragment>', `#include <color_fragment>
      { vec2 q=(vF-vec2(.36,.5))*vec2(1.63,1.); float a=length(q), b=length(q-vec2(.075,0.)); float moon=smoothstep(.262,.25,a)*smoothstep(.2,.212,b); vec2 st=q-vec2(.235,0.); float an=atan(st.y,st.x), sr=length(st)*(1.+.42*cos(an*5.)*-1.); float star=smoothstep(.088,.078,sr); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.95),max(moon,star)); diffuseColor.rgb*=.86+.14*smoothstep(0.,.1,vF.x); }`); }; if (TIER.potato) { fm.patch = wave; fm.patchKey = 'bayrak'; } else { fm.onBeforeCompile = wave; fm.customProgramCacheKey = () => 'bayrak'; }
    const poleLod = { parts: [{ name: 'body', parent: -1, rest: new THREE.Matrix4(), prims: [{ geometry: pole, material: pm, role: 'main' }] }] }; const flag = { lods: [{ parts: [{ name: 'body', parent: -1, rest: new THREE.Matrix4(), prims: [{ geometry: cloth, material: fm, role: 'team' }] }] }] }; flag.lods.push(flag.lods[0], flag.lods[0]); sets.set('pole', new InstanceSet(scene, { lods: [0, 1, 2].map(() => poleLod) }, { dist: [1e5, 1e5, 1500], name: 'direk' })); sets.set('flag', new InstanceSet(scene, flag, { dist: [1e5, 1e5, 2600], pad: 4, name: 'bayrak' }));
    // seviye direği: 2. ve 3. seviyede ışıklı halkalı anten
    for (const lv of [2, 3]) { const p = new THREE.CylinderGeometry(0.06, 0.12, 6 + lv, 5).translate(0, (6 + lv) / 2, 0), r = new THREE.TorusGeometry(0.34, 0.09, 5, 10).rotateX(Math.PI / 2), glow = lite(new THREE.MeshStandardMaterial({ name: 'light', color: '#20140a', emissive: '#ff8a2a', emissiveIntensity: 1.6 }));
      const rings = []; for (let i = 0; i < lv; i++) rings.push({ geometry: r.clone().translate(0, 5.2 + lv - i * 0.8, 0), material: glow, role: 'glass' }); const md = { lods: [{ parts: [{ name: 'body', parent: -1, rest: new THREE.Matrix4(), prims: [{ geometry: p, material: pm, role: 'main' }, ...rings] }] }] }; md.lods.push(md.lods[0], md.lods[0]); sets.set('lv' + lv, new InstanceSet(scene, md, { dist: [1e5, 1e5, 500], pad: 5, name: 'seviye' })); }
  }

  const place = (set, x, y, z, yaw, r, node, parent, color, b, s = 1) => sets.get(set).add({ m: new THREE.Matrix4().makeRotationY(yaw).scale(new THREE.Vector3(s, s, s)).setPosition(x, y, z), x, y: y + r * 0.4, z, r, node, parent, color, b, hide: false });
  function addBuilding(N, d) {
    const p = buildingPose(N.n, d), def = BUILDINGS[d.type]; if (!def) return null; const [w, dp] = footprintSize(d.type, d.rot), hx = w * CELL / 2, hz = dp * CELL / 2, top = (d.type === 'airbase' ? 21 : def.h) + 2.5;
    const b = { id: d.id, type: d.type, d, x: p.x, y: p.y, z: p.z, yaw: p.yaw, seed: hash2(d.id, 3) * 6.28, yawL: 0, pitch: 0, tYaw: 0, tPitch: 0, extras: [], scaf: [], smoke: 0, N, top };
    b.node = occ.add({ x: p.x, y: p.y + top / 2 - 0.3, z: p.z, hx, hy: top / 2 + 0.3, hz }); b.item = place(d.type, p.x, p.y, p.z, p.yaw, Math.hypot(hx, hz, top / 2), b.node, N.I.node, N.color, b);
    if (d.type === 'hq') { const c = Math.cos(p.yaw), s = Math.sin(p.yaw), a = getModel('b_hq').anchors.flag, lx = a?.x ?? -15.5, lz = a?.z ?? -15.5, X = p.x + c * lx + s * lz, Z = p.z - s * lx + c * lz; b.extras.push(['flag', place('flag', X, p.y + (a?.y ?? 14.8), Z, 0.35, 4, b.node, N.I.node, N.color, b)]); if (!a) b.extras.push(['pole', place('pole', X, p.y, Z, 0, 10, b.node, N.I.node, null, b)]); b.node.hy += 1; occ.set(b.node, b.node.x, p.y + 8.5, b.node.z, hx, 9.2, hz); }
    N.blds.set(d.id, b); list.push(b); return b;
  }
  function drop(N, b) { sets.get(b.type).remove(b.item); for (const [s, i] of b.extras) sets.get(s).remove(i); for (const i of b.scaf) sets.get('scaffold').remove(i); if (b.lvItem) sets.get(b.lvItem[0]).remove(b.lvItem[1]); occ.remove(b.node); N.blds.delete(b.id); list.splice(list.indexOf(b), 1); }
  function level(N, b, lv) { if (b.lv === lv) return; b.lv = lv; if (b.lvItem) { sets.get(b.lvItem[0]).remove(b.lvItem[1]); b.lvItem = null; } if (lv < 2 || b.type === 'helipad' || b.type === 'airbase') return; const k = 'lv' + Math.min(3, lv), [w, dp] = footprintSize(b.type, b.d.rot), x = b.x + w * CELL / 2 - 1.8, z = b.z + dp * CELL / 2 - 1.8; b.lvItem = [k, place(k, x, b.y, z, 0, 4, b.node, N.I.node, null, b)]; }

  /** Devletin bina listesini farkla uygular */
  function setNation(n, I) {
    let N = nations.get(n.id); if (!N) nations.set(n.id, N = { blds: new Map(), veg: [], color: new THREE.Color(), hex: '' }); N.n = n; if (N.I !== I) { for (const b of [...N.blds.values()]) drop(N, b); for (const [s, i] of N.veg) sets.get(s).remove(i); N.veg = []; N.vsig = ''; N.I = I; }
    if (N.hex !== n.color) { N.hex = n.color; N.color.set(n.color || '#888888'); for (const b of N.blds.values()) { sets.get(b.type).dirty = true; } sets.get('flag').dirty = true; }
    const seen = new Set(); let moved = false; for (const d of n.buildings || []) { seen.add(d.id); let b = N.blds.get(d.id); if (b && (b.type !== d.type || b.d.cx !== d.cx || b.d.cz !== d.cz || b.d.rot !== d.rot)) { drop(N, b); b = null; } if (!b) { b = addBuilding(N, d); moved = true; if (!b) continue; } b.d = d; level(N, b, d.level || 1); }
    for (const b of [...N.blds.values()]) if (!seen.has(b.id)) { drop(N, b); moved = true; }
    // boş iç karelere az miktar palmiye/çalı
    let land = 0; for (let i = 0; i < n.cells.length; i++) land += n.cells[i] * (i % 251 + 1); const sig = land + ':' + [...N.blds.keys()].join(); if (moved || sig !== N.vsig) { N.vsig = sig; for (const [s, i] of N.veg) sets.get(s).remove(i); N.veg.length = 0; const used = new Set(); for (const b of N.blds.values()) for (const [x, z] of footprintCells(b.type, b.d.cx, b.d.cz, b.d.rot)) used.add(cellIdx(x, z));
      const near = (cx, cz) => { for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const q = (cz + j) * GRID + cx + i; if (cx + i < 0 || cz + j < 0 || cx + i >= GRID || cz + j >= GRID || !n.cells[q]) return 0; } return 1; };
      for (let i = 0; i < n.cells.length; i++) { if (!n.cells[i] || used.has(i)) continue; const cx = i % GRID, cz = (i / GRID) | 0, h = hash2(cx, cz, n.id); if (h > 0.34 || N.veg.length > 60) continue; const inner = near(cx, cz), k = h < 0.17 ? 'palm' : 'bush'; if (k === 'bush' && !inner) continue;
        // yolların geçtiği orta bandı boş bırak: köşelere yakın dik
        const ox = (hash2(i, 1) < 0.5 ? -1 : 1) * (5.5 + hash2(i, 3) * 3), oz = (hash2(i, 2) < 0.5 ? -1 : 1) * (5.5 + hash2(i, 4) * 3), x = n.x - ISLAND_SPAN / 2 + (cx + 0.5) * CELL + ox, z = n.z - ISLAND_SPAN / 2 + (cz + 0.5) * CELL + oz; N.veg.push([k, place(k, x, LAND_Y - 0.05, z, h * 90, k === 'palm' ? 6 : 1.4, I.node, null, null, null, 0.8 + hash2(i, 5) * 0.5)]); } }
  }
  function removeNation(id) { const N = nations.get(id); if (!N) return; for (const b of [...N.blds.values()]) drop(N, b); for (const [s, i] of N.veg) sets.get(s).remove(i); nations.delete(id); }

  function update(dt, time, cam, lodMul, sh, fx) {
    clock += dt; baseAtlas.emissiveIntensity = G.uNight.value * 1.4;
    for (const b of list) {
      const d = b.d, dist = b.node.d ?? 1e9; b.node.skip = !b.N.I.showNear || !b.N.I.node.show; // uzak/gizli adada tek tek sorma
      // inşaat: iskele + topraktan yükselme (yalnız ilk seviye), yükseltmede yalnız iskele
      const left = (d.doneAt || 0) - time, busy = left > 0; if (busy || b.busy) { const T = Math.max(1, BUILDINGS[b.type].time), p = busy ? Math.min(1, Math.max(0, 1 - left / T)) : 1;
        if (busy && !b.scaf.length) for (const [cx, cz] of footprintCells(b.type, d.cx, d.cz, d.rot)) b.scaf.push(place('scaffold', b.N.n.x - ISLAND_SPAN / 2 + (cx + 0.5) * CELL, b.y, b.N.n.z - ISLAND_SPAN / 2 + (cz + 0.5) * CELL, 0, 14, b.node, b.N.I.node, null, b));
        if (!busy) { for (const i of b.scaf) sets.get('scaffold').remove(i); b.scaf.length = 0; if (b.busy) fx?.dust([b.x, b.y, b.z], 2.5); }
        b.item.m.elements[13] = b.y - ((d.level || 1) > 1 ? 0 : (1 - p * p * (3 - 2 * p)) * (b.top - 1)); sets.get(b.type).dirty = true; b.busy = busy; }
      // taret: hedef açıya sınırlı hızla döner
      const dy = wrapPi(b.tYaw - b.yawL), dp = b.tPitch - b.pitch; if (Math.abs(dy) > 1e-3 || Math.abs(dp) > 1e-3) { b.yawL = wrapPi(b.yawL + Math.max(-TURN * dt, Math.min(TURN * dt, dy))); b.pitch += Math.max(-dt, Math.min(dt, dp)); if (b.node.show) sets.get(b.type).dirty = true; }
      const hp = d.maxHp ? d.hp / d.maxHp : 1; if (hp < 0.6 && dist < 2600 && fx) fx.burn(b, hp, dt, dist);
      if (b.stack === undefined) b.stack = ['smoke', 'smoke2'].map((k) => getModel('b_' + b.type).anchors[k]).filter(Boolean); if (b.stack.length && dist < 1100 && !busy && b.node.inF && fx) fx.chimney(b, dt, dist);
    }
    for (const s of sets.values()) s.update(cam, lodMul, clock, sh);
  }
  const shadowPass = (on, maxLod) => { for (const s of sets.values()) s.shadowPass(on, maxLod); };
  /** yaw, pitch: DÜNYA uzayında (yaw 0 = -Z). Taret yumuşak döner. */
  function aim(nationId, bid, yaw, pitch) { const b = nations.get(nationId)?.blds.get(bid); if (b) { b.tYaw = wrapPi(yaw - b.yaw); b.tPitch = pitch; } }
  return { init, sets, nations, setNation, removeNation, update, shadowPass, aim, list, clear() { for (const id of [...nations.keys()]) removeNation(id); } };
}
