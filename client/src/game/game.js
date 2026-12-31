// Oyunun istemci tarafı: girdi, kamera, varlıklar, yerel fizik, silah, inşaat modu ve HUD verisi. Arayüz: docs/CONTRACT.md
import * as THREE from 'three';
import { UNITS, WEAPONS, FRONT_RADIUS } from '../../../shared/config.js';
import { buildingPose, hqOf, inFrontZone, inTerritory } from '../../../shared/terrain.js';
import { F } from '../../../shared/protocol.js';
import { clamp, wrapPi, yawTo, hash2 } from '../../../shared/geom.js';
import { toYPR } from '../../../shared/physics/index.js';
import { createCollision } from './world.js';
import { createInput } from './input.js';
import { createViews, modelType } from './views.js';
import { createCam } from './camera.js';
import { createPlayer } from './player.js';
import { createWeapons, SHOT_SOUND } from './weapons.js';
import { createBuild } from './build.js';
import { createWatch } from './watch.js';
import { createHands } from './hands.js';

const COL = { self: '#f2d58b', ally: '#46b5e8', enemy: '#f08a24', war: '#ef4136', peace: '#a9bdc0' };
const MODE = { soldier: 'foot', land: 'land', sea: 'sea', plane: 'plane', heli: 'heli' };
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3();

