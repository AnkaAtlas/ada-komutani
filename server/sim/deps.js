// Kural katmanına (rules.js) bağımlılıklar. sim.js gerçeklerini bağlar; testler kendi sürümünü verebilir.
import { buildingMaxHp } from '../world.js';
export const deps = {
  addMoney(world, n, a) { n.money += a; },
  addScore(world, n, a) { n.score += a; },
  /** Görev ilerlemesi: kill | vehicle | front | crate | raze */ event() {},
  buildingDestroyed(world, n, b) {
    if (b.type === 'hq') { b.hp = Math.round(buildingMaxHp('hq', b.level) / 2); n.shieldUntil = world.time + 600; } else n.buildings = n.buildings.filter((o) => o !== b);
  },
};
export const setDeps = (o) => Object.assign(deps, o);
