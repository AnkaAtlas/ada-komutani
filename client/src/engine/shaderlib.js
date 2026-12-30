// Ortak GLSL ve three.js gölgelendirici yamaları (sis + iki basamaklı güneş gölgesi). Malzeme derlenmeden önce içe aktarılmalı.
import { ShaderChunk, ShaderLib, Vector3, Vector4, Color } from 'three';
import { ISLAND_SPAN, SLOT_SPACING, LAND_Y, SEABED_Y, FRONT_RADIUS } from '../../../shared/config.js';

/** Bütün yerleşik malzemelerce paylaşılan sis verisi (Float32Array: three kopyalamaz, başvuru kalır). */
export const FOG = { sun: new Float32Array([0, 1, 0]), glow: new Float32Array(3) };

for (const id of ['standard', 'physical', 'lambert', 'phong', 'basic', 'points', 'sprite', 'dashed', 'toon', 'matcap']) {
  const u = ShaderLib[id]?.uniforms; if (!u) continue;
  u.fogSun = { value: FOG.sun }; u.fogGlow = { value: FOG.glow };
}

ShaderChunk.fog_pars_vertex = `
#ifdef USE_FOG
  varying vec3 vFogWorld;
#endif`;
ShaderChunk.fog_vertex = `
#ifdef USE_FOG
  vFogWorld = mvPosition.xyz * mat3( viewMatrix );
#endif`;
ShaderChunk.fog_pars_fragment = `
#ifdef USE_FOG
  uniform vec3 fogColor; uniform float fogDensity; uniform vec3 fogSun; uniform vec3 fogGlow;
  varying vec3 vFogWorld;
#endif`;
ShaderChunk.fog_fragment = `
#ifdef USE_FOG
  float fogDist = max( length( vFogWorld ), 1e-3 );
  float fogFactor = 1.0 - exp( - fogDensity * fogDensity * fogDist * fogDist );
  float fogSunAmt = max( dot( vFogWorld / fogDist, fogSun ), 0.0 );
  gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor + fogGlow * ( fogSunAmt * fogSunAmt * fogSunAmt * fogSunAmt ), fogFactor );
#endif`;

// İki DirectionalLight = tek güneşin yakın/uzak gölge basamağı. Işık yalnız bir kez eklenir.
ShaderChunk.lights_fragment_begin = ShaderChunk.lights_fragment_begin.replace('#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )', `
#if ( NUM_DIR_LIGHTS == 2 ) && defined( RE_Direct )
  {
    DirectionalLight sunL = directionalLights[ 0 ];
    getDirectionalLightInfo( sunL, directLight );
    #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS == 2
    if ( receiveShadow && dot( geometryNormal, directLight.direction ) > -0.1 ) {
      DirectionalLightShadow s0 = directionalLightShadows[ 0 ], s1 = directionalLightShadows[ 1 ];
      vec2 e0 = abs( vDirectionalShadowCoord[ 0 ].xy - 0.5 ) * 2.0, e1 = abs( vDirectionalShadowCoord[ 1 ].xy - 0.5 ) * 2.0;
      float f0 = smoothstep( 0.82, 0.98, max( e0.x, e0.y ) ), f1 = smoothstep( 0.85, 0.98, max( e1.x, e1.y ) );
      float a = 1.0, b = 1.0;
      if ( f0 < 1.0 ) a = getShadow( directionalShadowMap[ 0 ], s0.shadowMapSize, s0.shadowIntensity, s0.shadowBias, s0.shadowRadius, vDirectionalShadowCoord[ 0 ] );
      if ( f0 > 0.0 && f1 < 1.0 ) b = mix( getShadow( directionalShadowMap[ 1 ], s1.shadowMapSize, s1.shadowIntensity, s1.shadowBias, s1.shadowRadius, vDirectionalShadowCoord[ 1 ] ), 1.0, f1 );
      directLight.color *= mix( a, b, f0 );
    }
    #endif
    RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
  }
#elif ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )`);

/** Kendi gölgelendiricilerimizin ortak uniform'ları; her malzemeye başvuru ile verilir. */
export const G = {
  uTime: { value: 0 }, // motor saati (sn, küçük sayı)
  uFogColor: { value: new Color(0.6, 0.7, 0.8) }, uFogDensity: { value: 3e-4 }, fogSun: { value: FOG.sun }, fogGlow: { value: FOG.glow },
  uSunDir: { value: new Vector3(0, 1, 0) }, uSunColor: { value: new Color(1, 1, 1) }, // etkin ışık (güneş ya da ay)
  uAmbient: { value: new Color(0.4, 0.5, 0.6) }, uZenith: { value: new Color(0.1, 0.3, 0.7) },
  uEnvI: { value: 1 }, uNight: { value: 0 }, uWet: { value: 0 }, uCloud: { value: 0.3 },
  uCells: { value: null }, uPaint: { value: null }, uSlots: { value: null }, uFrontH: { value: null }, uNoise: { value: null },
  // Gerstner: xy yön*k, z genlik, w faz ; yanlar: diklik
  uWave: { value: [0, 1, 2, 3, 4].map(() => new Vector4()) }, uSteep: { value: [0, 0, 0, 0, 0] }, uSwell: { value: 1 },
};

