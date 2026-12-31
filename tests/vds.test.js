// VDS üretim hazırlığı testleri: /health, ortam değişkenleri, TRUST_PROXY, ADMIN_PASSWORD, WS_MAX_PAYLOAD, statik yayın, wsUrl ve temiz kapanış.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import WebSocket from 'ws';
import { startServer } from '../server/index.js';
import { clientIp } from '../server/bans.js';
import { wsUrl } from '../client/src/net.js';

const fakeSim = () => ({
  stepSim() {},
  handleMove() {},
  handleFire() {},
  handleReload() {},
  handleWeapon() {},
  handleFlare() {},
  joinPlayer(w, s) { s.send({ t: 'you', you: { entId: 0 } }); },
  leavePlayer() {},
  buildSnapshot: (w) => ({ t: 'snap', time: w.time, e: [], gone: [] }),
  simAct: () => ({ ok: true }),
});

function withEnv(t, vars) {
  const prev = {};
  for (const k of Object.keys(vars)) {
    prev[k] = process.env[k];
    if (vars[k] === undefined) delete process.env[k];
    else process.env[k] = String(vars[k]);
  }
  t.after(() => {
    for (const k of Object.keys(vars)) {
      if (prev[k] === undefined) delete process.env[k];
      else process.env[k] = prev[k];
    }
  });
}

function connectWs(port, token, headers = {}) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`, { headers });
  const log = [], waits = [];
  let id = 1;
  ws.on('message', (b) => {
    const m = JSON.parse(b.toString());
    log.push(m);
    for (const w of [...waits]) if (w.f(m)) { waits.splice(waits.indexOf(w), 1); w.ok(m); }
  });
  ws.on('error', () => {});
  const c = {
    ws,
    log,
    send: (m) => ws.send(typeof m === 'string' ? m : JSON.stringify(m)),
    wait: (t, f = () => true) => {
      const g = (m) => m.t === t && f(m);
      const old = log.find(g);
      return old ? Promise.resolve(old) : new Promise((ok, no) => {
        const w = { f: g, ok };
        waits.push(w);
        setTimeout(() => no(new Error(t + ' gelmedi')), 5000).unref();
      });
    },
    act: (a, args) => {
      const k = id++;
      c.send({ t: 'act', id: k, a, args });
      return c.wait('res', (m) => m.id === k);
    },
    closed: new Promise((r) => ws.on('close', (code) => r(code))),
  };
  ws.on('open', () => c.send({ t: 'auth', token }));
  return c;
}

const register = async (port, name, headers = {}) => {
  const r = await fetch(`http://127.0.0.1:${port}/api/register`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify({ name, password: 'gizli123', nation: name + ' Devleti', color: '#2fa35a', emblem: 1 }),
  });
  return { status: r.status, ...(await r.json()) };
};

