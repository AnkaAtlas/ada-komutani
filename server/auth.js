// Hesap uçları: kayıt, giriş, çıkış. Şifre scrypt, jeton özeti DB'de.
import { randomBytes, scrypt, timingSafeEqual, createHash } from 'node:crypto';
import { NATION_COLORS, AI_PER_PLAYER } from '../shared/config.js';
import { createNation, ensureAICount, cleanNationName, foldName, freeSlot, nationNameTaken } from './rules.js';
import { clientIp } from './bans.js';

const TOKEN_LIFE = 30 * 24 * 3600, BODY_MAX = 4096;
const NAME_RE = /^[A-Za-z0-9_çğıöşüÇĞİÖŞÜâîûÂÎÛ]{3,16}$/;
const DUMMY_SALT = randomBytes(16), DUMMY_HASH = randomBytes(64);
const derive = (pw, salt) => new Promise((ok, no) => scrypt(pw.normalize('NFKC'), salt, 64, { N: 16384, r: 8, p: 1 }, (e, k) => (e ? no(e) : ok(k))));
export const tokenHash = (t) => createHash('sha256').update(t).digest('hex');
const fail = (status, err) => Object.assign(new Error(err), { status, err });

/** Kayan pencere: anahtar başına window sn içinde en çok max deneme. */
export function createLimiter(max, windowSec) {
  const m = new Map();
  const live = (k, now) => { const l = (m.get(k) || []).filter((t) => t > now - windowSec); if (l.length) m.set(k, l); else m.delete(k); return l; };
  return {
    blocked: (k, now = Date.now() / 1000) => live(k, now).length >= max,
    hit(k, now = Date.now() / 1000) { const l = live(k, now); l.push(now); m.set(k, l); if (m.size > 5000) for (const x of m.keys()) live(x, now); },
    clear: (k) => m.delete(k),
  };
}

