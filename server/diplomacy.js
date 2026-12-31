// İlişki geçişleri: ittifak, düşmanlık, savaş, barış ve müttefik asker talepleri. Her geçiş rel yayını + gerekiyorsa haber ve banner üretir.
import { WAR_PREP, AI_PERSONALITIES, UNITS, MAX_SAFE_AMOUNT } from '../shared/config.js';
import { relKey, relation, relStatus, isShielded, isOnline, rootOf, isActiveAI } from './world.js';
import { repChange } from './rules.js';
import { marketImpact } from './market.js';

export const OFFER_LIFE = 120, OFFER_COOLDOWN = 60, REJECT_COOLDOWN = 180, TRUCE = 180, MAX_ALLIES = null, AFK_CEASEFIRE = 600;
export const TROOP_REQ_LIFE = 180, TROOP_REQ_COOLDOWN = 45, TROOP_REQ_REJECT_COOLDOWN = 90;
const ok = (data) => ({ ok: true, data }), err = (e) => ({ ok: false, err: e });
export const resetDiplomacy = (world) => { cools.delete(world); world.troopRequests?.clear?.(); };
const cools = new WeakMap(); // world -> Map("tür:kimden:kime" -> bitiş)
const coolMap = (w) => { let m = cools.get(w); if (!m) cools.set(w, m = new Map()); return m; };
const cooling = (w, k) => Math.max(0, Math.ceil((coolMap(w).get(k) || 0) - w.time));
const setCool = (w, k, s) => coolMap(w).set(k, w.time + s);
const reqMap = (w) => (w.troopRequests instanceof Map ? w.troopRequests : (w.troopRequests = new Map()));
let aiTroopHandler = null;
export function setTroopRequestHandler(fn) { const prev = aiTroopHandler; aiTroopHandler = typeof fn === 'function' ? fn : null; return prev; }

export function setRel(world, a, b, patch) {
  const k = relKey(a, b), r = { status: 'peace', since: world.time, warAt: 0, by: 0, offer: null, ...world.relations.get(k), ...patch };
  world.relations.set(k, r); world.dirtyRel = true; world.out.all({ t: 'rel', k, r }); return r;
}
export const banner = (world, n, title, text, kind = 'info') => { n = rootOf(world, n); if (n && !n.isAI && n.accountId != null) world.out.to(n.accountId, { t: 'banner', title, text, kind }); };
/** Belirli durumdaki devletlerin listesi */
export function withStatus(world, id, status) {
  const o = []; for (const [k, r] of world.relations) if (r.status === status) { const i = k.indexOf(':'), a = +k.slice(0, i), b = +k.slice(i + 1); if (a === id) o.push(b); else if (b === id) o.push(a); } return o;
}
const loyalty = (n) => AI_PERSONALITIES[n.personality]?.loyalty ?? 0.5;

