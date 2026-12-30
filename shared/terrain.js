// Ada ızgarası, yükseklik, yerleştirme ve doğma noktaları. Sunucu ve istemci AYNI sonucu üretir.
import {
  CELL, GRID, ISLAND_SPAN, SLOT_SPACING, LAND_Y, SEABED_Y, FRONT_RADIUS, FRONT_ZONE, TERRITORY_RADIUS,
  BUILDINGS, DAY_LENGTH, UNITS,
} from './config.js';
import { clamp, lerp, smooth, fbm, hash2, mulberry32, yawDir } from './geom.js';

// ---------- Ada yuvaları: altıgen halkalar. Yuva 0..5 cephenin çevresindeki ilk halka ----------
const RINGS = 16;
const AX = []; const AXI = new Map();
{
  const dirs = [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]];
  for (let ring = 1; ring <= RINGS; ring++) {
    let q = 0, r = -ring; // köşeden başla
    for (let side = 0; side < 6; side++) for (let k = 0; k < ring; k++) {
      AXI.set(q + ',' + r, AX.length); AX.push([q, r]); q += dirs[side][0]; r += dirs[side][1];
    }
  }
}
export const MAX_SLOTS = AX.length;
export function slotPos(i) { const [q, r] = AX[i]; return [SLOT_SPACING * (q + r / 2), SLOT_SPACING * (Math.sqrt(3) / 2) * r]; }
/** Noktaya en yakın yuva numarası; cephe bölgesi ya da sınır dışıysa -1. */
export function slotAt(x, z) {
  const r = z / (SLOT_SPACING * (Math.sqrt(3) / 2)), q = x / SLOT_SPACING - r / 2, s = -q - r;
  let rq = Math.round(q), rr = Math.round(r); const rs = Math.round(s);
  const dq = Math.abs(rq - q), dr = Math.abs(rr - r), ds = Math.abs(rs - s);
  if (dq > dr && dq > ds) rq = -rr - rs; else if (dr > ds) rr = -rq - rs;
  const i = AXI.get((rq || 0) + ',' + (rr || 0)); return i === undefined ? -1 : i;
}
export const inFrontZone = (x, z) => x * x + z * z < FRONT_ZONE * FRONT_ZONE;
/** nation: {x,z} */
export const inTerritory = (nation, x, z) => (x - nation.x) ** 2 + (z - nation.z) ** 2 < TERRITORY_RADIUS ** 2;

// ---------- Kareler ----------
export const cellIdx = (cx, cz) => cz * GRID + cx;
export const inGrid = (cx, cz) => cx >= 0 && cz >= 0 && cx < GRID && cz < GRID;
/** Kare merkezi, dünya koordinatı. */
export const cellCenter = (nation, cx, cz) => [nation.x - ISLAND_SPAN / 2 + (cx + 0.5) * CELL, nation.z - ISLAND_SPAN / 2 + (cz + 0.5) * CELL];
/** Dünya -> kare [cx,cz] (ızgara dışına taşabilir; inGrid ile denetle). */
export const worldToCell = (nation, x, z) => [Math.floor((x - nation.x + ISLAND_SPAN / 2) / CELL), Math.floor((z - nation.z + ISLAND_SPAN / 2) / CELL)];
export const countLand = (cells) => { let n = 0; for (let i = 0; i < cells.length; i++) n += cells[i]; return n; };

/** cells: Uint8Array(GRID*GRID) 0/1  <->  base64 bit dizisi */
export function packCells(cells) {
  const b = new Uint8Array(cells.length >> 3); for (let i = 0; i < cells.length; i++) if (cells[i]) b[i >> 3] |= 1 << (i & 7);
  let s = ''; for (const v of b) s += String.fromCharCode(v); return btoa(s);
}
export function unpackCells(str) {
  const s = atob(str), c = new Uint8Array(GRID * GRID); for (let i = 0; i < c.length; i++) c[i] = (s.charCodeAt(i >> 3) >> (i & 7)) & 1; return c;
}

