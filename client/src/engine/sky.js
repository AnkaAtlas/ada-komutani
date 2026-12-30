// Gök kubbe, güneş/ay, gece-gündüz, hava durumu, yağmur, şimşek, ortam ışığı ve iki basamaklı gölge.
import * as THREE from 'three';
import { G, FOG, GLSL_FOG } from './shaderlib.js';
import { TIER } from './cheap.js';
import { hourOf } from '../../../shared/terrain.js';

const C = (h) => new THREE.Color(h);
// Güneş yüksekliğine (sin) göre renk anahtarları (doğrusal uzayda karışır)
const KEYS = [
  { e: -0.35, zen: C('#0a1326'), hor: C('#1b2a42'), sun: C('#8fb0e0'), amb: 0.30 },
  { e: -0.12, zen: C('#101d42'), hor: C('#35395a'), sun: C('#7d9ccc'), amb: 0.26 },
  { e: 0.00, zen: C('#1c3566'), hor: C('#c0714d'), sun: C('#ff7a3a'), amb: 0.45 },
  { e: 0.12, zen: C('#3a68a8'), hor: C('#dca77c'), sun: C('#ffb072'), amb: 0.72 },
  { e: 0.32, zen: C('#3d78bb'), hor: C('#b4cbdc'), sun: C('#ffe2bd'), amb: 0.95 },
  { e: 1.00, zen: C('#3672ba'), hor: C('#b0cce0'), sun: C('#fff3e0'), amb: 1.05 },
];
// bulut örtüsü, bulut karartması, güneş çarpanı, sis çarpanı, grilik, yağmur, dalga çarpanı
export const WEATHER = {
  clear:  { cover: 0.34, dark: 0.0, sun: 1.0, fog: 1.0, grey: 0.0, rain: 0, swell: 0.75 },
  cloudy: { cover: 0.66, dark: 0.3, sun: 0.55, fog: 1.25, grey: 0.45, rain: 0, swell: 1.15 },
  rain:   { cover: 0.86, dark: 0.55, sun: 0.22, fog: 1.9, grey: 0.75, rain: 0.6, swell: 1.6 },
  storm:  { cover: 1.0, dark: 0.8, sun: 0.1, fog: 2.5, grey: 0.9, rain: 1, swell: 2.7 },
};

export const GLSL_SKY = /* glsl */`
uniform vec3 uZenith, uSunDir, uSunColor, uAmbient; uniform float uNight, uCloud, uTime;
vec3 skyBase(vec3 d){ float h=max(d.y,0.); vec3 c=mix(uFogColor,uZenith,1.-exp(-h*4.2)); float s=max(dot(d,fogSun),0.); s*=s; return c+fogGlow*s*s*exp(-h*3.)+fogGlow*pow(s,12.)*.9; }
`;

