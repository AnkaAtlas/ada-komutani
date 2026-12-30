// Helikopter: ana rotor (kolektif, siklik, içe akış), kuyruk rotoru, rotor devri/enerjisi, yer etkisi, öteleme kaldırması, vortex ring, autorotation.
import { UNITS } from '../config.js';
import { G0, clamp, sat, sstep, lag, approach, airDensity, basis, spin, advance, baseState, gust } from './body.js';

export const HELI = {
  m: 7200, R: 7, hcg: 1.9, hub: 4.1, I: [42000, 38000, 9500],
  kt: 1.78, vr: 45, hinge: 120000, cyc: 0.17, dq: [62000, 60000, 24000],
  f: [15, 24, 4.6], p0: 290e3, pmax: 2.5e6, e0: 5e6, tail: 85000, vane: 520,
  vmax: UNITS.heli.speed, sink: 7,
  gear: [[-1.2, -2.2], [1.2, -2.2], [0, 4.2]], defl: 0.12,
  hull: [[0, 0.6, 0], [0, 1.6, -6.2], [0, 1.6, 6.8], [-6.6, 4.1, 0], [6.6, 4.1, 0], [0, 4.1, -6.6]],
};
const W = HELI.m * G0, AREA = Math.PI * HELI.R ** 2;

export const createHeli = (o = {}) => baseState({ type: 'heli', rpm: 1, coll: 0, vi: 12, power: 0, ax1: 0, bx1: 0, tq: 0, g: 1, vrs: 0, ground: false, crash: null, hold: null, tas: 0, ...o });
/** assist: pitch/roll = istenen ileri/yan hız (pitch - ileri), climb -1..1, yawRate rad/s. direct: pitch/roll siklik, collective 0..1, yaw pedal. */
export const newHeliCtl = () => ({ pitch: 0, roll: 0, yaw: 0, yawRate: null, climb: 0, collective: 0, assist: true, engine: true });
const CALM = { heightAt: () => -1e4 };
export const stepHeli = (s, c, env, dt) => advance(s, dt, (h) => sub(s, c, env || CALM, h));