/** Başlangıç adası: ~37 kare, düzensiz kıyı. Merkez 4x4 her zaman kara. */
export function starterCells(seed) {
  const c = new Uint8Array(GRID * GRID), m = GRID / 2;
  for (let z = 0; z < GRID; z++) for (let x = 0; x < GRID; x++) {
    const dx = x + 0.5 - m, dz = z + 0.5 - m, d = Math.hypot(dx, dz), a = Math.atan2(dz, dx);
    const R = 3.35 + 0.45 * Math.sin(a * 2 + seed) + 0.4 * Math.sin(a * 3 + seed * 1.7);
    if (d < R || (Math.abs(dx) < 2 && Math.abs(dz) < 2)) c[cellIdx(x, z)] = 1;
  }
  return c;
}

const cellVal = (cells, cx, cz) => (cx < 0 || cz < 0 || cx >= GRID || cz >= GRID ? 0 : cells[cz * GRID + cx]);
/** Ada yüksekliği; lx,lz ada merkezine göre. Kara kareleri kenarlarına dek düz, sonra kumsal ve deniz dibi. */
export function islandHeight(cells, lx, lz) {
  const u = (lx + ISLAND_SPAN / 2) / CELL - 0.5, v = (lz + ISLAND_SPAN / 2) / CELL - 0.5;
  const x = Math.floor(u), z = Math.floor(v), fx = u - x, fz = v - z;
  if (x < -1 || z < -1 || x > GRID || z > GRID) return SEABED_Y;
  const l = lerp(lerp(cellVal(cells, x, z), cellVal(cells, x + 1, z), fx), lerp(cellVal(cells, x, z + 1), cellVal(cells, x + 1, z + 1), fx), fz);
  if (l >= 0.5) return LAND_Y;
  return LAND_Y - (LAND_Y - SEABED_Y) * Math.pow(1 - l * 2, 1.5);
}

/** Cephe Adası yüksekliği (dünya koordinatı). */
export function frontHeight(x, z) {
  const d = Math.hypot(x, z); if (d > FRONT_RADIUS * 1.35) return SEABED_Y;
  const a = Math.atan2(z, x);
  const R = FRONT_RADIUS * (0.88 + 0.07 * Math.sin(a * 3 + 1) + 0.05 * Math.sin(a * 5 + 2.3));
  const edge = smooth((R * 1.12 - d) / (R * 0.3)); // 0 deniz, 1 iç
  const n = fbm(x / 95 + 40, z / 95 + 40, 7, 4), ridge = fbm(x / 210 + 9, z / 210 + 3, 21, 3);
  const flat = smooth((d - 55) / 70); // ortası düz meydan
  const hill = Math.max(0, (n - 0.42) * 42 + (ridge - 0.45) * 38) * flat;
  return lerp(SEABED_Y, 3 + hill, edge);
}

/** Dünya yüksekliği. bySlot(slot) -> {x,z,cells} | undefined */
export function heightAt(x, z, bySlot) {
  if (x * x + z * z < (FRONT_RADIUS * 1.35) ** 2) return frontHeight(x, z);
  const s = slotAt(x, z); if (s < 0) return SEABED_Y;
  const n = bySlot(s); if (!n) return SEABED_Y;
  return islandHeight(n.cells, x - n.x, z - n.z);
}

