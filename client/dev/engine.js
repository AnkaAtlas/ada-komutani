// Motor sınama sayfası: 30 sahte devlet x ~15 bina + 60 birim. window.dev ile sürülür (kamera, saat, hava, ölçüm).
// ?n=30 devlet, ?u=60 birim, ?q=high kalite, ?noui=1
import * as THREE from 'three';
import { createEngine } from '../src/engine/engine.js';
import { createSettings, PRESETS } from '../src/settings.js';
import { slotPos, starterCells, canPlace, canFill, footprintSize, heightAt, countLand } from '../../shared/terrain.js';
import { GRID, NATION_COLORS, UNITS, DAY_LENGTH } from '../../shared/config.js';
import { mulberry32 } from '../../shared/geom.js';

const Q = new URLSearchParams(location.search), canvas = document.getElementById('view'), hud = document.getElementById('hud'), settings = createSettings();
for (const [k, v] of Q) if (k in settings.v) settings.v[k] = v === 'true' ? true : v === 'false' ? false : isNaN(+v) ? v : +v;
if (Q.has('q')) { settings.v.quality = Q.get('q'); Object.assign(settings.v, PRESETS[Q.get('q')]); for (const [k, v] of Q) if (k in settings.v) settings.v[k] = v === 'true' ? true : v === 'false' ? false : isNaN(+v) ? v : +v; }
const engine = await createEngine({ canvas, settings }); await engine.load((p, t) => { hud.textContent = `${Math.round(p * 100)}% ${t}`; });
const rnd = mulberry32(5), T0 = 1_800_000_000; let time = T0 + 0.42 * DAY_LENGTH;

function fakeNation(id, slot, size) {
  const [x, z] = slotPos(slot), n = { id, slot, x, z, name: 'D' + id, color: NATION_COLORS[id % NATION_COLORS.length], cells: starterCells(slot * 7 + 3), fillQueue: [], buildings: [] };
  let guard = 0; while (countLand(n.cells) < size && guard++ < 60) { const add = []; for (let i = 0; i < n.cells.length; i++) if (canFill(n, i)) { const cx = i % GRID - 16 + 0.5, cz = ((i / GRID) | 0) - 16 + 0.5; if (rnd() < 0.85 - Math.hypot(cx, cz * 0.8) * 0.045) add.push(i); } for (const i of add) n.cells[i] = 1; }
  n.buildings.push({ id: 1, type: 'hq', cx: 15, cz: 15, rot: 0, level: 5, hp: 3000, maxHp: 3000, doneAt: 0 });
  const want = ['airbase', 'industry', 'port', 'warfactory', 'helipad', 'satellite', 'barracks', 'radar', 'sam', 'flak', 'coastgun', 'bunker', 'oil', 'power', 'oil', 'flak', 'power', 'bunker', 'sam']; let bid = 2;
  for (const t of want) { if (n.buildings.length >= 16) break; let best = null, bd = 1e9; for (let cz = 0; cz < GRID; cz++) for (let cx = 0; cx < GRID; cx++) for (const rot of t === 'airbase' ? [0, 1] : [0]) { if (!canPlace(n, t, cx, cz, rot).ok) continue; const [w, d] = footprintSize(t, rot); // aralarında bir kare yol bırak
        let clash = false; for (const b of n.buildings) { const [bw, bdp] = footprintSize(b.type, b.rot); if (cx < b.cx + bw + 1 && b.cx < cx + w + 1 && cz < b.cz + bdp + 1 && b.cz < cz + d + 1) { clash = true; break; } } if (clash) continue; const q = Math.hypot(cx + w / 2 - 16, cz + d / 2 - 16) + rnd(); if (q < bd) { bd = q; best = { cx, cz, rot }; } } if (best) n.buildings.push({ id: bid++, type: t, ...best, rot: t === 'airbase' ? best.rot : best.rot, level: 1 + (rnd() * 3 | 0), hp: 1000, maxHp: 1000, doneAt: 0 }); }
  return n;
}
const nN = +(Q.get('n') ?? 30), nU = +(Q.get('u') ?? 60), nations = []; for (let i = 0; i < nN; i++) { const n = fakeNation(i + 1, i, i === 1 ? 46 : 150 + (rnd() * 120 | 0)); nations.push(n); engine.setNation(n); }
const bySlot = (s) => nations[s], gy = (x, z) => heightAt(x, z, bySlot);

