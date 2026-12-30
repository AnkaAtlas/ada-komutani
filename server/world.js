// Sunucunun ortak durumu. Kurallar (rules), benzetim (sim) ve AI bu nesneyi paylaşır.
import { hqLevel, inFrontZone, inTerritory, slotAt } from '../shared/terrain.js';
import { BUILDINGS, buildingLevelMul } from '../shared/config.js';

/**
 * @typedef {{id:number,type:string,cx:number,cz:number,rot:number,level:number,hp:number,maxHp:number,doneAt:number}} Building doneAt<=time ise çalışır
 * @typedef {Object} Nation
 * @property {number} id @property {string} name @property {string} color @property {number} emblem 0..11
 * @property {boolean} isAI @property {string|null} personality @property {number|null} accountId
 * @property {number} [owner] fethedilmiş ada ise sahibi olan devletin id'si; parası, birliği ve ilişkisi yoktur, hepsi sahibinindir
 * @property {number} slot @property {number} x @property {number} z ada merkezi
 * @property {number} money @property {number} score @property {number} reputation 0..100
 * @property {Uint8Array} cells @property {{idx:number,at:number}[]} fillQueue at: bitiş zamanı
 * @property {Building[]} buildings @property {Object<string,number>} units stoktaki birlikler
 * @property {{land:number,sea:number,air:number}} research @property {string[]} weapons
 * @property {Object<string,{qty:number,cost:number}>} stocks @property {{id:number,kind:string,amount:number,at:number}[]} bonds
 * @property {number} shieldUntil @property {{prod:number,use:number,ratio:number}} power @property {number} income $/dk
 * @property {Object<number,number>} intel hedef devlet id -> bitiş zamanı @property {Object} stats {kills,deaths,wins,losses}
 * @typedef {Object} Ent @property {number} id @property {string} type @property {number} nationId @property {number} pid hesap id (oyuncu) ya da 0
 * konum x,y,z ; q qx..qw ; hız vx,vy,vz ; hp,maxHp,flags,ay,ap,th,sub ; driver: hesap id|0 ; ai: nesne|null ; ammo:{silah:adet} ; cd:{silah:zaman}
 * @typedef {Object} Session @property {number} accountId @property {number} nationId @property {string} name
 * @property {(msg:object)=>void} send @property {number} entId yürüyen asker varlığı (0: ölü/araçta) @property {number} vehId binilen araç (0: yok)
 * @property {number} respawnAt @property {number} lastHurt
 */

export function createWorld() {
  return {
    time: Date.now() / 1000, tick: 0,
    /** @type {Map<number,Nation>} */ nations: new Map(),
    /** @type {Map<number,number>} */ slots: new Map(), // slot -> nation id
    /** @type {Map<number,Ent>} */ ents: new Map(), nextEnt: 1,
    /** @type {Map<number,Session>} */ sessions: new Map(),
    /** "a:b" (a<b) -> {status:'peace'|'enemy'|'ally'|'war', since, warAt, by, offer:{type:'ally'|'peace', from, at}|null} */
    relations: new Map(),
    market: { prices: {}, history: {} },
    weather: { type: 'clear', wind: [3, 1], until: 0 }, // clear | cloudy | rain | storm
    dirty: new Set(), // kaydedilecek devlet id'leri
    dirtyRel: false,
    // Aşağıdakileri server/net.js doldurur; testlerde boş kalabilir.
    out: { all() {}, to() {}, near() {}, news() {}, nation() {}, me() {} },
    // out.all(msg) ; out.to(accountId,msg) ; out.near(x,z,r,msg) ; out.news(text, kind, nationIds)
    // out.nation(nation) -> herkese açık ayrıntıyı (kare+bina) yeniden yayınla (birleştirilir)
    // out.me(nation) -> sahibine özel durumu yolla (birleştirilir)
  };
}

export const relKey = (a, b) => (a < b ? a + ':' + b : b + ':' + a);
/** Fethedilmiş adada sahibi, değilse kendisi */
export const rootOf = (world, n) => (n?.owner ? world.nations.get(n.owner) || n : n);
export const rootId = (world, id) => world.nations.get(id)?.owner || id;
/** Devletin bütün adaları; ana ada başta */
export const islandsOf = (world, n) => { const o = [n]; for (const c of world.nations.values()) if (c.owner === n.id) o.push(c); return o; };
const rawRel = (world, a, b) => world.relations.get(relKey(a, b)) || { status: 'peace', since: 0, warAt: 0, by: 0, offer: null };
export const relation = (world, a, b) => rawRel(world, rootId(world, a), rootId(world, b));
export const relStatus = (world, a, b) => { a = rootId(world, a); b = rootId(world, b); return a === b ? 'self' : rawRel(world, a, b).status; };
/** Savaş ilan edilmiş VE hazırlık süresi dolmuş */
export const atWar = (world, a, b) => { a = rootId(world, a); b = rootId(world, b); if (a === b) return false; const r = relation(world, a, b); return r.status === 'war' && world.time >= r.warAt; };
export const nationAtSlot = (world, slot) => world.nations.get(world.slots.get(slot));
export const nationAt = (world, x, z) => { const s = slotAt(x, z); const n = s < 0 ? null : nationAtSlot(world, s); return n && inTerritory(n, x, z) ? n : null; };
export const isOnline = (world, n0) => { const nation = rootOf(world, n0); return nation.isAI || (nation.accountId != null && world.sessions.has(nation.accountId)); };
export const isShielded = (world, nation) => nation.shieldUntil > world.time || (!!nation.owner && rootOf(world, nation).shieldUntil > world.time) || !isOnline(world, nation);

/** Hasar izni. Binalar yalnız etkin savaşta ve kalkansızken; birlikler cephede müttefik olmayan herkese, dışarıda düşman/savaşa ve müttefikin adasında onun düşmanına açık. */
export function canDamage(world, from, to, x, z, isBuilding = false) {
  if (from === to) return false;
  const st = relStatus(world, from, to); if (st === 'self') return false;
  if (isBuilding) { const n = world.nations.get(to); return atWar(world, from, to) && !!n && !isShielded(world, n); }
  if (inFrontZone(x, z)) return st !== 'ally';
  if (st === 'enemy' || atWar(world, from, to)) return true; if (st !== 'peace') return false;
  // Müttefikin adasında onun düşmanına karşı çatışılabilir (iki yönlü); binalar bunun dışında
  const h = nationAt(world, x, z); return !!h && ((relStatus(world, from, h.id) === 'ally' && foeOf(world, to, h.id)) || (relStatus(world, to, h.id) === 'ally' && foeOf(world, from, h.id)));
}
const foeOf = (world, a, b) => relStatus(world, a, b) === 'enemy' || atWar(world, a, b);
export const isActive = (world, b) => b.doneAt <= world.time && b.hp > 0;
export const activeBuilding = (world, nation, type) => nation.buildings.find((b) => b.type === type && isActive(world, b));
export const buildingMaxHp = (type, level) => Math.round(BUILDINGS[type].hp * buildingLevelMul(level));
/** İnsan oyuncunun (x,z) çevresinde olup olmadığı: ayrıntılı benzetim yalnız burada gerekir. */
export function observed(world, x, z, r = 2200) {
  for (const s of world.sessions.values()) { const e = world.ents.get(s.vehId || s.entId); if (e && (e.x - x) ** 2 + (e.z - z) ** 2 < r * r) return true; }
  return false;
}
export { hqLevel };
