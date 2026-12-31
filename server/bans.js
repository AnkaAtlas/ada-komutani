// Yasaklar: hesap (acc) ve cihaz adresi (ip). Veri tabanında durur, sunucu yeniden açılınca sürer.
/** Yerel adresleri tek biçime indirir */
export const cleanIp = (a) => String(a || '').replace(/^::ffff:/i, '');
export const isLocal = (ip) => ip === '' || ip === '::1' || ip.startsWith('127.');
const firstHeaderIp = (v) => {
  const raw = Array.isArray(v) ? v[0] : v;
  if (typeof raw !== 'string') return '';
  const first = raw.split(',')[0].trim().replace(/^\[|\]$/g, '');
  if (!first || first.length > 64 || /[\s\u0000-\u001f]/.test(first)) return '';
  return cleanIp(first);
};
/** İstemci IP adresini çıkarır. trustProxy açıksa X-Forwarded-For / X-Real-IP / CF-Connecting-IP başlıklarını dikkate alır. */
export function clientIp(req, trustProxy = false) {
  if (trustProxy && req?.headers) {
    const h = req.headers;
    const forwarded = firstHeaderIp(h['x-forwarded-for']) || firstHeaderIp(h['x-real-ip']) || firstHeaderIp(h['cf-connecting-ip']);
    if (forwarded) return forwarded;
  }
  return cleanIp(req?.socket?.remoteAddress || '');
}

export function createBans(db) {
  db.raw.exec('CREATE TABLE IF NOT EXISTS bans(kind TEXT NOT NULL, key TEXT NOT NULL, account_id INTEGER NOT NULL, name TEXT NOT NULL, reason TEXT NOT NULL, until REAL NOT NULL, at REAL NOT NULL, PRIMARY KEY(kind, key))');
  const q = { put: db.raw.prepare('INSERT OR REPLACE INTO bans VALUES(?,?,?,?,?,?,?)'), get: db.raw.prepare('SELECT * FROM bans WHERE kind=? AND key=? AND (until=0 OR until>?)'), all: db.raw.prepare('SELECT * FROM bans WHERE until=0 OR until>? ORDER BY at DESC'), del: db.raw.prepare('DELETE FROM bans WHERE account_id=?'), prune: db.raw.prepare('DELETE FROM bans WHERE until>0 AND until<=?') };
  const now = () => Date.now() / 1000, lastIp = new Map(); // hesap id -> bu açılışta son görülen cihaz adresi
  const text = (b) => `${b.kind === 'ip' ? 'Bu cihaz yasaklandı' : 'Bu oyundan yasaklandın'}${b.until ? `. Yasak ${new Date(b.until * 1000).toLocaleString('tr-TR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })} tarihinde bitiyor` : ' (süresiz)'}.${b.reason ? ` Neden: ${b.reason}` : ''}`;
  return {
    seen(id, ip) { ip = cleanIp(ip); if (!isLocal(ip)) lastIp.set(id, ip); }, ipOf: (id) => lastIp.get(id) || '',
    /** Yasaklıysa gösterilecek açıklama, değilse null */
    check(id, ip) { ip = cleanIp(ip); const t = now(), b = (id ? q.get.get('acc', String(id), t) : null) || (isLocal(ip) ? null : q.get.get('ip', ip, t)); return b ? text(b) : null; },
    /** hours 0: süresiz ; ip boşsa yalnız hesap */
    add({ id, name, hours, reason, ip }) { const t = now(), until = hours ? t + hours * 3600 : 0; q.prune.run(t); q.del.run(id); q.put.run('acc', String(id), id, name, reason, until, t); if (ip && !isLocal(ip)) q.put.run('ip', ip, id, name, reason, until, t); return text({ kind: 'acc', until, reason }); },
    remove: (id) => Number(q.del.run(id).changes) > 0,
    /** Hesap başına tek satır; adresler panele gönderilmez */
    list() { const m = new Map(); for (const b of q.all.all(now())) { const o = m.get(b.account_id) || { account: b.account_id, name: b.name, reason: b.reason, until: b.until, device: false }; if (b.kind === 'ip') o.device = true; m.set(b.account_id, o); } return [...m.values()]; },
  };
}