// ---- birimler ----
const units = []; const kinds = ['rifleman', 'rifleman', 'rifleman', 'jeep', 'apc', 'tank', 'patrol', 'landing', 'destroyer', 'heli', 'fighter', 'bomber'];
for (let i = 0; i < nU; i++) {
  const type = kinds[i % kinds.length], cls = UNITS[type].cls, o = engine.createUnit(type, { color: NATION_COLORS[i % 12] }); let x, z; const n = nations[i % Math.max(1, Math.min(4, nN))] || { x: 0, z: 0 };
  if (cls === 'soldier' || cls === 'land') { const a = rnd() * 6.28, d = 20 + rnd() * 200; x = Math.cos(a) * d; z = Math.sin(a) * d; } else if (cls === 'sea') { const a = rnd() * 6.28; x = n.x + Math.cos(a) * (360 + rnd() * 200); z = n.z + Math.sin(a) * (360 + rnd() * 200); } else { const a = rnd() * 6.28; x = n.x * 0.6 + Math.cos(a) * 300; z = n.z * 0.6 + Math.sin(a) * 300; }
  const u = { o, type, cls, x, z, yaw: rnd() * 6.28, h: 60 + rnd() * 200 }; engine.scene.add(o); engine.track(o, { size: UNITS[type].size }); if (cls === 'sea') u.trail = engine.fx.trail(o, 'wake'); units.push(u);
}
const spin = (dt) => (n) => { n.rotation.y += dt * 30; };
function stepUnits(dt, t) { for (const u of units) { const o = u.o; if (u.cls === 'sea' && dt) { const v = 12; u.yaw += dt * 0.03; u.x -= Math.sin(u.yaw) * v * dt; u.z -= Math.cos(u.yaw) * v * dt; } const y = u.cls === 'sea' ? engine.waveHeight(u.x, u.z, t) : u.cls === 'heli' || u.cls === 'plane' ? u.h : gy(u.x, u.z); o.position.set(u.x, y, u.z); o.rotation.set(0, u.yaw, 0); if (u.cls === 'heli') o.userData.setPart('rotor', spin(dt)); } }

