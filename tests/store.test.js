import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore, bindStore } from '../client/src/store.js';

test('depo: dinleme çalışır, fethedilen adalar sahibine göre çözülür', () => {
  const h = new Map(), net = { on: (t, f) => h.set(t, f) }, s = createStore(); bindStore(s, net); let you = 0; s.on('you', () => you++);
  const nat = (id, slot, owner = 0) => ({ id, slot, owner, name: 'N' + id }); h.get('hello')({ accountId: 1, nationId: 1, nations: [nat(1, 0), nat(2, 1), nat(3, 2, 1), nat(4, 3, 2)], relations: [['1:2', { status: 'war', warAt: 0 }]], market: {}, weather: {}, players: [] }); h.get('you')({ you: { hp: 1 } }); assert.equal(you, 1);
  assert.equal(s.relTo(3).status, 'self'); assert.equal(s.relTo(4).status, 'war'); assert.deepEqual(s.islands().map((n) => n.id), [1, 3]); assert.equal(s.site().id, 1); assert.deepEqual(s.siteArg(), {}); s.setSite(3); assert.deepEqual(s.siteArg(), { on: 3 }); s.setSite(4); assert.equal(s.site().id, 1, 'başkasının adası yönetilemez');
  h.get('nation')({ n: { ...nat(3, 2), owner: 2 } }); assert.equal(s.relTo(3).status, 'war');
});
