// `npm start`: gerekirse paketleri kurar, istemciyi derler, sunucuyu açar.
import { existsSync, readdirSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..'); process.chdir(root);
if (+process.versions.node.split('.')[0] < 24) { console.error('Node.js 24 veya daha yeni bir sürüm gerekli. Yüklü sürüm: ' + process.versions.node); process.exit(1); }
const envFile = join(root, '.env');
if (existsSync(envFile) && typeof process.loadEnvFile === 'function') {
  try { process.loadEnvFile(envFile); } catch (e) { console.error('[.env]', e.message); }
}
const run = (cmd) => { const r = spawnSync(cmd, { stdio: 'inherit', shell: true }); if (r.status !== 0) process.exit(r.status ?? 1); };
if (!existsSync('node_modules/three') || !existsSync('node_modules/ws') || !existsSync('node_modules/vite')) { console.log('Paketler kuruluyor...'); run('npm install'); }
const newest = (p) => { const s = statSync(p); if (!s.isDirectory()) return s.mtimeMs; let m = 0; for (const f of readdirSync(p)) if (f !== 'dist') m = Math.max(m, newest(join(p, f))); return m; };
const out = 'client/dist/index.html';
if (!existsSync(out) || Math.max(newest('client'), newest('shared'), newest('server/world.js'), newest('vite.config.js')) > statSync(out).mtimeMs) { console.log('Oyun hazırlanıyor...'); run('npx vite build --logLevel warn'); }
const { startServer } = await import('../server/index.js');
const explicitPort = process.env.PORT !== undefined && process.env.PORT !== '';
const first = Number(process.env.PORT) || 3000;
for (let port = first; ; port++) {
  try { await startServer({ port }); break; }
  catch (e) { if (explicitPort || e.code !== 'EADDRINUSE' || port >= first + 9) throw e; console.log(port + ' numaralı kapı dolu, sonraki deneniyor...'); }
}
