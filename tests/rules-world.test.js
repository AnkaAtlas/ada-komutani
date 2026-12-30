import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld } from '../server/world.js';
import * as R from '../server/rules.js';
import { initMarket } from '../server/market.js';
import { stepNationAI, aiMoneyCap } from '../server/ai/nationAI.js';
import { countLand, footprintCells, hqLevel } from '../shared/terrain.js';

const finite = (o, path = '') => { if (typeof o === 'number') assert.ok(Number.isFinite(o), path + ' = ' + o); else if (o && typeof o === 'object' && !ArrayBuffer.isView(o)) for (const k in o) finite(o[k], path + '.' + k); };

test('1 saatlik hızlandırılmış dünya: AI büyür, NaN yok, insan ezilmez', () => {
  const w = createWorld(); let raids = 0, humanWars = 0, maxHumanWars = 0; const news = {}; w.out.news = (t, k) => { news[k] = (news[k] || 0) + 1; };
  w.simApi = { simAct: () => { raids++; return { ok: true }; } }; initMarket(w);
  for (let i = 1; i <= 12; i++) { const n = R.createNation(w, { name: 'Oyuncu ' + i, isAI: false, accountId: i }); if (i <= 4) { w.sessions.set(i, { accountId: i, nationId: n.id }); n.buildings[0].level = 2; n.units = { rifleman: 20, jeep: 4 }; } R.ensureAICount(w); }
  const ais = [...w.nations.values()].filter((n) => n.isAI); assert.equal(ais.length, 60); const st = (n) => ({ land: countLand(n.cells), b: n.buildings.length, score: n.score }), before = ais.map(st);
  let worst = 0, total = 0, steps = 0; const dt = 0.25;
  for (let t = 0; t < 3600; t += dt) {
    w.time += dt; R.stepRules(w, dt); const t0 = performance.now(); stepNationAI(w, dt); const ms = performance.now() - t0; total += ms; steps++; if (t > 60) worst = Math.max(worst, ms);
    if (steps % 40 === 0) for (const id of [1, 2, 3, 4]) { const h = [...w.nations.values()].find((n) => n.accountId === id); let k = 0; for (const [key, r] of w.relations) if (r.status === 'war' && key.split(':').map(Number).includes(h.id)) k++; maxHumanWars = Math.max(maxHumanWars, k); humanWars += k ? 1 : 0; }
  }
  const grown = ais.filter((n, i) => countLand(n.cells) > before[i].land || n.buildings.length > before[i].b).length, sum = (f) => ais.reduce((s, n) => s + f(n), 0);
  console.log(JSON.stringify({ büyüyen: grown, kara: [before.reduce((s, b) => s + b.land, 0), sum((n) => countLand(n.cells))], bina: [before.reduce((s, b) => s + b.b, 0), sum((n) => n.buildings.length)], hq: ais.map(hqLevel).sort().join(''), haber: news, baskın: raids, insanSavaş: [humanWars, maxHumanWars], ortMs: +(total / steps).toFixed(3), enKötüMs: +worst.toFixed(1), hava: ais.filter((n) => n.buildings.some((b) => b.type === 'airbase')).length }));
  assert.ok(grown >= 45, 'büyüyen ' + grown); assert.ok(news.war > 0 && news.ally > 0 && news.defeat > 0, 'dünya canlı'); assert.ok(maxHumanWars <= 1);
  for (const n of w.nations.values()) {
    finite({ ...n, cells: null }, n.name); assert.ok(n.money >= 0); if (n.isAI) assert.ok(n.money < aiMoneyCap(n) * 2.5, `${n.name} ${n.money}`);
    const used = new Set(); for (const b of n.buildings) for (const [x, z] of footprintCells(b.type, b.cx, b.cz, b.rot)) { const i = z * 32 + x; assert.ok(n.cells[i] && !used.has(i)); used.add(i); }
  }
  finite(w.market); assert.ok(total / steps < 3, 'ortalama ms ' + total / steps);
});