export const FRONT_HALF = FRONT_RADIUS * 1.36; // cephe yükseklik dokusunun yarı kenarı
export const CELL_TEX = 34, SLOT_TEX = 33;
const f = (v) => { const s = String(v); return /[.e]/.test(s) ? s : s + '.0'; };

export const GLSL_FOG = /* glsl */`
uniform vec3 uFogColor; uniform float uFogDensity; uniform vec3 fogSun; uniform vec3 fogGlow;
vec3 applyFog(vec3 c, vec3 rel){ float d=max(length(rel),1e-3); float g=max(dot(rel/d,fogSun),0.); g*=g; return mix(uFogColor+fogGlow*g*g, c, exp(-uFogDensity*uFogDensity*d*d)); }
float fogKeep(vec3 rel){ return exp(-uFogDensity*uFogDensity*dot(rel,rel)); }
`;

/** Dünya yüksekliği: shared/terrain.js heightAt ile aynı formül, GPU'da. */
export const GLSL_GROUND = /* glsl */`
uniform highp sampler2DArray uCells; uniform highp sampler2D uSlots; uniform highp sampler2D uFrontH;
/* xy: ada yerel konumu, z: katman (<0: ada yok) */
vec3 islandAt(vec2 p){
  float r=p.y/${f(SLOT_SPACING * Math.sqrt(3) / 2)}, q=p.x/${f(SLOT_SPACING)}-r*.5, s=-q-r;
  float rq=floor(q+.5), rr=floor(r+.5), rs=floor(s+.5);
  float dq=abs(rq-q), dr=abs(rr-r), ds=abs(rs-s);
  if(dq>dr&&dq>ds) rq=-rr-rs; else if(dr>ds) rr=-rq-rs;
  vec2 l=p-vec2(${f(SLOT_SPACING)}*(rq+rr*.5), ${f(SLOT_SPACING * Math.sqrt(3) / 2)}*rr);
  if(abs(rq)>16.||abs(rr)>16.) return vec3(l,-1.);
  return vec3(l, texelFetch(uSlots, ivec2(int(rq)+16,int(rr)+16),0).r-1.);
}
vec2 cellsAt(vec3 isl){
  vec2 c=vec2(0.); if(isl.z>-.5&&max(abs(isl.x),abs(isl.y))<${f(ISLAND_SPAN / 2 + 19)}) c=textureLod(uCells, vec3(isl.xy/${f(CELL_TEX * 20)}+.5, isl.z), 0.).rg; return c;
}
float landY(float l){ return l>=.5?${f(LAND_Y)}:${f(LAND_Y)}-${f(LAND_Y - SEABED_Y)}*pow(1.-l*2.,1.5); }
float groundY(vec2 p){
  float y; if(dot(p,p)<${f(Math.round((FRONT_RADIUS * 1.35) ** 2))}) y=textureLod(uFrontH, p/${f(FRONT_HALF * 2)}+.5, 0.).r; else y=landY(cellsAt(islandAt(p)).r); return y;
}
`;

export const WAVES = 5;
export const GLSL_WAVES = /* glsl */`
uniform vec4 uWave[${WAVES}]; uniform float uSteep[${WAVES}]; uniform float uSwell;
/* p: xz ; att: kıyı sönümü ; spacing: ağ aralığı (m) ; n: normal birikimi */
vec3 waveOffset(vec2 p, float att, float spacing, out vec3 n){
  vec3 o=vec3(0.); n=vec3(0.,1.,0.);
  for(int i=0;i<${WAVES};i++){
    vec4 w=uWave[i]; float k=length(w.xy); float fade=1.-smoothstep(.22,.5,spacing*k/6.28318);
    if(fade<=0.) continue;
    float a=w.z*att*fade, ph=dot(w.xy,p)-w.w, c=cos(ph), s=sin(ph); vec2 d=w.xy/k; float q=uSteep[i];
    o+=vec3(d.x*q*a*c, a*s, d.y*q*a*c);
    n.xz-=w.xy*a*c; n.y-=q*k*a*s;
  }
  return o;
}
float waveAtt(float gy){ return mix(.12,1.,smoothstep(.5,9.,-gy)); }
`;
