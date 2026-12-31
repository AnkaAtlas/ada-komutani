import test from 'node:test';
import assert from 'node:assert/strict';
import { createSettings, normalizeTabOrder, moveTabOrder, stepTabOrder } from '../client/src/settings.js';

const DEFS = ['base', 'build', 'edit', 'gov', 'army', 'jobs', 'invest', 'diplo', 'map', 'rank', 'news', 'settings', 'profile', 'help', 'admin'];

function mockStorage() {
  const m = new Map();
  const prev = globalThis.localStorage;
  globalThis.localStorage = {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    clear: () => m.clear(),
  };
  return () => {
    if (prev === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = prev;
  };
}

test('normalizeTabOrder: geçersiz ve tekrarlı kimlikleri temizler, eksik/yeni sekmeleri varsayılan sırayla sona ekler', () => {
  assert.deepEqual(normalizeTabOrder([], DEFS), DEFS);
  assert.deepEqual(normalizeTabOrder(null, DEFS), DEFS);
  assert.deepEqual(normalizeTabOrder(['map', 'army', 'map', 'bilinmeyen', 123, null, 'diplo'], DEFS), [
    'map', 'army', 'diplo',
    'base', 'build', 'edit', 'gov', 'jobs', 'invest', 'rank', 'news', 'settings', 'profile', 'help', 'admin',
  ]);
  // Yeni sekme eklendiğinde eski kayıt bunu kaybetmez
  const extended = [...DEFS, 'yeniSekme'];
  const norm = normalizeTabOrder(['diplo', 'base'], extended);
  assert.equal(norm.length, extended.length);
  assert.equal(norm[0], 'diplo');
  assert.equal(norm[1], 'base');
  assert.equal(norm.at(-1), 'yeniSekme');
});

test('moveTabOrder ve stepTabOrder: sekmeleri doğru sıraya taşır ve sınır dışı işlemleri güvenle yok sayar', () => {
  const moved = moveTabOrder([], DEFS, 'map', 'base');
  assert.equal(moved[0], 'map');
  assert.equal(moved[1], 'base');
  assert.equal(moved.length, DEFS.length);

  const movedEnd = moveTabOrder(moved, DEFS, 'map', 'admin');
  assert.equal(movedEnd.at(-1), 'map');
  assert.equal(movedEnd.length, DEFS.length);

  // Bilinmeyen veya aynı kimlik sırayı bozmaz
  assert.deepEqual(moveTabOrder(moved, DEFS, 'yok', 'base'), moved);
  assert.deepEqual(moveTabOrder(moved, DEFS, 'base', 'base'), moved);

  // Yukarı / aşağı adım taşıma
  const up = stepTabOrder(DEFS, DEFS, 'build', -1);
  assert.deepEqual(up.slice(0, 3), ['build', 'base', 'edit']);
  const dn = stepTabOrder(DEFS, DEFS, 'base', 1);
  assert.deepEqual(dn.slice(0, 3), ['build', 'base', 'edit']);
  // Başta yukarı ve sonda aşağı değişmez
  assert.deepEqual(stepTabOrder(DEFS, DEFS, 'base', -1), DEFS);
  assert.deepEqual(stepTabOrder(DEFS, DEFS, 'admin', 1), DEFS);
});

test('createSettings: tabOrder localStorage üzerinde saklanır, yeniden yüklenir ve reset ile sıfırlanır', () => {
  const restore = mockStorage();
  try {
    const s1 = createSettings();
    assert.deepEqual(s1.v.tabOrder, []);

    const events = [];
    s1.onChange((id, val) => events.push({ id, val }));

    const custom = moveTabOrder([], DEFS, 'diplo', 'base');
    s1.set('tabOrder', custom);
    assert.deepEqual(s1.v.tabOrder, custom);
    assert.equal(events.at(-1).id, 'tabOrder');

    // Yeni oturumda localStorage'dan aynen okunur
    const s2 = createSettings();
    assert.deepEqual(s2.v.tabOrder, custom);

    // Sıfırlama tabOrder'ı varsayılana ([]) döndürür
    s2.reset();
    assert.deepEqual(s2.v.tabOrder, []);
    const s3 = createSettings();
    assert.deepEqual(s3.v.tabOrder, []);
  } finally {
    restore();
  }
});
