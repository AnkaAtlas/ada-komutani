// Asker hareketi: yürüme, koşma, çömelme, zıplama, eğim sınırı, yüzme, kutu çarpışması, kutu üstüne çıkma, paraşüt.
import { UNITS } from '../config.js';
import { G0, clamp, lag, advance, baseState, setYPR } from './body.js';
import { pushOutCircle } from '../geom.js';

export const SOLDIER = { r: 0.36, h: 1.8, hc: 1.25, walk: UNITS.rifleman.speed * 0.8, run: UNITS.rifleman.speed * 1.25, aim: 2.4, crouch: 2.0, swim: 2.3, jump: 5.1, step: 0.55, slope: 0.95, chute: 5.2 };
export const createSoldier = (o = {}) => baseState({ yaw: 0, ground: true, swim: false, chute: false, crouch: 0, coyote: 0, fallFrom: 0, landed: 0, moving: 0, stamina: 1, jumpLock: 0, ...o });
/** mx sağ, mz ileri (-1..1), yaw: bakış yönü */
export const newSoldierCtl = () => ({ mx: 0, mz: 0, yaw: 0, jump: false, sprint: false, crouch: false, aim: false, chute: true });
export const stepSoldier = (s, c, env, dt) => advance(s, dt, (h) => sub(s, c, env, h));

