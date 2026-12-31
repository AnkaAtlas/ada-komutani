// Cephe birliği: oyuncunun stoktan Cephe Adası'na yolladığı piyadeler. Sahibi başka yerdeyken de savaşır.
// Yola çıkınca stoktan düşer; geri çağrılınca ya da sahibi çıkınca sağ kalanlar stoğa döner.
import { ARMY_MAX, ARMY_TOTAL, ARMY_HP, ARMY_AIM } from '../../shared/config.js';
import { relStatus } from '../world.js';
import { simOf, addEnt, removeEnt, stock, rnd } from './state.js';
import { groundY, insideBox } from './collide.js';
import { initSoldier, stepUnitAI } from './ai.js';
import { frontSpot } from './players.js';

const SQUAD = 4, ok = (data) => ({ ok: true, data }), err = (e) => ({ ok: false, err: e });
export const armiesOf = (S) => S.armies || (S.armies = new Map());
const ownerOf = (world, n) => (n && !n.isAI ? simOf(world).players.get(n.accountId) : null) || null;

export function sendFront(world, n, count) {
  const S = simOf(world), L = armiesOf(S); let a = L.get(n.id);
  if ((n.units.rifleman || 0) < count) return err('Stokta yeterli Piyade yok');
  if (!a) L.set(n.id, a = { nationId: n.id, ents: [], wait: 0, kills: 0, earned: 0, lost: 0, dirty: true, sentAt: 0 }); stock(world, n, 'rifleman', -count); a.wait += count; a.dirty = true; land(world, S, a); return ok({ count, n: a.ents.length, wait: a.wait });
}
/** Sıradakileri sahaya indirir: ARMY_MAX / ARMY_TOTAL null ise sınır yoktur */
function land(world, S, a) {
  let all = 0; for (const x of armiesOf(S).values()) all += x.ents.length;
  const perCap = ARMY_MAX == null ? a.wait : Math.max(0, ARMY_MAX - a.ents.length);
  const totCap = ARMY_TOTAL == null ? a.wait : Math.max(0, ARMY_TOTAL - all);
  const count = Math.min(a.wait, perCap, totCap); if (count <= 0) return;
  a.wait -= count; const n = world.nations.get(a.nationId), at = frontSpot(world, n.id); let sq = null;
  for (let i = 0; i < count; i++) {
    if (!sq || sq.m.length >= SQUAD) sq = { m: [], until: 0, gx: at[0], gz: at[2] }; let x = at[0], z = at[2]; for (let k = 0; k < 8; k++) { const q = at[0] + rnd(-9, 9), w = at[2] + rnd(-9, 9), g = groundY(world, q, w); if (g > 1.6 && !insideBox(world, q, g + 1, w, -0.5)) { x = q; z = w; break; } }
    const e = addEnt(world, 'rifleman', n.id, x, groundY(world, x, z), z, at[3], { role: 'army', ref: a }); initSoldier(e, { rpg: i % 6 === 5, ox: rnd(-8, 8), oz: rnd(-8, 8), aim: ARMY_AIM, sq }); e.maxHp = Math.round(e.maxHp * ARMY_HP); e.hp = e.maxHp; e.protUntil = world.time + 3; sq.m.push(e); a.ents.push(e);
  }
  a.dirty = true;
}
/** Sağ kalanları stoğa döndürür. id 0: hepsi */
export function returnArmies(world, id = 0) {
  const S = simOf(world), L = armiesOf(S); let back = 0; for (const a of [...L.values()]) { if (id && a.nationId !== id) continue; let k = 0; for (const e of a.ents) if (!e.removed && e.hp > 0) { removeEnt(world, e); k++; } k += a.wait; a.wait = 0; a.ents.length = 0; L.delete(a.nationId); const n = world.nations.get(a.nationId); if (k) stock(world, n, 'rifleman', k); back += k; tell(world, a, n); } return back;
}
export function recallFront(world, n) { const a = armiesOf(simOf(world)).get(n.id); return a ? ok({ count: returnArmies(world, n.id) }) : err('Cephede piyaden yok'); }
function tell(world, a, n) { a.dirty = false; a.at = world.time; ownerOf(world, n)?.session.send({ t: 'army', n: a.ents.length, wait: a.wait, kills: a.kills, earned: a.earned, lost: a.lost }); }

/** Mangaya en yakın düşmana doğru hedef verir */
function goal(world, S, sq, cx, cz) {
  sq.until = world.time + rnd(7, 12); let b = null, bd = 1e9; for (const u of S.units) { if (u.hp <= 0 || u.protUntil > world.time || u.role === 'wreck' || u.nationId === sq.m[0].nationId || u.armor === 'air' || u.x * u.x + u.z * u.z > 300 * 300 || relStatus(world, sq.m[0].nationId, u.nationId) === 'ally') continue; const d = Math.hypot(u.x - cx, u.z - cz) + (u.cls === 'soldier' ? 0 : 90); if (d < bd) { bd = d; b = u; } }
  const q = Math.random() * 6.283, r = b ? rnd(15, 40) : rnd(20, 150), x = (b ? b.x : 0) + Math.cos(q) * r, z = (b ? b.z : 0) + Math.sin(q) * r; if (groundY(world, x, z) > 1.8) { sq.gx = x; sq.gz = z; }
}
export function stepArmy(world, dt) {
  const S = simOf(world), L = armiesOf(S), now = world.time;
  for (const a of [...L.values()]) {
    const n = world.nations.get(a.nationId); let k = 0; for (const e of a.ents) if (!e.removed) a.ents[k++] = e; if (k !== a.ents.length) a.dirty = true; a.ents.length = k;
    if (!n) { for (const e of a.ents) removeEnt(world, e); L.delete(a.nationId); continue; }
    const needLand = ARMY_MAX == null || k <= ARMY_MAX - SQUAD || k + a.wait <= ARMY_MAX;
    if (a.wait && now > (a.landAt || 0) && needLand) { a.landAt = now + 4; land(world, S, a); k = a.ents.length; }
    if (!k && a.wait) { if (a.dirty && now - (a.at || 0) > 0.5) tell(world, a, n); continue; }
    if (!k) { ownerOf(world, n)?.session.send({ t: 'banner', title: 'Cephe birliğin tükendi', text: `${a.kills} düşman vurdu, ${a.earned} $ kazandırdı.`, kind: 'war' }); L.delete(a.nationId); tell(world, a, n); continue; }
    for (const e of a.ents) {
      const sq = e.ai.sq; if (sq.m[0] === e || sq.m[0].removed) { let c = 0, cx = 0, cz = 0; for (const u of sq.m) if (!u.removed) { sq.m[c++] = u; cx += u.x; cz += u.z; } sq.m.length = c; if (now > sq.until || e.ai.wet) { goal(world, S, sq, cx / c, cz / c); for (const u of sq.m) { u.ai.wet = false; u.ai.run = true; u.ai.gx = sq.gx + u.ai.ox; u.ai.gz = sq.gz + u.ai.oz; } } }
    }
    for (const e of a.ents) if (!e.removed) stepUnitAI(world, e, dt);
    if (a.dirty && now - (a.at || 0) > 0.5) tell(world, a, n);
  }
}
