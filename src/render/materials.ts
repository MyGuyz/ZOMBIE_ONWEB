import * as THREE from 'three';
import type { ItemSet } from './library.ts';

/** uniform ที่ shader ทั้งเกมใช้ร่วมกัน (อัปเดตครั้งเดียวต่อเฟรม) */
export const shared = {
  uTime: { value: 0 },
  /** จุดเจาะตึกให้เห็นผู้เล่น: x,y = พิกัดจอ (พิกเซล), z = รัศมี, w = ความลึก (view space) */
  uHole: { value: new THREE.Vector4(-9999, -9999, 1, 1) },
  uNight: { value: 0 },
  /** ภาพสะท้อนบนถนนเปียก (เปิดเฉพาะคุณภาพสูง) */
  uMirror: { value: null as THREE.Texture | null },
  uMirrorM: { value: new THREE.Matrix4() },
  uMirrorK: { value: 0 },
};

export type Quality = 'low' | 'medium' | 'high';

export const NOISE_GLSL = /* glsl */ `
float h21(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ return vnoise(p)*0.55 + vnoise(p*2.13+7.1)*0.28 + vnoise(p*4.7+3.3)*0.17; }
`;

/**
 * โทนภาพสุดท้ายของทั้งเกม: โค้งฟิล์มแบบ ACES + เงาอมเขียวน้ำทะเล ไฮไลต์อมส้ม ลดความสดเล็กน้อย
 * ใส่ใน chunk กลาง จึงใช้ได้ทุกระดับคุณภาพ ไม่ต้องมี pass เพิ่ม
 */
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(
  'vec3 CustomToneMapping( vec3 color ) { return color; }',
  /* glsl */ `vec3 CustomToneMapping( vec3 color ) {
    vec3 c = ACESFilmicToneMapping( color );
    float l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
    c = mix( vec3( l ), c, 0.86 );
    c *= mix( vec3( 0.88, 1.02, 1.08 ), vec3( 1.05, 1.0, 0.93 ), smoothstep( 0.02, 0.55, l ) );
    return saturate( c * 1.04 );
  }`,
);

const HOLE = /* glsl */ `#include <clipping_planes_fragment>
  if (vWPos.y > 0.55 && vViewPosition.z < uHole.w) {
    float hd = distance(gl_FragCoord.xy, uHole.xy) / uHole.z;
    if (hd < 1.0 + h21(floor(gl_FragCoord.xy*0.5)) * 0.35 - 0.2) discard;
  }`;
const WPOS = /* glsl */ `#include <project_vertex>
  { vec4 wp = vec4(transformed,1.0);
  #ifdef USE_INSTANCING
    wp = instanceMatrix*wp;
  #endif
  vWPos = (modelMatrix*wp).xyz; }`;
/** normal map ของเรา: RG = normal, B = ความหยาบ */
export const DETAIL_NORMAL = /* glsl */ `vec3 mapN = vec3(texture2D( normalMap, vNormalMapUv ).xy * 2.0 - 1.0, 0.0);
  mapN.z = sqrt(saturate(1.0 - dot(mapN.xy, mapN.xy))); mapN.xy *= normalScale; normal = normalize( tbn * mapN );`;

function base(q: Quality, map: THREE.Texture | null, detail: THREE.Texture | null): THREE.MeshStandardMaterial | THREE.MeshLambertMaterial {
  return q === 'low' ? new THREE.MeshLambertMaterial({ map }) : new THREE.MeshStandardMaterial({ map, normalMap: detail, roughness: 1, metalness: 0 });
}

/**
 * ของแข็งจากชุดโมเดล (อาวุธ รถ ของในฉาก)
 * aMask = (ส่วนที่ย้อมสี, ส่วนเรืองแสง), aTint ต่อชิ้น = (r, g, b, 1 - ความไหม้)
 */