function ally(world, n, to) {
  const r = relation(world, n.id, to.id);
  if (r.status === 'ally') return err('Zaten müttefiksiniz');
  if (r.status === 'war') return err('Savaştayken ittifak kurulamaz; önce barış yap');
  if (r.status === 'enemy') return err('Aranızda düşmanlık var; önce onu kaldır');
  if (r.offer?.from === to.id && r.offer.type === 'ally') return accept(world, n, to);
  if (r.offer) return err('Teklifin zaten yanıt bekliyor');
  const c = cooling(world, `ally:${n.id}:${to.id}`); if (c) return err(`Bu devlete yeniden teklif için ${c} sn bekle`);
  if (MAX_ALLIES != null && withStatus(world, n.id, 'ally').length >= MAX_ALLIES) return err(`En çok ${MAX_ALLIES} müttefikin olabilir`);
  setCool(world, `ally:${n.id}:${to.id}`, OFFER_COOLDOWN);
  setRel(world, n.id, to.id, { offer: { type: 'ally', from: n.id, at: world.time } });
  banner(world, to, 'İttifak teklifi', `${n.name} seninle ittifak kurmak istiyor. Yanıtını Diplomasi ekranından ver.`, 'ally');
  return ok();
}
export function accept(world, n, from) {
  const r = relation(world, n.id, from.id), o = r.offer; if (!o || o.from !== from.id) return err('Bu devletten bekleyen bir teklif yok');
  if (o.type === 'peace') { makePeace(world, n, from); return ok(); }
  if (MAX_ALLIES != null && withStatus(world, n.id, 'ally').length >= MAX_ALLIES) return err(`En çok ${MAX_ALLIES} müttefikin olabilir`);
  if (MAX_ALLIES != null && withStatus(world, from.id, 'ally').length >= MAX_ALLIES) return err('Karşı tarafın müttefik sınırı dolmuş');
  setRel(world, n.id, from.id, { status: 'ally', since: world.time, warAt: 0, by: 0, offer: null });
  repChange(world, n, 2); repChange(world, from, 2);
  world.out.news(`${from.name} ile ${n.name} ittifak kurdu.`, 'ally', [n.id, from.id]);
  banner(world, from, 'İttifak kuruldu', `${n.name} teklifini kabul etti.`, 'ally'); banner(world, n, 'İttifak kuruldu', `${from.name} artık müttefikin.`, 'ally');
  return ok();
}
export function reject(world, n, from) {
  const r = relation(world, n.id, from.id); if (!r.offer || r.offer.from !== from.id) return err('Bu devletten bekleyen bir teklif yok');
  setCool(world, `${r.offer.type}:${from.id}:${n.id}`, REJECT_COOLDOWN);
  banner(world, from, 'Teklif reddedildi', `${n.name} ${r.offer.type === 'ally' ? 'ittifak' : 'barış'} teklifini geri çevirdi.`, 'info');
  setRel(world, n.id, from.id, { offer: null }); return ok();
}
function breakAlly(world, n, to) {
  if (relStatus(world, n.id, to.id) !== 'ally') return err('Bu devletle ittifakın yok');
  setRel(world, n.id, to.id, { status: 'peace', since: world.time, by: 0, warAt: 0, offer: null }); repChange(world, n, -5);
  world.out.news(`${n.name}, ${to.name} ile ittifakını bozdu.`, 'ally', [n.id, to.id]);
  banner(world, to, 'İttifak bozuldu', `${n.name} ittifaktan ayrıldı.`, 'bad'); return ok();
}
function enemy(world, n, to) {
  const st = relStatus(world, n.id, to.id);
  if (st === 'war') return err('Zaten savaştasınız'); if (st === 'enemy') return err('Zaten düşmansınız');
  repChange(world, n, st === 'ally' ? -15 : -1);
  setRel(world, n.id, to.id, { status: 'enemy', since: world.time, by: n.id, warAt: 0, offer: null });
  world.out.news(`${n.name}, ${to.name} devletini düşman ilan etti.`, 'war', [n.id, to.id]);
  banner(world, to, 'Düşman ilan edildin', `${n.name} seni düşman ilan etti. Birlikleriniz artık her yerde çatışabilir.`, 'war'); return ok();
}
function unenemy(world, n, to) {
  const r = relation(world, n.id, to.id); if (r.status !== 'enemy') return err('Bu devlet düşman listende değil');
  if (r.by !== n.id) return err('Düşmanlığı karşı taraf ilan etti; barış teklif edebilirsin');
  setRel(world, n.id, to.id, { status: 'peace', since: world.time, by: 0, offer: null });
  world.out.news(`${n.name}, ${to.name} ile düşmanlığı bitirdi.`, 'peace', [n.id, to.id]); return ok();
}

