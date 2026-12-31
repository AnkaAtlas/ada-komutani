import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import WebSocket from 'ws';
import { startServer } from '../server/index.js';
import { findPlace, chooseFill } from '../server/ai/nationAI.js';
import { relKey } from '../server/world.js';
import { unpackCells } from '../shared/terrain.js';

const fakeSim = () => { const calls = { join: 0, leave: 0, move: [], fire: [] }; return { calls, stepSim() {}, handleMove(w, s, m) { calls.move.push(m); }, handleFire(w, s, m) { calls.fire.push(m); }, handleReload() {}, handleWeapon() {}, handleFlare() {}, joinPlayer(w, s) { calls.join++; s.send({ t: 'you', you: { entId: 0 } }); }, leavePlayer() { calls.leave++; }, buildSnapshot: (w) => ({ t: 'snap', time: w.time, e: [], gone: [] }), simAct: () => ({ ok: true }) }; };
async function setup(t, extra = {}) {
  const dataDir = mkdtempSync(join(tmpdir(), 'ada-')), servers = new Set();
  const start = async (o = {}) => { const s = await startServer({ port: 0, host: '127.0.0.1', dataDir, quiet: true, sim: fakeSim(), ...extra, ...o }); servers.add(s); return s; };
  t.after(async () => { for (const s of servers) await s.close(); rmSync(dataDir, { recursive: true, force: true }); }); return { start, dataDir };
}
const post = async (s, path, body) => { const r = await fetch(`http://127.0.0.1:${s.port}/api/${path}`, { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) }); return { status: r.status, ...(await r.json()) }; };
const user = (name, nation = name + ' Ülkesi') => ({ name, password: 'gizli123', nation, color: '#2fa35a', emblem: 4 });
function client(s, token) {
  const ws = new WebSocket(`ws://127.0.0.1:${s.port}/ws`), log = [], waits = []; let id = 100;
  ws.on('message', (b) => { const m = JSON.parse(b.toString()); log.push(m); for (const w of [...waits]) if (w.f(m)) { waits.splice(waits.indexOf(w), 1); w.ok(m); } }); ws.on('error', () => {});
  const c = { ws, log, send: (m) => ws.send(typeof m === 'string' || Buffer.isBuffer(m) ? m : JSON.stringify(m)), wait: (t, f = () => true) => { const g = (m) => m.t === t && f(m), old = log.find(g); return old ? Promise.resolve(old) : new Promise((ok, no) => { const w = { f: g, ok }; waits.push(w); setTimeout(() => no(new Error(t + ' gelmedi')), 5000).unref(); }); }, act: (a, args) => { const k = id++; c.send({ t: 'act', id: k, a, args }); return c.wait('res', (m) => m.id === k); }, closed: new Promise((r) => ws.on('close', (code) => r(code))) };
  ws.on('open', () => c.send({ t: 'auth', token })); return c;
}

test('hesap: kayıt, giriş, yanlış şifre, benzersiz ad, çıkış', async (t) => {
  const { start } = await setup(t, { limits: { badLogin: 4 } }), s = await start(), a = await post(s, 'register', user('Işıl_Çağ')); assert.equal(a.status, 200, a.err); assert.ok(a.token.length > 30); assert.equal(s.world.nations.size, 6);
  assert.equal((await post(s, 'register', user('ışıl_çağ', 'Başka'))).status, 409); assert.equal((await post(s, 'register', user('IŞIL_ÇAĞ', 'Başka'))).status, 409); assert.equal((await post(s, 'register', user('Veli', 'IŞIL_ÇAĞ ülkesi'))).status, 409, 'devlet adı da benzersiz');
  assert.equal((await post(s, 'login', { name: 'IŞIL_çağ', password: 'gizli123' })).name, 'Işıl_Çağ'); const bad = await post(s, 'login', { name: 'Işıl_Çağ', password: 'yanlis1' }); assert.equal(bad.status, 401); assert.match(bad.err, /yanlış/);
  for (const u of [{ ...user('ab') }, { ...user('a b c') }, { ...user('x'.repeat(17)) }, { ...user('kisa'), password: '123' }, { name: { a: 1 }, password: [] }, {}]) assert.equal((await post(s, 'register', u)).status, 400);
  assert.equal((await post(s, 'login', '{bozuk')).status, 400); assert.equal((await post(s, 'login', JSON.stringify({ name: 'x'.repeat(9000) }))).status, 413); for (let i = 0; i < 4; i++) await post(s, 'login', { name: 'yok_boyle', password: 'aaaaaaa' }); assert.equal((await post(s, 'login', { name: 'yok_boyle', password: 'aaaaaaa' })).status, 429);
  const info = await (await fetch(`http://127.0.0.1:${s.port}/api/info`)).json(); assert.deepEqual([info.players, info.online, info.nations], [1, 0, 6]);
  const row = s.db.raw.prepare('SELECT hash,salt FROM accounts').get(); assert.equal(row.hash.length, 64); assert.ok(!JSON.stringify(s.db.raw.prepare('SELECT * FROM sessions').all()).includes(a.token));
  const c = client(s, a.token); await c.wait('hello'); await post(s, 'logout', { token: a.token }); await c.closed; const d = client(s, a.token); await d.wait('denied'); await d.closed;
});
test('aynı anda aynı adla kayıt tek hesap açar', async (t) => { const { start } = await setup(t), s = await start(), r = await Promise.all([1, 2, 3, 4].map((i) => post(s, 'register', user('Ayni', 'Ülke ' + i)))); assert.deepEqual(r.map((x) => x.status).sort(), [200, 409, 409, 409]); assert.equal(s.world.nations.size, 6); });