// ---------- Cephe siperleri: belirlenimci, iki tarafta da çarpışma kutusu ----------
// type: crate | container | sandbag | ruin | rock | barrier | tower
const PROP_SIZE = { crate: [2, 2, 2], container: [2.5, 2.6, 6.1], sandbag: [4, 1.2, 1.2], ruin: [10, 5, 8], rock: [5, 3.4, 4.4], barrier: [3, 1.1, 0.7], tower: [4, 11, 4] };
export const PROP_TYPES = Object.keys(PROP_SIZE);
export const FRONT_PROPS = (() => {
  const rnd = mulberry32(90210), out = [];
  const put = (type, x, z, yaw) => {
    const [w, h, d] = PROP_SIZE[type]; const y = frontHeight(x, z); if (y < 1.5) return false;
    const r = Math.hypot(w, d) / 2; for (const p of out) if (Math.hypot(p.x - x, p.z - z) < r + p.r + 1.6) return false;
    out.push({ type, x, z, y, yaw, w, h, d, r }); return true;
  };
  for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2 + 0.3; put('tower', Math.cos(a) * 150, Math.sin(a) * 150, -a); }
  const want = { ruin: 16, container: 34, rock: 46, sandbag: 60, crate: 44, barrier: 40 };
  for (const [t, n] of Object.entries(want)) { let k = 0; for (let g = 0; g < n * 12 && k < n; g++) { const a = rnd() * Math.PI * 2, d = Math.sqrt(rnd()) * 275; if (put(t, Math.cos(a) * d, Math.sin(a) * d, rnd() * Math.PI * 2)) k++; } }
  return out;
})();
export const propBox = (p) => ({ x: p.x, y: p.y + p.h / 2 - 0.3, z: p.z, yaw: p.yaw, hx: p.w / 2, hy: p.h / 2 + 0.3, hz: p.d / 2 });
export const FRONT_BOXES = FRONT_PROPS.map(propBox);
/** Cephede rastgele doğma noktası [x,y,z] (siperlerin dışında, kıyıya yakın halka). */
export function frontSpawn(rnd = Math.random) {
  for (let i = 0; i < 40; i++) {
    const a = rnd() * Math.PI * 2, d = 150 + rnd() * 100, x = Math.cos(a) * d, z = Math.sin(a) * d, y = frontHeight(x, z);
    if (y > 1.8 && !FRONT_PROPS.some((p) => Math.hypot(p.x - x, p.z - z) < p.r + 2)) return [x, y, z];
  }
  return [0, frontHeight(0, 0), 30];
}

// ---------- Binalar ----------
/** Dönüş uygulanmış taban [w,d] */
export const footprintSize = (type, rot) => { const b = BUILDINGS[type]; return rot & 1 ? [b.d, b.w] : [b.w, b.d]; };
/** (cx,cz) tabanın en küçük köşe karesidir. */
export function footprintCells(type, cx, cz, rot) { const [w, d] = footprintSize(type, rot), o = []; for (let z = 0; z < d; z++) for (let x = 0; x < w; x++) o.push([cx + x, cz + z]); return o; }
/** Bina merkezi ve yaw'ı: {x,y,z,yaw} */
export function buildingPose(nation, b) {
  const [w, d] = footprintSize(b.type, b.rot);
  return { x: nation.x - ISLAND_SPAN / 2 + (b.cx + w / 2) * CELL, y: LAND_Y, z: nation.z - ISLAND_SPAN / 2 + (b.cz + d / 2) * CELL, yaw: b.rot * Math.PI / 2 };
}
// Hava üssü yerleşimi (yerel, yaw 0, ön -Z): pist merkezi x=-12, genişlik 30, uzunluk 236. Hangarlar x=+19.
export const AIRBASE = { runwayX: -12, runwayW: 30, runwayL: 236, spawnZ: 104 };
const SOLID = {
  airbase: [{ x: 19, z: 55, w: 20, d: 44, h: 10 }, { x: 19, z: 5, w: 20, d: 44, h: 10 }, { x: 21, z: -45, w: 9, d: 9, h: 20 }],
  helipad: [], // üstüne inilebilir
  oil: [{ x: 0, z: 0, w: 11, d: 11, h: 11 }], radar: [{ x: 0, z: 0, w: 9, d: 9, h: 13 }],
  flak: [{ x: 0, z: 0, w: 8, d: 8, h: 4 }], sam: [{ x: 0, z: 0, w: 10, d: 10, h: 5 }], coastgun: [{ x: 0, z: 0, w: 11, d: 11, h: 5 }], bunker: [{ x: 0, z: 0, w: 11, d: 11, h: 4 }],
};
/** Binanın yerel katı kutuları (yaw 0). */
export const buildingSolids = (type) => SOLID[type] || (() => { const b = BUILDINGS[type]; return [{ x: 0, z: 0, w: b.w * CELL - 6, d: b.d * CELL - 6, h: b.h }]; })();
/** Dünya uzayında katı kutular; mermi ve yürüme çarpışması için. */
export function buildingBoxes(nation, b) {
  const p = buildingPose(nation, b), c = Math.cos(p.yaw), s = Math.sin(p.yaw);
  return buildingSolids(b.type).map((o) => ({ x: p.x + c * o.x + s * o.z, y: p.y + o.h / 2, z: p.z - s * o.x + c * o.z, yaw: p.yaw, hx: o.w / 2, hy: o.h / 2, hz: o.d / 2 }));
}

