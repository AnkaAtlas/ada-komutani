// Sunucusuz oynanış sınaması: sahte ağ + gerçek motor + gerçek oyun modülü. /dev/game.html (?v=fighter gibi araç seçilebilir)
import { createSettings } from '../src/settings.js';
import { createStore, bindStore } from '../src/store.js';
import { createEngine } from '../src/engine/engine.js';
import { createAudio } from '../src/audio/audio.js';
import { createGame } from '../src/game/game.js';
import { UNITS, WEAPONS, GRID, VEHICLE_TYPES } from '../../shared/config.js';
import { encodeEnt } from '../../shared/protocol.js';
import { packCells, slotPos, unitSpawn, homeSpawn } from '../../shared/terrain.js';

const $ = (i) => document.getElementById(i), canvas = $('view'), handlers = new Map(), t0 = Date.now() / 1000;
const emit = (t, m = {}) => { for (const f of handlers.get(t) || []) f({ t, ...m }); };
const cells = new Uint8Array(GRID * GRID); for (let z = 4; z < 28; z++) for (let x = 4; x < 28; x++) cells[z * GRID + x] = 1;
const mk = (id, slot, name, color) => { const [x, z] = slotPos(slot); return { id, name, color, emblem: 1, isAI: id > 1, online: true, slot, x, z, score: 0, reputation: 50, hqLevel: 5, shieldUntil: 0, landCount: 576, cells: packCells(cells), fillQueue: [], buildings: [['hq', 15, 15], ['airbase', 5, 8], ['warfactory', 18, 20], ['port', 26, 10], ['helipad', 20, 8]].map(([type, cx, cz], i) => ({ id: i + 1, type, cx, cz, rot: 0, level: type === 'hq' ? 5 : 1, hp: 1000, maxHp: 1000, doneAt: 0 })) }; };
const N = [mk(1, 0, 'Benim', '#2f6fde'), mk(2, 1, 'Hedef', '#d8443c')], ents = new Map(); let nextId = 10, mine = null;
const spawn = (type, nationId, p, q = [0, 0, 0, 1], v = [0, 0, 0]) => { const e = { id: nextId++, type, nationId, x: p[0], y: p[1], z: p[2], qx: q[0], qy: q[1], qz: q[2], qw: q[3], vx: v[0], vy: v[1], vz: v[2], hp: 1000, maxHp: 1000, flags: 16, sub: 0 }; ents.set(e.id, e); return e; };
function take(type) {
  if (mine) { ents.delete(mine.id); emit('snap', { time: net.time(), e: [], gone: [mine.id] }); } const n = store.mine(); let s;
  if (type === 'player') { const h = homeSpawn(n); s = { x: h[0], y: h[1], z: h[2], yaw: h[3] }; } else s = unitSpawn(n, n.buildings.find((b) => b.type === UNITS[type].from), type);
  const q = [0, Math.sin(s.yaw / 2), 0, Math.cos(s.yaw / 2)]; mine = spawn(type, 1, [s.x, s.y, s.z], q); const foot = type === 'player', ammo = {}; for (const w of foot ? ['rifle', 'sniper', 'rpg', 'manpads'] : UNITS[type].weapons) ammo[w] = foot ? WEAPONS[w].mag : WEAPONS[w].ammo;
  emit('correct', { id: mine.id, p: [s.x, s.y, s.z], q, v: [0, 0, 0] }); emit('you', { you: { entId: foot ? mine.id : 0, vehId: foot ? 0 : mine.id, vehType: foot ? null : type, hp: 100, maxHp: 100, dead: false, respawnAt: 0, ammo, reserve: {}, flares: 24, weapon: 'rifle' } });
}
const net = {
  connected: true, rtt: 0, time: () => Date.now() / 1000, on(t, f) { if (!handlers.has(t)) handlers.set(t, new Set()); handlers.get(t).add(f); return () => handlers.get(t).delete(f); },
  send(m) { if (m.t === 'move' && mine?.id === m.id) { [mine.x, mine.y, mine.z] = m.p; [mine.qx, mine.qy, mine.qz, mine.qw] = m.q; [mine.vx, mine.vy, mine.vz] = m.v; mine.flags = m.f; } if (m.t === 'weapon') store.you.weapon = m.w; if (m.t === 'reload') { store.you.reloadUntil = net.time() + 2; emit('you', { you: { ...store.you, reloadUntil: net.time() + 2 } }); setTimeout(() => emit('you', { you: { ...store.you, reloadUntil: 0, ammo: { ...store.you.ammo, [store.you.weapon]: WEAPONS[store.you.weapon].mag } } }), 2000); } },
  async act(a, x) { if (a === 'spawnVehicle') take(x.type); if (a === 'exit') take('player'); return { ok: true }; },
};
const settings = createSettings(), store = createStore(); bindStore(store, net); const audio = createAudio(settings);
const ui = { isTyping: () => false, isTabletOpen: () => false, toggleTablet() {}, openChat() {}, notify: (s) => console.log('[bildirim]', s) };
const engine = await createEngine({ canvas, settings }); await engine.load((p, s) => { $('info').textContent = Math.round(p * 100) + ' ' + s; });
const game = createGame({ engine, net, store, settings, ui, audio, canvas });
store.on('hello', () => { for (const n of store.nations.values()) engine.setNation(n); });
emit('hello', { time: t0, accountId: 1, nationId: 1, nations: N, relations: [['1:2', { status: 'war', warAt: 0 }]], market: { prices: {}, history: {} }, weather: { type: new URLSearchParams(location.search).get('w') || 'clear', wind: [4, 2] }, players: [[1, 'Ben']] });
emit('me', { me: { money: 1e6, weapons: ['rifle', 'sniper', 'rpg', 'manpads'], units: {} } }); engine.setEnvironment({ weather: store.weather }); engine.forceHour(11);
const [hx, hz] = [N[0].x, N[0].z], jet = spawn('fighter', 2, [hx, 300, hz]), tank = spawn('tank', 2, [hx + 60, 2.2, hz - 200]), man = spawn('rifleman', 2, [hx + 10, 2.2, hz - 60]), boat = spawn('patrol', 2, [hx + 420, 0, hz]); jet.flags = 16 | 512;
let tick = 0; setInterval(() => { // hedefler: daire çizen uçak, devriye gezen tank ve asker
  const t = net.time() - t0, w = 0.12, R = 900, put = (e, R2, w2, y, bank = 0) => { const a = t * w2, x = hx + (e.ox || 0) + Math.cos(a) * R2, z = hz + (e.oz || 0) + Math.sin(a) * R2; e.x = x; e.y = y; e.z = z; e.vx = -Math.sin(a) * R2 * w2; e.vz = Math.cos(a) * R2 * w2; const yaw = Math.atan2(-e.vx, -e.vz), cy = Math.cos(yaw / 2), sy = Math.sin(yaw / 2), cr = Math.cos(bank / 2), sr = Math.sin(bank / 2); e.qx = sy * sr; e.qy = sy * cr; e.qz = cy * sr; e.qw = cy * cr; e.ay = e.type === 'rifleman' ? yaw : 0; };
  put(jet, R, w, 300, -0.95); tank.oz = -200; put(tank, 60, 0.12, 2.2); man.oz = -60; put(man, 12, 0.35, 2.2); boat.ox = 420; put(boat, 60, 0.25, 0); emit('snap', { time: net.time(), e: [...ents.values()].map(encodeEnt), gone: [] }); tick++;
}, 1000 / 15);
for (const v of ['player', ...VEHICLE_TYPES]) { const b = document.createElement('button'); b.textContent = v === 'player' ? 'Asker' : UNITS[v].name; b.onclick = () => { take(v); canvas.focus(); }; $('bar').append(b); }
take(new URLSearchParams(location.search).get('v') || 'player');
let last = performance.now(), ms = 0; function frame(now) { requestAnimationFrame(frame); const dt = Math.min(0.1, (now - last) / 1000); last = now; const a = performance.now(); game.update(dt); ms += (performance.now() - a - ms) * 0.05; engine.update(dt, net.time()); engine.render(); const h = game.hud; $('x').style.cssText = `left:${h.cross.x}px;top:${h.cross.y}px;display:${h.cross.hidden ? 'none' : 'block'}`; $('a').style.cssText = `left:${h.aim?.x}px;top:${h.aim?.y}px;display:${h.aim ? 'block' : 'none'}`;
  $('info').textContent = `${h.mode} hız ${(h.speed * 3.6).toFixed(0)} km/sa  irtifa ${h.alt.toFixed(0)} m  G ${h.g.toFixed(1)}  AoA ${(h.aoa * 57.3).toFixed(1)}  gaz ${(h.throttle * 100).toFixed(0)}  ${h.stall ? 'STALL ' : ''}${h.prompt}\noyun ${ms.toFixed(2)} ms  fps ${engine.stats().fps}  silah ${h.weapon.id} ${h.weapon.ammo}`; } requestAnimationFrame(frame);
window.__ada = { engine, game, net, store, settings, ui, take, ents, get ms() { return ms; } };