test('kalıcılık: kapat-aç sonrası giriş, para, kare, bina, ilişki, piyasa aynı', async (t) => {
  const { start } = await setup(t); let s = await start(); const { token } = await post(s, 'register', user('Kalici')), c = client(s, token), h = await c.wait('hello'), n = s.world.nations.get(h.nationId), foe = [...s.world.nations.values()].find((x) => x.isAI);
  n.money = 54321; n.shieldUntil = 0; foe.shieldUntil = 0; assert.ok((await c.act('build', { type: 'oil', ...findPlace(n, 'oil') })).ok); assert.ok((await c.act('fill', { cells: chooseFill(n, 3) })).ok); assert.ok((await c.act('bondBuy', { kind: 'mid', amount: 2000 })).ok); assert.ok((await c.act('stockBuy', { sym: 'PTR', qty: 7 })).ok); assert.ok((await c.act('war', { to: foe.id })).ok); n.cells[0] = 1;
  await s.close(); const keep = structuredClone([...s.world.nations.values()]), rel = structuredClone([...s.world.relations]), market = structuredClone(s.world.market), news = structuredClone(s.world.news); assert.ok(news.length);
  s = await start(); const load = s.world; assert.equal(load.nations.size, keep.length);
  s = (await s.close(), await start()); // ikinci tur: yazma-okuma kararlı
  const { DatabaseSync } = await import('node:sqlite'); void DatabaseSync; const m = s.world.nations.get(n.id), k = keep.find((x) => x.id === n.id);
  assert.equal(m.money, k.money); assert.deepEqual(m.cells, k.cells); assert.equal(m.cells[0], 1); assert.deepEqual(m.buildings, k.buildings); assert.deepEqual(m.fillQueue, k.fillQueue); assert.deepEqual(m.bonds, k.bonds); assert.deepEqual(m.stocks, k.stocks); assert.deepEqual([m.name, m.color, m.emblem, m.slot, m.accountId, m.isAI], [k.name, k.color, k.emblem, k.slot, k.accountId, false]);
  const war = rel.find(([x]) => x === relKey(n.id, foe.id))[1]; assert.equal(s.world.relations.get(relKey(n.id, foe.id)).status, 'war'); assert.equal(s.world.relations.get(relKey(n.id, foe.id)).warAt, war.warAt); for (const y in market.history) assert.ok(s.world.market.history[y].length >= market.history[y].length); assert.deepEqual(s.world.news.slice(0, news.length), news);
  assert.equal((await post(s, 'login', { name: 'kalici', password: 'gizli123' })).status, 200); const c2 = client(s, token), h2 = await c2.wait('hello'); assert.equal(h2.nationId, n.id, 'eski jeton da geçerli');
});
test('çökme: kapatmadan önce yalnız düzenli kayıtla veri diskte', async (t) => {
  const { start, dataDir } = await setup(t), s = await start(); await post(s, 'register', user('Cokme')); const { DatabaseSync } = await import('node:sqlite'), db = new DatabaseSync(join(dataDir, 'ada.db'), { readOnly: true });
  assert.equal(db.prepare('SELECT COUNT(*) c FROM accounts').get().c, 1); assert.equal(db.prepare('SELECT COUNT(*) c FROM nations').get().c, 6, 'kayıt anında yazıldı'); const n = [...s.world.nations.values()][0]; n.money = 777; s.world.dirty.add(n.id); await new Promise((r) => setTimeout(r, 5600)); assert.equal(JSON.parse(db.prepare('SELECT data FROM nations WHERE id=?').get(n.id).data).money, 777); db.close();
});

