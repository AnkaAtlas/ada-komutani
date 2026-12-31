// Ada Komutanı sunucusu: HTTP + WebSocket + 20 Hz oyun döngüsü.
import { createServer } from 'node:http';
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { gzipSync } from 'node:zlib';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { TICK_RATE, SNAP_RATE, UNITS } from '../shared/config.js';
import { createWorld } from './world.js';
import { openDb } from './db.js';
import { createAuth } from './auth.js';
import { createAdmin } from './admin.js';
import { createBans } from './bans.js';
import { createNetServer } from './net.js';
import { stepRules, ensureAICount } from './rules.js';
import { initMarket } from './market.js';
import { stepNationAI } from './ai/nationAI.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..'), STEP = 1 / TICK_RATE, SAVE_EVERY = 5;
const DEFAULT_WS_MAX_PAYLOAD = 64 * 1024 * 1024; // 64 MB: sınırsız ada/bina/ordu durumları WS 1009 hatasına takılmasın
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.map': 'application/json',
  '.webmanifest': 'application/manifest+json; charset=utf-8', '.svg': 'image/svg+xml', '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json', '.bin': 'application/octet-stream', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.png': 'image/png', '.webp': 'image/webp', '.avif': 'image/avif', '.ico': 'image/x-icon', '.woff2': 'font/woff2',
  '.woff': 'font/woff', '.ttf': 'font/ttf', '.wasm': 'application/wasm', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg',
  '.wav': 'audio/wav', '.txt': 'text/plain; charset=utf-8',
};
const ZIP = new Set(['.html', '.js', '.mjs', '.css', '.json', '.svg', '.webmanifest']);
const CACHEABLE_MEDIA = new Set(['.glb', '.gltf', '.bin', '.jpg', '.jpeg', '.png', '.webp', '.avif', '.ico', '.woff2', '.woff', '.ttf', '.mp3', '.ogg', '.wav']);

const envBool = (v) => /^(1|true|yes|on)$/i.test(String(v ?? '').trim());
const envPort = (v, def = 3000) => {
  if (v === undefined || v === '') return def;
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 && n <= 65535 ? n : def;
};
const envBytes = (v, def = DEFAULT_WS_MAX_PAYLOAD) => {
  if (v === undefined || v === '') return def;
  const n = Number(v);
  return Number.isFinite(n) && n >= 1024 ? Math.floor(n) : def;
};
function resolveStorage(dataDirOpt, dbPathOpt) {
  if (dbPathOpt !== undefined && dbPathOpt !== null && String(dbPathOpt).trim()) {
    const dbPath = resolve(String(dbPathOpt).trim());
    const dataDir = dataDirOpt ? resolve(String(dataDirOpt).trim()) : dirname(dbPath);
    return { dataDir, dbPath };
  }
  if (dataDirOpt !== undefined && dataDirOpt !== null && String(dataDirOpt).trim()) {
    return { dataDir: resolve(String(dataDirOpt).trim()), dbPath: null };
  }
  if (process.env.DB_PATH && process.env.DB_PATH.trim()) {
    const dbPath = resolve(process.env.DB_PATH.trim());
    const dataDir = process.env.DATA_DIR?.trim() ? resolve(process.env.DATA_DIR.trim()) : dirname(dbPath);
    return { dataDir, dbPath };
  }
  if (process.env.DATA_DIR && process.env.DATA_DIR.trim()) {
    return { dataDir: resolve(process.env.DATA_DIR.trim()), dbPath: null };
  }
  return { dataDir: join(ROOT, 'data'), dbPath: null };
}

