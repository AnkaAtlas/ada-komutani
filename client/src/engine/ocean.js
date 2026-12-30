// Okyanus: kamera izleyen tek kutupsal ızgara, Gerstner dalgaları, derinliğe göre renk/saydamlık, kıyı köpüğü.
import * as THREE from 'three';
import { G, GLSL_FOG, GLSL_GROUND, GLSL_WAVES, WAVES } from './shaderlib.js';
import { GLSL_SKY } from './sky.js';
import { TIER } from './cheap.js';

// [yön açısı, dalga boyu m, genlik m, diklik]
const SET = [[0.35, 63, 0.30, 0.55], [1.15, 38, 0.19, 0.6], [-0.35, 23, 0.115, 0.65], [2.1, 13.5, 0.06, 0.7], [0.8, 8.1, 0.032, 0.7]];
const K = SET.map(([a, l, amp, s]) => { const k = 2 * Math.PI / l; return { x: Math.cos(a) * k, z: Math.sin(a) * k, k, amp, s, w: Math.sqrt(9.81 * k), dx: Math.cos(a), dz: Math.sin(a) }; });
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function createOcean(scene, tex) {
  const uniforms = { ...G, tWater: { value: tex.water }, tFoam: { value: tex.foam }, uSpacing: { value: 0.03 } };
  const mat = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, transparent: true, depthWrite: true, side: THREE.DoubleSide, fog: false, uniforms,
    vertexShader: /* glsl */`precision highp float; out vec3 vW; out vec3 vN; out float vH; uniform float uSpacing;
      ${GLSL_GROUND} ${GLSL_WAVES}
      void main(){ vec2 p=position.xz+cameraPosition.xz; float r=length(position.xz); float gy=r<4000.?groundY(p):-14.; vec3 n; vec3 o=waveOffset(p,waveAtt(gy),r*uSpacing,n);
        vec3 w=vec3(p.x,0.,p.y)+o; vW=w; vN=n; vH=o.y; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`,
    fragmentShader: /* glsl */`precision highp float; in vec3 vW; in vec3 vN; in float vH; out vec4 o;
      uniform sampler2D tWater, tFoam, uNoise; ${GLSL_GROUND} ${GLSL_FOG} ${GLSL_SKY} uniform float uSwell;
      void main(){ vec3 rel=vW-cameraPosition; float dist=length(rel); vec3 V=-rel/dist; vec2 p=vW.xz; float t=uTime;
        float gy=-14., near=0.; if(dist<6000.){ gy=groundY(p); if(dot(p,p)>250000.) near=smoothstep(.0,.42,cellsAt(islandAt(p)).g); } float depth=max(0.,vH-gy);
        vec2 n1=texture(tWater,p*.085+vec2(.021,.013)*t).xy-.5, n2=texture(tWater,p.yx*.031-vec2(.009,.012)*t).xy-.5, n3=texture(tWater,p*.0061+vec2(.0015,-.001)*t).xy-.5;
        float gust=texture(uNoise,p*.0009+t*.0011).r; float nearW=1./(1.+dist*.006), chop=(.5+.3*uSwell)*mix(.72,1.3,gust); vec2 n4=dist<90.?(texture(tWater,p.yx*.29+vec2(-.03,.024)*t).xy-.5)*(1.-dist/90.):vec2(0.); vec2 nn=(n4*.7+n1*.75*nearW+n2*.8*mix(1.,.55,smoothstep(200.,2500.,dist))+n3*.55)*chop;
        nn*=mix(.45,1.,smoothstep(0.,3.,depth)); vec3 N=normalize(vec3(vN.x+nn.x,vN.y+.15,vN.z+nn.y));
        bool under=!gl_FrontFacing; if(under) N=-N;
        float nv=max(dot(N,V),0.); float F=.02+.98*pow(1.-nv,5.); F*=mix(1.,.62,smoothstep(300.,3000.,dist));
        vec3 R=reflect(-V,N); R.y=abs(R.y)+.015; vec3 sky=skyBase(normalize(R)); float cl=smoothstep(.35,.75,texture(uNoise,R.xz/(R.y+.25)*.09).r)*uCloud; sky=mix(sky,(uFogColor*.9+uSunColor*.1),cl*.3)*mix(1.,.8,smoothstep(1.,2.6,uSwell));
        vec3 H=normalize(uSunDir+V); float rough=mix(.0035,.02,smoothstep(20.,2500.,dist)); float nh=max(dot(N,H),0.); float d=nh*nh*(rough-1.)+1.; rough*=mix(1.6,.8,gust); float spec=min(rough/(3.14159*d*d),420.)*.055*step(0.,uSunDir.y);
        vec3 light=uAmbient*.9+uSunColor*max(uSunDir.y,.05)*.34;
        float k=1.-exp(-depth*.42); float vd=depth*(1.-.72*near); vec3 body=mix(vec3(.12,.60,.57),mix(vec3(.02,.27,.34),vec3(.006,.072,.135),smoothstep(3.,13.,vd)),smoothstep(.2,5.,vd));
        body*=light; float crest=smoothstep(.05,1.1,vH/max(uSwell,.6)); body+=vec3(.015,.12,.12)*light*crest*crest*(.25+.75*pow(max(dot(V,-uSunDir)*.5+.5,0.),2.))*(1.-smoothstep(60.,420.,dist));
        // köpük: kıyıya koşan şeritler + dalga tepesi
        float fo=0.; if(dist<2500.){ vec2 fp=p*.09+nn*.18; float ft=texture(tFoam,fp+vec2(.01,.006)*t).r, ft2=texture(tFoam,p*.031-vec2(.006,.004)*t).r;
          float nz=texture(uNoise,p*.011).r; float band=.5+.5*sin(depth*3.1+t*1.15+nz*9.); float shore=smoothstep(2.3,.05,depth); float edge=smoothstep(.75,.0,depth);
          fo=shore*smoothstep(.62,.98,band)*(.25+ft*1.2)+edge*(.35+ft*.9); fo+=smoothstep(.72,1.15,vH/max(uSwell,.4)*1.25)*smoothstep(1.2,2.4,uSwell)*ft*ft2*3.2; fo+=smoothstep(1.4,2.6,uSwell)*smoothstep(.55,.8,nz)*ft*ft2*1.1;
          fo=clamp(fo,0.,1.)*(1.-smoothstep(1200.,2500.,dist)); }
        vec3 c=mix(body,sky,F)+uSunColor*spec*(1.-fo); c=mix(c,(uAmbient*1.0+uSunColor*max(uSunDir.y,.1)*.3)*vec3(.95,.99,1.),fo*.92);
        float a=clamp(max(k,F)+fo+spec*.2,0.,1.); a=mix(a,1.,smoothstep(9.,12.5,depth)); a*=smoothstep(.0,.12,depth); if(under){ c=body*1.6; a=max(a,.75); }
        if(a<.004) discard; o=vec4(applyFog(c,rel),a); }`,
  });
  // Patates modu: opak su (arka planı çizdirmez, sorgu kutularını da örter), tek dalgacık dokusu, dokusuz köpük
  if (TIER.potato) { mat.transparent = false; mat.fragmentShader = /* glsl */`precision highp float; in vec3 vW; in vec3 vN; in float vH; out vec4 o; uniform sampler2D tWater; ${GLSL_GROUND} ${GLSL_FOG} ${GLSL_SKY}
      void main(){ vec3 rel=vW-cameraPosition; float dist=length(rel); vec3 V=-rel/dist; vec2 p=vW.xz; float gy=dist<2600.?groundY(p):-14., depth=max(0.,vH-gy);
        vec2 nn=(texture(tWater,p.yx*.045-vec2(.009,.012)*uTime).xy-.5)*mix(.75,.3,smoothstep(40.,900.,dist)); vec3 N=normalize(vec3(vN.x+nn.x,vN.y+.15,vN.z+nn.y)); if(!gl_FrontFacing) N=-N;
        float nv=max(dot(N,V),0.), F=1.-nv; F*=F; F=(.02+.98*F*F*F)*mix(1.,.62,smoothstep(300.,3000.,dist)); vec3 R=reflect(-V,N); vec3 sky=mix(uFogColor,uZenith,1.-exp(-abs(R.y)*4.2));
        vec3 light=uAmbient*.9+uSunColor*max(uSunDir.y,.05)*.34; vec3 body=mix(vec3(.34,.62,.52),mix(vec3(.02,.27,.34),vec3(.006,.072,.135),smoothstep(3.,13.,depth)),smoothstep(.1,4.,depth))*light;
        float nh=max(dot(N,normalize(uSunDir+V)),0.); nh*=nh; nh*=nh; nh*=nh; nh*=nh; nh*=nh; nh*=nh; float fo=smoothstep(2.3,.05,depth)*smoothstep(.62,.98,.5+.5*sin(depth*3.1+uTime*1.15+nn.x*8.))*.7+smoothstep(.75,.0,depth)*.6;
        vec3 c=mix(body,sky,F)+uSunColor*nh*nh*mix(.7,.3,uNight)*step(0.,uSunDir.y); c=mix(c,uAmbient+uSunColor*max(uSunDir.y,.1)*.3,min(fo,1.)*.9); o=vec4(applyFog(c,rel),1.); }`; }
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat); mesh.frustumCulled = false; mesh.renderOrder = TIER.potato ? 900 : -10; mesh.matrixAutoUpdate = false; mesh.name = 'okyanus'; scene.add(mesh);
  let key = '', per = 0, nseg = 0; const ray = new THREE.Vector3();
  /** Görüş konisinin yatay yayı dışındaki deniz dilimlerini çizmez. Koni dikey ekseni içeriyorsa (aşağı ya da yukarı bakış) hepsi çizilir. */
  function cull(camera) {
    const g = mesh.geometry; if (!per) return; const all = () => g.setDrawRange(0, per * nseg); const ty = Math.tan(camera.fov * Math.PI / 360), tx = ty * camera.aspect; ray.set(0, 0, -1).transformDirection(camera.matrixWorld); const f = Math.atan2(ray.z, ray.x), pitch = Math.asin(Math.min(1, Math.abs(ray.y))); if (pitch + Math.atan(Math.hypot(tx, ty)) > 1.5) return all();
    let lo = 0, hi = 0; for (let i = 0; i < 4; i++) { ray.set(i & 1 ? tx : -tx, i & 2 ? ty : -ty, -1).transformDirection(camera.matrixWorld); let d = Math.atan2(ray.z, ray.x) - f; d = Math.atan2(Math.sin(d), Math.cos(d)); lo = Math.min(lo, d); hi = Math.max(hi, d); }
    const w = Math.PI * 2 / nseg, pad = 0.12 + w * 2 + Math.min(0.8, 2 * Math.max(1, G.uSwell.value) / Math.max(2, Math.abs(camera.position.y))), n = Math.ceil((hi - lo + pad * 2) / w); if (n >= nseg) return all(); const a = (((Math.floor((f + lo - pad) / w)) % nseg) + nseg) % nseg; g.setDrawRange(a * per, n * per); // pay: suya yakınken dalgaların yatay kayması büyür
  }
  function build(rings, segs, far) {
    const kk = [rings, segs, far].join(); if (kk === key) return; key = kk; mesh.geometry.dispose();
    const r0 = 1.2, ratio = Math.pow(far / r0, 1 / (rings - 1)), pos = new Float32Array((rings * segs + 1) * 3), idx = [];
    for (let i = 0; i < rings; i++) { const r = r0 * Math.pow(ratio, i); for (let j = 0; j < segs; j++) { const a = (j + (i & 1) * 0.5) / segs * Math.PI * 2, k = (1 + i * segs + j) * 3; pos[k] = Math.cos(a) * r; pos[k + 2] = Math.sin(a) * r; } }
    // Dizin dilim dilim (açıya göre) sıralanır ve iki kez yazılır: bakılan yay tek çizimle, kesintisiz bir aralık olarak çizilir
    for (let j = 0; j < segs; j++) { idx.push(0, 1 + (j + 1) % segs, 1 + j); for (let i = 0; i < rings - 1; i++) { const j2 = (j + 1) % segs, a = 1 + i * segs + j, b = 1 + i * segs + j2, c = a + segs, d = b + segs; if (i & 1) idx.push(a, 1 + (i + 1) * segs + j2, c, a, b, 1 + (i + 1) * segs + j2); else idx.push(a, b, c, b, d, c); } }
    per = idx.length / segs; nseg = segs; const one = idx.length, ix = new Uint32Array(one * 2); ix.set(idx); ix.set(idx, one);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(new THREE.BufferAttribute(ix, 1)); mesh.geometry = g; uniforms.uSpacing.value = Math.max(ratio - 1, Math.PI * 2 / segs);
  }
  /** Fazlar JS'te çift duyarlıkla hesaplanır; GPU ve waveHeight aynı sayıyı kullanır. */
  function phases(time, swell) { for (let i = 0; i < WAVES; i++) { const w = K[i], a = w.amp * swell; G.uWave.value[i].set(w.x, w.z, a, (w.w * time) % (Math.PI * 2)); G.uSteep.value[i] = Math.min(w.s / (w.k * Math.max(a, 1e-3) * WAVES), 1 / (w.k * Math.max(a, 1e-3) * WAVES)); } }
  const TWO = Math.PI * 2;
  /** Dalga yüksekliği (m); groundY: o noktadaki zemin. Yatay Gerstner kayması yineleme ile geri alınır. */
  function waveHeight(x, z, time, groundY) {
    const att = 0.12 + 0.88 * smooth(0.5, 9, -groundY), swell = G.uSwell.value; let px = x, pz = z, y = 0;
    for (let it = 0; it < 3; it++) { let ox = 0, oz = 0; y = 0;
      for (let i = 0; i < WAVES; i++) { const w = K[i], a = w.amp * swell, ph = w.x * px + w.z * pz - (w.w * time) % TWO, q = Math.min(w.s, 1) / (w.k * Math.max(a, 1e-3) * WAVES), c = Math.cos(ph) * q * a * att; ox += w.dx * c; oz += w.dz * c; y += a * att * Math.sin(ph); }
      px = x - ox; pz = z - oz; }
    return y;
  }
  return { mesh, build, phases, waveHeight, cull };
}