export function createGame({ engine, net, store, settings, ui, audio, canvas }) {
  const world = createCollision(store), off = []; const cb = {}; const input = createInput({ canvas, settings, ui, on: cb });
  const views = createViews({ engine, net, store, audio, settings, world }), cam = createCam({ engine, settings, world });
  const player = createPlayer({ net, store, settings, world, cam, input, views, audio, engine });
  const wp = createWeapons({ engine, net, store, audio, world, views, cam, player, input });
  const build = createBuild({ engine, net, store, ui, audio, input, cam });
  const watch = createWatch({ net, store, settings, ui, views, cam, input, audio, player });
  const hands = createHands({ engine, store }); wp.fpMuzzle = (o) => hands.muzzle(o);
  let correct = null, wantId = 0, deadAt = 0, deadPos = { x: 0, y: 5, z: 60 }, running = true, stopped = false, warnT = 0, mkT = 0, useBusy = false, tabletWas = false, clock = 0, lastLock = null, gunHeld = false, slow = 0;

  const hud = {
    mode: 'none', hp: 0, maxHp: 100, weapon: { id: null, ammo: 0, reserve: 0, reloading: 0 }, weapons: [], speed: 0, alt: 0, agl: 0, heading: 0, pitch: 0, roll: 0, throttle: 0, burner: false, g: 1, aoa: 0, vspeed: 0, stall: false, gear: true, flares: 0,
    lock: null, incoming: [], warn: null, cross: { x: 0, y: 0, spread: 6, hidden: false }, lead: null, aim: null, hitmark: { t: -9, kill: false, head: false }, hurt: [], prompt: '', zoom: false, markers: [], x: 0, y: 0, z: 0, yaw: 0, contacts: [], respawnAt: 0, killer: null, buildInfo: null, stall_: 0,
  };
  delete hud.stall_;
  const T = () => performance.now() / 1000, relOf = (nid) => { const r = store.relTo(nid); return r.status === 'self' ? 'self' : r.status; };
  const keyName = (a) => { const c = settings.keys[a] || ''; return c.replace(/^Key|^Digit/, '').replace('ShiftLeft', 'Shift').replace('ControlLeft', 'Ctrl').replace('Space', 'Boşluk'); };

  // ---------- Sunucu iletileri ----------
  const on = (t, f) => off.push(net.on(t, f));
  on('correct', (m) => { if (player.id === m.id && player.s) player.correct(m); else correct = m; });
  on('shot', (m) => {
    if (m.by && m.by === player.id) return; const w = WEAPONS[m.w]; if (!w) return; const v = m.by ? views.get(m.by) : null;
    if (w.kind === 'bullet' || w.kind === 'shell' || w.kind === 'rocket') engine.fx.shot({ o: m.o, d: m.d, v: m.v, w: m.w }); engine.fx.muzzle(m.o, m.d, m.w); audio.play(SHOT_SOUND[m.w] || 'shot_mg', { pos: m.o, rate: 0.94 + Math.random() * 0.12 }); if (v) v.kick = 1; else if (!m.by) aimTurret(m);
    // yakından geçen mermi: hafif sarsıntı yerine hasar yönü sunucudan gelir
  });
  /** Savunma binası ateş edince tareti o yöne döner */
  function aimTurret(m) { const n = store.nations.get(m.n); if (!n?.buildings || !engine.aimBuilding) return; let best = null, bd = 144; for (const b of n.buildings) { if (b.type !== 'bunker' && b.type !== 'flak' && b.type !== 'coastgun' && b.type !== 'sam') continue; const p = buildingPose(n, b), d = (p.x - m.o[0]) ** 2 + (p.z - m.o[2]) ** 2; if (d < bd) { bd = d; best = b; } } if (best) engine.aimBuilding(n.id, best.id, yawTo(m.d[0], m.d[2]), Math.asin(clamp(m.d[1], -1, 1))); }
  on('hit', (m) => { engine.fx.hit(m.p, m.k, m.w); audio.play(m.k === 'metal' || m.k === 'building' ? 'hit_metal' : m.k === 'water' ? 'splash' : 'hit_flesh', { pos: m.p, vol: 0.7, rate: 0.9 + Math.random() * 0.2 }); });
  on('boom', (m) => { engine.fx.boom(m.p, m.r, m.k); audio.play(m.k === 'water' ? 'boom_water' : m.r > 9 ? 'boom_big' : 'boom_small', { pos: m.p, rate: 0.9 + Math.random() * 0.2 }); });
  on('flare', (m) => { audio.play('flare', { pos: m.p }); for (let i = 0; i < 3; i++) setTimeout(() => { const v = views.get(m.id), p = v ? [v.x, v.y + 0.5, v.z] : m.p; engine.fx.flare(p, [m.v[0] * 0.7 + (i - 1) * 9 * Math.random(), m.v[1] * 0.7 - 6, m.v[2] * 0.7 + (Math.random() - 0.5) * 16]); }, i * 130); });
  on('hitmark', (m) => { hud.hitmark = { t: T(), kill: !!m.kill, head: !!m.head }; audio.play(m.kill ? 'kill' : 'hitmark', { vol: 0.8, rate: m.head ? 1.25 : 1 }); });
  on('dmg', (m) => { hud.hurt.push({ yaw: m.dir, t: T() }); if (hud.hurt.length > 6) hud.hurt.shift(); if (player.cls === 'soldier') { engine.fx.addShake?.([player.s.x, player.s.y, player.s.z], 0.22); audio.play('hit_flesh', { vol: 0.6 }); } else audio.play('hit_metal', { vol: 0.5 }); });
  on('died', (m) => { hud.killer = { name: m.by || null, w: m.w }; hud.respawnAt = m.respawnAt || 0; });
  on('lock', (m) => { hud.warn = m.state === 'none' ? null : m.state; lastLock = T(); });
  on('offline', () => { input.release(); ui.notify('Bağlantı koptu, yeniden deneniyor', 'bad'); });
  on('hello', () => { stopped = false; correct = null; wantId = 0; player.end(); views.setOwn(0); hud.mode = 'none'; build.cancel(); });
  off.push(store.on('you', (y) => { const id = y.vehId || y.entId || 0; if (id !== wantId) { if (y.vehId && player.id) views.boarded(player.id); wantId = id; } hud.respawnAt = y.dead ? y.respawnAt || hud.respawnAt : 0; if (!y.dead) deadAt = 0; }));

  // ---------- Denetim değişimi ----------
  function takeOver() {
    if (wantId === player.id) return;
    if (!wantId) { if (player.s) { deadPos = { x: player.s.x, y: player.s.y, z: player.s.z, r: 5 + player.def.size[2] }; } player.end(); views.setOwn(0); deadAt ||= T(); input.release(); build.cancel(); return; }
    const y = store.you, type = y.vehId ? y.vehType : 'player', v = views.get(wantId); let c = correct && correct.id === wantId ? correct : null; if (!c && v?.srv) { const s = v.srv; c = { p: [s.x, s.y, s.z], q: [s.qx, s.qy, s.qz, s.qw], v: [s.vx, s.vy, s.vz] }; } if (!c) return;
    const wasFoot = player.cls === 'soldier'; player.begin(wantId, type, c); correct = null; views.setOwn(wantId); wp.reset(); player.cockpit = false; hud.killer = null; hud.warn = null; if (UNITS[modelType(type)].cls !== 'soldier' && wasFoot && settings.v.showHints) hint(player.cls);
  }
  function hint(cls) {
    const k = keyName; const t = { plane: `${k('forward')} gaz${player.type === 'fighter' ? `, ${k('sprint')} art yakıcı` : ''}. Hızlanınca fareyi yukarı çek.`, heli: `${k('jump')} yüksel, ${k('crouch')} alçal, ${k('forward')}${k('left')}${k('back')}${k('right')} hareket.`, land: 'Tareti fareyle çevir, sağ tıkla yakınlaş.', sea: `${k('forward')}/${k('back')} gaz kolu yerinde kalır. ${k('brake')} motoru durdurur.` }[cls]; if (t) ui.notify(t, 'info');
  }

  // ---------- Tuşlar ----------
  cb.key = (a, code, e) => {
    audio.unlock?.(); if (stopped || hud.mode === 'none') return; if (ui.isTabletOpen()) { if (a === 'tablet' || code === 'Escape') ui.toggleTablet(); return; } if (watch.key(a, code)) return; if (build.key(a, code)) return;
    if (a === 'tablet') { input.release(); return ui.toggleTablet(); } if (a === 'map') { input.release(); return ui.toggleTablet('map'); } if (a === 'build') { input.release(); return ui.toggleTablet('build'); } if (a === 'chat') { input.release(); return ui.openChat(); }
    if (!player.s) return; const n = /^Digit([1-9])$/.exec(code); if (n) return wp.select(+n[1] - 1);
    if (a === 'use') use(); else if (a === 'reload') wp.reload(); else if (a === 'flare') wp.flare(); else if (a === 'gear' && player.cls === 'plane') { if (!player.s.ground) player.gearDown = !player.gearDown; } else if (a === 'mark') markAim(); else if (a === 'lock') wp.cycle = 1; else if (a === 'view' && player.cls === 'soldier') { settings.set('firstPerson', !settings.v.firstPerson); if (settings.v.showHints) ui.notify(settings.v.firstPerson ? 'Birinci şahıs görüş' : 'Omuz üstü görüş', 'info'); } else if (a === 'view') { player.cockpit = !player.cockpit; cam.first = true; } void e;
  };
  cb.mouse = (b, down, e) => { audio.unlock?.(); if (watch.mouse(b, down)) return; if (build.mouse(b, down, e)) return; if (b === 1 && down) wp.cycle = 1; };
  cb.wheel = (d) => { if (watch.wheel(d)) return; if (build.wheel(d)) return; if (player.cls) wp.next(d); };
  cb.lock = (l) => { if (!l && player.s && !ui.isTabletOpen() && !build.mode) input.release(); };

  function nearVehicle() {
    const s = player.s; let best = null, bd = 1e9; for (const v of views.map.values()) { if (!v.def || v.cls === 'soldier' || v.flags & F.DRIVEN || v.hp <= 0 || v.pid) continue; const r = store.relTo(v.nationId).status; if (r !== 'self' && r !== 'ally') continue; if (v.speed > 2) continue; const d = Math.hypot(v.x - s.x, v.z - s.z) - v.def.size[2] / 2; if (d < 5 && Math.abs(v.y - s.y) < 9 && d < bd) { bd = d; best = v; } } return best;
  }
  async function use() {
    if (useBusy || !player.s) return; useBusy = true; try {
      if (player.cls === 'soldier') { const v = nearVehicle(); if (!v) { const f = factory(); if (f) ui.toggleTablet('army'); return; } const r = await net.act('enter', { id: v.id }); if (!r.ok) ui.notify(r.err, 'bad'); }
      else { const st = store.mine(), sp = Math.hypot(player.s.vx, player.s.vy, player.s.vz); void st; void sp; const r = await net.act('exit', {}); if (!r.ok) ui.notify(r.err, 'bad'); }
    } finally { useBusy = false; }
  }
  /** N: bakılan yeri işaretler; işaretli yere bakılıyorsa kaldırır */
  async function markAim() {
    const c = engine.camera.position, H = world.ray(c, cam.fwd, 8000, true, {}); if (!H.kind) return ui.notify('İşaret koymak için karaya, denize ya da binaya bak', 'info'); // nişan ışını silah menziliyle sınırlı, bu değil
    const p = v1.copy(c).addScaledVector(cam.fwd, H.t).clone(), old = store.markNear(p.x, p.z, Math.max(12, H.t * 0.05));
    if (old) { store.dropMark(old); audio.ui?.('click'); return ui.notify(`${old.name} kaldırıldı`, 'info'); }
    const r = await store.addMark(p.x, p.z); if (!r.ok) return ui.notify(r.err, 'bad'); audio.ui?.('ok'); ui.notify(r.seen ? `${r.m.name} kondu, ${r.seen} müttefikin de görüyor` : `${r.m.name} kondu`, 'info');
  }
  /** Kendi ya da müttefikinin üretim binasının yanında mı */
  function factory() { const s = player.s, n = [...store.nations.values()].find((q) => ['self', 'ally'].includes(store.relTo(q.id).status) && inTerritory(q, s.x, s.z)); if (!n?.buildings) return null; for (const b of n.buildings) { if (!['warfactory', 'port', 'helipad', 'airbase'].includes(b.type) || b.doneAt > net.time() || b.hp <= 0) continue; const p = buildingPose(n, b), R = b.type === 'airbase' ? 125 : 32; if (Math.hypot(p.x - s.x, p.z - s.z) < R) return b; } return null; }

  // ---------- HUD ----------
  const W = () => canvas.clientWidth || innerWidth, H = () => canvas.clientHeight || innerHeight;
  function project(x, y, z, o) { v1.set(x, y, z).applyMatrix4(engine.camera.matrixWorldInverse); if (v1.z > -0.05) return null; v1.applyMatrix4(engine.camera.projectionMatrix); o = o || {}; o.x = (v1.x + 1) / 2 * W(); o.y = (1 - v1.y) / 2 * H(); return o; }
  const pools = { mk: [], pt: {} };
  function mark(k, x, y, z, kind, label, dist, color, hp, type) { const p = project(x, y, z, pools.mk[k]); if (!p || p.x < -80 || p.y < -80 || p.x > W() + 80 || p.y > H() + 80) return k; pools.mk[k] = p; p.kind = kind; p.label = label; p.dist = dist; p.color = color; p.hp = hp; p.type = type; hud.markers.push(p); return k + 1; }
  function markers() {
    hud.markers.length = 0; let k = 0; const c = engine.camera.position, me = store.mine();
    for (const v of views.map.values()) {
      if (v.own || !v.obj || (v.def && v.hp <= 0)) continue; const d = v.dist;
      if (v.type === 'crate') { if (d < 900) k = mark(k, v.x, v.y + 1.6, v.z, 'crate', 'Sandık', d, '#ffd35a', null, null); continue; } if (!v.def) continue;
      const rel = relOf(v.nationId), hostile = wp.hostile(v.nationId, v.x, v.z), air = v.def.armor === 'air', max = v.cls === 'soldier' && watch.on ? 75 : v.cls === 'soldier' ? (rel === 'self' || rel === 'ally' ? 260 : 110) : air ? 4500 : v.cls === 'sea' ? 2600 : 700; if (d > max) continue;
      if (rel === 'peace' && !hostile && d > 220 && !v.pid) continue; if (v.flags & F.DRIVEN ? false : v.speed < 1 && d > 60 && v.cls !== 'soldier' && rel !== 'war' && rel !== 'enemy' && !v.pid && rel !== 'self') continue;
      if (hostile && !air) { // görüş hattı: seyrek yenilenir
        if (!(v.losT > T())) { v.losT = T() + 0.35 + Math.random() * 0.2; v1.set(v.x - c.x, v.y + v.def.size[1] * 0.75 - c.y, v.z - c.z); const L = v1.length(); v1.divideScalar(L || 1); v.los = world.ray(c, v1, L, true).t >= L - 3; } if (!v.los) continue; }
      if (hostile && v.cls === 'soldier' && d > 45 && wp.aimUnit !== v) continue;
      const name = v.pid ? store.players.get(v.pid) || 'Oyuncu' : v.cls === 'soldier' ? '' : v.def.name; k = mark(k, v.x, v.y + v.def.size[1] + 0.35, v.z, v.pid ? 'player' : hostile ? 'war' : rel, name, d, hostile ? COL.war : COL[rel] || COL.peace, v.hp / (v.maxHp || 1), v.pid && v.cls === 'soldier' ? 'dot' : modelType(v.type));
    }
    if (me) { const q = hqOf(me), p = q && buildingPose(me, q), d = p ? Math.hypot(p.x - c.x, p.z - c.z) : 0; if (p && d > 90) k = mark(k, p.x, 20, p.z, 'home', 'Üssün', d, COL.self); }
    for (const n of store.islands()) if (n !== me) { const d = Math.hypot(n.x - c.x, n.z - c.z); if (d > 300 && d < 8000) k = mark(k, n.x, 20, n.z, 'home', n.name, d, COL.self); }
    const cm = hud.marks ||= []; cm.length = 0; for (const m of store.liveMarks()) { const d = Math.hypot(m.x - c.x, m.z - c.z); cm.push({ yaw: Math.atan2(-(m.x - c.x), -(m.z - c.z)), color: m.color }); k = mark(k, m.x, Math.max(world.heightAt(m.x, m.z), 0) + 2.5, m.z, 'mark', m.name, d, m.color); }
    const df = Math.hypot(c.x, c.z); if (df > FRONT_RADIUS + 60) k = mark(k, 0, 30, 0, 'front', 'Cephe', df, '#ff9a4d');
    // savaştaki devletlerin karargâhı
    for (const n of store.nations.values()) { if (n.id === store.nationId || (n.eliminated && !n.owner) || !n.buildings) continue; const r = store.relTo(n.id); if (r.status !== 'war') continue; const q = hqOf(n); if (!q) continue; const p = buildingPose(n, q), d = Math.hypot(p.x - c.x, p.z - c.z); if (d < 6000) k = mark(k, p.x, 20, p.z, 'objective', n.name, d, COL.war, q.hp / q.maxHp); }
  }
  function contacts() {
    const l = hud.contacts; l.length = 0; for (const v of views.map.values()) { if (v.own || (v.def && v.hp <= 0)) continue; if (v.type === 'crate') { l.push({ x: v.x, z: v.z, kind: 'crate', rel: 'self' }); continue; } if (!v.def) { if (v.type === 'missile') l.push({ x: v.x, z: v.z, kind: 'missile', rel: 'war' }); continue; } const h = wp.hostile(v.nationId, v.x, v.z); if (h && v.cls === 'soldier' && !v.los && v.dist > 60) continue; l.push({ x: v.x, z: v.z, kind: modelType(v.type), rel: h ? 'war' : relOf(v.nationId) }); }
    for (const c of store.contacts) if (!views.get(c.id)) l.push({ x: c.x, z: c.z, kind: c.type, rel: c.rel });
  }
  function incoming() {
    const l = hud.incoming; l.length = 0; const s = player.s; if (!s || player.cls === 'soldier') return; for (const v of views.map.values()) { if (v.type !== 'missile' || store.relTo(v.nationId).status === 'self') continue; const dx = s.x - v.x, dy = s.y - v.y, dz = s.z - v.z, d = Math.hypot(dx, dy, dz), sp = v.speed || 1; if (d > 3500 || (dx * v.vx + dy * v.vy + dz * v.vz) / (d * sp) < 0.85) continue; l.push({ yaw: yawTo(-dx, -dz), dist: d }); } l.sort((a, b) => a.dist - b.dist); if (l.length > 4) l.length = 4;
  }
  const pt = (n, p) => (p ? project(p.x, p.y, p.z, pools.pt[n] ||= {}) : null);
  function fillHud(dt) {
    const y = store.you, s = player.s; hud.buildInfo = build.info; hud.hp = y?.hp ?? 0; hud.maxHp = y?.maxHp || 100; hud.flares = y?.flares ?? 0; hud.lead = hud.aim = null; hud.zoom = false;
    if (!s) { hud.mode = store.nationId && deadAt ? 'dead' : store.nationId && y?.dead ? 'dead' : 'none'; hud.x = deadPos.x; hud.y = deadPos.y; hud.z = deadPos.z; hud.yaw = Math.atan2(-cam.fwd.x, -cam.fwd.z); hud.prompt = ''; hud.lock = null; hud.cross.hidden = true; hud.incoming.length = 0; mkT -= dt; if (mkT <= 0) { mkT = 0.12; contacts(); } hud.markers.length = 0; return; }
    if (watch.on) { // uzaktan izleme: silah ve araç göstergeleri yok, harita izlenen yeri gösterir
      hud.mode = 'watch'; hud.x = watch.x; hud.y = watch.y; hud.z = watch.z; hud.yaw = watch.yaw; hud.prompt = watch.text; hud.lock = null; hud.cross.hidden = true; hud.incoming.length = 0; markers(); mkT -= dt; if (mkT <= 0) { mkT = 0.12; contacts(); } return;
    }
    hud.mode = build.mode || MODE[player.cls]; hud.x = s.x; hud.y = s.y; hud.z = s.z; hud.yaw = player.cls === 'plane' || player.cls === 'heli' && player.cockpit ? player.view?.yaw ?? cam.yaw : cam.yaw; const e = toYPR(s, hud._e ||= {}); hud.heading = player.cls === 'soldier' ? cam.yaw : e.yaw; hud.pitch = e.pitch; hud.roll = -e.roll; if (player.cls === 'plane') hud.yaw = e.yaw;
    const g = Math.max(0, world.heightAt(s.x, s.z)); hud.speed = player.cls === 'plane' || player.cls === 'heli' ? s.tas : Math.hypot(s.vx, s.vz); hud.alt = Math.max(0, s.y); hud.agl = Math.max(0, s.y - g); hud.vspeed = s.vy; hud.g = s.g ?? 1; hud.aoa = s.alpha || 0; hud.stall = !!s.stall || (s.vrs || 0) > 0.5; hud.gear = player.cls === 'plane' ? s.gear > 0.5 : null; hud.burner = (s.burner || 0) > 0.3; hud.throttle = player.cls === 'heli' ? s.coll : player.cls === 'land' ? Math.abs(player.c.throttle) : Math.abs(player.throttle);
    const id = wp.id, w = WEAPONS[id]; hud.weapon.id = id; hud.weapon.ammo = id ? wp.ammo[id] ?? null : null; hud.weapon.reserve = player.cls === 'soldier' ? wp.reserve?.[id] ?? w?.reserve ?? null : null; hud.weapon.reloading = wp.reloadProgress(); hud.weapons = wp.list(); hud.zoom = player.zoomK > 1;
    // nişangâh: gerçek atış noktası ; aim: farenin gösterdiği yer
    const cr = hud.cross; let c = null; if (w?.kind === 'bomb') c = wp.ccip && { x: wp.ccip[0], y: wp.ccip[1], z: wp.ccip[2] }; else if (w) c = wp.firePoint; const q = build.mode ? null : pt('c', c); cr.hidden = !q || (player.cls === 'soldier' && s.chute); if (q) { if (player.cls === 'soldier') { cr.x = W() / 2; cr.y = H() / 2; } else { cr.x = q.x; cr.y = q.y; } }
    const fovK = H() / 2 / Math.tan(engine.camera.fov * Math.PI / 360); cr.spread = w ? Math.max(3, (w.spread || 0) * (player.cls === 'soldier' ? (player.aiming ? 0.35 : 1.4) * (s.crouch > 0.5 ? 0.7 : 1) + wp.bloom * 1.6 : 1) * fovK) : 6; if (player.cls === 'soldier') cr.spread += Math.min(14, hud.speed * 1.6) * (player.aiming ? 0.2 : 1);
    if (!build.mode) { if (player.cls === 'plane' && settings.v.flightMode !== 'direct') { v2.set(0, 0, -1).applyQuaternion(cam.aimQ).multiplyScalar(2000).add(engine.camera.position); hud.aim = pt('a', v2); } else if ((player.cls === 'land' || player.cls === 'sea' || player.cls === 'heli') && !cr.hidden && Math.hypot(cr.x - W() / 2, cr.y - H() / 2) > 14 && w?.kind !== 'missile') { const a = pools.pt.a ||= {}; a.x = W() / 2; a.y = H() / 2; hud.aim = a; }
      hud.lead = pt('l', wp.lead); const L = wp.lock; if (L.state !== 'none' && L.target) { const t = L.target, o = pt('k', { x: t.x, y: t.y + (t.def ? t.def.size[1] / 2 : 0), z: t.z }); hud.lock = o ? Object.assign(hud._l ||= {}, { state: L.state, x: o.x, y: o.y, progress: L.progress }) : null; } else hud.lock = null; }
    if (lastLock && T() - lastLock > 2.5) { hud.warn = null; lastLock = null; } incoming(); if ((hud.warn || hud.incoming.length) && (warnT -= dt) <= 0) { warnT = hud.incoming.length ? 0.42 : hud.warn === 'locked' ? 0.6 : 1.1; audio.play(hud.incoming.length || hud.warn === 'locked' ? 'warning' : 'lock_tone', { vol: 0.5 }); }
    if (!build.mode) markers(); else hud.markers.length = 0; mkT -= dt; if (mkT <= 0) { mkT = 0.12; contacts(); prompt(); }
  }
  function prompt() {
    hud.prompt = ''; const s = player.s; if (build.mode || ui.isTabletOpen()) return; if (!input.active() && !input.free) { hud.prompt = 'Oynamak için ekrana tıkla'; return; } const u = keyName('use');
    if (player.cls === 'soldier') { const v = nearVehicle(); if (v) hud.prompt = `${u}: ${v.def.name} aracına bin`; else { const f = factory(); if (f) hud.prompt = `${u}: Araç satın al ya da çağır`; else if (s.swim) hud.prompt = ''; } }
    else { const sp = Math.hypot(s.vx, s.vy, s.vz); if (WEAPONS[wp.id]?.kind === 'missile' && wp.needLock && T() - wp.needLock < 1.5) hud.prompt = 'Önce kilitlen: hedefi nişangâha yakın tut'; else if (s.aground) hud.prompt = `Karaya oturdun: ${keyName('back')} ile geri çık`; else if (player.cls === 'plane' && s.ground && sp < 4 && player.throttle < 0.1) hud.prompt = `${keyName('forward')}: Gaz ver, ${u}: İn`; else if (player.cls === 'plane' && s.ground && sp > 42) hud.prompt = 'Fareyi yukarı çek: kalk'; }
  }

  // ---------- Kare ----------
  function update(dt) {
    if (!running) return; clock += dt; if (stopped || !store.nationId) { hud.mode = 'none'; idleCam(dt); input.flush(); return; }
    takeOver(); const open = ui.isTabletOpen(); if (open !== tabletWas) { tabletWas = open; if (open) { input.release(); input.unlock(); } }
    const idle = !!build.mode || !!watch.on || open || ui.isTyping(), y = store.you; player.hpK = y ? y.hp / (y.maxHp || 1) : 1;
    if (player.s) {
      const w = WEAPONS[wp.id], right = input.right && input.active() && !idle, foot = player.cls === 'soldier'; player.aiming = foot && right && !wp.reloading() && !player.s.swim; const scope = foot && player.aiming && wp.id === 'sniper'; let z = 1; if (foot) z = player.aiming ? w?.zoom || 1.5 : 1; else if (right) z = player.cls === 'plane' ? 2 : wp.id === 'tank_cannon' || wp.id === 'destroyer_gun' ? 4 : 2.6; player.zoomK = z;
      // büyük adımları bölmek fizikte yapılır; burada yalnız girdi
      player.update(dt, { zoom: z, idle }); const v = views.ownView(); const firing = T() < wp.firingUntil; if (v && !watch.on?.ride) { v.aiming = player.aiming || T() - wp.lastShot < 1.2 ? 1 : player.s.run ? 0 : 0.6; player.apply(v, wp.tur, firing); } views.move(dt);
      const vw = v || Object.assign(proxy, player.pose, { type: player.type, cls: player.cls, def: player.def, obj: null, vx: player.s.vx, vy: player.s.vy, vz: player.s.vz, yaw: cam.yaw }); vw.fx = -Math.sin(vw.yaw); vw.fz = -Math.cos(vw.yaw); const sk = clamp(Math.hypot(player.s.vx, player.s.vy, player.s.vz) / player.def.speed, 0, 1.2);
      if (watch.on) watch.update(dt); else if (build.mode) build.update(dt); else { build.update(dt); if (v?.obj) { v.obj.position.set(v.x, v.y, v.z); if (!foot) v.obj.quaternion.set(v.qx, v.qy, v.qz, v.qw); } if (foot) cam.foot(vw, dt, { first: settings.v.firstPerson && !player.s.chute, aim: player.aiming, zoom: z, scope, crouch: player.s.crouch > 0.5, swim: player.s.swim }); else if (player.cls === 'plane') cam.plane(vw, dt, { cockpit: player.cockpit, assist: settings.v.flightMode !== 'direct', speedK: sk, zoom: z }); else cam.orbit(vw, dt, { cockpit: player.cockpit, zoom: z, speedK: sk * 0.6 }); }
      engine.camera.updateMatrixWorld(); if (!watch.on) wp.update(dt, vw, !idle); player.send(wp.tur, firing); if (v) { v.ay = foot ? cam.yaw : wp.tur.ay; v.ap = foot ? cam.pitch : wp.tur.ap; }
    } else { watch.stop(false); views.move(dt); build.update(dt); if (deadAt) cam.death(deadPos, dt, T() - deadAt); else idleCam(dt); engine.camera.updateMatrixWorld(); }
    views.render(dt, cam); hands.update(dt, { on: cam.fp && !!player.s && foot1(), weapon: wp.id, aim: player.aiming, reload: wp.reloadProgress(), speed: player.s ? Math.hypot(player.s.vx, player.s.vz) : 0, bob: cam.bobT || 0, amp: cam.bobA || 0, kick: cam.kick, swim: !!player.s?.swim }); const c = engine.camera.position; audio.setListener?.([c.x, c.y, c.z], Math.atan2(-cam.fwd.x, -cam.fwd.z)); fillHud(dt); input.flush();
  }
  const proxy = {}, foot1 = () => player.cls === 'soldier' && !watch.on && !build.mode;
  /** Giriş ekranı arkasında cephe çevresinde ağır tur */
  function idleCam() { const a = clock * 0.03, r = 430, c = engine.camera; c.position.set(Math.cos(a) * r, 75 + 12 * Math.sin(clock * 0.1), Math.sin(a) * r); c.lookAt(0, 12, 0); cam.fwd.set(0, 0, -1).applyQuaternion(c.quaternion); }
  void hash2; void inFrontZone; void wrapPi; void gunHeld; void slow;

  const game = {
    update, hud,
    stop() { stopped = true; watch.stop(false); input.release(); input.unlock(); build.cancel(); player.end(); wantId = 0; views.clear(); views.setOwn(0); hands.hide(); hud.mode = 'none'; },
    dispose() { running = false; for (const f of off) f(); views.stop(); input.stop(); },
    startBuild: (t) => { watch.stop(); build.startBuild(t); }, startMove: (bid) => { watch.stop(); build.startMove(bid); }, startFill: () => { watch.stop(); build.startFill(); },
    /** what: {raid:id} | {front:true} */ watch: (what) => { build.cancel(); return watch.start(what); }, cancelMode: () => build.cancel(), selectBuilding: (bid) => build.highlight(bid),
    /** Sınama: pointer lock olmadan fare/kamera girdisi. free(true) ; look(dx,dy) piksel ; fire(bool) ; aim(bool) */
    debugInput: { free(on = true) { input.free = on; }, look(dx, dy) { input.dx += dx; input.dy += dy; }, fire(on) { input.left = !!on; }, aim(on) { input.right = !!on; } },
    debug: { watch, hands, player, cam, views, world, wp, input, build },
  };
  return game;
}
