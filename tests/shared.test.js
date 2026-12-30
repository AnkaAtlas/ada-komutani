import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../shared/terrain.js';
import * as G from '../shared/geom.js';
import { GRID, LAND_Y, SLOT_SPACING, BUILDINGS } from '../shared/config.js';
import { encodeEnt, decodeEnt } from '../shared/protocol.js';

const nation = (extra = {}) => { const [x, z] = T.slotPos(3); return { x, z, slot: 3, cells: T.starterCells(5), fillQueue: [], buildings: [{ id: 1, type: 'hq', cx: 15, cz: 15, rot: 0, level: 1 }], ...extra }; };

test('yuvalar ayrık, slotAt tersini verir, ilk halka cepheye eşit uzak', () => {
  for (let i = 0; i < 300; i++) { const [x, z] = T.slotPos(i); assert.equal(T.slotAt(x + 200, z - 150), i); }
  for (let i = 0; i < 6; i++) assert.ok(Math.abs(Math.hypot(...T.slotPos(i)) - SLOT_SPACING) < 1e-6);
  assert.equal(T.slotAt(0, 0), -1);
});
test('kareler base64 gidiş dönüşünde korunur', () => { const c = T.starterCells(2); assert.deepEqual(T.unpackCells(T.packCells(c)), c); });
test('başlangıç adası küçük ve karargâh zemini düz', () => {
  for (let s = 0; s < 60; s++) { const c = T.starterCells(s), n = T.countLand(c); assert.ok(n >= 28 && n <= 48, String(n)); for (const [x, z] of [[-19, -19], [19, 19], [0, 0]]) assert.equal(T.islandHeight(c, x, z), LAND_Y); }
});
test('kara karesi her noktasında köşe dışında kara; açık deniz dip', () => { const c = T.starterCells(1); assert.ok(T.islandHeight(c, 250, 250) < -10); });
test('canPlace: deniz, çakışma, seviye, kıyı', () => {
  const n = nation(); assert.equal(T.canPlace(n, 'oil', 14, 15, 0).ok, true);
  assert.match(T.canPlace(n, 'oil', 15, 15, 0).err, /başka bina/); assert.match(T.canPlace(n, 'oil', 1, 1, 0).err, /kara/); assert.match(T.canPlace(n, 'airbase', 10, 10, 0).err, /seviye/);
  n.buildings[0].level = 3; n.cells.fill(1, 0, GRID * 20); assert.equal(T.canPlace(n, 'airbase', 2, 2, 0).ok, true); assert.match(T.canPlace(n, 'port', 8, 8, 0).err, /Kıyı/);
});
test('canFill yalnız karaya komşu denize', () => { const n = nation(); assert.equal(T.canFill(n, 0), false); let k = 0; for (let i = 0; i < GRID * GRID; i++) if (T.canFill(n, i)) k++; assert.ok(k > 10); });
test('gemi derin suda, kara aracı karada doğar', () => {
  const n = nation(); n.buildings.push({ id: 2, type: 'port', cx: 13, cz: 16, rot: 0, level: 1 });
  for (const t of ['patrol', 'destroyer']) { const s = T.unitSpawn(n, n.buildings[1], t); assert.ok(T.islandHeight(n.cells, s.x - n.x, s.z - n.z) < -8); }
  assert.equal(T.islandHeight(n.cells, T.homeSpawn(n)[0] - n.x, T.homeSpawn(n)[2] - n.z), LAND_Y);
});
test('segBox ve pushOutCircle döndürülmüş kutuda', () => {
  const b = { x: 10, y: 0, z: 0, yaw: Math.PI / 2, hx: 1, hy: 5, hz: 4 }; // yaw sonrası dünya x yarısı 4
  assert.ok(Math.abs(G.segBox(0, 0, 0, 20, 0, 0, b) - 0.3) < 1e-9); assert.equal(G.segBox(0, 0, 3, 20, 0, 3, b), -1);
  const p = G.pushOutCircle(5.8, 0, 0.5, b); assert.ok(Math.abs(p[0] + 0.3) < 1e-9 && Math.abs(p[1]) < 1e-9);
});
test('cephe: merkez kara, siperler karada', () => { assert.ok(T.frontHeight(0, 0) > 2); assert.ok(T.FRONT_PROPS.length > 180, String(T.FRONT_PROPS.length)); assert.ok(T.FRONT_PROPS.every((p) => p.y > 1.4)); });
test('varlık satırı', () => { const e = { id: 4, type: 'tank', nationId: 2, x: 1.234, y: 2, z: -3, qx: 0, qy: 0, qz: 0, qw: 1, vx: 0, vy: 0, vz: 0, hp: 9.2, maxHp: 1800, flags: 3 }; const d = decodeEnt(encodeEnt(e)); assert.equal(d.type, 'tank'); assert.equal(d.hp, 10); assert.equal(d.x, 1.23); });
test('katalog tutarlı', () => { for (const [k, b] of Object.entries(BUILDINGS)) assert.ok(b.name && b.w && b.hp, k); });
test('kara aracı önü açık yöne bakarak çıkar', () => {
  const n = nation(); n.cells.fill(0); for (let z = 5; z < 27; z++) for (let x = 5; x < 27; x++) n.cells[z * GRID + x] = 1; const b = { id: 2, type: 'warfactory', cx: 12, cz: 6, rot: 0, level: 1 }; n.buildings.push(b);
  const s = T.unitSpawn(n, b, 'tank'), f = G.yawDir(s.yaw), occ = T.occupancy(n);
  for (let d = 5; d <= 100; d += 5) { const [cx, cz] = T.worldToCell(n, s.x + f[0] * d, s.z + f[2] * d), i = T.cellIdx(cx, cz); assert.ok(n.cells[i] && !occ.has(i), d + ' m ileride engel'); }
});
