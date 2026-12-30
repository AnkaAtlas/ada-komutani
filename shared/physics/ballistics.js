// Atış çözümleri: önleme noktası ve yükseliş; bomba düşüş noktası.
import { G0 } from './body.js';

/**
 * o'dan speed (m/s, namluya göre) ile atılan merminin vc taşıyıcı hızıyla birlikte vt hızlı p hedefini vuracağı birim yön.
 * out: {d:[..], t, hit:[..]} ; erişilemezse t = Infinity
 */
export function solveAim(o, p, vt, vc, speed, gravity, out = {}) {
  const g = G0 * gravity; let t = Math.hypot(p[0] - o[0], p[1] - o[1], p[2] - o[2]) / speed, x = 0, y = 0, z = 0;
  for (let i = 0; i < 8; i++) { x = p[0] - o[0] + (vt[0] - vc[0]) * t; y = p[1] - o[1] + (vt[1] - vc[1]) * t + 0.5 * g * t * t; z = p[2] - o[2] + (vt[2] - vc[2]) * t; t = Math.hypot(x, y, z) / speed; if (t > 30) { t = Infinity; break; } }
  const l = Math.hypot(x, y, z) || 1; out.d = [x / l, y / l, z / l]; out.t = t; const k = Number.isFinite(t) ? t : 0; out.hit = [p[0] + vt[0] * k, p[1] + vt[1] * k, p[2] + vt[2] * k]; return out;
}
/** Güdümsüz cismin yere/suya değeceği nokta: [x,y,z] | null */
export function impactPoint(o, v, gravity, heightAt, maxT = 60, dt = 0.05) {
  let [x, y, z] = o, vy = v[1]; const g = G0 * gravity;
  for (let t = 0; t < maxT; t += dt) { const px = x, py = y, pz = z; x += v[0] * dt; y += vy * dt - 0.5 * g * dt * dt; z += v[2] * dt; vy -= g * dt; const h = Math.max(0, heightAt(x, z)); if (y <= h) { const a = Math.max(0, Math.min(1, (py - h) / Math.max(1e-6, py - y))); return [px + (x - px) * a, h, pz + (z - pz) * a]; } }
  return null;
}
