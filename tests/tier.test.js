import test from 'node:test';
import assert from 'node:assert/strict';
import { pickTier } from '../client/src/detect.js';
import { PRESETS, SCHEMA } from '../client/src/settings.js';

test('grafik düzeyi ölçüme göre seçilir', () => {
  assert.equal(pickTier({ gpu: 0.15, cpu: 17 }), 'high'); // RTX 3050 Ti
  assert.equal(pickTier({ gpu: 0.4, cpu: 17 }), 'low'); // yeni Intel UHD
  assert.equal(pickTier({ gpu: 2.5, cpu: 30 }), 'potato'); // eski tümleşik kart
  assert.equal(pickTier({ gpu: Infinity, cpu: 17 }), 'potato'); // ekran kartı yok
  assert.equal(pickTier({ gpu: 0.15, cpu: 80 }), 'potato'); // çok yavaş işlemci
  assert.equal(pickTier({ gpu: 0.15, cpu: 17, mem: 2 }), 'potato');
});
test('her kalite seçeneğinin geçerli ön ayarı var', () => {
  const items = Object.fromEntries(SCHEMA[0].items.map((i) => [i.id, i])); assert.deepEqual(Object.keys(items.quality.options).sort(), Object.keys(PRESETS).sort());
  for (const p of Object.values(PRESETS)) for (const [k, v] of Object.entries(p)) { const i = items[k]; assert.ok(i, k); if (i.type === 'range') assert.ok(v >= i.min && v <= i.max, k); if (i.type === 'choice') assert.ok(v in i.options, k); }
});
