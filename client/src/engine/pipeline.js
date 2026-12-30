// Renderer, HDR hedefi (MSAA + 32F ters derinlik), ışıma, son geçiş, GPU süre ölçümü ve dinamik çözünürlük.
import * as THREE from 'three';
import { TIER } from './cheap.js';

export const QUALITY = {
  potato: { msaa: 0, dpr: 1,   ocean: [64, 56],   shadow: 1024, tex: 256,  aniso: 1, lights: 0, lod: 0.35, detail: 0, particles: 1024 },
  low:    { msaa: 0, dpr: 1,   ocean: [150, 128], shadow: 1024, shadowEvery: 2, tex: 512,  aniso: 2, lights: 0, lod: 0.55, detail: 0, particles: 3072 },
  medium: { msaa: 2, dpr: 1,   ocean: [200, 160], shadow: 1536, shadowEvery: 2, tex: 1024, aniso: 4, lights: 1, lod: 0.8,  detail: 1, particles: 6144 },
  high:   { msaa: 4, dpr: 1.5, ocean: [250, 192], shadow: 2048, shadowEvery: 2, tex: 1024, aniso: 8, lights: 2, lod: 1,    detail: 1, particles: 8192 },
  ultra:  { msaa: 4, dpr: 2,   ocean: [320, 256], shadow: 4096, tex: 1024, aniso: 16, lights: 2, lod: 1.6, detail: 1, particles: 12288 },
};

const QUAD_V = 'out vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';
const quadMat = (frag, uniforms) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: QUAD_V, fragmentShader: 'in vec2 vUv; out vec4 o;\n' + frag, uniforms, depthTest: false, depthWrite: false, blending: THREE.NoBlending, toneMapped: false });