export function solid(q: Quality, set: ItemSet, o: { hole?: boolean; metal?: number; wet?: boolean } = {}): THREE.Material {
  const mat = base(q, set.color, set.detail);
  const std = q !== 'low';
  if (std) (mat as THREE.MeshStandardMaterial).metalness = o.metal ?? 0.12;
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uHole: shared.uHole, uNight: shared.uNight, uTime: shared.uTime });
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\n varying vec3 vWPos; attribute vec3 aMask; attribute vec4 aTint; varying vec3 vMask; varying vec4 vTintI; varying float vUp;')
      .replace('#include <project_vertex>', `${WPOS} vMask = aMask; vTintI = aTint; vUp = objectNormal.y;`);
    let f = s.fragmentShader
      .replace('#include <common>', `#include <common>\n varying vec3 vWPos; uniform vec4 uHole; uniform float uNight, uTime; varying vec3 vMask; varying vec4 vTintI; varying float vUp; ${NOISE_GLSL}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        diffuseColor.rgb *= mix(vec3(1.0), vTintI.rgb, vMask.x); diffuseColor.rgb *= mix(0.12, 1.0, vTintI.a);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += diffuseColor.rgb * vMask.y * mix(1.2, 3.2, uNight) * vTintI.a;`);
    if (o.hole) f = f.replace('#include <clipping_planes_fragment>', HOLE);
    if (std) {
      f = f.replace('#include <roughnessmap_fragment>', `float roughnessFactor = texture2D(normalMap, vNormalMapUv).b; ${o.wet ? 'roughnessFactor *= mix(1.0, 0.45, uNight*smoothstep(0.2, 0.9, vUp));' : ''}`)
        .replace('#include <normal_fragment_maps>', DETAIL_NORMAL);
    }
    s.fragmentShader = f;
  };
  mat.customProgramCacheKey = () => `solid-${o.hole}-${o.wet}`;
  return mat;
}

/** ค่าเริ่มต้นของ aTint สำหรับวัตถุชิ้นเดียว */
export function plainTint(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const n = g.attributes.position!.count;
  if (!g.attributes.aTint) g.setAttribute('aTint', new THREE.BufferAttribute(new Uint8Array(n * 4).fill(255), 4, true));
  return g;
}

