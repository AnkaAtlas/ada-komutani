// Sabit kanat uçuş modeli: 6 serbestlik derecesi, 120 Hz yarı örtük Euler. three.js'e bağlı değildir.
// Konum = tekerlek tabanı; hız ağırlık merkezinindir. Kumandalar -1..1: pitch + burun yukarı, roll + sağa yatış, yaw + sağa.
import { UNITS } from '../config.js';
import { G0, clamp, sat, sstep, lag, approach, airDensity, soundSpeed, basis, spin, advance, baseState, gust } from './body.js';

// Kütle kg, alan m2, itki N, atalet kg.m2 [yunuslama, sapma, yuvarlanma], açılar radyan.
export const PLANES = {
  // F-16 benzeri: küçük, itki/ağırlık > 1, düşük açıklık oranı
  fighter: {
    m: 9500, S: 34, b: 10, c: 3.6, hcg: 1.9, I: [64000, 75000, 12000],
    cl0: 0.06, cla: 3.9, as: 0.42, flapCl: 0.5, flapCd: 0.03, e: 0.82, cd0: 0.0205, cdGear: 0.022, cdBrake: 0.06,
    mdd: 0.9, wave: 0.0205, waveW: 0.22,
    dry: 84000, ab: 130000, lapse: -0.22, spool: 1.1,
    cma: 0.9, cmd: 0.5, cmq: 15, cnb: 0.16, cnr: 0.42, cnd: 0.06, cna: 0.006, clb: 0.09, clp: 0.38, clr: 0.08, cld: 0.05, cyb: 0.9,
    klat: 0.6, pmax: 4.6, gmax: 9, gmin: -3, ghard: 11, vmax: UNITS.fighter.speed,
    gear: [[0, -4.6], [-1.35, 0.75], [1.35, 0.75]], defl: 0.14, sink: 7.5, stopAlt: 16000,
    hull: [[0, 0.75, 0], [0, 1.6, -7.4], [0, 1.45, 6.6], [-4.9, 1.9, 1.6], [4.9, 1.9, 1.6], [0, 4.7, 5.6]],
  },
  // Su-25/A-10 benzeri: büyük kanat, yüksek CLmax, hızla düşen turbofan itkisi, art yakıcı yok
  bomber: {
    m: 14500, S: 49, b: 16.5, c: 3.1, hcg: 1.9, I: [92000, 165000, 78000],
    cl0: 0.16, cla: 4.9, as: 0.3, flapCl: 0.62, flapCd: 0.045, e: 0.8, cd0: 0.029, cdGear: 0.02, cdBrake: 0.07,
    mdd: 0.62, wave: 0.03, waveW: 0.22,
    dry: 158000, ab: 0, lapse: 0.86, spool: 1.2,
    cma: 1.1, cmd: 0.48, cmq: 17, cnb: 0.14, cnr: 0.3, cnd: 0.055, cna: 0.012, clb: 0.1, clp: 0.45, clr: 0.1, cld: 0.075, cyb: 0.8,
    klat: 0.45, pmax: 2.4, gmax: 6.5, gmin: -2, ghard: 8, vmax: UNITS.bomber.speed,
    gear: [[0, -4.4], [-2.4, 0.65], [2.4, 0.65]], defl: 0.16, sink: 8, stopAlt: 11000,
    hull: [[0, 0.7, 0], [0, 1.5, -7.8], [0, 1.6, 7.2], [-8.1, 1.7, 0.6], [8.1, 1.7, 0.6], [0, 4.4, 6.4]],
  },
};
export const planeStallSpeed = (type, flap = 0, y = 0) => { const P = PLANES[type]; return Math.sqrt(2 * P.m * G0 / (airDensity(y) * P.S * (P.cl0 + P.cla * P.as + P.flapCl * flap))); };

export function createPlane(type, o = {}) {
  return baseState({ type, rpm: 0.25, burner: 0, throttle: 0, gear: 1, flap: 0, de: 0, da: 0, dr: 0, trim: 0, sep: 0, alpha: 0, beta: 0, g: 1, stall: false, buffet: 0, ground: false, thrust: 0, tas: 0, ias: 0, crash: null, ...o });
}
export const newPlaneCtl = () => ({ pitch: 0, roll: 0, yaw: 0, throttle: 0, burner: false, brake: 0, airbrake: 0, gear: true, flap: null, assist: true, coord: true, engine: true, n: null, rollRate: null });
const CALM = { heightAt: () => -1e4 };