test('GET/HEAD /health 200 JSON döner ve oyuncu sayısını yansıtır', async (t) => {
  const dataDir = mkdtempSync(join(tmpdir(), 'ada-vds-health-'));
  const s = await startServer({ port: 0, host: '127.0.0.1', dataDir, quiet: true, sim: fakeSim() });
  t.after(async () => { await s.close(); rmSync(dataDir, { recursive: true, force: true }); });

  const r1 = await fetch(`http://127.0.0.1:${s.port}/health`);
  assert.equal(r1.status, 200);
  assert.match(r1.headers.get('content-type') || '', /application\/json/);
  assert.equal(r1.headers.get('cache-control'), 'no-store');
  const h1 = await r1.json();
  assert.equal(h1.ok, true);
  assert.equal(h1.status, 'ok');
  assert.equal(typeof h1.uptime, 'number');
  assert.equal(h1.players, 0);
  assert.equal(h1.accounts, 0);
  assert.equal(h1.nations, 0);

  const acc = await register(s.port, 'Saglikci');
  assert.equal(acc.status, 200);
  const c = connectWs(s.port, acc.token);
  await c.wait('hello');

  const h2 = await (await fetch(`http://127.0.0.1:${s.port}/health`)).json();
  assert.equal(h2.ok, true);
  assert.equal(h2.players, 1);
  assert.equal(h2.accounts, 1);
  assert.ok(h2.nations >= 1);

  const head = await fetch(`http://127.0.0.1:${s.port}/health`, { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(await head.text(), '');

  const badMethod = await fetch(`http://127.0.0.1:${s.port}/health`, { method: 'POST' });
  assert.equal(badMethod.status, 405);
});

test('HOST, PORT, DATA_DIR ve DB_PATH ortam değişkenlerinden okunur', async (t) => {
  const envDataDir = mkdtempSync(join(tmpdir(), 'ada-vds-env-'));
  withEnv(t, { HOST: '127.0.0.1', PORT: '0', DATA_DIR: envDataDir, DB_PATH: undefined });
  const s = await startServer({ quiet: true, sim: fakeSim() });
  t.after(async () => { await s.close(); rmSync(envDataDir, { recursive: true, force: true }); });

  assert.equal(s.host, '127.0.0.1');
  assert.ok(s.port > 0);
  assert.equal(s.dataDir, envDataDir);
  assert.ok(existsSync(join(envDataDir, 'ada.db')));

  const dbDir = mkdtempSync(join(tmpdir(), 'ada-vds-dbpath-'));
  const customDb = join(dbDir, 'ozel-dunya.db');
  withEnv(t, { HOST: '127.0.0.1', PORT: '0', DATA_DIR: undefined, DB_PATH: customDb });
  const s2 = await startServer({ quiet: true, sim: fakeSim() });
  t.after(async () => { await s2.close(); rmSync(dbDir, { recursive: true, force: true }); });
  assert.equal(s2.dataDir, dbDir);
  assert.ok(existsSync(customDb));
});

test('TRUST_PROXY başlık ayrıştırma ve ters vekil arkasında cihaz yasağı', async (t) => {
  const fakeReq = {
    socket: { remoteAddress: '::ffff:127.0.0.1' },
    headers: { 'x-forwarded-for': '203.0.113.10, 10.0.0.1', 'x-real-ip': '198.51.100.7' },
  };
  assert.equal(clientIp(fakeReq, false), '127.0.0.1');
  assert.equal(clientIp(fakeReq, true), '203.0.113.10');
  assert.equal(clientIp({ socket: { remoteAddress: '127.0.0.1' }, headers: { 'x-real-ip': '198.51.100.7' } }, true), '198.51.100.7');
  assert.equal(clientIp({ socket: { remoteAddress: '127.0.0.1' }, headers: { 'cf-connecting-ip': '192.0.2.55' } }, true), '192.0.2.55');

  const dataDir = mkdtempSync(join(tmpdir(), 'ada-vds-proxy-'));
  withEnv(t, { TRUST_PROXY: 'true', ADMIN_PASSWORD: 'Vds!Secret#2026' });
  const s = await startServer({ port: 0, host: '127.0.0.1', dataDir, quiet: true, sim: fakeSim() });
  t.after(async () => { await s.close(); rmSync(dataDir, { recursive: true, force: true }); });

  const a1 = await register(s.port, 'YoneticiVds', { 'x-forwarded-for': '203.0.113.1' });
  const a2 = await register(s.port, 'BozguncuVds', { 'x-forwarded-for': '198.51.100.42, 10.0.0.1' });
  const a3 = await register(s.port, 'YanHesapVds', { 'x-forwarded-for': '198.51.100.42' });
  assert.equal(a1.status, 200);
  assert.equal(a2.status, 200);
  assert.equal(a3.status, 200);

  const c1 = connectWs(s.port, a1.token, { 'x-forwarded-for': '203.0.113.1' });
  const c2 = connectWs(s.port, a2.token, { 'x-forwarded-for': '198.51.100.42, 10.0.0.1' });
  await c1.wait('hello');
  const h2 = await c2.wait('hello');

  const login = await c1.act('admin', { op: 'login', pass: 'Vds!Secret#2026' });
  assert.equal(login.ok, true);
  const ban = await c1.act('admin', { op: 'ban', account: h2.accountId, hours: 1, reason: 'Vekil testi', device: true });
  assert.equal(ban.ok, true);
  assert.equal(ban.data.device, true);
  await c2.closed;

  // Aynı X-Forwarded-For IP'sinden başka hesap da engellenmeli
  const c3 = connectWs(s.port, a3.token, { 'x-forwarded-for': '198.51.100.42' });
  const denied = await c3.wait('denied');
  assert.equal(denied.ban, true);
  assert.match(denied.err, /cihaz/i);
  await c3.closed;

  // Farklı IP'den giriş serbest olmalı
  const c3Other = connectWs(s.port, a3.token, { 'x-forwarded-for': '198.51.100.99' });
  await c3Other.wait('hello');
});

test('ADMIN_PASSWORD sabit şifre olarak çalışır, konsola basılmaz ve her girişte yenilenmez', async (t) => {
  const dataDir = mkdtempSync(join(tmpdir(), 'ada-vds-admin-'));
  const told = [];
  withEnv(t, { ADMIN_PASSWORD: 'MyStrong$VdsPass99' });
  const s = await startServer({ port: 0, host: '127.0.0.1', dataDir, quiet: true, sim: fakeSim(), tellPass: (p) => told.push(p) });
  t.after(async () => { await s.close(); rmSync(dataDir, { recursive: true, force: true }); });

  assert.equal(told.length, 0, 'ADMIN_PASSWORD konsola yazılmamalı');

  const a1 = await register(s.port, 'AdminBir');
  const a2 = await register(s.port, 'AdminIki');
  const c1 = connectWs(s.port, a1.token);
  const c2 = connectWs(s.port, a2.token);
  await c1.wait('hello');
  await c2.wait('hello');

  assert.equal((await c1.act('admin', { op: 'login', pass: 'mystrong$vdspass99' })).ok, false, 'büyük-küçük harf duyarlı olmalı');
  assert.equal((await c1.act('admin', { op: 'login', pass: 'MyStrong$VdsPass99' })).ok, true);
  assert.equal((await c2.act('admin', { op: 'login', pass: 'MyStrong$VdsPass99' })).ok, true, 'sabit şifre yenilenmeden ikinci girişte de çalışmalı');
  assert.equal(told.length, 0);

  // Yok edilmiş (eliminated) devletlere admin para işlemi reddedilmeli ve summary/hello eliminated alanını taşımalı
  const ai = [...s.world.nations.values()].find((n) => n.isAI);
  assert.ok(ai);
  ai.isAI = false;
  ai.eliminated = true;
  assert.equal((await c1.act('admin', { op: 'money', nation: ai.id, amount: 500 })).ok, false);
  const c3 = connectWs(s.port, a1.token);
  const h3 = await c3.wait('hello');
  const aiSummary = h3.nations.find((n) => n.id === ai.id);
  assert.equal(aiSummary.eliminated, true);
});

test('WS_MAX_PAYLOAD varsayılanı büyük iletileri kabul eder, ortam değişkeniyle sınırlandırılabilir', async (t) => {
  const dataDir1 = mkdtempSync(join(tmpdir(), 'ada-vds-ws1-'));
  withEnv(t, { WS_MAX_PAYLOAD: undefined });
  const s1 = await startServer({ port: 0, host: '127.0.0.1', dataDir: dataDir1, quiet: true, sim: fakeSim() });
  t.after(async () => { await s1.close(); rmSync(dataDir1, { recursive: true, force: true }); });

  const a1 = await register(s1.port, 'BuyukIleti');
  const c1 = connectWs(s1.port, a1.token);
  await c1.wait('hello');
  // 128 KB ileti varsayılan 64 MB limitinde 1009 hatası vermemeli
  c1.send({ t: 'ping', c: 77, pad: 'x'.repeat(128 * 1024) });
  const pong = await c1.wait('pong');
  assert.equal(pong.c, 77);

  const dataDir2 = mkdtempSync(join(tmpdir(), 'ada-vds-ws2-'));
  withEnv(t, { WS_MAX_PAYLOAD: '4096' });
  const s2 = await startServer({ port: 0, host: '127.0.0.1', dataDir: dataDir2, quiet: true, sim: fakeSim() });
  t.after(async () => { await s2.close(); rmSync(dataDir2, { recursive: true, force: true }); });

  const a2 = await register(s2.port, 'KucukLimit');
  const c2 = connectWs(s2.port, a2.token);
  await c2.wait('hello');
  c2.send(JSON.stringify({ t: 'ping', c: 1, pad: 'x'.repeat(8192) }));
  const closeCode = await c2.closed;
  assert.equal(closeCode, 1009);
});

test('üretim client/dist statik yayını: MIME, güvenlik başlıkları ve önbellek', async (t) => {
  const dataDir = mkdtempSync(join(tmpdir(), 'ada-vds-dist-'));
  const distDir = join(dataDir, 'dist');
  mkdirSync(join(distDir, 'assets'), { recursive: true });
  writeFileSync(join(distDir, 'index.html'), '<!doctype html><title>Ada</title>');
  writeFileSync(join(distDir, 'assets', 'app-12345678.js'), 'console.log("ok");'.repeat(200));
  writeFileSync(join(distDir, 'model.glb'), 'glTF');
  const s = await startServer({ port: 0, host: '127.0.0.1', dataDir, distDir, quiet: true, sim: fakeSim() });
  t.after(async () => { await s.close(); rmSync(dataDir, { recursive: true, force: true }); });

  const get = (path, headers = {}) => new Promise((ok) => request({ host: '127.0.0.1', port: s.port, path, headers }, (r) => {
    let b = ''; r.on('data', (c) => { b += c; }); r.on('end', () => ok({ status: r.statusCode, h: r.headers, b }));
  }).end());

  const idx = await get('/');
  assert.equal(idx.status, 200);
  assert.match(idx.h['content-type'], /text\/html/);
  assert.equal(idx.h['x-content-type-options'], 'nosniff');
  assert.equal(idx.h['referrer-policy'], 'same-origin');
  assert.equal(idx.h['x-frame-options'], 'SAMEORIGIN');
  assert.equal(idx.h['cache-control'], 'no-cache');

  const js = await get('/assets/app-12345678.js', { 'accept-encoding': 'gzip' });
  assert.equal(js.status, 200);
  assert.equal(js.h['content-encoding'], 'gzip');
  assert.match(js.h['cache-control'], /immutable/);

  const glb = await get('/model.glb');
  assert.equal(glb.status, 200);
  assert.equal(glb.h['content-type'], 'model/gltf-binary');
  assert.match(glb.h['cache-control'], /max-age=3600/);
  assert.equal((await get('/model.glb', { 'if-none-match': glb.h.etag })).status, 304);
});

test('client/src/net.js wsUrl hem HTTP/HTTPS hem standart ve özel portlarda doğru WS adresi üretir', () => {
  assert.equal(wsUrl({ protocol: 'http:', host: 'oyun.example.com' }), 'ws://oyun.example.com/ws');
  assert.equal(wsUrl({ protocol: 'https:', host: 'oyun.example.com' }), 'wss://oyun.example.com/ws');
  assert.equal(wsUrl({ protocol: 'http:', host: '203.0.113.5:3000' }), 'ws://203.0.113.5:3000/ws');
  assert.equal(wsUrl({ protocol: 'https:', host: 'oyun.example.com:8443' }), 'wss://oyun.example.com:8443/ws');
  assert.equal(wsUrl({ protocol: 'http:', host: '[::1]:3000' }), 'ws://[::1]:3000/ws');
});

test('temiz kapanış sinyal ve hata dinleyicilerini kaldırır, SQLite verisini korur', async (t) => {
  const dataDir = mkdtempSync(join(tmpdir(), 'ada-vds-shutdown-'));
  const origLog = console.log, origExit = process.exit;
  let exitCode = null;
  console.log = () => {};
  process.exit = (c) => { exitCode = c; };
  t.after(() => { console.log = origLog; process.exit = origExit; rmSync(dataDir, { recursive: true, force: true }); });

  const baseUncaught = process.listenerCount('uncaughtException');
  const baseRejection = process.listenerCount('unhandledRejection');

  const s = await startServer({ port: 0, host: '127.0.0.1', dataDir, sim: fakeSim() });
  assert.equal(process.listenerCount('uncaughtException'), baseUncaught + 1);
  assert.equal(process.listenerCount('unhandledRejection'), baseRejection + 1);

  const acc = await register(s.port, 'KapanisVds');
  assert.equal(acc.status, 200);
  const nation = [...s.world.nations.values()].find((n) => !n.isAI);
  nation.money = 42424;

  process.emit('SIGINT');
  await s.close();
  await new Promise((r) => setTimeout(r, 30));

  assert.equal(exitCode, 0);
  assert.equal(process.listenerCount('SIGINT'), 0);
  assert.equal(process.listenerCount('SIGTERM'), 0);
  assert.equal(process.listenerCount('uncaughtException'), baseUncaught);
  assert.equal(process.listenerCount('unhandledRejection'), baseRejection);

  const s2 = await startServer({ port: 0, host: '127.0.0.1', dataDir, quiet: true, sim: fakeSim() });
  try {
    assert.equal(s2.world.nations.get(nation.id).money, 42424);
  } finally {
    await s2.close();
  }
});
