// node tools/blender/air_check.js  -> hava/savunma GLB denetimi (ad, olcu, yon, ucgen, malzeme, boyut)
import fs from 'node:fs';
import { UNITS, BUILDINGS, CELL } from '../../shared/config.js';
const dir = new URL('../../client/public/models/', import.meta.url);
const plane = ['aileron_L', 'aileron_R', 'elevator_L', 'elevator_R', 'rudder_L', 'rudder_R', 'flap_L', 'flap_R', 'gear', 'burner'];
const spec = {
  fighter: { size: UNITS.fighter.size, max: 14000, parts: plane, empty: ['muzzle', 'exhaust', 'exhaust2', 'cockpit'], mats: 4 },
  bomber: { size: UNITS.bomber.size, max: 14000, parts: plane, empty: ['muzzle', 'exhaust', 'exhaust2', 'cockpit'], mats: 4 },
  heli: { size: UNITS.heli.size, max: 14000, parts: ['rotor', 'tailrotor', 'turret', 'barrel', 'gear'], empty: ['muzzle', 'muzzle2', 'cockpit'], skip: /rotor/ },
  cargo: { size: UNITS.cargo.size, max: 14000, parts: ['aileron_L', 'aileron_R', 'elevator_L', 'elevator_R', 'rudder', 'flap_L', 'flap_R', 'gear', 'ramp', 'prop_1', 'prop_2', 'prop_3', 'prop_4'], empty: ['cockpit'] },
  missile: { size: [0, 0, 3], max: 2000, parts: [], empty: ['exhaust'], center: true }, torpedo: { size: [0, 0, 5.5], max: 2500, parts: ['prop_1', 'prop_2'], empty: ['exhaust'], center: true }, bomb: { size: [0, 0, 2.2], max: 2000, parts: [], empty: [], center: true },
  b_flak: { b: 'flak', parts: ['turret', 'barrel'], empty: ['muzzle', 'muzzle2'] }, b_sam: { b: 'sam', parts: ['turret', 'barrel'], empty: ['muzzle'] }, b_radar: { b: 'radar', parts: ['radar'], empty: [] }, b_helipad: { b: 'helipad', parts: [], empty: [] },
};
let bad = 0;
for (const [name, s] of Object.entries(spec)) {
  const f = new URL(name + '.glb', dir); const err = [];
  if (!fs.existsSync(f)) { console.log(name, 'YOK'); bad++; continue; }
  const d = fs.readFileSync(f); const j = JSON.parse(d.subarray(20, 20 + d.readUInt32LE(12)).toString()); const binAt = 28 + d.readUInt32LE(12);
  const byName = Object.fromEntries(j.nodes.map((n) => [n.name, n])); const tris = [0, 0, 0], calls = [0, 0, 0]; const pos = {};
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  const qmul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
  const rot = (q, v) => { const [x, y, z, w] = q, t = [2 * (y * v[2] - z * v[1]), 2 * (z * v[0] - x * v[2]), 2 * (x * v[1] - y * v[0])]; return [v[0] + w * t[0] + y * t[2] - z * t[1], v[1] + w * t[1] + z * t[0] - x * t[2], v[2] + w * t[2] + x * t[1] - y * t[0]]; };
  const walk = (i, p, q) => {
    const n = j.nodes[i]; const P = rot(q, n.translation || [0, 0, 0]).map((v, k) => v + p[k]); const Q = qmul(q, n.rotation || [0, 0, 0, 1]); pos[n.name] = P;
    if (n.scale) err.push('olcek uygulanmamis ' + n.name);
    const m = /^L([012])_(.+)/.exec(n.name); if (!m) err.push('ad ' + n.name);
    if (n.mesh != null) for (const pr of j.meshes[n.mesh].primitives) {
      const L = +m[1]; tris[L] += j.accessors[pr.indices].count / 3; calls[L]++;
      const a = j.accessors[pr.attributes.POSITION];
      if (L === 0 && m[2] !== 'burner' && !(s.skip && s.skip.test(n.name))) for (let c = 0; c < 8; c++) { const w = rot(Q, [0, 1, 2].map((k) => (c >> k & 1 ? a.max : a.min)[k])); for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], w[k] + P[k]); hi[k] = Math.max(hi[k], w[k] + P[k]); } }
    }
    for (const c of n.children || []) walk(c, P, Q);
  };
  for (const r of j.scenes[0].nodes) walk(r, [0, 0, 0], [0, 0, 0, 1]);
  const dim = hi.map((v, k) => v - lo[k]);
  for (const p of ['body', ...s.parts]) for (const L of p === 'body' ? [0, 1, 2] : [0, 1]) if (!byName[`L${L}_${p}`]) err.push(`eksik L${L}_${p}`);
  for (const e of s.empty) if (!byName['L0_' + e]) err.push('eksik L0_' + e);
  if (s.size) s.size.forEach((v, k) => { if (v && Math.abs(dim[k] / v - 1) > .08) err.push(`olcu ${'xyz'[k]} ${dim[k].toFixed(2)} != ${v}`); });
  if (s.b) { const b = BUILDINGS[s.b]; if (dim[0] > b.w * CELL + .01 || dim[2] > b.d * CELL + .01 || hi[1] > b.h * 1.08) err.push('bina siniri ' + dim.map((v) => v.toFixed(2)) + ' ust ' + hi[1].toFixed(2)); }
  if (!s.center && Math.abs(lo[1]) > .05) err.push('taban y ' + lo[1].toFixed(3));
  if (Math.abs((lo[0] + hi[0]) / 2) > .35 || Math.abs((lo[2] + hi[2]) / 2) > (s.b ? 3 : .6)) err.push('merkez ' + [0, 2].map((k) => ((lo[k] + hi[k]) / 2).toFixed(2)));
  if (pos.L0_exhaust && (pos.L0_cockpit || pos.L0_muzzle) && !((pos.L0_cockpit || pos.L0_muzzle)[2] < pos.L0_exhaust[2])) err.push('burun -Z degil');
  if (pos.L0_muzzle && pos.L0_muzzle[2] > 0) err.push('namlu -Z degil');
  if (tris[0] > (s.max || 6000)) err.push('L0 butce'); if (tris[1] > tris[0] * .45 || tris[2] > tris[0] * .14) err.push(`LOD orani ${(tris[1] / tris[0]).toFixed(2)} ${(tris[2] / tris[0]).toFixed(2)}`);
  if (j.materials.length > (s.mats || 3)) err.push('malzeme ' + j.materials.length); if (d.length > 2.5e6) err.push('dosya boyutu');
  if (!j.materials.some((m) => m.name === 'TeamColor') && !s.center) err.push('TeamColor yok');
  for (const i of j.images) if (i.mimeType !== 'image/jpeg') err.push('doku ' + i.mimeType);
  for (const [k, a] of j.accessors.entries()) if (a.max && [...a.min, ...a.max].some((v) => !Number.isFinite(v))) err.push('NaN ' + k);
  bad += err.length;
  console.log(`${name.padEnd(10)} ucgen ${tris.join('/')}  cizim ${calls.join('/')}  ${dim.map((v) => v.toFixed(1)).join('x')} ust ${hi[1].toFixed(2)}  ${j.materials.map((m) => m.name).join(',')}  ${j.images.length} doku  ${(d.length / 1e6).toFixed(2)} MB  ${err.length ? 'HATA: ' + err.join('; ') : 'tamam'}`);
}
process.exit(bad ? 1 : 0);
