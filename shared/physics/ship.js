// Gemiler: ağır atalet, pervane gecikmesi, akışa bağlı dümen, dönüşte yatma, dalgada baş-kıç/yalpa, karaya oturma.
import { UNITS } from '../config.js';
import { G0, clamp, lag, sstep, advance, baseState, setYPR } from './body.js';
import { pushOutCircle } from '../geom.js';

// ta: tam hıza ulaşma ölçeği (sn), turn: tam hızda dönüş (rad/s), draft: su çekimi, heel: dönüşte yatma, wl: dalga duyarlılığı
export const SHIPS = {
  patrol:    { vmax: UNITS.patrol.speed, rev: 0.3, ta: 6, turn: 0.42, yawT: 0.9, draft: 1.6, heel: -0.5, hp: 1.5, hr: 1.9, wl: 1, L: 19, B: 5.4, plane: 0.07 },
  landing:   { vmax: UNITS.landing.speed, rev: 0.45, ta: 8, turn: 0.3, yawT: 1.3, draft: 1.4, heel: 0.5, hp: 1.3, hr: 1.6, wl: 0.9, L: 25, B: 7.6, plane: 0 },
  destroyer: { vmax: UNITS.destroyer.speed, rev: 0.4, ta: 22, turn: 0.085, yawT: 4.5, draft: 5, heel: 0.9, hp: 0.75, hr: 0.62, wl: 0.42, L: 98, B: 13, plane: 0 },
};
/** Su yüzeyi (m): üç yönlü dalga toplamı. sea: genlik çarpanı 0..1 (0.3 sakin, 1 fırtına). */
export function waveHeight(x, z, t, sea = 0.3) {
  return sea * (0.62 * Math.sin(x * 0.062 + z * 0.021 - t * 0.85) + 0.38 * Math.sin(z * 0.094 - x * 0.03 - t * 1.13 + 1.3) + 0.2 * Math.sin((x + z) * 0.17 - t * 1.6 + 2.1));
}
export const createShip = (type, o = {}) => baseState({ type, yaw: 0, pitch: 0, roll: 0, pv: 0, rv: 0, eng: 0, w: 0, rud: 0, speed: 0, aground: false, hit: 0, ...o });
export const newShipCtl = () => ({ throttle: 0, steer: 0 });
/** env: {heightAt, boxes, wave(x,z,t), sea, wind} ; steer + sağa (sancak) */
export const stepShip = (s, c, env, dt) => advance(s, dt, (h) => sub(s, c, SHIPS[s.type], env, h));