/** Savaş durumunu kurar (denetimsiz). by: ilan eden/katılan taraf */
function startWar(world, n, to, warAt = world.time + WAR_PREP) {
  if (n.shieldUntil > world.time) { n.shieldUntil = 0; world.out.nation(n); world.out.me(n); }
  world.dirty.add(n.id); setRel(world, n.id, to.id, { status: 'war', since: world.time, warAt, by: n.id, offer: null }); marketImpact(world, 'war');
}
export function warBlock(world, n, to) {
  const r = relation(world, n.id, to.id);
  if (r.status === 'war') return 'Bu devletle zaten savaştasın';
  if (!isOnline(world, to)) return `${to.name} şu an çevrimdışı; üssü koruma altında`;
  if (isShielded(world, to)) return `${to.name} koruma kalkanı altında (${Math.ceil((to.shieldUntil - world.time) / 60)} dk kaldı)`;
  if (r.truceUntil > world.time) return `Ateşkes sürüyor; ${Math.ceil(r.truceUntil - world.time)} sn sonra savaş ilan edebilirsin`;
  return null;
}
function war(world, n, to) {
  const no = warBlock(world, n, to); if (no) return err(no);
  const betrayed = relStatus(world, n.id, to.id) === 'ally', wasEnemy = relStatus(world, n.id, to.id) === 'enemy';
  const mine = withStatus(world, n.id, 'ally').filter((i) => i !== to.id), theirs = withStatus(world, to.id, 'ally').filter((i) => i !== n.id);
  startWar(world, n, to); repChange(world, n, betrayed ? -30 : wasEnemy ? 0 : -3);
  world.out.news(betrayed ? `İHANET! ${n.name}, müttefiki ${to.name} devletine savaş açtı!` : `${n.name}, ${to.name} devletine savaş ilan etti!`, 'war', [n.id, to.id]);
  banner(world, to, betrayed ? 'Müttefikin sana ihanet etti!' : 'Savaş ilanı!', `${n.name} sana savaş açtı. Çatışma ${WAR_PREP} sn sonra başlıyor, savunmanı hazırla!`, 'war');
  banner(world, n, 'Savaş ilan ettin', `${to.name} ile çatışma ${WAR_PREP} sn sonra başlıyor.${betrayed ? ' İhanet itibarını 30 puan düşürdü.' : ''}`, 'war');
  // Saldıranın müttefikleri: ihanete ya da ortak müttefike saldırıya tepki gösterir.
  for (const id of mine) {
    const a = world.nations.get(id); if (!a || a.eliminated) continue; const shared = theirs.includes(id);
    if (!betrayed && !shared) continue;
    if (isActiveAI(world, a)) { if (shared ? loyalty(a) > 0.2 : Math.random() < 0.3 + loyalty(a) * 0.6) breakAlly(world, a, n), repChange(world, a, 5); }
    else if (!a.isAI) banner(world, a, betrayed ? 'Müttefikin ihanet etti' : 'Müttefiklerin savaşta', `${n.name}, ${to.name} devletine saldırdı. İttifakını gözden geçir.`, 'war');
  }
  // Savunma çağrısı. İnsana karşı en çok bir AI müttefik katılır.
  let joined = 0; const cap = n.isAI ? 3 : 1;
  for (const id of theirs) {
    const a = world.nations.get(id); if (!a || a.eliminated || relStatus(world, id, n.id) === 'war') continue;
    if (!isActiveAI(world, a)) { if (!a.isAI) banner(world, a, 'Müttefikin saldırıya uğradı', `${n.name}, müttefikin ${to.name} devletine savaş açtı. Savaş ilan ederek yardım edebilirsin.`, 'war'); continue; }
    if (joined >= cap || relStatus(world, id, n.id) === 'ally' || isShielded(world, n) || Math.random() > loyalty(a) * (0.5 + to.reputation / 160)) continue;
    joined++; startWar(world, a, n, world.time + WAR_PREP + 10); repChange(world, a, 2);
    world.out.news(`${a.name}, müttefiki ${to.name} için ${n.name} devletine karşı savaşa girdi.`, 'war', [a.id, n.id, to.id]);
    banner(world, n, 'Yeni cephe', `${a.name}, ${to.name} safında savaşa katıldı.`, 'war'); banner(world, to, 'Yardım geliyor', `Müttefikin ${a.name} savaşa katıldı.`, 'ally');
  }
  return ok({ warAt: relation(world, n.id, to.id).warAt });
}
/** Savaşı ya da düşmanlığı bitirir, kısa ateşkes koyar. */
export function makePeace(world, a, b, text) {
  const was = relStatus(world, a.id, b.id); setRel(world, a.id, b.id, { status: 'peace', since: world.time, warAt: 0, by: 0, offer: null, truceUntil: world.time + TRUCE });
  if (was === 'war') marketImpact(world, 'peace');
  if (text !== null) { world.out.news(text || `${a.name} ile ${b.name} barış yaptı.`, 'peace', [a.id, b.id]); banner(world, a, 'Barış', `${b.name} ile barış sağlandı.`, 'peace'); banner(world, b, 'Barış', `${a.name} ile barış sağlandı.`, 'peace'); }
}
function peace(world, n, to) {
  const r = relation(world, n.id, to.id); if (r.status !== 'war' && r.status !== 'enemy') return err('Zaten barış içindesiniz');
  if (r.offer?.from === to.id && r.offer.type === 'peace') return accept(world, n, to);
  if (r.offer) return err('Barış teklifin yanıt bekliyor');
  const c = cooling(world, `peace:${n.id}:${to.id}`); if (c) return err(`Yeniden barış teklifi için ${c} sn bekle`);
  setCool(world, `peace:${n.id}:${to.id}`, OFFER_COOLDOWN);
  setRel(world, n.id, to.id, { offer: { type: 'peace', from: n.id, at: world.time } });
  banner(world, to, 'Barış teklifi', `${n.name} barış istiyor. Yanıtını Diplomasi ekranından ver.`, 'peace'); return ok();
}

