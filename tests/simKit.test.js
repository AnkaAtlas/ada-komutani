// Benzetim testlerinin ortak kurulumu (kendisi test içermez).
import { createWorld, relKey } from '../server/world.js';
import { slotPos, starterCells, FRONT_PROPS } from '../shared/terrain.js';
import { GRID } from '../shared/config.js';
import { buildingMaxHp } from '../server/world.js';
import * as sim from '../server/sim/core.js';
import { addEnt, simOf } from '../server/sim/state.js';

export const DT = 0.05;
export function mkWorld() { const w = createWorld(); w.time = 100000; w.log = []; w.out = { all: (m) => w.log.push(m), to: (id, m) => w.log.push(m), near: (x, z, r, m) => w.log.push(m), news: (text) => w.log.push({ t: 'news', text }), nation() {}, me() {} }; return w; }
let bid = 1;
export function bld(type, cx, cz, rot = 0, level = 1) { const hp = buildingMaxHp(type, level); return { id: bid++, type, cx, cz, rot, level, hp, maxHp: hp, doneAt: 0 }; }
/** full: ada genişçe doldurulmuş ve bütün üretim binaları kurulu */
export function mkNation(w, id, slot, { isAI = false, full = false, units = {}, score = 0, extra = [] } = {}) {
  const [x, z] = slotPos(slot), cells = starterCells(slot + 1); if (full) for (let j = 6; j < 26; j++) for (let i = 6; i < 26; i++) cells[j * GRID + i] = 1;
  const n = { id, name: 'Devlet' + id, color: '#fff', emblem: 0, isAI, personality: isAI ? 'savasci' : null, accountId: isAI ? null : id, slot, x, z, money: 0, score, reputation: 50, cells, fillQueue: [], buildings: [bld('hq', 15, 15)], units: { ...units }, research: { land: 0, sea: 0, air: 0 }, weapons: ['rifle', 'rpg', 'manpads', 'sniper'], stocks: {}, bonds: [], shieldUntil: 0, power: { prod: 10, use: 5, ratio: 1 }, income: 60, intel: {}, stats: { kills: 0, deaths: 0, wins: 0, losses: 0 } };
  if (full) n.buildings.push(bld('barracks', 12, 12), bld('warfactory', 18, 12), bld('port', 6, 18), bld('helipad', 18, 18), bld('airbase', 22, 8), bld('oil', 12, 20)); n.buildings.push(...extra);
  w.nations.set(id, n); w.slots.set(slot, id); return n;
}
export function mkSession(w, n) { const s = { accountId: n.accountId, nationId: n.id, name: 'P' + n.id, entId: 0, vehId: 0, respawnAt: 0, lastHurt: 0, msgs: [], send(m) { if (s.msgs.length < 20000) s.msgs.push(m); } }; w.sessions.set(n.accountId, s); return s; }
export const join = (w, n) => { const s = mkSession(w, n); sim.joinPlayer(w, s); return s; };
export const rel = (w, a, b, status) => w.relations.set(relKey(a.id, b.id), { status, since: 0, warAt: 0, by: a.id, offer: null });
export function run(w, sec, each) { for (let i = 0, k = Math.round(sec / DT); i < k; i++) { w.time += DT; w.tick++; if (each) each(i); sim.stepSim(w, DT); } }
/** Cephe dalgalarını, ikmali kapatır: tekil testler temiz kalsın */
export function quiet(w) { const S = simOf(w); S.front = { squads: [], nextWave: 1e18, nextVeh: 1e18, kills: 0, pool: [0], poolAt: 1e18 }; S.supplyAt = 1e18; return S; }
export const dummy = (w, type, n, x, y, z, yaw = 0, o = {}) => addEnt(w, type, n?.id ?? n ?? 0, x, y, z, yaw, { role: 'dummy', ...o });
export const moveMsg = (e, p, v = [0, 0, 0], o = {}) => ({ t: 'move', id: e.id, p, q: [e.qx, e.qy, e.qz, e.qw], v, ay: e.ay, ap: 0, th: 0, f: 0, ...o });
export const last = (s, t) => s.msgs.findLast((m) => m.t === t);
export const count = (n, w, type) => (n.units[type] || 0) + [...w.ents.values()].filter((e) => e.type === type && e.owner === n.id && e.role !== 'garrison').length;
export { sim, simOf, FRONT_PROPS };
