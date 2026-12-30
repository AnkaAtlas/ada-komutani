// 3D motor girişi. Arayüz: docs/CONTRACT.md "engine/engine.js". Ek: waveHeight, aimBuilding, onLightning, sky, occlusion.
import './shaderlib.js';
import * as THREE from 'three';
import { FRONT_RADIUS, LAND_Y } from '../../../shared/config.js';
import { heightAt as worldHeight, FRONT_PROPS, buildingBoxes, slotAt, frontHeight, hash2 } from '../../../shared/terrain.js';
import { segBox } from '../../../shared/geom.js';
import { G } from './shaderlib.js';
import { TIER } from './cheap.js';
import { createPipeline } from './pipeline.js';
import { loadTextures, missing } from './textures.js';
import { createSky } from './sky.js';
import { createOcean } from './ocean.js';
import { createTerrain } from './terrain.js';
import { createOcclusion } from './occlusion.js';
import { loadModel, loadBaseAtlas, useCheapAtlas, ALL_MODELS, getModel, vegetation, PROP_DIM } from './models.js';
import { createBuildings } from './buildings.js';
import { InstanceSet } from './instances.js';
import { createUnits } from './units.js';
import { createFx } from './fx.js';
import { createGhost } from './ghost.js';

export async function createEngine({ canvas, settings }) {
  TIER.potato = settings.v.quality === 'potato'; if (TIER.potato) useCheapAtlas();
  const pipe = createPipeline(canvas, settings), { renderer } = pipe; pipe.configure();
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(settings.v.fov, 16 / 9, 0.1, 12000); camera.position.set(0, 40, 200);
  const occ = createOcclusion(scene, renderer, settings, TIER.potato), units = createUnits(scene, occ, settings, () => pipe.q);
  const bySlotMap = new Map(), bySlot = (s) => bySlotMap.get(s), nations = new Map();
  const heightAt = (x, z) => worldHeight(x, z, bySlot);
  let sky, ocean, terrain, blds, fx, ghost, tex, ready = false, clock = 0, epoch = 0, lodMul = 1, zoomMul = 1, frontSets = [], fps = 60, cpu = 0, shadowTris = 0, shadowCalls = 0;
  const shInfo = { x: 0, z: 0, r: 0 }, nearSh = { x: 0, z: 0, r: 0 }, one = [null]; const sizeV = new THREE.Vector2();

  const engine = {
    potato: TIER.potato, scene, camera, renderer, fx: null, ghost: null, heightAt, nations, occlusion: occ, pipeline: pipe,
    /** Deniz yüzeyi yüksekliği (m). time verilmezse son kare zamanı. Dalgalar epoch zamanına bağlıdır: bütün istemcilerde aynı. */
    waveHeight: (x, z, time = epoch) => ocean ? ocean.waveHeight(x, z, time, heightAt(x, z)) : 0,
    /** Savunma tareti nişanı; yaw/pitch DÜNYA uzayında (yaw 0 = -Z, pitch + yukarı). */
    aimBuilding: (nationId, bid, yaw, pitch) => blds?.aim(nationId, bid, yaw, pitch),
    /** Şimşek çakınca (uzaklık m) çağrılır; ses için. */ onLightning: null,

    async load(onProgress = () => {}) {
      const an = Math.min(pipe.q.aniso, renderer.capabilities.getMaxAnisotropy()); onProgress(0.02, 'Dokular yükleniyor');
      tex = await loadTextures(pipe.q.tex, an, (p) => onProgress(0.02 + p * 0.18, 'Dokular yükleniyor')); G.uNoise.value = tex.noise;
      let done = 0; const queue = [...ALL_MODELS], worker = async () => { while (queue.length) { await loadModel(queue.shift(), an); onProgress(0.2 + ++done / ALL_MODELS.length * 0.5, 'Modeller yükleniyor'); } }; await Promise.all([loadBaseAtlas(an), worker(), worker(), worker(), worker(), worker(), worker()]);
      onProgress(0.72, 'Cephe Adası kuruluyor'); terrain = createTerrain(scene, tex, occ);
      for (let j = 0; j < terrain.frontRows; j++) { terrain.buildFrontRow(j); if (j % 40 === 39) { onProgress(0.72 + j / terrain.frontRows * 0.12, 'Cephe Adası kuruluyor'); await new Promise((r) => setTimeout(r)); } } terrain.finishFront();
      sky = createSky(scene, pipe, settings, tex); sky.onLightning = (d) => engine.onLightning?.(d); ocean = createOcean(scene, tex); engine.sky = sky;
      const veg = vegetation(); blds = createBuildings(scene, occ, terrain, veg); blds.init(); buildFront(veg);
      fx = engine.fx = createFx(scene, pipe, settings, tex.atlas, heightAt); fx.block = block; ghost = engine.ghost = createGhost(scene); engine.terrain = terrain; engine.buildings = blds;
      installShadowHook(); engine.applySettings(); if (pending.size) { for (const n of pending.values()) engine.setNation(n); pending.clear(); } if (pendingEnv) engine.setEnvironment(pendingEnv);
      onProgress(0.88, 'Gölgelendiriciler hazırlanıyor'); await warmUp(); onProgress(1, 'Hazır'); ready = true;
      if (missing.length) console.warn(`Eksik varlıklar için yedek kullanılıyor (${missing.length}): ${missing.join(', ')}`);
    },
    clearNations() { terrain?.clear(); blds?.clear(); nations.clear(); bySlotMap.clear(); pending.clear(); },
    setNation(n) {
      if (!n?.cells) return; if (!terrain) { pending.set(n.id, n); return; }
      nations.set(n.id, n); const s = n.slot ?? slotAt(n.x, n.z); if (s >= 0) bySlotMap.set(s, n); const I = terrain.setNation(n); if (I) blds.setNation(n, I); boxCache.delete(n.id);
    },
    setEnvironment(e) { if (sky) sky.set(e); else pendingEnv = e; },
    /** Geliştirme: saati sabitle (null: normal) */ forceHour(h) { if (sky) { sky.forceHour = h ?? undefined; } },
    applySettings() {
      pipe.configure(); camera.fov = settings.v.fov; const vd = settings.v.viewDistance; camera.far = Math.max(TIER.potato ? 2500 : 4000, vd * 1.25); occ.far = InstanceSet.far = vd * (TIER.potato ? 1.1 : 1.25); // ötesini sis tümüyle kapatır engine.resize();
      if (sky) { sky.configure(); const [r, s] = pipe.q.ocean; ocean.build(r, s, camera.far * 0.98); fx.configure(); }
    },
    resize() { pipe.configure(); const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight; camera.aspect = w / h; camera.updateProjectionMatrix(); },
    createUnit: units.createUnit, disposeUnit: units.disposeUnit, track: units.track, untrack: units.untrack,

    update(dt, time) {
      if (!sky) return; dt = Math.min(0.25, Math.max(0, dt)); epoch = time; clock += dt; // rAF zamanı ilk karede geriye gidebilir
      G.uTime.value = clock; fps += (1 / Math.max(dt, 1e-4) - fps) * 0.06;
      zoomMul = Math.min(8, Math.tan(settings.v.fov * Math.PI / 360) / Math.tan(camera.fov * Math.PI / 360)); if (!(zoomMul > 1)) zoomMul = 1; lodMul = pipe.q.lod * zoomMul;
      camera.updateMatrixWorld(); sky.update(dt, time, camera); if (sky.boltAt) { fx.bolt(sky.boltAt[0], sky.boltAt[1]); sky.boltAt = null; }
      ocean.phases(time, G.uSwell.value); terrain.updateFills(time, camera.position, fx, dt); engine._dt = dt; engine._time = time;
      fx.update(dt, clock, camera); ghost.uTime.value = clock; if (ready) pipe.dynamicRes(dt); // sahne zamanı ile parçacık zamanı aynı saat
    },
    render() {
      if (!sky) return; const t0 = performance.now(); const sh = fx.shake * (settings.v.reduceShake ? 0.25 : 1), q0 = _q.copy(camera.quaternion);
      if (sh > 0) { const a = clock * 38, k = sh * sh * 0.022 + sh * 0.006; _e.set((hashN(a) - 0.5) * k * 2, (hashN(a + 50) - 0.5) * k * 2, (hashN(a + 99) - 0.5) * k * 2.4); camera.quaternion.multiply(_q2.setFromEuler(_e)); }
      camera.updateMatrixWorld(); if (pipe.renderer.capabilities.reversedDepthBuffer && !camera._reversedDepth) { camera._reversedDepth = true; camera.updateProjectionMatrix(); }
      scene.updateMatrixWorld(); units.sync(); terrain.update(camera.position, lodMul); occ.begin(camera); InstanceSet.planes = occ.frustum.planes; ocean.cull(camera); units.pickLods(lodMul);
      const gy = Math.max(0, heightAt(camera.position.x, camera.position.z)); sky.updateShadows(camera, gy); const S = sky.shadow; shInfo.x = S.c1.x; shInfo.z = S.c1.z; shInfo.r = S.on ? Math.min(S.r1, 900) : 0; const sArg = S.on ? shInfo : null; units.pose(sArg);
      blds.update(engine._dt || 0, engine._time || 0, camera.position, lodMul, sArg, fx); for (const f of frontSets) f.update(camera.position, lodMul, clock, sArg);
      terrain.applyVisibility(); units.hide(); occ.schedule(); fx.flush();
      const auto = scene.matrixWorldAutoUpdate; scene.matrixWorldAutoUpdate = false; pipe.render(scene, camera); scene.matrixWorldAutoUpdate = auto;
      units.unhide(); camera.quaternion.copy(q0); cpu += (performance.now() - t0 - cpu) * 0.08;
    },
    pickGround(nx, ny, y = LAND_Y) { _ray.setFromCamera(sizeV.set(nx, ny), camera); const o = _ray.ray.origin, d = _ray.ray.direction; if (Math.abs(d.y) < 1e-5) return null; const t = (y - o.y) / d.y; return t > 0 && t < 2e4 ? new THREE.Vector3(o.x + d.x * t, y, o.z + d.z * t) : null; },
    /** calls/tris bütün geçişleri kapsar (gölge, sorgu kutuları, son işlem). gpu: ms (sorgu desteklenirse) */
    stats() { const r = renderer.info.render; return { fps: Math.round(fps), ms: +(1000 / Math.max(fps, 0.1)).toFixed(1), cpu: +cpu.toFixed(2), gpu: +pipe.gpuMs.toFixed(2), calls: r.calls, tris: r.triangles, visible: occ.visible, occluded: occ.occluded, culled: occ.culled, queries: occ.issued, res: +(pipe.scale * settings.v.renderScale).toFixed(2), shadowCalls, shadowTris, mainCalls: r.calls - shadowCalls - occ.issued, mainTris: r.triangles - shadowTris - occ.issued * 12 }; },
    dispose() { occ.dispose(); renderer.dispose(); },
  };
  const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _e = new THREE.Euler(), _ray = new THREE.Raycaster(); let pendingEnv = null; const pending = new Map();
  const hashN = (x) => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return hash2(i, 7) * (1 - u) + hash2(i + 1, 7) * u; };

  // İz (tracer) binada ya da siperde bitsin: yakındaki kutularla kaba kesişim. Kutular devlet başına önbellekli.
  const boxCache = new Map(); const frontBoxes = FRONT_PROPS.map((p) => ({ x: p.x, y: p.y + p.h / 2, z: p.z, yaw: p.yaw, hx: p.w / 2, hy: p.h / 2, hz: p.d / 2 }));
  function block(ox, oy, oz, vx, vy, vz, g, life) {
    const mx = ox + vx * life * 0.5, mz = oz + vz * life * 0.5, reach = Math.hypot(vx, vz) * life * 0.5; let best = 1; const ex = ox + vx * life, ey = oy + vy * life - 4.905 * g * life * life, ez = oz + vz * life;
    const scan = (list) => { for (const b of list) { const t = segBox(ox, oy, oz, ex, ey, ez, b); if (t > 0.004 && t < best) best = t; } };
    if (Math.hypot(mx, mz) < FRONT_RADIUS + reach) scan(frontBoxes);
    for (const n of nations.values()) { if (Math.abs(n.x - mx) > reach + 340 || Math.abs(n.z - mz) > reach + 340 || !n.buildings) continue; let l = boxCache.get(n.id); if (!l) { l = n.buildings.flatMap((b) => buildingBoxes(n, b)); boxCache.set(n.id, l); } scan(l); }
    return best < 1 ? best * life : 0;
  }

  // Cephe dekorları ve bitkileri: 112 m'lik arazi parçalarının occlusion düğümüne bağlı örnekler
  function buildFront(veg) {
    const byT = new Map(); for (const p of FRONT_PROPS) { let s = byT.get(p.type); if (!s) { const big = Math.max(...PROP_DIM[p.type]); s = new InstanceSet(scene, getModel('p_' + p.type), { dist: [18 + big * 5, 60 + big * 16, 250 + big * 200], name: 'dekor:' + p.type }); byT.set(p.type, s); frontSets.push(s); }
      s.add({ m: new THREE.Matrix4().makeRotationY(p.yaw).setPosition(p.x, p.y, p.z), x: p.x, y: p.y + p.h / 2, z: p.z, r: Math.hypot(p.w, p.h, p.d) / 2, node: terrain.frontNode(p.x, p.z, p.y + p.h + 0.5), b: null }); }
    const palm = new InstanceSet(scene, veg.palm, { dist: [50, 160, 1000], name: 'palmiye', shadowLod: 1, pad: 8 }), bush = new InstanceSet(scene, veg.bush, { dist: [28, 85, 420], name: 'cali', shadowLod: 0 }); frontSets.push(palm, bush);
    for (let i = 0; i < 900; i++) { const a = hash2(i, 11) * 6.283, d = Math.sqrt(hash2(i, 12)) * 325, x = Math.cos(a) * d, z = Math.sin(a) * d, y = frontHeight(x, z); if (y < 2.4 || d < 62) continue; const beach = y < 4.4, isPalm = beach ? i % 3 === 0 : i % 11 === 0; if (!isPalm && (beach || (TIER.potato && i % 3))) continue; const sl = Math.abs(frontHeight(x + 1.5, z) - y) + Math.abs(frontHeight(x, z + 1.5) - y); if (sl > 1.3) continue; const gap = isPalm ? 2.2 : 1.2; if (FRONT_PROPS.some((p) => Math.hypot(p.x - x, p.z - z) < p.r + gap)) continue;
      const s = 0.75 + hash2(i, 13) * 0.6, r = isPalm ? 6 : 1.5; (isPalm ? palm : bush).add({ m: new THREE.Matrix4().makeRotationY(a * 9).scale(new THREE.Vector3(s, s * (0.85 + hash2(i, 14) * 0.3), s)).setPosition(x, y - 0.12, z), x, y: y + r * 0.6, z, r, node: terrain.frontNode(x, z, y + (isPalm ? 10.5 * s : 2)), b: null }); }
  }

  // Gölge geçişi ana kameranın eleme kararından bağımsızdır: three render listesi kurulduktan sonra çağrılan
  // shadowMap.render sarılır; görünürlük geçici olarak "gölge menzilindekiler" yapılır, sonra geri alınır.
  function installShadowHook() {
    const sm = renderer.shadowMap, orig = sm.render; sm.render = (lights, sc, cam) => {
      if (sc !== scene || !sky.shadow.on || !lights.length) return orig.call(sm, lights, sc, cam); const c0 = renderer.info.render.calls, t0 = renderer.info.render.triangles;
      // Basamaklar ayrı çizilir: yakın harita yalnız yakındakileri, uzak harita tek parçalı L2 gövdeleri alır.
      const S = sky.shadow, nl = S.r0 < 130 ? 1 : 2; nearSh.x = S.c0.x; nearSh.z = S.c0.z; nearSh.r = S.r0 * 1.42; const n0 = lights[0].shadow.needsUpdate, n1 = lights[1].shadow.needsUpdate; if (!n0 && !n1) return; // bu karede gölge tazelenmiyor: hazırlığı da atla
      if (n0) { terrain.shadowVisibility(nearSh.x, nearSh.z, nearSh.r); units.shadowOn(nearSh, false); blds.shadowPass(true, nl); for (const f of frontSets) f.shadowPass(true, nl); one[0] = lights[0]; orig.call(sm, one, sc, cam); }
      if (n1) { terrain.shadowVisibility(shInfo.x, shInfo.z, shInfo.r); units.shadowOn(shInfo, true); blds.shadowPass(true, 2); for (const f of frontSets) f.shadowPass(true, 2); one[0] = lights[1]; orig.call(sm, one, sc, cam); }
      blds.shadowPass(false); for (const f of frontSets) f.shadowPass(false); units.shadowOff(); terrain.applyVisibility(); shadowCalls = renderer.info.render.calls - c0; shadowTris = renderer.info.render.triangles - t0;
    };
  }
  /** Bütün malzemeleri önceden derle: ilk karşılaşmada takılma olmasın */
  async function warmUp() {
    const tmp = new THREE.Group(); tmp.position.set(0, -500, 0); for (const n of ALL_MODELS) { const m = getModel(n); if (m) for (const l of m.lods) for (const p of l.parts) for (const q of p.prims) { const mesh = m.skinned ? null : new THREE.Mesh(q.geometry, q.material); if (mesh) { mesh.receiveShadow = q.role !== 'glass'; tmp.add(mesh); } } } const s = units.createUnit('rifleman', {}); tmp.add(s); scene.add(tmp);
    engine.update(0.016, epoch || Date.now() / 1000); sky.snap(); engine.update(0.016, epoch || Date.now() / 1000); sky.refreshEnv(true); sky.live = true; renderer.setRenderTarget(pipe.rt); const vis = []; scene.traverse((o) => { if (!o.visible) { vis.push(o); o.visible = true; } }); try { await renderer.compileAsync(scene, camera); } catch (e) { console.warn('Ön derleme atlandı:', e.message); } for (const o of vis) o.visible = false; renderer.setRenderTarget(null); units.disposeUnit(s); scene.remove(tmp);
  }
  return engine;
}
