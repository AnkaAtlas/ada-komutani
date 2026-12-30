// İlk açılışta bilgisayarın gücünü ~0,2 sn'de ölçüp uygun grafik düzeyini seçer.
const FS = `#version 300 es
precision highp float; out vec4 o; uniform float s; void main(){ vec3 p=vec3(gl_FragCoord.xy*.01,s); for(int i=0;i<48;i++){ p=abs(p.yzx*1.13-fract(p*1.7+s)); p+=sin(p.zxy*2.1)*.13; } o=vec4(p*.1,1.); }`;

/** Ekran kartı: 512x512 ağır gölgelendiricinin kare başına süresi (ms). Yoksa Infinity. */
function gpuCost() {
  const c = document.createElement('canvas'); c.width = c.height = 512; const gl = c.getContext('webgl2', { powerPreference: 'high-performance', antialias: false, depth: false }); if (!gl) return { ms: Infinity, name: '' };
  const e = gl.getExtension('WEBGL_debug_renderer_info'), name = String(gl.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : gl.RENDERER)); let ms = Infinity;
  if (!/swiftshader|llvmpipe|softpipe|basic render|software/i.test(name)) {
    const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); return x; }, p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, '#version 300 es\nvoid main(){ gl_Position=vec4(vec2(gl_VertexID&1,gl_VertexID>>1)*4.-1.,0.,1.); }')); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(p); gl.useProgram(p);
    const u = gl.getUniformLocation(p, 's'), px = new Uint8Array(4), run = (n) => { const t = performance.now(); for (let i = 0; i < n; i++) { gl.uniform1f(u, i * 0.1); gl.drawArrays(gl.TRIANGLES, 0, 3); } gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return (performance.now() - t) / n; };
    run(1); const t0 = performance.now(); let n = 2; for (let i = 0; ; i++) { const el = performance.now() - t0; if (el > 700 || (el > 140 && i > 3 && ms < 0.9)) break; // zayıf çıkıyorsa uyuyan kart uyansın diye daha uzun bak
      const k = run(n); ms = Math.min(ms, k); if (k * n < 12) n = Math.min(64, n * 2); } // kart ısınıp saatini yükseltsin
  }
  gl.getExtension('WEBGL_lose_context')?.loseContext(); return { ms, name };
}
/** İşlemci: sabit bir hesap döngüsünün en iyi süresi (ms) */
function cpuCost() { let best = Infinity, x = 0; for (let k = 0; k < 6; k++) { const t = performance.now(), a = new Float64Array(4096); for (let i = 0; i < 400000; i++) { x = Math.sin(i * 0.37 + x) * 0.5 + a[i & 4095]; a[(i * 7) & 4095] = x; } best = Math.min(best, performance.now() - t); } return best; }

/** Ölçümden düzey. Eşikler bu projede ölçülen iki karttan türetildi; şüphede düşük düzey seçilir. */
export function pickTier({ gpu, cpu, cores = 8, mem = 8 }) {
  let t = gpu > 1 ? 0 : gpu > 0.37 ? 1 : gpu > 0.24 ? 2 : 3; // 0 patates, 1 düşük, 2 orta, 3 yüksek. Ölçülen: RTX 3050 Ti 0,13-0,16 ms, Intel UHD (12. nesil) 0,40 ms
  if (cores <= 2 || mem <= 2 || cpu > 60) t = 0; else if (mem <= 4 || cpu > 38) t = Math.min(t, 1); // i7-12650H: 17 ms
  return ['potato', 'low', 'medium', 'high'][t];
}
export function detect() {
  try { const g = gpuCost(), r = { gpu: g.ms, cpu: cpuCost(), cores: navigator.hardwareConcurrency || 8, mem: navigator.deviceMemory || 8 }; return { tier: pickTier(r), name: g.name, ...r }; } catch { return { tier: 'low' }; }
}
