import test from 'node:test';
import assert from 'node:assert/strict';
import { createLink } from '../client/src/link.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** İlk yanıtı geciken, sonra 2 ms'de yanıtlayan sahte sunucu */
function fakeSocket(sent) {
  let n = 0; return class { constructor() { this.readyState = 1; setTimeout(() => { this.onopen(); this.onmessage({ data: '{"t":"hello","time":1000}' }); }, 1); } send(s) { const m = JSON.parse(s); sent.push(m); if (m.t === 'ping') setTimeout(() => this.onmessage?.({ data: JSON.stringify({ t: 'pong', c: m.c, time: Date.now() / 1000 + 50 }) }), n++ ? 2 : 250); } close() { this.readyState = 3; this.onclose?.(); } };
}
test('girişteki tek yavaş yanıt pingi yüksek bırakmaz, saat en hızlı ölçüme uyar', async () => {
  const out = [], sent = [], l = createLink((m) => out.push(m), { Socket: fakeSocket(sent), pingMs: 60 }); l.handle({ k: 'open', g: 1, url: 'x', token: 'T' }); await sleep(900);
  const p = out.filter((m) => m.k === 'ping'); assert.ok(p.length > 6); assert.ok(p.at(-1).rtt < 45, `ping ${p.at(-1).rtt}`); assert.ok(Math.abs(p.at(-1).offset - 50) < 0.03, `saat ${p.at(-1).offset}`);
  assert.deepEqual(sent[0], { t: 'auth', token: 'T' }); assert.equal(out[0].m.t, 'hello'); l.handle({ k: 'close' }); const n = out.length; await sleep(150); assert.equal(out.length, n, 'kapatınca sessiz kalmalı');
});
test('hat koparsa bir kez bildirir', async () => {
  const out = []; let sock; const F = fakeSocket([]), S = class extends F { constructor() { super(); sock = this; } }; const l = createLink((m) => out.push(m), { Socket: S, pingMs: 1000 }); l.handle({ k: 'open', g: 7, url: 'x', token: 'T' }); await sleep(20); sock.close(); sock.close();
  assert.deepEqual(out.filter((m) => m.k === 'closed'), [{ k: 'closed', g: 7 }]);
});
