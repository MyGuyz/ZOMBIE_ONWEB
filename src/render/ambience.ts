import * as THREE from 'three';
import { NOISE_GLSL, shared } from './materials.ts';

/** บรรยากาศ: หมอกลอยต่ำ และฝน (คำนวณใน shader ทั้งหมด) */

export function groundFog(half: number, night: boolean, count: number): THREE.Mesh {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0.5, 0.5, 0, 0.5, 0.5, 0, -0.5, -0.5, 0, -0.5], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const a = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) a.set([(Math.random() * 2 - 1) * half, (Math.random() * 2 - 1) * half, 9 + Math.random() * 11, Math.random() * 100], i * 4);
  g.setAttribute('iF', new THREE.InstancedBufferAttribute(a, 4));
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uTime: shared.uTime, uC: { value: new THREE.Color(night ? 0x8fa6c8 : 0xffc7a2) }, uA: { value: night ? 0.13 : 0.09 }, uH: { value: half } },
    vertexShader: `attribute vec4 iF; uniform float uTime,uH; varying vec2 vU; varying float vS; void main(){ vU=position.xz*2.0; vS=iF.w;
      vec2 c=iF.xy+vec2(uTime*(0.35+fract(iF.w)*0.4),sin(uTime*0.1+iF.w)*1.5); c.x=mod(c.x+uH,uH*2.0)-uH;
      gl_Position=projectionMatrix*viewMatrix*vec4(c.x+position.x*iF.z,0.5+fract(iF.w*7.0)*0.7,c.y+position.z*iF.z*0.7,1.0); }`,
    fragmentShader: `uniform vec3 uC; uniform float uA,uTime; varying vec2 vU; varying float vS; ${NOISE_GLSL}
      void main(){ float d=length(vU); float n=fbm(vU*1.7+vS+vec2(uTime*0.05,0.0)); float a=smoothstep(1.0,0.1,d)*smoothstep(0.2,0.95,n)*uA; gl_FragColor=vec4(uC,a); 
        #include <colorspace_fragment>
      }`,
  }));
  m.frustumCulled = false;
  m.renderOrder = 9;
  return m;
}

export function rain(count: number, focus: { value: THREE.Vector2 }): THREE.LineSegments {
  const pos = new Float32Array(count * 6);
  for (let i = 0; i < count; i++) {
    const x = Math.random() * 40, z = Math.random() * 40, s = Math.random();
    pos.set([x, s, z, x, s + 10, z], i * 6); // y ≥ 10 = ปลายบนของเส้น
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const m = new THREE.LineSegments(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: shared.uTime, uF: focus },
    vertexShader: `uniform float uTime; uniform vec2 uF; varying float vA; void main(){ float top=step(5.0,position.y); float s=position.y-top*10.0;
      float y=fract(s-uTime*(1.5+s*0.5))*13.0; vec2 p=mod(position.xz-uF,40.0)+uF-20.0; vA=mix(0.03,0.34,top);
      gl_Position=projectionMatrix*viewMatrix*vec4(p.x+y*0.06+top*0.03,y+top*0.55,p.y,1.0); }`,
    fragmentShader: 'varying float vA; void main(){ gl_FragColor=vec4(vec3(0.6,0.75,1.0)*vA,vA); }',
  }));
  m.frustumCulled = false;
  m.renderOrder = 10;
  return m;
}