const OPS = { ally, accept, reject, breakAlly, enemy, unenemy, war, peace };
export function diploAct(world, nation, a, otherId) {
  const raw = Number.isSafeInteger(otherId) ? world.nations.get(otherId) : null;
  const o = raw ? rootOf(world, raw) : null; // fethedilmiş ada için muhatap sahibidir
  if (!o) return err('Böyle bir devlet yok');
  if ((nation.eliminated && !nation.owner) || (o.eliminated && !o.owner) || (raw.eliminated && !raw.owner)) return err('Bu devlet yok edildi');
  if (o.id === nation.id) return err('Bunu kendi devletine yapamazsın');
  return OPS[a](world, nation, o);
}
export const DIPLO_OPS = new Set(Object.keys(OPS));

// ---------- Müttefik asker talepleri ----------
const activeNation = (world, n) => !!n && !n.eliminated && (!n.isAI || isActiveAI(world, n));

/** Bir devletin bekleyen gelen/giden asker talepleri (JSON-güvenli) */
export function troopRequestsFor(world, nationId) {
  const incoming = [], outgoing = [], m = world.troopRequests;
  if (m instanceof Map) {
    for (const r of m.values()) {
      if (r.expiresAt <= world.time) continue;
      if (r.to === nationId) incoming.push({ ...r });
      else if (r.from === nationId) outgoing.push({ ...r });
    }
  }
  return { incoming, outgoing };
}