test('ws: hello, me, act, sohbet, snap, ping', async (t) => {
  const { start } = await setup(t), s = await start(), a = client(s, (await post(s, 'register', user('Birinci'))).token), h = await a.wait('hello'); assert.equal(h.nations.length, 6); const mineN = h.nations.find((n) => n.id === h.nationId); assert.equal(unpackCells(mineN.cells).length, 1024); assert.equal(mineN.buildings[0].type, 'hq'); assert.deepEqual(h.players, [[h.accountId, 'Birinci']]);
  const order = a.log.map((m) => m.t); await a.wait('you'); assert.equal((await a.wait('me')).me.money, 750); assert.equal(order[0], 'hello'); const b = client(s, (await post(s, 'register', user('Ikinci'))).token), hb = await b.wait('hello'); await a.wait('players', (m) => m.list.length === 2); await a.wait('nation', (m) => m.n.id === hb.nationId);
  const n = s.world.nations.get(h.nationId), at = findPlace(n, 'oil'); n.missions = ['kill', 'crate', 'fill'].map((k) => ({ k, n: 99, have: 0, pay: 1 })); /* inşaat görevi rastgele gelip parayı değiştirmesin */ const r = await a.act('build', { type: 'oil', ...at }); assert.ok(r.ok, r.err); await b.wait('nation', (m) => m.n.id === h.nationId && m.n.buildings.length === 2); await a.wait('me', (m) => m.me.money <= 160); assert.equal((await a.act('build', { type: 'oil', ...at })).ok, false);
  a.send({ t: 'chat', ch: 'all', text: '  selam\u202e dünya  ' }); assert.equal((await b.wait('chat')).c.text, 'selam  dünya'); a.send({ t: 'chat', ch: 'ally', text: 'gizli' }); await a.wait('chat', (m) => m.c.text === 'gizli'); a.send({ t: 'ping', c: 42 }); const p = await a.wait('pong'); assert.equal(p.c, 42); assert.ok(Math.abs(p.time - Date.now() / 1000) < 1);
  assert.ok(!b.log.some((m) => m.t === 'chat' && m.c.text === 'gizli')); await a.act('ally', { to: hb.nationId }); await b.wait('rel', (m) => m.r.offer?.type === 'ally'); await b.wait('banner', (m) => m.kind === 'ally'); await b.act('accept', { from: h.nationId }); await a.wait('rel', (m) => m.r.status === 'ally');
  const k = a.log.filter((m) => m.t === 'snap').length; await new Promise((r) => setTimeout(r, 1000)); const hz = a.log.filter((m) => m.t === 'snap').length - k; assert.ok(hz >= 9 && hz <= 18, 'snap hızı ' + hz); assert.ok(s.world.perf.ms < 10);
});
test('ws: ikinci sekme eskisini düşürür, oyuncu çoğalmaz', async (t) => {
  const sim = fakeSim(), { start } = await setup(t, { sim }), s = await start(), { token } = await post(s, 'register', user('Sekme')), a = client(s, token); await a.wait('hello'); const b = client(s, token); await b.wait('hello'); assert.match((await a.wait('kicked')).err, /başka/); await a.closed; await new Promise((r) => setTimeout(r, 80)); assert.equal(s.world.sessions.size, 1); assert.deepEqual([sim.calls.join, sim.calls.leave], [2, 1]); assert.ok((await b.act('fill', { cells: [] })).err); b.ws.close(); await b.closed; await new Promise((r) => setTimeout(r, 80)); assert.equal(s.world.sessions.size, 0); assert.equal(sim.calls.leave, 2);
});
test('ws: bozuk ileti yağmuru sunucuyu düşürmez, sim yalnız temiz veri görür', async (t) => {
  const sim = fakeSim(), { start } = await setup(t, { sim, maxPayload: 16 * 1024 }), s = await start(), { token } = await post(s, 'register', user('Bozuk')), a = client(s, token); await a.wait('hello'); const early = new WebSocket(`ws://127.0.0.1:${s.port}/ws`); early.on('error', () => {}); early.on('open', () => { early.send('{"t":"act","a":"build"}'); early.send('null'); early.send('{"t":"auth"}'); });
  const junk = ['', '{', 'null', '5', '[]', '{}', '{"t":5}', '{"t":"__proto__"}', '{"t":"constructor"}', '{"t":"move"}', '{"t":"move","id":1,"p":[1,2],"q":[0,0,0,1],"v":[0,0,0]}', '{"t":"move","id":1,"p":[1e999,2,3],"q":[0,0,0,1],"v":[0,0,0]}', '{"t":"move","id":1,"p":[1,2,3],"q":[0,0,0,0],"v":[0,0,0]}', '{"t":"move","id":1,"p":["1",2,3],"q":[0,0,0,1],"v":[0,0,0]}', '{"t":"fire","w":"constructor","o":[0,0,0],"d":[0,0,1]}', '{"t":"fire","w":"rifle","o":[0,0,0],"d":[0,0,0]}', '{"t":"chat"}', '{"t":"chat","ch":"all","text":{}}', '{"t":"act"}', '{"t":"act","id":{},"a":{},"args":5}', '{"t":"act","id":1,"a":"__proto__","args":{"__proto__":{"x":1}}}', '{"t":"ping","c":{}}', '{"t":"weapon","w":[]}'];
  for (const j of junk) a.send(j); a.send(Buffer.from([1, 2, 3])); a.send({ t: 'move', id: 1, p: [1, 2, 3], q: [0, 0, 0, 2], v: [0, 0, 0] }); a.send({ t: 'fire', w: 'rifle', o: [0, 0, 0], d: [0, 0, -5], tgtB: ['x', 1] });
  assert.equal((await a.act('setProfile', { name: 'Sağlam Ada' })).ok, true); assert.deepEqual(sim.calls.move, [{ t: 'move', id: 1, p: [1, 2, 3], q: [0, 0, 0, 1], v: [0, 0, 0], ay: 0, ap: 0, th: 0, f: 0 }]); assert.deepEqual(sim.calls.fire, [{ t: 'fire', w: 'rifle', o: [0, 0, 0], d: [0, 0, -1] }]);
  for (let i = 0; i < 1500; i++) a.send({ t: 'act', id: 9000 + i, a: 'fill', args: { cells: [i] } }); await new Promise((r) => setTimeout(r, 300)); assert.ok(a.log.filter((m) => m.t === 'res').length < 400, 'hız sınırı'); a.send(JSON.stringify({ t: 'chat', ch: 'all', text: 'x'.repeat(20000) })); await a.closed; const b = client(s, token); await b.wait('hello');
});
test('sim hata fırlatsa da döngü sürer', async (t) => { const sim = { ...fakeSim(), stepSim() { throw new Error('deneme'); } }, { start } = await setup(t, { sim }), e = console.error; console.error = () => {}; t.after(() => { console.error = e; }); const s = await start(), k = s.world.tick; await new Promise((r) => setTimeout(r, 400)); assert.ok(s.world.tick > k + 3); });

