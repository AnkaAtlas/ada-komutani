// Kara araçları: tekerlekli (jeep, apc) ve paletli (tank). Güç/ağırlık, zemin tutunması, yanal kayma, yay üstünde gövde.
import { UNITS } from '../config.js';
import { G0, clamp, lag, advance, baseState, setYPR } from './body.js';
import { pushOutCircle } from '../geom.js';

// a0: kalkış ivmesi, pw: güç/kütle (W/kg), L: dingil açıklığı, mu: tutunma, sus: yay doğal frekansı, ford: geçebildiği su derinliği
export const LAND = {
  jeep: { vmax: UNITS.jeep.speed, rev: 9, a0: 5.5, pw: 34, L: 2.9, w: 1.8, steer: 0.55, mu: 0.85, brake: 8, sus: 8.5, damp: 0.42, sway: 0.016, ford: 0.8, step: 0.4 },
  apc:  { vmax: UNITS.apc.speed, rev: 7, a0: 3.4, pw: 20, L: 4.4, w: 2.5, steer: 0.45, mu: 0.8, brake: 6.5, sus: 6.5, damp: 0.5, sway: 0.012, ford: 1.0, step: 0.5 },
  tank: { vmax: UNITS.tank.speed, rev: 8, a0: 3.0, pw: 19, L: 4.6, w: 3.0, track: 0.95, mu: 0.95, brake: 7, sus: 7, damp: 0.55, sway: 0.014, ford: 1.05, step: 0.8 },
};
export const createLand = (type, o = {}) => baseState({ type, yaw: 0, pitch: 0, roll: 0, pv: 0, rv: 0, speed: 0, slip: 0, steer: 0, rpm: 0.2, w: 0, along: 0, ground: true, hit: 0, soft: 0, ...o });
export const newLandCtl = () => ({ throttle: 0, steer: 0, brake: 0 });
/** env: {heightAt, boxes(x,z,r) -> kutular, wet:0..1} ; steer + sağa. Kuru kumsal ve ıslak çamur ağırlaştırır. */
export const stepLand = (s, c, env, dt) => advance(s, dt, (h) => sub(s, c, LAND[s.type], env, h));