/** ผนัง/ดาดฟ้า: ลายปูต่อเนื่อง ย้อมสีด้วย vertex color; aLit = ความสว่างหน้าต่าง */
export function wall(q: Quality, map: THREE.Texture | null, detail: THREE.Texture | null, emissive: THREE.Texture | null = null): THREE.Material {
  const mat = base(q, map, detail);
  mat.vertexColors = true;
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uHole: shared.uHole, uNight: shared.uNight, uTime: shared.uTime, tGlow: { value: emissive } });
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n varying vec3 vWPos; ${emissive ? 'attribute float aLit; varying float vLit;' : ''}`)
      .replace('#include <project_vertex>', `${WPOS} ${emissive ? 'vLit = aLit;' : ''}`);
    let f = s.fragmentShader
      .replace('#include <common>', `#include <common>\n varying vec3 vWPos; uniform vec4 uHole; uniform float uNight, uTime; ${emissive ? 'varying float vLit; uniform sampler2D tGlow;' : ''} ${NOISE_GLSL}`)
      .replace('#include <clipping_planes_fragment>', HOLE);
    if (emissive) {
      f = f.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        { float fl = vLit < 0.0 ? step(0.35, h21(vec2(floor(uTime*9.0), floor(vWPos.x)))) : 1.0;
          totalEmissiveRadiance += diffuseColor.rgb * texture2D(tGlow, vMapUv).r * abs(vLit) * fl * mix(0.8, 2.6, uNight); }`);
    }
    if (q !== 'low') {
      f = f.replace('#include <roughnessmap_fragment>', 'float roughnessFactor = texture2D(normalMap, vNormalMapUv).b;')
        .replace('#include <normal_fragment_maps>', DETAIL_NORMAL);
    }
    s.fragmentShader = f;
  };
  mat.customProgramCacheKey = () => `wall-${!!emissive}`;
  return mat;
}

/**
 * พื้น: ลายปู + สีเส้นถนน/ป้ายบนพื้น (canvas ทั้งเมือง) + แอ่งน้ำที่สะท้อนภาพจริง
 * wet = ปริมาณน้ำ 0..1
 */
export function ground(q: Quality, map: THREE.Texture | null, detail: THREE.Texture | null, paint: THREE.Texture, half: number, wet: number): THREE.Material {
  const mat = base(q, map, detail);
  const std = q !== 'low';
  if (std) (mat as THREE.MeshStandardMaterial).envMapIntensity = 1.3;
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, {
      tPaint: { value: paint }, uHalf: { value: half }, uWet: { value: wet }, uTime: shared.uTime, uNight: shared.uNight,
      uMirror: shared.uMirror, uMirrorM: shared.uMirrorM, uMirrorK: shared.uMirrorK,
    });
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\n varying vec3 vWPos; varying vec4 vMir; uniform mat4 uMirrorM;')
      .replace('#include <project_vertex>', `${WPOS} vMir = uMirrorM * vec4(vWPos, 1.0);`);
    let f = s.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vWPos; varying vec4 vMir; uniform sampler2D tPaint; uniform sampler2D uMirror; uniform float uHalf, uWet, uTime, uNight, uMirrorK; ${NOISE_GLSL}
        float gPud, gRough; vec2 gRip;
        vec2 ripple(vec2 p){ vec2 r=vec2(0.0); for(int i=0;i<2;i++){ vec2 q=p*(1.7+float(i)*1.1)+float(i)*3.7; vec2 c=floor(q); vec2 o=vec2(h21(c),h21(c+9.1)); float t=fract(uTime*0.9+o.x*7.0); vec2 d=fract(q)-0.25-o*0.5; float l=length(d); r+=d/(l+0.001)*sin((l-t*0.45)*55.0)*smoothstep(0.06,0.0,abs(l-t*0.45))*(1.0-t); } return r; }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        { vec2 pu = vWPos.xz/(uHalf*2.0)+0.5; vec4 pt = texture2D(tPaint, vec2(pu.x, 1.0-pu.y));
          float mac = fbm(vWPos.xz*0.13+4.0); float fine = dot(diffuseColor.rgb, vec3(0.333));
          #ifdef USE_MAP
          { vec2 ru = mat2(0.8,0.6,-0.6,0.8)*vMapUv*0.73+0.37; vec3 alt = texture2D(map, ru).rgb; diffuseColor.rgb = mix(diffuseColor.rgb, alt, smoothstep(0.35,0.65,vnoise(vWPos.xz*0.21+9.0))); fine = dot(diffuseColor.rgb, vec3(0.333)); } // สลับลายกันเห็นกระเบื้องซ้ำ
          #endif
          diffuseColor.rgb *= 0.62 + mac*0.72;
          float wear = smoothstep(0.02, 0.10, fine*0.9 + (fbm(vWPos.xz*1.9)-0.45)*0.16);
          diffuseColor.rgb = mix(diffuseColor.rgb, pt.rgb/max(pt.a,0.01)*(0.55+fine*1.6), pt.a*wear);
          gPud = smoothstep(0.50, 0.62, fbm(vWPos.xz*0.33+3.0)*0.72 + vnoise(vWPos.xz*1.3)*0.16 + uWet*0.17 - fine*0.55) * step(0.01, uWet);
          float damp = smoothstep(0.30, 0.60, fbm(vWPos.xz*0.33+3.0) + uWet*0.25);
          diffuseColor.rgb *= mix(1.0, 0.42, max(gPud, damp*0.55*step(0.01,uWet)));
          gRough = mix(1.0, 0.42, damp*step(0.01,uWet)); gRip = gPud>0.3 && uNight>0.5 ? ripple(vWPos.xz) : vec2(0.0); }`);
    if (std) {
      f = f.replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(texture2D(normalMap, vNormalMapUv).b*gRough, 0.045, gPud);')
        .replace('#include <normal_fragment_maps>', `vec3 mapN = vec3(texture2D( normalMap, vNormalMapUv ).xy * 2.0 - 1.0, 0.0); mapN.xy = mapN.xy*mix(1.25, 0.06, gPud) + gRip*0.16;
          mapN.z = sqrt(saturate(1.0 - dot(mapN.xy, mapN.xy))); normal = normalize( tbn * mapN );`)
        .replace('#include <opaque_fragment>', `{ float fr = 0.05 + 0.6*pow(1.0-saturate(dot(normalize(vViewPosition), normalize(vNormal))), 2.2);
            vec2 mu = vMir.xy/vMir.w + (mapN.xy*(0.02+gPud*0.03));
            vec3 mr = texture2D(uMirror, mu).rgb; float k = uMirrorK*max(gPud, (1.0-gRough)*0.38);
            outgoingLight = mix(outgoingLight, mr, clamp(k*(fr+0.22),0.0,0.75)); }
          #include <opaque_fragment>`);
    }
    s.fragmentShader = f;
  };
  mat.customProgramCacheKey = () => `ground-${wet > 0}`;
  return mat;
}

