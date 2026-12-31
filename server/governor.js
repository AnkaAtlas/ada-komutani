// Ele geçirilen adaların yöneticileri. Kasası (purse) olan yönetici adasını kendi onarır, kurar, yükseltir, büyütür.
// Durum ada kaydında durur: n.gov = {name, purse, auto ($/dk), prio:[bina türü], only, say, log:[{t,text}], spent}
import { BUILDINGS, GOV, MAX_HQ, MAX_BUILDING_LEVEL, hqUpgradeCost, buildingUpgradeCost, fillCost, MAX_SAFE_AMOUNT } from '../shared/config.js';
import { countLand, hqLevel, hqOf } from '../shared/terrain.js';
import { rootOf, isOnline } from './world.js';
import { act, repairCost, cleanNationName } from './rules.js';
import { findPlace, chooseFill, planAirbase, nextGoal } from './ai/nationAI.js';

const ok = (data) => ({ ok: true, data }), err = (e) => ({ ok: false, err: e });
const NAMES = ['Vali Kemal', 'Vali Nermin', 'Vali Tarık', 'Vali Selin', 'Vali Orhan', 'Vali Defne', 'Vali Cengiz', 'Vali Ayla', 'Vali Rıza', 'Vali Melike', 'Vali Haldun', 'Vali Zerrin'];
const touch = (world, o) => { world.dirty.add(o.id); world.out.me(rootOf(world, o)); };
const mineIs = (world, n, id) => { const c = Number.isSafeInteger(id) ? world.nations.get(id) : null; return c && c.owner === n.id ? c : null; };
const prioOk = (p) => Array.isArray(p) && (GOV.prioMax == null || p.length <= GOV.prioMax) && new Set(p).size === p.length && p.every((t) => typeof t === 'string' && Object.hasOwn(BUILDINGS, t));

/** Atar ya da ayarlarını değiştirir */
export function govSet(world, n, { id, name, auto, prio, only }) {
  const c = mineIs(world, n, id); if (!c) return err('Yönetici yalnız ele geçirdiğin adaya atanır'); let nm;
  if (name !== undefined && !(nm = cleanNationName(name))) return err('Yönetici adı 3-24 karakter olmalı; harf, rakam ve boşluk kullan');
  if (auto !== undefined && !(Number.isSafeInteger(auto) && auto >= 0 && auto <= MAX_SAFE_AMOUNT && (GOV.autoMax == null || auto <= GOV.autoMax))) return err('Geçersiz miktar');
  if (prio !== undefined && !prioOk(prio)) return err(GOV.prioMax != null ? `En çok ${GOV.prioMax} öncelik seçilebilir` : 'Geçersiz öncelik listesi');
  const used = new Set([...world.nations.values()].filter((x) => x.owner === n.id && x.gov).map((x) => x.gov.name)), free = NAMES.filter((x) => !used.has(x));
  const g = c.gov ||= { name: free[Math.floor(Math.random() * free.length)] || 'Vali', purse: 0, auto: 0, prio: [], only: false, say: 'Göreve başladı, kasası boş', log: [], spent: 0 };
  if (nm) g.name = nm; if (auto !== undefined) g.auto = auto; if (prio !== undefined) { g.prio = [...prio]; g.skip = {}; } if (only !== undefined) g.only = only === true; g.at = 0; touch(world, c); return ok({ name: g.name });
}
/** amount > 0: kasasına gönder ; < 0: geri al */
export function govMoney(world, n, { id, amount }) {
  const c = mineIs(world, n, id); if (!c?.gov) return err('Bu adada yönetici yok'); if (!Number.isSafeInteger(amount) || !amount || Math.abs(amount) > MAX_SAFE_AMOUNT) return err('Geçersiz miktar');
  if (amount > 0 ? n.money < amount : c.gov.purse < -amount) return err(amount > 0 ? `Yetersiz bakiye: ${amount} $ gerekli` : 'Yöneticinin kasasında bu kadar para yok');
  n.money -= amount; c.gov.purse += amount; c.gov.at = 0; world.dirty.add(n.id); touch(world, c); return ok({ amount, purse: Math.floor(c.gov.purse) });
}
/** Görevden alınan yöneticinin kasası hazineye döner */
export function govFire(world, n, { id }) { const c = mineIs(world, n, id); if (!c?.gov) return err('Bu adada yönetici yok'); const back = Math.floor(c.gov.purse); n.money += back; c.gov = undefined; c.brain = undefined; world.dirty.add(n.id); touch(world, c); return ok({ back }); }
/** Sahibine giden özet */
export const govView = (c) => (c.gov ? { name: c.gov.name, purse: Math.floor(c.gov.purse), auto: c.gov.auto, prio: c.gov.prio, only: c.gov.only, say: c.gov.say, log: c.gov.log, spent: Math.round(c.gov.spent) } : undefined);

