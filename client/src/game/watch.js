// Uzaktan izleme: baskındaki ya da cephedeki birliklerini yörünge kamerasıyla izler. Kendi askerin olduğu yerde durur.
import { UNITS } from '../../../shared/config.js';
import { hqOf, buildingPose } from '../../../shared/terrain.js';
import { clamp, wrapPi } from '../../../shared/geom.js';

const KEY = (c) => (c || '').replace(/^Key|^Digit/, '');
export function createWatch({ net, store, settings, ui, views, cam, input, audio, player }) {
  const W = { on: null, id: 0, yaw: 0, pitch: -0.35, dist: 9, want: 9, x: 0, y: 0, z: 0, text: '', first: true, busy: false }; const list = [];
  /** what: {raid:id} | {raid:id, ride:true} gemiye bin | {sail:adaId} gemiyle git | {front:true} */
  W.start = async (what) => {
    if (W.busy) return; W.busy = true; const r = what.sail ? await net.act('sail', { to: what.sail }) : await net.act('watch', what); W.busy = false; if (r.ok && what.sail) what = { raid: r.data.id, ride: true }; if (!r.ok) return ui.notify(r.err || 'İzlenemiyor', 'bad');
    if (what.ride) views.setOwn(0); // gemideyken askerin yerini sunucu belirler
    W.on = what; W.cx = r.data.x; W.cz = r.data.z; W.id = 0; W.first = true; W.yaw = cam.yaw; const sea = what.ride || store.raids.find((r) => r.id === what.raid)?.state === 'out'; W.pitch = sea ? -0.6 : -0.35; W.want = W.dist = sea ? 24 : 9; input.release(); // gemide bordayı aşan bakış
  };
  W.stop = (tell = true) => { if (!W.on) return; if (W.on.ride) views.setOwn(player.id); W.on = null; W.text = ''; cam.first = true; input.release(); if (tell) net.act('watch', {}); };
  const off = [net.on('watch', (m) => { if (!m.on && W.on) { W.stop(false); if (m.why) ui.notify(m.why, 'info'); } }), net.on('hello', () => W.stop(false))];
  /** Sıradaki / önceki birlik */
  W.next = (d) => { if (!list.length || W.on?.ride) return; const i = list.findIndex((v) => v.id === W.id); W.id = list[(i + d + list.length) % list.length].id; audio.ui?.('click'); };
  W.key = (a, code) => { if (!W.on) return false; if (a === 'use' || code === 'Escape') W.stop(); else if (code === 'Space' || a === 'right') W.next(1); else if (a === 'left') W.next(-1); else return a !== 'tablet' && a !== 'map' && a !== 'chat'; return true; };
  W.mouse = (b, down) => { if (!W.on) return false; if (down) W.next(b === 2 ? -1 : 1); return true; };
  W.wheel = (d) => { if (!W.on) return false; W.want = clamp(W.want * (d > 0 ? 1.18 : 0.85), 4, 220); return true; };

  function collect() { // izlenen yerdeki kendi birliklerim; piyade önce
    list.length = 0; const r0 = W.on.raid && store.raids.find((r) => r.id === W.on.raid), n0 = r0 && store.nations.get(r0.to), sea = r0 && (r0.state === 'out' || W.on.ride); if (sea) { W.cx = r0.x; W.cz = r0.z; } else if (n0) { W.cx = n0.x; W.cz = n0.z; } const R = W.on.front ? 460 : sea ? 900 : 2600; for (const v of views.map.values()) if (v.def && !v.own && !v.pid && v.hp > 0 && v.nationId === store.nationId && (v.x - W.cx) ** 2 + (v.z - W.cz) ** 2 < R * R) list.push(v);
    list.sort((a, b) => (b.cls === 'soldier') - (a.cls === 'soldier') || a.id - b.id);
  }
  W.update = (dt) => {
    collect(); let v = W.on.ride ? views.get(player.id) : list.find((q) => q.id === W.id); if (W.on.ride && !v && !list.length) v = null; if (!v && list.length) { let bd = 1e18; for (const q of list) { const d = (q.x - W.x) ** 2 + (q.z - W.z) ** 2 + (q.cls === 'soldier' ? 0 : 1e8); if (d < bd) { bd = d; v = q; } } W.id = v.id; if (v.def.size[2] > 3) W.want = Math.max(8, v.def.size[2] * 1.7); } // öldüyse en yakın arkadaşına geç
    if (input.active()) { const k = 0.0021 * settings.v.sens; W.yaw = wrapPi(W.yaw - input.dx * k); W.pitch = clamp(W.pitch - input.dy * k, -1.45, 0.5); }
    let tx = W.cx, ty = 6, tz = W.cz, want = W.want; const raid = W.on.raid && store.raids.find((r) => r.id === W.on.raid);
    if (v) { tx = v.x; ty = v.y + Math.min(6, v.def.size[1] * 0.75); tz = v.z; } else { want = 330; W.yaw = wrapPi(W.yaw + dt * 0.05); const n = raid && store.nations.get(raid.to), q = n?.buildings && hqOf(n); if (q) { const p = buildingPose(n, q); tx = p.x; tz = p.z; } }
    const far = Math.hypot(tx - W.x, tz - W.z) > 60 || W.first, k = far && W.first ? 1 : 1 - Math.exp(-dt * (far ? 5 : 14)); W.x += (tx - W.x) * k; W.y += (ty - W.y) * k; W.z += (tz - W.z) * k; W.dist = W.first ? want : W.dist + (want - W.dist) * Math.min(1, dt * 5); W.first = false;
    cam.watch(W.x, W.y, W.z, W.yaw, v ? W.pitch : Math.min(W.pitch, -0.45), W.dist, dt);
    const end = `[${KEY(settings.keys.use)}] bitir`; const eta = raid && raid.state === 'out' ? Math.max(0, Math.round((raid.eta > 1e6 ? raid.eta - net.time() : raid.eta) || 0)) : 0, way = eta ? `, varışa ${eta} sn` : ''; if (W.on.ride) W.text = `Gemidesin${eta ? way : ', karaya çıkılıyor'}  [${KEY(settings.keys.use)}] üsse dön`; else if (v) { const i = list.indexOf(v) + 1; W.text = `${UNITS[v.type]?.name || 'Birlik'} ${i}/${list.length}, can %${Math.round(v.hp / (v.maxHp || 1) * 100)}${way}  [Boşluk] sıradaki  ${end}`; } else { W.text = `${eta ? `Birliklerin yolda, varışa ${eta} sn` : 'Birlikler bekleniyor'}  ${end}`; }
  };
  W.dispose = () => { for (const f of off) f(); }; return W;
}
