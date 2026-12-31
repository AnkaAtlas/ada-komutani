// Ek kazançlar: dönen görevler ve ticaret seferleri. Durum devlet kaydında durur (n.missions, n.trades).
import { TRADE, tradeRate, tradeTime, MAX_SAFE_AMOUNT } from '../shared/config.js';
import { hqLevel } from '../shared/terrain.js';
import { relStatus, rootOf, isOnline } from './world.js';
import { addMoney } from './rules.js';
import { banner } from './diplomacy.js';

const ok = (data) => ({ ok: true, data }), err = (e) => ({ ok: false, err: e }), COUNT = 3, SKIP_WAIT = 0;
/** n: hedef aralığı ; pay: birim başına ödül ; flat: karargâhla artmaz (kur-sat ile para basılamasın) ; hq: gereken karargâh ; war: yalnız savaştayken verilir */
export const MISSIONS = { kill: { n: [5, 12], pay: 45 }, front: { n: [6, 14], pay: 25 }, vehicle: { n: [1, 3], pay: 350 }, crate: { n: [1, 2], pay: 260 }, build: { n: [1, 3], pay: 120, flat: true }, fill: { n: [3, 8], pay: 60 }, trade: { n: [1, 3], pay: 150 }, raze: { n: [2, 4], pay: 380, hq: 2, war: true } };
const atWarNow = (world, id) => { for (const [k, r] of world.relations) if (r.status === 'war' && k.split(':').includes(String(id))) return true; return false; };
function draw(world, n, not) {
  const lv = hqLevel(n), have = new Set(n.missions.map((m) => m.k)), L = Object.keys(MISSIONS).filter((k) => !have.has(k) && k !== not && lv >= (MISSIONS[k].hq || 1) && (!MISSIONS[k].war || atWarNow(world, n.id))), k = L[Math.floor(Math.random() * L.length)], d = MISSIONS[k], c = d.n[0] + Math.floor(Math.random() * (d.n[1] - d.n[0] + 1));
  n.missions.push({ k, n: c, have: 0, pay: Math.round(d.pay * c * (d.flat ? 1 : 1 + 0.5 * (lv - 1)) / 10) * 10 });
}
export function ensureMissions(world, n) { if (n.isAI || n.owner || n.eliminated) return; n.missions ||= []; let ch = false; while (n.missions.length < COUNT) { draw(world, n); ch = true; } if (ch) { world.dirty.add(n.id); world.out.me(n); } }
/** Görev ilerlemesi; biten görevin ödülü hemen yatar, yerine yenisi gelir */
export function progress(world, n0, k, c = 1) {
  const n = rootOf(world, n0); if (!n || n.isAI || n.eliminated || !(c > 0)) return; ensureMissions(world, n); const i = n.missions.findIndex((m) => m.k === k); if (i < 0) return; const m = n.missions[i]; m.have = Math.min(m.n, m.have + c); world.dirty.add(n.id); world.out.me(n); if (m.have < m.n) return;
  n.missions.splice(i, 1); draw(world, n, k); addMoney(world, n, m.pay); banner(world, n, 'Görev tamam', `Ödülün ${m.pay} $ hesabında. Yeni görevin Tablet > Görevler ekranında.`, 'money');
}
export function skipMission(world, n, { i }) { ensureMissions(world, n); const m = Number.isInteger(i) ? n.missions[i] : null; if (!m) return err('Görev bulunamadı'); const left = SKIP_WAIT > 0 ? Math.ceil((n.skipAt || 0) - world.time) : 0; if (left > 0) return err(`Yeniden değiştirmek için ${left} sn bekle`); if (SKIP_WAIT > 0) n.skipAt = world.time + SKIP_WAIT; n.missions.splice(i, 1); draw(world, n, m.k); world.dirty.add(n.id); world.out.me(n); return ok(); }

export function trade(world, n, { to, amount }) {
  const o = Number.isSafeInteger(to) ? rootOf(world, world.nations.get(to)) : null; if (!o || o === n || o.eliminated) return err('Böyle bir devlet yok'); const st = relStatus(world, n.id, o.id); if (st === 'war' || st === 'enemy') return err('Düşmanınla ticaret yapılamaz');
  const cap = TRADE.perLevel != null ? TRADE.perLevel * hqLevel(n) : MAX_SAFE_AMOUNT;
  if (!Number.isSafeInteger(amount) || amount < TRADE.min || amount > cap) return err(TRADE.perLevel != null ? `Yük ${TRADE.min} - ${cap} $ arasında olmalı` : `Yük en az ${TRADE.min} $ olmalı`);
  n.trades ||= []; if (TRADE.max != null && n.trades.length >= TRADE.max) return err(`Aynı anda en çok ${TRADE.max} sefer`); if (n.money < amount) return err(`Yetersiz bakiye: ${amount} $ gerekli`);
  const d = Math.hypot(o.x - n.x, o.z - n.z), t = { to: o.id, name: o.name, amount, rate: tradeRate(d, st === 'ally'), t0: world.time, at: world.time + tradeTime(d) }; n.money -= amount; n.trades.push(t); world.dirty.add(n.id); world.out.me(n); return ok({ at: t.at });
}
/** ~0,5 sn'de bir: dönen seferler ödenir */
export function stepEarnings(world, n) {
  if (n.isAI || n.owner || n.eliminated) return; if (isOnline(world, n)) ensureMissions(world, n); if (!n.trades?.length) return;
  for (let i = n.trades.length - 1; i >= 0; i--) {
    const t = n.trades[i]; if (t.at > world.time) continue; n.trades.splice(i, 1); const storm = world.weather?.type === 'storm', lost = Math.random() < TRADE.risk * (storm ? 2 : 1), back = Math.round(t.amount * (lost ? 1 - TRADE.loss : 1 + t.rate)); addMoney(world, n, back);
    banner(world, n, lost ? 'Gemin soyuldu' : 'Ticaret gemisi döndü', lost ? `Korsanlar ${t.name} dönüşünde yükün bir kısmını aldı: ${back} $ geri geldi.` : `${t.name} seferinden ${back - t.amount} $ kâr ettin.`, lost ? 'bad' : 'money'); if (!lost) progress(world, n, 'trade');
  }
}
