// HUD'un tuval katmanı: nişangâh, işaretler, pusula, uçuş göstergeleri. Her kare tek geçişte çizilir.
import { FONT, fit, drawContact } from './mapdraw.js';
import { REL_COLOR, num } from './dom.js';
import { clamp, wrapPi } from '../../../shared/geom.js';

const D = 180 / Math.PI, INK = '#fbf3dc', SHADE = 'rgba(4,22,29,.62)', RED = '#ff5a3c', AMBER = '#ffb13d';
const DIRS = { 0: 'K', 45: 'KD', 90: 'D', 135: 'GD', 180: 'G', 225: 'GB', 270: 'B', 315: 'KB' };
export const compassDeg = (yaw) => (((-yaw * D) % 360) + 360) % 360;

export function createHudCanvas(cv) {
  let c, w, h, u = 1; // u: arayüz ölçeği (1 = 16px)
  const font = (s, b = 600) => { c.font = `${b} ${Math.max(12, s * u)}px ${FONT}`; };
  const text = (s, x, y, col = INK, al = 'center') => { c.textAlign = al; c.lineWidth = 3 * u; c.strokeStyle = SHADE; c.lineJoin = 'round'; c.strokeText(s, x, y); c.fillStyle = col; c.fillText(s, x, y); };
  /** Aynı yolu önce koyu, sonra açık çizer: gökte de karada da okunur */
  const line = (col = INK, lw = 1.8, dash) => { c.setLineDash(dash || []); c.lineWidth = (lw + 2.2) * u; c.strokeStyle = SHADE; c.stroke(); c.lineWidth = lw * u; c.strokeStyle = col; c.stroke(); c.setLineDash([]); };

  function compass(hud) {
    const W = Math.min(430 * u, w * 0.36), y = 14 * u, cx = w / 2, deg = compassDeg(hud.yaw || 0), pp = W / 110; c.save();
    c.fillStyle = 'rgba(8,34,43,.55)'; c.fillRect(cx - W / 2, y - 4 * u, W, 31 * u); c.beginPath(); c.rect(cx - W / 2, y - 4 * u, W, 31 * u); c.clip(); c.textBaseline = 'middle'; c.fillStyle = c.strokeStyle = INK; c.textAlign = 'center';
    c.beginPath(); for (let a = Math.ceil((deg - 56) / 5) * 5; a <= deg + 56; a += 5) { const x = cx + (a - deg) * pp, m = ((a % 360) + 360) % 360; c.moveTo(x, y + 27 * u); c.lineTo(x, y + (m % 15 ? 23 : 19) * u); if (m % 45 === 0) { font(16, 700); c.fillText(DIRS[m], x, y + 7 * u); } else if (m % 15 === 0) { font(11, 400); c.globalAlpha = 0.8; c.fillText(m, x, y + 8 * u); c.globalAlpha = 1; } } c.lineWidth = 1.3 * u; c.stroke(); c.restore();
    for (const m of hud.marks || []) { const r = wrapPi(m.yaw - (hud.yaw || 0)) * -D, x = cx + clamp(r * pp, -W / 2, W / 2), b = y + 27 * u; c.fillStyle = m.color; c.strokeStyle = SHADE; c.lineWidth = 2 * u; c.beginPath(); c.moveTo(x, b - 9 * u); c.lineTo(x + 5 * u, b); c.lineTo(x - 5 * u, b); c.closePath(); c.stroke(); c.fill(); }
    // işaretler: yakın temas ve füze yönleri
    for (const m of hud.incoming || []) { const r = wrapPi(m.yaw - hud.yaw) * -D; c.fillStyle = RED; c.fillRect(cx + clamp(r * pp, -W / 2, W / 2) - 2 * u, y - 4 * u, 4 * u, 31 * u); }
    c.fillStyle = '#ff7a3d'; c.beginPath(); c.moveTo(cx - 6 * u, y - 6 * u); c.lineTo(cx + 6 * u, y - 6 * u); c.lineTo(cx, y + 2 * u); c.fill();
  }

  function markers(hud, names) {
    c.textBaseline = 'alphabetic';
    for (const m of hud.markers || []) {
      if (m.x < -60 || m.y < -60 || m.x > w + 60 || m.y > h + 60) continue;
      const near = m.dist < 60, a = clamp(1.25 - (m.dist || 0) / 2600, 0.45, 1), col = m.color || REL_COLOR[m.kind] || INK; c.globalAlpha = a;
      const isP = /player|friend|ally|self|name/.test(m.kind), s = (near ? 5.5 : 4.5) * u;
      if (m.kind === 'objective' || m.kind === 'home' || m.kind === 'front' || m.kind === 'crate' || m.kind === 'mark') { c.beginPath(); c.moveTo(m.x, m.y); c.lineTo(m.x - 7 * u, m.y - 11 * u); c.lineTo(m.x, m.y - 22 * u); c.lineTo(m.x + 7 * u, m.y - 11 * u); c.closePath(); line(col, 2); }
      else drawContact(c, m.type || (isP ? 'dot' : 'air'), m.x, m.y - s, s, col);
      let y = m.y - (m.kind === 'objective' || m.kind === 'crate' || m.kind === 'mark' ? 28 : 14) * u;
      if (m.hp != null && m.hp < 1 && m.hp > 0) { const W = 38 * u; c.fillStyle = SHADE; c.fillRect(m.x - W / 2 - 1, y - 4 * u, W + 2, 5 * u); c.fillStyle = m.hp < 0.35 ? RED : INK; c.fillRect(m.x - W / 2, y - 3 * u, W * m.hp, 3 * u); y -= 8 * u; }
      if (names && m.label) { font(13, 600); text(m.label, m.x, y); if (m.dist > 80) { font(11, 400); text(m.dist > 1000 ? (m.dist / 1000).toFixed(1).replace('.', ',') + ' km' : Math.round(m.dist) + ' m', m.x, m.y + 13 * u); } }
      else if (m.dist > 80) { font(11, 400); text(m.dist > 1000 ? (m.dist / 1000).toFixed(1).replace('.', ',') + ' km' : Math.round(m.dist) + ' m', m.x, y); }
    }
    c.globalAlpha = 1;
  }

  function cross(hud, hit, now) {
    const k = hud.cross; if (k && !k.hidden) {
      const s = clamp(k.spread || 0, 3, 90) + 2 * u, l = 8 * u, { x, y } = k; c.beginPath(); c.moveTo(x - s - l, y); c.lineTo(x - s, y); c.moveTo(x + s, y); c.lineTo(x + s + l, y); c.moveTo(x, y + s); c.lineTo(x, y + s + l); if (hud.mode !== 'foot') { c.moveTo(x, y - s - l); c.lineTo(x, y - s); } line(INK, 1.8);
      c.fillStyle = INK; c.beginPath(); c.arc(x, y, 1.6 * u, 0, 7); c.fill();
    }
    const age = now - hit.t; if (age < 0.35) { const x = k?.x ?? w / 2, y = k?.y ?? h / 2, a = 1 - age / 0.35, r = (hit.kill ? 9 : 6) * u, l = (hit.kill ? 13 : 8) * u; c.globalAlpha = a; c.beginPath(); for (const [i, j] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { c.moveTo(x + i * r, y + j * r); c.lineTo(x + i * (r + l), y + j * (r + l)); } line(hit.kill ? RED : hit.head ? AMBER : INK, hit.kill ? 3 : 2.2); c.globalAlpha = 1; }
  }

  function hurt(hud, list, now) {
    const R = Math.min(w, h) * 0.2; for (const q of list) { const a = 1 - (now - q.t) / 1.6; if (a <= 0) continue; const an = -wrapPi(q.yaw - (hud.yaw || 0)) - Math.PI / 2; c.globalAlpha = a; c.beginPath(); c.arc(w / 2, h / 2, R, an - 0.24, an + 0.24); line(RED, 5); c.globalAlpha = 1; }
  }

  function incoming(hud, now) {
    const R = Math.min(w, h) * 0.3; for (const m of hud.incoming || []) {
      const an = -wrapPi(m.yaw - (hud.yaw || 0)) - Math.PI / 2, x = w / 2 + Math.cos(an) * R, y = h / 2 + Math.sin(an) * R, bl = m.dist < 900 ? (now * 8 % 1 > 0.4 ? 1 : 0.35) : 1; c.save(); c.globalAlpha = bl; c.translate(x, y); c.rotate(an + Math.PI / 2); c.beginPath(); c.moveTo(0, -13 * u); c.lineTo(11 * u, 8 * u); c.lineTo(0, 2 * u); c.lineTo(-11 * u, 8 * u); c.closePath(); c.fillStyle = RED; c.strokeStyle = SHADE; c.lineWidth = 4 * u; c.stroke(); c.fill(); c.restore();
      font(12, 700); c.textBaseline = 'middle'; text(num(m.dist) + ' m', w / 2 + Math.cos(an) * (R + 30 * u), h / 2 + Math.sin(an) * (R + 22 * u), RED);
    }
  }

  function lock(hud, now) {
    const l = hud.lock; if (!l || l.state === 'none' || l.x == null) return; const on = l.state === 'locked', p = on ? 1 : clamp(l.progress || 0, 0, 1), s = (on ? 17 : 34 - 15 * p) * u, col = on ? RED : AMBER; c.beginPath();
    for (const [i, j] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { c.moveTo(l.x + i * s, l.y + j * s * 0.4); c.lineTo(l.x + i * s, l.y + j * s); c.lineTo(l.x + i * s * 0.4, l.y + j * s); } line(col, on ? 2.8 : 2);
    if (on) { c.beginPath(); c.moveTo(l.x, l.y - s - 9 * u); c.lineTo(l.x, l.y - s); c.moveTo(l.x, l.y + s); c.lineTo(l.x, l.y + s + 9 * u); line(col, 2.8); }
    font(12, 700); c.textBaseline = 'middle'; if (!on || now % 0.5 < 0.36) text(on ? 'Kilitlendi: ateşle' : 'Kilitleniyor', l.x, l.y + s + 19 * u, col);
  }

  function ladder(hud) {
    const cx = w / 2, cy = h / 2, R = Math.min(h * 0.27, w * 0.2), pp = h / 72, p = (hud.pitch || 0) * D; c.save(); c.beginPath(); c.arc(cx, cy, R, 0, 7); c.clip(); c.translate(cx, cy); c.rotate(-(hud.roll || 0)); font(12, 600); c.textBaseline = 'middle';
    for (let a = -90; a <= 90; a += 10) { const y = (p - a) * pp; if (Math.abs(y) > R) continue; const g = 34 * u, l = (a ? 44 : 150) * u, t = a > 0 ? 7 * u : a < 0 ? -7 * u : 0; c.beginPath(); c.moveTo(-g, y); c.lineTo(-g - l, y); if (t) c.lineTo(-g - l, y + t); c.moveTo(g, y); c.lineTo(g + l, y); if (t) c.lineTo(g + l, y + t); line(INK, a ? 1.5 : 2.2, a < 0 ? [7 * u, 5 * u] : null); if (a) { text(Math.abs(a), -g - l - 12 * u, y); text(Math.abs(a), g + l + 12 * u, y); } }
    c.restore();
    // uçak simgesi ve yatış yayı
    c.beginPath(); c.moveTo(cx - 22 * u, cy); c.lineTo(cx - 9 * u, cy); c.lineTo(cx - 4 * u, cy + 6 * u); c.lineTo(cx, cy); c.lineTo(cx + 4 * u, cy + 6 * u); c.lineTo(cx + 9 * u, cy); c.lineTo(cx + 22 * u, cy); line(AMBER, 2);
    c.beginPath(); for (const a of [-60, -45, -30, -20, -10, 0, 10, 20, 30, 45, 60]) { const q = (a + 90) / D, l = a % 30 ? 5 : 10; c.moveTo(cx + Math.cos(q) * (R + 3 * u), cy + Math.sin(q) * (R + 3 * u)); c.lineTo(cx + Math.cos(q) * (R + (3 + l) * u), cy + Math.sin(q) * (R + (3 + l) * u)); } line(INK, 1.4);
    const q = Math.PI / 2 - clamp(hud.roll || 0, -1.15, 1.15); c.save(); c.translate(cx + Math.cos(q) * (R - 1 * u), cy + Math.sin(q) * (R - 1 * u)); c.rotate(q - Math.PI / 2); c.beginPath(); c.moveTo(0, 2 * u); c.lineTo(-6 * u, -9 * u); c.lineTo(6 * u, -9 * u); c.closePath(); c.fillStyle = AMBER; c.fill(); c.restore();
    return R;
  }
  function tape(x, side, val, step, minor, label, unit) { // side -1: sol (hız), 1: sağ (irtifa)
    const H = Math.min(h * 0.4, 330 * u), cy = h / 2, W = 66 * u, pp = H / (step * 5); c.save(); c.fillStyle = 'rgba(8,34,43,.42)'; const x0 = side < 0 ? x - W : x; c.fillRect(x0, cy - H / 2, W, H); c.beginPath(); c.rect(x0, cy - H / 2, W, H); c.clip(); font(12, 500); c.textBaseline = 'middle'; c.beginPath(); c.fillStyle = INK; c.textAlign = side < 0 ? 'right' : 'left';
    for (let v = Math.floor((val - step * 2.6) / minor) * minor; v <= val + step * 2.6; v += minor) { const y = cy - (v - val) * pp, big = Math.round(v / minor) % Math.round(step / minor) === 0; c.moveTo(x, y); c.lineTo(x + side * (big ? 12 : 6) * u, y); if (big && (v >= 0 || side > 0) && Math.abs(y - cy) > 15 * u) c.fillText(num(v), x + side * 17 * u, y); } c.strokeStyle = INK; c.lineWidth = 1.4 * u; c.stroke(); c.restore();
    c.fillStyle = '#08222b'; c.strokeStyle = INK; c.lineWidth = 1.6 * u; c.beginPath(); const e = x + side * 78 * u; c.moveTo(x + side * 3 * u, cy); c.lineTo(x + side * 12 * u, cy - 14 * u); c.lineTo(e, cy - 14 * u); c.lineTo(e, cy + 14 * u); c.lineTo(x + side * 12 * u, cy + 14 * u); c.closePath(); c.fill(); c.stroke(); font(18, 700); c.fillStyle = INK; c.textAlign = side < 0 ? 'right' : 'left'; c.textBaseline = 'middle'; c.fillText(num(val), x + side * 17 * u, cy + 1);
    font(12, 500); text(label, x + side * 33 * u, cy - H / 2 - 12 * u); font(11, 400); text(unit, x + side * 33 * u, cy + H / 2 + 12 * u); return H;
  }
  function flight(hud, now) {
    const R = ladder(hud), off = Math.max(R + 58 * u, w * 0.19), lx = w / 2 - off, rx = w / 2 + off, kmh = (hud.speed || 0) * 3.6, H = tape(lx, -1, kmh, 100, 20, 'Hız', 'km/sa'); tape(rx, 1, hud.alt || 0, 100, 20, 'İrtifa', 'metre');
    const cy = h / 2, y0 = cy + H / 2 + 34 * u; c.textBaseline = 'middle'; font(14, 600); const g = hud.g ?? 1, aoa = (hud.aoa || 0) * D;
    text('G ' + g.toFixed(1).replace('.', ','), lx, y0, g > 7 || g < -2 ? RED : g > 5 ? AMBER : INK, 'right'); text('Hücum açısı ' + aoa.toFixed(0) + '°', lx, y0 + 18 * u, hud.stall ? RED : aoa > 14 ? AMBER : INK, 'right');
    const vs = hud.vspeed || 0; text((vs >= 0 ? '▲ ' : '▼ ') + Math.abs(vs).toFixed(0) + ' m/sn', rx, y0, INK, 'left'); if (hud.agl != null && hud.agl < 400) text('Yerden ' + Math.round(hud.agl) + ' m', rx, y0 + 18 * u, hud.agl < 60 && vs < -8 ? RED : INK, 'left');
    // gaz kolu
    const tx = lx - 96 * u, th = clamp(hud.throttle || 0, 0, 1), TH = H * 0.8, ty = cy + TH / 2; c.fillStyle = 'rgba(8,34,43,.5)'; c.fillRect(tx - 7 * u, cy - TH / 2, 14 * u, TH); c.fillStyle = hud.burner ? '#ff7a2e' : INK; c.fillRect(tx - 4.5 * u, ty - TH * th, 9 * u, TH * th); font(12, 600); text('Gaz ' + Math.round(th * 100), tx, ty + 14 * u); if (hud.burner) text('Art yakıcı', tx, cy - TH / 2 - 12 * u, '#ff9a4d');
    font(13, 600); let iy = y0 + 38 * u; const st = (s, col) => { text(s, rx, iy, col, 'left'); iy += 18 * u; }; if (hud.gear != null) st(hud.gear ? 'İniş takımı açık' : 'İniş takımı kapalı', hud.gear ? AMBER : INK); if (hud.flares != null) st('Flare ' + hud.flares, hud.flares ? INK : RED);
    if (hud.gear && kmh > 480) st('Takımı topla', RED);
    if (hud.stall && now % 0.5 < 0.33) { font(26, 700); text('STALL: burnu indir, gaz ver', w / 2, cy - R - 26 * u, RED); }
    else if (hud.agl != null && hud.agl < 260 && vs < -45 && now % 0.4 < 0.28) { font(26, 700); text('YERE ÇARPIYORSUN: çek', w / 2, cy - R - 26 * u, RED); }
  }
  function aimLead(hud) {
    if (hud.aim) { c.beginPath(); c.arc(hud.aim.x, hud.aim.y, 15 * u, 0, 7); line(AMBER, 2); c.fillStyle = AMBER; c.beginPath(); c.arc(hud.aim.x, hud.aim.y, 2 * u, 0, 7); c.fill(); }
    if (hud.lead) { const { x, y } = hud.lead; c.beginPath(); c.arc(x, y, 11 * u, 0, 7); c.moveTo(x + 3 * u, y); c.arc(x, y, 3 * u, 0, 7); line('#7fe0ff', 2.2); }
  }
  function scope(now) { // keskin nişancı dürbünü
    const R = h * 0.43, x = w / 2, y = h / 2; c.fillStyle = '#04141a'; c.beginPath(); c.rect(0, 0, w, h); c.moveTo(x + R, y); c.arc(x, y, R, 0, Math.PI * 2, true); c.fill(); c.strokeStyle = '#04141a'; c.lineWidth = 1.4; c.beginPath(); c.moveTo(x - R, y); c.lineTo(x + R, y); c.moveTo(x, y - R); c.lineTo(x, y + R); for (let i = 1; i < 6; i++) { c.moveTo(x - 6, y + i * R * 0.12); c.lineTo(x + 6, y + i * R * 0.12); } c.stroke(); c.lineWidth = 5; c.beginPath(); c.moveTo(x - R, y); c.lineTo(x - R * 0.55, y); c.moveTo(x + R, y); c.lineTo(x + R * 0.55, y); c.moveTo(x, y + R); c.lineTo(x, y + R * 0.75); c.stroke();
  }

  return {
    draw(hud, { hit, hurts, names, scale, now }) {
      [c, w, h] = fit(cv, 1.5); u = scale; c.clearRect(0, 0, w, h); if (hud.mode === 'none') return;
      const zoomed = hud.zoom && hud.weapon?.id === 'sniper' && hud.mode === 'foot'; if (zoomed) scope(now);
      markers(hud, names); if (hud.mode !== 'dead') { hurt(hud, hurts, now); if (hud.mode === 'plane') flight(hud, now); aimLead(hud); lock(hud, now); incoming(hud, now); if (!zoomed) cross(hud, hit, now); else if (hud.cross) cross({ ...hud, cross: null }, hit, now); }
      compass(hud);
    },
    clear() { c?.clearRect(0, 0, w, h); },
  };
}
