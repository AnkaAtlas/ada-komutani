// Yönetim paneli, sıfırlama, gelir binaları ve nükleer santral
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join as pjoin } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import WebSocket from 'ws';
import { startServer } from '../server/index.js';
import * as rules from '../server/rules.js';
import { damageBuilding } from '../server/sim/damage.js';
import { findPlace } from '../server/ai/nationAI.js';
import { BUILDINGS, MELTDOWN, buildingLevelMul } from '../shared/config.js';
import { hqOf } from '../shared/terrain.js';
import { mkWorld, mkNation, rel, quiet, dummy } from './simKit.test.js';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function server(t, pass = 'gizli-soz') {
  const dir = mkdtempSync(pjoin(tmpdir(), 'ada-yonetim-')); if (pass) writeFileSync(pjoin(dir, 'yonetim.txt'), pass + '\r\n'); const srv = await startServer({ port: 0, dataDir: dir, quiet: true, host: '127.0.0.1' }), base = `http://127.0.0.1:${srv.port}`; t.after(async () => { await srv.close(); rmSync(dir, { recursive: true, force: true }); });
  const user = async (name) => { const r = await (await fetch(base + '/api/register', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name, password: 'uzun-parola', nation: name + ' Ulusu', color: '#2f6fde', emblem: 2 }) })).json(); assert.ok(r.token, r.err); return Object.assign(await link(r.token), { token: r.token }); };
  const link = (token) => new Promise((ok) => { const ws = new WebSocket(`ws://127.0.0.1:${srv.port}/ws`), got = [], pend = new Map(); let id = 0; ws.on('open', () => ws.send(JSON.stringify({ t: 'auth', token }))); const c = { ws, got, closed: 0, act: (a, args) => new Promise((r) => { pend.set(++id, r); ws.send(JSON.stringify({ t: 'act', id, a, args })); }) }; ws.on('close', (k) => { c.closed = k; ok(c); }); ws.on('message', (m) => { m = JSON.parse(m); if (m.t === 'res') pend.get(m.id)?.(m); else if (m.t !== 'snap') got.push(m); if (m.t === 'hello') ok(c); }); });
  return { srv, dir, user, link };
}
test('panel şifresiz açılmaz, yanlış denemeler sınırlanır', async (t) => {
  const { srv, user } = await server(t), a = await user('Birinci'), b = await user('Ikinci'); for (const op of ['state', 'money', 'reset', 'kick', '__proto__']) assert.equal((await a.act('admin', { op, confirm: 'SIFIRLA' })).ok, false, op); assert.ok(srv.world.nations.size > 2);
  assert.match((await a.act('admin', { op: 'login', pass: 'yanlış' })).err, /yanlış/); assert.equal((await a.act('admin', { op: 'login' })).ok, false); const r = await a.act('admin', { op: 'login', pass: 'gizli-soz' }); assert.ok(r.ok, r.err); assert.equal(r.data.players.length, 2); assert.ok(!JSON.stringify(r).includes('gizli-soz')); assert.equal((await b.act('admin', { op: 'state' })).ok, false, 'yetki yalnız giren oturumda');
  for (let i = 0; i < 5; i++) await b.act('admin', { op: 'login', pass: 'x' + i }); assert.match((await b.act('admin', { op: 'login', pass: 'gizli-soz' })).err, /Çok fazla/);
  const nb = [...srv.world.nations.values()].find((n) => n.name === 'Ikinci Ulusu'), m = nb.money; assert.ok((await a.act('admin', { op: 'money', nation: nb.id, amount: 5000 })).ok); assert.ok(nb.money >= m + 5000); for (const x of [0, 1.5, 'a', 1e12]) assert.equal((await a.act('admin', { op: 'money', nation: nb.id, amount: x })).ok, false); assert.ok((await a.act('admin', { op: 'weather', type: 'storm' })).ok); assert.equal(srv.world.weather.type, 'storm'); assert.ok((await a.act('admin', { op: 'say', text: 'Selam' })).ok);
  const id = r.data.players.find((p) => p.name === 'Ikinci').id; assert.ok((await a.act('admin', { op: 'kick', account: id })).ok); await wait(100); assert.equal(b.closed, 4001); assert.equal(b.got.at(-1).t, 'kicked');
});
test('şifre dosyası yoksa panel kapalıdır', async (t) => { const { user } = await server(t, null), a = await user('Tek'); for (const pass of ['', 'herhangi', undefined]) assert.match((await a.act('admin', { op: 'login', pass })).err, /ayarlanmamış/); });
test('sıfırlama: yedek alınır, dünya yenilenir, hesap sürer; istenirse hesaplar da silinir', async (t) => {
  const { srv, dir, user, link } = await server(t), w = srv.world, a = await user('Kurucu'); await a.act('admin', { op: 'login', pass: 'gizli-soz' }); const n = [...w.nations.values()].find((x) => !x.isAI); n.money = 99999; n.units = { tank: 5 }; n.score = 5000; srv.db.save(w, true); assert.equal((await a.act('admin', { op: 'reset', confirm: 'evet' })).ok, false); assert.equal(n.money >= 99999, true);
  const r = await a.act('admin', { op: 'reset', confirm: 'SIFIRLA' }); assert.ok(r.ok, r.err); await wait(600); const file = pjoin(dir, 'yedek', r.data.file); assert.ok(existsSync(file)); const old = new DatabaseSync(file, { readOnly: true }); assert.equal(old.prepare('SELECT score FROM nations WHERE is_ai=0').get().score >= 5000, true, 'yedekte eski oyun durur'); old.close();
  assert.equal(a.closed, 4010); const m = [...w.nations.values()].find((x) => !x.isAI); assert.notEqual(m, n); assert.equal(m.name, 'Kurucu Ulusu'); assert.ok(m.money < 5000); assert.deepEqual(m.units, {}); assert.equal(m.buildings.length, 1); assert.equal(w.relations.size, 0); assert.ok([...w.nations.values()].filter((x) => x.isAI).length >= 5);
  const c = await link(a.token); assert.equal(c.got[0].t, 'hello', 'aynı hesapla girilir'); assert.ok((await c.act('deploy', { where: 'home' })).ok); assert.equal((await c.act('admin', { op: 'state' })).ok, false, 'yönetim yetkisi yeniden istenir'); await wait(300); assert.ok(w.perf.ms < 50); const tk = w.tick; await wait(300); assert.ok(w.tick > tk, 'dünya dönmeyi sürdürür'); assert.equal(srv.db.accountCount(), 1);
  await c.act('admin', { op: 'login', pass: 'gizli-soz' }); assert.ok((await c.act('admin', { op: 'reset', confirm: 'SIFIRLA', accounts: true })).ok); await wait(600); assert.equal(srv.db.accountCount(), 0); assert.ok(![...w.nations.values()].some((x) => x.accountId)); const d = await link(a.token); assert.equal(d.closed, 4003, 'eski jeton geçmez'); await user('Yeni');
});
test('gelir binaları kurulur ve yazdığı kadar kazandırır', () => {
  const w = mkWorld(), n = mkNation(w, 1, 0, { full: true }); n.cells.fill(1); for (let z = 0; z < 32; z++) n.cells[z * 32 + 31] = 0; hqOf(n).level = 5; n.buildings = [hqOf(n)]; n.money = 1e6; for (const t of ['nuclear', 'market', 'fishery', 'hotel', 'mine', 'bank']) { const at = findPlace(n, t), r = rules.act(w, n, 'build', { type: t, ...at }); assert.ok(r.ok, `${t}: ${r.err}`); const b = n.buildings.find((x) => x.type === t); b.doneAt = 0; const i0 = n.income; rules.economy(w, n); const i1 = n.income; b.level = 2; rules.economy(w, n); if (BUILDINGS[t].income) assert.equal(n.income - i1, Math.round(BUILDINGS[t].income * (buildingLevelMul(2) - 1)), t); b.level = 1; rules.economy(w, n); if (t !== 'nuclear') assert.ok(i1 - Math.max(i0, hqOf(n) ? 0 : 0) > 0); }
  assert.ok(n.power.prod >= 100); assert.equal(n.power.ratio, 1); const pay = (t) => BUILDINGS[t].cost / BUILDINGS[t].income; for (const t of ['market', 'fishery', 'hotel', 'industry', 'mine', 'bank']) assert.ok(pay(t) >= 9 && pay(t) <= 16, `${t} ${pay(t).toFixed(1)} dk`); rules.act(w, n, 'sell', { bid: n.buildings.find((b) => b.type === 'fishery').id }); assert.equal(rules.act(w, n, 'build', { type: 'fishery', cx: 5, cz: 5, rot: 0 }).ok, false, 'kıyı ister');
});
test('nükleer santral yıkılınca çevresini de vurur', () => {
  const w = mkWorld(), a = mkNation(w, 1, 0, { full: true }), b = mkNation(w, 2, 1, { full: true, isAI: true }); quiet(w); rel(w, a, b, 'war'); b.shieldUntil = 0; const mk = (id, type, cx, cz) => { const hp = BUILDINGS[type].hp, o = { id, type, cx, cz, rot: 0, level: 1, hp, maxHp: hp, doneAt: 0 }; b.buildings.push(o); return o; }; b.buildings = [hqOf(b)]; const nuk = mk(50, 'nuclear', 10, 10), near = mk(51, 'oil', 12, 10), far = mk(52, 'oil', 22, 22);
  const hq0 = hqOf(b).hp, P = (o) => ({ x: b.x + (o.cx - 15.5) * 20, z: b.z + (o.cz - 15.5) * 20 }), man = dummy(w, 'rifleman', b, P(near).x, 2.2, P(near).z + 14); assert.ok(damageBuilding(w, b, nuk, 1e6, a.id, null) > 0); assert.ok(!b.buildings.includes(near), 'yanındaki petrol yıkılır'); assert.equal(far.hp, far.maxHp); assert.ok(man.hp < man.maxHp || man.removed); assert.ok(hqOf(b) && hqOf(b).hp <= hq0); assert.ok(MELTDOWN.r < 120);
});
