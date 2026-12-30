// Gerçek benzetimle uçtan uca: giriş, doğma, araç, baskın, kapanışta birliklerin dönmesi.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import WebSocket from 'ws';
import { startServer } from '../server/index.js';
import { decodeEnt } from '../shared/protocol.js';
import { act } from '../server/rules.js';
import { findPlace } from '../server/ai/nationAI.js';

test('gerçek sim ile oyun akışı ve kalıcılık', async (t) => {
  const dataDir = mkdtempSync(join(tmpdir(), 'ada-')); let s = await startServer({ port: 0, host: '127.0.0.1', dataDir, quiet: true }); t.after(async () => { await s.close(); rmSync(dataDir, { recursive: true, force: true }); });
  const errors = [], ce = console.error; console.error = (...a) => errors.push(a); t.after(() => { console.error = ce; });
  const { token } = await (await fetch(`http://127.0.0.1:${s.port}/api/register`, { method: 'POST', body: JSON.stringify({ name: 'Komutan', password: 'gizli123', nation: 'Deneme Adası' }) })).json();
  const log = [], ws = new WebSocket(`ws://127.0.0.1:${s.port}/ws`); ws.on('message', (b) => log.push(JSON.parse(b.toString()))); ws.on('open', () => ws.send(JSON.stringify({ t: 'auth', token }))); const wait = async (f, ms = 5000) => { const end = Date.now() + ms; while (Date.now() < end) { const m = log.find(f); if (m) return m; await new Promise((r) => setTimeout(r, 20)); } throw new Error('beklenen ileti gelmedi: ' + f); };
  let id = 1; const doAct = async (a, args) => { const k = id++; ws.send(JSON.stringify({ t: 'act', id: k, a, args })); return wait((m) => m.t === 'res' && m.id === k); };
  const h = await wait((m) => m.t === 'hello'), you = (await wait((m) => m.t === 'you' && m.you.entId)).you; await wait((m) => m.t === 'snap' && m.e.some((e) => decodeEnt(e).id === you.entId)); assert.equal(log[0].t, 'hello');
  const n = s.world.nations.get(h.nationId), foe = [...s.world.nations.values()].find((x) => x.isAI && x.shieldUntil < s.world.time); n.money = 1e5; n.cells.fill(1); assert.ok((await doAct('build', { type: 'warfactory', ...findPlace(n, 'warfactory') })).ok); n.buildings.at(-1).doneAt = 0;
  assert.ok((await doAct('buyUnit', { type: 'jeep', count: 3 })).ok); const d = await doAct('deploy', { where: 'home' }); assert.ok(d.ok, d.err); const v = await doAct('spawnVehicle', { type: 'jeep' }); assert.ok(v.ok, v.err); assert.equal(n.units.jeep, 2); await wait((m) => m.t === 'you' && m.you.vehType === 'jeep');
  assert.ok((await doAct('war', { to: foe.id })).ok); s.world.relations.values().next().value.warAt = 0; for (const r of s.world.relations.values()) if (r.status === 'war') r.warAt = 0; const r = await doAct('raid', { to: foe.id, units: { jeep: 1 } }); assert.ok(r.ok, r.err); assert.equal(n.units.jeep, 1); await wait((m) => m.t === 'raids' && m.list.length);
  await new Promise((ok) => setTimeout(ok, 5500)); const saved = JSON.parse(s.db.raw.prepare('SELECT data FROM nations WHERE id=?').get(n.id).data); assert.deepEqual(saved.units, { jeep: 3 }, 'çökme durumunda sahadaki birlik kaybolmaz');
  const { ms, max } = s.world.perf; console.log(`tik ort ${ms.toFixed(2)} ms, en çok ${max.toFixed(1)} ms, varlık ${s.world.ents.size}`); await s.close(); s = await startServer({ port: 0, host: '127.0.0.1', dataDir, quiet: true }); assert.equal(s.world.nations.get(n.id).units.jeep, 3, 'kapanışta araç ve baskın stoğa döner'); assert.deepEqual(errors, []); assert.equal(act(s.world, s.world.nations.get(n.id), 'spawnVehicle', { type: 'jeep' }).ok, false);
});
