// Küçük, tahsissiz matematik yardımcıları (three.js'e bağlı değil: sunucuda da çalışır).
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
export const wrapPi = (a) => { a = (a + Math.PI) % (2 * Math.PI); return a < 0 ? a + Math.PI : a - Math.PI; };

/** Yaw (Y ekseni) -> ileri yön. Yaw 0 = -Z. */
export const yawDir = (yaw) => [-Math.sin(yaw), 0, -Math.cos(yaw)];
/** (dx,dz) yönüne bakan yaw. */
export const yawTo = (dx, dz) => Math.atan2(-dx, -dz);
export const quatFromYaw = (yaw) => [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)];
/** v vektörünü q kuaterniyonu ile döndürür. */
export function rotateByQuat(q, v) {
  const [x, y, z, w] = q; const [a, b, c] = v;
  const tx = 2 * (y * c - z * b), ty = 2 * (z * a - x * c), tz = 2 * (x * b - y * a);
  return [a + w * tx + y * tz - z * ty, b + w * ty + z * tx - x * tz, c + w * tz + x * ty - y * tx];
}
export const quatYaw = (q) => { const f = rotateByQuat(q, [0, 0, -1]); return yawTo(f[0], f[2]); };

/** Belirlenimci 2B hash -> [0,1) */
export function hash2(x, y, seed = 0) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(seed | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function valueNoise(x, y, seed = 0) {
  const xi = Math.floor(x), yi = Math.floor(y), u = smooth(x - xi), v = smooth(y - yi);
  return lerp(lerp(hash2(xi, yi, seed), hash2(xi + 1, yi, seed), u), lerp(hash2(xi, yi + 1, seed), hash2(xi + 1, yi + 1, seed), u), v);
}
export function fbm(x, y, seed = 0, oct = 4) {
  let a = 0.5, f = 1, s = 0, n = 0;
  for (let i = 0; i < oct; i++) { s += a * valueNoise(x * f, y * f, seed + i * 17); n += a; a *= 0.5; f *= 2.03; }
  return s / n;
}
export function mulberry32(a) {
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/**
 * Doğru parçası ile yaw'lı kutu kesişimi. Kutu: {x,y,z,yaw,hx,hy,hz} (merkez + yarı boyutlar).
 * @returns {number} giriş parametresi t (0..1) ya da -1. Başlangıç içerideyse 0.
 */
export function segBox(ox, oy, oz, ex, ey, ez, b) {
  const c = Math.cos(b.yaw || 0), s = Math.sin(b.yaw || 0);
  const wx = ox - b.x, wz = oz - b.z, dx0 = ex - ox, dz0 = ez - oz;
  // dünya -> yerel: yaw'ın tersi
  const px = c * wx - s * wz, pz = s * wx + c * wz, py = oy - b.y;
  const dx = c * dx0 - s * dz0, dz = s * dx0 + c * dz0, dy = ey - oy;
  let t0 = 0, t1 = 1;
  for (const [p, d, h] of [[px, dx, b.hx], [py, dy, b.hy], [pz, dz, b.hz]]) {
    if (Math.abs(d) < 1e-9) { if (Math.abs(p) > h) return -1; continue; }
    let a = (-h - p) / d, e = (h - p) / d; if (a > e) { const q = a; a = e; e = q; }
    if (a > t0) t0 = a; if (e < t1) t1 = e; if (t0 > t1) return -1;
  }
  return t0;
}
/** Doğru parçası ile küre kesişimi; t ya da -1. */
export function segSphere(ox, oy, oz, ex, ey, ez, cx, cy, cz, r) {
  const dx = ex - ox, dy = ey - oy, dz = ez - oz, fx = ox - cx, fy = oy - cy, fz = oz - cz;
  const a = dx * dx + dy * dy + dz * dz, b = 2 * (fx * dx + fy * dy + fz * dz), c = fx * fx + fy * fy + fz * fz - r * r;
  if (c <= 0) return 0; if (a < 1e-12) return -1;
  const D = b * b - 4 * a * c; if (D < 0) return -1;
  const t = (-b - Math.sqrt(D)) / (2 * a); return t >= 0 && t <= 1 ? t : -1;
}
/** Dairenin (soldat/araç) yaw'lı kutudan itilmesi; [dx,dz] ya da null. */
export function pushOutCircle(x, z, r, b) {
  const c = Math.cos(b.yaw || 0), s = Math.sin(b.yaw || 0), wx = x - b.x, wz = z - b.z;
  const lx = c * wx - s * wz, lz = s * wx + c * wz;
  const qx = clamp(lx, -b.hx, b.hx), qz = clamp(lz, -b.hz, b.hz); let nx = lx - qx, nz = lz - qz;
  const d2 = nx * nx + nz * nz; if (d2 >= r * r) return null;
  let ox, oz;
  if (d2 > 1e-9) { const d = Math.sqrt(d2), k = (r - d) / d; ox = nx * k; oz = nz * k; }
  else { // merkez içeride: en yakın yüzden çık
    const ex = b.hx - Math.abs(lx), ez = b.hz - Math.abs(lz);
    if (ex < ez) { ox = (lx < 0 ? -1 : 1) * (ex + r); oz = 0; } else { ox = 0; oz = (lz < 0 ? -1 : 1) * (ez + r); }
  }
  return [c * ox + s * oz, -s * ox + c * oz];
}