/** Müttefikten asker talep eder (oyuncu -> AI, oyuncu -> oyuncu, AI -> oyuncu). */
export function createTroopRequest(world, fromNation, toNation, unit = 'rifleman', count = 1, reason = '') {
  const from = rootOf(world, fromNation), to = rootOf(world, toNation);
  if (!from || !to) return err('Böyle bir devlet yok');
  if (!activeNation(world, from) || !activeNation(world, to)) return err('Bu devlet yok edildi');
  if (from.id === to.id) return err('Kendi devletinden asker talep edemezsin');
  if (relStatus(world, from.id, to.id) !== 'ally') return err('Yalnız müttefiklerinden asker talep edebilirsin');
  const uKey = unit === 'soldier' ? 'rifleman' : unit;
  if (typeof uKey !== 'string' || !Object.hasOwn(UNITS, uKey) || !UNITS[uKey].from) return err('Bilinmeyen birlik');
  if (!Number.isSafeInteger(count) || count < 1 || count > MAX_SAFE_AMOUNT) return err('Geçersiz miktar');
  const cKey = `req:${from.id}:${to.id}`, cd = cooling(world, cKey);
  if (cd) return err(`Bu müttefikten yeniden asker istemek için ${cd} sn bekle`);
  const m = reqMap(world);
  for (const r of m.values()) if (r.from === from.id && r.to === to.id && r.expiresAt > world.time) return err('Bu müttefikte zaten bekleyen bir asker talebin var');
  const cleanReason = typeof reason === 'string' ? reason.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 140) : '';

  if (isActiveAI(world, to)) {
    setCool(world, cKey, TROOP_REQ_COOLDOWN);
    const fn = world.aiApi?.onTroopRequest || aiTroopHandler;
    if (!fn) {
      const msg = `${to.name} şu an asker gönderecek durumda değil.`;
      banner(world, from, 'Asker talebi reddedildi', msg, 'info');
      return ok({ status: 'declined', accepted: false, sent: 0, unit: uKey, message: msg });
    }
    const res = fn(world, to, from, uKey, count, cleanReason) || { accepted: false, sent: 0 };
    const sent = Number.isSafeInteger(res.sent) && res.sent > 0 ? res.sent : 0;
    const sentUnit = typeof res.unit === 'string' && Object.hasOwn(UNITS, res.unit) ? res.unit : uKey;
    const msg = res.message || (sent > 0 ? `${to.name}, ${sent} ${UNITS[sentUnit].name} gönderdi.` : `${to.name} asker talebini reddetti.`);
    if (sent > 0) {
      banner(world, from, 'Müttefik desteği', msg, 'ally');
      world.out.news(`${to.name}, müttefiki ${from.name} devletine ${sent} ${UNITS[sentUnit].name} gönderdi.`, 'ally', [to.id, from.id]);
      return ok({ status: 'sent', accepted: true, sent, unit: sentUnit, message: msg, ...(res.raidId ? { raidId: res.raidId } : {}) });
    }
    banner(world, from, 'Asker talebi reddedildi', msg, 'info');
    return ok({ status: 'declined', accepted: false, sent: 0, unit: sentUnit, message: msg });
  }

  const id = (world.nextTroopReqId = (world.nextTroopReqId || 0) + 1);
  const req = { id, from: from.id, fromName: from.name, fromAI: !!from.isAI, to: to.id, toName: to.name, unit: uKey, count, reason: cleanReason, createdAt: world.time, expiresAt: world.time + TROOP_REQ_LIFE };
  m.set(id, req); setCool(world, cKey, TROOP_REQ_COOLDOWN);
  world.out.me(to); if (!from.isAI) world.out.me(from);
  banner(world, to, 'Asker talebi', `${from.name} senden ${count} ${UNITS[uKey].name} istiyor${cleanReason ? ` (${cleanReason})` : ''}. Diplomasi ekranından yanıtla.`, 'ally');
  return ok({ status: 'pending', request: { ...req } });
}

