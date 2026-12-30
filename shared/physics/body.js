// Katı cisim yardımcıları. Gövde eksenleri: +x sağ, +y yukarı, -z ileri. Açısal hız gövdede: wx>0 burun yukarı, wy>0 sola, wz>0 sola yatış.
import { clamp } from '../geom.js';
export { clamp };
export const G0 = 9.81;
export const STEP = 1 / 120;
export const sat = (v) => clamp(v, -1, 1);
export const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/** Birinci derece gecikme; dt'den bağımsız kararlı. */
export const lag = (v, target, tau, dt) => target + (v - target) * Math.exp(-dt / tau);
export const approach = (v, target, step) => (v < target ? Math.min(target, v + step) : Math.max(target, v - step));

/** ISA hava yoğunluğu (kg/m3) */
export const airDensity = (y) => 1.225 * Math.pow(Math.max(0.05, 1 - 2.2558e-5 * Math.max(0, y)), 4.2559);
export const soundSpeed = (y) => 340.3 - 0.0039 * clamp(y, 0, 11000);

/** Kuaterniyondan gövde eksenleri: o[0..2]=sağ, o[3..5]=yukarı, o[6..8]=geri */
export function basis(s, o) {
  const { qx: x, qy: y, qz: z, qw: w } = s;
  o[0] = 1 - 2 * (y * y + z * z); o[1] = 2 * (x * y + w * z); o[2] = 2 * (x * z - w * y);
  o[3] = 2 * (x * y - w * z); o[4] = 1 - 2 * (x * x + z * z); o[5] = 2 * (y * z + w * x);
  o[6] = 2 * (x * z + w * y); o[7] = 2 * (y * z - w * x); o[8] = 1 - 2 * (x * x + y * y);
  return o;
}
/** Gövde açısal hızıyla kuaterniyonu ilerletir (üstel harita). */
export function spin(s, wx, wy, wz, dt) {
  const a = Math.hypot(wx, wy, wz) * dt * 0.5; if (a < 1e-12) return;
  const k = Math.sin(a) / a * dt * 0.5, bx = wx * k, by = wy * k, bz = wz * k, bw = Math.cos(a);
  const { qx: x, qy: y, qz: z, qw: w } = s;
  const nx = w * bx + x * bw + y * bz - z * by, ny = w * by - x * bz + y * bw + z * bx, nz = w * bz + x * by - y * bx + z * bw, nw = w * bw - x * bx - y * by - z * bz;
  const l = 1 / Math.hypot(nx, ny, nz, nw); s.qx = nx * l; s.qy = ny * l; s.qz = nz * l; s.qw = nw * l;
}
/** yaw, sonra pitch (burun yukarı +), sonra roll (sola yatış +) -> kuaterniyon alanları */
export function setYPR(s, yaw, pitch = 0, roll = 0) {
  const cy = Math.cos(yaw / 2), sy = Math.sin(yaw / 2), cp = Math.cos(pitch / 2), sp = Math.sin(pitch / 2), cr = Math.cos(roll / 2), sr = Math.sin(roll / 2);
  // q = Qy * Qx * Qz
  const ax = cy * sp, ay = sy * cp, az = -sy * sp, aw = cy * cp;
  s.qx = ax * cr + ay * sr; s.qy = ay * cr - ax * sr; s.qz = az * cr + aw * sr; s.qw = aw * cr - az * sr;
  return s;
}
/** {yaw, pitch, roll(sola +)} */
export function toYPR(s, o = {}) {
  const f = [-2 * (s.qx * s.qz + s.qw * s.qy), -2 * (s.qy * s.qz - s.qw * s.qx), -(1 - 2 * (s.qx * s.qx + s.qy * s.qy))];
  o.yaw = Math.atan2(-f[0], -f[2]); o.pitch = Math.asin(clamp(f[1], -1, 1));
  o.roll = Math.atan2(2 * (s.qx * s.qy + s.qw * s.qz), 1 - 2 * (s.qx * s.qx + s.qz * s.qz));
  return o;
}
/** Sabit adım biriktiricisi: kare hızından bağımsız benzetim. */
export function advance(s, dt, fn) {
  s.acc += clamp(dt, 0, 0.25); let n = 0;
  while (s.acc >= STEP - 1e-9) { fn(STEP); s.acc -= STEP; s.t += STEP; n++; }
  if (s.acc < 0) s.acc = 0; return n;
}
/** Çizim için son adımdan artan süre kadar ileri taşınmış poz (titremeyi önler). */
export function renderPose(s, o) {
  const k = s.acc; o.x = s.x + s.vx * k; o.y = s.y + s.vy * k; o.z = s.z + s.vz * k;
  o.qx = s.qx; o.qy = s.qy; o.qz = s.qz; o.qw = s.qw; if (s.wx || s.wy || s.wz) spin(o, s.wx || 0, s.wy || 0, s.wz || 0, k); return o;
}
export const baseState = (o = {}) => { const s = { x: 0, y: 0, z: 0, qx: 0, qy: 0, qz: 0, qw: 1, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0, t: 0, acc: 0, impact: 0, ...o }; if (o.yaw != null) setYPR(s, o.yaw, o.pitch || 0, o.roll || 0); return s; };

/** Belirlenimci türbülans: farklı frekanslı sinüsler, [-1..1] civarı üç bileşen. */
export function gust(t, x, z, o) {
  const p = (x + z * 0.7) * 0.004;
  o[0] = Math.sin(t * 0.7 + p) * 0.5 + Math.sin(t * 1.9 + p * 2.7 + 1) * 0.3 + Math.sin(t * 4.3 + p * 5 + 2) * 0.2;
  o[1] = Math.sin(t * 0.9 + p * 1.3 + 4) * 0.45 + Math.sin(t * 2.3 + p * 3.1 + 2) * 0.3 + Math.sin(t * 5.1 + p * 4 + 5) * 0.25;
  o[2] = Math.sin(t * 0.6 + p * 0.8 + 2.5) * 0.5 + Math.sin(t * 1.7 + p * 2.2 + 3.3) * 0.3 + Math.sin(t * 4.7 + p * 6 + 1.2) * 0.2;
  return o;
}