/** Ayak altındaki destek yüksekliği: arazi ya da basılabilir kutu üstü. */
function support(s, env, list, step) {
  let g = env.heightAt(s.x, s.z), box = false;
  if (list) for (const b of list) {
    const top = b.y + b.hy; if (top > s.y + step || top <= g) continue;
    const c = Math.cos(b.yaw || 0), n = Math.sin(b.yaw || 0), wx = s.x - b.x, wz = s.z - b.z, e = SOLDIER.r * 0.7;
    if (Math.abs(c * wx - n * wz) < b.hx + e && Math.abs(n * wx + c * wz) < b.hz + e) { g = top; box = true; }
  }
  s._box = box; return g;
}
function sub(s, c, env, dt) {
  const S = SOLDIER; s.yaw = c.yaw; const list = env.boxes ? env.boxes(s.x, s.z, 2.5) : null;
  let m = Math.hypot(c.mx, c.mz), mx = c.mx, mz = c.mz; if (m > 1) { mx /= m; mz /= m; m = 1; }
  const fx = -Math.sin(c.yaw), fz = -Math.cos(c.yaw), dx = fx * mz - fz * mx, dz = fz * mz + fx * mx; // sağ = (-fz, fx)
  const terr = env.heightAt(s.x, s.z), g0 = support(s, env, list, S.step);
  const swim = g0 < -1.25 && s.y < -1.0; s.swim = swim;
  const wantC = c.crouch && !swim && !s.chute; s.crouch = lag(s.crouch, wantC ? 1 : 0, 0.07, dt);
  const running = c.sprint && mz > 0.1 && !c.aim && !wantC && s.stamina > 0.02 && s.ground;
  s.stamina = clamp(s.stamina + (running && m > 0.1 ? -dt / 14 : dt / 7), 0, 1);
  let top = swim ? S.swim * (c.sprint ? 1.35 : 1) : wantC ? S.crouch : c.aim ? S.aim : running ? S.run : S.walk; if (mz < -0.1 && !swim) top *= 0.75;
  if (terr < 0 && !swim && s.y < 0) top *= clamp(1 + terr * 0.45, 0.45, 1); // sığ suda yavaş
  s.run = running && m > 0.1;
  let acc = s.ground ? 42 : swim ? 7 : 13;
  if (s.chute) { top = 7.5; acc = 3.2; }
  // yatay hız hedefe doğru
  const tx = dx * top, tz = dz * top, ex = tx - s.vx, ez = tz - s.vz, el = Math.hypot(ex, ez), lim = acc * dt * (m < 0.05 && s.ground ? 0.8 : 1);
  if (s.ground || swim || s.chute || m > 0.05) { if (el <= lim) { s.vx = tx; s.vz = tz; } else { s.vx += ex / el * lim; s.vz += ez / el * lim; } }
  s.jumpLock = Math.max(0, s.jumpLock - dt); s.coyote = s.ground ? 0.1 : Math.max(0, s.coyote - dt);
  if (swim) {
    s.chute = false; s.landed = Math.max(s.landed, 0); const yT = -1.42 + 0.05 * Math.sin(s.t * 2.2); s.vy = lag(s.vy, clamp((yT - s.y) * 4, -2, 2.4), 0.12, dt); s.ground = false;
    if (c.jump && terr > -2) s.vy = 1.5;
  } else {
    if (c.jump && s.coyote > 0 && s.jumpLock <= 0 && !wantC) { s.vy = S.jump; s.ground = false; s.coyote = 0; s.jumpLock = 0.32; s.jumped = true; }
    s.vy -= G0 * dt;
    if (s.chute) { s.vy = lag(s.vy, -S.chute, 0.35, dt); }
    else { const v = Math.hypot(s.vx, s.vy, s.vz); s.vy -= s.vy * v * 0.0032 * dt; if (!s.ground) { const k = v * 0.0032 * dt; s.vx -= s.vx * k; s.vz -= s.vz * k; }
      if (c.chute && !s.ground && s.vy < -11 && s.y - Math.max(g0, 0) > 12 && (s.vy < -26 || c.jump || s.y - Math.max(g0, 0) < 140)) s.chute = true; }
  }
  const ox = s.x, oz = s.z, oy = s.y;
  s.x += s.vx * dt; s.z += s.vz * dt; s.y += s.vy * dt;
  // Yan yüzler: basılamayan kutulardan it
  const hh = s.crouch > 0.5 ? S.hc : S.h, up = s.ground ? S.step : 0.25;
  if (list) for (let pass = 0; pass < 2; pass++) for (const b of list) {
    if (b.y + b.hy <= s.y + up || b.y - b.hy >= s.y + hh) continue;
    const p = pushOutCircle(s.x, s.z, S.r, b); if (!p) continue; s.x += p[0]; s.z += p[1];
    const l = Math.hypot(p[0], p[1]); if (l > 1e-6) { const nx = p[0] / l, nz = p[1] / l, vn = s.vx * nx + s.vz * nz; if (vn < 0) { s.vx -= nx * vn; s.vz -= nz * vn; } }
  }
  // Destek ve eğim
  const g = support(s, env, list, up);
  if (!s._box && s.ground && g > oy + 0.001) { // dik yamaca tırmanma
    const run = Math.hypot(s.x - ox, s.z - oz), e = 0.5, H = env.heightAt, sx = (H(s.x + e, s.z) - H(s.x - e, s.z)) / (2 * e), sz = (H(s.x, s.z + e) - H(s.x, s.z - e)) / (2 * e), st = Math.hypot(sx, sz);
    if (st > S.slope && run > 0) { s.x = ox; s.z = oz; s.vx = -sx / st * 1.5; s.vz = -sz / st * 1.5; }
  }
  const stick = s.ground && s.vy <= 0 ? 0.35 : 0; // inişte zemine yapış
  if (!swim && s.y <= g + stick && s.vy <= 0.01) {
    if (!s.ground) { s.landed = Math.max(s.landed, s.chute ? 0 : -s.vy); s.chute = false; }
    s.y = s.y < g ? Math.min(g, s.y + Math.max(0.02, (g - s.y) * Math.min(1, 22 * dt) + (g - s.y > 0.6 ? 1 : 0))) : g; s.vy = 0; s.ground = true;
  } else if (!swim) s.ground = false;
  s.moving = Math.hypot(s.vx, s.vz); setYPR(s, s.yaw);
}
/** Düşüş hasarı kestirimi (bilgi amaçlı; hasar sunucuda). */
export const fallDamage = (v) => Math.max(0, (v - 11) * 9);