test('statik yayın: MIME, önbellek, yol kaçışı', async (t) => {
  const { start, dataDir } = await setup(t), distDir = join(dataDir, 'dist'); mkdirSync(join(distDir, 'assets'), { recursive: true }); writeFileSync(join(distDir, 'index.html'), '<h1>ada</h1>'); writeFileSync(join(distDir, 'assets', 'index-AbCd1234.js'), 'x'.repeat(5000)); writeFileSync(join(distDir, 'a.glb'), 'glb'); writeFileSync(join(dataDir, 'gizli.txt'), 'sır');
  const s = await start({ distDir }), get = (path, headers = {}) => new Promise((ok) => request({ host: '127.0.0.1', port: s.port, path, headers }, (r) => { let b = ''; r.on('data', (c) => { b += c; }); r.on('end', () => ok({ status: r.statusCode, h: r.headers, b })); }).end());
  const i = await get('/'); assert.equal(i.b, '<h1>ada</h1>'); assert.match(i.h['content-type'], /html/); assert.equal(i.h['cache-control'], 'no-cache'); const j = await get('/assets/index-AbCd1234.js', { 'accept-encoding': 'gzip' }); assert.match(j.h['cache-control'], /immutable/); assert.equal(j.h['content-encoding'], 'gzip'); const g = await get('/a.glb'); assert.equal(g.h['content-type'], 'model/gltf-binary'); assert.equal((await get('/a.glb', { 'if-none-match': g.h.etag })).status, 304);
  for (const p of ['/../gizli.txt', '/..%2fgizli.txt', '/%2e%2e/gizli.txt', '/..%5cgizli.txt', '/assets/../../gizli.txt', '/%00', '/%', '//gizli.txt', '/C:/Windows/win.ini', '/yok']) { const r = await get(p); assert.ok(r.status >= 400, p); assert.ok(!r.b.includes('sır')); }
});