function sub(s, c, P, env, dt) {
  const fx = -Math.sin(s.yaw), fz = -Math.cos(s.yaw), rx = -fz, rz = fx, H = env.heightAt;
  let u = s.vx * fx + s.vz * fz, v = s.vx * rx + s.vz * rz;
  const thr = clamp(c.throttle, -1, 1) * (c.throttle < 0 ? P.rev : 1); s.eng = lag(s.eng, thr, P.ta * 0.14, dt);
  s.rud = lag(s.rud, clamp(c.steer, -1, 1), 0.25 + P.ta * 0.025, dt);
  // İtki ve karesel direnç: kararlı hız = vmax*eng ; dönüşte hız kaybı
  const k = 2 / (P.vmax * P.ta), turnLoss = 1 + 2.2 * (s.w / P.turn) ** 2 * 0.35;
  u += (k * P.vmax * P.vmax * s.eng * Math.abs(s.eng) - k * turnLoss * u * Math.abs(u) - 0.012 * u) * dt;
  v -= v * Math.min(1, (0.35 + 5 / P.ta + Math.abs(u) * 0.03) * dt);
  // Dümen: gövde akışı + pervane suyu; durunca dönemez
  const flow = u + Math.max(0, s.eng) * P.vmax * 0.18, wT = -s.rud * P.turn * clamp(flow / (P.vmax * 0.62), -0.8, 1.15) * (1 - 0.25 * sstep(0.75, 1, Math.abs(u) / P.vmax));
  s.w = lag(s.w, wT, P.yawT, dt); v += s.w * u * 0.16 * dt; // dönüşte dışa savrulma
  // Sığlık: baş, orta, kıç ve bordalarda derinlik
  s.aground = false; let gx = 0, gz = 0, worst = 0;
  for (let i = -2; i <= 2; i++) for (let j = -1; j <= 1; j += 2) {
    const a = i * P.L * 0.23, b = j * P.B * 0.4 * (i === 2 ? 0.35 : 1), x = s.x + fx * a + rx * b, z = s.z + fz * a + rz * b, over = P.draft + H(x, z); // >0: dip gövdeye değiyor
    if (over > 0) { const e = Math.min(over, 3); worst = Math.max(worst, e); const dx = s.x - x, dz = s.z - z, l = Math.hypot(dx, dz) || 1; gx += dx / l * e; gz += dz / l * e; }
  }
  s.vx = fx * u + rx * v; s.vz = fz * u + rz * v;
  if (worst > 0) {
    s.aground = true; const sp = Math.hypot(s.vx, s.vz); if (sp > s.hit && worst > 0.4) s.hit = sp;
    const l = Math.hypot(gx, gz) || 1, nx = gx / l, nz = gz / l, vn = s.vx * nx + s.vz * nz, f = Math.min(1, worst * 2.2 * dt);
    if (vn < 0) { const m = Math.min(1, worst * 5 * dt) * vn; s.vx -= nx * m; s.vz -= nz * m; }
    s.vx -= s.vx * f * 0.6; s.vz -= s.vz * f * 0.6; s.w -= s.w * f; if (worst > 0.35) { s.vx += nx * worst * 0.9 * dt; s.vz += nz * worst * 0.9 * dt; }
  }
  s.x += s.vx * dt; s.z += s.vz * dt; s.yaw += s.w * dt; s.speed = u;
  const list = env.boxes?.(s.x, s.z, P.L / 2 + 2); if (list) for (const b of list) for (let i = -2; i <= 2; i++) {
    const p = pushOutCircle(s.x + fx * i * P.L * 0.2, s.z + fz * i * P.L * 0.2, P.B / 2, b); if (!p) continue;
    s.x += p[0]; s.z += p[1]; const l = Math.hypot(p[0], p[1]) || 1, vn = (s.vx * p[0] + s.vz * p[1]) / l; if (vn < 0) { s.vx -= p[0] / l * vn; s.vz -= p[1] / l * vn; s.hit = Math.max(s.hit, -vn); }
  }
  // Dalga: dört noktadan eğim, ikinci derece gövde tepkisi
  const wv = env.wave || waveHeight, sea = env.sea ?? 0.3, a = P.L * 0.32, b = P.B * 0.5, wb = wv(s.x + fx * a, s.z + fz * a, s.t, sea), wa = wv(s.x - fx * a, s.z - fz * a, s.t, sea);
  const wr = wv(s.x + rx * b, s.z + rz * b, s.t, sea), wl = wv(s.x - rx * b, s.z - rz * b, s.t, sea);
  const pT = Math.atan2(wb - wa, 2 * a) * P.wl + P.plane * sstep(0.35, 0.8, u / P.vmax) + clamp(s.eng * P.vmax - u, -4, 4) * 0.004;
  const rT = Math.atan2(wr - wl, 2 * b) * P.wl * 0.8 + clamp(s.w * u / G0 * P.heel, -0.35, 0.35) * -1; // roll + sola; + heel dışa, - heel içe yatar
  const w1 = 2 * Math.PI * P.hp * 0.45, w2 = 2 * Math.PI * P.hr * 0.4;
  s.pv += (w1 * w1 * (pT - s.pitch) - 0.7 * w1 * s.pv) * dt; s.rv += (w2 * w2 * (rT - s.roll) - 0.55 * w2 * s.rv) * dt; s.pitch += s.pv * dt; s.roll += s.rv * dt;
  const yT = (wb + wa + wr + wl) / 4 * P.wl + (worst > 0 ? Math.min(0.5, worst * 0.15) : 0); s.vy += (9 * (yT - s.y) - 3.6 * s.vy) * dt; s.y += s.vy * dt;
  s.wx = 0; s.wz = 0; s.wy = s.w; setYPR(s, s.yaw, s.pitch, s.roll);
}