const cam = engine.camera, look = new THREE.Vector3();
const dev = window.dev = {
  engine, settings, nations, units, THREE, freeze: false, get time() { return time; }, set time(v) { time = v; },
  cam(x, y, z, tx, ty, tz) { cam.position.set(x, y, z); cam.lookAt(look.set(tx, ty, tz)); cam.updateMatrixWorld(); },
  hour(h) { time = T0 + h / 24 * DAY_LENGTH; }, weather(w) { engine.setEnvironment({ weather: { type: w, wind: w === 'storm' ? [14, 6] : [3, 1] } }); engine.sky.snap(); },
  step(n = 1, dt = 1 / 60) { for (let i = 0; i < n; i++) { time += dt; stepUnits(dt, time); engine.update(dt, time); engine.render(); } },
  set(k, v) { settings.v[k] = v; engine.applySettings(); },
  /** Kare süresi (ms): fps sınırı yok, her karede readPixels ile GPU beklenir. */
  async bench(frames = 120, warm = 24) { const gl = engine.renderer.getContext(), px = new Uint8Array(4), a = [], ch = new MessageChannel(); dev.freeze = true; const yield_ = () => new Promise((r) => { ch.port1.onmessage = r; ch.port2.postMessage(0); }); for (let i = 0; i < warm; i++) { dev.step(1); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); await yield_(); } let calls = 0, tris = 0; for (let i = 0; i < frames; i++) { await yield_(); const t = performance.now(); dev.step(1); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); a.push(performance.now() - t); const r = engine.renderer.info.render; calls = Math.max(calls, r.calls); tris = Math.max(tris, r.triangles); } dev.freeze = false; a.sort((x, y) => x - y); const s = engine.stats(); return { avg: +(a.reduce((x, y) => x + y) / a.length).toFixed(2), p50: +a[a.length >> 1].toFixed(2), p99: +a[Math.floor(a.length * 0.99)].toFixed(2), calls, tris, cpu: s.cpu, gpu: s.gpu, vis: s.visible, occ: s.occluded, culled: s.culled, shadowCalls: s.shadowCalls, shadowTris: s.shadowTris, res: s.res }; },
  /** Asenkron: sorgu sonuçları okunabilsin diye gerçek kareler geçer */
  async frames(n = 30, dt = 1 / 60) { dev.freeze = true; for (let i = 0; i < n; i++) { dev.step(1, dt); await new Promise((r) => requestAnimationFrame(r)); } dev.freeze = false; return engine.stats(); },
  /** Aynı karede occlusion kapalı/açık görüntü farkı */
  async compare() { const avg = async () => { const o = { calls: 0, tris: 0, mainCalls: 0, mainTris: 0 }; for (let i = 0; i < 12; i++) { const s = await dev.frames(1, 0); for (const k in o) o[k] += s[k] / 12; } for (const k in o) o[k] = Math.round(o[k]); return o; }; settings.v.occlusion = false; await dev.frames(12, 0); const sa = await avg(), a = await dev.pixels(); settings.v.occlusion = true; await dev.frames(60, 0); const sb0 = await avg(), b = await dev.pixels(), sb = engine.stats(); let diff = 0, max = 0; for (let i = 0; i < a.length; i++) { const d = Math.abs(a[i] - b[i]); if (d > 2) diff++; if (d > max) max = d; } return { kapali: sa, acik: sb0, gizli: sb.occluded, sorgu: sb.queries, farkliPiksel: diff, enBuyukFark: max }; },
  async pixels() { const gl = engine.renderer.getContext(); dev.freeze = true; dev.step(1, 0); const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, d = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, d); return d; },
};
/** Efekt sahnesi: kamera önünde çeşitli patlama ve atışlar */
dev.fxShow = () => { const f = engine.fx, n = nat(0), Y = 2.2, X = n.x - 235, Z = n.z + 40; dev.cam(X - 75, 14, Z + 40, X, 8, Z - 25); f.boom([X + 5, Y, Z - 45], 12, 'ground'); f.boom([X - 18, 0, Z - 25], 11, 'water'); f.boom([X + 25, 30, Z - 60], 9, 'air'); for (let i = 0; i < 14; i++) f.shot({ o: [X - 60, 6, Z + 30], d: new THREE.Vector3(0.75 + i * 0.006, 0.02 + i * 0.006, -0.65).normalize().toArray(), v: 120 + i * 60, w: i % 3 ? 'jeep_mg' : 'tank_cannon' }); f.muzzle([X - 48, 7, Z + 18], [0.7, 0, -0.7], 'tank_cannon'); f.flare([X + 10, 45, Z - 30], [12, 2, 0]); f.hit([X - 50, 5, Z + 16], 'metal', 'rifle'); f.shot({ o: [X - 50, 8, Z + 22], d: [0.72, 0.08, -0.69], v: 130, w: 'rpg' }); };
/** Araçları cephenin düzlüğüne yan yana dizer */
dev.zoo = () => { dev.hour(9.5); dev.weather('clear'); const L = [['tank', -9, 0], ['apc', -3, 0], ['jeep', 2.5, 0], ['heli', 12, -6], ['fighter', -22, -10], ['bomber', 27, -12], ['rifleman', 0, 9], ['rifleman', 2, 9.5], ['crate', 6, 7], ['missile', -2, 9]]; dev.zooList?.forEach((o) => engine.disposeUnit(o)); dev.zooList = L.map(([t, x, z], i) => { const o = engine.createUnit(t, { color: NATION_COLORS[i % 12] }); o.position.set(x, gy(x, z) + (t === 'missile' ? 1.2 : 0), z); o.rotation.y = t === 'missile' ? 0.6 : Math.PI + 0.5; engine.scene.add(o); engine.track(o, {}); return o; }); dev.cam(-2, gy(0, 0) + 4.2, 21, 1, gy(0, 0) + 1.6, 0); };
const nat = (i) => nations[i] || { x: 1500, z: 0 };
const SHOTS = dev.shots = {
  kiyi: () => { dev.hour(10); dev.weather('clear'); const n = nat(0); dev.cam(n.x - 205, 5, n.z + 95, n.x - 60, 3, n.z - 40); }, ada: () => { dev.hour(10.5); dev.weather('clear'); const n = nat(0); dev.cam(n.x + 330, 230, n.z + 380, n.x, 0, n.z); },
  batim: () => { dev.hour(17.55); dev.weather('clear'); const n = nat(0); dev.cam(n.x + 330, 45, n.z - 110, n.x - 100, 25, n.z + 60); }, gece: () => { dev.hour(23); dev.weather('clear'); const n = nat(0); dev.cam(n.x + 200, 60, n.z + 230, n.x, 8, n.z); },
  firtina: () => { dev.hour(13); dev.weather('storm'); const n = nat(0); dev.cam(n.x + 280, 12, n.z + 250, n.x, 14, n.z); }, cephe: () => { dev.hour(9); dev.weather('clear'); const x = 60, z = 130; dev.cam(x, gy(x, z) + 1.7, z, 0, gy(0, 0) + 6, 0); },
  cepheHava: () => { dev.hour(15); dev.weather('clear'); dev.cam(380, 210, 420, 0, 5, 0); }, zoo: () => dev.zoo(), insaat: () => { const n = nat(0); dev.hour(16); dev.weather('clear'); let best = null; for (let i = 0; i < 1024 && !best; i++) { const cx = i % 32, cz = i >> 5; if (canPlace(n, 'barracks', cx, cz, 0).ok && canPlace(n, 'bunker', cx, cz - 1, 0).ok) best = [cx, cz]; } best ||= [14, 14]; engine.ghost.grid(n, true); engine.ghost.show({ type: 'barracks', cx: best[0], cz: best[1], rot: 0, ok: true, nation: n }); engine.ghost.cells(n, [best[1] * 32 + best[0] + 3, best[1] * 32 + best[0] + 4], '#ffd35a'); const x = n.x - 320 + best[0] * 20 + 20, z = n.z - 320 + best[1] * 20; dev.cam(x + 38, 34, z + 52, x, 2, z); }, ufuk: () => { dev.hour(12); dev.weather('cloudy'); dev.cam(0, 1500, 2600, 0, 0, 0); },
};
dev.go = (k) => { SHOTS[k](); dev.step(3); }; SHOTS[Q.get('v') || 'ada']();
if (!Q.has('noui')) for (const k in SHOTS) { const b = document.createElement('button'); b.textContent = k; b.onclick = () => dev.go(k); document.getElementById('bar').append(b); }
// serbest kamera: WASD + fare
const keys = {}; addEventListener('keydown', (e) => { keys[e.code] = 1; }); addEventListener('keyup', (e) => { keys[e.code] = 0; }); canvas.addEventListener('mousemove', (e) => { if (e.buttons & 1) { const eu = new THREE.Euler().setFromQuaternion(cam.quaternion, 'YXZ'); eu.y -= e.movementX * 0.003; eu.x = Math.max(-1.5, Math.min(1.5, eu.x - e.movementY * 0.003)); cam.quaternion.setFromEuler(eu); } });
let last = performance.now(), acc = 0; dev.ready = true;
function frame(now) { requestAnimationFrame(frame); const dt = Math.min(0.1, (now - last) / 1000); last = now; if (dev.freeze) return; time += dt; const v = (keys.ShiftLeft ? 400 : 40) * dt; if (keys.KeyW) cam.translateZ(-v); if (keys.KeyS) cam.translateZ(v); if (keys.KeyA) cam.translateX(-v); if (keys.KeyD) cam.translateX(v);
  stepUnits(dt, time); engine.update(dt, time); engine.render(); if ((acc += dt) > 0.3) { acc = 0; const s = engine.stats(); hud.textContent = Object.entries(s).map(([k, x]) => `${k}: ${x}`).join('\n') + `\nsaat: ${engine.sky.hour.toFixed(1)} ${engine.sky.weather}`; } }
requestAnimationFrame(frame);
