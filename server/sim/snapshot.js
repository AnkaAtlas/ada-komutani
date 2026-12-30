// İlgi alanı: hava/deniz ~4500 m, kara 1800 m, asker 900 m. Duran varlık ~1 sn'de bir.
import { encodeEnt } from '../../shared/protocol.js';
import { simOf } from './state.js';

const R2 = (e) => { switch (e.cls) { case 'soldier': return 900; case 'land': return 1800; case 'sea': case 'plane': case 'heli': return 4500; default: return e.type === 'crate' ? 2200 : e.type === 'torpedo' ? 1500 : 4500; } };
/** Her tik sonunda: değişen varlıkları işaretler (hareket, taret, can, bayrak). */
export function markMoved(world) {
  const now = world.time; for (const e of world.ents.values()) { const s = e.x * 1.31 + e.y * 7.77 + e.z * 2.71 + e.ay * 53.3 + e.ap * 31.7 + e.hp * 0.917 + e.flags * 11.3 + e.qy * 91.7 + e.qx * 71.3 + e.qz * 41.9 + e.nationId * 3.3 + e.sub * 5.1; if (Math.abs(s - e.sig) > 0.004) { e.sig = s; e.stirAt = now; } }
}
export function buildSnapshot(world, session) {
  const S = simOf(world), p = S.players.get(session.accountId), now = world.time, out = [], gone = []; if (!p) return { t: 'snap', time: now, e: out, gone };
  const n = ++p.snapN, me = session.vehId || session.entId, m = world.ents.get(me), c = session.watch || m, x = c ? c.x : p.lx, z = c ? c.z : p.lz; // uzaktan izlerken ilgi alanı izlenen yerdir
  for (const e of world.ents.values()) {
    const k = p.known.get(e.id); if (e.id !== me) { const r = R2(e) * (k ? 1.08 : 1), dx = e.x - x, dz = e.z - z; if (dx * dx + dz * dz > r * r) continue; }
    if (k) { k.n = n; if (now - e.stirAt > 0.3 && now < k.next) continue; k.next = now + 0.95 + (e.id % 7) * 0.02; } else p.known.set(e.id, { n, next: now + 1 });
    out.push(encodeEnt(e));
  }
  for (const [id, k] of p.known) if (k.n !== n) { p.known.delete(id); gone.push(id); }
  return { t: 'snap', time: now, e: out, gone };
}
