// Zayıf bilgisayar ölçümü: node tools/perf.js [--gpu high|low|soft] [--cpu 4] [--size 1366x768] [--q potato] [--set ad=değer,...] [--scenes cephe,ada] [--frames 60] [--shots klasör]
// Motor sınama sayfasını (30 devlet, 60 birim) açar; sahne başına kare süresini GPU bitişini bekleyerek ölçer.
import { createServer } from 'vite';
import { join } from 'node:path';
import { openPage, sleep } from './shot.js';

const A = process.argv.slice(2), opt = (n, d) => { const i = A.indexOf('--' + n); return i < 0 ? d : A[i + 1]; };
const size = opt('size', '1366x768').split('x').map(Number), scenes = opt('scenes', 'cephe,kiyi,ada,firtina').split(','), frames = +opt('frames', 60), shots = opt('shots');
const vite = await createServer({ configFile: 'vite.config.js', logLevel: 'error', server: { port: 0, hmr: false, proxy: {} } }); await vite.listen(); const port = vite.httpServer.address().port;
const set = opt('set', '').split(',').filter(Boolean).join('&'), page = await openPage(`http://localhost:${port}/dev/engine.html?noui=1&q=${opt('q', 'high')}${set ? '&' + set : ''}`, { size, gpu: opt('gpu', 'high'), cpu: +opt('cpu', 1), quiet: true });
try {
  const t0 = performance.now(); while (!(await page.eval('!!window.dev?.ready'))) { if (performance.now() - t0 > 170000) throw new Error('sayfa hazır olmadı\n' + page.logs.join('\n')); await sleep(300); }
  console.log(`hazır: ${((performance.now() - t0) / 1000).toFixed(1)} sn`, await page.eval(`(()=>{const g=dev.engine.renderer.getContext(),e=g.getExtension('WEBGL_debug_renderer_info');return (e?g.getParameter(e.UNMASKED_RENDERER_WEBGL):'?')+' | hedef '+dev.engine.pipeline.size.join('x')+' | JS bellek '+Math.round(performance.memory.usedJSHeapSize/1e6)+' MB'})()`));
  const out = []; for (const s of scenes) { await page.eval(`dev.go('${s}')`); const r = await page.eval(`dev.bench(${frames})`); out.push({ sahne: s, orta: r.p50, p99: r.p99, fps: Math.round(1000 / r.p50), cpu: r.cpu, gpu: r.gpu, cagri: r.calls, ucgen: r.tris, olcek: r.res }); if (shots) await page.shot(join(shots, `${opt('tag', opt('q', 'high'))}-${s}.jpg`)); }
  console.table(out); const bad = page.logs.filter((l) => /HATA|error/i.test(l)); if (bad.length) console.log(bad.slice(0, 8).join('\n').slice(0, 3000));
} finally { await page.close(); await vite.close(); }
process.exit(0);