export const hqOf = (nation) => nation.buildings.find((b) => b.type === 'hq');
export const hqLevel = (nation) => hqOf(nation)?.level || 1;
/** Kare -> bina haritası */
export function occupancy(nation) { const m = new Map(); for (const b of nation.buildings) for (const [x, z] of footprintCells(b.type, b.cx, b.cz, b.rot)) m.set(cellIdx(x, z), b); return m; }

/** İnşaat denetimi (para hariç). @returns {{ok:boolean, err?:string}} */
export function canPlace(nation, type, cx, cz, rot) {
  const def = BUILDINGS[type]; if (!def || type === 'hq') return { ok: false, err: 'Bu bina kurulamaz' };
  if (![0, 1, 2, 3].includes(rot) || !Number.isInteger(cx) || !Number.isInteger(cz)) return { ok: false, err: 'Geçersiz konum' };
  if (hqLevel(nation) < def.hq) return { ok: false, err: `Karargâh seviye ${def.hq} gerekli` };
  if (nation.buildings.filter((b) => b.type === type).length >= def.max) return { ok: false, err: 'Bu binadan daha fazla kurulamaz' };
  return fits(nation, type, cx, cz, rot);
}
/** Yalnız yer denetimi: kara, boşluk, kıyı */
function fits(nation, type, cx, cz, rot) {
  const def = BUILDINGS[type], occ = occupancy(nation), cells = footprintCells(type, cx, cz, rot);
  for (const [x, z] of cells) {
    if (!inGrid(x, z) || !nation.cells[cellIdx(x, z)]) return { ok: false, err: 'Zemin kara olmalı: önce denizi doldur' };
    if (occ.has(cellIdx(x, z))) return { ok: false, err: 'Burada başka bina var' };
  }
  if (def.coastal) {
    const own = new Set(cells.map(([x, z]) => cellIdx(x, z)));
    if (!cells.some(([x, z]) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => { const X = x + a, Z = z + b; return !own.has(cellIdx(X, Z)) && (!inGrid(X, Z) || !nation.cells[cellIdx(X, Z)]); }))) return { ok: false, err: 'Kıyıya kurulmalı' };
  }
  return { ok: true };
}
/** Kurulu bina yeni yere taşınabilir mi (durum hariç); kendi eski yeriyle çakışabilir. */
export function canMove(nation, b, cx, cz, rot) {
  if (![0, 1, 2, 3].includes(rot) || !Number.isInteger(cx) || !Number.isInteger(cz)) return { ok: false, err: 'Geçersiz konum' }; if (b.cx === cx && b.cz === cz && b.rot === rot) return { ok: false, err: 'Bina zaten burada' };
  return fits({ ...nation, buildings: nation.buildings.filter((o) => o.id !== b.id) }, b.type, cx, cz, rot);
}
/** Doldurulabilir mi: ızgara içi, deniz, sırada değil, karaya (ya da sıradakine / extra'ya) komşu. extra: Set<idx> */
export function canFill(nation, idx, extra) {
  const cx = idx % GRID, cz = (idx / GRID) | 0;
  if (!Number.isInteger(idx) || idx < 0 || idx >= GRID * GRID || nation.cells[idx]) return false;
  const q = nation.fillQueue || []; if (q.some((f) => f.idx === idx)) return false;
  return [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => { const x = cx + a, z = cz + b; if (!inGrid(x, z)) return false; const i = cellIdx(x, z); return nation.cells[i] || extra?.has(i) || q.some((f) => f.idx === i); });
}

/** Karaya, sıradakilere, base'e ve birbirine zincirle bağlanan kareler, doldurma sırasıyla (genişlik öncelikli; bütün ada için de hızlı) */
export function fillOrder(nation, list, base = []) {
  const near = new Set(base), want = new Set(list), out = []; for (const f of nation.fillQueue || []) { near.add(f.idx); want.delete(f.idx); } for (const i of near) want.delete(i);
  const next = (i) => { const x = i % GRID, z = (i / GRID) | 0; return [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([a, b]) => inGrid(x + a, z + b)).map(([a, b]) => cellIdx(x + a, z + b)); };
  for (const i of want) if (!Number.isInteger(i) || i < 0 || i >= GRID * GRID || nation.cells[i]) want.delete(i); let ring = [...want].filter((i) => next(i).some((k) => nation.cells[k] || near.has(k)));
  while (ring.length) { const more = []; for (const i of ring) if (want.delete(i)) { out.push(i); for (const k of next(i)) if (want.has(k)) more.push(k); } ring = more; } return out;
}

