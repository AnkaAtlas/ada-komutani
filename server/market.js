// Borsa ve tahvil. Fiyat: adil değere dönen rastgele yürüyüş + sönen olay şoku.
import { STOCKS, MARKET_TICK, MARKET_FEE, BONDS, MAX_BONDS } from '../shared/config.js';

const HIST = 240, SYMS = Object.keys(STOCKS), MAX_HOLD = null;
const r2 = (v) => Math.round(v * 100) / 100;
const gauss = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());
const ok = (data) => ({ ok: true, data }), err = (e) => ({ ok: false, err: e });

const EVENTS = [
  ['KUM', 0.12, 'Yeni ada projeleri açıklandı; Mavi Kum İnşaat hisseleri yükselişte.'],
  ['KUM', -0.1, 'Kum gemileri limanda mahsur kaldı; Mavi Kum İnşaat değer kaybediyor.'],
  ['PTR', 0.14, 'Ege Petrol yeni bir açık deniz yatağı buldu.'],
  ['PTR', -0.13, 'Ege Petrol platformunda arıza: üretim yavaşladı.'],
  ['SVN', 0.13, 'Bozkurt Savunma büyük bir tank ihalesi kazandı.'],
  ['SVN', -0.12, 'Bozkurt Savunma füze denemesinde başarısız oldu.'],
  ['DNZ', 0.12, 'Poyraz Denizcilik yeni ticaret rotası açtı.'],
  ['DNZ', -0.12, 'Fırtına Poyraz Denizcilik filosunu vurdu.'],
  ['UZY', 0.2, 'Göktürk Uzay yeni uydusunu yörüngeye oturttu!'],
  ['UZY', -0.18, 'Göktürk Uzay roketi fırlatma rampasında kaldı.'],
  ['GDA', 0.08, 'Rekor hasat: Bereket Gıda ihracatı arttı.'],
  ['GDA', -0.07, 'Kuraklık Bereket Gıda kârını düşürdü.'],
];

export function initMarket(world) {
  const m = world.market;
  for (const s of SYMS) {
    if (!(m.prices[s] > 0)) m.prices[s] = STOCKS[s].price;
    if (!Array.isArray(m.history[s]) || !m.history[s].length) m.history[s] = [m.prices[s]];
  }
  const st = world.marketState ||= { fair: {}, shock: {}, eventAt: 0 };
  for (const s of SYMS) { if (!(st.fair[s] > 0)) st.fair[s] = STOCKS[s].price; if (!Number.isFinite(st.shock[s])) st.shock[s] = 0; }
  if (!st.eventAt) st.eventAt = world.time + 120 + Math.random() * 180;
  if (m.prices.KUM && m.history.KUM.length < 60) for (let i = 0; i < 90; i++) tickPrices(world); // grafik boş açılmasın
  return st;
}
function tickPrices(world) {
  const m = world.market, st = world.marketState;
  for (const s of SYMS) {
    const d = STOCKS[s];
    // Adil değer yavaş büyür ama başlangıç fiyatından sonsuza kaçamaz.
    st.fair[s] = Math.min(d.price * 4, Math.max(d.price * 0.35, st.fair[s] * Math.exp(d.drift + d.vol * 0.25 * gauss() - 0.0012 * Math.log(st.fair[s] / d.price))));
    const step = 0.03 * Math.log(st.fair[s] / m.prices[s]) + d.vol * gauss() + st.shock[s] * 0.25; st.shock[s] *= 0.75;
    m.prices[s] = Math.min(d.price * 8, Math.max(1, r2(m.prices[s] * Math.exp(Math.max(-0.25, Math.min(0.25, step))))));
    const h = m.history[s]; h.push(m.prices[s]); if (h.length > HIST) h.splice(0, h.length - HIST);
  }
}
/** kind: 'war' | 'peace'. Savaş haberleri duyarlı hisseleri oynatır. */
export function marketImpact(world, kind, scale = 1) {
  const st = world.marketState || initMarket(world), sign = kind === 'war' ? 1 : -0.6;
  for (const s of SYMS) if (STOCKS[s].war) st.shock[s] = Math.max(-0.2, Math.min(0.2, st.shock[s] + 0.045 * STOCKS[s].war * sign * scale));
}
export function stepMarket(world, dt) {
  const st = world.marketState || initMarket(world); st.acc = (st.acc || 0) + dt;
  if (st.acc < MARKET_TICK) return; st.acc = Math.min(st.acc - MARKET_TICK, MARKET_TICK);
  if (world.time >= st.eventAt) {
    st.eventAt = world.time + 200 + Math.random() * 260;
    const [s, p, text] = EVENTS[Math.floor(Math.random() * EVENTS.length)]; st.shock[s] += p; world.out.news(text, 'econ', []);
  }
  tickPrices(world); world.out.all({ t: 'market', prices: world.market.prices });
}

// ---------- İşlemler. qty/amount çağırandan önce doğrulanmış tam sayıdır ----------
export function stockBuy(world, n, sym, qty) {
  const p = world.market.prices[sym], total = Math.ceil(p * qty * (1 + MARKET_FEE)), own = n.stocks[sym] || { qty: 0, cost: 0 };
  if (!Number.isSafeInteger(total) || total <= 0 || !Number.isSafeInteger(own.qty + qty)) return err('Geçersiz miktar');
  if (MAX_HOLD != null && own.qty + qty > MAX_HOLD) return err(`Bir hisseden en çok ${MAX_HOLD} adet tutulabilir`);
  if (n.money < total) return err(`Yetersiz bakiye: ${total} $ gerekli`);
  n.money -= total; n.stocks[sym] = { qty: own.qty + qty, cost: own.cost + total }; return ok({ price: p, total });
}
export function stockSell(world, n, sym, qty) {
  const own = n.stocks[sym], p = world.market.prices[sym]; if (!own || own.qty < qty) return err('Elinde bu kadar hisse yok');
  const total = Math.floor(p * qty * (1 - MARKET_FEE)), basis = own.cost * qty / own.qty;
  n.money = Math.min(Number.MAX_SAFE_INTEGER, n.money + total); if (own.qty === qty) delete n.stocks[sym]; else n.stocks[sym] = { qty: own.qty - qty, cost: own.cost - basis };
  return ok({ price: p, total, profit: Math.round(total - basis) });
}
export function bondBuy(world, n, kind, amount) {
  const b = BONDS[kind]; if (MAX_BONDS != null && n.bonds.length >= MAX_BONDS) return err(`Aynı anda en çok ${MAX_BONDS} tahvil tutulabilir`);
  if ((b.min != null && amount < b.min) || (b.max != null && amount > b.max)) return err(b.max != null ? `Tutar ${b.min} - ${b.max} $ arasında olmalı` : `Tutar en az ${b.min} $ olmalı`);
  if (n.money < amount) return err('Yetersiz bakiye');
  n.money -= amount; const bond = { id: n.nextId++, kind, amount, at: world.time + b.time }; n.bonds.push(bond); return ok({ bond });
}
/** Vadesi dolanları öder; ödenen toplamı döndürür. */
export function payBonds(world, n) {
  let paid = 0; if (!n.bonds.length) return 0;
  n.bonds = n.bonds.filter((b) => { if (b.at > world.time) return true; paid += Math.round(b.amount * (1 + BONDS[b.kind].rate)); return false; });
  n.money = Math.min(Number.MAX_SAFE_INTEGER, n.money + paid); return paid;
}
