// Benzetim durumu, varlık yaşam döngüsü, uzamsal ızgara ve yayın yardımcıları.
import { UNITS, WEAPONS, FLARES, researchMul } from '../../shared/config.js';
import { F, WEAPON_INDEX } from '../../shared/protocol.js';
import { rootOf } from '../world.js';

export const HIST = 8; // konum geçmişi (tik)
const CELLSZ = 128;
const gkey = (ix, iz) => (ix + 1024) * 2048 + iz + 1024;

export function simOf(world) {
  return world.simState || (world.simState = {
    tick: 0, hi: 0, shotId: 1, raidId: 1, squadId: 1,
    /** asker + araçlar */ units: [], /** missile/torpedo/bomb */ guided: [], crates: [],
    grid: new Map(), proj: [], pool: [], players: new Map(), // hesap id -> oyuncu benzetim kaydı
    obs: [], q: [], q2: [], q3: [], q4: [], aimers: new Map(), nat: new Map(), threats: new Map(), turrets: new Map(),
    garrisons: new Map(), raids: [], front: null, supplyAt: 0, raidsSentAt: 0,
  });
}

// ---------- Küçük matematik (tahsissiz) ----------
export const V = { x: 0, y: 0, z: 0 };
export function rot(q, a, b, c, o = V) {
  const x = q.qx, y = q.qy, z = q.qz, w = q.qw, tx = 2 * (y * c - z * b), ty = 2 * (z * a - x * c), tz = 2 * (x * b - y * a);
  o.x = a + w * tx + y * tz - z * ty; o.y = b + w * ty + z * tx - x * tz; o.z = c + w * tz + x * ty - y * tx; return o;
}
export function rotInv(q, a, b, c, o = V) {
  const x = -q.qx, y = -q.qy, z = -q.qz, w = q.qw, tx = 2 * (y * c - z * b), ty = 2 * (z * a - x * c), tz = 2 * (x * b - y * a);
  o.x = a + w * tx + y * tz - z * ty; o.y = b + w * ty + z * tx - x * tz; o.z = c + w * tz + x * ty - y * tx; return o;
}
/** YXZ sırası (three ile aynı): yaw, pitch (+ burun yukarı), roll (+ sola yatış) */
export function setYPR(e, yaw, pitch, roll) {
  const c1 = Math.cos(pitch / 2), s1 = Math.sin(pitch / 2), c2 = Math.cos(yaw / 2), s2 = Math.sin(yaw / 2), c3 = Math.cos(roll / 2), s3 = Math.sin(roll / 2);
  e.qx = s1 * c2 * c3 + c1 * s2 * s3; e.qy = c1 * s2 * c3 - s1 * c2 * s3; e.qz = c1 * c2 * s3 - s1 * s2 * c3; e.qw = c1 * c2 * c3 + s1 * s2 * s3;
}
const YV = { x: 0, y: 0, z: 0 };
export const yawOf = (e) => { rot(e, 0, 0, -1, YV); return Math.atan2(-YV.x, -YV.z); };
export const gauss = () => (Math.random() + Math.random() + Math.random() + Math.random() - 2) * 1.73; // ~N(0,1)
export const rnd = (a, b) => a + Math.random() * (b - a);
export const pick = (l) => l[(Math.random() * l.length) | 0];

// ---------- Izgara ----------
function gridRemove(S, e) { const l = S.grid.get(e.gk); if (!l) return; const i = l.indexOf(e); if (i >= 0) { l[i] = l[l.length - 1]; l.pop(); } if (!l.length) S.grid.delete(e.gk); e.gk = -1; }
export function gridMove(S, e) {
  const k = gkey(Math.floor(e.x / CELLSZ), Math.floor(e.z / CELLSZ)); if (k === e.gk) return;
  if (e.gk !== -1) gridRemove(S, e);
  let l = S.grid.get(k); if (!l) S.grid.set(k, l = []); l.push(e); e.gk = k;
}
/** Eksen hizalı alandaki birlikleri out dizisine yazar (kaba; uzaklık denetimi çağıranda). */
export function queryBox(S, x0, z0, x1, z1, out) {
  out.length = 0; const a = Math.floor(x0 / CELLSZ), b = Math.floor(x1 / CELLSZ), c = Math.floor(z0 / CELLSZ), d = Math.floor(z1 / CELLSZ);
  if ((b - a + 1) * (d - c + 1) > S.units.length) { for (const e of S.units) if (e.x >= x0 && e.x <= x1 && e.z >= z0 && e.z <= z1) out.push(e); return out; }
  for (let i = a; i <= b; i++) for (let j = c; j <= d; j++) { const l = S.grid.get(gkey(i, j)); if (l) for (let k = 0; k < l.length; k++) out.push(l[k]); }
  return out;
}
export const queryUnits = (S, x, z, r, out) => queryBox(S, x - r, z - r, x + r, z + r, out);