function sub(s, c, P, env, dt) {
  const H = env.heightAt, sn = Math.sin(s.yaw), cs = Math.cos(s.yaw), fx = -sn, fz = -cs, rx = cs, rz = -sn, a = P.L / 2, b = P.w / 2;
  const hFL = H(s.x + fx * a - rx * b, s.z + fz * a - rz * b), hFR = H(s.x + fx * a + rx * b, s.z + fz * a + rz * b);
  const hBL = H(s.x - fx * a - rx * b, s.z - fz * a - rz * b), hBR = H(s.x - fx * a + rx * b, s.z - fz * a + rz * b), hM = H(s.x, s.z);
  const front = (hFL + hFR) / 2, back = (hBL + hBR) / 2, yT = Math.max((front + back) / 2, hM - 0.12);
  const pT = Math.atan2(front - back, P.L), rT = Math.atan2(hFR - hFL + hBR - hBL, 2 * P.w); // roll + sola yatış = sağ taraf yüksek
  // Zemin: kumsal ve su kenarı yumuşak
  const soft = hM < 0.35 ? 1 : hM < 2 ? 0.55 : 0.12 + 0.25 * (env.wet || 0); s.soft = soft;
  const mu = P.mu * (1 - 0.35 * soft) * (P.track ? 1.05 : 1), roll = 0.018 + 0.05 * soft;
  const onG = s.y <= yT + 0.09; s.ground = onG;
  let vf = s.vx * fx + s.vz * fz, vl = s.vx * rx + s.vz * rz;
  const thr = clamp(c.throttle, -1, 1), st = clamp(c.steer, -1, 1);
  s.steer = lag(s.steer, st, P.track ? 0.12 : 0.16, dt);
  let al = 0;
  if (onG) {
    const grip = mu * G0 * Math.cos(pT);
    // sürüş: güç sınırlı, tutunma sınırlı
    const braking = c.brake > 0 || (thr && thr * vf < 0 && Math.abs(vf) > 0.6);
    const lim = thr >= 0 ? P.vmax : P.rev, sp = Math.abs(vf);
    let drive = 0; if (thr && !braking) drive = thr * Math.min(P.a0 * (sp < 3 ? 1.15 : 1), P.pw / Math.max(sp, 1), grip) * clamp((lim - sp) / (lim * 0.12), 0, 1);
    const cd = Math.max(0, P.pw / P.vmax - 0.018 * G0) * 0.55 / (P.vmax * P.vmax);
    let dec = roll * G0 + cd * sp * sp + (thr ? 0 : 0.5); if (braking) dec += Math.min(P.brake * Math.max(c.brake, 0.9), grip);
    if (P.track) dec += Math.abs(s.w) * sp * 0.12;
    const slope = -G0 * Math.sin(pT); let nv = vf + (drive + slope) * dt; const d = dec * dt;
    nv = Math.abs(nv) <= d ? 0 : nv - Math.sign(nv) * d; al = (nv - vf) / dt; vf = nv;
    // yanal: lastik/palet yan kaymayı tutunma sınırına dek yok eder
    const lat = -G0 * Math.sin(rT) * dt; const v2 = vl, hand = c.brake > 0.5 && !P.track ? 0.55 : 1, cap = Math.max(0, mu * hand * G0 - Math.max(0, Math.abs(lat / dt) - 2) * 0.5) * dt;
    s.slip = Math.max(0, Math.abs(v2) - cap) ; vl = Math.abs(v2) <= cap ? 0 : v2 - Math.sign(v2) * cap;
    if (Math.abs(rT) > 0.62) vl += lat;
    let wT;
    if (P.track) wT = -s.steer * P.track * (1 - 0.55 * Math.min(1, sp / P.vmax)) * (vf < -0.5 ? -1 : 1);
    else { const dl = s.steer * P.steer / (1 + (sp / 11) ** 2 * 0.9); wT = -vf * Math.tan(dl) / P.L; const m = mu * G0 / Math.max(sp, 1); wT = clamp(wT, -m, m); }
    s.w = lag(s.w, wT, P.track ? 0.22 : 0.12, dt);
  } else { s.slip = 0; s.w *= 1 - 0.3 * dt; }
  s.speed = vf; s.along = lag(s.along, al, 0.08, dt);
  const rt = clamp(0.22 + 0.55 * Math.abs(vf) / P.vmax + 0.35 * Math.abs(thr) + (P.track ? 0.2 * Math.abs(s.steer) : 0), 0, 1); s.rpm = lag(s.rpm, rt, 0.3, dt);
  s.vx = fx * vf + rx * vl; s.vz = fz * vf + rz * vl;
  // Derin suya girme: ileride geçiş sınırından derinse hızın o yöndeki parçası kesilir
  const sp = Math.hypot(s.vx, s.vz);
  if (sp > 0.05) {
    const nx = s.x + s.vx / sp * P.L * 0.7, nz = s.z + s.vz / sp * P.L * 0.7;
    if (H(nx, nz) < -P.ford && H(nx, nz) < hM) { const k = Math.exp(-9 * dt); s.vx *= k; s.vz *= k; if (sp < 1.2) { s.vx = 0; s.vz = 0; } }
    if (hM < -0.3) { const k = Math.exp(-1.1 * dt); s.vx *= k; s.vz *= k; }
  }
  s.x += s.vx * dt; s.z += s.vz * dt; s.yaw += s.w * dt;
  collide(s, env, P.w * 0.62, UNITS[s.type].size[2] / 2 - P.w * 0.62, 2.4, P.step);
  // Düşey: yaylı gövde ya da serbest düşüş
  if (onG) { const w0 = P.sus; s.vy += (w0 * w0 * (yT - s.y) - 2 * P.damp * w0 * (s.vy - (pT * vf * 0.9))) * dt; if (s.vy > 7) s.vy = 7; } else s.vy -= G0 * dt;
  s.y += s.vy * dt;
  if (s.y < yT - 0.16) { if (-s.vy > s.impact) s.impact = -s.vy; s.y = yT - 0.16; if (s.vy < 0) s.vy *= -0.12; }
  // Gövde yunuslama/yalpa: zemin eğimi + ivme aktarımı
  const w1 = P.sus * 0.9, at = clamp(s.along, -9, 9), lat = clamp(-s.w * vf, -9, 9); // + sağa ivme
  if (onG) { s.pv += (w1 * w1 * (pT + at * P.sway - s.pitch) - 2 * P.damp * w1 * s.pv) * dt; s.rv += (w1 * w1 * (rT + lat * P.sway - s.roll) - 2 * P.damp * w1 * s.rv) * dt; }
  s.pitch = clamp(s.pitch + s.pv * dt, -1, 1); s.roll = clamp(s.roll + s.rv * dt, -1, 1);
  s.wx = 0; s.wz = 0; s.wy = s.w; setYPR(s, s.yaw, s.pitch, s.roll);
}

/** Araç gövdesini (uzunluk boyunca 3 daire) kutulardan iter; darbe hızı s.hit'e yazılır. */
export function collide(s, env, r, half, h, step = 0.4) {
  const list = env.boxes?.(s.x, s.z, half + r + 1); if (!list || !list.length) return;
  const fx = -Math.sin(s.yaw), fz = -Math.cos(s.yaw);
  for (const b of list) {
    if (b.y + b.hy < s.y + step || b.y - b.hy > s.y + h) continue;
    for (let i = -1; i <= 1; i++) {
      const p = pushOutCircle(s.x + fx * half * i, s.z + fz * half * i, r, b); if (!p) continue;
      const l = Math.hypot(p[0], p[1]); if (l < 1e-6) continue; const nx = p[0] / l, nz = p[1] / l;
      s.x += p[0]; s.z += p[1]; const vn = s.vx * nx + s.vz * nz;
      if (vn < 0) { s.vx -= nx * vn * 1.1; s.vz -= nz * vn * 1.1; if (-vn > s.hit) s.hit = -vn; }
      if (i) s.w += clamp((nx * fz - nz * fx) * -i * Math.min(3, l * 8 + Math.max(0, -vn) * 0.12), -0.6, 0.6) * 0.15;
    }
  }
}
