// Yönetim paneli: tek kullanımlık şifreyle açılır. Şifre sunucu açılırken ve her girişten sonra yenilenir, yalnız sunucu penceresine yazılır; dosyaya ya da istemciye gitmez.
import { createHash, randomInt, timingSafeEqual } from 'node:crypto';
import { createLimiter } from './auth.js';
import { createWorld, islandsOf } from './world.js';
import { initMarket } from './market.js';
import * as rules from './rules.js';
import { banner, makePeace, resetDiplomacy } from './diplomacy.js';
import { resetAI } from './ai/nationAI.js';

const ok = (data) => ({ ok: true, data }), err = (e) => ({ ok: false, err: e }), sum = (s) => createHash('sha256').update(s.normalize('NFKC')).digest();
const WEATHER = ['clear', 'cloudy', 'rain', 'storm'];
const LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789'; // karışan harfler yok: i l o 0 1
const newPass = () => { const c = Array.from({ length: 8 }, () => LETTERS[randomInt(LETTERS.length)]).join(''); return `${c.slice(0, 4)}-${c.slice(4)}`; }, plain = (p) => p.toLowerCase().replace(/[^a-z0-9]/g, '');

/** Dünyayı yerinde sıfırlar: aynı world nesnesi sürer, içi yenilenir. keep: [{accountId, name, color, emblem}] yeniden kurulacak oyuncu devletleri */
export function resetWorld(world, keep = []) {
  const { out, simApi, time, sessions } = world; for (const k of Object.keys(world)) delete world[k];
  Object.assign(world, createWorld(), { out, simApi, time, sessions, startedAt: time, news: [], chat: [], perf: { ms: 0, max: 0, skipped: 0 } }); resetAI(world); resetDiplomacy(world); initMarket(world);
  for (const k of keep) rules.createNation(world, { ...k, isAI: false, personality: null }); rules.ensureAICount(world);
}

