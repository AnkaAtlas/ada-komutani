// WebSocket oturumları: kimlik, ileti doğrulama, hız sınırı, yayınların birleştirilmesi.
import { WEAPONS } from '../shared/config.js';
import { packCells, countLand, hqLevel } from '../shared/terrain.js';
import { relStatus, isOnline, rootOf, islandsOf } from './world.js';
import { act, settleOffline } from './rules.js';
import * as diplo from './diplomacy.js';
import { govView } from './governor.js';
import { cleanIp, clientIp } from './bans.js';
import { tokenHash } from './auth.js';

const NEWS_MAX = 200, CHAT_MAX = 200, CHAT_LEN = 1000, AUTH_WAIT = 8000;
const SLOW = 4 * 1024 * 1024, DEAD = 64 * 1024 * 1024; // gönderim tamponu: anlık görüntü atla / bağlantıyı kes
const LOSSY = new Set(['shot', 'hit', 'boom', 'contacts', 'snap']);

/** Jeton kovası: saniyede rate, birikimde en çok burst */
export function bucket(rate, burst) { let n = burst, t = performance.now(); return () => { const now = performance.now(); n = Math.min(burst, n + (now - t) / 1000 * rate); t = now; if (n < 1) return false; n--; return true; }; }

// ---------- İleti doğrulama ----------
const LIM = 1e7, num = (v, lim = LIM) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= lim;
const vec = (a, n, lim) => Array.isArray(a) && a.length === n && a.every((v) => num(v, lim));
const unit = (a) => { const l = Math.hypot(...a); return l > 1e-3 ? a.map((v) => v / l) : null; };
const weaponId = (w) => typeof w === 'string' && Object.hasOwn(WEAPONS, w);
const opt = (v, lim) => (v === undefined || v === null ? 0 : num(v, lim) ? v : NaN);
export const CLEAN = {
  move(m) {
    if (!Number.isSafeInteger(m.id) || !vec(m.p, 3) || !vec(m.q, 4, 2) || !vec(m.v, 3, 5000)) return null;
    const q = unit(m.q), ay = opt(m.ay, 1000), ap = opt(m.ap, 1000), th = opt(m.th, 10), f = opt(m.f, 65535);
    return q && Number.isFinite(ay + ap + th + f) ? { t: 'move', id: m.id, p: m.p, q, v: m.v, ay, ap, th, f: f | 0 } : null;
  },
  fire(m) {
    if (!weaponId(m.w) || !vec(m.o, 3) || !vec(m.d, 3, 1000)) return null; const d = unit(m.d); if (!d) return null; const o = { t: 'fire', w: m.w, o: m.o, d };
    if (Number.isSafeInteger(m.tgt)) o.tgt = m.tgt; if (Array.isArray(m.tgtB) && m.tgtB.length === 2 && m.tgtB.every(Number.isSafeInteger)) o.tgtB = m.tgtB; if (vec(m.tgtP, 3)) o.tgtP = m.tgtP; return o;
  },
  weapon: (m) => (weaponId(m.w) ? { t: 'weapon', w: m.w } : null), reload: () => ({ t: 'reload' }), flare: () => ({ t: 'flare' }),
};
const SIM_FN = { move: 'handleMove', fire: 'handleFire', weapon: 'handleWeapon', reload: 'handleReload', flare: 'handleFlare' };

// ---------- Görünümler ----------
export const summary = (world, n) => ({
  id: n.id, name: n.name, color: n.color, emblem: n.emblem, isAI: n.isAI, eliminated: !!n.eliminated, personality: n.personality, online: isOnline(world, n), slot: n.slot, x: n.x, z: n.z, owner: n.owner || 0,
  score: n.score, reputation: Math.round(n.reputation), hqLevel: hqLevel(n), shieldUntil: n.shieldUntil, landCount: countLand(n.cells),
});
export const detail = (world, n) => ({
  ...summary(world, n), cells: packCells(n.cells), fillQueue: n.fillQueue,
  buildings: n.buildings.map((b) => ({ id: b.id, type: b.type, cx: b.cx, cz: b.cz, rot: b.rot, level: b.level, hp: Math.ceil(b.hp), maxHp: b.maxHp, doneAt: b.doneAt })),
});
export const mine = (n) => ({
  money: Math.round(n.money), income: n.income, power: n.power, units: n.units, research: n.research, weapons: n.weapons, stocks: n.stocks, bonds: n.bonds,
  score: n.score, reputation: Math.round(n.reputation), shieldUntil: n.shieldUntil, stats: n.stats, intel: n.intel, missions: n.missions || [], trades: n.trades || [],
});

