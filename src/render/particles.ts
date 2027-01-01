import * as THREE from 'three';
import { NOISE_GLSL } from './materials.ts';

/** อนุภาคทั้งหมดใน draw call เดียว: ควัน ไฟ เลือด ประกาย (premultiplied alpha จึงผสมบวก/ปกติได้พร้อมกัน) */

export const SH = { soft: 0, smoke: 1, blob: 2, ring: 3, star: 4 } as const;

interface P {
  on: boolean;
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  t: number; life: number;
  s0: number; s1: number;
  r: number; g: number; b: number; a: number;
  add: number; shape: number; rot: number; spin: number;
  drag: number; grav: number; floor: boolean;
}
export interface Emit {
  x: number; y: number; z: number;
  vx?: number; vy?: number; vz?: number;
  life: number;
  size: number; grow?: number;
  color: number; alpha?: number;
  /** 1 = แสงบวก, 0 = ทึบ */
  add?: number;
  shape?: number;
  drag?: number; grav?: number; floor?: boolean; spin?: number;
  /** คูณความสว่าง (เกิน 1 ให้ bloom จับ) */
  hot?: number;
}
const C = new THREE.Color();

export class Particles {
  readonly mesh: THREE.Mesh;
  private readonly pool: P[] = [];
  private cur = 0;
  private readonly geo = new THREE.InstancedBufferGeometry();
  private readonly aPos: THREE.InstancedBufferAttribute;
  private readonly aPar: THREE.InstancedBufferAttribute;
  private readonly aCol: THREE.InstancedBufferAttribute;
  private readonly max: number;

