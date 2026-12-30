// Giriş ekranı sahnesi: açılı deniz haritası üstünde, denizi kumla doldurularak büyüyen bir ada (oyunun özü).
import { mulberry32, hash2 } from '../../../shared/geom.js';
import { drawEmblem, FONT, SEA_FONT } from './mapdraw.js';
import { inkOn } from './dom.js';

const N = 20, C = N / 2;
const NB = [[1, 0], [-1, 0], [0, 1], [0, -1]];
// tür: [x, z, genişlik, derinlik, yükseklik, çatı, yan] ; at: kaç kareden sonra kurulur
const BLOCKS = [
  { x: 9, z: 9, w: 2, d: 2, h: 0.95, top: '#5d7f83', side: '#2c5058', at: 0, kind: 'hq' },
  { x: 12, z: 9, w: 1, d: 1, h: 0.2, top: '#6d7b74', side: '#3b4a48', at: 38, kind: 'oil' },
  { x: 7, z: 11, w: 2, d: 2, h: 0.62, top: '#8b8f7a', side: '#4e5a50', at: 44, kind: 'factory' },
  { x: 11, z: 12, w: 1, d: 1, h: 0.45, top: '#7f8c86', side: '#42514f', at: 50, kind: 'radar' },
  { x: 7, z: 8, w: 1, d: 2, h: 0.4, top: '#8b8f7a', side: '#4e5a50', at: 56, kind: 'box' },
  { x: 13, z: 11, w: 1, d: 1, h: 0.2, top: '#6d7b74', side: '#3b4a48', at: 64, kind: 'oil' },
];

