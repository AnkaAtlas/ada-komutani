// Benzetim modülü: core + gerçek kurallar. rules.js ile döngü yalnız işlev içinde kullanılarak çözülür.
import { addMoney, addScore, buildingDestroyed } from '../rules.js';
import { progress } from '../missions.js';
import { setDeps } from './deps.js';
setDeps({ event: (...a) => progress(...a), addMoney: (...a) => addMoney(...a), addScore: (...a) => addScore(...a), buildingDestroyed: (...a) => buildingDestroyed(...a) });
export { stepSim, simAct, joinPlayer, leavePlayer, handleMove, handleFire, handleReload, handleWeapon, handleFlare, buildSnapshot, damageBuilding, shutdownSim, islandLost, relocate } from './core.js';