/** tell(şifre, girenAd|null): yeni şifreyi sunucu penceresine yazar. adminPassword verilirse sabit şifre olarak kullanılır ve ekrana basılmaz. */
export function createAdmin({ world, db, net, bans, tell, log = console.log, adminPassword = '' }) {
  const fixedPass = typeof adminPassword === 'string' && adminPassword.trim() ? adminPassword.trim() : '';
  let pass = fixedPass || newPass();
  const show = () => { if (fixedPass) log('  Yönetim paneli : Tablet > Yönetim (ADMIN_PASSWORD ortam değişkeni ile ayarlı)'); else tell(pass, null); };
  const bad = createLimiter(5, 300), badAll = createLimiter(30, 300);
  const main = (id) => { const n = Number.isSafeInteger(id) ? world.nations.get(id) : null; return n && !n.owner ? n : null; };
  const state = () => ({
    players: db.accounts().map((a) => { const n = [...world.nations.values()].find((x) => x.accountId === a.id); return { id: a.id, name: a.name, online: world.sessions.has(a.id), nation: n?.id || 0, title: n?.name || '', money: Math.round(n?.money || 0), islands: n ? islandsOf(world, n).length : 0 }; }),
    nations: world.nations.size, wars: [...world.relations.values()].filter((r) => r.status === 'war').length, weather: world.weather.type, upMin: Math.round((world.time - (world.startedAt || world.time)) / 60), ms: Math.round((world.perf?.ms || 0) * 10) / 10, backups: db.backups().slice(0, 5), bans: bans.list(),
  });
  const OPS = {
    state: () => ok(state()),
    /** amount eksi olabilir */
    money(s, { nation, amount }) { const maxAmt = Number.isFinite(rules.MAX_AMOUNT) ? rules.MAX_AMOUNT : Number.MAX_SAFE_INTEGER; const n = main(nation); if (!n || n.isAI || n.eliminated || n.accountId == null) return err('Oyuncu bulunamadı'); if (!Number.isSafeInteger(amount) || !amount || Math.abs(amount) > maxAmt) return err('Geçersiz miktar'); rules.addMoney(world, n, amount); banner(world, n, amount > 0 ? 'Yönetimden para geldi' : 'Yönetim para aldı', `${Math.abs(amount)} $`, 'money'); return ok(state()); },
    kick(s, { account }) { const t = world.sessions.get(account); if (!t) return err('Oyuncu çevrimiçi değil'); if (t === s) return err('Kendini atamazsın'); net.kick(account, 'Yönetici seni oyundan çıkardı.'); return ok(state()); },
    /** Oyuncuyu çıkarır ve girişini engeller. hours 0: süresiz ; device: son kullandığı cihaz da engellenir */
    ban(s, { account, hours, reason, device }) {
      const a = Number.isSafeInteger(account) ? db.accountById(account) : null; if (!a) return err('Oyuncu bulunamadı'); if (a.id === s.accountId) return err('Kendini yasaklayamazsın'); if (!Number.isSafeInteger(hours) || hours < 0 || hours > 24 * 365) return err('Geçersiz süre');
      const why = typeof reason === 'string' ? reason.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, ' ').trim().slice(0, 100) : ''; let ip = device === true ? bans.ipOf(a.id) : ''; if (ip && ip === bans.ipOf(s.accountId)) ip = ''; // yöneticinin kendi cihazı
      const text = bans.add({ id: a.id, name: a.name, hours, reason: why, ip }); net.kick(a.id, text); if (ip) net.kickIp(ip, 'Bu cihaz yasaklandı.'); return ok({ ...state(), device: !!ip });
    },
    unban(s, { account }) { return Number.isSafeInteger(account) && bans.remove(account) ? ok(state()) : err('Yasak bulunamadı'); },
    say(s, { text }) { if (typeof text !== 'string') return err('Duyuru boş'); const t = text.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, ' ').trim().slice(0, 160); if (!t) return err('Duyuru boş'); world.out.all({ t: 'banner', title: 'Duyuru', text: t, kind: 'info' }); return ok(); },
    weather(s, { type }) { if (!WEATHER.includes(type)) return err('Bilinmeyen hava'); world.weather = { type, wind: world.weather.wind, until: world.time + 600 }; world.out.all({ t: 'weather', weather: world.weather }); return ok(state()); },
    peace() { let k = 0; for (const [key, r] of [...world.relations]) { if (r.status !== 'war') continue; const [a, b] = key.split(':').map((i) => world.nations.get(+i)); if (a && b) { makePeace(world, a, b); k++; } } return ok({ ...state(), ended: k }); },
    backup() { return ok({ ...state(), file: db.backup() }); },
    /** Bütün oyunu baştan başlatır. Önce yedek alır; yedek alınamazsa hiçbir şey silinmez */
    reset(s, { confirm, accounts }) {
      if (confirm !== 'SIFIRLA') return err('Onay için SIFIRLA yaz'); if (world.resetting) return err('Sıfırlama sürüyor'); const file = db.backup(), wipe = accounts === true; world.resetting = true;
      setTimeout(() => { // yanıt gitsin diye bir an sonra
        try {
          const keep = wipe ? [] : db.accounts().map((a) => { const n = [...world.nations.values()].find((x) => x.accountId === a.id); return n && { accountId: a.id, name: n.name, color: n.color, emblem: n.emblem }; }).filter(Boolean);
          net.reset(wipe); resetWorld(world, keep); db.wipe(world, wipe); log(`[yönetim] oyun sıfırlandı${wipe ? ', hesaplar silindi' : ''}. Yedek: ${file}`);
        } catch (e) { console.error('[yönetim] sıfırlama yarıda kaldı. Yedek:', file, e); } finally { delete world.resetting; }
      }, 250); return ok({ file });
    },
  };
  return {
    show,
    handle(s, args) {
      const g = args && typeof args === 'object' && !Array.isArray(args) ? args : {}; if (g.op === 'login') {
        if (bad.blocked(s.accountId) || badAll.blocked('*')) return err('Çok fazla yanlış deneme. Birkaç dakika bekle');
        const raw = typeof g.pass === 'string' ? g.pass.slice(0, 200) : '';
        const good = fixedPass ? (!!raw && timingSafeEqual(sum(raw), sum(fixedPass))) : (!!raw && timingSafeEqual(sum(plain(raw)), sum(plain(pass))));
        if (!good) { bad.hit(s.accountId); badAll.hit('*'); return err(fixedPass ? 'Şifre yanlış.' : 'Şifre yanlış. Geçerli şifre sunucu penceresinde yazar'); }
        bad.clear(s.accountId); s.admin = true;
        if (fixedPass) log(`[yönetim] ${s.name} panele girdi.`);
        else { pass = newPass(); tell(pass, s.name); }
        return ok(state());
      }
      if (!s.admin) return err('Önce yönetim şifresini gir'); if (!Object.hasOwn(OPS, g.op)) return err('Bilinmeyen işlem');
      try { return OPS[g.op](s, g); } catch (e) { console.error('[yönetim]', g.op, e); return err('İşlem yapılamadı'); }
    },
  };
}
