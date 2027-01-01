import * as THREE from 'three';

/** uniform ที่ shader ทั้งเกมใช้ร่วมกัน (อัปเดตครั้งเดียวต่อเฟรม) */
export const shared = {
  uTime: { value: 0 },
  /** จุดเจาะตึกให้เห็นผู้เล่น: x,y = พิกัดจอ (พิกเซล), z = รัศมี, w = ความลึก (view space) */
  uHole: { value: new THREE.Vector4(-9999, -9999, 1, 1) },
  uNight: { value: 0 },
};

export type Quality = 'low' | 'medium' | 'high';

interface SurfaceOpts {
  /** ใช้ attribute aGlow ทำส่วนเรืองแสง */
  glow?: boolean;
  /** เจาะรูโปร่งเมื่อบังผู้เล่น */
  hole?: boolean;
  /** คราบสกปรกตามพิกัดโลก */
  grime?: number;
  /** พื้นเปียก */
  wet?: boolean;
  map?: THREE.Texture;
  rough?: number;
  metal?: number;
}

export const NOISE_GLSL = /* glsl */ `
float h21(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ return vnoise(p)*0.55 + vnoise(p*2.13+7.1)*0.28 + vnoise(p*4.7+3.3)*0.17; }
`;

/** วัสดุหลักของฉาก: สีต่อจุดยอด + เรืองแสง + คราบ + เจาะรู */
export function surface(q: Quality, o: SurfaceOpts): THREE.Material {
  const common = { vertexColors: !o.map, map: o.map ?? null };
  const mat = q === 'low'
    ? new THREE.MeshLambertMaterial(common)
    : new THREE.MeshStandardMaterial({ ...common, roughness: o.rough ?? 0.82, metalness: o.metal ?? 0.04 });
  const std = q !== 'low';
  mat.onBeforeCompile = (s) => {
    s.uniforms.uTime = shared.uTime;
    s.uniforms.uHole = shared.uHole;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n varying vec3 vWPos; ${o.glow ? 'attribute float aGlow; varying float vGlow;' : ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        { vec4 wp = vec4(transformed,1.0);
        #ifdef USE_INSTANCING
          wp = instanceMatrix*wp;
        #endif
        vWPos = (modelMatrix*wp).xyz; }
        ${o.glow ? 'vGlow = aGlow;' : ''}`);
    let f = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vWPos; uniform float uTime; uniform vec4 uHole; ${o.glow ? 'varying float vGlow;' : ''} ${NOISE_GLSL}`);
    if (o.hole) {
      f = f.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        if (vWPos.y > 0.55 && vViewPosition.z < uHole.w) {
          float hd = distance(gl_FragCoord.xy, uHole.xy) / uHole.z;
          if (hd < 1.0 + h21(floor(gl_FragCoord.xy*0.5)) * 0.35 - 0.2) discard;
        }`);
    }
    if (o.grime) {
      f = f.replace('#include <color_fragment>', `#include <color_fragment>
        { vec2 gp = vWPos.xz + vWPos.y*vec2(0.7,0.35);
          float g = fbm(gp*1.7)*0.65 + fbm(gp*7.0)*0.35;
          diffuseColor.rgb *= mix(1.0, 0.45 + g*1.05, ${o.grime.toFixed(2)}); }`);
    }
    if (o.wet && std) {
      f = f.replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        { float pud = smoothstep(0.5, 0.66, fbm(vWPos.xz*0.42+3.0));
          roughnessFactor = mix(0.72, 0.13, pud);
          diffuseColor.rgb *= mix(1.0, 0.55, pud); }`);
    }
    if (o.glow) f = f.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * max(vGlow, 0.0);');
    s.fragmentShader = f;
  };
  mat.customProgramCacheKey = () => `surf-${o.glow}-${o.hole}-${o.grime}-${o.wet}`;
  return mat;
}

/** วัสดุแบบบวกแสง ไล่จางตาม uv.y ใช้กับลำแสงไฟถนน/ไฟฉาย */
export function beamMaterial(color: number, strength: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uColor: { value: new THREE.Color(color) }, uK: { value: strength } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: 'uniform vec3 uColor; uniform float uK; varying vec2 vUv; void main(){ float a=pow(vUv.y,1.6)*uK; gl_FragColor=vec4(uColor*a,a); }',
  });
}
