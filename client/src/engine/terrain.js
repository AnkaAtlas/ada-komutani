// Arazi: devlet adaları (kare parçaları, yalnız değişen yeniden kurulur) ve Cephe Adası (LOD'lu parçalar). Tek malzeme, tek splat gölgelendirici.
import * as THREE from 'three';
import { CELL, GRID, ISLAND_SPAN, SLOT_SPACING, LAND_Y, SEABED_Y, FRONT_RADIUS, FILL_TIME } from '../../../shared/config.js';
import { islandHeight, frontHeight, cellIdx, footprintCells, footprintSize } from '../../../shared/terrain.js';
import { TIER, cheapTerrain } from './cheap.js';
import { G, GLSL_GROUND, FRONT_HALF, CELL_TEX, SLOT_TEX } from './shaderlib.js';

const CH = 8, NCH = GRID / CH, HALF = ISLAND_SPAN / 2, PN = 128, NEAR_IN = 1250, NEAR_OUT = 1400;
const F_STEP = 2, F_CH = 56, F_N = 8; // cephe: 2 m örnek, 112 m parça, 8x8 parça

export function terrainMaterial(tex) {
  const m = new THREE.MeshLambertMaterial({ color: 0xffffff });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, G, { tCol: { value: tex.color }, tNrm: { value: tex.normal } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP; varying vec3 vWN;').replace('#include <fog_vertex>', `#include <fog_vertex>
      vec4 wp4=vec4(position,1.);
      #ifdef USE_INSTANCING
        wp4=instanceMatrix*wp4;
      #endif
      vWP=(modelMatrix*wp4).xyz; vWN=normal;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      precision highp sampler2DArray; varying vec3 vWP; varying vec3 vWN; uniform sampler2DArray tCol, tNrm; uniform sampler2DArray uPaint; uniform sampler2D uNoise; uniform float uTime, uNight, uWet; uniform vec3 uFogColor;
      ${GLSL_GROUND}
      vec3 tN; vec3 acc; vec2 accN; vec2 gUV, gX, gY, fUV, fX, fY; float farMix;
      void lay(float l, float w, float s, vec3 tint){ if(w<.004) return; vec4 a=textureGrad(tCol,vec3(gUV*s,l),gX*s,gY*s); if(farMix>.01){ a=mix(a,textureGrad(tCol,vec3(fUV*s,l),fX*s,fY*s),farMix*.75); } acc+=a.rgb*tint*w; if(farMix<.98) accN+=(textureGrad(tNrm,vec3(gUV*s,l),gX*s,gY*s).xy-.5)*w*2.; }`)
      .replace('#include <map_fragment>', `
      { vec2 p=vWP.xz; float dist=length(vWP-cameraPosition); gUV=p*.2; gX=dFdx(gUV); gY=dFdy(gUV); fUV=vec2(p.x*.8-p.y*.6,p.x*.6+p.y*.8)*.029; fX=dFdx(fUV); fY=dFdy(fUV); farMix=smoothstep(25.,240.,dist);
        acc=vec3(0.); accN=vec2(0.); vec4 nz=texture(uNoise,p*.0043), nf=texture(uNoise,p*.037); float n=nz.r, f=nf.g, slope=1.-normalize(vWN).y, wetness=0., lamp=0.;
        float sand=1., grass=0., rock=0., conc=0., asp=0.; vec3 sandT=vec3(1.), grassT=mix(vec3(1.16,1.12,1.0),vec3(1.75,1.5,1.28),nz.g);
        if(dot(p,p)<${Math.round((FRONT_RADIUS * 1.4) ** 2)}.){
          float beach=1.-smoothstep(2.1,3.0,vWP.y+(f-.5)*.7); rock=smoothstep(.13,.27,slope+(f-.5)*.16)*smoothstep(1.5,4.,vWP.y); float dirt=smoothstep(.56,.74,n*.62+f*.42)*(1.-beach); float hub=1.-smoothstep(38.,60.,length(p)+(f-.5)*22.); dirt=max(dirt,hub*.85);
          grass=(1.-beach)*(1.-dirt)*(1.-rock); sand=(1.-rock)*(1.-grass); sandT=mix(vec3(1.),vec3(.60,.50,.40),(1.-beach)*.9);
        } else {
          vec3 isl=islandAt(p); vec2 c=cellsAt(isl); vec4 pt=vec4(0.); if(isl.z>-.5&&max(abs(isl.x),abs(isl.y))<${HALF}.) pt=texture(uPaint,vec3(isl.xy/${ISLAND_SPAN}.+.5,isl.z));
          float inl=c.g+(n-.5)*.22+(f-.5)*.12; grass=smoothstep(.58,.72,inl)*step(1.,vWP.y); conc=smoothstep(.42,.58,pt.r+(f-.5)*.10); asp=smoothstep(.44,.56,pt.g+(f-.5)*.05)*(1.-conc); float dirt=smoothstep(.3,.75,pt.b+(f-.5)*.5)*(1.-conc)*(1.-asp);
          grass*=(1.-conc)*(1.-asp)*(1.-dirt*.9); sand=1.-grass-conc-asp; sandT=mix(vec3(1.),vec3(.74,.65,.54),dirt*smoothstep(.45,.6,inl)); lamp=pt.a;
        }
        lay(0.,sand,1.,sandT); lay(1.,grass,1.2,grassT); lay(2.,rock,.62,vec3(.95,.93,.9)); lay(3.,conc,.8,vec3(.96)); lay(4.,asp,.9,vec3(1.18));
        if(conc>.01&&dist<500.){ vec2 g=abs(fract(p/5.)-.5); vec2 fw=fwidth(p/5.); vec2 ln=smoothstep(vec2(.5)-fw*1.5-.007,vec2(.5)-fw*.3,g); acc*=1.-max(ln.x,ln.y)*.32*conc*(1.-smoothstep(150.,500.,dist)); }
        float wet=smoothstep(.85,.15,vWP.y+(f-.5)*.35); wetness=max(wet,uWet*.75); acc*=mix(1.,.56,wetness); acc*=.86+.28*n;
        if(vWP.y<0.){ float ca=texture(uNoise,p*.06+uTime*.012).b*texture(uNoise,p.yx*.047-uTime*.010).b; acc*=1.+smoothstep(.12,.42,ca)*.55*exp(vWP.y*.35); }
        diffuseColor.rgb=acc; vec3 wn=normalize(vWN); tN=normalize(wn+vec3(accN.x,0.,-accN.y)*(1.-farMix)*.85);
        vec3 vv=normalize(cameraPosition-vWP); totalEmissiveRadiance+=uFogColor*wetness*pow(1.-max(dot(vv,wn),0.),4.)*.35*step(0.,vWP.y); totalEmissiveRadiance+=acc*vec3(1.,.74,.42)*lamp*lamp*uNight*1.5;
      }`)
      .replace('#include <normal_fragment_maps>', 'normal=normalize((viewMatrix*vec4(tN,0.)).xyz);');
  };
  m.customProgramCacheKey = () => 'arazi'; return m;
}

const arrTex = (n, layers, fmt, comps) => { const t = new THREE.DataArrayTexture(new Uint8Array(n * n * layers * comps), n, n, layers); t.format = fmt; t.type = THREE.UnsignedByteType; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t; };

export function createTerrain(scene, tex, occ) {
  const lite = TIER.potato, SUB = lite ? 4 : 8, mat = lite ? cheapTerrain(tex) : terrainMaterial(tex), group = new THREE.Group(); group.matrixAutoUpdate = false; group.name = 'arazi'; scene.add(group);
  let cap = 40; const islands = new Map(), freeLayers = []; let nextLayer = 0; const bySlotXZ = new Map();
  G.uCells.value = arrTex(CELL_TEX, cap, THREE.RGFormat, 2); G.uPaint.value = arrTex(PN, cap, THREE.RGBAFormat, 4);
  const slots = new THREE.DataTexture(new Float32Array(SLOT_TEX * SLOT_TEX), SLOT_TEX, SLOT_TEX, THREE.RedFormat, THREE.FloatType); slots.needsUpdate = true; G.uSlots.value = slots;
  function grow() { for (const [k, n, c, fmt] of [['uCells', CELL_TEX, 2, THREE.RGFormat], ['uPaint', PN, 4, THREE.RGBAFormat]]) { const o = G[k].value, t = arrTex(n, cap * 2, fmt, c); t.image.data.set(o.image.data); G[k].value = t; o.dispose(); } cap *= 2; }
  const slotIndex = (x, z) => { const r = Math.round(z / (SLOT_SPACING * Math.sqrt(3) / 2)), q = Math.round(x / SLOT_SPACING - r / 2); return (r + 16) * SLOT_TEX + q + 16; };

  // ---- ızgara geometrisi ----
  const cv = (c, x, z) => (x < 0 || z < 0 || x >= GRID || z >= GRID ? 0 : c[z * GRID + x]);
  const kind = (c, x, z) => { let s = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) s += cv(c, x + i, z + j); return s === 9 ? 2 : s ? 1 : 0; }; // 2 düz, 1 kıyı, 0 boş
  function cellMesh(cells, x0, z0, x1, z1, sub) {
    const pos = [], nor = [], idx = [], st = CELL / sub, n = sub + 1, h = new Float32Array(n * n);
    for (let cz = z0; cz < z1; cz++) for (let cx = x0; cx < x1; cx++) {
      const k = kind(cells, cx, cz); if (!k) continue; const ox = cx * CELL - HALF, oz = cz * CELL - HALF, b = pos.length / 3;
      if (k === 2) { // yelpaze: ayrıntılı komşunun kenar köşelerini paylaşır, çatlak olmaz
        pos.push(ox + CELL / 2, LAND_Y, oz + CELL / 2); nor.push(0, 1, 0); const side = (dx, dz, ax, az, ux, uz) => { const m = kind(cells, cx + dx, cz + dz) === 2 ? 1 : sub; for (let i = 0; i < m; i++) { pos.push(ox + ax + ux * CELL * i / m, LAND_Y, oz + az + uz * CELL * i / m); nor.push(0, 1, 0); } };
        side(0, -1, 0, 0, 1, 0); side(1, 0, CELL, 0, 0, 1); side(0, 1, CELL, CELL, -1, 0); side(-1, 0, 0, CELL, 0, -1); const c = pos.length / 3 - b - 1; for (let i = 0; i < c; i++) idx.push(b, b + 1 + (i + 1) % c, b + 1 + i); continue;
      }
      let any = false; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const y = islandHeight(cells, ox + i * st, oz + j * st); h[j * n + i] = y; if (y > -13.4) any = true; } if (!any) continue;
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const x = ox + i * st, z = oz + j * st, y = h[j * n + i]; pos.push(x, y, z);
        const e = 0.9, dx = islandHeight(cells, x - e, z) - islandHeight(cells, x + e, z), dz = islandHeight(cells, x, z - e) - islandHeight(cells, x, z + e), l = Math.hypot(dx, e * 2, dz); nor.push(dx / l, e * 2 / l, dz / l);
      }
      for (let j = 0; j < sub; j++) for (let i = 0; i < sub; i++) { const a = j * n + i; if (h[a] < -13.4 && h[a + 1] < -13.4 && h[a + n] < -13.4 && h[a + n + 1] < -13.4) continue; const A = b + a;
        if (Math.abs(h[a] - h[a + n + 1]) < Math.abs(h[a + 1] - h[a + n])) idx.push(A, A + n, A + n + 1, A, A + n + 1, A + 1); else idx.push(A, A + n, A + 1, A + 1, A + n, A + n + 1); }
    }
    if (!idx.length) return null; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nor), 3));
    g.setIndex(pos.length / 3 > 65535 ? new THREE.BufferAttribute(new Uint32Array(idx), 1) : new THREE.BufferAttribute(new Uint16Array(idx), 1)); g.computeBoundingBox(); g.computeBoundingSphere(); return g;
  }
  const mkMesh = (g, x, z) => { const m = new THREE.Mesh(g, mat); m.position.set(x, 0, z); m.updateMatrix(); m.matrixAutoUpdate = false; m.receiveShadow = true; m.visible = false; m.frustumCulled = false; m.renderOrder = 10; /* pahalı zemin gölgelendiricisi en son: önündekiler onu örter */ group.add(m); m.updateMatrixWorld(true); return m; };

  // ---- dokular: kara maskesi, kıyı uzaklığı, zemin boyası ----
  function paintCells(I) {
    const d = G.uCells.value.image.data, o = I.layer * CELL_TEX * CELL_TEX * 2, c = I.cells;
    for (let z = -1; z <= GRID; z++) for (let x = -1; x <= GRID; x++) { let s = 0, w = 0; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const g = 1 / (1 + i * i + j * j); s += cv(c, x + i, z + j) * g; w += g; } const k = o + ((z + 1) * CELL_TEX + x + 1) * 2; d[k] = cv(c, x, z) * 255; d[k + 1] = s / w * 255; }
    G.uCells.value.addLayerUpdate(I.layer); G.uCells.value.needsUpdate = true;
  }
  function paintGround(I, blds) {
    const D = G.uPaint.value.image.data, o = I.layer * PN * PN * 4, end = o + PN * PN * 4; D.fill(0, o, end); const T = CELL / (ISLAND_SPAN / PN); // kare başına texel = 4
    const put = (x, z, ch, v) => { if (x >= 0 && z >= 0 && x < PN && z < PN) { const k = o + (z * PN + x) * 4 + ch; if (D[k] < v) D[k] = v; } };
    const occ2 = new Uint8Array(GRID * GRID); for (const b of blds) for (const [x, z] of footprintCells(b.type, b.cx, b.cz, b.rot)) if (x >= 0 && z >= 0 && x < GRID && z < GRID) occ2[cellIdx(x, z)] = 1;
    const land = (tx, tz) => cv(I.cells, Math.floor(tx / T), Math.floor(tz / T)), free = (tx, tz) => land(tx, tz) && !occ2[cellIdx(Math.floor(tx / T), Math.floor(tz / T))];
    for (const b of blds) { const [w, d] = footprintSize(b.type, b.rot); for (let z = b.cz * T; z < (b.cz + d) * T; z++) for (let x = b.cx * T; x < (b.cx + w) * T; x++) put(x, z, 0, 255);
      for (let z = b.cz * T - 3; z < (b.cz + d) * T + 3; z++) for (let x = b.cx * T - 3; x < (b.cx + w) * T + 3; x++) if (land(x, z)) { put(x, z, 2, 150); }
      const cx = (b.cx + w / 2) * T, cz = (b.cz + d / 2) * T, R = Math.max(w, d) * T * 0.5 + 5; for (let z = Math.floor(cz - R); z < cz + R; z++) for (let x = Math.floor(cx - R); x < cx + R; x++) if (land(x, z)) put(x, z, 3, 200 * Math.max(0, 1 - Math.hypot(x - cx, z - cz) / R)); }
    // yollar: her binanın önünden karargâha L biçimli asfalt; bina ve su üstüne çizilmez
    const hq = blds.find((b) => b.type === 'hq'); if (hq) { const door = (b) => { const [w, d] = footprintSize(b.type, b.rot), cx = (b.cx + w / 2) * T, cz = (b.cz + d / 2) * T, dx = [0, -1, 0, 1][b.rot], dz = [-1, 0, 1, 0][b.rot]; return [Math.round(cx + dx * (w * T / 2 + 1)), Math.round(cz + dz * (d * T / 2 + 1))]; }, [hx, hz] = door(hq);
      const dot = (x, z) => { for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) if (free(x + i, z + j)) put(x + i, z + j, 1, 255); };
      for (const b of blds) { let [x, z] = door(b); let g = 0; const first = (b.rot & 1) === 0; const stepX = () => { while (x !== hx && g++ < 400) { x += Math.sign(hx - x); dot(x, z); } }, stepZ = () => { while (z !== hz && g++ < 400) { z += Math.sign(hz - z); dot(x, z); } }; dot(x, z); if (first) { stepX(); stepZ(); } else { stepZ(); stepX(); } } }
    G.uPaint.value.addLayerUpdate(I.layer); G.uPaint.value.needsUpdate = true;
  }

  function add(n) {
    if (nextLayer >= cap && !freeLayers.length) grow(); const layer = freeLayers.pop() ?? nextLayer++;
    const I = { id: n.id, layer, x: n.x, z: n.z, cells: null, chunks: new Array(NCH * NCH).fill(null), nodes: [], dirty: new Set(), far: null, farDirty: true, near: false, sig: '', fills: [], node: null, slot: slotIndex(n.x, n.z), top: 18 };
    slots.image.data[I.slot] = layer + 1; slots.needsUpdate = true; I.node = occ.add({ x: n.x, y: 4, z: n.z, hx: 80, hy: 18, hz: 80 }); islands.set(n.id, I); return I;
  }
  function remove(I) { for (const m of I.chunks) if (m) { m.geometry.dispose(); group.remove(m); } for (const c of I.nodes) if (c) occ.remove(c); if (I.far) { I.far.geometry.dispose(); group.remove(I.far); } occ.remove(I.node); slots.image.data[I.slot] = 0; slots.needsUpdate = true; freeLayers.push(I.layer); islands.delete(I.id); }

  const buildSig = (b) => { let s = b.length; for (const q of b) s = (Math.imul(s, 31) + q.id * 7 + q.cx * 131 + q.cz * 8191 + q.rot) | 0; return s; };
  /** Devlet verisini uygular; yalnız değişen parçaları işaretler. */
  function setNation(n) {
    if (!n.cells) return null; let I = islands.get(n.id); if (I && (I.x !== n.x || I.z !== n.z)) { remove(I); I = null; } I ||= add(n);
    let changed = false;
    if (!I.cells) { I.cells = new Uint8Array(n.cells); changed = true; for (let i = 0; i < NCH * NCH; i++) I.dirty.add(i); }
    else for (let i = 0; i < I.cells.length; i++) if (I.cells[i] !== n.cells[i]) { I.cells[i] = n.cells[i]; changed = true; const cx = i % GRID, cz = (i / GRID) | 0; for (let z = Math.max(0, Math.min(NCH - 1, (cz - 2) >> 3)); z <= Math.min(NCH - 1, (cz + 2) >> 3); z++) for (let x = Math.max(0, (cx - 2) >> 3); x <= Math.min(NCH - 1, (cx + 2) >> 3); x++) I.dirty.add(z * NCH + x); }
    const blds = n.buildings || [], sig = buildSig(blds);
    if (changed) { paintCells(I); I.farDirty = true; let a = GRID, b = 0, c = GRID, d = 0; for (let i = 0; i < I.cells.length; i++) if (I.cells[i]) { const x = i % GRID, z = (i / GRID) | 0; a = Math.min(a, x); b = Math.max(b, x + 1); c = Math.min(c, z); d = Math.max(d, z + 1); } I.ext = [a, b, c, d]; }
    if (changed || sig !== I.sig) { I.sig = sig; paintGround(I, blds); let top = 12; for (const b of blds) top = Math.max(top, b.type === 'hq' ? 26 : 22); I.top = top; }
    if (changed || I.nodeTop !== I.top) { I.nodeTop = I.top; const [a, b, c, d] = I.ext; occ.set(I.node, I.x + (a + b) * CELL / 2 - HALF, (I.top - 1) / 2, I.z + (c + d) * CELL / 2 - HALF, (b - a) * CELL / 2 + 10, (I.top + 3) / 2, (d - c) * CELL / 2 + 10); }
    I.fills = n.fillQueue || I.fills; I.nation = n; return I;
  }
  const ranges = (i) => { const x = i % NCH, z = (i / NCH) | 0; return [x ? x * CH : -1, z ? z * CH : -1, x === NCH - 1 ? GRID + 1 : (x + 1) * CH, z === NCH - 1 ? GRID + 1 : (z + 1) * CH]; };
  function buildChunk(I, i) { const [x0, z0, x1, z1] = ranges(i), g = cellMesh(I.cells, x0, z0, x1, z1, SUB); I.dirty.delete(i); const m = I.chunks[i]; if (m) { m.geometry.dispose(); if (g) m.geometry = g; else { group.remove(m); I.chunks[i] = null; } } else if (g) I.chunks[i] = mkMesh(g, I.x, I.z);
    if (g) { const b = g.boundingBox, c = [I.x + (b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, I.z + (b.min.z + b.max.z) / 2, (b.max.x - b.min.x) / 2, (b.max.y - b.min.y) / 2 + 0.3, (b.max.z - b.min.z) / 2]; if (I.nodes[i]) occ.set(I.nodes[i], ...c); else I.nodes[i] = occ.add({ x: c[0], y: c[1], z: c[2], hx: c[3], hy: c[4], hz: c[5], flat: true }); } else if (I.nodes[i]) { occ.remove(I.nodes[i]); I.nodes[i] = null; } }

  // ---- kum dolgusu: yükselen tümsekler ve sıradaki kare işaretleri ----
  const MOUND_CAP = GRID * GRID, MARK_CAP = GRID * GRID * 4;
  const mg = (() => { const s = 14, R = 14, g = new THREE.PlaneGeometry(R * 2, R * 2, s, s).rotateX(-Math.PI / 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const d = Math.max(Math.abs(p.getX(i)), Math.abs(p.getZ(i))), t = Math.min(1, Math.max(0, (R - d) / 5)); p.setY(i, t * t * (3 - 2 * t)); } g.computeVertexNormals(); return g; })();
  const mounds = new THREE.InstancedMesh(mg, mat, MOUND_CAP); mounds.frustumCulled = false; mounds.count = 0; mounds.matrixAutoUpdate = false; mounds.receiveShadow = true; mounds.name = 'dolgu'; group.add(mounds);
  const marks = new THREE.InstancedMesh(new THREE.PlaneGeometry(18.6, 18.6).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uTime: G.uTime }, vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*viewMatrix*instanceMatrix*vec4(position,1.); }', fragmentShader: 'varying vec2 vUv; uniform float uTime; void main(){ vec2 e=.5-abs(vUv-.5); float b=1.-smoothstep(.02,.035,min(e.x,e.y)); float q=step(.5,fract((vUv.x+vUv.y)*6.-uTime*.5)); gl_FragColor=vec4(1.,.78,.25,b*q*.8+.05); }' }), MARK_CAP);
  marks.frustumCulled = false; marks.count = 0; marks.renderOrder = 5; marks.matrixAutoUpdate = false; group.add(marks); const mtx = new THREE.Matrix4();
  function updateFills(time, cam, fx, dt) {
    let k = 0, m = 0;
    for (const I of islands.values()) { if (!I.fills.length || (I.x - cam.x) ** 2 + (I.z - cam.z) ** 2 > 4e6) continue;
      for (const f of I.fills) { if (I.cells[f.idx]) continue; const x = I.x - HALF + (f.idx % GRID + 0.5) * CELL, z = I.z - HALF + (((f.idx / GRID) | 0) + 0.5) * CELL, p = 1 - (f.at - time) / FILL_TIME;
        if (p > 0 && k < MOUND_CAP) { const t = Math.pow(Math.min(1, p), 0.55); mtx.makeScale(1, (LAND_Y - SEABED_Y) * t, 1).setPosition(x, SEABED_Y, z); mounds.setMatrixAt(k++, mtx); fx?.fillSpray(x, SEABED_Y + (LAND_Y - SEABED_Y) * t, z, I.x, I.z, dt); }
        else if (p <= 0 && m < MARK_CAP) { mtx.makeTranslation(x, 0.9, z); marks.setMatrixAt(m++, mtx); } } }
    mounds.count = k; marks.count = m; mounds.visible = k > 0; marks.visible = m > 0; if (k) mounds.instanceMatrix.needsUpdate = true; if (m) marks.instanceMatrix.needsUpdate = true;
  }

  // ---- Cephe Adası ----
  const FN = F_CH * F_N + 1, F0 = -F_CH * F_N * F_STEP / 2, fh = new Float32Array(FN * FN), fChunks = [];
  function buildFrontRow(j) {
    if (lite) { // yarım çözünürlük: çift noktalar hesaplanır, aradakiler ortalanır (çizimde zaten 4 m'lik düzey kullanılır)
      if (j & 1) return; const r = j * FN; for (let i = 0; i < FN; i += 2) fh[r + i] = frontHeight(F0 + i * F_STEP, F0 + j * F_STEP); for (let i = 1; i < FN; i += 2) fh[r + i] = (fh[r + i - 1] + fh[r + i + 1]) / 2; if (j) for (let i = 0; i < FN; i++) fh[r - FN + i] = (fh[r + i] + fh[r - 2 * FN + i]) / 2; return;
    }
    for (let i = 0; i < FN; i++) fh[j * FN + i] = frontHeight(F0 + i * F_STEP, F0 + j * F_STEP); }
  function finishFront() {
    const T = lite ? 256 : 512, t = new Float32Array(T * T), S = FRONT_HALF * 2 / T, at = (x, z) => { const u = Math.min(FN - 1.001, Math.max(0, (x - F0) / F_STEP)), v = Math.min(FN - 1.001, Math.max(0, (z - F0) / F_STEP)), i = u | 0, j = v | 0, a = u - i, b = v - j; return (fh[j * FN + i] * (1 - a) + fh[j * FN + i + 1] * a) * (1 - b) + (fh[(j + 1) * FN + i] * (1 - a) + fh[(j + 1) * FN + i + 1] * a) * b; };
    for (let j = 0; j < T; j++) for (let i = 0; i < T; i++) t[j * T + i] = at(-FRONT_HALF + (i + 0.5) * S, -FRONT_HALF + (j + 0.5) * S); const half = new Uint16Array(t.length); for (let i = 0; i < t.length; i++) half[i] = THREE.DataUtils.toHalfFloat(t[i]);
    const tx = new THREE.DataTexture(half, T, T, THREE.RedFormat, THREE.HalfFloatType); tx.minFilter = tx.magFilter = THREE.LinearFilter; tx.needsUpdate = true; G.uFrontH.value = tx;
    // paylaşılan indeksler: adım 1,2,4,8 + etek
    const n = F_CH + 1, base = n * n, ring = []; for (let i = 0; i < F_CH; i++) ring.push(i); for (let i = 0; i < F_CH; i++) ring.push(i * n + F_CH); for (let i = F_CH; i > 0; i--) ring.push(F_CH * n + i); for (let i = F_CH; i > 0; i--) ring.push(i * n);
    const index = [1, 2, 4, 8].map((s) => { const o = []; for (let j = 0; j < F_CH; j += s) for (let i = 0; i < F_CH; i += s) { const a = j * n + i, b = a + s, c = a + s * n, d = c + s; o.push(a, c, b, b, c, d); } for (let i = 0; i < ring.length; i += s) { const a = ring[i], b = ring[(i + s) % ring.length], A = base + i, B = base + (i + s) % ring.length; o.push(a, b, A, b, B, A); } return new THREE.BufferAttribute(new Uint16Array(o), 1); });
    for (let cz = 0; cz < F_N; cz++) for (let cx = 0; cx < F_N; cx++) {
      const pos = new Float32Array((base + ring.length) * 3), nor = new Float32Array(pos.length); let mn = 1e9, mx = -1e9; const X = F0 + (cx + 0.5) * F_CH * F_STEP, Z = F0 + (cz + 0.5) * F_CH * F_STEP;
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const gi = cx * F_CH + i, gj = cz * F_CH + j, k = (j * n + i) * 3, y = fh[gj * FN + gi], l = fh[gj * FN + Math.max(0, gi - 1)], r = fh[gj * FN + Math.min(FN - 1, gi + 1)], u = fh[Math.max(0, gj - 1) * FN + gi], d = fh[Math.min(FN - 1, gj + 1) * FN + gi]; mn = Math.min(mn, y); mx = Math.max(mx, y);
        pos[k] = (i - F_CH / 2) * F_STEP; pos[k + 1] = y; pos[k + 2] = (j - F_CH / 2) * F_STEP; const nx = l - r, nz = u - d, q = Math.hypot(nx, 4, nz); nor[k] = nx / q; nor[k + 1] = 4 / q; nor[k + 2] = nz / q; }
      if (mx < -13) continue; ring.forEach((a, i) => { const k = (base + i) * 3; pos[k] = pos[a * 3]; pos[k + 1] = pos[a * 3 + 1] - 5; pos[k + 2] = pos[a * 3 + 2]; nor[k] = nor[a * 3]; nor[k + 1] = nor[a * 3 + 1]; nor[k + 2] = nor[a * 3 + 2]; });
      const g = [0, 1, 2, 3].map((l) => { const q = new THREE.BufferGeometry(); q.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, (mn + mx) / 2, 0), 100); return q; }), pa = new THREE.BufferAttribute(pos, 3), na = new THREE.BufferAttribute(nor, 3); g.forEach((q, l) => { q.setAttribute('position', pa); q.setAttribute('normal', na); q.setIndex(index[l]); });
      const m = mkMesh(g[0], X, Z); m.castShadow = mx > 5; m.name = 'cephe'; fChunks.push({ m, g, x: X, z: Z, y: (mn + mx) / 2, node: occ.add({ x: X, y: (mn + mx) / 2, z: Z, hx: 56, hy: (mx - mn) / 2 + 0.5, hz: 56, flat: true, land: true }), props: null });
    }
  }
  /** Parçanın kutusunu üstündeki dekorların tepesine dek uzatır; dekorlar aynı düğümle elenir. */
  const frontNode = (x, z, top) => { const c = fChunks.find((q) => Math.abs(q.x - x) <= 56.01 && Math.abs(q.z - z) <= 56.01); if (!c) return null; if (!c.props) c.props = occ.add({ x: c.x, y: c.node.y, z: c.z, hx: 62, hy: c.node.hy, hz: 62 }); const t = Math.max(c.props.y + c.props.hy, top); const b = c.node.y - c.node.hy; occ.set(c.props, c.x, (t + b) / 2, c.z, 62, (t - b) / 2, 62); return c.props; };

  function update(cam, lodMul) {
    let budget = lite ? 2 : 5; // kare başına kurulacak parça
    for (const I of islands.values()) { const d = Math.max(0, Math.hypot(I.x - cam.x, I.z - cam.z, cam.y * 0.7) - 0), was = I.near; I.dist = d; I.near = d < (was ? NEAR_OUT : NEAR_IN) * Math.max(lite ? 0.55 : 0.7, lodMul);
      if (I.near && I.dirty.size) { for (const i of I.dirty) { if (budget-- <= 0) break; buildChunk(I, i); } }
      if (I.farDirty && (!I.near || !I.far) && budget > 0) { budget--; I.farDirty = false; const g = cellMesh(I.cells, -1, -1, GRID + 1, GRID + 1, 2); if (I.far) { I.far.geometry.dispose(); I.far.geometry = g; } else I.far = mkMesh(g, I.x, I.z); }
      const near = I.near && (!I.dirty.size || I.built); if (I.near && !I.dirty.size) I.built = true; if (!I.near && !I.far) I.farDirty = true; I.showNear = near || (!I.far && I.near);
      if (I.near) I.idle = 0; else if (I.built && (I.idle = (I.idle || 0) + 1) > 1800) { I.built = false; for (let i = 0; i < I.chunks.length; i++) { if (I.chunks[i]) { I.chunks[i].geometry.dispose(); group.remove(I.chunks[i]); I.chunks[i] = null; } if (I.nodes[i]) { occ.remove(I.nodes[i]); I.nodes[i] = null; } I.dirty.add(i); } } }
    for (const c of fChunks) { const d = Math.hypot(Math.max(0, Math.abs(c.x - cam.x) - 56), Math.max(0, Math.abs(c.z - cam.z) - 56), cam.y - c.y) / lodMul; const l = lite ? (d < 110 ? 1 : d < 420 ? 2 : 3) : d < 130 ? 0 : d < 380 ? 1 : d < 1000 ? 2 : 3; if (c.m.geometry !== c.g[l]) c.m.geometry = c.g[l]; }
  }
  /** Occlusion/frustum sonucuna göre görünürlük */
  function applyVisibility() { for (const I of islands.values()) { const s = I.node.show; if (I.far) I.far.visible = s && !I.showNear; for (let i = 0; i < I.chunks.length; i++) { const m = I.chunks[i]; if (m) m.visible = s && I.showNear && I.nodes[i].show; if (I.nodes[i]) I.nodes[i].skip = !s || !I.showNear; } } for (const c of fChunks) c.m.visible = c.node.show; }
  const shadowVisibility = (cx, cz, r) => { for (const c of fChunks) c.m.visible = c.m.castShadow && Math.hypot(c.x - cx, c.z - cz) < r + 90; };
  const flush = () => { for (const I of islands.values()) { if (I.farDirty) { I.farDirty = false; const g = cellMesh(I.cells, -1, -1, GRID + 1, GRID + 1, 2); if (I.far) { I.far.geometry.dispose(); I.far.geometry = g; } else I.far = mkMesh(g, I.x, I.z); } if (I.near) for (const i of [...I.dirty]) buildChunk(I, i); } };
  return { mat, group, islands, setNation, clear() { for (const I of [...islands.values()]) remove(I); }, remove: (id) => { const I = islands.get(id); if (I) remove(I); }, update, updateFills, applyVisibility, shadowVisibility, flush, buildFrontRow, finishFront, frontRows: FN, frontNode, fChunks };
}