export function createSky(scene, pipeline, settings, tex) {
  const { renderer } = pipeline;
  const sky = {
    weather: 'clear', w: { ...WEATHER.clear }, sunDir: new THREE.Vector3(0, 1, 0), lightDir: new THREE.Vector3(0, 1, 0), night: 0, onLightning: null, lightnings: 0,
    wind: new THREE.Vector2(3, 1), boltAt: null, hour: 12,
  };
  const uMoon = { value: new THREE.Vector3(0, -1, 0) }, uSunPos = { value: new THREE.Vector3(0, 1, 0) }, uFlash = { value: 0 }, uDisc = { value: 1 }, uWind = { value: new THREE.Vector2() }, uDark = { value: 0 };
  const uniforms = { ...G, uMoon, uSunPos, uFlash, uDisc, uWind, uDark };
  const domeMat = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, side: THREE.BackSide, depthWrite: false, fog: false, uniforms,
    vertexShader: `out vec3 vDir; void main(){ vDir=position; vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.); gl_Position=p;
    #ifdef USE_REVERSED_DEPTH_BUFFER
      gl_Position.z=0.;
    #else
      gl_Position.z=p.w*.999999;
    #endif
    }`,
    fragmentShader: TIER.potato ? `precision highp float; in vec3 vDir; out vec4 o; ${GLSL_FOG} ${GLSL_SKY}
    uniform sampler2D uNoise; uniform vec3 uMoon, uSunPos; uniform float uFlash, uDisc, uDark; uniform vec2 uWind;
    void main(){ vec3 d=normalize(vDir); vec3 c=skyBase(d); float sd=dot(d,uSunPos), md=dot(d,uMoon), up=smoothstep(-.02,.06,d.y);
      if(uNight>.02&&d.y>0.){ vec3 q=d*120.; vec3 i=fract(floor(q)*.1031); i+=dot(i,i.zyx+31.32); float r=fract((i.x+i.y)*i.z); if(r>.985) c+=vec3(.8,.88,1.)*(1.-smoothstep(.08,.4,length(fract(q)-.5)))*uNight*up; }
      if(sd>.99) c+=vec3(1.,.86,.62)*(smoothstep(.9996,.9999,sd)*20.+smoothstep(.99,1.,sd)*.5)*up*smoothstep(-.05,.02,uSunPos.y); if(md>.999) c=mix(c,vec3(1.1,1.13,1.2),smoothstep(.9997,.9998,md)*(.25+uNight));
      if(d.y>.008){ vec2 p=d.xz/(d.y+.11)*2.3+uWind; vec4 a=texture(uNoise,p*.035), b=texture(uNoise,p*.13+.3); float n=a.r*.62+(1.-b.b)*.2+b.r*.18, lo=mix(.72,.18,uCloud), k=smoothstep(lo,lo+.24,n)*smoothstep(.008,.16,d.y);
        vec3 cl=(mix(uFogColor,uZenith,.35)*1.15+.02)*mix(1.,.6,smoothstep(lo,lo+.5,n))+uSunColor*mix(.24,.06,uDark); c=mix(c,cl,k*.94)+vec3(.55,.62,.9)*uFlash*(.25+n*.9); }
      o=vec4(max(c,0.),1.); }` : `precision highp float; in vec3 vDir; out vec4 o; ${GLSL_FOG} ${GLSL_SKY}
    uniform sampler2D uNoise; uniform vec3 uMoon, uSunPos; uniform float uFlash, uDisc, uDark; uniform vec2 uWind;
    float dens(vec2 p){ vec2 q=p+(texture(uNoise,p*.05+.7).rg-.5)*.7; float a=texture(uNoise,q*.035).r, b=1.-texture(uNoise,q*.105+.3).b, c=1.-texture(uNoise,q*.29).b, e=texture(uNoise,q*.42).r; return a*.5+b*.22+c*.13+e*.15; }
    float h13(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
    void main(){ vec3 d=normalize(vDir); vec3 c=skyBase(d); float up=smoothstep(-.02,.06,d.y);
      if(uNight>.02&&d.y>0.){ vec3 q=d*170.; vec3 i=floor(q); float r=h13(i); if(r>.985){ vec3 f=fract(q)-.5; float s=(1.-smoothstep(.05,.32,length(f)))*(.35+.65*fract(r*913.)); s*=.75+.25*sin(uTime*3.+r*900.); c+=vec3(.8,.88,1.)*s*uNight*up*1.6; }
        vec2 ms=d.xz/(1.+d.y); float mw=texture(uNoise,ms*.55+.1).r*texture(uNoise,ms*1.9).r; c+=vec3(.05,.065,.1)*uNight*mw*exp(-pow(dot(d,normalize(vec3(.5,.35,-.7)))*3.2,2.))*up; }
      float sd=dot(d,uSunPos), md=dot(d,uMoon);
      c+=uDisc*vec3(1.,.86,.62)*(smoothstep(.99985,.99993,sd)*42.+pow(max(sd,0.),900.)*3.+pow(max(sd,0.),60.)*.18)*up*smoothstep(-.05,.02,uSunPos.y);
      if(md>.999){ vec3 r=normalize(cross(uMoon,vec3(0,1,0))), u=cross(r,uMoon); vec2 m=vec2(dot(d,r),dot(d,u))/.021; float dm=dot(m,m); if(dm<1.){ float z=sqrt(1.-dm); float t=texture(uNoise,m*.13+.4).r; c=mix(c,vec3(.95,.97,1.)*(1.6-t*1.1)*(.35+.65*z),smoothstep(1.,.93,dm)*(.25+uNight)*uDisc); } }
      c+=vec3(.35,.45,.7)*pow(max(md,0.),220.)*.22*uNight*uDisc;
      if(d.y>.008){ vec2 p=d.xz/(d.y+.11)*2.3; vec2 w=uWind; float n=dens(p+w), lo=mix(.72,.18,uCloud), a=smoothstep(lo,lo+.24,n)*smoothstep(.008,.12,d.y);
        if(a>.003){ float n2=dens(p+w+uSunDir.xz*.34/(abs(uSunDir.y)+.35)); float lit=clamp(.62+(n-n2)*3.4,0.,1.); float thick=smoothstep(lo,lo+.5,n);
          vec3 amb=mix(uFogColor,uZenith,.35)*1.15+.02; vec3 cl=amb*mix(1.,.5,thick*(.35+uDark))+uSunColor*mix(.36,.1,uDark)*lit*(1.-thick*.45); float s2=max(dot(d,uSunPos),0.); cl+=uSunColor*pow(s2,14.)*(1.-thick)*.5*(1.-uDark);
          cl=mix(uFogColor+fogGlow*pow(max(dot(d,fogSun),0.),4.),cl,smoothstep(.0,.2,d.y)); c=mix(c,cl,a*.96); }
        c+=vec3(.55,.62,.9)*uFlash*(.25+n*.9);
      }
      o=vec4(max(c,0.),1.); }`,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 20), domeMat); dome.frustumCulled = false; dome.renderOrder = 1000; dome.matrixAutoUpdate = false; dome.name = 'gok'; scene.add(dome);

  scene.fog = new THREE.FogExp2(0xffffff, 3e-4);
  const sun0 = new THREE.DirectionalLight(0xffffff, 1), sun1 = new THREE.DirectionalLight(0xffffff, 1); sky.sun0 = sun0; sky.sun1 = sun1;
  for (const s of [sun0, sun1]) { s.matrixAutoUpdate = true; scene.add(s, s.target); s.shadow.autoUpdate = false; }

  // ---- ortam ışığı (PMREM) ----
  const envScene = new THREE.Scene(), envDome = new THREE.Mesh(new THREE.SphereGeometry(10, 24, 16), domeMat.clone()); envDome.material.uniforms = { ...uniforms, uDisc: { value: 0 }, uFlash: { value: 0 } }; envDome.frustumCulled = false;
  const groundMat = new THREE.MeshBasicMaterial({ color: 0x333333, fog: false, side: THREE.DoubleSide }); const groundDisc = new THREE.Mesh(new THREE.CircleGeometry(60, 24).rotateX(-Math.PI / 2), groundMat); groundDisc.position.y = -3; envScene.add(envDome, groundDisc);
  const pmrem = new THREE.PMREMGenerator(renderer); let envRT = null, envAge = 1e9; const envSun = new THREE.Vector3(); let envCover = -1;
  function refreshEnv(force) {
    if (TIER.potato) return; // ucuz malzemeler ortam haritası kullanmaz
    if (!force && envSun.dot(sky.sunDir) > 0.9988 && Math.abs(envCover - sky.w.cover) < 0.08) return;
    envSun.copy(sky.sunDir); envCover = sky.w.cover; envAge = 0;
    groundMat.color.copy(G.uFogColor.value).multiplyScalar(0.42).add(tmpC.copy(G.uSunColor.value).multiplyScalar(0.05));
    const old = envRT; envRT = pmrem.fromScene(envScene, 0, 0.1, 100, { size: 64 }); scene.environment = envRT.texture; old?.dispose();
  }

  // ---- yağmur: kamera çevresinde sarmalanan çizgi örnekleri, tek çizim ----
  const RAIN = TIER.potato ? 1800 : 5000, rg = new THREE.InstancedBufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3)); rg.setIndex([0, 1, 2, 0, 2, 3]);
  const seeds = new Float32Array(RAIN * 4); for (let i = 0; i < seeds.length; i++) seeds[i] = Math.random(); rg.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4)); rg.instanceCount = 0;
  const uRain = { value: 0 }, uFall = { value: new THREE.Vector3(0, -1, 0) };
  const rainMat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...G, uRain, uFall },
    vertexShader: `in vec4 aSeed; out float vA; uniform vec3 uFall; uniform float uTime, uRain; const vec3 B=vec3(46.,30.,46.);
      void main(){ vec3 p=aSeed.xyz*B+uFall*uTime*(.85+aSeed.w*.3); p=mod(p-cameraPosition,B)-B*.5; vec3 dir=normalize(uFall); vec3 side=normalize(cross(dir,p)); float d=length(p);
        p+=cameraPosition-dir*position.y*(.55+aSeed.w*.5)+side*position.x*max(.0045,d*.0008); vA=uRain*smoothstep(1.,3.5,d)*(1.-smoothstep(14.,23.,d))*(1.-position.y*.7); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`,
    fragmentShader: 'in float vA; out vec4 o; uniform vec3 uFogColor; void main(){ o=vec4(uFogColor*1.5+.03, vA*.42); }' });
  const rain = new THREE.Mesh(rg, rainMat); rain.frustumCulled = false; rain.renderOrder = 60; rain.visible = false; rain.matrixAutoUpdate = false; scene.add(rain);

  // ---- gölge basamakları ----
  const tmpC = new THREE.Color(), basis = new THREE.Matrix4(), inv = new THREE.Matrix4(), v = new THREE.Vector3(), zero = new THREE.Vector3(), upV = new THREE.Vector3(0, 1, 0), fwd = new THREE.Vector3();
  sky.shadow = { r0: 60, r1: 420, c0: new THREE.Vector3(), c1: new THREE.Vector3(), on: true, tick: 0, at: new THREE.Vector3(1e9, 0, 0) }; const sh = sky.shadow; const shadowDir = new THREE.Vector3(0, 1, 0);
  function place(light, center, r, size, depth) {
    basis.lookAt(shadowDir, zero, upV); inv.copy(basis).transpose(); v.copy(center).applyMatrix4(inv); const t = 2 * r / size; v.x = Math.round(v.x / t) * t; v.y = Math.round(v.y / t) * t; v.applyMatrix4(basis);
    light.target.position.copy(v); light.position.copy(shadowDir).multiplyScalar(depth).add(v); const c = light.shadow.camera;
    if (c.right !== r || c.far !== depth * 2) { c.left = c.bottom = -r; c.right = c.top = r; c.near = 1; c.far = depth * 2; c.updateProjectionMatrix(); }
    light.shadow.normalBias = t * 1.6; light.shadow.bias = -0.0004; light.shadow.radius = 1.6;
  }
  sky.configure = () => {
    const on = settings.v.shadows !== 'off' && !TIER.potato; sh.on = on; const size = Math.max(1024, pipeline.q.shadow * (settings.v.shadows === 'low' ? 0.5 : 1));
    for (const s of [sun0, sun1]) { s.castShadow = on; if (s.shadow.mapSize.x !== size) { s.shadow.mapSize.set(size, size); s.shadow.map?.depthTexture?.dispose(); s.shadow.map?.dispose(); s.shadow.map = null; } s.shadow.needsUpdate = true; }
    sh.size = size; sh.tick = 0;
  };
  sky.updateShadows = (camera, groundY) => {
    if (!sh.on) return; if (shadowDir.dot(sky.lightDir) < 0.99999) { shadowDir.copy(sky.lightDir); sh.tick = 0; } // ~0.25 derecelik adım: gölge kenarı titremez
    const agl = Math.max(0, camera.position.y - groundY), want = 55 + agl * 0.75; // yükseldikçe kapsama genişler; %18 histerezis
    if (want > sh.r0 * 1.18 || want < sh.r0 * 0.72) { sh.r0 = Math.min(420, Math.max(55, want)); sh.r1 = Math.min(1500, Math.max(420, sh.r0 * 5)); sh.tick = 0; }
    camera.getWorldDirection(fwd); const down = Math.max(0, -fwd.y); fwd.y = 0; if (fwd.lengthSq() > 1e-6) fwd.normalize();
    // bakılan zemin noktasına doğru kaydır
    const reach = down > 0.05 ? Math.min(agl / down, 5000) * Math.sqrt(1 - Math.min(1, down * down)) : 1e9;
    sh.c0.copy(camera.position).addScaledVector(fwd, Math.min(sh.r0 * 0.75, reach)); sh.c0.y = groundY; sh.c1.copy(camera.position).addScaledVector(fwd, Math.min(sh.r1 * 0.7, reach)); sh.c1.y = groundY;
    // Yakın harita her N karede, uzak harita 2N karede bir; ikisi aynı kareye denk gelmez. Kart zorlanıp çözünürlük düştüyse N artar.
    const N = (pipeline.q.shadowEvery || 1) + (pipeline.scale < 0.8 ? 1 : 0), all = sh.tick <= 0 || sh.at.distanceToSquared(camera.position) > (sh.r0 * 0.4) ** 2; sh.tick = all ? 1 : sh.tick + 1; if (sh.tick > 1e6) sh.tick = 1;
    if (all || sh.tick % N === 0) { place(sun0, sh.c0, sh.r0, sh.size, 500); sun0.shadow.needsUpdate = true; sh.at.copy(camera.position); }
    if (all || sh.tick % Math.max(3, N * 2) === 1) { place(sun1, sh.c1, sh.r1, sh.size, 1600); sun1.shadow.needsUpdate = true; }
  };

  let flash = 0, nextBolt = 6, tgt = WEATHER.clear;
  sky.set = ({ weather }) => { const t = typeof weather === 'string' ? weather : weather?.type; if (WEATHER[t]) { sky.weather = t; tgt = WEATHER[t]; } if (weather?.wind) sky.wind.set(weather.wind[0], weather.wind[1]); };
  sky.snap = () => { Object.assign(sky.w, tgt); };
  sky.update = (dt, time, camera) => {
    const w = sky.w, k = 1 - Math.exp(-dt / 7); for (const n in w) w[n] += (tgt[n] - w[n]) * k; // yumuşak geçiş ~15 sn
    const h = sky.hour = sky.forceHour ?? hourOf(time), a = (h - 6) / 12 * Math.PI, se = Math.sin(a); // 6 doğuş, 12 tepe, 18 batış
    sky.sunDir.set(Math.cos(a), se * 0.88, 0.42 + se * 0.12).normalize(); const e = sky.sunDir.y;
    uSunPos.value.copy(sky.sunDir); uMoon.value.set(-Math.cos(a) * 0.9, -se * 0.8 + 0.12, -0.45).normalize();
    let i = 0; while (i < KEYS.length - 2 && e > KEYS[i + 1].e) i++; const A = KEYS[i], B = KEYS[i + 1], t = Math.min(1, Math.max(0, (e - A.e) / (B.e - A.e)));
    const zen = G.uZenith.value.lerpColors(A.zen, B.zen, t), hor = G.uFogColor.value.lerpColors(A.hor, B.hor, t), sunC = G.uSunColor.value.lerpColors(A.sun, B.sun, t), amb = A.amb + (B.amb - A.amb) * t;
    sky.night = G.uNight.value = 1 - Math.min(1, Math.max(0, (e + 0.16) / 0.2));
    const lum = hor.r * 0.25 + hor.g * 0.6 + hor.b * 0.15; hor.lerp(tmpC.setRGB(lum * 0.86, lum * 0.93, lum), w.grey).multiplyScalar(1 - w.dark * 0.42); const lz = zen.r * 0.25 + zen.g * 0.6 + zen.b * 0.15; zen.lerp(tmpC.setRGB(lz * 1.5 + 0.02 * amb, lz * 1.6 + 0.022 * amb, lz * 1.75 + 0.025 * amb), w.grey).multiplyScalar(1 - w.dark * 0.45);
    // doğrudan ışık: güneş ufka yaklaşınca söner, sonra ay
    const day = e > -0.02, si = day ? Math.min(1, Math.max(0, (e + 0.02) / 0.1)) * 3.9 : Math.min(1, Math.max(0, (-e - 0.02) / 0.12)) * 1.25; const inten = si * w.sun;
    sky.lightDir.copy(day ? sky.sunDir : uMoon.value); if (sky.lightDir.y < 0.06) { sky.lightDir.y = 0.06; sky.lightDir.normalize(); }
    // sis parıltısı: güneş yönünde ufuk ışıması
    const gl = Math.max(0, 1 - Math.abs(e - 0.02) * 3.2) * 0.75 + (e > 0 ? 0.1 : 0); tmpC.copy(e > -0.2 ? KEYS[2].sun : sunC).lerp(sunC, Math.min(1, Math.max(0, e * 4))).multiplyScalar(gl * (1 - w.grey * 0.85) * Math.min(1, Math.max(0, (e + 0.22) * 5))); FOG.glow[0] = tmpC.r; FOG.glow[1] = tmpC.g * 0.85; FOG.glow[2] = tmpC.b * 0.7;
    FOG.sun[0] = sky.sunDir.x; FOG.sun[1] = sky.sunDir.y; FOG.sun[2] = sky.sunDir.z;
    sunC.multiplyScalar(inten); G.uSunDir.value.copy(sky.lightDir);
    // şimşek
    flash = Math.max(0, flash - dt * 4.5); if (tgt === WEATHER.storm && w.rain > 0.6) { nextBolt -= dt; if (nextBolt <= 0) { nextBolt = 3 + Math.random() * 9; flash = 1; sky.lightnings++; const ang = Math.random() * 6.283, d = 900 + Math.random() * 2200; sky.boltAt = [camera.position.x + Math.cos(ang) * d, camera.position.z + Math.sin(ang) * d, d]; sky.onLightning?.(d); } } const fl = flash > 0 ? flash * (0.6 + 0.4 * Math.sin(flash * 40)) : 0; uFlash.value = fl;
    for (const s of [sun0, sun1]) { s.color.copy(sunC); s.intensity = 1; }
    G.uAmbient.value.r = hor.r * 0.6 + zen.r * 0.35 + fl * 0.5; G.uAmbient.value.g = hor.g * 0.6 + zen.g * 0.35 + fl * 0.55; G.uAmbient.value.b = hor.b * 0.6 + zen.b * 0.35 + fl * 0.7;
    scene.environmentIntensity = 1.12 + sky.night * 2.6 + w.dark * 0.45 + fl * 2.5;
    G.uEnvI.value = scene.environmentIntensity; pipeline.exposure = 0.8 + sky.night * 0.95 + w.dark * 0.35;
    const vd = settings.v.viewDistance, alt = Math.min(1, Math.max(0, (camera.position.y - 80) / 900)), dens = 1.85 / vd * w.fog * (1 - alt * 0.3); G.uFogDensity.value = dens; scene.fog.density = dens; scene.fog.color.copy(hor);
    G.uCloud.value = w.cover; uDark.value = w.dark; const wetOn = settings.v.rain !== false; if (!wetOn) G.uWet.value = 0; else G.uWet.value += ((w.rain > 0.2 ? 1 : 0) - G.uWet.value) * (1 - Math.exp(-dt / 12)); // kapalıysa damla ve ıslak zemin çizilmez; bulut, sis ve dalga herkeste aynı kalır G.uSwell.value = w.swell;
    uWind.value.addScaledVector(sky.wind, dt * 0.0016 * (1 + w.dark));
    uRain.value = w.rain; rain.visible = wetOn && w.rain > 0.03; if (rain.visible) { rg.instanceCount = Math.floor(RAIN * Math.min(1, w.rain) * (TIER.potato ? 1 : settings.v.particles)); uFall.value.set(sky.wind.x * 0.9 * (1 + w.dark), -21, sky.wind.y * 0.9 * (1 + w.dark)); }
    envAge += dt; if (envAge > 4 || (sky.live && envSun.dot(sky.sunDir) < 0.985)) refreshEnv(false); // saat sıçrarsa bekleme
  };
  sky.refreshEnv = refreshEnv;
  return sky;
}
