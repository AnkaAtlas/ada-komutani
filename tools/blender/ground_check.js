// Kara/deniz/asker GLB denetimi: node tools/blender/ground_check.js [ad...]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { UNITS } from '../../shared/config.js';
const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../client/public/models');
const LR = (n, a = 1) => Array.from({ length: n }, (_, i) => [`wheel_L${i + a}`, `wheel_R${i + a}`]).flat();
const SPEC = {
  jeep: { tri: 12000, parts: ['turret', 'barrel', 'wheel_FL', 'wheel_FR', 'wheel_RL', 'wheel_RR'], empt: ['muzzle', 'exhaust', 'cockpit', 'seat'] },
  apc: { tri: 12000, parts: ['turret', 'barrel', 'wheel_FL', 'wheel_FR', 'wheel_ML1', 'wheel_MR1', 'wheel_ML2', 'wheel_MR2', 'wheel_RL', 'wheel_RR'], empt: ['muzzle', 'exhaust', 'cockpit', 'seat'] },
  tank: { tri: 12000, parts: ['turret', 'barrel', 'track_L', 'track_R', ...LR(7)], empt: ['muzzle', 'muzzle2', 'exhaust', 'cockpit', 'seat'] },
  patrol: { tri: 12000, parts: ['turret', 'barrel', 'radar'], empt: ['muzzle', 'muzzle2', 'exhaust', 'cockpit', 'seat'] },
  landing: { tri: 12000, parts: ['turret', 'barrel', 'radar', 'ramp'], empt: ['muzzle', 'exhaust', 'cockpit', 'seat'] },
  destroyer: { tri: 25000, parts: ['turret', 'barrel', 'radar'], empt: ['muzzle', 'muzzle2', 'exhaust', 'cockpit', 'seat'] },
  rifleman: { tri: 4000, parts: [], empt: [], bones: 'hips spine chest head armUL armLL handL armUR armLR handR legUL legLL footL legUR legLR footR'.split(' ') },
  w_rifle: { tri: 2000, parts: [], empt: ['muzzle', 'grip2'] }, w_sniper: { tri: 2000, parts: [], empt: ['muzzle', 'grip2'] },
  w_rpg: { tri: 2000, parts: ['rocket'], empt: ['muzzle', 'grip2'] }, w_manpads: { tri: 2000, parts: [], empt: ['muzzle', 'grip2'] },
  crate: { tri: 2500, parts: ['chute'], empt: [] },
};
const PARENT = { barrel: 'turret' };
const mul = (a, b) => { const r = new Array(16).fill(0); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) for (let k = 0; k < 4; k++) r[j * 4 + i] += a[k * 4 + i] * b[j * 4 + k]; return r; };
function local(n) {
  if (n.matrix) return n.matrix;
  const [x, y, z, w] = n.rotation || [0, 0, 0, 1], [sx, sy, sz] = n.scale || [1, 1, 1], t = n.translation || [0, 0, 0];
  return [(1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0, 2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
    2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0, ...t, 1];
}
let bad = 0;
const names = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(SPEC);
for (const name of names) {
  const sp = SPEC[name], err = [], file = path.join(DIR, name + '.glb');
  if (!fs.existsSync(file)) { console.log(`X ${name}: dosya yok`); bad++; continue; }
  const buf = fs.readFileSync(file), jl = buf.readUInt32LE(12), g = JSON.parse(buf.toString('utf8', 20, 20 + jl)), bin = buf.subarray(28 + jl);
  const W = new Map(), par = new Map(), by = new Map();
  const walk = (i, m, p) => { const n = g.nodes[i], w = mul(m, local(n)); W.set(i, w); par.set(i, p); by.set(n.name, i); (n.children || []).forEach((c) => walk(c, w, i)); };
  g.scenes[g.scene || 0].nodes.forEach((i) => walk(i, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], -1));
  const tri = [0, 0, 0], box = [0, 1, 2].map(() => ({ mn: [1e9, 1e9, 1e9], mx: [-1e9, -1e9, -1e9] })), nb = { mn: [1e9, 1e9, 1e9], mx: [-1e9, -1e9, -1e9] };
  const draws = [0, 0, 0];
  g.nodes.forEach((n, i) => {
    if (n.mesh === undefined) return;
    const L = +(/^L(\d)_/.exec(n.name) || [])[1];
    if (Number.isNaN(L)) { err.push('LOD öneki yok: ' + n.name); return; }
    for (const p of g.meshes[n.mesh].primitives) {
      draws[L]++;
      tri[L] += g.accessors[p.indices].count / 3;
      const a = g.accessors[p.attributes.POSITION];
      for (let c = 0; c < 8; c++) {
        const v = [0, 1, 2].map((k) => ((c >> k) & 1 ? a.max[k] : a.min[k])), w = W.get(i);
        for (let k = 0; k < 3; k++) {
          const q = w[k] * v[0] + w[4 + k] * v[1] + w[8 + k] * v[2] + w[12 + k];
          const bs = /_barrel/.test(n.name) ? [box[L]] : [box[L], ...(L === 0 ? [nb] : [])];
          for (const b of bs) { b.mn[k] = Math.min(b.mn[k], q); b.mx[k] = Math.max(b.mx[k], q); }
        }
      }
      if (n.skin !== undefined) {
        const read = (ai) => { const A = g.accessors[ai], V = g.bufferViews[A.bufferView], o = (V.byteOffset || 0) + (A.byteOffset || 0), T = { 5126: [4, 'readFloatLE'], 5121: [1, 'readUInt8'], 5123: [2, 'readUInt16LE'] }[A.componentType]; const st = V.byteStride || T[0] * 4; return Array.from({ length: A.count }, (_, q) => [0, 1, 2, 3].map((c) => bin[T[1]](o + q * st + c * T[0]))); };
        const ws = read(p.attributes.WEIGHTS_0), d = { 5126: 1, 5121: 255, 5123: 65535 }[g.accessors[p.attributes.WEIGHTS_0].componentType];
        if (ws.some((w) => Math.abs(w.reduce((a, b) => a + b, 0) / d - 1) > .02)) err.push('ağırlık toplamı 1 değil');
      }
    }
  });
  for (const L of [0, 1]) for (const p of ['body', ...sp.parts]) if (!by.has(`L${L}_${p}`)) err.push(`eksik L${L}_${p}`);
  if (!by.has('L2_body')) err.push('eksik L2_body');
  for (const e of sp.empt) if (!by.has('L0_' + e)) err.push('eksik L0_' + e);
  for (const [c, p] of Object.entries(PARENT)) for (const L of [0, 1]) if (by.has(`L${L}_${c}`) && g.nodes[par.get(by.get(`L${L}_${c}`))]?.name !== `L${L}_${p}`) err.push(`${c} üst düğümü ${p} değil`);
  for (const b of sp.bones || []) {
    if (!by.has(b)) { err.push('kemik yok ' + b); continue; }
    const r = g.nodes[by.get(b)].rotation;
    if (r && Math.abs(Math.abs(r[3]) - 1) > 1e-4) err.push(`kemik ${b} dinlenme dönüşü birim değil ${r.map((x) => x.toFixed(3))}`);
  }
  for (const n of ['turret', 'barrel', 'radar', 'ramp', 'wheel_FL', 'wheel_R1', 'chute']) { const i = by.get('L0_' + n); if (i !== undefined) { const r = g.nodes[i].rotation; if (r && Math.abs(Math.abs(r[3]) - 1) > 1e-4) err.push(n + ' dönüşlü'); } }
  // burun -Z: namlu ağzı kökene göre önde
  if (by.has('L0_muzzle')) { const i = by.get('L0_muzzle'), w = W.get(i), q = par.get(i) >= 0 && /barrel/.test(g.nodes[par.get(i)].name) ? W.get(par.get(i))[14] : 0; if (w[14] >= q) err.push('namlu -Z yönünde değil'); }
  const s = [0, 1, 2].map((k) => nb.mx[k] - nb.mn[k]);
  if (UNITS[name]) {
    const c = UNITS[name].size, sea = UNITS[name].branch === 'sea', m = [s[0], sea ? nb.mx[1] : s[1], s[2]];
    if (name !== 'rifleman') m.forEach((v, k) => { if (Math.abs(v / c[k] - 1) > .08) err.push(`ölçü ${'xyz'[k]} ${v.toFixed(2)} / ${c[k]}`); });
    else if (Math.abs(m[1] / c[1] - 1) > .03) err.push('boy ' + m[1].toFixed(2));
    if (!sea && Math.abs(nb.mn[1]) > .04) err.push('taban y ' + nb.mn[1].toFixed(3));
  }
  if (tri[0] > sp.tri * 1.1) err.push(`L0 üçgen ${tri[0]} > ${sp.tri}`);
  if (g.materials.length > 3) err.push('malzeme sayısı ' + g.materials.length);
  if (buf.length > 2.5e6) err.push('dosya büyük');
  if (g.materials.some((m) => m.doubleSided)) err.push('çift yüzlü malzeme');
  bad += err.length;
  console.log(`${err.length ? 'X' : 'OK'} ${name.padEnd(10)} üçgen ${tri.join('/')}  çizim ${draws.join('/')}  ${(buf.length / 1e6).toFixed(2)} MB  gövde ${s.map((v) => v.toFixed(2)).join('x')} (üst y ${nb.mx[1].toFixed(2)}) namluyla z ${box[0].mn[2].toFixed(2)}..${box[0].mx[2].toFixed(2)}  malzeme ${g.materials.map((m) => m.name)}  doku ${(g.images || []).length}`);
  err.forEach((e) => console.log('    - ' + e));
}
process.exit(bad ? 1 : 0);