  constructor(max: number) {
    this.max = max;
    for (let i = 0; i < max; i++) {
      this.pool.push({ on: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, t: 0, life: 1, s0: 1, s1: 1, r: 1, g: 1, b: 1, a: 1, add: 0, shape: 0, rot: 0, spin: 0, drag: 0, grav: 0, floor: false });
    }
    this.geo.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
    this.geo.setIndex([0, 1, 2, 0, 2, 3]);
    const attr = (n: number): THREE.InstancedBufferAttribute => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(max * n), n);
      a.setUsage(THREE.DynamicDrawUsage);
      return a;
    };
    this.aPos = attr(3);
    this.aPar = attr(4);
    this.aCol = attr(4);
    this.geo.setAttribute('iPos', this.aPos);
    this.geo.setAttribute('iPar', this.aPar);
    this.geo.setAttribute('iCol', this.aCol);
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation,
      vertexShader: `attribute vec3 iPos; attribute vec4 iPar; attribute vec4 iCol; varying vec2 vUv; varying vec4 vC; varying vec2 vS; 
        void main(){ vUv=position.xy*2.0; vC=iCol; vS=iPar.zw; float c=cos(iPar.y), s=sin(iPar.y);
          vec4 mv=viewMatrix*vec4(iPos,1.0); mv.xy+=mat2(c,s,-s,c)*position.xy*iPar.x; gl_Position=projectionMatrix*mv; }`,
      fragmentShader: `varying vec2 vUv; varying vec4 vC; varying vec2 vS; ${NOISE_GLSL}
        void main(){ float d=length(vUv); float a; float sh=vS.y;
          if(sh<0.5) a=pow(max(0.0,1.0-d),1.6);
          else if(sh<1.5){ float n=fbm(vUv*1.6+vC.a*3.0+floor(vS.x*0.0)); a=smoothstep(1.0,0.15,d+ (n-0.5)*0.9); }
          else if(sh<2.5) a=smoothstep(1.0,0.72,d+ (vnoise(vUv*3.0)-0.5)*0.5);
          else if(sh<3.5) a=smoothstep(0.12,0.0,abs(d-0.84));
          else { float an=atan(vUv.y,vUv.x); a=pow(max(0.0,1.0-d/(0.45+0.55*pow(abs(cos(an*2.5)),6.0))),1.1); }
          a*=vC.a; if(a<0.004) discard; gl_FragColor=vec4(vC.rgb*a, a*(1.0-vS.x)); 
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(this.geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 8;
  }

  emit(e: Emit): void {
    const p = this.pool[this.cur]!;
    this.cur = (this.cur + 1) % this.max;
    C.set(e.color);
    const h = e.hot ?? 1;
    p.on = true;
    p.x = e.x; p.y = e.y; p.z = e.z;
    p.vx = e.vx ?? 0; p.vy = e.vy ?? 0; p.vz = e.vz ?? 0;
    p.t = 0; p.life = e.life;
    p.s0 = e.size; p.s1 = e.size * (e.grow ?? 1);
    p.r = C.r * h; p.g = C.g * h; p.b = C.b * h; p.a = e.alpha ?? 1;
    p.add = e.add ?? 0; p.shape = e.shape ?? SH.soft;
    p.rot = Math.random() * 6.28; p.spin = e.spin ?? 0;
    p.drag = e.drag ?? 1.5; p.grav = e.grav ?? 0; p.floor = e.floor ?? false;
  }

  update(dt: number): void {
    let n = 0;
    const a = this.aPos.array as Float32Array;
    const b = this.aPar.array as Float32Array;
    const c = this.aCol.array as Float32Array;
    for (const p of this.pool) {
      if (!p.on) continue;
      p.t += dt;
      if (p.t >= p.life) {
        p.on = false;
        continue;
      }
      const f = Math.exp(-p.drag * dt);
      p.vx *= f; p.vz *= f;
      p.vy = p.vy * f - p.grav * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.floor && p.y < 0.04) {
        p.y = 0.04;
        p.vx *= 0.2; p.vz *= 0.2; p.vy = 0;
      }
      p.rot += p.spin * dt;
      const k = p.t / p.life;
      a[n * 3] = p.x; a[n * 3 + 1] = p.y; a[n * 3 + 2] = p.z;
      b[n * 4] = p.s0 + (p.s1 - p.s0) * (1 - (1 - k) * (1 - k)); b[n * 4 + 1] = p.rot; b[n * 4 + 2] = p.add; b[n * 4 + 3] = p.shape;
      c[n * 4] = p.r; c[n * 4 + 1] = p.g; c[n * 4 + 2] = p.b; c[n * 4 + 3] = p.a * (1 - k * k);
      n++;
    }
    this.geo.instanceCount = n;
    this.mesh.visible = n > 0;
    for (const [at, s] of [[this.aPos, 3], [this.aPar, 4], [this.aCol, 4]] as const) {
      at.clearUpdateRanges();
      at.addUpdateRange(0, n * s);
      at.needsUpdate = true;
    }
  }
  dispose(): void {
    this.geo.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

/* ------------------------------------------------------------------ */

/** รอยบนพื้น: เลือด เขม่า แอ่งพิษ วงเตือนบอส เงาแสง — วงแหวนบัฟเฟอร์ + รายการสดต่อเฟรม */
export const DK = { blood: 0, scorch: 1, acid: 2, fire: 3, ring: 4, lane: 5, glow: 6, marker: 7 } as const;

export class GroundDecals {
  readonly mesh: THREE.Mesh;
  private readonly geo = new THREE.InstancedBufferGeometry();
  private readonly aA: THREE.InstancedBufferAttribute;
  private readonly aB: THREE.InstancedBufferAttribute;
  private readonly aC: THREE.InstancedBufferAttribute;
  private readonly keep: number;
  private readonly max: number;
  private cur = 0;
  private used = 0;
  private live = 0;
  private readonly uT = { value: 0 };

  constructor(keep: number, live: number, night: boolean) {
    this.keep = keep;
    this.max = keep + live;
    this.geo.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0.5, 0.5, 0, 0.5, 0.5, 0, -0.5, -0.5, 0, -0.5], 3));
    this.geo.setIndex([0, 1, 2, 0, 2, 3]);
    const attr = (): THREE.InstancedBufferAttribute => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(this.max * 4), 4);
      a.setUsage(THREE.DynamicDrawUsage);
      return a;
    };
    this.aA = attr(); // x z w d
    this.aB = attr(); // rot kind seed param
    this.aC = attr(); // rgba
    this.geo.setAttribute('iA', this.aA);
    this.geo.setAttribute('iB', this.aB);
    this.geo.setAttribute('iC', this.aC);
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation,
      uniforms: { uT: this.uT, uAmb: { value: night ? 0.3 : 0.95 } },
      vertexShader: `attribute vec4 iA,iB,iC; varying vec2 vU; varying vec4 vB,vC; varying vec2 vSz; 
        void main(){ vU=position.xz*vec2(2.0,2.0); vB=iB; vC=iC; vSz=iA.zw; vec2 p=position.xz*iA.zw; float c=cos(iB.x), s=sin(iB.x);
          vec3 w=vec3(iA.x+p.x*c+p.y*s, 0.025+iB.y*0.002, iA.y-p.x*s+p.y*c); gl_Position=projectionMatrix*viewMatrix*vec4(w,1.0); }`,
      fragmentShader: `uniform float uT,uAmb; varying vec2 vU,vSz; varying vec4 vB,vC; ${NOISE_GLSL}
        void main(){ float d=length(vU); int k=int(vB.y+0.5); vec3 c=vC.rgb; float a=0.0, add=0.0;
          if(k==0){ float n=fbm(vU*2.6+vB.z*50.0); a=smoothstep(0.62,0.4,d*0.72+ (n-0.5)*1.15); float w=smoothstep(0.55,0.2,n); c*=uAmb*(0.65+w*0.6); }
          else if(k==1){ float n=fbm(vU*3.0+vB.z*50.0); a=smoothstep(1.0,0.1,d+(n-0.5)*0.9)*0.85; c*=uAmb; }
          else if(k==2){ float n=fbm(vU*2.2+vB.z*20.0+uT*0.25); a=smoothstep(0.98,0.8,d+(n-0.5)*0.6); c*=0.55+smoothstep(0.55,0.75,n)*1.1; add=0.35; }
          else if(k==3){ float n=fbm(vU*2.4+vec2(0.0,uT*1.6)+vB.z*20.0); a=smoothstep(1.0,0.2,d+(0.5-n)*1.3); c=mix(vec3(1.0,0.18,0.03),vec3(1.0,0.75,0.25),n)*1.5; add=0.9; }
          else if(k==4){ float f=vB.w; float e=smoothstep(0.05,0.0,abs(d-0.97)); float fill=step(d,f)*0.34+smoothstep(0.03,0.0,abs(d-f))*0.5; a=(d<1.0? 0.16+e+fill:0.0); add=0.25; }
          else if(k==5){ float f=vB.w; float y=0.5-vU.y*0.5; float e=max(smoothstep(0.9,1.0,abs(vU.x)),0.0); float arrow=step(0.5,fract(y*vSz.y*0.5+abs(vU.x)*0.35-uT*2.0))*0.2; a=0.16+e*0.7+arrow+step(y,f)*0.28; add=0.25; }
          else if(k==6){ a=pow(max(0.0,1.0-d),2.0); add=1.0; }
          else { float e=smoothstep(0.08,0.0,abs(d-0.55-0.35*fract(uT*1.2))); a=e*(1.0-fract(uT*1.2)*0.6); add=0.6; }
          a*=vC.a; if(a<0.005) discard; gl_FragColor=vec4(c*a,a*(1.0-add));
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(this.geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
  }

  private write(i: number, kind: number, x: number, z: number, w: number, d: number, rot: number, color: number, alpha: number, param: number, seed: number): void {
    C.set(color);
    (this.aA.array as Float32Array).set([x, z, w, d], i * 4);
    (this.aB.array as Float32Array).set([rot, kind, seed, param], i * 4);
    (this.aC.array as Float32Array).set([C.r, C.g, C.b, alpha], i * 4);
  }
  /** รอยถาวร (ของเก่าถูกทับเมื่อเต็ม) */
  stamp(kind: number, x: number, z: number, size: number, color: number, alpha = 1): void {
    const s = Math.random();
    this.write(this.cur, kind, x, z, size, size, s * 6.28, color, alpha, 0, s);
    this.cur = (this.cur + 1) % this.keep;
    this.used = Math.min(this.keep, this.used + 1);
  }
  begin(time: number): void {
    this.uT.value = time;
    this.live = 0;
  }
  /** วาดเฉพาะเฟรมนี้ */
  draw(kind: number, x: number, z: number, w: number, d: number, rot: number, color: number, alpha: number, param = 0, seed = 0): void {
    if (this.used + this.live >= this.max) return;
    this.write(this.used + this.live++, kind, x, z, w, d, rot, color, alpha, param, seed);
  }
  end(): void {
    this.geo.instanceCount = this.used + this.live;
    this.mesh.visible = this.geo.instanceCount > 0;
    this.aA.needsUpdate = this.aB.needsUpdate = this.aC.needsUpdate = true;
  }
  dispose(): void {
    this.geo.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

/* ------------------------------------------------------------------ */

interface D { on: boolean; x: number; y: number; z: number; vx: number; vy: number; vz: number; rx: number; ry: number; wx: number; wy: number; t: number; life: number; sx: number; sy: number; sz: number; rest: boolean }

/** เศษชิ้นส่วนมีฟิสิกส์กระดอนพื้น: ปลอกกระสุน เศษไม้ ชิ้นเนื้อ */
export class Debris {
  readonly mesh: THREE.InstancedMesh;
  private readonly pool: D[] = [];
  private cur = 0;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler();
  private readonly s = new THREE.Vector3();
  private readonly v = new THREE.Vector3();
  onLand: (x: number, z: number, big: boolean) => void = () => {};

  /** geo = รูปทรงต้นแบบ, size = ขนาดจริงของมัน (ปรับให้พอดีกับขนาดที่สั่ง) */
  constructor(max: number, geo: THREE.BufferGeometry, size: readonly [number, number, number]) {
    const g = geo.clone().scale(1 / size[0], 1 / size[1], 1 / size[2]);
    g.computeVertexNormals();
    this.mesh = new THREE.InstancedMesh(g, new THREE.MeshLambertMaterial({ color: 0xffffff }), max);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    for (let i = 0; i < max; i++) {
      this.pool.push({ on: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, wx: 0, wy: 0, t: 0, life: 1, sx: 1, sy: 1, sz: 1, rest: false });
      this.mesh.setMatrixAt(i, this.m.makeScale(0, 0, 0));
      this.mesh.setColorAt(i, C.set(0xffffff));
    }
  }
  spawn(x: number, y: number, z: number, vx: number, vy: number, vz: number, sx: number, sy: number, sz: number, color: number, life: number): void {
    const i = this.cur;
    this.cur = (this.cur + 1) % this.pool.length;
    Object.assign(this.pool[i]!, { on: true, x, y, z, vx, vy, vz, sx, sy, sz, rx: Math.random() * 6, ry: Math.random() * 6, wx: (Math.random() - 0.5) * 30, wy: (Math.random() - 0.5) * 30, t: 0, life, rest: false });
    this.mesh.setColorAt(i, C.set(color));
    this.mesh.instanceColor!.needsUpdate = true;
  }
  update(dt: number): void {
    this.pool.forEach((d, i) => {
      if (!d.on) return;
      d.t += dt;
      if (d.t > d.life) {
        d.on = false;
        this.mesh.setMatrixAt(i, this.m.makeScale(0, 0, 0));
        return;
      }
      if (!d.rest) {
        d.vy -= 17 * dt;
        d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt;
        d.rx += d.wx * dt; d.ry += d.wy * dt;
        const f = d.sy * 0.5 + 0.01;
        if (d.y < f) {
          d.y = f;
          if (d.vy < -2) this.onLand(d.x, d.z, d.sx > 0.1);
          d.vy *= -0.34; d.vx *= 0.5; d.vz *= 0.5; d.wx *= 0.4; d.wy *= 0.4;
          if (Math.abs(d.vy) < 0.5) {
            d.rest = true;
            d.rx = Math.round(d.rx / Math.PI) * Math.PI;
          }
        }
      }
      const k = Math.min(1, (d.life - d.t) * 2);
      this.e.set(d.rx, d.ry, 0);
      this.mesh.setMatrixAt(i, this.m.compose(this.v.set(d.x, d.y, d.z), this.q.setFromEuler(this.e), this.s.set(d.sx * k, d.sy * k, d.sz * k)));
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.dispose();
  }
}