/** env: {heightAt(x,z), wind:[x,z], turb:0..1} . crash: 'ground'|'water'|null ; impact: son adımlardaki darbe hızı (okuyan sıfırlar). */
export function stepPlane(s, c, env, dt) { const P = PLANES[s.type]; return advance(s, dt, (h) => sub(s, c, P, env || CALM, h)); }

const B = new Float64Array(9), GU = [0, 0, 0];
function sub(s, c, P, env, dt) {
  basis(s, B);
  const rx = B[0], ry = B[1], rz = B[2], ux = B[3], uy = B[4], uz = B[5], bx = B[6], by = B[7], bz = B[8];
  const rho = airDensity(s.y), W = P.m * G0;
  const ground = env.heightAt(s.x, s.z), surf = Math.max(ground, 0), agl = s.y - surf;
  // Rüzgâr yerde zayıf; türbülans hava durumuna ve irtifaya göre
  let wx = 0, wy = 0, wz = 0;
  if (env.wind || env.turb) {
    const k = 0.35 + 0.65 * sstep(0, 150, agl); if (env.wind) { wx = env.wind[0] * k; wz = env.wind[1] * k; }
    if (env.turb) { gust(s.t, s.x, s.z, GU); const a = env.turb * 4.5 * k; wx += GU[0] * a; wy = GU[1] * a * sstep(0, 25, agl); wz += GU[2] * a; }
  }
  const ax = s.vx - wx, ay = s.vy - wy, az = s.vz - wz; // hava hızı (dünya)
  const lx = ax * rx + ay * ry + az * rz, ly = ax * ux + ay * uy + az * uz, lz = ax * bx + ay * by + az * bz; // gövde
  const V = Math.hypot(lx, ly, lz), Vs = Math.max(V, 0.5), Vp = Math.hypot(ly, lz);
  const alpha = V > 1 ? Math.atan2(-ly, -lz) : 0, beta = V > 1 ? Math.asin(clamp(lx / Vs, -1, 1)) : 0;
  const q = 0.5 * rho * V * V, qS = q * P.S, mach = V / soundSpeed(s.y);
  s.tas = V; s.ias = V * Math.sqrt(rho / 1.225); s.alpha = alpha; s.beta = beta; s.mach = mach;

  // --- Motor: devir gecikmeli, art yakıcı tam devirde tutuşur
  const on = c.engine !== false, thr = on ? clamp(c.throttle, 0, 1) : 0; s.throttle = thr;
  const rt = on ? 0.25 + 0.75 * thr : 0; s.rpm = lag(s.rpm, rt, rt > s.rpm ? P.spool * (1.5 - 0.7 * s.rpm) : P.spool * 0.7, dt);
  s.burner = approach(s.burner, c.burner && P.ab && s.rpm > 0.93 ? 1 : 0, dt * 2.2);
  const ram = clamp(1 - P.lapse * mach * (P.lapse > 0 ? 1 : mach), 0.15, 1.5), dens = Math.pow(rho / 1.225, 0.8);
  const frac = Math.pow(clamp((s.rpm - 0.25) / 0.75, 0, 1), 1.3), ceil = 1 - sstep(P.stopAlt * 0.75, P.stopAlt, s.y);
  let thrust = (P.dry * frac + (P.ab - P.dry) * s.burner * (P.ab ? 1 : 0)) * ram * dens * ceil;
  // Motor/gövde sınırı: azami hıza yaklaşınca itki kesilir
  thrust *= 1 - sstep(P.vmax * 0.955, P.vmax * 0.995, V); s.thrust = thrust;

  // --- Takım ve flap
  s.gear = approach(s.gear, c.gear || s.ground ? 1 : 0, dt / 2.2);
  const fl = c.flap != null ? c.flap : s.ground && s.rpm < 0.4 && V > 25 ? 0 : 1 - sstep(P.vmax > 300 ? 85 : 78, P.vmax > 300 ? 125 : 105, s.ias);
  s.flap = approach(s.flap, clamp(fl, 0, 1), dt / 1.6);

  // --- Akım ayrılması: stall açısında başlar, 4 derece altında geri yapışır (histerezis)
  const as = P.as - 0.03 * s.flap, aa = Math.abs(alpha), on1 = s.sep > 0.5 ? as - 0.07 : as;
  const st = V > 8 ? sstep(on1, on1 + 0.1, aa) : 0; s.sep = lag(s.sep, st, st > s.sep ? 0.1 : 0.28, dt);
  const sep = s.sep; s.stall = sep > 0.4 && !s.ground;
  const gePhi = (() => { const h = Math.max(0.5, agl + P.hcg) / P.b, k = (16 * h) ** 2; return k / (1 + k); })(); // yer etkisi
  const clLin = P.cl0 + P.cla * clamp(alpha, -as - 0.03, as + 0.03) + P.flapCl * s.flap;
  const comp = mach < 0.95 ? 1 + 0.25 * mach * mach : 1.2255 - 0.25 * sstep(0.95, 1.3, mach); // sıkıştırılabilirlik
  const cl = ((1 - sep) * clLin * (1 + 0.09 * (1 - gePhi)) + sep * (1.05 * Math.sin(2 * alpha) + P.flapCl * 0.3 * s.flap)) * comp;
  const AR = P.b * P.b / P.S;
  const wave = P.wave * sstep(P.mdd - 0.06, P.mdd + P.waveW, mach) * (1 + 6 * Math.max(0, aa - 0.05));
  const sinA = Math.sin(alpha), sinB = Math.sin(beta);
  const cd = P.cd0 + wave + (1 - sep) * cl * cl / (Math.PI * P.e * AR) * gePhi + sep * 1.75 * sinA * sinA
    + P.cdGear * s.gear + P.flapCd * s.flap + P.cdBrake * clamp(c.airbrake || 0, 0, 1) + 0.6 * sinB * sinB;

  // --- Kumanda yüzeyleri
  const dyn = qS * P.c, cx = 0.25 * rho * Vs * P.S * P.c * P.c * P.cmq; // yunuslama sönümü
  laws(s, c, P, { V, q, qS, dyn, cx, uy, by, W, comp, as, ground: s.ground, thrust }, dt);
  const effE = 1 - 0.25 * sep, effA = 1 - 0.65 * sep;

  // --- Kuvvetler (dünya)
  let fx = 0, fy = -W, fz = 0;
  if (V > 0.1) {
    const L = 0.5 * rho * Vp * Vp * P.S * cl, k = Vp > 0.1 ? L / Vp : 0; // kaldırma: hıza dik, simetri düzleminde
    const Ly = -lz * k, Lz = ly * k; fx += ux * Ly + bx * Lz; fy += uy * Ly + by * Lz; fz += uz * Ly + bz * Lz;
    const D = qS * cd / V; fx -= ax * D; fy -= ay * D; fz -= az * D;
    const Y = -qS * P.cyb * sinB; fx += rx * Y; fy += ry * Y; fz += rz * Y;
  }
  fx -= bx * thrust; fy -= by * thrust; fz -= bz * thrust;

  // --- Momentler (gövde)
  const dy2 = 0.25 * rho * Vs * P.S * P.b * P.b;
  let mx = dyn * (P.cmd * s.de * effE - P.cma * sinA - 0.1 * sep * Math.sign(alpha)) - cx * s.wx;
  let my = qS * P.b * (-P.cnb * sinB - P.cnd * s.dr + P.cna * s.da * (1 + 4 * sep)) - dy2 * P.cnr * s.wy;
  let mz = qS * P.b * (P.clb * sinB - P.cld * s.da * effA) - dy2 * P.clp * (1 - 0.75 * sep) * s.wz + dy2 * P.clr * s.wy;
  // Stall sarsıntısı ve kanat düşmesi
  s.buffet = V > 25 ? clamp(sstep(as * 0.8, as * 1.05, aa) * Math.min(1, q / 3500) + sep * 0.4, 0, 1) * (s.ground ? 0 : 1) : 0;
  if (sep > 0.05 && !s.ground) { const t = s.t; mz += qS * P.b * sep * 0.022 * (Math.sin(t * 1.3) + 0.6 * Math.sin(t * 7.1)); mx += dyn * sep * 0.03 * Math.sin(t * 23); }
  if (env.turb && !s.ground) { gust(s.t * 1.7 + 50, s.z, s.x, GU); mz += dy2 * GU[0] * env.turb * 0.1; mx += cx * GU[1] * env.turb * 0.012; }

  // --- Yer: iniş takımı yayları, tekerlek sürtünmesi, gövde teması
  s.ground = false; let gearN = 0; const aeroN = fx * ux + (fy + W) * uy + fz * uz;
  const add = (px, py, pz, Fx, Fy, Fz) => { // dünya kolu (AM'ye göre) ve kuvvet
    fx += Fx; fy += Fy; fz += Fz;
    const tx = py * Fz - pz * Fy, ty = pz * Fx - px * Fz, tz = px * Fy - py * Fx;
    mx += tx * rx + ty * ry + tz * rz; my += tx * ux + ty * uy + tz * uz; mz += tx * bx + ty * by + tz * bz;
  };
  const Wx = s.wx * rx + s.wy * ux + s.wz * bx, Wy = s.wx * ry + s.wy * uy + s.wz * by, Wz = s.wx * rz + s.wy * uz + s.wz * bz;
  if (agl < 12) {
    if (s.gear > 0.95 && uy > 0.5) {
      const nose = P.gear[0][1], main = P.gear[1][1], span = main - nose;
      for (let i = 0; i < 3; i++) {
        const X = P.gear[i][0], Z = P.gear[i][1], Yb = -P.hcg - P.defl;
        const px = rx * X + ux * Yb + bx * Z, py = ry * X + uy * Yb + by * Z, pz = rz * X + uz * Yb + bz * Z;
        const wxp = s.x + ux * P.hcg + px, wzp = s.z + uz * P.hcg + pz, g = env.heightAt(wxp, wzp);
        if (g < 0) continue; // su: tekerlek tutmaz
        const pen = g - (s.y + uy * P.hcg + py); if (pen <= 0) continue;
        const cvx = s.vx + Wy * pz - Wz * py, cvy = s.vy + Wz * px - Wx * pz, cvz = s.vz + Wx * py - Wy * px;
        const load = i ? W * (-nose / span) / 2 : W * main / span, k = load / P.defl, cd2 = (i ? 0.75 : 1.4) * Math.sqrt(k * load / G0) * 1.2;
        const N = clamp(k * pen - cd2 * cvy, 0, load * 14); if (-cvy > s.impact) s.impact = -cvy;
        if (-cvy > P.sink) s.crash = 'ground';
        gearN += N; s.ground = true;
        // tekerlek yönü; burun tekeri dümenle döner
        const steer = i ? 0 : -clamp(c.yaw, -1, 1) * 0.6 / (1 + V * V / 260); // + sola
        let dx = -bx, dz = -bz; const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
        const cs = Math.cos(steer), sn = Math.sin(steer), ddx = dx * cs + dz * sn, ddz = dz * cs - dx * sn;
        const vf = cvx * ddx + cvz * ddz, vl = cvx * -ddz + cvz * ddx;
        const mu = 0.018 + (i ? 0.62 * clamp(c.brake, 0, 1) : 0);
        const Ff = -mu * N * clamp(vf / 0.25, -1, 1), Fl = -0.85 * N * clamp(vl / 1.2, -1, 1);
        add(px, py, pz, ddx * Ff - ddz * Fl, N, ddz * Ff + ddx * Fl);
      }
    }
    for (const h of P.hull) { // gövde, kanat ucu, burun, kuyruk
      const X = h[0], Y = h[1] - P.hcg, Z = h[2];
      const px = rx * X + ux * Y + bx * Z, py = ry * X + uy * Y + by * Z, pz = rz * X + uz * Y + bz * Z;
      const g = env.heightAt(s.x + ux * P.hcg + px, s.z + uz * P.hcg + pz), pen = Math.max(g, 0) - (s.y + uy * P.hcg + py); if (pen <= 0) continue;
      const cvx = s.vx + Wy * pz - Wz * py, cvy = s.vy + Wz * px - Wx * pz, cvz = s.vz + Wx * py - Wy * px, sp = Math.hypot(cvx, cvz);
      if (-cvy > s.impact) s.impact = -cvy;
      if (g < 0) { s.crash = 'water'; } else if (-cvy > 5 || (sp > 45 && h[2] !== P.hull[2][2]) || uy < 0.3) s.crash = 'ground';
      const N = clamp(W * 6 * pen - W * 0.5 * cvy, 0, W * 10), Ff = -0.45 * N / Math.max(sp, 0.5);
      add(px, py, pz, cvx * Ff, N, cvz * Ff); s.ground = true;
    }
  }
  s.g = lag(s.g, (aeroN + gearN) / W, 0.06, dt);

  // --- Tümleme: önce hız, sonra konum
  const cgx = s.x + ux * P.hcg, cgy = s.y + uy * P.hcg, cgz = s.z + uz * P.hcg;
  s.vx += fx / P.m * dt; s.vy += fy / P.m * dt; s.vz += fz / P.m * dt;
  const sp = Math.hypot(s.vx, s.vy, s.vz); if (sp > P.vmax) { const k = P.vmax / sp; s.vx *= k; s.vy *= k; s.vz *= k; }
  const [I1, I2, I3] = P.I, w1 = s.wx, w2 = s.wy, w3 = s.wz;
  s.wx = clamp(w1 + (mx - (I3 - I2) * w2 * w3) / I1 * dt, -4, 4);
  s.wy = clamp(w2 + (my - (I1 - I3) * w3 * w1) / I2 * dt, -3, 3);
  s.wz = clamp(w3 + (mz - (I2 - I1) * w1 * w2) / I3 * dt, -7, 7);
  if (s.ground && sp < 0.35 && thrust < W * 0.03) { s.vx *= 0.9; s.vz *= 0.9; s.wy *= 0.9; } // duran uçak sürünmesin
  const nx = cgx + s.vx * dt, ny = cgy + s.vy * dt, nz = cgz + s.vz * dt;
  spin(s, s.wx, s.wy, s.wz, dt); basis(s, B);
  s.x = nx - B[3] * P.hcg; s.y = ny - B[4] * P.hcg; s.z = nz - B[5] * P.hcg;
}

