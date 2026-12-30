// Doku yükleme; dosya yoksa ya da bozuksa kod içi yedek üretir. Oyun eksik dosya yüzünden durmaz.
import * as THREE from 'three';
import { hash2, valueNoise } from '../../../shared/geom.js';
import { TIER } from './cheap.js';

export const missing = []; // eksik varlık adları; engine.load sonunda tek uyarı basar
const image = (url) => new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => { missing.push(url); res(null); }; i.src = url; });
const canvas = (w, h = w) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

/** Döşenebilir fbm (0..1), n x n Float32Array */
function tileNoise(n, cells, seed, oct = 4) {
  const o = new Float32Array(n * n); let amp = 0.5, sum = 0;
  for (let k = 0; k < oct; k++) {
    const c = cells << k;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const u = x / n * c, v = y / n * c, xi = Math.floor(u), yi = Math.floor(v); let fx = u - xi, fy = v - yi; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
      const h = (a, b) => hash2(a % c, b % c, seed + k * 31), a = h(xi, yi), b = h(xi + 1, yi), d = h(xi, yi + 1), e = h(xi + 1, yi + 1);
      o[y * n + x] += amp * (a + (b - a) * fx + (d - a) * fy + (a - b - d + e) * fx * fy);
    }
    sum += amp; amp *= 0.5;
  }
  for (let i = 0; i < o.length; i++) o[i] /= sum; return o;
}

const LAYERS = ['sand', 'grass', 'rock', 'concrete', 'asphalt'];
const BASE = { sand: [214, 190, 140, 30], grass: [82, 96, 46, 46], rock: [128, 118, 102, 60], concrete: [158, 156, 148, 26], asphalt: [62, 62, 64, 22] };

function draw(ctx, img, n) { ctx.clearRect(0, 0, n, n); ctx.drawImage(img, 0, 0, n, n); return ctx.getImageData(0, 0, n, n).data; }

export async function loadTextures(size, aniso, onStep) {
  const n = size, ctx = canvas(n).getContext('2d', { willReadFrequently: true }), col = new Uint8Array(n * n * 4 * LAYERS.length), lite = TIER.potato, nrm = lite ? null : new Uint8Array(n * n * 4 * LAYERS.length), avg = [];
  const files = await Promise.all(LAYERS.flatMap((l) => ['color', 'normal', 'rough'].map((k) => (lite && k !== 'color' ? null : image(`/textures/${l}_${k}.jpg`)))));
  for (let l = 0; l < LAYERS.length; l++) {
    const [ci, ni, ri] = files.slice(l * 3, l * 3 + 3), off = l * n * n * 4, [r, g, b, amp] = BASE[LAYERS[l]];
    const nz = !ci || (!ni && !lite) ? tileNoise(n, 16, 40 + l, 5) : null;
    if (ci) col.set(draw(ctx, ci, n), off);
    else for (let i = 0; i < n * n; i++) { const v = (nz[i] - 0.5) * 2 * amp; col[off + i * 4] = r + v; col[off + i * 4 + 1] = g + v; col[off + i * 4 + 2] = b + v; }
    { let R = 0, Gr = 0, B = 0; const L = (v) => (v / 255) ** 2.2; for (let i = 0; i < n * n; i += 7) { const j = off + i * 4; R += L(col[j]); Gr += L(col[j + 1]); B += L(col[j + 2]); } const c = Math.ceil(n * n / 7); avg.push(new THREE.Vector3(R / c, Gr / c, B / c)); }
    if (lite) { onStep?.((l + 1) / LAYERS.length); continue; }
    if (ni) nrm.set(draw(ctx, ni, n), off);
    else for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const i = y * n + x, dx = nz[y * n + (x + 1) % n] - nz[i], dy = nz[((y + 1) % n) * n + x] - nz[i]; nrm[off + i * 4] = 128 - dx * 900; nrm[off + i * 4 + 1] = 128 + dy * 900; nrm[off + i * 4 + 2] = 255; }
    const rd = ri ? draw(ctx, ri, n) : null; for (let i = 0; i < n * n; i++) nrm[off + i * 4 + 3] = rd ? rd[i * 4] : 215;
    // renk alfa kanalı = parlaklık (yükseklik karışımı ve yakın ayrıntı için)
    for (let i = 0; i < n * n; i++) { const j = off + i * 4; col[j + 3] = (col[j] * 3 + col[j + 1] * 6 + col[j + 2]) / 10; }
    onStep?.((l + 1) / LAYERS.length); await new Promise((r2) => setTimeout(r2));
  }
  const arr = (data, srgb) => { const t = new THREE.DataArrayTexture(data, n, n, LAYERS.length); t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; t.needsUpdate = true; return t; };
  const color = arr(col, true), normal = lite ? null : arr(nrm, false);

  // Gürültü: R fbm (iri), G fbm (ince), B hücresel, A beyaz
  const N = 256, a = tileNoise(N, 4, 1, 6), b2 = tileNoise(N, 16, 2, 4), nd = new Uint8Array(N * N * 4);
  const pts = Array.from({ length: 64 }, (_, i) => [(i % 8 + hash2(i, 1)) * 32, ((i >> 3) + hash2(i, 2)) * 32]);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, gx = x >> 5, gy = y >> 5; let m = 1e9;
    for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) { const p = pts[((gy + j + 8) % 8) * 8 + (gx + k + 8) % 8]; let dx = Math.abs(p[0] - x), dy = Math.abs(p[1] - y); dx = Math.min(dx, N - dx); dy = Math.min(dy, N - dy); m = Math.min(m, dx * dx + dy * dy); }
    nd[i * 4] = Math.max(0, Math.min(255, (a[i] - 0.5) * 420 + 128)); nd[i * 4 + 1] = Math.max(0, Math.min(255, (b2[i] - 0.5) * 380 + 128)); nd[i * 4 + 2] = Math.min(255, Math.sqrt(m) * 8); nd[i * 4 + 3] = hash2(x, y, 9) * 255;
  }
  const noise = new THREE.DataTexture(nd, N, N); noise.wrapS = noise.wrapT = THREE.RepeatWrapping; noise.minFilter = THREE.LinearMipmapLinearFilter; noise.magFilter = THREE.LinearFilter; noise.generateMipmaps = true; noise.needsUpdate = true;

  const [wi, fi, smoke, flash, spark] = await Promise.all(['waternormals.jpg', 'foam.jpg', 'smoke.png', 'flash.png', 'spark.png'].map((f) => (lite && f === 'foam.jpg' ? null : image('/textures/' + f))));
  const tile = (src) => { const t = new THREE.Texture(src); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; t.needsUpdate = true; return t; };
  const gen = (m, fn) => { const c = canvas(m), x2 = c.getContext('2d'), d = x2.createImageData(m, m); fn(d.data, m); x2.putImageData(d, 0, 0); return c; };
  const water = tile(wi || gen(256, (d, m) => { const h = tileNoise(m, 6, 77, 4); for (let y = 0; y < m; y++) for (let x = 0; x < m; x++) { const i = y * m + x, k = i * 4; d[k] = 128 - (h[y * m + (x + 1) % m] - h[i]) * 1800; d[k + 1] = 128 - (h[((y + 1) % m) * m + x] - h[i]) * 1800; d[k + 2] = 235; d[k + 3] = 255; } }));
  const foam = lite ? null : tile(fi || gen(256, (d, m) => { for (let i = 0; i < m * m; i++) { const v = Math.pow(1 - Math.abs(a[(i * 3) % a.length] - 0.5) * 2, 3) * (0.4 + b2[i]) * 220; d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v; d[i * 4 + 3] = 255; } }));
  return { color, normal, avg, noise, water, foam, atlas: atlas(smoke, flash, spark) };
}