export function createNetServer({ world, sim, auth, bans = null, log = console.error, trustProxy = false }) {
  const nationDirty = new Set(), meDirty = new Set(), lastNation = new Map(), lastSummary = new Map(); let sumAt = 0, errs = 0;
  world.news ||= []; world.chat ||= []; let admin = null;
  const guard = (what, f) => { try { return f(); } catch (e) { if (errs++ < 200) log(`[${what}]`, e); return undefined; } };
  const raw = (s, str, lossy) => {
    const ws = s.ws; if (ws.readyState !== 1) return; const b = ws.bufferedAmount;
    if (b > DEAD) return ws.terminate(); if (lossy && b > SLOW) return; ws.send(str, () => {});
  };
  const all = (msg) => { if (!world.sessions.size) return; const str = JSON.stringify(msg), l = LOSSY.has(msg.t); for (const s of world.sessions.values()) raw(s, str, l); };
  const players = () => all({ t: 'players', list: playerList() });
  const playerList = () => [...world.sessions.values()].map((s) => [s.accountId, s.name]);

  world.out = {
    all, to(id, msg) { const s = world.sessions.get(id); if (s) raw(s, JSON.stringify(msg), LOSSY.has(msg.t)); },
    near(x, z, r, msg) {
      let str = null; for (const s of world.sessions.values()) {
        const e = world.ents.get(s.vehId || s.entId); if (s.watch) { s.px = s.watch.x; s.pz = s.watch.z; } else if (e) { s.px = e.x; s.pz = e.z; } if (s.px === undefined || (s.px - x) ** 2 + (s.pz - z) ** 2 > r * r) continue;
        raw(s, str ||= JSON.stringify(msg), LOSSY.has(msg.t));
      }
    },
    news(text, kind = 'event', nations = []) { const n = { time: world.time, text, kind, nations }; world.news.push(n); if (world.news.length > NEWS_MAX) world.news.splice(0, world.news.length - NEWS_MAX); all({ t: 'news', n }); },
    nation(n) { nationDirty.add(n.id); }, me(n) { n = rootOf(world, n); if (n && !n.isAI) meDirty.add(n.id); },
    /** Beklemeden yayınla: ada el değiştirirken sıra önemlidir */ nationNow(n) { nationDirty.delete(n.id); lastNation.set(n.id, performance.now()); all({ t: 'nation', n: detail(world, n) }); },
  };

  const sendMe = (s, n) => { const isl = islandsOf(world, n), me = { ...mine(n), income: isl.reduce((k, c) => k + c.income, 0), islands: isl.map((c) => ({ id: c.id, income: c.income, power: c.power, gov: govView(c), units: c === n ? undefined : c.units })), troopRequests: diplo.troopRequestsFor ? diplo.troopRequestsFor(world, n.id) : { incoming: [], outgoing: [] } }, str = JSON.stringify({ t: 'me', me }); s.meAt = performance.now(); if (str !== s.meLast) { s.meLast = str; raw(s, str); } };
  /** Birleştirilmiş yayınlar; her tikte çağrılır. */
  function flush() {
    const now = performance.now();
    for (const id of meDirty) { const n = world.nations.get(id), s = n && world.sessions.get(n.accountId); if (!s) { meDirty.delete(id); continue; } if (now - (s.meAt || 0) < 500) continue; meDirty.delete(id); sendMe(s, n); }
    for (const id of nationDirty) {
      const n = world.nations.get(id); if (!n || !world.sessions.size) { nationDirty.delete(id); continue; }
      if (now - (lastNation.get(id) || 0) < 300) continue; nationDirty.delete(id); lastNation.set(id, now); all({ t: 'nation', n: detail(world, n) });
    }
    if (now - sumAt > 2000) {
      sumAt = now; const list = []; for (const n of world.nations.values()) { const s = summary(world, n), k = JSON.stringify(s); if (lastSummary.get(n.id) !== k) { lastSummary.set(n.id, k); list.push(s); } }
      if (list.length) all({ t: 'nations', list });
    }
  }
  function snapshots() {
    for (const s of world.sessions.values()) { if (s.ws.readyState !== 1 || s.ws.bufferedAmount > SLOW) continue; const m = guard('anlık görüntü', () => sim.buildSnapshot(world, s)); if (m) raw(s, JSON.stringify(m), true); }
  }

  function leave(s) {
    if (world.sessions.get(s.accountId) !== s) return; guard('ayrılma', () => sim.leavePlayer(world, s)); world.sessions.delete(s.accountId);
    const n = world.nations.get(s.nationId); if (n) { n.lastOnline = world.time; world.dirty.add(n.id); } players();
  }
  function join(ws, acc, token) {
    const n = [...world.nations.values()].find((x) => x.accountId === acc.id); if (!n) return deny(ws, 'Devletin bulunamadı.');
    const old = world.sessions.get(acc.id); if (old) { raw(old, JSON.stringify({ t: 'kicked', err: 'Bu hesap başka bir yerden açıldı.' })); leave(old); old.ws.close(4001, 'kicked'); }
    const { gain, away } = settleOffline(world, n);
    const s = { ws, accountId: acc.id, nationId: n.id, name: acc.name, tokenHash: tokenHash(token), entId: 0, vehId: 0, respawnAt: 0, lastHurt: 0, send: (m) => raw(s, JSON.stringify(m), LOSSY.has(m.t)), actOk: bucket(60, 200), chatOk: bucket(3, 12) };
    world.sessions.set(acc.id, s);
    s.send({
      t: 'hello', time: world.time, accountId: acc.id, nationId: n.id, nations: [...world.nations.values()].map((x) => detail(world, x)), relations: [...world.relations],
      market: world.market, weather: world.weather, players: playerList(), news: world.news, chat: world.chat,
    });
    sendMe(s, n); guard('katılma', () => sim.joinPlayer(world, s)); players(); nationDirty.add(n.id);
    if (gain > 0 && away > 60) diplo.banner(world, n, 'Hoş geldin komutan', `Sen yokken (${away >= 3600 ? (away / 3600).toFixed(1).replace('.', ',') + ' saat' : Math.round(away / 60) + ' dk'}) üssün ${gain} $ kazandı.`, 'money');
    return s;
  }
  const deny = (ws, err, ban = false) => { ws.send(JSON.stringify({ t: 'denied', err, ban }), () => {}); ws.close(4003, 'denied'); return null; };

  function chat(s, m) {
    if (typeof m.text !== 'string' || (m.ch !== 'all' && m.ch !== 'ally')) return; const text = m.text.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, ' ').trim().slice(0, CHAT_LEN); if (!text) return;
    const n = world.nations.get(s.nationId); if (!s.chatOk()) return diplo.banner(world, n, 'Yavaş ol komutan', 'Çok hızlı mesaj gönderiyorsun.', 'bad');
    const c = { time: world.time, from: n.id, name: s.name, color: n.color, ch: m.ch, text };
    if (m.ch === 'all') { world.chat.push(c); if (world.chat.length > CHAT_MAX) world.chat.shift(); return all({ t: 'chat', c }); }
    for (const o of world.sessions.values()) if (o === s || relStatus(world, s.nationId, o.nationId) === 'ally') o.send({ t: 'chat', c });
  }
  function onMessage(s, m) {
    if (Object.hasOwn(CLEAN, m.t)) { const c = CLEAN[m.t](m); if (c) sim[SIM_FN[m.t]](world, s, c); return; }
    if (m.t === 'ping') return s.send({ t: 'pong', c: num(m.c, 1e15) ? m.c : 0, time: world.time });
    if (m.t === 'chat') return chat(s, m);
    if (m.t === 'act') {
      const id = num(m.id, 1e15) ? m.id : 0; if (!s.actOk()) return s.send({ t: 'res', id, ok: false, err: 'Çok hızlı işlem yapıyorsun, biraz bekle' });
      const r = m.a === 'admin' ? (admin ? admin.handle(s, m.args) : { ok: false, err: 'Yönetim kapalı' }) : act(world, world.nations.get(s.nationId), m.a, m.args, s); s.send({ t: 'res', id, ok: !!r.ok, err: r.err, data: r.data });
    }
  }
  function onConnection(ws, req) {
    const ip = clientIp(req, trustProxy);
    let s = null, dropped = 0; const flow = bucket(160, 320); ws.alive = true;
    const timer = setTimeout(() => { if (!s) ws.terminate(); }, AUTH_WAIT);
    ws.on('pong', () => { ws.alive = true; }); ws.on('error', () => {}); ws.on('close', () => { clearTimeout(timer); if (s) guard('kapanış', () => leave(s)); });
    ws.on('message', (buf, bin) => {
      if (ws.readyState !== 1) return; if (!flow()) { if (++dropped > 3000) ws.terminate(); return; }
      let m; try { m = bin ? null : JSON.parse(buf.toString()); } catch { return; } if (!m || typeof m !== 'object' || typeof m.t !== 'string') return;
      if (s) { if (world.sessions.get(s.accountId) === s) guard('ileti ' + m.t.slice(0, 12), () => onMessage(s, m)); return; }
      if (m.t !== 'auth') return; const acc = auth.verify(m.token); if (!acc) return deny(ws, 'Oturum geçersiz.'); const no = bans?.check(acc.id, ip); if (no) return deny(ws, no, true); bans?.seen(acc.id, ip); ws.ip = cleanIp(ip); clearTimeout(timer); s = guard('giriş', () => join(ws, acc, m.token)) || null; if (!s) ws.close();
    });
  }
  return {
    onConnection, flush, snapshots, setAdmin(a) { admin = a; },
    kick(id, why) { const s = world.sessions.get(id); if (!s) return; s.send({ t: 'kicked', err: why }); leave(s); s.ws.close(4001, 'kicked'); },
    kickIp(ip, why) { for (const s of [...world.sessions.values()]) if (s.ws.ip === ip) this.kick(s.accountId, why); },
    /** Oyun sıfırlanırken herkesi çıkarır ve yayın önbelleklerini boşaltır */
    reset(accounts) { for (const s of [...world.sessions.values()]) { s.send({ t: 'reset', accounts }); leave(s); s.ws.close(4010, 'reset'); } nationDirty.clear(); meDirty.clear(); lastNation.clear(); lastSummary.clear(); },
    dropToken(th) { for (const s of [...world.sessions.values()]) if (s.tokenHash === th) { leave(s); s.ws.close(4000, 'logout'); } }, closeAll() { for (const s of [...world.sessions.values()]) { leave(s); s.ws.terminate(); } } };
}
