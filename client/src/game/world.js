// İstemcinin çarpışma dünyası: arazi yüksekliği, bina/siper kutuları, ışın sınaması. Sunucuyla aynı veriden üretilir.
import { FRONT_RADIUS, LAND_Y } from '../../../shared/config.js';
import { FRONT_BOXES, frontHeight, heightAt as rawHeight, slotAt, buildingBoxes, buildingPose, inTerritory } from '../../../shared/terrain.js';
import { segBox } from '../../../shared/geom.js';

const FR = FRONT_RADIUS * 1.35, FR2 = FR * FR, ST = 2, N = Math.ceil(FR * 2 / ST) + 2, FC = 32, FN = Math.ceil(FR * 2 / FC);
let tab = null; // cephe yüksekliği tablosu (fbm her çağrıda pahalı); sunucudaki tabloyla aynı
function frontY(x, z) {
  if (!tab) { tab = new Float32Array(N * N); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) tab[j * N + i] = frontHeight(i * ST - FR, j * ST - FR); }
  const u = (x + FR) / ST, v = (z + FR) / ST, i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * N + i;
  return (tab[k] * (1 - a) + tab[k + 1] * a) * (1 - b) + (tab[k + N] * (1 - a) + tab[k + N + 1] * a) * b;
}
const fgrid = Array.from({ length: FN * FN }, () => []);
for (const b of FRONT_BOXES) { const m = Math.hypot(b.hx, b.hz) + 6; for (let j = Math.floor((b.z - m + FR) / FC); j <= Math.floor((b.z + m + FR) / FC); j++) for (let i = Math.floor((b.x - m + FR) / FC); i <= Math.floor((b.x + m + FR) / FC); i++) if (i >= 0 && j >= 0 && i < FN && j < FN) fgrid[j * FN + i].push(b); }

export function createCollision(store) {
  const cache = new Map(), out = []; let bySlot = store.bySlot;
  store.on('nation', (n) => cache.delete(n.id)); store.on('hello', () => cache.clear());
  const EMPTY = { boxes: [], pads: [] };
  function info(n) {
    let c = cache.get(n.id); if (c) return c; if (!n.cells || !n.buildings) return EMPTY;
    c = { boxes: [], pads: [] }; for (const b of n.buildings) { for (const o of buildingBoxes(n, b)) { o.b = b; o.n = n; o.r = Math.hypot(o.hx, o.hz); c.boxes.push(o); } if (b.type === 'helipad') { const p = buildingPose(n, b); c.pads.push(p); } }
    cache.set(n.id, c); return c;
  }
  const isFront = (x, z) => x * x + z * z < FR2;
  const nationNear = (x, z) => { const s = slotAt(x, z); return s < 0 ? null : bySlot(s) || null; };
  const terrain = (x, z) => (isFront(x, z) ? frontY(x, z) : rawHeight(x, z, bySlot));
  const w = {
    info, isFront, nationNear, terrain,
    /** Zemin: arazi + helikopter pisti platformu */
    heightAt(x, z) {
      if (isFront(x, z)) return frontY(x, z); const n = nationNear(x, z); if (!n || !n.cells) return -14; const h = rawHeight(x, z, bySlot);
      for (const p of info(n).pads) { const d = Math.max(Math.abs(x - p.x), Math.abs(z - p.z)); if (d < 20) return Math.max(h, LAND_Y + Math.min(1, (20 - d) * 1.2)); }
      return h;
    },
    /** (x,z) çevresinde r içindeki kutular (geçici dizi; saklama) */
    boxes(x, z, r = 3) {
      if (isFront(x, z)) { if (r <= 6) return fgrid[Math.floor((z + FR) / FC) * FN + Math.floor((x + FR) / FC)] || out; out.length = 0; for (const b of FRONT_BOXES) if (Math.abs(b.x - x) < r + 7 && Math.abs(b.z - z) < r + 7) out.push(b); return out; }
      const n = nationNear(x, z); out.length = 0; if (!n) return out; for (const b of info(n).boxes) if (Math.abs(b.x - x) < r + b.r && Math.abs(b.z - z) < r + b.r) out.push(b); return out;
    },
    /** Işın: {t (m), kind:'sand'|'water'|'building'|'prop'|null, box}. water=false ise deniz yüzeyi yok sayılır. */
    ray(o, d, max, water = true, res = {}) {
      res.t = max; res.kind = null; res.box = null; let t = 0;
      for (let i = 0; i < 160 && t < max; i++) {
        const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t; if (d.y >= 0 && y > 60) break;
        const g = terrain(x, z), wet = water && g < 0, h = y - (wet ? 0 : g); if (h <= 0.02) { res.t = Math.max(0, t + Math.min(0, h)); res.kind = wet ? 'water' : 'sand'; break; }
        t += Math.max(0.25 + t * 0.0025, d.y < -0.001 && y > 60 ? (y - 55) / -d.y : h * 0.7);
      }
      const ex = o.x + d.x * res.t, ey = o.y + d.y * res.t, ez = o.z + d.z * res.t, L = res.t; let best = 1;
      const test = (b, kind) => { const r = (b.r || 8) + 1, wx = b.x - o.x, wz = b.z - o.z, l2 = d.x * d.x + d.z * d.z, k = l2 > 1e-9 ? Math.max(0, Math.min(L, (wx * d.x + wz * d.z) / l2)) : 0; if ((wx - d.x * k) ** 2 + (wz - d.z * k) ** 2 > r * r) return; const q = segBox(o.x, o.y, o.z, ex, ey, ez, b); if (q >= 0 && q < best) { best = q; res.kind = kind; res.box = b; } };
      if (Math.min(o.x * o.x + o.z * o.z, ex * ex + ez * ez) < (FR + L) ** 2) for (const b of FRONT_BOXES) test(b, 'prop');
      for (const n of store.nations.values()) { if (!n.cells) continue; const wx = n.x - o.x, wz = n.z - o.z, l2 = d.x * d.x + d.z * d.z, k = l2 > 1e-9 ? Math.max(0, Math.min(L, (wx * d.x + wz * d.z) / l2)) : 0; if ((wx - d.x * k) ** 2 + (wz - d.z * k) ** 2 < 480 * 480) for (const b of info(n).boxes) test(b, 'building'); }
      res.t = L * best; return res;
    },
    territoryOf(x, z) { const n = nationNear(x, z); return n && inTerritory(n, x, z) ? n : null; },
  };
  return w;
}