function createStatic(root) {
  const zipped = new Map();
  const end = (res, code, text) => { res.writeHead(code, { 'content-type': 'text/plain; charset=utf-8', 'x-content-type-options': 'nosniff' }); res.end(text); };
  return (req, res, path) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return end(res, 405, 'Yöntem desteklenmiyor.');
    let p; try { p = decodeURIComponent(path); } catch { return end(res, 400, 'Geçersiz adres.'); }
    if (p.includes('\0') || p.includes('\\') || p.includes(':')) return end(res, 400, 'Geçersiz adres.');
    const file = resolve(root, '.' + (p.endsWith('/') ? p + 'index.html' : p)); if (!file.startsWith(root + sep)) return end(res, 403, 'Erişim yok.');
    let st; try { st = statSync(file); } catch { st = null; }
    if (!st?.isFile()) return p === '/' ? end(res, 503, 'Oyun arayüzü henüz derlenmemiş. Önce "npm run build" çalıştır.') : end(res, 404, 'Bulunamadı.');
    const ext = extname(file).toLowerCase(), etag = `"${st.size.toString(36)}-${Math.round(st.mtimeMs).toString(36)}"`;
    const cacheControl = /^\/assets\/.*-[\w-]{8,}\.\w+$/.test(p)
      ? 'public, max-age=31536000, immutable'
      : CACHEABLE_MEDIA.has(ext) ? 'public, max-age=3600' : 'no-cache';
    const h = {
      'content-type': MIME[ext] || 'application/octet-stream',
      etag,
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'same-origin',
      'x-frame-options': 'SAMEORIGIN',
      'cache-control': cacheControl,
    };
    if (req.headers['if-none-match'] === etag) { res.writeHead(304, h); return res.end(); }
    if (ZIP.has(ext) && st.size > 1024 && /\bgzip\b/.test(req.headers['accept-encoding'] || '')) {
      let z = zipped.get(file);
      if (z?.etag !== etag) { if (zipped.size > 200) zipped.clear(); zipped.set(file, z = { etag, data: gzipSync(readFileSync(file)) }); }
      res.writeHead(200, { ...h, 'content-encoding': 'gzip', vary: 'accept-encoding', 'content-length': z.data.length }); return res.end(req.method === 'HEAD' ? undefined : z.data);
    }
    res.writeHead(200, { ...h, 'content-length': st.size }); if (req.method === 'HEAD') return res.end();
    const s = createReadStream(file); s.on('error', () => res.destroy()); res.on('close', () => s.destroy()); s.pipe(res);
  };
}
export const lanAddresses = () => Object.values(networkInterfaces()).flat().filter((a) => a && a.family === 'IPv4' && !a.internal).map((a) => a.address);

/** Baskında ya da sürülmekte olan birlikler; ani çökmede kaybolmasınlar diye düzenli kayda stoktaymış gibi yazılır. */
function unitsAfield(world) {
  const S = world.simState, m = new Map(); if (!S) return m; const add = (id, t, k) => { if (!(k > 0)) return; let o = m.get(id); if (!o) m.set(id, o = {}); o[t] = (o[t] || 0) + k; };
  for (const r of S.raids || []) for (const t in r.units) add(r.from, t, r.units[t]); for (const a of S.armies?.values() || []) add(a.nationId, 'rifleman', a.ents.filter((e) => !e.removed).length + (a.wait || 0));
  for (const u of S.units || []) if (Object.hasOwn(UNITS, u.type) && UNITS[u.type].from && u.owner && !u.removed && !u.lost && u.role !== 'raid' && u.role !== 'garrison' && (u.driver || u.role === 'parked')) add(u.owner, u.type, 1); return m;
}