/** Uçuş kumanda yasaları: çubuk -> yüzey sapması (de, da, dr ; -1..1). */
function laws(s, c, P, a, dt) {
  const act = 7 * dt, V = Math.max(a.V, 1);
  const n0 = a.uy, aoaOf = (n) => (n * a.W / Math.max(a.qS, 1) / a.comp - P.cl0 - P.flapCl * s.flap) / P.cla;
  let de, da, dr;
  if (a.ground) {
    // Yerde: elevatör doğrudan; assist kuyruk vurmasını önler
    de = c.n != null ? sat((c.n - 1) * 1.2) : c.pitch;
    if (c.assist && de > 0) { const pitch = Math.asin(clamp(-a.by, -1, 1)); de *= clamp((0.2 - pitch) * 9 - s.wx * 2.2, -0.6, 1); }
    s.trim = 0; da = c.rollRate != null ? 0 : c.roll; dr = c.yaw;
  } else {
    if (c.assist) {
      // Yük faktörü kumandası + hücum açısı/G sınırlayıcı (dinamik ters çözüm)
      const want = c.n != null ? c.n : c.pitch >= 0 ? n0 + (P.gmax - n0) * c.pitch : n0 + (n0 - P.gmin) * c.pitch;
      const n = clamp(want, P.gmin, P.gmax), lim = a.as * 0.88;
      const al = clamp(aoaOf(n), -lim * 0.6, lim), nr = clamp(al, aoaOf(P.gmin), aoaOf(P.gmax));
      const path = G0 / V * (clamp(n, -20, 20) - n0) * (Math.abs(al) >= lim * 0.999 ? 0.6 : 1);
      const w = clamp(4.2 * (nr - s.alpha), -1.3, 1.3) + path;
      de = (P.cma * Math.sin(s.alpha) + (a.cx * s.wx + P.I[0] * 6.5 * (w - s.wx)) / Math.max(a.dyn, 1)) / P.cmd;
    } else {
      // Doğrudan: çubuk elevatöre gider; oto-trim çubuk boştayken uçuş yolunu korur
      const err = clamp(aoaOf(clamp(n0, -1, 1)), -a.as * 0.7, a.as * 0.7) - s.alpha;
      if (Math.abs(c.pitch) < 0.05) s.trim = clamp(s.trim + err * dt * 2.2, -0.7, 0.8);
      const ff = P.cma / P.cmd * clamp(aoaOf(clamp(n0, -1, 1)), -a.as * 0.7, a.as * 0.7);
      de = ff + s.trim + c.pitch * 1.05 - s.wx * 0.12;
      const hi = P.cma / P.cmd * aoaOf(P.ghard), lo = P.cma / P.cmd * aoaOf(-P.ghard * 0.45); // menteşe momenti sınırı
      if (a.q > 4000) de = clamp(de, Math.min(lo, 0) - 0.1, Math.max(hi, 0) + 0.1);
    }
    const full = P.cld / P.clp * 2 * V / P.b, pr = -s.wz; // tam kanatçıkta kararlı dönüş hızı
    if (c.rollRate != null || c.assist) { const p = c.rollRate != null ? clamp(c.rollRate, -P.pmax, P.pmax) : c.roll * Math.min(P.pmax, full); da = p / Math.max(full, 0.2) + (p - pr) * 0.55; }
    else da = c.roll * Math.min(1, P.pmax / Math.max(full, 0.1));
    dr = c.yaw * Math.min(1, 9000 / Math.max(a.q, 1));
    if (c.coord) { // yan kaymayı sıfırla ve sapma salınımını (dutch roll) söndür
      const bd = (s.pb == null ? 0 : (s.beta - s.pb) / dt); s.bd = lag(s.bd || 0, bd, 0.03, dt); s.pb = s.beta;
      dr += clamp((s.beta - c.yaw * 0.05) * 2.4 + s.bd * 0.85, -0.8, 0.8);
    } else s.pb = null;
  }
  s.de = approach(s.de, sat(de), act); s.da = approach(s.da, sat(da), act); s.dr = approach(s.dr, sat(dr), act);
}