const B = new Float64Array(9), GU = [0, 0, 0];
function sub(s, c, env, dt) {
  const P = HELI; basis(s, B);
  const rx = B[0], ry = B[1], rz = B[2], ux = B[3], uy = B[4], uz = B[5], bx = B[6], by = B[7], bz = B[8];
  const rho = airDensity(s.y), rr = rho / 1.225, agl = s.y - Math.max(env.heightAt(s.x, s.z), 0);
  let wx = 0, wy = 0, wz = 0;
  if (env.wind) { const k = 0.35 + 0.65 * sstep(0, 150, agl); wx = env.wind[0] * k; wz = env.wind[1] * k; }
  if (env.turb) { gust(s.t, s.x, s.z, GU); const a = env.turb * 3 * sstep(0, 20, agl); wx += GU[0] * a; wy = GU[1] * a; wz += GU[2] * a; }
  const ax = s.vx - wx, ay = s.vy - wy, az = s.vz - wz;
  const lx = ax * rx + ay * ry + az * rz, ly = ax * ux + ay * uy + az * uz, lz = ax * bx + ay * by + az * bz;
  const Vh = Math.hypot(lx, lz); s.tas = Math.hypot(ax, ay, az);
  const engine = c.engine !== false;

  // --- Kumandalar
  const vy = s.vy, fl = Math.hypot(bx, bz) || 1, fxh = -bx / fl, fzh = -bz / fl; // yatay ileri
  const vf = s.vx * fxh + s.vz * fzh, vr = -s.vx * fzh + s.vz * fxh, pitch = Math.asin(clamp(-by, -1, 1)), roll = Math.atan2(-ry, uy); // roll + sağa
  let coll, a1, b1, ped; // a1: disk burun aşağı eğimi, b1: sağa eğim
  if (c.assist) {
    const slow = 1 - sstep(8, 20, Vh);
    let vs = c.climb >= 0 ? c.climb * 11 : c.climb * (9 - 4 * slow); if (agl < 12 && vs < 0) vs = Math.max(vs, -1.2 - agl * 0.45);
    if (Math.abs(c.climb) < 0.03 && !s.ground) { if (s.hold == null && Math.abs(vy) < 1.5) s.hold = s.y; if (s.hold != null) vs = clamp((s.hold - s.y) * 0.8, -4, 4); } else s.hold = null;
    if (!engine) vs = c.climb > 0.1 ? -(1.2 + agl * 0.5) : -12;
    const tilt = Math.max(0.5, uy);
    coll = (W * (1 + 0.16 * (vs - vy)) / tilt) / (W * P.kt * rr * Math.max(0.4, s.rpm * s.rpm)) + ly / P.vr - (14 - s.vi) / P.vr * 0.6;
    if (s.ground && c.climb <= 0.03) coll = 0;
    if (!engine && !(c.climb > 0.1 && agl < 30)) coll = clamp(0.06 + (s.rpm - 0.92) * 2.2, 0, 0.5); // autorotation: devri koru, yere yakın çek
    const r = c.yawRate ?? -c.yaw * 1.1; // + sola
    const vfd = -c.pitch * P.vmax * (c.pitch > 0 ? 0.3 : 1.02), ffp = (vf * Math.abs(vf)) / (P.vmax * P.vmax) * 0.2;
    const air = s.ground ? 0 : 1, pd = clamp(-(ffp + clamp((vfd - vf) * 0.05, -0.42, 0.42)), -0.46 + 0.17 * sstep(28, 55, vf), 0.42) * air;
    const vrd = c.roll * 16, rd = clamp(Math.atan((-r * vf + clamp((vrd - vr) * 0.9, -5, 5)) / G0), -0.75, 0.75) * air;
    const M = (W * (P.hub - P.hcg) + P.hinge);
    // pitch hızı wx (+burun yukarı), roll hızı -wz (+sağa)
    a1 = -(P.I[0] * (7 * (pd - pitch) - 4.2 * s.wx) + P.dq[0] * s.wx) / M;
    b1 = (P.I[2] * (9 * (rd - roll) + 5 * s.wz) - P.dq[2] * s.wz) / M;
    ped = (P.I[1] * 3.2 * (r - s.wy) + P.dq[1] * s.wy) / P.tail; s.tq = 1; // tork dengesi otomatik
  } else {
    coll = clamp(c.collective, 0, 1); s.hold = null;
    a1 = -c.pitch * P.cyc + 0.05 * s.wx; b1 = c.roll * P.cyc + 0.05 * s.wz;
    ped = -c.yaw * 1.1; s.tq = lag(s.tq, 1, 0.4, dt);
  }
  s.coll = approach(s.coll, clamp(coll, 0, 1), 1.6 * dt);
  s.ax1 = approach(s.ax1, clamp(a1, -P.cyc, P.cyc), 1.3 * dt); s.bx1 = approach(s.bx1, clamp(b1, -P.cyc, P.cyc), 1.3 * dt);

  // --- Rotor: itki kolektif ve eksenel akışa bağlı; indüklenmiş hız ileri uçuşta azalır (öteleme kaldırması)
  const rpm2 = s.rpm * s.rpm, vh = Math.sqrt(W / (2 * rho * AREA));
  let T = W * P.kt * rr * rpm2 * clamp(s.coll - ly / P.vr + (14 - s.vi) / P.vr * 0.6, -0.15, 1.15);
  const sink = -ly / vh; // vortex ring: motor güçlü, dik ve orta hızda alçalma
  s.vrs = lag(s.vrs, sstep(0.45, 0.75, sink) * (1 - sstep(1.35, 1.7, sink)) * (1 - sstep(0.45, 0.9, Vh / vh)) * sstep(0.25, 0.45, s.coll), 0.5, dt);
  T *= 1 - 0.4 * s.vrs;
  const h = Math.max(0.3, agl + P.hub), ge = 1 - 0.42 * Math.exp(-(h / P.R) * 1.3) * (1 - sstep(8, 25, Vh)); // yer etkisi
  s.vi = lag(s.vi, Math.max(0, T) / (2 * rho * AREA * Math.max(0.55 * vh, Math.hypot(Vh, ly + s.vi))) * ge, 0.12, dt);
  const need = T * (s.vi + ly) + P.p0 * rpm2 * s.rpm * (1 + 2.2 * (Vh / 100) ** 2);
  const give = engine ? clamp(need + (1 - s.rpm) * 9e6, 0, P.pmax) : 0; s.power = give / P.pmax;
  s.rpm = Math.sqrt(clamp(rpm2 + (give - need) / P.e0 * dt, 0.04, 1.21));

  // --- Kuvvetler
  let fx = 0, fy = -W, fz = 0; const sa = Math.sin(s.ax1), sb = Math.sin(s.bx1);
  fx += T * (ux - bx * sa + rx * sb); fy += T * (uy - by * sa + ry * sb); fz += T * (uz - bz * sa + rz * sb);
  const kd = 0.5 * rho, over = 1 + 5 * sstep(P.vmax * 0.97, P.vmax * 1.05, s.tas);
  const Dx = -kd * P.f[0] * lx * Math.abs(lx), Dy = -kd * P.f[1] * ly * Math.abs(ly), Dz = -kd * P.f[2] * lz * Math.abs(lz) * over;
  fx += rx * Dx + ux * Dy + bx * Dz; fy += ry * Dx + uy * Dy + by * Dz; fz += rz * Dx + uz * Dy + bz * Dz;
  const arm = Math.max(0, T) * (P.hub - P.hcg) + P.hinge * Math.min(1, rpm2);
  let mx = -arm * sa - P.dq[0] * s.wx * (0.3 + 0.7 * rpm2), mz = -arm * sb - P.dq[2] * s.wz * (0.3 + 0.7 * rpm2);
  const Q = give / 30; // ana rotor tepki torku (kuyruk rotoru s.tq kadarını dengeler)
  let my = P.tail * rpm2 * clamp(ped, -1, 1) + Q * (1 - s.tq) - P.dq[1] * s.wy - P.vane * lx * Math.max(0, -lz) * 0.25;
  if (s.vrs > 0.1) { mx += 26000 * s.vrs * Math.sin(s.t * 5.1); mz += 14000 * s.vrs * Math.sin(s.t * 6.3 + 1); }
  s.g = lag(s.g, (T + Dy) / W, 0.08, dt);

  // --- Kızak/tekerlek ve gövde teması
  s.ground = false;
  const Wx = s.wx * rx + s.wy * ux + s.wz * bx, Wy = s.wx * ry + s.wy * uy + s.wz * by, Wz = s.wx * rz + s.wy * uz + s.wz * bz;
  if (agl < 10) for (let i = 0; i < P.gear.length + P.hull.length; i++) {
    const g = i < P.gear.length, H = g ? P.gear[i] : P.hull[i - P.gear.length], X = H[0], Y = (g ? -P.defl : H[1]) - P.hcg, Z = g ? H[1] : H[2];
    const px = rx * X + ux * Y + bx * Z, py = ry * X + uy * Y + by * Z, pz = rz * X + uz * Y + bz * Z;
    const gy = env.heightAt(s.x + ux * P.hcg + px, s.z + uz * P.hcg + pz), pen = Math.max(gy, 0) - (s.y + uy * P.hcg + py); if (pen <= 0) continue;
    const cvx = s.vx + Wy * pz - Wz * py, cvy = s.vy + Wz * px - Wx * pz, cvz = s.vz + Wx * py - Wy * px;
    if (-cvy > s.impact) s.impact = -cvy;
    if (gy < 0) s.crash = 'water'; else if (g ? -cvy > P.sink : (uy < 0.6 || -cvy > 4 || Math.hypot(cvx, cvz) > 20)) s.crash = 'ground';
    const k = W / 3 / P.defl, N = clamp(k * pen - 0.55 * Math.sqrt(k * P.m / 3) * 2 * cvy, 0, W * 5), v = Math.hypot(cvx, cvz), Ff = -0.6 * N / Math.max(v, 0.4);
    const Fx = cvx * Ff, Fz = cvz * Ff; fx += Fx; fy += N; fz += Fz; s.ground = true;
    const tx = py * Fz - pz * N, ty = pz * Fx - px * Fz, tz = px * N - py * Fx;
    mx += tx * rx + ty * ry + tz * rz; my += tx * ux + ty * uy + tz * uz; mz += tx * bx + ty * by + tz * bz;
  }

  const cx = s.x + ux * P.hcg, cy = s.y + uy * P.hcg, cz = s.z + uz * P.hcg;
  s.vx += fx / P.m * dt; s.vy += fy / P.m * dt; s.vz += fz / P.m * dt;
  const sp = Math.hypot(s.vx, s.vy, s.vz); if (sp > P.vmax) { const k = P.vmax / sp; s.vx *= k; s.vy *= k; s.vz *= k; }
  const [I1, I2, I3] = P.I, w1 = s.wx, w2 = s.wy, w3 = s.wz;
  s.wx = clamp(w1 + (mx - (I3 - I2) * w2 * w3) / I1 * dt, -3, 3); s.wy = clamp(w2 + (my - (I1 - I3) * w3 * w1) / I2 * dt, -3, 3); s.wz = clamp(w3 + (mz - (I2 - I1) * w1 * w2) / I3 * dt, -4, 4);
  const nx = cx + s.vx * dt, ny = cy + s.vy * dt, nz = cz + s.vz * dt; spin(s, s.wx, s.wy, s.wz, dt); basis(s, B);
  s.x = nx - B[3] * P.hcg; s.y = ny - B[4] * P.hcg; s.z = nz - B[5] * P.hcg;
}