/** วัสดุแบบบวกแสง ไล่จางตาม uv.y ใช้กับลำแสงไฟถนน/ไฟฉาย */
export function beamMaterial(color: number, strength: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uColor: { value: new THREE.Color(color) }, uK: { value: strength }, uTime: shared.uTime },
    vertexShader: 'varying vec2 vUv; varying vec3 vN, vV, vW; void main(){ vUv=uv; vec4 w=modelMatrix*vec4(position,1.0); vW=w.xyz; vec4 mv=viewMatrix*w; vN=normalize(normalMatrix*normal); vV=normalize(-mv.xyz); gl_Position=projectionMatrix*mv; }',
    fragmentShader: `uniform vec3 uColor; uniform float uK,uTime; varying vec2 vUv; varying vec3 vN, vV, vW; ${NOISE_GLSL}
      void main(){ float e=pow(abs(dot(normalize(vN),normalize(vV))),1.5); float n=0.65+0.7*fbm(vW.xz*0.8+vec2(uTime*0.25,vW.y)); float a=pow(vUv.y,1.5)*uK*e*n; gl_FragColor=vec4(uColor*a,a); }`,
  });
}

/** ท้องฟ้าจำลองสำหรับแสงสะท้อนบนโลหะ กระจก และน้ำ */
export function skyEnv(r: THREE.WebGLRenderer, night: boolean): THREE.Texture {
  const sc = new THREE.Scene();
  const sky = new THREE.Mesh(new THREE.SphereGeometry(50, 24, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, uniforms: { n: { value: night ? 1 : 0 } },
    vertexShader: 'varying vec3 d; void main(){ d=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: `varying vec3 d; uniform float n; void main(){ vec3 v=normalize(d); float h=v.y;
      vec3 day=mix(vec3(0.85,0.55,0.38),vec3(0.26,0.36,0.52),smoothstep(0.0,0.7,h)); day+=vec3(5.0,2.6,1.1)*pow(max(0.0,dot(v,normalize(vec3(0.95,0.42,0.42)))),60.0); day=mix(vec3(0.11,0.09,0.08),day,smoothstep(-0.08,0.05,h));
      vec3 ng=mix(vec3(0.05,0.065,0.085),vec3(0.012,0.02,0.035),smoothstep(0.0,0.8,h)); ng=mix(vec3(0.014,0.014,0.016),ng,smoothstep(-0.05,0.03,h));
      gl_FragColor=vec4(mix(day,ng,n),1.0); }`,
  }));
  sc.add(sky);
  const box = (x: number, y: number, z: number, w: number, h: number, c: number, k: number): void => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide }));
    m.position.set(x, y, z);
    m.lookAt(0, y * 0.5, 0);
    sc.add(m);
  };
  // เงาตึกรอบตัวกับแสงไฟถนน ให้เงาสะท้อนมีรูปร่าง
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * 6.283;
    box(Math.sin(a) * 20, 3, Math.cos(a) * 20, 9, 6 + (i % 3) * 3, night ? 0x0b0d10 : 0x3a322e, 1);
    if (night || i % 3 === 0) box(Math.sin(a + 0.3) * 15, 7, Math.cos(a + 0.3) * 15, 1.6, 0.9, i % 2 ? 0xffb066 : 0xbfd8ff, night ? 9 : 2);
  }
  const g = new THREE.PMREMGenerator(r);
  const t = g.fromScene(sc, 0.02).texture;
  g.dispose();
  sc.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
  });
  return t;
}
