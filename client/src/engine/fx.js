// Efektler. Parçacıklar durumsuzdur: CPU yalnız doğuş verisini halka arabelleğe yazar, hareketi köşe gölgelendiricisi hesaplar.
// İki çizim çağrısı: (1) atlaslı parçacıklar (toplamalı + alfa tek harmanda), (2) mermi izleri / şerit parçaları.
import * as THREE from 'three';
import { WEAPONS } from '../../../shared/config.js';
import { G, GLSL_FOG, GLSL_GROUND, GLSL_WAVES } from './shaderlib.js';
import { SPR } from './textures.js';

const rnd = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
const S = 24; // parçacık başına float: A pos,t0 | B vel,ömür | C boy0,boy1,sürtünme,yerçekimi | D renk0,alfa | E renk1,toplamalı | F sprite,açı,dönüş,bayrak
const SG = 16; // parça: A o,t0 | B v,ömür | C yerçekimi,kuyruk sn,genişlik,kip | D renk,yoğunluk

export function createFx(scene, pipeline, settings, atlas, ground) {
  const cap = 12288, segCap = 3072; let head = 0, segHead = 0, lo = 1e9, hi = -1, wrap = false, slo = 1e9, shi = -1, swrap = false, now = 0;
  const data = new Float32Array(cap * S), seg = new Float32Array(segCap * SG);
  for (let i = 0; i < cap; i++) data[i * S + 3] = -1e6; for (let i = 0; i < segCap; i++) seg[i * SG + 3] = -1e6;

  const mkGeo = (arr, stride, n, verts, index, names) => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(verts), 3)); g.setIndex(index); const b = new THREE.InstancedInterleavedBuffer(arr, stride, 1); b.setUsage(THREE.DynamicDrawUsage); names.forEach((nm, i) => g.setAttribute(nm, new THREE.InterleavedBufferAttribute(b, 4, i * 4))); g.instanceCount = 0; return [g, b, n]; };
  const [pg, pb] = mkGeo(data, S, cap, [-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], [0, 1, 2, 0, 2, 3], ['aA', 'aB', 'aC', 'aD', 'aE', 'aF']);
  const [sg, sb] = mkGeo(seg, SG, segCap, [0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0], [0, 1, 2, 0, 2, 3], ['aA', 'aB', 'aC', 'aD']);
  const uniforms = { ...G, tAtlas: { value: atlas } };
  // Ön çarpımlı harman: çıktı = renk + hedef*(1-a) ; toplamalı parçacıkta a=0
  const blend = { transparent: true, depthWrite: false, depthTest: true, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, side: THREE.DoubleSide };
  const pMat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms, ...blend,
    vertexShader: /* glsl */`precision highp float; in vec4 aA,aB,aC,aD,aE,aF; out vec2 vUv; out vec4 vC; out float vAdd; uniform float uTime; uniform vec3 uAmbient, uSunColor; ${GLSL_FOG} ${GLSL_GROUND} ${GLSL_WAVES}
      void main(){ float t=uTime-aA.w, life=aB.w, u=t/life; if(t<0.||u>=1.){ gl_Position=vec4(2.,2.,2.,1.); return; }
        float k=aC.z; vec3 trav=k>.01?aB.xyz*(1.-exp(-k*t))/k:aB.xyz*t; vec3 p=aA.xyz+trav; float drop=.5*9.81*aC.w*t*t; if(k>.01) drop=9.81*aC.w*(t-(1.-exp(-k*t))/k)/k; p.y-=drop;
        float size=mix(aC.x,aC.y,1.-(1.-u)*(1.-u)); float flag=aF.w; float a=aF.y+aF.z*t; float c=cos(a), s=sin(a); vec2 q=mat2(c,s,-s,c)*position.xy*size; vec3 w; vec3 rel;
        if(flag>.5&&flag<1.5){ float gy=groundY(p.xz); vec3 n; if(gy<.0) p.y=waveOffset(p.xz,waveAtt(gy),0.,n).y+.12; w=p+vec3(q.x,0.,q.y); }
        else { vec3 f=normalize(cameraPosition-p), r=normalize(cross(vec3(0,1,0),f)), up=cross(f,r);
          if(flag>1.5){ vec3 v=aB.xyz*exp(-k*t)-vec3(0.,9.81*aC.w*t,0.); float sp=length(v); vec3 d=v/max(sp,.01); vec3 sd=normalize(cross(d,f)); w=p+d*position.y*size*(1.+sp*.07)+sd*position.x*size*.35; } else w=p+r*q.x+up*q.y; }
        vec4 cp=projectionMatrix*viewMatrix*vec4(w,1.); if(flag>.5&&flag<1.5){ vec4 c2=projectionMatrix*viewMatrix*vec4(w+normalize(cameraPosition-w)*min(3.,length(cameraPosition-w)*.2),1.); cp.z=c2.z/c2.w*cp.w; } gl_Position=cp;
        float al=smoothstep(0.,min(.08,.04/life+.01),u)*pow(1.-u,1.25)*aD.w; vec3 col=mix(aD.rgb,aE.rgb,smoothstep(0.,.55,u)); vAdd=aE.w; if(vAdd<.5&&flag!=3.) col*=uAmbient*.8+uSunColor*.19;
        rel=w-cameraPosition; float fk=fogKeep(rel); al*=mix(1.,smoothstep(.2,1.6,length(rel)),step(size,30.)); if(vAdd>.5) col*=fk; else col=applyFog(col,rel); vC=vec4(col,al);
        float sp=aF.x; vUv=(vec2(mod(sp,4.),floor(sp*.25))+position.xy+.5)*vec2(.25,.5); }`,
    fragmentShader: 'precision highp float; in vec2 vUv; in vec4 vC; in float vAdd; uniform sampler2D tAtlas; out vec4 o; void main(){ vec4 t=texture(tAtlas,vUv); float a=t.a*vC.a; if(a<.003) discard; o=vec4(t.rgb*vC.rgb*a, a*(1.-vAdd)); }' });
  const sMat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms, ...blend,
    vertexShader: /* glsl */`precision highp float; in vec4 aA,aB,aC,aD; out vec2 vP; out vec4 vC; out float vAdd; uniform float uTime; uniform vec3 uAmbient,uSunColor; ${GLSL_FOG}
      void main(){ float t=uTime-aA.w; if(t<0.||t>=aB.w){ gl_Position=vec4(2.,2.,2.,1.); return; } vec3 a,b; float w=aC.z, al=aD.w; vAdd=1.; vec3 col=aD.rgb;
        if(aC.w<.5){ float t1=max(t-aC.y,0.); a=aA.xyz+aB.xyz*t1-vec3(0.,4.905*aC.x*t1*t1,0.); b=aA.xyz+aB.xyz*t-vec3(0.,4.905*aC.x*t*t,0.); }
        else { a=aA.xyz; b=aA.xyz+aB.xyz; float u=t/aB.w; al*=(1.-u)*(1.-u); w*=1.+aC.x*u; vAdd=step(1.5,aC.w); if(vAdd<.5) col*=uAmbient+uSunColor*.3; }
        vec3 p=mix(a,b,position.x), f=cameraPosition-p; float d=length(f); vec3 sd=cross(b-a,f); float sl=length(sd); sd=sl>1e-5?sd/sl:vec3(0.,1.,0.); float ww=max(w,d*.00075); al*=mix(1.,w/ww,.55); p+=sd*position.y*ww;
        if(vAdd>.5) col*=fogKeep(-f); else col=applyFog(col,-f); vC=vec4(col,al); vP=vec2(position.x,position.y); if(aC.w>.5) vP.x=.75; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`,
    fragmentShader: 'precision highp float; in vec2 vP; in vec4 vC; in float vAdd; out vec4 o; void main(){ float e=1.-vP.y*vP.y; float a=vC.a*e*smoothstep(0.,.7,vP.x); vec3 c=vC.rgb*(vAdd>.5?1.+e*e*1.5:1.); o=vec4(c*a,a*(1.-vAdd)); }' });
  const pm = new THREE.Mesh(pg, pMat), sm = new THREE.Mesh(sg, sMat); for (const m of [pm, sm]) { m.frustumCulled = false; m.matrixAutoUpdate = false; scene.add(m); } pm.renderOrder = 40; sm.renderOrder = 41; pm.name = 'parcacik'; sm.name = 'iz';

  // ---- doğuş ----
  let used = 0, sUsed = 0, until = -1, sUntil = -1; // şimdiye dek yazılan aralık ve son parçacığın bitişi
  function part(x, y, z, vx, vy, vz, life, s0, s1, drag, grav, col, alpha, col2, add, spr, spin = 0.6, flag = 0, delay = 0) {
    const o = head * S; data[o] = x; data[o + 1] = y; data[o + 2] = z; data[o + 3] = now + delay; data[o + 4] = vx; data[o + 5] = vy; data[o + 6] = vz; data[o + 7] = life; data[o + 8] = s0; data[o + 9] = s1; data[o + 10] = drag; data[o + 11] = grav;
    data[o + 12] = col[0]; data[o + 13] = col[1]; data[o + 14] = col[2]; data[o + 15] = alpha; data[o + 16] = col2[0]; data[o + 17] = col2[1]; data[o + 18] = col2[2]; data[o + 19] = add; data[o + 20] = spr; data[o + 21] = flag === 2 ? 0 : Math.random() * 6.283; data[o + 22] = (Math.random() - 0.5) * 2 * spin; data[o + 23] = flag;
    if (head >= used) used = head + 1; if (now + delay + life > until) until = now + delay + life; lo = Math.min(lo, head); hi = Math.max(hi, head); head = (head + 1) % (pipeline.q.particles < cap ? pipeline.q.particles : cap); if (head === 0) wrap = true;
  }
  function segment(ox, oy, oz, vx, vy, vz, life, g, tail, w, mode, col, a) {
    const o = segHead * SG; seg[o] = ox; seg[o + 1] = oy; seg[o + 2] = oz; seg[o + 3] = now; seg[o + 4] = vx; seg[o + 5] = vy; seg[o + 6] = vz; seg[o + 7] = life; seg[o + 8] = g; seg[o + 9] = tail; seg[o + 10] = w; seg[o + 11] = mode; seg[o + 12] = col[0]; seg[o + 13] = col[1]; seg[o + 14] = col[2]; seg[o + 15] = a; if (segHead >= sUsed) sUsed = segHead + 1; if (now + life > sUntil) sUntil = now + life; slo = Math.min(slo, segHead); shi = Math.max(shi, segHead); segHead = (segHead + 1) % segCap; if (segHead === 0) swrap = true;
  }
  const FIRE = [9, 4.2, 1.1], FIRE2 = [2.6, 0.55, 0.08], HOT = [14, 9, 4.5], SMOKE = [0.16, 0.15, 0.145], SMOKE2 = [0.32, 0.31, 0.30], WHITE = [0.95, 0.97, 1], GREY = [0.62, 0.62, 0.62], SAND = [0.78, 0.66, 0.47], WATER = [0.86, 0.94, 1], CONC = [0.66, 0.64, 0.6], SPARK = [11, 6, 2], DARK = [0.09, 0.08, 0.07], RED = [0.42, 0.03, 0.02], FLARE = [16, 11, 7];
  const density = () => settings.v.particles, N = (n) => Math.max(1, Math.round(n * density()));

  // ---- ışık havuzu ----
  const lights = []; function configure() { while (lights.length < pipeline.q.lights) { const l = new THREE.PointLight(0xffa050, 0, 100, 1.6); l.castShadow = false; l.userData = { t: 0, life: 1, p: 0 }; scene.add(l); lights.push(l); } while (lights.length > pipeline.q.lights) scene.remove(lights.pop()); used = Math.min(used, pipeline.q.particles); if (head >= pipeline.q.particles) head = 0; }
  function light(x, y, z, power, life, r) { let b = null; for (const l of lights) { const v = l.userData.p * Math.max(0, 1 - l.userData.t / l.userData.life); if (!b || v < b.v) b = { l, v }; } if (!b || b.v > power) return; const l = b.l, u = l.userData; u.t = 0; u.life = life; u.p = power; l.position.set(x, y, z); l.distance = r; }

  const cam = new THREE.Vector3(); const dist = (p) => Math.hypot(p[0] - cam.x, p[1] - cam.y, p[2] - cam.z);
  const fx = { shake: 0, part, segment, configure };
  const arr = (p) => (Array.isArray(p) ? p : [p.x, p.y, p.z]);

  // ---- silah ----
  const T = { bullet: [HOT, 0.03, 0.035], shell: [[13, 6, 2], 0.07, 0.03] };
  /** Sunucudaki balistiğin aynısı: p += v dt ; v.y -= 9.81*gravity*dt. İz zeminde biter (fx.block: ek engel sorgusu). */
  fx.shot = ({ o, d, v, w }) => {
    const W = WEAPONS[w]; if (!W || W.kind === 'missile' || W.kind === 'bomb' || W.kind === 'torpedo') return; const sp = v || W.speed, g = W.gravity ?? 1, [ox, oy, oz] = arr(o), [dx, dy, dz] = arr(d); let life = Math.min(6, (W.range * 1.3) / sp);
    const vx = dx * sp, vy = dy * sp, vz = dz * sp, step = life / 28; for (let i = 1; i <= 28; i++) { const t = i * step, x = ox + vx * t, y = oy + vy * t - 4.905 * g * t * t, z = oz + vz * t; if (y < 0 || (y < 60 && y < ground(x, z))) { life = t; break; } }
    const cut = fx.block?.(ox, oy, oz, vx, vy, vz, g, life); if (cut > 0) life = Math.min(life, cut);
    if (W.kind === 'rocket') { rockets.push({ x: ox, y: oy, z: oz, vx, vy, vz, g, t: 0, life, acc: 0 }); return; }
    const [col, wd, tail] = T[W.kind], big = W.dmg > 300 ? 2.2 : 1; segment(ox, oy, oz, vx, vy, vz, life, g, tail * (big > 1 ? 1.4 : 1), wd * big, 0, col, 1);
  };
  const rockets = [];
  fx.muzzle = (pos, dir, w) => {
    const W = WEAPONS[w] || WEAPONS.rifle, p = arr(pos), d = arr(dir), k = W.kind === 'bullet' ? (W.dmg > 30 ? 0.8 : 0.45) : W.kind === 'shell' ? (W.dmg > 300 ? 3.4 : 1.1) : 1.6, D = dist(p); if (D > 3500) return;
    part(p[0] + d[0] * k * 0.4, p[1] + d[1] * k * 0.4, p[2] + d[2] * k * 0.4, d[0] * 2, d[1] * 2, d[2] * 2, 0.06 + k * 0.02, k * 1.1, k * 1.7, 0, 0, HOT, 1, FIRE, 1, SPR.flash, 0);
    if (k > 1 || Math.random() < 0.35) for (let i = N(k > 3 ? 14 : k > 1 ? 3 : 1); i > 0; i--) { const s = rnd(2, 10) * k * 0.6; part(p[0] + d[0] * k * 0.5, p[1] + d[1] * k * 0.5, p[2] + d[2] * k * 0.5, d[0] * s + rnd(-1, 1) * k, d[1] * s + rnd(-0.4, 1) * k, d[2] * s + rnd(-1, 1) * k, rnd(0.5, 1.4) * Math.sqrt(k), k * 0.4, k * rnd(1.4, 2.6), 3, -0.02, GREY, 0.28, SMOKE2, 0, SPR.smoke); }
    if (k > 0.9) light(p[0], p[1], p[2], 60 * k * k, 0.09, 26 * k); if (k > 3) { fx.dust([p[0], ground(p[0], p[2]), p[2]], 2); fx.addShake(p, 0.5); }
  };
  fx.hit = (pos, k, w) => {
    const p = arr(pos), D = dist(p); if (D > 1800) return; const W = WEAPONS[w], b = W && W.dmg > 40 ? 1.7 : 1;
    if (k === 'flesh') { for (let i = N(6); i > 0; i--) part(p[0], p[1], p[2], rnd(-1.4, 1.4), rnd(0, 1.8), rnd(-1.4, 1.4), rnd(0.25, 0.5), 0.08, 0.34, 2, 0.6, RED, 0.75, RED, 0, SPR.splash); return; }
    if (k === 'metal') { part(p[0], p[1], p[2], 0, 0, 0, 0.08, 0.5 * b, 0.9 * b, 0, 0, HOT, 1, FIRE, 1, SPR.flash, 0); for (let i = N(9 * b); i > 0; i--) part(p[0], p[1], p[2], rnd(-9, 9), rnd(-1, 9), rnd(-9, 9), rnd(0.2, 0.6), 0.11, 0.04, 1.2, 1, SPARK, 1, FIRE2, 1, SPR.spark, 0, 2); return; }
    if (k === 'water') { fx.splash(p, 0.7 * b); return; }
    const c = k === 'building' ? CONC : SAND; for (let i = N(6 * b); i > 0; i--) part(p[0], p[1], p[2], rnd(-1.6, 1.6) * b, rnd(0.8, 4) * b, rnd(-1.6, 1.6) * b, rnd(0.4, 1), 0.15 * b, rnd(0.7, 1.5) * b, 3.4, 0.25, c, 0.6, c, 0, SPR.smoke); for (let i = N(4 * b); i > 0; i--) part(p[0], p[1], p[2], rnd(-3, 3), rnd(2, 6), rnd(-3, 3), rnd(0.4, 0.8), 0.08, 0.06, 0.3, 1, k === 'building' ? CONC : [0.4, 0.32, 0.22], 1, DARK, 0, SPR.chunk, 8);
    if (k === 'building') for (let i = N(3); i > 0; i--) part(p[0], p[1], p[2], rnd(-6, 6), rnd(0, 6), rnd(-6, 6), 0.25, 0.08, 0.03, 1, 1, SPARK, 1, FIRE2, 1, SPR.spark, 0, 2);
  };
  /** r: etki yarıçapı (m) ; k: ground|water|air|vehicle|building */
  fx.boom = (pos, r = 6, k = 'ground') => {
    const p = arr(pos), D = dist(p); if (D > 6000) return; const s = Math.max(0.35, r / 8), q = D > 1500 ? 0.45 : 1, [x, y, z] = p; fx.addShake(p, Math.min(2.2, s * 0.9));
    if (k === 'water') { fx.splash(p, s * 3.2); part(x, y + 1, z, 0, 0, 0, 0.18, s * 4, s * 8, 0, 0, FIRE, 0.7, FIRE2, 1, SPR.dot, 0); light(x, y + 2, z, 220 * s, 0.25, 60 * s); for (let i = N(8 * q); i > 0; i--) part(x, y + rnd(2) * s, z, rnd(-3, 3) * s, rnd(3, 9) * s, rnd(-3, 3) * s, rnd(1.2, 2.6), s * 1.5, s * 5, 2, 0.05, GREY, 0.35, SMOKE2, 0, SPR.smoke); return; }
    part(x, y + s * 0.6, z, 0, 0, 0, 0.13, s * 7, s * 13, 0, 0, HOT, 1, FIRE, 1, SPR.dot, 0); part(x, y + s * 0.5, z, 0, 0, 0, 0.1, s * 5, s * 8, 0, 0, HOT, 1, FIRE, 1, SPR.flash, 0);
    for (let i = N(16 * q * Math.min(1.8, s)); i > 0; i--) { const a = rnd(6.283), e = rnd(-0.1, 1), v = rnd(3, 11) * s; part(x + rnd(-1, 1) * s, y + rnd(1) * s, z + rnd(-1, 1) * s, Math.cos(a) * v, e * v, Math.sin(a) * v, rnd(0.35, 0.9) * Math.sqrt(s), s * 1.6, s * rnd(3, 5.5), 3.4, -0.12, FIRE, 0.95, FIRE2, 1, SPR.smoke, 1.6); }
    for (let i = N(17 * q * Math.min(1.8, s)); i > 0; i--) { const a = rnd(6.283), v = rnd(1.5, 7) * s; part(x + rnd(-1, 1) * s, y + rnd(1.5) * s, z + rnd(-1, 1) * s, Math.cos(a) * v, rnd(1, 7) * s, Math.sin(a) * v, rnd(1.8, 4.5) * Math.sqrt(s), s * 2, s * rnd(5, 10), 1.9, -0.05, k === 'air' ? DARK : SMOKE, 0.72, SMOKE2, 0, SPR.smoke, 0.5, 0, 0.06); }
    for (let i = N(22 * q); i > 0; i--) { const a = rnd(6.283), v = rnd(8, 30) * Math.sqrt(s); part(x, y + 0.3, z, Math.cos(a) * v, rnd(2, 24) * Math.sqrt(s), Math.sin(a) * v, rnd(0.5, 1.5), 0.16 * Math.sqrt(s) + 0.05, 0.05, 0.8, 1, SPARK, 1, FIRE2, 1, SPR.spark, 0, 2); }
    if (k !== 'air') { const c = k === 'building' ? CONC : k === 'vehicle' ? DARK : SAND; part(x, y + 0.4, z, 0, 0, 0, 0.45, s * 2, s * 22, 0, 0, c, 0.5, c, 0, SPR.ring, 0, 1);
      for (let i = N(14 * q); i > 0; i--) { const a = rnd(6.283), v = rnd(6, 15) * s; part(x + Math.cos(a) * s, y + 0.3, z + Math.sin(a) * s, Math.cos(a) * v, rnd(0.4, 2) * s, Math.sin(a) * v, rnd(1.2, 2.8), s * 1.2, s * rnd(3.5, 6), 2.8, 0, c, 0.42, c, 0, SPR.smoke); }
      for (let i = N(12 * q); i > 0; i--) { const a = rnd(6.283), v = rnd(4, 15) * Math.sqrt(s); part(x, y + 0.5, z, Math.cos(a) * v, rnd(7, 19) * Math.sqrt(s), Math.sin(a) * v, rnd(1, 2.4), rnd(0.15, 0.5) * Math.sqrt(s), rnd(0.12, 0.3), 0.2, 1, k === 'vehicle' ? DARK : [0.3, 0.25, 0.19], 1, DARK, 0, SPR.chunk, 9); } }
    else part(x, y, z, 0, 0, 0, 0.35, s * 3, s * 20, 0, 0, WHITE, 0.35, WHITE, 0, SPR.ring, 0);
    if (s > 2 && k !== 'air') for (let i = N(10); i > 0; i--) part(x + rnd(-1, 1) * s, y + s * rnd(1, 3), z + rnd(-1, 1) * s, rnd(-1, 1), rnd(6, 11) * s * 0.7, rnd(-1, 1), rnd(3, 6), s * 3, s * rnd(7, 11), 1.1, -0.02, SMOKE, 0.6, SMOKE2, 0, SPR.smoke, 0.3, 0, 0.15);
    light(x, y + s * 1.5, z, 500 * s * s, 0.38, 55 * Math.sqrt(s) + 30);
  };
  /** Su sütunu ve halka */
  fx.splash = (pos, s = 1) => { const p = arr(pos), D = dist(p); if (D > 3500) return; const y = Math.max(p[1], 0);
    for (let i = N(5 + 5 * Math.min(3, s)); i > 0; i--) part(p[0] + rnd(-0.3, 0.3) * s, y, p[2] + rnd(-0.3, 0.3) * s, rnd(-1.3, 1.3) * s, rnd(4, 9.5) * Math.sqrt(s) * 1.25, rnd(-1.3, 1.3) * s, rnd(0.8, 1.35) * Math.sqrt(s), 0.5 * s, rnd(1.6, 2.7) * s, 0.6, 1, WATER, 0.8, WATER, 0, SPR.splash, 0.4);
    for (let i = N(7 * Math.min(2, s)); i > 0; i--) { const a = rnd(6.283), v = rnd(2, 5) * s; part(p[0], y + 0.1, p[2], Math.cos(a) * v, rnd(1, 4) * Math.sqrt(s), Math.sin(a) * v, rnd(0.5, 1), 0.3 * s, 1.3 * s, 1.5, 0.8, WATER, 0.6, WATER, 0, SPR.smoke); }
    part(p[0], 0, p[2], 0, 0, 0, 1.9, s * 1.4, s * 9, 0, 0, WHITE, 0.5, WHITE, 0, SPR.ring, 0, 1); part(p[0], 0, p[2], 0, 0, 0, 4, s * 2, s * 6.5, 0, 0, WHITE, 0.6, WHITE, 0, SPR.foam, 0.05, 1); };
  fx.dust = (pos, s = 1) => { const p = arr(pos); if (dist(p) > 1200) return; for (let i = N(5 * Math.min(3, s)); i > 0; i--) { const a = rnd(6.283), v = rnd(0.6, 3) * s; part(p[0], p[1] + 0.2, p[2], Math.cos(a) * v, rnd(0.3, 1.4) * s, Math.sin(a) * v, rnd(0.9, 2.2), 0.5 * s, rnd(1.6, 3) * s, 2, -0.01, SAND, 0.34, SAND, 0, SPR.smoke); } };
  const flares = []; fx.flare = (pos, vel) => { const p = arr(pos), v = arr(vel); part(p[0], p[1], p[2], v[0], v[1], v[2], 4, 3.2, 1.6, 0.9, 0.55, FLARE, 1, [9, 4, 1.4], 1, SPR.dot, 0); part(p[0], p[1], p[2], v[0], v[1], v[2], 4, 1.4, 0.8, 0.9, 0.55, HOT, 1, HOT, 1, SPR.flash, 9); flares.push({ p, v, t: 0, a: 0 }); light(p[0], p[1], p[2], 90, 0.7, 60); };

  // ---- izler ----
  // kind: aralık m, ömür, boy0, boy1, alfa, renk
  const TR = { missile: { gap: 5, life: 4.5, s0: 1.5, s1: 8, a: 0.55, core: [0.55, 9, 2.6, 0.6], c: WHITE, c2: GREY, fire: 1.2 }, rocket: { gap: 4, life: 2, s0: 0.5, s1: 3, a: 0.4, core: [0.22, 8, 1.3, 0.55], c: WHITE, c2: GREY, fire: 0.7 }, smoke: { gap: 3, life: 3.2, s0: 1.2, s1: 6, a: 0.55, c: SMOKE, c2: SMOKE2, up: 1.5, time: 0.06 }, fire: { gap: 2.4, life: 3.2, s0: 2, s1: 9, a: 0.7, c: DARK, c2: SMOKE2, up: 2.5, time: 0.05, fire: 2.4 }, contrail: { seg: 1, gap: 14, life: 1.7, w: 0.09, a: 0.5 }, wake: { gap: 5, life: 9, time: 0.5 } };
  const trails = new Set(), wp = new THREE.Vector3();
  fx.trail = (obj, kind) => { const t = { obj, k: TR[kind] || TR.smoke, kind, power: 1, x: 0, y: 0, z: 0, first: true, acc: 0, tm: 0, dead: false }; trails.add(t); return { stop() { t.dead = true; }, setPower(p) { t.power = Math.max(0, Math.min(1, p)); } }; };
  function stepTrail(t, dt) {
    if (t.dead) { trails.delete(t); return; } if (t.power <= 0.01) { t.first = true; return; } t.obj.getWorldPosition(wp); const { x, y, z } = wp, k = t.k; if (t.first) { t.first = false; t.x = x; t.y = y; t.z = z; return; }
    const dx = x - t.x, dy = y - t.y, dz = z - t.z, d = Math.hypot(dx, dy, dz); if (d > 400) { t.x = x; t.y = y; t.z = z; return; } const D = Math.hypot(x - cam.x, y - cam.y, z - cam.z); if (D > 5000) { t.x = x; t.y = y; t.z = z; return; } const lod = D > 1200 ? 2.5 : D > 400 ? 1.5 : 1;
    if (k.seg) { if (d < k.gap * lod * 0.6) return; segment(t.x, t.y, t.z, dx, dy, dz, k.life, 7, 0, k.w, 1, WHITE, k.a * t.power); t.x = x; t.y = y; t.z = z; return; }
    if (t.kind === 'wake') { t.acc += d; const vx = dx / Math.max(dt, 1e-3), vz = dz / Math.max(dt, 1e-3), v = Math.hypot(vx, vz), size = (t.obj.userData?.size?.[0] || t.obj.userData?.width || 5); const gap = Math.max(1.5, size * 0.42) * lod; if (v > 0.8 && t.acc > gap) { t.acc = 0; const p = t.power, nx = -vz / v, nz = vx / v, back = (t.obj.userData?.size?.[2] || 0) * 0.42, ox = x - vx / v * back, oz = z - vz / v * back; // kıçtan çıkar: açık güverteye köpük çizilmesin
        part(ox, 0, oz, 0, 0, 0, 7 + size * 0.35, size * 0.9, size * 2.4, 0, 0, WHITE, 0.6 * p, WHITE, 0, SPR.foam, 0.06, 1); for (const s of [-1, 1]) { part(ox + nx * s * size * 0.45, 0, oz + nz * s * size * 0.45, nx * s * v * 0.11, 0, nz * s * v * 0.11, 5 + size * 0.2, size * 0.5, size * 1.5, 0.1, 0, WHITE, 0.5 * p, WHITE, 0, SPR.foam, 0.1, 1); } } t.x = x; t.y = y; t.z = z; return; }
    if (k.core && d > 0.5) segment(t.x, t.y, t.z, dx, dy, dz, k.core[2], k.core[1], 0, k.core[0], 1, k.c, k.core[3] * t.power);
    t.tm += dt; const gap = k.gap * lod; let n = Math.min(14, Math.floor((t.acc + d) / gap)); if (n < 1 && k.time && t.tm > k.time * lod) n = 1; if (n < 1) { t.acc += d; t.x = x; t.y = y; t.z = z; return; } t.acc = 0; t.tm = 0; const g = lod * Math.max(1, d / (n * k.gap * 1.6));
    for (let i = 0; i < n; i++) { const u = (i + Math.random()) / n; part(t.x + dx * u, t.y + dy * u, t.z + dz * u, rnd(-0.6, 0.6), rnd(-0.3, 0.6) + (k.up || 0), rnd(-0.6, 0.6), k.life * rnd(0.75, 1.15), k.s0 * g, k.s1 * g * rnd(0.8, 1.2), 0.8, 0, k.c, k.a * t.power, k.c2, 0, SPR.smoke, 0.5); }
    if (k.fire) part(x, y, z, 0, k.up || 0, 0, t.kind === 'fire' ? 0.5 : 0.07, k.fire * 1.3, k.fire * (t.kind === 'fire' ? 0.8 : 1.6), 0, 0, FIRE, t.power, FIRE2, 1, t.kind === 'fire' ? SPR.smoke : SPR.dot, 2); t.x = x; t.y = y; t.z = z;
  }

  /** Hasarlı bina: hp oranına göre duman, çok düşükse ateş */
  fx.burn = (b, hp, dt, D) => { b.smoke -= dt * density(); if (b.smoke > 0) return; const heavy = hp < 0.3; b.smoke = (heavy ? 0.12 : 0.26) * (D > 700 ? 3 : 1); const k = D > 700 ? 1.7 : 1, x = b.x + Math.cos(b.seed) * 3, z = b.z + Math.sin(b.seed) * 3, y = b.y + (b.top - 2.5) * 0.7; part(x + rnd(-1.5, 1.5), y, z + rnd(-1.5, 1.5), rnd(0.4, 1.6), rnd(2, 4), rnd(-0.5, 0.8), rnd(3, 6), 1.6 * k, rnd(6, 10) * k, 0.25, -0.01, heavy ? DARK : SMOKE, 0.55, SMOKE2, 0, SPR.smoke, 0.35); if (heavy) for (let i = 0; i < 2; i++) part(x + rnd(-2, 2), y - rnd(1.5), z + rnd(-2, 2), rnd(-0.4, 0.4), rnd(2, 4.5), rnd(-0.4, 0.4), rnd(0.4, 0.9), 2.2, 0.8, 0.5, -0.1, FIRE, 0.9, FIRE2, 1, SPR.smoke, 2); };
  /** Baca dumanı (enerji santrali, sanayi) */
  fx.chimney = (b, dt, D) => { b.puff = (b.puff ?? Math.random()) - dt * density(); if (b.puff > 0) return; b.puff = 0.42 * (D > 500 ? 2 : 1); const c = Math.cos(b.yaw), s = Math.sin(b.yaw); for (const a of b.stack) part(b.x + c * a.x + s * a.z, b.y + a.y, b.z - s * a.x + c * a.z, rnd(0.8, 1.6), rnd(1.6, 2.4), rnd(0, 0.6), rnd(4, 6), 0.7, rnd(4, 6.5), 0.18, -0.005, GREY, 0.2, GREY, 0, SPR.smoke, 0.3); };
  /** Kum dolgusu: ada yönünden kavisli kum jeti + köpük */
  let sprayAcc = 0; fx.fillSpray = (x, y, z, ix, iz, dt) => { if (Math.hypot(x - cam.x, z - cam.z) > 1300) return; sprayAcc += dt * 110 * density(); let n = Math.min(10, sprayAcc | 0); sprayAcc -= n; const dx = ix - x, dz = iz - z, l = Math.hypot(dx, dz) || 1, sx = x + dx / l * 24, sz = z + dz / l * 24, T0 = 2.3; for (; n > 0; n--) { const tx = x + rnd(-5, 5), tz = z + rnd(-5, 5), sy = 3.2; part(sx, sy, sz, (tx - sx) / T0, (Math.max(0, y) - sy) / T0 + 4.905 * T0, (tz - sz) / T0, T0 * rnd(0.95, 1.05), 0.7, 3.2, 0, 1, [0.6, 0.45, 0.27], 0.85, [0.66, 0.52, 0.34], 0, Math.random() < 0.5 ? SPR.smoke : SPR.splash, 1); if (Math.random() < 0.3) part(tx, 0, tz, 0, 0, 0, 2.6, 2, 7, 0, 0, [0.9, 0.85, 0.7], 0.5, WHITE, 0, SPR.foam, 0.2, 1); if (Math.random() < 0.22) part(tx, Math.max(0.3, y), tz, rnd(-2, 2), rnd(1, 4), rnd(-2, 2), rnd(0.7, 1.3), 0.8, 3, 1.5, 0.5, WATER, 0.5, SAND, 0, SPR.splash); } };
  /** Şimşek çatalı */
  fx.bolt = (x, z) => { let px = x + rnd(-150, 150), py = 900, pz = z + rnd(-150, 150); const n = 16; for (let i = 0; i < n; i++) { const u = (i + 1) / n, nx = x + rnd(-1, 1) * 60 * (1 - u) + (px - x) * 0.6, ny = 900 * (1 - u), nz = z + rnd(-1, 1) * 60 * (1 - u) + (pz - z) * 0.6; segment(px, py, pz, nx - px, ny - py, nz - pz, 0.28, 0, 0, 2.4, 2, [26, 30, 44], 1); if (i > 3 && Math.random() < 0.3) segment(nx, ny, nz, rnd(-90, 90), rnd(-110, -40), rnd(-90, 90), 0.2, 0, 0, 1.2, 2, [16, 19, 30], 0.8); px = nx; py = ny; pz = nz; } };
  fx.addShake = (p, a) => { const D = dist(p); fx.shake = Math.min(1.6, fx.shake + a * Math.max(0, 1 - D / (90 + a * 170)) ** 2); };

  fx.update = (dt, time, camera) => {
    now = time; cam.setFromMatrixPosition(camera.matrixWorld); fx.shake *= Math.exp(-dt * 4.2); if (fx.shake < 1e-3) fx.shake = 0;
    for (const l of lights) { const u = l.userData; u.t += dt; const k = Math.max(0, 1 - u.t / u.life); l.intensity = u.p * k * k; }
    for (const t of trails) stepTrail(t, dt);
    for (let i = flares.length - 1; i >= 0; i--) { const f = flares[i]; f.t += dt; f.a += dt; const e = Math.exp(-0.9 * f.t), s = (1 - e) / 0.9; if (f.a > 0.05 && f.t < 3.4) { f.a = 0; part(f.p[0] + f.v[0] * s, f.p[1] + f.v[1] * s - 9.81 * 0.55 * (f.t - s) / 0.9, f.p[2] + f.v[2] * s, 0, 0.4, 0, 2.4, 0.4, 2.4, 0.5, 0, WHITE, 0.42, GREY, 0, SPR.smoke); } if (f.t > 4) flares.splice(i, 1); }
    for (let i = rockets.length - 1; i >= 0; i--) { const r = rockets[i]; r.t += dt; const vy0 = r.vy; r.vy -= 9.81 * r.g * dt; const ox = r.x, oy = r.y, oz = r.z; r.x += r.vx * dt; r.y += (vy0 + r.vy) * 0.5 * dt; r.z += r.vz * dt; const d = Math.hypot(r.x - ox, r.y - oy, r.z - oz), n = Math.min(4, Math.ceil(d / 5)); segment(ox, oy, oz, r.x - ox, r.y - oy, r.z - oz, 1.3, 8, 0, 0.2, 1, WHITE, 0.5); for (let k = 0; k < n; k++) { const u = Math.random(); part(ox + (r.x - ox) * u, oy + (r.y - oy) * u, oz + (r.z - oz) * u, rnd(-0.5, 0.5), rnd(-0.2, 0.5), rnd(-0.5, 0.5), rnd(0.8, 1.7), 0.3, 1.9, 1, 0, WHITE, 0.45, GREY, 0, SPR.smoke); } part(r.x, r.y, r.z, 0, 0, 0, 0.06, 1.1, 1.5, 0, 0, HOT, 1, FIRE, 1, SPR.dot, 0); if (r.t >= r.life) rockets.splice(i, 1); }
  };
  /** Bu kare yazılan aralığı GPU'ya gönder */
  fx.flush = () => {
    if (hi >= 0) { pb.clearUpdateRanges(); if (wrap) pb.addUpdateRange(0, pipeline.q.particles * S); else pb.addUpdateRange(lo * S, (hi - lo + 1) * S); pb.needsUpdate = true; lo = 1e9; hi = -1; wrap = false; }
    if (shi >= 0) { sb.clearUpdateRanges(); if (swrap) sb.addUpdateRange(0, segCap * SG); else sb.addUpdateRange(slo * SG, (shi - slo + 1) * SG); sb.needsUpdate = true; slo = 1e9; shi = -1; swrap = false; }
    if (now > until) used = head = 0; if (now > sUntil) sUsed = segHead = 0; // hepsi söndü: baştan yaz, hiç çizme
    pg.instanceCount = used; sg.instanceCount = sUsed; pm.visible = used > 0; sm.visible = sUsed > 0;
  };
  configure(); return fx;
}
