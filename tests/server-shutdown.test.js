import test from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../server/rules.js';
import { createWorld, relStatus } from '../server/world.js';
import { initMarket } from '../server/market.js';
import { stepNationAI } from '../server/ai/nationAI.js';
import { startServer } from '../server/index.js';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const sim = { stepSim() {}, joinPlayer() {}, leavePlayer() {}, buildSnapshot: () => null, simAct: () => ({ ok: true }) };
test('sinyalle kapanış bütün dünyayı yazar', async (t) => {
  const dataDir = mkdtempSync(join(tmpdir(), 'ada-')); t.after(() => rmSync(dataDir, { recursive: true, force: true })); const log = console.log, exit = process.exit; console.log = () => {}; let code = null; process.exit = (c) => { code = c; };
  t.after(() => { console.log = log; process.exit = exit; }); const s = await startServer({ port: 0, host: '127.0.0.1', dataDir, sim }); const r = await fetch(`http://127.0.0.1:${s.port}/api/register`, { method: 'POST', body: JSON.stringify({ name: 'Sinyal', password: 'gizli123', nation: 'Sinyal Adası' }) }); assert.equal(r.status, 200);
  const n = [...s.world.nations.values()][0]; n.money = 9876; process.emit('SIGTERM'); await s.close(); await new Promise((ok) => setTimeout(ok, 20)); assert.equal(code, 0); assert.equal(process.listenerCount('SIGTERM'), 0);
  const b = await startServer({ port: 0, host: '127.0.0.1', dataDir, sim, quiet: true }); assert.equal(b.world.nations.get(n.id).money, 9876); await b.close();
});
test('AI insan teklifine yanıt verir: diplomat kabul, savaşçı ret', (t) => {
  t.mock.method(Math, 'random', () => 0.5); // yanıt olasılıkla verilir; zar sabitlenmezse test arada bir kalır
  for (const [personality, want] of [['diplomat', 'ally'], ['savasci', 'peace']]) {
    const w = createWorld(); w.simApi = sim; initMarket(w); const h = R.createNation(w, { name: 'İnsan', accountId: 1 }), n = R.createNation(w, { name: 'Aİ', isAI: true, personality }); w.sessions.set(1, {}); assert.ok(R.act(w, h, 'ally', { to: n.id }).ok);
    for (let i = 0; i < 40; i++) { w.time += 0.25; stepNationAI(w, 0.25); } assert.equal(relStatus(w, h.id, n.id), want); assert.equal(w.relations.values().next().value.offer, null);
  }
});
