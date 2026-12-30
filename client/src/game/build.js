// İnşaat ve denizi doldurma modu: üstten serbest kamera, önizleme, sürükleyerek kare seçimi.
import { BUILDINGS, CELL, FILL_QUEUE_MAX, GRID, ISLAND_SPAN, fillCost } from '../../../shared/config.js';
import { buildingPose, canFill, canMove, canPlace, cellIdx, countLand, footprintCells, footprintSize, inGrid, worldToCell } from '../../../shared/terrain.js';
import { clamp } from '../../../shared/geom.js';

export function createBuild({ engine, net, store, ui, audio, input, cam }) {
  const B = { mode: null, type: null, rot: 0, cx: 0, cz: 0, x: 0, z: 0, h: 190, yaw: 0, info: null, sel: new Set(), drag: null, busy: false, /** taşınan binanın no'su */ move: 0 };
  let toX = 0, toZ = 0, toH = 190, hoverIdx = -1, hintT = 0;
  const me = () => store.site(); // yönetilen ada: ana ada ya da ele geçirilen
  function enter(mode) {
    const n = me(); if (!n?.cells) return false; if (!B.mode) { B.x = toX = n.x; B.z = toZ = n.z; const span = Math.sqrt(n.landCount || countLand(n.cells)) * CELL; B.h = toH = clamp(span * 1.9 + 60, 130, 420); }
    B.mode = mode; B.sel.clear(); B.drag = null; hoverIdx = -1; input.wantLock = false; input.unlock(); input.release(); engine.ghost.hide(); engine.ghost.grid(n, true); return true;
  }
  B.startBuild = (type) => { if (!BUILDINGS[type] || type === 'hq') return; if (enter('build')) { B.move = 0; B.type = type; B.info = { type, ok: false, err: null, cost: BUILDINGS[type].cost, count: 1 }; } };
  /** Kurulu binayı taşı: aynı yerleştirme ekranı, bina eski yönü ve yeriyle başlar */
  B.startMove = (bid) => {
    const b = moving(bid); if (!b || !enter('build')) return; const p = buildingPose(me(), b); B.move = bid; B.type = b.type; B.rot = b.rot; B.cx = b.cx; B.cz = b.cz; toX = B.x = p.x; toZ = B.z = p.z; B.info = { type: b.type, move: true, ok: false, err: null, cost: 0, count: 1 };
  };
  const moving = (bid) => me()?.buildings?.find((q) => q.id === bid);
  B.startFill = () => { if (enter('fill')) { B.move = 0; B.type = null; B.info = { type: 'fill', ok: true, err: null, cost: 0, count: 0 }; } };
  B.cancel = () => { if (!B.mode) return; B.mode = null; B.move = 0; B.info = null; engine.ghost.hide(); input.wantLock = true; input.release(); };
  /** Tabletten bina seçilince yeri birkaç saniye parlar */
  B.highlight = (bid) => { const n = me(), b = n?.buildings.find((q) => q.id === bid); if (!b || B.mode) return; engine.ghost.cells(n, footprintCells(b.type, b.cx, b.cz, b.rot).map(([x, z]) => cellIdx(x, z)), '#ffd35a'); hintT = 4; };

  const pick = () => { const c = engine.renderer.domElement, r = c.getBoundingClientRect(), p = engine.pickGround((input.x - r.left) / r.width * 2 - 1, 1 - (input.y - r.top) / r.height * 2); return p && worldToCell(me(), p.x, p.z); };
  /** Sıra ile geçerli olanlar: her kare karaya ya da seçilmişe komşu olmalı */
  function chain(list, base) { const n = me(), s = new Set(base); let more = true; const left = new Set(list.filter((i) => !s.has(i))); while (more) { more = false; for (const i of left) if (canFill(n, i, s)) { s.add(i); left.delete(i); more = true; } } return s; }
  const cost = (k) => { const n = me(), l = (n.landCount || countLand(n.cells)) + (n.fillQueue?.length || 0); let c = 0; for (let i = 0; i < k; i++) c += fillCost(l + i); return c; };

  async function place() {
    if (B.busy || !B.info?.ok) { if (B.info?.err) { ui.notify(B.info.err, 'bad'); } return; } const t = B.type, at = { cx: B.cx, cz: B.cz, rot: B.rot }, bid = B.move; B.busy = true; const r = await net.act(bid ? 'move' : 'build', { ...(bid ? { bid } : { type: t }), ...at, ...store.siteArg() }); B.busy = false;
    if (bid && r.ok) { audio.play('build'); ui.notify(`${BUILDINGS[t].name} yeni yerine taşındı`, 'good'); if (B.move === bid) B.cancel(); return; }
    if (!r.ok) return ui.notify(r.err || 'Kurulamadı', 'bad'); audio.play('build'); ui.notify(`${BUILDINGS[t].name} inşaatı başladı`, 'good'); const n = me(); if (n.buildings.filter((b) => b.type === t).length >= BUILDINGS[t].max) B.cancel();
  }
  B.commitFill = async () => {
    if (B.mode !== 'fill' || !B.sel.size || B.busy) return; if (!B.info.ok) return ui.notify(B.info.err, 'bad'); B.busy = true; const cells = [...B.sel], r = await net.act('fill', { cells, ...store.siteArg() }); B.busy = false;
    if (!r.ok) return ui.notify(r.err || 'Doldurulamadı', 'bad'); audio.play('fill'); ui.notify(`${cells.length} kare dolduruluyor`, 'good'); B.sel.clear();
  };
  B.key = (a, code) => {
    if (!B.mode) return false; if (code === 'Escape' || a === 'build') { if (B.mode === 'fill' && B.sel.size && code === 'Escape') { B.sel.clear(); return true; } B.cancel(); return true; }
    if (code === 'KeyR' || a === 'reload') { B.rot = (B.rot + 1) & 3; audio.ui('click'); return true; } if (code === 'Enter' || code === 'NumpadEnter') { if (B.mode === 'fill') B.commitFill(); else place(); return true; } return a !== 'tablet' && a !== 'map' && a !== 'chat';
  };
  B.mouse = (btn, down, e) => {
    if (!B.mode) return false; if (btn === 0 && B.mode === 'build' && down) { place(); return true; }
    if (btn === 0 && B.mode === 'fill') { if (down) { const c = pick(); if (c) { const i = cellIdx(...c); B.drag = { x: c[0], z: c[1], add: !B.sel.has(i), base: new Set(B.sel) }; } } else B.drag = null; return true; }
    if (btn === 2 && down) { if (B.mode === 'fill' && B.sel.size) B.sel.clear(); else B.rot = (B.rot + 1) & 3; } void e; return true;
  };
  B.wheel = (d) => { if (!B.mode) return false; toH = clamp(toH * (d > 0 ? 1.14 : 0.88), 60, 520); return true; };

  B.update = (dt) => {
    if (hintT > 0 && !B.mode && (hintT -= dt) <= 0) engine.ghost.hide(); if (!B.mode) return; const n = me(); if (!n) return B.cancel();
    let dx = input.axis('right', 'left'), dz = input.axis('back', 'forward'); const m = 14; if (!input.blocked() && document.hasFocus()) { if (input.x <= m) dx = -1; else if (input.x >= innerWidth - m) dx = 1; if (input.y <= m) dz = -1; else if (input.y >= innerHeight - m) dz = 1; }
    if (input.held('rollLeft')) B.yaw += dt * 1.3; if (input.held('rollRight')) B.yaw -= dt * 1.3; const sp = toH * 0.9 * dt * (input.held('sprint') ? 2 : 1), c = Math.cos(B.yaw), s = Math.sin(B.yaw), L = ISLAND_SPAN * 0.6;
    toX = clamp(toX + (dx * c + dz * s) * sp, n.x - L, n.x + L); toZ = clamp(toZ + (-dx * s + dz * c) * sp, n.z - L, n.z + L); const k = 1 - Math.exp(-dt * 12); B.x += (toX - B.x) * k; B.z += (toZ - B.z) * k; B.h += (toH - B.h) * k; cam.top(B.x, B.z, B.h, B.yaw, dt); engine.camera.updateMatrixWorld(); engine.ghost.grid(n, true);
    const p = pick(), I = B.info, money = store.me?.money ?? 0;
    if (B.mode === 'build') {
      if (p) { const [w, d] = footprintSize(B.type, B.rot); B.cx = p[0] - (w >> 1) + (w & 1 ? 0 : 0); B.cz = p[1] - (d >> 1); } const mv = B.move && moving(B.move); if (B.move && !mv) return B.cancel(); const r = mv ? canMove(n, mv, B.cx, B.cz, B.rot) : canPlace(n, B.type, B.cx, B.cz, B.rot); I.type = B.type; I.cost = mv ? 0 : BUILDINGS[B.type].cost; I.ok = r.ok && money >= I.cost; I.err = r.ok ? (money >= I.cost ? null : 'Paran yetmiyor') : r.err; I.count = 1;
      engine.ghost.show({ type: B.type, cx: B.cx, cz: B.cz, rot: B.rot, ok: I.ok, nation: n }); if (mv) engine.ghost.cells(n, footprintCells(mv.type, mv.cx, mv.cz, mv.rot).map(([x, z]) => cellIdx(x, z)), '#ffd35a'); // eski yeri
    } else {
      if (B.drag && p) { const D = B.drag, l = [], x0 = Math.min(D.x, p[0]), x1 = Math.max(D.x, p[0]), z0 = Math.min(D.z, p[1]), z1 = Math.max(D.z, p[1]); for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) if (inGrid(x, z)) l.push(cellIdx(x, z)); if (D.add) B.sel = chain(l, D.base); else { const q = new Set(D.base); for (const i of l) q.delete(i); B.sel = chain([...q], []); } }
      else if (B.sel.size) { let bad = false; for (const i of B.sel) if (n.cells[i]) bad = true; if (bad) B.sel = chain([...B.sel].filter((i) => !n.cells[i]), []); }
      hoverIdx = p && inGrid(...p) ? cellIdx(...p) : -1; const ok1 = hoverIdx >= 0 && !B.sel.has(hoverIdx) && canFill(n, hoverIdx, B.sel), show = [...B.sel]; if (ok1 && !B.drag) show.push(hoverIdx); const ct = cost(B.sel.size); I.count = B.sel.size; I.cost = ct; const full = B.sel.size + (n.fillQueue?.length || 0) >= FILL_QUEUE_MAX;
      I.ok = ct <= money; I.err = ct > money ? 'Paran yetmiyor' : full && !B.sel.size ? 'Doldurma sırası dolu: bitmesini bekle' : null; engine.ghost.cells(n, show, I.ok ? '#ffd35a' : '#ff4a3a');
    }
  };
  void GRID; return B;
}