/** Sıradaki iş: {type} yeni bina | {up} yükseltme | null */
function goalOf(world, c, g) {
  const lv = hqLevel(c), hq = hqOf(c), t = world.time, L = []; let prod = 0, use = 0, plants = 0;
  for (const b of c.buildings) { const w = BUILDINGS[b.type].power; if (w > 0) prod += w * (1 + 0.6 * (b.level - 1)); else use -= w; if (b.type === 'power') plants++; }
  g.prio.forEach((type, i) => { // önce sayıca azı, eşitlikte listede önde olan
    if ((g.skip?.[type] || 0) > t) return; const d = BUILDINGS[type], have = c.buildings.filter((b) => b.type === type), k = i * 0.5;
    if (type === 'hq') { if (MAX_HQ == null || lv < MAX_HQ) L.push({ s: lv * 2 + k, up: hq }); }
    else if (d.max == null || have.length < d.max) L.push({ s: have.length + k, type });
    else { const u = have.filter((b) => (MAX_BUILDING_LEVEL == null || b.level < MAX_BUILDING_LEVEL) && b.doneAt <= t).sort((a, b) => a.level - b.level)[0]; if (u) L.push({ s: d.max + u.level * 2 + k, up: u }); }
  });
  L.sort((a, b) => a.s - b.s); const q = L[0]; if (!q) return g.only && g.prio.length ? null : nextGoal(world, c, { hqCap: MAX_HQ ?? 99 });
  const pMax = BUILDINGS.power.max, nMax = BUILDINGS.nuclear.max;
  if (q.type && BUILDINGS[q.type].power < 0 && prod < use - BUILDINGS[q.type].power && (pMax == null || plants < pMax)) return { type: 'power' };
  if (q.type && BUILDINGS[q.type].power < 0 && prod < use - BUILDINGS[q.type].power && (nMax == null || c.buildings.filter((b) => b.type === 'nuclear').length < nMax)) return { type: 'nuclear' };
  return q;
}
const usd = (v) => Math.ceil(v).toLocaleString('tr-TR');
function decide(world, c, g) {
  const did = (text) => { g.log.push({ t: Math.round(world.time), text }); if (g.log.length > 6) g.log.shift(); return text; }, wait = (what, cost) => `${what} için para bekliyor: ${usd(Math.floor(c.money))} / ${usd(cost)} $`;
  const hurt = c.buildings.filter((b) => b.hp < b.maxHp * 0.85).sort((a, b) => (b.type === 'hq') - (a.type === 'hq'))[0];
  if (hurt) { const nm = BUILDINGS[hurt.type].name, cost = repairCost(hurt); if (c.money < cost) return wait(`${nm} onarımı`, cost); if (act(world, c, 'repair', { bid: hurt.id }).ok) return did(`${nm} onarıldı`); }
  const q = goalOf(world, c, g); if (!q) return 'Seçtiğin işler bitti: yeni öncelik ver';
  if (q.up) { const b = q.up, nm = BUILDINGS[b.type].name, cost = b.type === 'hq' ? hqUpgradeCost(b.level + 1) : buildingUpgradeCost(b.type, b.level), to = b.level + 1; if (c.money < cost) return wait(`${nm} seviye ${to}`, cost); const r = act(world, c, 'upgrade', { bid: b.id }); return r.ok ? did(`${nm} seviye ${to} oldu`) : r.err; }
  const d = BUILDINGS[q.type]; let at = findPlace(c, q.type); if (at) { if (c.money < d.cost) return wait(d.name, d.cost); const r = act(world, c, 'build', { type: q.type, ...at }); if (r.ok) { if (c.brain?.plan?.type === q.type) c.brain.plan = null; g.fills = 0; return did(`${d.name} kuruluyor`); } return r.err; }
  // yer yok: önce arazi
  if (c.fillQueue.length) return `${d.name} için deniz dolduruluyor`; if (q.type === 'airbase' && c.brain?.plan?.type !== 'airbase') planAirbase(c);
  if ((g.fills || 0) >= GOV.fillTries) { g.fills = 0; (g.skip ||= {})[q.type] = world.time + 900; return `${d.name} için uygun yer bulamadı`; }
  const one = fillCost(countLand(c.cells)), k = Math.min(6, Math.floor(c.money * 0.9 / one)); if (k < 2) return wait('Deniz doldurma', one * 2.3); const cells = chooseFill(c, k); if (!cells.length) return 'Ada büyüyebileceği kadar büyüdü';
  const r = act(world, c, 'fill', { cells }); if (!r.ok) return r.err; g.fills = (g.fills || 0) + 1; return did(`${cells.length} kare deniz dolduruluyor`);
}
/** rules.stepRules her adada çağırır. el: geçen süre (sn) */
export function stepGovernor(world, c, el) {
  const g = c.gov; if (!g || !c.owner) return; const o = rootOf(world, c); if (o === c || !isOnline(world, c)) return;
  if (g.auto > 0) { g.due = (g.due || 0) + g.auto / 60 * el; const k = Math.floor(g.due); if (k >= 1) { g.due -= k; if (o.money >= k) { o.money -= k; g.purse += k; world.dirty.add(o.id); touch(world, c); } } }
  if (world.time < (g.at || 0)) return; g.at = world.time + GOV.step; const was = g.say, had = g.purse;
  c.money = g.purse; try { g.say = decide(world, c, g); } finally { g.purse = Math.max(0, c.money); c.money = 0; } if (g.purse < had) g.spent += had - g.purse; if (g.say !== was || g.purse !== had) touch(world, c);
}