export function createPipeline(canvas, settings) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance', reversedDepthBuffer: true });
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.NoToneMapping; // ton eşleme son geçişte
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.info.autoReset = false; renderer.setClearColor(0x000000, 1); renderer.setPixelRatio(1);
  const gl = renderer.getContext(), timer = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  const hasFloat = !!gl.getExtension('EXT_color_buffer_float');

  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); quad.frustumCulled = false;
  const quadScene = new THREE.Scene(); quadScene.add(quad); quadScene.matrixWorldAutoUpdate = false; const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const pass = (mat, target) => { quad.material = mat; renderer.setRenderTarget(target); renderer.render(quadScene, quadCam); };

  const colorType = hasFloat ? { format: THREE.RGBFormat, type: THREE.UnsignedInt101111Type } : { type: THREE.HalfFloatType };
  let rt = null, W = 1, H = 1, q = QUALITY.high; const mips = [];
  const uSrc = { value: null }, uTexel = { value: new THREE.Vector2() }, uScale = { value: new THREE.Vector2(1, 1) }, uBloom = { value: null };
  // İlk küçültme: Karis ağırlıklı, parlaklık eşiği yumuşak. Alt dikdörtgenden okur (uScale).
  const down0 = quadMat(`uniform sampler2D tSrc; uniform vec2 uTexel, uScale;
    vec3 s(vec2 d){ vec3 c=min(texture(tSrc, min(vUv*uScale+d*uTexel, uScale-uTexel*.5)).rgb, vec3(60.)); float l=max(c.r,max(c.g,c.b)); return c*(max(l-1.,0.)/max(l,1e-3))/(1.+l*.25); }
    void main(){ o=vec4((s(vec2(-1,-1))+s(vec2(1,-1))+s(vec2(-1,1))+s(vec2(1,1)))*.25*1.6,1.); }`, { tSrc: uSrc, uTexel, uScale });
  const down = quadMat(`uniform sampler2D tSrc; uniform vec2 uTexel;
    void main(){ vec3 c=texture(tSrc,vUv).rgb*4.; c+=texture(tSrc,vUv+uTexel*vec2(-1,-1)).rgb+texture(tSrc,vUv+uTexel*vec2(1,-1)).rgb+texture(tSrc,vUv+uTexel*vec2(-1,1)).rgb+texture(tSrc,vUv+uTexel).rgb; o=vec4(c/8.,1.); }`, { tSrc: uSrc, uTexel });
  const up = quadMat(`uniform sampler2D tSrc; uniform vec2 uTexel;
    void main(){ vec3 c=vec3(0.); for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++) c+=texture(tSrc,vUv+uTexel*vec2(x,y)).rgb*float((2-abs(x))*(2-abs(y))); o=vec4(c/16.*.85,1.); }`, { tSrc: uSrc, uTexel });
  up.blending = THREE.CustomBlending; up.blendSrc = THREE.OneFactor; up.blendDst = THREE.OneFactor; up.transparent = true;
  const lite = TIER.potato, minScale = lite ? 0.45 : 0.55;
  const out = quadMat(`uniform sampler2D tSrc, tBloom; uniform vec2 uTexel, uScale; uniform float uBloomAmt, uSharp, uTimeS, uDamp; uniform vec3 uTint;
    ${THREE.ShaderChunk.tonemapping_pars_fragment}
    vec3 rd(vec2 d){ return texture(tSrc, clamp(vUv*uScale+d*uTexel, uTexel*.5, uScale-uTexel*.5)).rgb; }
    vec3 toS(vec3 c){ return mix(c*12.92, 1.055*pow(max(c,vec3(1e-5)),vec3(1./2.4))-.055, step(.0031308,c)); }
    void main(){ vec3 c=rd(vec2(0));
      if(uSharp>0.){ vec3 a=rd(vec2(1,0)),b=rd(vec2(-1,0)),d=rd(vec2(0,1)),e=rd(vec2(0,-1)); vec3 mn=min(c,min(min(a,b),min(d,e))), mx=max(c,max(max(a,b),max(d,e))); c=clamp(c+(c*4.-a-b-d-e)*uSharp, mn, mx); }
      if(uBloomAmt>0.) c+=texture(tBloom,vUv).rgb*uBloomAmt;
      c=ACESFilmicToneMapping(c*uTint); float l=dot(c,vec3(.2126,.7152,.0722)); c=max(mix(vec3(l),c,1.06),0.);
      ${lite ? '' : 'vec2 v=vUv-.5; c*=1.-dot(v,v)*.34;'} c=toS(clamp(c,0.,1.));
      float n=fract(52.9829189*fract(dot(gl_FragCoord.xy+uTimeS,vec2(.06711056,.00583715)))); o=vec4(c+(n-.5)/255.,1.); }`,
  { tSrc: uSrc, tBloom: uBloom, uTexel, uScale, uBloomAmt: { value: 0.0 }, uSharp: { value: 0 }, uTimeS: { value: 0 }, uDamp: { value: 0 }, uTint: { value: new THREE.Vector3(1, 1, 1) }, toneMappingExposure: { value: 1 } });

  function alloc() {
    rt?.dispose(); rt?.depthTexture?.dispose(); for (const m of mips) m.dispose(); mips.length = 0;
    rt = new THREE.WebGLRenderTarget(W, H, { ...colorType, samples: q.msaa, depthBuffer: true, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false, resolveDepthBuffer: false });
    rt.depthTexture = new THREE.DepthTexture(W, H, THREE.FloatType); rt.scissorTest = true;
    if (settings.v.bloom && q !== QUALITY.low && q !== QUALITY.potato) {
      let w = W >> 1, h = H >> 1; for (let i = 0; i < 6 && w > 8 && h > 8; i++) { mips.push(new THREE.WebGLRenderTarget(w, h, { ...colorType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false })); w >>= 1; h >>= 1; }
    }
  }

  // ---- GPU süre sorguları: halka, bloklamadan okunur ----
  const free = [], flight = []; let gpuMs = 0, timing = null;
  const beginTimer = () => { if (!timer || timing || flight.length > 5) return; timing = free.pop() || gl.createQuery(); gl.beginQuery(timer.TIME_ELAPSED_EXT, timing); };
  const endTimer = () => { if (timing) { gl.endQuery(timer.TIME_ELAPSED_EXT); flight.push(timing); timing = null; } };
  function pollTimer() {
    while (flight.length && gl.getQueryParameter(flight[0], gl.QUERY_RESULT_AVAILABLE)) {
      const t = flight.shift(); if (!gl.getParameter(timer.GPU_DISJOINT_EXT)) { const ms = gl.getQueryParameter(t, gl.QUERY_RESULT) / 1e6; if (ms < 500) gpuMs = gpuMs ? gpuMs + (ms - gpuMs) * 0.12 : ms; } free.push(t);
    }
  }

  // ---- dinamik çözünürlük: histerezisli, basamaklı ----
  let scale = 1, bad = 0, good = 0, hold = 1.5, frameMs = 16;
  function dynamicRes(dt) {
    pollTimer(); frameMs += (dt * 1000 - frameMs) * 0.1;
    if (!settings.v.dynamicRes) { scale = 1; return; }
    if (hold > 0) { hold -= dt; return; }
    const lim = +settings.v.fpsLimit, slow = lim && lim < 60 ? 1000 / lim * 1.12 : 18.2;
    const over = gpuMs ? gpuMs > 15.2 && frameMs > slow : frameMs > slow, under = gpuMs ? gpuMs < 11 : frameMs < 14;
    bad = over ? bad + dt : 0; good = under ? good + dt : 0;
    if (bad > 0.6 && scale > minScale) { const k = gpuMs ? Math.sqrt(13 / gpuMs) : 0.9; scale = Math.max(minScale, Math.round(scale * Math.min(0.95, Math.max(0.75, k)) * 20) / 20); bad = 0; hold = 0.8; }
    else if (good > 2.5 && scale < 1 && (!gpuMs || gpuMs * ((scale + 0.05) / scale) ** 2 < 13.5)) { scale = Math.min(1, Math.round((scale + 0.05) * 20) / 20); good = 0; hold = 1; }
  }

  const p = {
    renderer, gl, get rt() { return rt; }, get scale() { return scale; }, get atFloor() { return !settings.v.dynamicRes || scale <= minScale + 0.01; }, set scale(v) { scale = v; }, get q() { return q; }, get gpuMs() { return gpuMs; }, get size() { return [W, H]; },
    exposure: 1, tint: out.uniforms.uTint.value, dynamicRes, hasTimer: !!timer,
    configure() { // ayar ya da pencere boyutu değişti
      q = lite ? QUALITY.potato : QUALITY[settings.v.quality] || QUALITY.high; // patatese geçiş ve çıkış sayfa yenilenince tamamlanır
      const cw = canvas.clientWidth || innerWidth, ch = canvas.clientHeight || innerHeight, s = Math.min(devicePixelRatio || 1, q.dpr) * settings.v.renderScale;
      W = Math.max(64, Math.round(cw * s)); H = Math.max(64, Math.round(ch * s));
      const max = renderer.capabilities.maxTextureSize; W = Math.min(W, max); H = Math.min(H, max);
      const d = Math.min(devicePixelRatio || 1, 2), cW = lite ? W : Math.round(cw * d), cH = lite ? H : Math.round(ch * d); // tuval ekran çözünürlüğünde kalır; patateste küçülür, büyütmeyi tarayıcı yapar
      if (canvas.width !== cW || canvas.height !== cH) renderer.setSize(cW, cH, false);
      const key = [W, H, q.msaa, settings.v.bloom, settings.v.quality].join(); if (key !== p.key) { p.key = key; alloc(); }
    },
    render(scene, camera) {
      renderer.info.reset(); beginTimer();
      const w = Math.max(32, Math.round(W * scale)), h = Math.max(32, Math.round(H * scale));
      rt.viewport.set(0, 0, w, h); rt.scissor.set(0, 0, w, h);
      renderer.setRenderTarget(rt); renderer.render(scene, camera);
      uScale.value.set(w / W, h / H);
      const b = mips.length > 0;
      if (b) {
        uSrc.value = rt.texture; uTexel.value.set(1 / W, 1 / H); pass(down0, mips[0]);
        for (let i = 1; i < mips.length; i++) { uSrc.value = mips[i - 1].texture; uTexel.value.set(1 / mips[i - 1].width, 1 / mips[i - 1].height); pass(down, mips[i]); }
        renderer.autoClear = false;
        for (let i = mips.length - 1; i > 0; i--) { uSrc.value = mips[i].texture; uTexel.value.set(1 / mips[i].width, 1 / mips[i].height); pass(up, mips[i - 1]); }
        renderer.autoClear = true;
      }
      uSrc.value = rt.texture; uTexel.value.set(1 / W, 1 / H); uBloom.value = b ? mips[0].texture : null;
      const u = out.uniforms; u.uBloomAmt.value = b ? 0.16 : 0; u.uSharp.value = lite ? 0 : w < canvas.width * 0.98 ? 0.16 : 0.05; u.toneMappingExposure.value = p.exposure; u.uTimeS.value = (u.uTimeS.value + 5.588238) % 64;
      pass(out, null); endTimer();
    },
  };
  return p;
}
