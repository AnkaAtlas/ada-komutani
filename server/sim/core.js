// Benzetimin giriş noktası (rules.js'e bağlı değil; bağımlılık deps.js üzerinden).
import { simOf, addEnt, removeEnt } from './state.js';
import { gridMove, HIST } from './state.js';
import { stepPlayers, playerOf, deploy, spawnVehicle, storeVehicle, enter, exitVehicle, toStock, leavePlayer, watch, movePlayerHome, sail } from './players.js';
import { stepProjectiles } from './projectiles.js';
import { stepGuided } from './missiles.js';
import { stepDefense, stepContacts, stepPlayerLocks } from './defense.js';
import { stepFront, stepSupply } from './front.js';
import { stepArmy, sendFront, recallFront, returnArmies } from './army.js';
import { stepGarrison } from './garrison.js';
import { stepRaids, startRaid, startAid, pullBack, recallRaid, returnRaids, cancelRaids } from './raids.js';
import { isEliminatedAI } from '../world.js';
import { stepLocks } from './ai.js';
import { markMoved } from './snapshot.js';

export function stepSim(world, dt) {
  if (!(dt > 0)) return; dt = Math.min(dt, 0.2); const S = simOf(world); S.tick++;
  stepPlayers(world, dt);
  if (S.tick % 8 === 0) { S.aimers.clear(); for (const u of S.units) { const t = u.ai && u.cls === 'soldier' && u.ai.t; if (t) S.aimers.set(t.id, (S.aimers.get(t.id) || 0) + 1); } }
  stepFront(world, dt); stepArmy(world, dt); stepSupply(world, dt); stepDefense(world, dt); stepGarrison(world, dt); stepRaids(world, dt);
  // Konum geçmişi: mermiler hedef çerçevesinde ve gecikme telafili süpürülür
  const hi = S.hi = (S.hi + 1) % HIST, k = hi * 3; for (const e of S.units) { const h = e.hist; h[k] = e.x; h[k + 1] = e.y; h[k + 2] = e.z; }
  stepProjectiles(world, dt); stepGuided(world, dt); stepPlayerLocks(world); stepLocks(world); stepContacts(world); markMoved(world);
}
const err = (e) => ({ ok: false, err: e });
export function simAct(world, nation, a, args, session) {
  if (!nation) return err('Devlet yok'); args = args || {}; if (a === 'raid') return startRaid(world, nation, args); if (a === 'aid') return startAid(world, nation, args); if (a === 'pullBack') return pullBack(world, nation, args); if (a === 'recallRaid') return recallRaid(world, nation, args.id); if (a === 'frontSend') return sendFront(world, nation, args.count); if (a === 'frontRecall') return recallFront(world, nation);
  const p = playerOf(world, session); if (!p) return err('Oyunda değilsin');
  switch (a) { case 'spawnVehicle': return spawnVehicle(world, nation, p, args.type); case 'storeVehicle': return storeVehicle(world, nation, p); case 'enter': return enter(world, p, args.id); case 'exit': return exitVehicle(world, p); case 'deploy': return deploy(world, p, args.where, args.to); case 'watch': return watch(world, p, args); case 'sail': return sail(world, nation, p, args.to); default: return err('Bilinmeyen işlem'); }
}
/** Ada el değiştiriyor: devletin baskınları döner (elenen AI ise iptal edilir), garnizonu ve birlikleri kalkar, önbellekler silinir */
export function islandLost(world, id) {
  const S = simOf(world), n = world.nations.get(id), dropAI = !n || n.isAI || (n.eliminated && !n.owner) || (!n.owner && isEliminatedAI(world, id));
  if (dropAI) cancelRaids(world, id); else returnRaids(world, id);
  const g = S.garrisons.get(id); if (g) { for (const e of g.m) removeEnt(world, e); S.garrisons.delete(id); }
  if (dropAI) {
    for (const u of S.units.slice()) if (u.nationId === id && !u.pid) removeEnt(world, u);
    for (const m of S.guided.slice()) if (m.nationId === id || m.src?.nationId === id) removeEnt(world, m);
    if (S.front?.squads) for (let i = S.front.squads.length - 1; i >= 0; i--) if (S.front.squads[i].nationId === id) S.front.squads.splice(i, 1);
  }
  if (S.front) S.front.poolAt = 0; S.turrets.delete(id); S.nat.delete(id); S.threats.delete(id);
}
/** Adasını kaybeden oyuncuyu yeni adasına taşır */
export function relocate(world, n) { const S = simOf(world); S.nat.delete(n.id); const p = S.players.get(n.accountId); if (p) movePlayerHome(world, p); }
/** Sunucu kapanırken çağrılmalı: araçlar ve baskındaki birlikler stoğa döner. */
export function shutdownSim(world) { const S = simOf(world); for (const p of [...S.players.values()]) leavePlayer(world, p.session); returnRaids(world, 0); returnArmies(world, 0); for (const u of S.units.slice()) if (u.role === 'parked') toStock(world, u); }
export { joinPlayer, leavePlayer, handleMove, handleFire, handleReload, handleWeapon, handleFlare } from './players.js';
export { buildSnapshot } from './snapshot.js';
export { damageBuilding } from './damage.js';
export { simOf, addEnt, removeEnt, gridMove };