export function createScene(cv) {
  const ctx = cv.getContext('2d'), rnd = mulberry32(77), cells = new Uint8Array(N * N), fresh = [];
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const at = (x, z) => x >= 0 && z >= 0 && x < N && z < N && cells[z * N + x];
  const st = { name: '', color: '#2f6fde', emblem: 0, focus: 0.5 };
  let count = 0, t = 0, last = 0, raf = 0, next = 2.4, edge, fill, inner, jet = -4;
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) { const dx = x + 0.5 - C, dz = z + 0.5 - C, a = Math.atan2(dz, dx); if (Math.hypot(dx, dz) < 3.3 + 0.5 * Math.sin(a * 2 + 1) + 0.4 * Math.sin(a * 3 + 2)) { cells[z * N + x] = 1; count++; } }
  const rebuild = () => {
    edge = new Path2D(); fill = new Path2D(); inner = new Path2D();
    for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
      if (!at(x, z)) continue; fill.rect(x, z, 1.02, 1.02);
      if (!at(x, z - 1)) { edge.moveTo(x, z); edge.lineTo(x + 1, z); } if (!at(x, z + 1)) { edge.moveTo(x, z + 1); edge.lineTo(x + 1, z + 1); }
      if (!at(x - 1, z)) { edge.moveTo(x, z); edge.lineTo(x, z + 1); } if (!at(x + 1, z)) { edge.moveTo(x + 1, z); edge.lineTo(x + 1, z + 1); }
      if (NB.every(([a, b]) => at(x + a, z + b)) && at(x + 1, z + 1) && at(x - 1, z - 1)) { inner.moveTo(x + 0.5, z + 0.5); inner.arc(x + 0.5, z + 0.5, 0.86, 0, 7); }
    }
  };
  const grow = () => {
    let best = null, bs = 1e9;
    for (let z = 2; z < N - 2; z++) for (let x = 2; x < N - 2; x++) { if (at(x, z) || !NB.some(([a, b]) => at(x + a, z + b))) continue; const s = Math.hypot(x + 0.5 - C, (z + 0.5 - C) * 1.15) - 0.7 * NB.filter(([a, b]) => at(x + a, z + b)).length + rnd() * 1.6; if (s < bs) { bs = s; best = [x, z]; } }
    if (best) { cells[best[1] * N + best[0]] = 1; count++; fresh.push({ x: best[0], z: best[1], t }); rebuild(); }
  };
  rebuild(); if (still.matches) for (let i = 0; i < 34; i++) grow();

  function draw() {
    const w = cv.clientWidth, h = cv.clientHeight, d = Math.min(1.75, devicePixelRatio || 1);
    if (cv.width !== Math.round(w * d) || cv.height !== Math.round(h * d)) { cv.width = Math.round(w * d); cv.height = Math.round(h * d); }
    if (!w) return;
    const S = Math.min(w / 21, h / 13.5) * 1.04, A = S * 0.866, B = S * 0.5, ox = w * st.focus, oy = h * 0.5;
    const X = (x, z) => ox + (x - z) * A, Y = (x, z, y = 0) => oy + (x + z - N) * B - y * S;
    const iso = (y = 0) => ctx.setTransform(A * d, B * d, -A * d, B * d, ox * d, (oy - N * B - y * S) * d), flat = () => ctx.setTransform(d, 0, 0, d, 0, 0);
    flat(); const g = ctx.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#1c5a68'); g.addColorStop(1, '#0c3441'); ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    // derinlik bantları ve eş derinlik çizgileri
    iso(); ctx.lineJoin = ctx.lineCap = 'round';
    for (const [lw, c] of [[11.5, '#175160'], [8.4, '#1b5c6b'], [5.4, '#226d7b'], [2.9, '#34868f'], [1.3, '#5fa9a8']]) { const k = lw + 0.12 * Math.sin(t * 0.5 + lw); ctx.strokeStyle = 'rgba(190,225,220,.22)'; ctx.lineWidth = k + 0.07; ctx.stroke(edge); ctx.strokeStyle = c; ctx.lineWidth = k; ctx.stroke(edge); }
    ctx.strokeStyle = 'rgba(235,248,240,.55)'; ctx.lineWidth = 0.34 + 0.1 * Math.sin(t * 1.3); ctx.stroke(edge);
    // dalga çizgileri
    ctx.lineWidth = 0.035; ctx.strokeStyle = 'rgba(214,238,233,.33)'; ctx.beginPath();
    for (let i = 0; i < 170; i++) { const x = hash2(i, 1) * 46 - 13 + ((t * 0.16 + hash2(i, 5)) % 1), z = hash2(i, 2) * 46 - 13, l = (0.35 + hash2(i, 3) * 0.7) * Math.sin(((t * 0.13 + hash2(i, 4)) % 1) * Math.PI); if (x > 0 && z > 0 && x < N && z < N && at(Math.floor(x), Math.floor(z))) continue; ctx.moveTo(x, z); ctx.quadraticCurveTo(x + l / 2, z - 0.12, x + l, z); }
    ctx.stroke();
    flat(); ctx.fillStyle = 'rgba(214,238,233,.55)'; ctx.font = `italic ${S * 0.42}px ${SEA_FONT}`; ctx.textAlign = 'center';
    ctx.save(); ctx.translate(X(C + 8, C - 4.6), Y(C + 8, C - 4.6)); ctx.rotate(-0.12); ctx.fillText('Cephe Suları', 0, 0); ctx.restore();
    ctx.font = `${S * 0.27}px ${FONT}`; ctx.fillStyle = 'rgba(214,238,233,.42)';
    for (let i = 0; i < 26; i++) { const x = hash2(i, 11) * 34 - 7, z = hash2(i, 12) * 34 - 7, r = Math.hypot(x - C, z - C); if (r > 6.5) ctx.fillText(String(Math.round(r * 3.1 - 8)), X(x, z), Y(x, z)); } // iskandiller
    // ada: kumdan yükselti
    for (let k = 0; k <= 5; k++) { iso(k * 0.05); ctx.fillStyle = k < 5 ? ['#8d7444', '#a08450', '#b0925a', '#bd9e63', '#c9a96c'][k] : '#e6cd92'; ctx.fill(fill); }
    ctx.fillStyle = '#93a06a'; ctx.fill(inner); ctx.strokeStyle = 'rgba(90,74,36,.16)'; ctx.lineWidth = 0.03; ctx.beginPath(); for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) if (at(x, z)) { if (at(x + 1, z)) { ctx.moveTo(x + 1, z); ctx.lineTo(x + 1, z + 1); } if (at(x, z + 1)) { ctx.moveTo(x, z + 1); ctx.lineTo(x + 1, z + 1); } } ctx.stroke();
    // yeni dökülen kareler
    for (let i = fresh.length - 1; i >= 0; i--) { const f = fresh[i], a = (t - f.t) / 1.7; if (a > 1) { fresh.splice(i, 1); continue; } iso(0.25); ctx.fillStyle = `rgba(255,244,210,${(1 - a) * 0.95})`; ctx.fillRect(f.x, f.z, 1, 1); iso(0); ctx.strokeStyle = `rgba(240,252,246,${(1 - a) * 0.7})`; ctx.lineWidth = 0.07; ctx.strokeRect(f.x - a * 0.9, f.z - a * 0.9, 1 + a * 1.8, 1 + a * 1.8); flat(); ctx.fillStyle = `rgba(236,212,154,${1 - a})`; for (let k = 0; k < 9; k++) { const u = hash2(k, i, 3), y = 1.5 * (1 - Math.min(1, a * 2 + u * 0.4)); ctx.fillRect(X(f.x + u, f.z + hash2(k, i, 9)), Y(f.x + u, f.z + 0.5, 0.25 + y), S * 0.07, S * 0.07); } }
    // iskele
    if (count > 70) { box(14 + shoreX(9), 9.4, 1.7, 0.3, 0.2, '#8a7a5e', '#5b4f3b'); }
    for (const b of BLOCKS.filter((q) => count >= q.at).sort((p, q) => p.x + p.z + p.w - q.x - q.z - q.w)) building(b);
    ship(t * 0.05, 9.2, 1.9, 0.42, '#8fa3a5', '#4e6468'); ship(-t * 0.11 + 2.6, 7.4, 0.8, 0.26, '#aab7b0', '#566a68'); ship(t * 0.075 + 4, 11.6, 1.2, 0.34, '#8fa3a5', '#4e6468');
    // jet
    if (jet > -3 && jet < 26) { const x = jet, z = 16.5 - jet * 0.34, y = 4.2; ctx.fillStyle = 'rgba(5,28,36,.28)'; jetShape(X(x + 1.4, z + 1.4), Y(x + 1.4, z + 1.4), S * 0.55); ctx.strokeStyle = 'rgba(240,250,248,.4)'; ctx.lineWidth = S * 0.05; ctx.beginPath(); ctx.moveTo(X(x - 5, z + 1.7), Y(x - 5, z + 1.7, y)); ctx.lineTo(X(x, z), Y(x, z, y)); ctx.stroke(); ctx.fillStyle = '#e9efe9'; jetShape(X(x, z), Y(x, z, y), S * 0.62); }

    function shoreX(z) { let x = 0; while (x < 5 && at(14 + x, z)) x++; return x; }
    function box(x, z, bw, bd, bh, top, side) {
      const y = 0.25, q = (p, c) => { ctx.fillStyle = c; ctx.beginPath(); p.forEach(([a, b, k], i) => (i ? ctx.lineTo(X(a, b), Y(a, b, k)) : ctx.moveTo(X(a, b), Y(a, b, k)))); ctx.closePath(); ctx.fill(); };
      flat(); q([[x + 0.25, z + bd, y], [x + bw + 0.3, z + bd + 0.35, y], [x + bw + 0.35, z + 0.3, y], [x + bw, z, y]], 'rgba(40,34,14,.28)');
      q([[x, z + bd, y], [x + bw, z + bd, y], [x + bw, z + bd, y + bh], [x, z + bd, y + bh]], side); q([[x + bw, z, y], [x + bw, z + bd, y], [x + bw, z + bd, y + bh], [x + bw, z, y + bh]], shade(side));
      q([[x, z, y + bh], [x + bw, z, y + bh], [x + bw, z + bd, y + bh], [x, z + bd, y + bh]], top);
    }
    function building(b) {
      const p = 0.14, x = b.x + p, z = b.z + p, bw = b.w - 2 * p, bd = b.d - 2 * p; box(x, z, bw, bd, b.h, b.top, b.side); const cx = b.x + b.w / 2, cz = b.z + b.d / 2; ctx.lineCap = 'round';
      if (b.kind === 'hq') {
        box(x + 0.35, z + 0.3, 0.8, 0.8, b.h + 0.55, '#6f9296', '#345b63'); const px = X(cx - 0.2, cz - 0.2), py = Y(cx - 0.2, cz - 0.2, 0.25 + b.h + 0.5), H = S * 1.9;
        ctx.strokeStyle = '#eee6cf'; ctx.lineWidth = Math.max(1.5, S * 0.05); ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px, py - H); ctx.stroke();
        const fw = S * 1.75, fh = S * 1.08, wv = (u) => Math.sin(t * 3.2 - u * 4) * S * 0.09 * u; ctx.beginPath(); for (let i = 0; i <= 10; i++) ctx.lineTo(px + fw * i / 10, py - H + wv(i / 10)); for (let i = 10; i >= 0; i--) ctx.lineTo(px + fw * i / 10, py - H + fh + wv(i / 10)); ctx.closePath(); ctx.fillStyle = st.color; ctx.fill(); drawEmblem(ctx, st.emblem, px + fw / 2, py - H + fh / 2 + wv(0.5), fh * 0.74, inkOn(st.color));
        if (st.name) { ctx.font = `600 ${S * 0.5}px ${FONT}`; ctx.textAlign = 'left'; ctx.strokeStyle = 'rgba(8,36,46,.8)'; ctx.lineWidth = S * 0.12; ctx.lineJoin = 'round'; ctx.strokeText(st.name, px, py - H - S * 0.25); ctx.fillStyle = '#fff6dc'; ctx.fillText(st.name, px, py - H - S * 0.25); ctx.textAlign = 'center'; }
      } else if (b.kind === 'oil') {
        const a = Math.sin(t * 1.9 + b.x) * 0.24, px = X(cx, cz), py = Y(cx, cz, 0.45); ctx.strokeStyle = '#22393f'; ctx.lineWidth = S * 0.1; ctx.beginPath(); ctx.moveTo(px - S * 0.2, py); ctx.lineTo(px, py - S * 0.62); ctx.lineTo(px + S * 0.2, py); ctx.stroke(); ctx.strokeStyle = '#d9672b'; ctx.lineWidth = S * 0.13; ctx.beginPath(); ctx.moveTo(px - Math.cos(a) * S * 0.62, py - S * 0.62 - Math.sin(a) * S * 0.62); ctx.lineTo(px + Math.cos(a) * S * 0.55, py - S * 0.62 + Math.sin(a) * S * 0.55); ctx.stroke();
      } else if (b.kind === 'radar') {
        const px = X(cx, cz), py = Y(cx, cz, 0.7), a = Math.cos(t * 1.1); ctx.strokeStyle = '#dfe6dd'; ctx.lineWidth = S * 0.07; ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px, py - S * 0.4); ctx.stroke(); ctx.beginPath(); ctx.ellipse(px, py - S * 0.62, Math.max(S * 0.05, Math.abs(a) * S * 0.44), S * 0.3, 0, 0, 7); ctx.fillStyle = a > 0 ? '#e9efe6' : '#a9b7b2'; ctx.fill();
      } else if (b.kind === 'factory') for (let i = 0; i < 3; i++) box(x + 0.12 + i * 0.55, z + 0.12, 0.34, bd - 0.24, b.h + 0.16, '#a4a68d', '#5d695c');
    }
    function ship(a, r, len, wd, top, side) {
      const dir = 1, x = C + Math.cos(a) * r, z = C + Math.sin(a) * r * 0.92, sgn = a >= 0 ? 1 : -1, hx = -Math.sin(a) * dir * sgn, hz = Math.cos(a) * dir * sgn, P = (u, v, y = 0) => { const wx = x + hx * u - hz * v, wz = z + hz * u + hx * v; return [X(wx, wz), Y(wx, wz, y)]; }, poly = (pts, c) => { ctx.fillStyle = c; ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(...p) : ctx.moveTo(...p))); ctx.closePath(); ctx.fill(); };
      flat(); poly([P(len * 0.45, 0), P(-len * 2.6, len * 0.75), P(-len * 1.8, 0), P(-len * 2.6, -len * 0.75)], 'rgba(228,246,240,.2)'); poly([P(len * 0.2, wd), P(-len * 1.5, wd * 0.8), P(-len * 1.5, -wd * 0.8), P(len * 0.2, -wd)], 'rgba(228,246,240,.28)');
      const hull = (y) => [P(len, 0, y), P(len * 0.55, wd / 2, y), P(-len * 0.8, wd / 2, y), P(-len * 0.8, -wd / 2, y), P(len * 0.55, -wd / 2, y)]; for (let k = 0; k < 4; k++) poly(hull(k * 0.05), side); poly(hull(0.2), top);
      const sq = (u0, u1, v, y) => [P(u0, v, y), P(u1, v, y), P(u1, -v, y), P(u0, -v, y)]; for (let k = 0; k < 4; k++) poly(sq(-len * 0.3, len * 0.25, wd * 0.3, 0.2 + k * 0.07), side); poly(sq(-len * 0.3, len * 0.25, wd * 0.3, 0.46), '#c4cfc8'); const [mx, my] = P(-len * 0.05, 0, 0.46); ctx.strokeStyle = '#dfe6dd'; ctx.lineWidth = S * 0.04; ctx.beginPath(); ctx.moveTo(mx, my); ctx.lineTo(mx, my - len * S * 0.24); ctx.stroke();
    }
    function jetShape(x, y, s) { ctx.save(); ctx.translate(x, y); ctx.rotate(0.27); ctx.beginPath(); ctx.moveTo(s, 0); ctx.lineTo(s * 0.2, s * 0.14); ctx.lineTo(-s * 0.35, s * 0.62); ctx.lineTo(-s * 0.3, s * 0.12); ctx.lineTo(-s * 0.7, s * 0.26); ctx.lineTo(-s * 0.7, -s * 0.2); ctx.lineTo(-s * 0.25, -s * 0.12); ctx.lineTo(-s * 0.05, -s * 0.5); ctx.lineTo(s * 0.25, -s * 0.12); ctx.closePath(); ctx.fill(); ctx.restore(); }
  }
  const shade = (hex) => { const v = parseInt(hex.slice(1), 16), f = (c) => Math.round(c * 0.72); return `rgb(${f(v >> 16)},${f((v >> 8) & 255)},${f(v & 255)})`; };
  let lite = false, key = '';
  function frame(now) {
    raf = requestAnimationFrame(frame); if (now - last < 30) return;
    if (document.documentElement.classList.contains('potato')) { // patates: durağan sahne; yalnız seçim ya da pencere değişince çizilir
      last = now; if (!lite) { lite = true; while (count < 88) grow(); fresh.length = 0; } const k = JSON.stringify(st) + cv.clientWidth + 'x' + cv.clientHeight; if (k !== key) { key = k; draw(); } return;
    }
    const dt = Math.min(0.1, (now - last) / 1000); last = now; // ~30 fps yeter
    if (!still.matches) { t += dt; if (t > next && count < 104) { next = t + 1.5; grow(); } jet += dt * 6; if (jet > 60) jet = -3; }
    draw();
  }
  return { set: (o) => Object.assign(st, o), start() { if (!raf) raf = requestAnimationFrame(frame); }, stop() { cancelAnimationFrame(raf); raf = 0; }, /** sınama: ileri sar */ skip(s) { for (let i = 0; i < s; i++) grow(); } };
}