/** Önü en uzun süre açık (kara ve binasız) yön; eşitlikte prefer'e yakın olan. */
function clearestYaw(nation, occ, x, z, prefer) {
  let best = prefer, bs = -1;
  for (let k = 0; k < 8; k++) {
    const yaw = prefer + k * Math.PI / 4, f = yawDir(yaw); let d = 0;
    for (; d < 200; d += 5) { const [cx, cz] = worldToCell(nation, x + f[0] * (d + 5), z + f[2] * (d + 5)), i = cellIdx(cx, cz); if (!inGrid(cx, cz) || !nation.cells[i] || occ.has(i)) break; }
    if (d > bs) { bs = d; best = yaw; }
  }
  return best;
}

/** Aracın bina yanında doğacağı yer: {x,y,z,yaw} | null */
export function unitSpawn(nation, building, unitType) {
  const p = buildingPose(nation, building), cls = UNITS[unitType].cls, c = Math.cos(p.yaw), s = Math.sin(p.yaw);
  if (building.type === 'airbase') { const lx = AIRBASE.runwayX, lz = AIRBASE.spawnZ; return { x: p.x + c * lx + s * lz, y: LAND_Y, z: p.z - s * lx + c * lz, yaw: p.yaw }; }
  if (building.type === 'helipad') return { x: p.x, y: LAND_Y + 1, z: p.z, yaw: p.yaw };
  const occ = occupancy(nation), f = yawDir(p.yaw); let best = null, bd = Infinity;
  if (cls === 'sea') { // en yakın derin su; ada dışına bakar
    const need = unitType === 'destroyer' ? 4 : 2; // kıyıdan kare uzaklığı
    for (let cz = -5; cz < GRID + 5; cz++) for (let cx = -5; cx < GRID + 5; cx++) {
      let ok = true; for (let z = -need; z <= need && ok; z++) for (let x = -need; x <= need; x++) if (cellVal(nation.cells, cx + x, cz + z)) { ok = false; break; }
      if (!ok) continue; const [x, z] = cellCenter(nation, cx, cz), d = Math.hypot(x - p.x, z - p.z); if (d < bd) { bd = d; best = [x, z]; }
    }
    if (!best) return null; const dx = best[0] - nation.x, dz = best[1] - nation.z; return { x: best[0], y: 0, z: best[1], yaw: Math.atan2(-dx, -dz) };
  }
  for (let cz = 0; cz < GRID; cz++) for (let cx = 0; cx < GRID; cx++) {
    const i = cellIdx(cx, cz); if (!nation.cells[i] || occ.has(i)) continue;
    const [x, z] = cellCenter(nation, cx, cz), d = Math.hypot(x - (p.x + f[0] * CELL * 1.5), z - (p.z + f[2] * CELL * 1.5)); if (d < bd) { bd = d; best = [x, z]; }
  }
  if (best) return { x: best[0], y: LAND_Y, z: best[1], yaw: cls === 'land' ? clearestYaw(nation, occ, best[0], best[1], p.yaw) : p.yaw };
  return { x: p.x + f[0] * (BUILDINGS[building.type].d * CELL / 2 + 1), y: LAND_Y, z: p.z + f[2] * (BUILDINGS[building.type].d * CELL / 2 + 1), yaw: p.yaw };
}
/** Oyuncunun kendi adasında doğma noktası */
export function homeSpawn(nation) { const s = unitSpawn(nation, hqOf(nation), 'rifleman'); return [s.x, s.y, s.z, s.yaw]; }

/** Günün saati 0..24 (time: epoch sn) */
// Gece kısadır: günün %78'i 05:30-19:00, %22'si gece.
export const hourOf = (time) => { const p = (time / DAY_LENGTH) % 1; return p < 0.78 ? 5.5 + p / 0.78 * 13.5 : (19 + (p - 0.78) / 0.22 * 10.5) % 24; };
export { clamp, hash2 };