// ---------- Varlıklar ----------
const listOf = (S, e) => (e.kind === 'unit' ? S.units : e.kind === 'crate' ? S.crates : S.guided);
/** type: UNITS anahtarı | player | missile | torpedo | bomb | crate */
export function addEnt(world, type, nationId, x, y, z, yaw = 0, o = null) {
  const S = simOf(world), def = UNITS[type === 'player' ? 'rifleman' : type] || null, n = rootOf(world, world.nations.get(nationId));
  const maxHp = def ? Math.round(def.hp * researchMul(n?.research?.[def.branch])) : 1;
  const e = {
    id: world.nextEnt++, type, nationId, pid: 0, x, y, z, qx: 0, qy: Math.sin(yaw / 2), qz: 0, qw: Math.cos(yaw / 2), vx: 0, vy: 0, vz: 0,
    hp: maxHp, maxHp, flags: 0, ay: 0, ap: 0, th: 0, sub: 0, driver: 0, ai: null, ammo: null, cd: {},
    // yalnız benzetime ait alanlar
    kind: def ? 'unit' : type === 'crate' ? 'crate' : 'guided', cls: def ? def.cls : '', armor: def ? def.armor : '', def,
    hw: def ? def.size[0] / 2 : 0.3, hh: def ? def.size[1] / 2 : 0.3, hl: def ? def.size[2] / 2 : 0.5, rad: def ? Math.hypot(def.size[0], def.size[1], def.size[2]) / 2 : 1,
    gk: -1, li: 0, hist: null, born: world.time, protUntil: 0, hurtAt: -1e9, hurtBy: 0, log: null, fireAt: -1e9, stirAt: world.time, sig: 0,
    role: '', ref: null, owner: nationId, parkedAt: world.time, flares: 0, flareSeq: 0, flareAt: -1e9, flareCd: 0, removed: false, tr: 0,
  };
  if (o) Object.assign(e, o);
  if (def) {
    if (def.cls === 'soldier') { e.ay = yaw; e.sub = WEAPON_INDEX.rifle; }
    else { e.ammo = {}; for (const w of def.weapons) e.ammo[w] = WEAPONS[w].ammo; if (def.branch === 'air') e.flares = FLARES.count; }
    e.hist = new Float64Array(HIST * 3); fillHist(e); gridMove(S, e);
  }
  const l = listOf(S, e); e.li = l.length; l.push(e); world.ents.set(e.id, e); return e;
}
export function fillHist(e) { const h = e.hist; if (h) for (let i = 0; i < h.length; i += 3) { h[i] = e.x; h[i + 1] = e.y; h[i + 2] = e.z; } }
export function removeEnt(world, e) {
  if (!e || e.removed) return; const S = simOf(world); e.removed = true; if (e.gk !== -1) gridRemove(S, e);
  const l = listOf(S, e), last = l.pop(); if (last !== e) { l[e.li] = last; last.li = e.li; }
  world.ents.delete(e.id);
}
/** Işınlama: geçmiş de temizlenir ki süpürme eski konumla karışmasın. */
export function placeEnt(world, e, x, y, z, yaw) {
  e.x = x; e.y = y; e.z = z; e.vx = e.vy = e.vz = 0; if (yaw !== undefined) { e.qx = e.qz = 0; e.qy = Math.sin(yaw / 2); e.qw = Math.cos(yaw / 2); if (e.cls === 'soldier') e.ay = yaw; }
  fillHist(e); gridMove(simOf(world), e);
}
export const setFlag = (e, f, on) => { if (on) e.flags |= f; else e.flags &= ~f; };
export function stock(world, n, type, d) { if (!n) return; n.units[type] = Math.max(0, (n.units[type] || 0) + d); world.dirty.add(n.id); world.out.me(n); }
export const branchMul = (world, nationId, branch) => researchMul(rootOf(world, world.nations.get(nationId))?.research?.[branch]);

// ---------- Yayın ----------
export function seenBy(S, x, z, r) { const l = S.obs, r2 = r * r; for (let i = 0; i < l.length; i++) { const dx = l[i].x - x, dz = l[i].z - z; if (dx * dx + dz * dz < r2) return true; } return false; }
const c2 = (v) => Math.round(v * 100) / 100, c4 = (v) => Math.round(v * 1e4) / 1e4;
export function emitHit(world, x, y, z, k, w) { if (seenBy(simOf(world), x, z, 600)) world.out.near(x, z, 600, { t: 'hit', p: [c2(x), c2(y), c2(z)], k, w }); }
export function emitBoom(world, x, y, z, r, k) { const R = 1500 + r * 60; if (seenBy(simOf(world), x, z, R)) world.out.near(x, z, R, { t: 'boom', p: [c2(x), c2(y), c2(z)], r, k }); }
/** v: toplam hız vektörü (taşıyıcı dahil) */
export function emitShot(world, w, by, n, x, y, z, vx, vy, vz) {
  const S = simOf(world), def = WEAPONS[w], R = def.kind === 'bullet' ? (def.rpm > 1000 ? 1800 : w === 'rifle' ? 700 : 1100) : 2600;
  if (!seenBy(S, x, z, R)) return; const v = Math.hypot(vx, vy, vz) || 1;
  world.out.near(x, z, R, { t: 'shot', id: S.shotId++, w, by, n, o: [c2(x), c2(y), c2(z)], d: [c4(vx / v), c4(vy / v), c4(vz / v)], v: c2(v) });
}
export function sendCorrect(P, e) { P.session.send({ t: 'correct', id: e.id, p: [c2(e.x), c2(e.y), c2(e.z)], q: [c4(e.qx), c4(e.qy), c4(e.qz), c4(e.qw)], v: [c2(e.vx), c2(e.vy), c2(e.vz)] }); }
export { F };
