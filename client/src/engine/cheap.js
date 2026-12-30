// Patates modu malzemeleri: köşe başına ışık + sis, parça başına tek doku örneği. Ortam haritası, normal haritası ve gölge yoktur.
import * as THREE from 'three';
import { G, GLSL_GROUND } from './shaderlib.js';
import { FRONT_RADIUS, ISLAND_SPAN } from '../../../shared/config.js';

/** Motor kurulurken bir kez belirlenir; değişmesi için sayfa yenilenir. */
export const TIER = { potato: false };

const VERT = `
  vec3 cN = normalize( transformedNormal * mat3( viewMatrix ) ), cR = mvPosition.xyz * mat3( viewMatrix ); float cD = max( length( cR ), 1e-3 );
  vCL = uAmbient * uEnvI * ( .74 + .26 * cN.y ) + uSunColor * max( dot( cN, uSunDir ), 0. ) * .318;
  float cG = max( dot( cR / cD, fogSun ), 0. ); cG *= cG; vCF = vec4( uFogColor + fogGlow * cG * cG, 1. - exp( - uFogDensity * uFogDensity * cD * cD ) );`;

export class CheapMaterial extends THREE.MeshBasicMaterial {
  constructor(p) { super(); this.fog = false; this.emis = new THREE.Color(0); this.nightMap = null; this.patch = null; this.patchKey = ''; this.emissiveIntensity = 0; if (p) this.setValues(p); }
  copy(s) { super.copy(s); this.emis.copy(s.emis); this.nightMap = s.nightMap; this.patch = s.patch; this.patchKey = s.patchKey; return this; }
  customProgramCacheKey() { return 'ucuz' + this.patchKey + (this.nightMap ? '+gece' : ''); }
  onBeforeCompile(s) {
    Object.assign(s.uniforms, G, { uEmis: { value: this.emis }, tNight: { value: this.nightMap } });
    s.vertexShader = s.vertexShader.replace('#if defined ( USE_ENVMAP ) || defined ( USE_SKINNING )', '#if 1')
      .replace('#include <common>', '#include <common>\nvarying vec3 vCL; varying vec4 vCF; uniform vec3 uAmbient, uSunColor, uSunDir, uFogColor, fogSun, fogGlow; uniform float uFogDensity, uEnvI;')
      .replace('#include <fog_vertex>', VERT);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vCL; varying vec4 vCF; uniform vec3 uEmis; uniform float uNight;${this.nightMap ? ' uniform sampler2D tNight;' : ''}`)
      .replace('vec4 diffuseColor = vec4( diffuse, opacity );', 'vec4 diffuseColor = vec4( diffuse, opacity ); vec3 cE = uEmis;')
      .replace('vec3 outgoingLight = reflectedLight.indirectDiffuse;', `${this.nightMap ? 'if ( uNight > .03 ) cE += texture2D( tNight, vMapUv ).rgb * uNight * 1.4;' : ''} vec3 outgoingLight = mix( diffuseColor.rgb * vCL + cE, vCF.rgb, vCF.a );`);
    this.patch?.(s);
  }
}

const made = new Map();
/** Işıklı bir malzemenin ucuz karşılığı; aynı kaynak hep aynı kopyayı verir */
export function cheapen(m) {
  if (m.isMeshBasicMaterial || m.isShaderMaterial) return m; let c = made.get(m); if (c) return c;
  c = new CheapMaterial({ name: m.name, color: m.color, map: m.map || null, side: m.side, transparent: m.transparent, opacity: m.opacity, depthWrite: m.depthWrite, vertexColors: m.vertexColors, alphaTest: m.alphaTest });
  if (m.emissive && !m.emissiveMap) c.emis.copy(m.emissive).multiplyScalar(m.emissiveIntensity); if (m.metalness > 0.5 && !m.map) c.color.multiplyScalar(0.7); made.set(m, c); return c;
}
/** Patates modundaysa ucuz karşılığını, değilse malzemenin kendisini verir */
export const lite = (m) => (TIER.potato ? cheapen(m) : m);

/** Dokuyu küçült; ekran kartı belleği ve önbellek ıskaları azalır */
export function shrink(t, n) {
  const i = t?.image; if (!i || !(i.width > n) || t.userData.small) return t; const c = document.createElement('canvas'); c.width = n; c.height = Math.max(1, Math.round(n * i.height / i.width));
  const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(i, 0, 0, c.width, c.height); t.source = new THREE.TextureSource(c); t.userData.small = true; t.needsUpdate = true; i.close?.(); return t;
}

/** GLB içinden renk dışındaki dokuları ayıklar: açılmaz, belleğe girmez. */
export function stripGlb(buf) {
  const dv = new DataView(buf), n = dv.getUint32(12, true), j = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, n)));
  for (const m of j.materials || []) { delete m.normalTexture; delete m.occlusionTexture; if (m.pbrMetallicRoughness) delete m.pbrMetallicRoughness.metallicRoughnessTexture; }
  let s = new TextEncoder().encode(JSON.stringify(j)); const pad = (4 - s.length % 4) % 4, rest = new Uint8Array(buf, 20 + n), out = new Uint8Array(20 + s.length + pad + rest.length), o = new DataView(out.buffer);
  o.setUint32(0, 0x46546c67, true); o.setUint32(4, 2, true); o.setUint32(8, out.length, true); o.setUint32(12, s.length + pad, true); o.setUint32(16, 0x4e4f534a, true); out.set(s, 20); out.fill(32, 20 + s.length, 20 + s.length + pad); out.set(rest, 20 + s.length + pad); return out.buffer;
}

const f1 = (v) => (Number.isInteger(v) ? v + '.' : String(v));
/** Arazi: katman renkleri ortalama ile karışır, ayrıntı yalnız baskın katmandan okunur (yakında tek doku örneği). */
export function cheapTerrain(tex) {
  const m = new CheapMaterial({ color: 0xffffff }), uAvg = { value: tex.avg }; m.name = 'arazi'; m.patchKey = 'arazi';
  m.patch = (s) => {
    Object.assign(s.uniforms, { tCol: { value: tex.color }, uAvg });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vWP; varying vec3 vIsl; varying vec3 vNz; uniform sampler2D uNoise; ${GLSL_GROUND}`).replace(VERT, VERT + `
      vec4 wp4=vec4(position,1.);
      #ifdef USE_INSTANCING
        wp4=instanceMatrix*wp4;
      #endif
      vWP=(modelMatrix*wp4).xyz; vIsl=dot(vWP.xz,vWP.xz)<${Math.round((FRONT_RADIUS * 1.4) ** 2)}.?vec3(0.,0.,-1.):islandAt(vWP.xz); vNz=vec3(textureLod(uNoise,vWP.xz*.0043,1.).rg,cN.y);`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vWP; varying vec3 vIsl; varying vec3 vNz; uniform mediump sampler2DArray tCol; uniform mediump sampler2DArray uPaint; uniform sampler2D uNoise; uniform float uWet; uniform vec3 uAvg[5]; ${GLSL_GROUND}`)
      .replace('#include <map_fragment>', `
      { vec2 p=vWP.xz; float n=vNz.x, f=texture2D(uNoise,p*.037).g; float sand=1., grass=0., rock=0., conc=0., asp=0.; vec3 sandT=vec3(1.), grassT=mix(vec3(1.16,1.12,1.),vec3(1.75,1.5,1.28),vNz.y);
        if(dot(p,p)<${Math.round((FRONT_RADIUS * 1.4) ** 2)}.){
          float beach=1.-smoothstep(2.1,3.,vWP.y+(f-.5)*.7); rock=smoothstep(.13,.27,1.-vNz.z+(f-.5)*.16)*smoothstep(1.5,4.,vWP.y); float dirt=max(smoothstep(.56,.74,n*.62+f*.42)*(1.-beach),(1.-smoothstep(38.,60.,length(p)+(f-.5)*22.))*.85);
          grass=(1.-beach)*(1.-dirt)*(1.-rock); sand=(1.-rock)*(1.-grass); sandT=mix(vec3(1.),vec3(.60,.50,.40),(1.-beach)*.9);
        } else if(vIsl.z>-.5){
          vec4 pt=texture(uPaint,vec3(vIsl.xy/${f1(ISLAND_SPAN)}+.5,vIsl.z)); float inl=cellsAt(vIsl).g+(n-.5)*.22+(f-.5)*.12; grass=smoothstep(.58,.72,inl)*step(1.,vWP.y); conc=smoothstep(.42,.58,pt.r+(f-.5)*.1); asp=smoothstep(.44,.56,pt.g+(f-.5)*.05)*(1.-conc); float dirt=smoothstep(.3,.75,pt.b+(f-.5)*.5)*(1.-conc)*(1.-asp);
          grass*=(1.-conc)*(1.-asp)*(1.-dirt*.9); sand=1.-grass-conc-asp; sandT=mix(vec3(1.),vec3(.74,.65,.54),dirt*smoothstep(.45,.6,inl)); cE+=vec3(1.,.74,.42)*pt.a*pt.a*uNight*.25;
        }
        vec3 acc=sand*uAvg[0]*sandT+grass*uAvg[1]*grassT+rock*uAvg[2]*.93+conc*uAvg[3]*.96+asp*uAvg[4]*1.18; int L=0; float S=.2, w=sand; if(grass>w){ w=grass; L=1; S=.24; } if(rock>w){ w=rock; L=2; S=.124; } if(conc>w){ w=conc; L=3; S=.16; } if(asp>w){ L=4; S=.18; }
        acc*=texture(tCol,vec3(p*S,float(L))).rgb/max(uAvg[L],vec3(.01)); acc*=mix(1.,.56,max(smoothstep(.85,.15,vWP.y+(f-.5)*.35),uWet*.75))*(.86+.28*n); diffuseColor.rgb=acc; }`);
  };
  return m;
}