/** sim: test için sahte benzetim verilebilir; verilmezse gerçek server/sim/sim.js kullanılır. */
export async function startServer({
  port = envPort(process.env.PORT, 3000),
  dataDir,
  dbPath,
  quiet = false,
  sim = null,
  distDir = join(ROOT, 'client', 'dist'),
  limits,
  host = (process.env.HOST || '').trim() || '0.0.0.0',
  tellPass = null,
  trustProxy = envBool(process.env.TRUST_PROXY),
  adminPassword = process.env.ADMIN_PASSWORD || '',
  maxPayload = envBytes(process.env.WS_MAX_PAYLOAD, DEFAULT_WS_MAX_PAYLOAD),
} = {}) {
  sim ||= await import('./sim/sim.js');
  const storage = resolveStorage(dataDir, dbPath);
  const world = createWorld(), db = storage.dbPath ? openDb(storage.dataDir, storage.dbPath) : openDb(storage.dataDir);
  let net, timer = 0, closing = null; const http = createServer();
  try {
    db.load(world); world.simApi = sim; world.startedAt = world.time;
    const bans = createBans(db);
    const auth = createAuth({ world, db, bans, limits, trustProxy, onLogout: (th) => net.dropToken(th) });
    net = createNetServer({ world, sim, auth, bans, trustProxy });
    const admin = createAdmin({
      world, db, net, bans, adminPassword,
      log: quiet ? () => {} : console.log,
      tell: tellPass || (quiet ? () => {} : (p, who) => console.log(`${who ? `\n[yönetim] ${who} panele girdi, eski şifre artık geçmez.` : '  Yönetim paneli : Tablet > Yönetim'}\n  Yeni yönetim şifresi: ${p}   (tek kullanımlık, yalnız bu pencerede görünür)\n`)),
    });
    net.setAdmin(admin); initMarket(world); ensureAICount(world); db.save(world);
    const files = createStatic(resolve(distDir));
    http.on('request', (req, res) => {
      const path = (req.url || '/').split('?')[0];
      if (path === '/health') {
        if (req.method !== 'GET' && req.method !== 'HEAD') {
          res.writeHead(405, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
          return void res.end(JSON.stringify({ ok: false, err: 'Yöntem desteklenmiyor.' }));
        }
        const okHealth = !closing;
        const body = JSON.stringify({
          ok: okHealth,
          status: okHealth ? 'ok' : 'shutting_down',
          uptime: Math.round(process.uptime()),
          players: world.sessions.size,
          accounts: db.accountCount(),
          nations: world.nations.size,
          tick: world.tick,
          tickMs: Math.round((world.perf?.ms || 0) * 10) / 10,
        });
        res.writeHead(okHealth ? 200 : 503, {
          'content-type': 'application/json; charset=utf-8',
          'cache-control': 'no-store',
          'x-content-type-options': 'nosniff',
          'content-length': Buffer.byteLength(body),
        });
        return void res.end(req.method === 'HEAD' ? undefined : body);
      }
      if (path.startsWith('/api/')) return void auth.handle(req, res, path);
      try { files(req, res, path); } catch (e) { console.error('[dosya]', e); if (!res.headersSent) res.writeHead(500); res.end(); }
    });
    http.requestTimeout = 30000; http.headersTimeout = 15000;
    const wss = new WebSocketServer({ noServer: true, perMessageDeflate: false, maxPayload }); wss.on('connection', net.onConnection);
    http.on('upgrade', (req, sock, head) => { sock.on('error', () => {}); if ((req.url || '').split('?')[0] !== '/ws' || closing) return sock.destroy(); wss.handleUpgrade(req, sock, head, (ws) => wss.emit('connection', ws, req)); });
    await new Promise((ok, no) => { http.once('error', no); http.listen(port, host, () => { http.off('error', no); http.on('error', (e) => console.error('[http]', e)); ok(); }); });

    // ---------- Döngü: dünya saati duvar saatini 1/20 sn adımlarla izler ----------
    const base = Date.now() / 1000 - performance.now() / 1000; let snap = 0, saveAt = world.time + SAVE_EVERY, beatAt = 0; const seen = new Map();
    const run = (name, f) => { try { f(world, STEP); } catch (e) { const k = name + e.message, c = (seen.get(k) || 0) + 1; seen.set(k, c); if (c <= 3 || c % 1000 === 0) console.error(`[${name}] (${c})`, e); } };
    world.time = base + performance.now() / 1000; world.perf = { ms: 0, max: 0, skipped: 0 };
    const loop = () => {
      const target = base + performance.now() / 1000; let k = 0;
      while (world.time + STEP <= target && k++ < 5) {
        const t0 = performance.now(); world.time += STEP; world.tick++;
        run('sim', sim.stepSim); run('kurallar', stepRules); run('devlet AI', stepNationAI); run('ağ', net.flush);
        if ((snap += SNAP_RATE / TICK_RATE) >= 1) { snap -= 1; if (target - world.time < STEP * 2) run('görüntü', net.snapshots); }
        const ms = performance.now() - t0; world.perf.ms += (ms - world.perf.ms) * 0.02; world.perf.max = Math.max(world.perf.max * 0.999, ms);
      }
      if (target - world.time > 0.5) { world.perf.skipped += target - world.time; world.time = target; } // geri kalındıysa yetişmeye çalışma
      if (world.time >= saveAt) { saveAt = world.time + SAVE_EVERY; try { db.save(world, false, unitsAfield(world)); } catch (e) { console.error('[kayıt] yazılamadı, yeniden denenecek', e); } }
      if (world.time >= beatAt) { beatAt = world.time + 15; for (const ws of wss.clients) { if (!ws.alive) { ws.terminate(); continue; } ws.alive = false; ws.ping(() => {}); } }
    };
    timer = setInterval(loop, 10);

    const signals = ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK'];
    let exiting = false;
    const shutdown = (code, reason) => {
      if (exiting) return;
      exiting = true;
      if (reason) console.log(reason);
      const guard = setTimeout(() => process.exit(code || 1), 10000);
      guard.unref();
      close().then(() => { clearTimeout(guard); process.exit(code); }, (e) => { console.error(e); clearTimeout(guard); process.exit(1); });
    };
    const onSignal = (sig) => shutdown(0, `\n[${sig}] Sunucu kapanıyor, dünya kaydediliyor...`);
    const onUncaught = (err) => { console.error('[uncaughtException]', err); shutdown(1, 'Beklenmeyen hata nedeniyle dünya kaydedilip kapatılıyor...'); };
    const onRejection = (err) => { console.error('[unhandledRejection]', err); };
    const close = () => closing ||= (async () => {
      clearInterval(timer);
      for (const s of signals) process.off(s, onSignal);
      process.off('uncaughtException', onUncaught);
      process.off('unhandledRejection', onRejection);
      net.closeAll(); for (const ws of wss.clients) ws.terminate();
      try { sim.shutdownSim?.(world); } catch (e) { console.error('[sim kapanış]', e); } // sahadaki birlikler stoğa döner
      try { db.save(world, true); } finally { await new Promise((r) => { http.close(r); http.closeAllConnections(); }); db.close(); }
    })();
    if (!quiet) {
      for (const s of signals) process.on(s, onSignal);
      process.on('uncaughtException', onUncaught);
      process.on('unhandledRejection', onRejection);
      const addr = http.address(), p = addr.port;
      console.log(`\nADA KOMUTANI çalışıyor (${world.nations.size} devlet, ${db.accountCount()} hesap)`);
      console.log(`  Dinlenen adres : http://${addr.address}:${p}  (sağlık: /health)`);
      console.log(`  Bu bilgisayar  : http://localhost:${p}`);
      if (host === '0.0.0.0' || host === '::') for (const a of lanAddresses()) console.log(`  Aynı Wi-Fi     : http://${a}:${p}`);
      console.log(`  Veri klasörü   : ${storage.dataDir}${trustProxy ? '  |  TRUST_PROXY etkin' : ''}`);
      console.log('  Kapatmak için Ctrl+C. İlerleme otomatik kaydedilir.\n');
    }
    admin.show();
    return { port: http.address().port, host: http.address().address, dataDir: storage.dataDir, close, world, db };
  } catch (e) { clearInterval(timer); http.close(); db.close(); throw e; }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const envFile = join(ROOT, '.env');
  if (existsSync(envFile) && typeof process.loadEnvFile === 'function') {
    try { process.loadEnvFile(envFile); } catch (e) { console.error('[.env]', e.message); }
  }
  const port = envPort(process.env.PORT, 3000);
  startServer({ port }).catch((e) => { console.error(e.code === 'EADDRINUSE' ? `${port} numaralı kapı kullanımda. Açık olan sunucuyu kapat ya da PORT değişkeniyle başka kapı seç.` : e); process.exit(1); });
}