// Parçacık atlası 4x2, hücre 256: 0 duman, 1 alev parlaması, 2 kıvılcım, 3 halka, 4 su serpintisi, 5 yumuşak nokta, 6 moloz, 7 köpük
export const SPR = { smoke: 0, flash: 1, spark: 2, ring: 3, splash: 4, dot: 5, chunk: 6, foam: 7 };
function atlas(smoke, flash, spark) {
  const S = 256, c = canvas(S * 4, S * 2), x = c.getContext('2d');
  const at = (i, fn) => { x.save(); x.translate((i % 4) * S, (i >> 2) * S); x.beginPath(); x.rect(2, 2, S - 4, S - 4); x.clip(); fn(); x.restore(); };
  const glow = (cx, cy, r, stops) => { const g = x.createRadialGradient(cx, cy, 0, cx, cy, r); for (const [k, a] of stops) g.addColorStop(k, `rgba(255,255,255,${a})`); x.fillStyle = g; x.fillRect(cx - r, cy - r, r * 2, r * 2); };
  const H = S / 2;
  at(0, () => { if (smoke) x.drawImage(smoke, 0, 0, S, S); else for (let i = 0; i < 60; i++) { const a = hash2(i, 1) * 6.28, d = Math.sqrt(hash2(i, 2)) * 66; glow(H + Math.cos(a) * d, H + Math.sin(a) * d, 24 + hash2(i, 3) * 34, [[0, 0.3], [1, 0]]); } });
  at(1, () => { if (flash) x.drawImage(flash, 0, 0, S, S); else { glow(H, H, H, [[0, 1], [0.25, 0.7], [1, 0]]); } });
  at(2, () => { if (spark) x.drawImage(spark, 0, 0, S, S); else glow(H, H, H * 0.8, [[0, 1], [0.2, 0.8], [1, 0]]); });
  at(3, () => { glow(H, H, H - 4, [[0, 0], [0.68, 0], [0.86, 0.85], [0.93, 0.5], [1, 0]]); });
  at(4, () => { for (let i = 0; i < 260; i++) { const a = hash2(i, 5) * 6.28, d = Math.pow(hash2(i, 6), 0.7) * 104; glow(H + Math.cos(a) * d, H + Math.sin(a) * d, 3 + hash2(i, 7) * 14 * (1 - d / 130), [[0, 0.75], [0.5, 0.4], [1, 0]]); } });
  at(5, () => glow(H, H, H - 6, [[0, 1], [0.35, 0.55], [0.7, 0.13], [1, 0]]));
  at(6, () => { x.fillStyle = '#fff'; x.beginPath(); x.moveTo(60, 96); x.lineTo(128, 52); x.lineTo(204, 98); x.lineTo(186, 184); x.lineTo(94, 200); x.fill(); });
  at(7, () => { const d = x.createImageData(S, S); for (let y = 0; y < S; y++) for (let u = 0; u < S; u++) { const r = Math.hypot(u - H, y - H) / H, v = Math.abs(valueNoise(u / 17, y / 17, 3) - 0.5) + Math.abs(valueNoise(u / 8, y / 8, 4) - 0.5) * 0.6, i = (y * S + u) * 4; d.data[i] = d.data[i + 1] = d.data[i + 2] = 255; d.data[i + 3] = Math.max(0, 1 - r) * Math.max(0, 1 - v * 2.4) * 400; } x.putImageData(d, 3 * S, S); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.flipY = false; t.premultiplyAlpha = false; return t;
}
