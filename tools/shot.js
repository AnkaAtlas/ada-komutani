// Başsız Chrome/Edge ile sayfa sınama: node tools/shot.js <url> <cikti.png> [--wait ms] [--size 1280x720] [--eval "js"] [--script dosya.js] [--profile ad]
// --script: `export default async ({eval: ev, shot, sleep, key, mouse}) => {}` ; konsol hataları stdout'a yazılır.
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import WebSocket from 'ws';

const BROWSERS = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'];
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const GPU = { high: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu', '--force_high_performance_gpu'], low: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu', '--force_low_power_gpu'], soft: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] };
/** gpu: high (ayrık kart), low (işlemci içi kart), soft (kartsız, yazılımla çizim) ; cpu: işlemciyi kaç kat yavaşlat */
export async function openPage(url, { size = [1280, 720], quiet = false, gpu = 'high', cpu = 1, args = [] } = {}) {
  const exe = BROWSERS.find(existsSync); if (!exe) throw new Error('Chrome/Edge yok');
  const dir = mkdtempSync(join(tmpdir(), 'ada-shot-'));
  const p = spawn(exe, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${dir}`, `--window-size=${size.join(',')}`, '--no-first-run', ...GPU[gpu], ...args, '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const port = await new Promise((res, rej) => { let b = ''; const t = setTimeout(() => rej(new Error('tarayıcı açılmadı ' + b)), 20000); p.stderr.on('data', (d) => { b += d; const m = b.match(/ws:\/\/[^:]+:(\d+)\//); if (m) { clearTimeout(t); res(m[1]); } }); });
  const target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page');
  const ws = new WebSocket(target.webSocketDebuggerUrl, { maxPayload: 1 << 28 }); await new Promise((r) => ws.on('open', r));
  let id = 1; const wait = new Map(), logs = [];
  const log = (s) => { logs.push(s); if (!quiet) console.log(s); };
  ws.on('message', (d) => {
    const m = JSON.parse(d);
    if (m.id) { const f = wait.get(m.id); wait.delete(m.id); f?.(m); return; }
    if (m.method === 'Runtime.exceptionThrown') log('[HATA] ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
    if (m.method === 'Runtime.consoleAPICalled') log(`[${m.params.type}] ` + m.params.args.map((a) => a.value ?? a.description ?? '').join(' '));
    if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') log('[HATA] ' + m.params.entry.text + ' ' + (m.params.entry.url || ''));
  });
  const send = (method, params = {}) => new Promise((r) => { const i = id++; wait.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  await send('Runtime.enable'); await send('Log.enable'); await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: size[0], height: size[1], deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url }); if (cpu > 1) await send('Emulation.setCPUThrottlingRate', { rate: cpu }); // gezinme süreci değiştirir: yavaşlatma sonra verilmeli
  const page = {
    logs, sleep, send,
    async eval(js) { const r = await send('Runtime.evaluate', { expression: js, awaitPromise: true, returnByValue: true, userGesture: true }); if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || 'eval hatası'); return r.result?.result?.value; },
    async shot(file) { const r = await send('Page.captureScreenshot', { format: file.endsWith('.jpg') ? 'jpeg' : 'png' }); writeFileSync(file, Buffer.from(r.result.data, 'base64')); },
    /** code: KeyboardEvent.code ; basılı tutma süresi ms (0: yalnız bas, -1: bırak) */
    async key(code, ms = 60) {
      const k = code.startsWith('Key') ? code[3].toLowerCase() : code.startsWith('Digit') ? code[5] : { Space: ' ', Tab: 'Tab', Enter: 'Enter', Escape: 'Escape', ShiftLeft: 'Shift', ControlLeft: 'Control' }[code] || code;
      const ev = (type) => send('Input.dispatchKeyEvent', { type, code, key: k, windowsVirtualKeyCode: k.length === 1 ? k.toUpperCase().charCodeAt(0) : { Tab: 9, Enter: 13, Escape: 27, Shift: 16, Control: 17 }[k] || 0 });
      if (ms >= 0) await ev('keyDown'); if (ms > 0) await sleep(ms); if (ms !== 0) await ev('keyUp');
    },
    async mouse(type, x, y, button = 'none') { await send('Input.dispatchMouseEvent', { type: { move: 'mouseMoved', down: 'mousePressed', up: 'mouseReleased' }[type], x, y, button, clickCount: type === 'move' ? 0 : 1 }); },
    async click(x, y) { await page.mouse('move', x, y); await page.mouse('down', x, y, 'left'); await page.mouse('up', x, y, 'left'); },
    async close() { try { await Promise.race([send('Browser.close'), sleep(1500)]); } catch { /* kapanmış */ } ws.close(); p.kill(); await sleep(300); try { rmSync(dir, { recursive: true, force: true }); } catch { /* kilitli geçici dosya */ } },
  };
  return page;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [url, out, ...r] = process.argv.slice(2), opt = (n, d) => { const i = r.indexOf('--' + n); return i < 0 ? d : r[i + 1]; };
  const page = await openPage(url, { size: opt('size', '1280x720').split('x').map(Number) });
  try {
    await sleep(+opt('wait', 3000));
    if (opt('eval')) console.log(JSON.stringify(await page.eval(opt('eval')), null, 1));
    if (opt('script')) await (await import(pathToFileURL(resolve(opt('script'))).href)).default(page);
    if (out && out !== '-') await page.shot(out);
  } finally { await page.close(); }
}
