// İstemcinin sunucudan aldığı durum. Tek yazan: bindStore. Okuyan herkes on(key) ile dinler.
import { unpackCells } from '../../shared/terrain.js';
import { relKey } from '../../server/world.js';

export function createStore() {
  const subs = new Map();
  const s = {
    accountId: 0, nationId: 0,
    /** Bana özel devlet durumu ('me' iletisi) */ me: null,
    /** Kendi asker/araç durumum ('you' iletisi) */ you: null,
    /** id -> özet+ayrıntı: {id,name,color,emblem,isAI,personality,online,slot,x,z,score,reputation,hqLevel,shieldUntil,landCount, cells,fillQueue,buildings} */
    nations: new Map(), slots: new Map(),
    /** "a:b" -> {status,warAt,by,offer} */ relations: new Map(),
    market: { prices: {}, history: {} }, weather: { type: 'clear', wind: [3, 1] },
    news: [], chat: [], /** hesap id -> ad */ players: new Map(), raids: [], contacts: [], /** cephedeki piyadelerim */ army: { n: 0, kills: 0, earned: 0, lost: 0 },
    on(k, f) { if (!subs.has(k)) subs.set(k, new Set()); subs.get(k).add(f); return () => subs.get(k).delete(f); },
    emit(k, v) { const l = subs.get(k); if (l) for (const f of l) f(v); },
    bySlot: (slot) => s.nations.get(s.slots.get(slot)),
    mine: () => s.nations.get(s.nationId),
    /** Fethedilmiş adada sahibinin, değilse kendi id'si */ rootId: (id) => s.nations.get(id)?.owner || id,
    /** Ana adam ve ele geçirdiklerim */ islands: () => { const o = [], m = s.mine(); if (m) o.push(m); for (const n of s.nations.values()) if (n.owner && n.owner === s.nationId) o.push(n); return o; },
    /** Tablette ve inşaatta yönetilen ada */ siteId: 0, site: () => { const n = s.nations.get(s.siteId); return n && n.owner === s.nationId ? n : s.mine(); },
    setSite(id) { s.siteId = id; s.emit('site'); },
    /** Sunucu işlemine eklenecek ada seçimi */ siteArg: () => { const n = s.site(); return n && n.id !== s.nationId ? { on: n.id } : {}; },
    /** Yönetilen adanın geliri ve enerjisi */ siteStat: () => { const n = s.site(), i = s.me?.islands?.find((x) => x.id === n?.id); return i || { income: s.me?.income || 0, power: s.me?.power }; },
    rel: (a, b) => ((a = s.rootId(a)) === (b = s.rootId(b)) ? { status: 'self' } : s.relations.get(relKey(a, b)) || { status: 'peace', warAt: 0, offer: null }),
    relTo: (id) => s.rel(s.nationId, id),
  };
  return s;
}

export function bindStore(s, net) {
  const detail = (d) => {
    const n = s.nations.get(d.id) || {}; Object.assign(n, d); if (typeof d.cells === 'string') n.cells = unpackCells(d.cells);
    s.nations.set(n.id, n); if (n.slot != null) s.slots.set(n.slot, n.id); return n;
  };
  net.on('hello', (m) => {
    s.accountId = m.accountId; s.nationId = m.nationId; s.nations.clear(); s.slots.clear(); s.relations.clear();
    for (const d of m.nations) detail(d); for (const [k, r] of m.relations) s.relations.set(k, r);
    s.market = m.market; s.weather = m.weather; s.players = new Map(m.players); s.news = m.news || []; s.chat = m.chat || [];
    s.army = { n: 0, kills: 0, earned: 0, lost: 0 }; s.raids = []; s.emit('hello', m); s.emit('nations'); s.emit('relations'); s.emit('market'); s.emit('weather'); s.emit('players'); s.emit('news'); s.emit('chat');
  });
  net.on('nation', (m) => s.emit('nation', detail(m.n))); // tek devletin ayrıntısı (kare/bina) değişti
  net.on('nations', (m) => { for (const d of m.list) detail(d); s.emit('nations'); }); // özet güncellemesi
  net.on('rel', (m) => { s.relations.set(m.k, m.r); s.emit('relations'); });
  net.on('me', (m) => { s.me = m.me; s.emit('me', s.me); });
  net.on('you', (m) => { s.you = m.you; s.emit('you', s.you); });
  net.on('market', (m) => { s.market.prices = m.prices; for (const k in m.prices) { const h = (s.market.history[k] ||= []); h.push(m.prices[k]); if (h.length > 240) h.shift(); } s.emit('market'); });
  net.on('weather', (m) => { s.weather = m.weather; s.emit('weather'); });
  net.on('players', (m) => { s.players = new Map(m.list); s.emit('players'); });
  net.on('news', (m) => { s.news.push(m.n); if (s.news.length > 80) s.news.shift(); s.emit('news', m.n); });
  net.on('chat', (m) => { s.chat.push(m.c); if (s.chat.length > 80) s.chat.shift(); s.emit('chat', m.c); });
  net.on('army', (m) => { s.army = m; s.emit('army'); });
  net.on('raids', (m) => { s.raids = m.list; s.emit('raids'); });
  net.on('contacts', (m) => { s.contacts = m.list; s.emit('contacts'); });
}