export function createAuth({ world, db, bans = null, onLogout = () => {}, limits = {}, trustProxy = false }) {
  const badLogin = createLimiter(limits.badLogin ?? 10, 60), logins = createLimiter(limits.login ?? 60, 60), registers = createLimiter(limits.register ?? 12, 600);
  const issue = (id) => {
    const t = randomBytes(32).toString('base64url'), now = Date.now() / 1000;
    db.pruneSessions(now); db.addSession(tokenHash(t), id, now, now + TOKEN_LIFE); return t;
  };
  const checkName = (v) => { const s = typeof v === 'string' ? v.normalize('NFC').trim() : ''; if (!NAME_RE.test(s)) throw fail(400, 'Kullanıcı adı 3-16 karakter olmalı; yalnız harf, rakam ve _ kullan.'); return s; };
  const checkPw = (v) => { if (typeof v !== 'string' || v.length < 6) throw fail(400, 'Şifre en az 6 karakter olmalı.'); if (v.length > 128) throw fail(400, 'Şifre en çok 128 karakter olabilir.'); return v; };

  async function register(b, ip) {
    const name = checkName(b.name), pw = checkPw(b.password), key = foldName(name);
    const nation = cleanNationName(b.nation === undefined || b.nation === '' ? name + ' Devleti' : b.nation);
    if (!nation) throw fail(400, 'Devlet adı 3-24 karakter olmalı; harf, rakam ve boşluk kullan.');
    const color = NATION_COLORS.includes(b.color) ? b.color : NATION_COLORS[0];
    const emblem = Number.isInteger(b.emblem) && b.emblem >= 0 && b.emblem < 12 ? b.emblem : 0;
    const check = () => {
      if (db.accountByKey(key)) throw fail(409, 'Bu kullanıcı adı alınmış.');
      if (nationNameTaken(world, nation)) throw fail(409, 'Bu devlet adı kullanılıyor, başka bir ad seç.');
      if (freeSlot(world) < 0) throw fail(503, 'Dünya dolu, yeni ada kalmadı.');
    };
    check(); const no = bans?.check(0, ip); if (no) throw fail(403, no);
    if (registers.blocked(ip)) throw fail(429, 'Çok fazla hesap açıldı. Birkaç dakika sonra yeniden dene.');
    registers.hit(ip);
    const salt = randomBytes(16), hash = await derive(pw, salt);
    check(); // özet alınırken başkası kapmış olabilir
    let made = null;
    try {
      return db.tx(() => {
        const id = db.addAccount(name, key, salt, hash, Date.now() / 1000);
        made = createNation(world, { name: nation, color, emblem, isAI: false, personality: null, accountId: id });
        ensureAICount(world); db.save(world);
        return { token: issue(id), name };
      });
    } catch (e) {
      if (made) { world.nations.delete(made.id); world.slots.delete(made.slot); }
      for (const n of world.nations.values()) world.dirty.add(n.id); // geri alınan AI kayıtları yeniden yazılsın
      throw e;
    }
  }

  async function login(b, ip) {
    const raw = typeof b.name === 'string' ? b.name.trim().slice(0, 40) : '', key = foldName(raw), k = ip + '|' + key;
    if (badLogin.blocked(k) || logins.blocked(ip)) throw fail(429, 'Çok fazla deneme yapıldı. Bir dakika sonra yeniden dene.');
    logins.hit(ip); badLogin.hit(k); // eşzamanlı denemeler de sayılsın diye önce yazılır
    const pw = typeof b.password === 'string' ? b.password.slice(0, 200) : '', acc = db.accountByKey(key);
    const h = await derive(pw, acc ? Buffer.from(acc.salt) : DUMMY_SALT);
    const good = timingSafeEqual(h, acc ? Buffer.from(acc.hash) : DUMMY_HASH) && !!acc;
    if (!good) throw fail(401, 'Kullanıcı adı ya da şifre yanlış.');
    const no = bans?.check(acc.id, ip); if (no) throw fail(403, no); // yalnız doğru şifreyle söylenir
    badLogin.clear(k); db.touchLogin(acc.id, Date.now() / 1000);
    return { token: issue(acc.id), name: acc.name };
  }

  const readBody = (req) => new Promise((ok, no) => {
    let size = 0; const parts = [];
    req.on('data', (c) => { size += c.length; if (size > BODY_MAX) { no(fail(413, 'İstek çok büyük.')); req.removeAllListeners('data'); req.resume(); } else parts.push(c); });
    req.on('error', no); req.on('aborted', () => no(fail(400, 'İstek yarıda kaldı.')));
    req.on('end', () => {
      let j; try { j = JSON.parse(Buffer.concat(parts).toString('utf8')); } catch { return no(fail(400, 'Geçersiz istek.')); }
      if (!j || typeof j !== 'object' || Array.isArray(j)) return no(fail(400, 'Geçersiz istek.')); ok(j);
    });
  });
  const reply = (res, status, body) => { if (res.headersSent) return; res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }); res.end(JSON.stringify(body)); };

  return {
    /** Jeton -> {id,name} | undefined */
    verify: (t) => (typeof t === 'string' && t.length > 20 && t.length < 100 ? db.sessionAccount(tokenHash(t), Date.now() / 1000) : undefined),
    register, login,
    async handle(req, res, path) {
      const ip = clientIp(req, trustProxy) || '?';
      try {
        if (path === '/api/info') {
          if (req.method !== 'GET') throw fail(405, 'Yöntem desteklenmiyor.');
          return reply(res, 200, { players: db.accountCount(), online: world.sessions.size, nations: world.nations.size, aiPerPlayer: AI_PER_PLAYER });
        }
        const op = { '/api/register': register, '/api/login': login, '/api/logout': async (b) => { if (typeof b.token === 'string') { const th = tokenHash(b.token); db.dropSession(th); onLogout(th); } return { ok: true }; } }[path];
        if (!op) throw fail(404, 'Böyle bir uç yok.');
        if (req.method !== 'POST') throw fail(405, 'Yöntem desteklenmiyor.');
        reply(res, 200, await op(await readBody(req), ip));
      } catch (e) {
        if (!e.status) console.error('[hesap]', e);
        reply(res, e.status || 500, { err: e.err || 'Sunucuda beklenmeyen bir hata oldu.' });
      }
    },
  };
}