const F = new Float64Array(9);
/**
 * Fareyle uçuş otopilotu: burnu dünya yönüne (dx,dy,dz birim) çevirir; kaldırma vektörünü gereken ivmeye yatırır.
 * c.n (yük faktörü), c.rollRate ve c.yaw alanlarını yazar.
 */
export function flyToward(s, dx, dy, dz, c) {
  const P = PLANES[s.type]; basis(s, F); const V = Math.max(Math.hypot(s.vx, s.vy, s.vz), 1);
  const x = dx * F[0] + dy * F[1] + dz * F[2], y = dx * F[3] + dy * F[4] + dz * F[5], z = -(dx * F[6] + dy * F[7] + dz * F[8]);
  const ang = Math.atan2(Math.hypot(x, y), z), sl = Math.hypot(x, y) || 1;
  if (s.ground) { // yerde burun tekeriyle yönelt; hedef yukarıdaysa burun kaldır
    const e = Math.atan2(dx * F[0] + dz * F[2], -(dx * F[6] + dz * F[8])); c.yaw = clamp(e * 2.2, -1, 1);
    c.n = 1 + (V > planeStallSpeed(s.type, s.flap) * 0.98 ? clamp((dy + F[7]) * 7 + 0.15, 0, 1) : 0); c.rollRate = 0; return ang;
  }
  // Yanal kazanç düşük (yatış gecikmesi), dikey kazanç yüksek; büyük hatada azami G
  const px = (x / sl * ang - s.beta) * (P.klat + 3.2 * ang), py = (y / sl * ang - s.wx * 0.3) * (1.4 + 3 * ang), pw = Math.hypot(px, py) || 1e-6;
  const acc = V * Math.min(1, P.gmax * G0 / V * 1.05 / pw); // istenen yön değiştirme ivmesi
  const ex = px * acc, ey = py * acc, gx = F[1] * G0, gy = F[4] * G0; // gövdede: hata ve yerçekimi karşılığı
  const Lx = ex + gx, Ly = ey + gy;
  // Hedef biraz aşağıdaysa ters dönmek yerine it
  const push = Ly < 0 && Ly > -2.2 * G0 && Math.abs(ex) < Math.abs(ey) * 0.7 && ang < 0.5;
  const phi = push ? Math.atan2(gx, gy) : Math.atan2(Lx, Ly);
  const mag = Math.hypot(Lx, Ly), near = Math.min(1, mag / (0.35 * G0)); // dik uçuşta kararsız yatış isteme
  c.rollRate = clamp(phi * 3.4, -P.pmax, P.pmax) * near;
  const cosp = Math.cos(phi); c.n = clamp((push ? Ly : mag * Math.max(cosp, -0.2)) / G0, P.gmin, P.gmax);
  if (!push && Math.abs(phi) > 1.2) c.n = Math.min(c.n, F[4] + 1.5); // önce yat, sonra çek
  c.yaw = ang < 0.35 ? clamp(x * 2, -0.4, 0.4) * (1 - ang / 0.35) : 0;
  return ang;
}