/** Gelen asker talebini kabul eder (birlikleri sevk eder) ya da reddeder. */
export function respondTroopRequest(world, nation, { id, accept } = {}) {
  const n = rootOf(world, nation);
  if (!activeNation(world, n)) return err('Bu devlet yok edildi');
  const m = reqMap(world), req = Number.isSafeInteger(id) ? m.get(id) : null;
  if (!req || req.to !== n.id) return err('Böyle bir asker talebi yok');
  if (typeof accept !== 'boolean') return err('Geçersiz yanıt');
  const from = rootOf(world, world.nations.get(req.from));
  if (req.expiresAt <= world.time || !activeNation(world, from) || relStatus(world, n.id, from.id) !== 'ally') {
    m.delete(id); world.out.me(n); if (from && !from.isAI) world.out.me(from);
    return err('Bu asker talebi artık geçersiz');
  }
  if (!accept) {
    m.delete(id); setCool(world, `req:${from.id}:${n.id}`, TROOP_REQ_REJECT_COOLDOWN);
    if (from.isAI && from.brain?.mood) from.brain.mood[n.id] = Math.max(-1, (from.brain.mood[n.id] || 0) - 0.08);
    world.out.me(n); if (!from.isAI) world.out.me(from);
    banner(world, from, 'Asker talebi reddedildi', `${n.name}, ${req.count} ${UNITS[req.unit].name} talebini reddetti.`, 'info');
    world.aiApi?.onTroopRequestResult?.(world, from, n, req, false);
    return ok({ accepted: false, id });
  }
  const have = n.units[req.unit] || 0;
  if (have < req.count) return err(`Stokta yeterli ${UNITS[req.unit].name} yok (${req.count} gerekli)`);
  let raidId = null;
  if (world.simApi) {
    const r = world.simApi.simAct(world, n, 'aid', { to: from.id, units: { [req.unit]: req.count } }, null);
    if (!r?.ok) return err(r?.err || 'Asker gönderilemedi');
    raidId = r.data?.id || null;
  } else {
    n.units[req.unit] = have - req.count; if (n.units[req.unit] <= 0) delete n.units[req.unit];
    from.units[req.unit] = (from.units[req.unit] || 0) + req.count;
    world.dirty.add(n.id); world.dirty.add(from.id);
  }
  m.delete(id); repChange(world, n, 1);
  if (from.isAI && from.brain?.mood) from.brain.mood[n.id] = Math.min(1, (from.brain.mood[n.id] || 0) + 0.25);
  world.out.me(n); if (!from.isAI) world.out.me(from);
  world.out.news(`${n.name}, müttefiki ${from.name} devletine ${req.count} ${UNITS[req.unit].name} gönderdi.`, 'ally', [n.id, from.id]);
  banner(world, from, 'Asker takviyesi yolda', `${n.name} talebini kabul etti ve ${req.count} ${UNITS[req.unit].name} gönderdi.`, 'ally');
  world.aiApi?.onTroopRequestResult?.(world, from, n, req, true);
  return ok({ accepted: true, id, sent: req.count, unit: req.unit, ...(raidId ? { raidId } : {}) });
}

/** Teklif zaman aşımı, asker talebi temizliği ve çevrimdışı taraf için ateşkes. ~1 sn'de bir çağrılır. */
export function stepDiplomacy(world) {
  for (const [k, r] of [...world.relations]) {
    const [aId, bId] = k.split(':').map(Number), a = world.nations.get(aId), b = world.nations.get(bId);
    if (!a || !b || a.eliminated || b.eliminated) { world.relations.delete(k); world.dirtyRel = true; continue; }
    if (r.offer && world.time - r.offer.at > OFFER_LIFE) setRel(world, aId, bId, { offer: null });
    if (r.status !== 'war') continue;
    const gone = [a, b].find((n) => !isOnline(world, n) && world.time - Math.max(n.lastOnline || 0, r.since, world.startedAt || 0) > AFK_CEASEFIRE);
    if (gone) makePeace(world, a, b, `${gone.name} yokken savaş donduruldu: ${a.name} ile ${b.name} arasında ateşkes.`);
  }
  if (world.troopRequests instanceof Map && world.troopRequests.size) {
    for (const [id, r] of [...world.troopRequests]) {
      const from = world.nations.get(r.from), to = world.nations.get(r.to);
      if (world.time >= r.expiresAt || !activeNation(world, from) || !activeNation(world, to) || relStatus(world, r.from, r.to) !== 'ally') {
        world.troopRequests.delete(id);
        if (to && !to.isAI) world.out.me(to);
        if (from && !from.isAI) world.out.me(from);
      }
    }
  }
  const m = coolMap(world); if (m.size > 500) for (const [k, t] of m) if (t < world.time) m.delete(k);
}
