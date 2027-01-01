import * as THREE from 'three';
import { Rng } from '../core/math.ts';
import { shared, type Quality } from './materials.ts';

/**
 * ระบบตัวละครมีกระดูกแบบ instanced
 * - รูปร่าง: ปั้นจากวงแหวนซ้อนกัน (ผิวต่อเนื่อง มีน้ำหนักกระดูกที่ข้อ) ไม่ใช่กล่องต่อกัน
 * - ท่าทาง: CPU คำนวณเมทริกซ์ 12 ชิ้นต่อตัว เขียนลง DataTexture แล้ว GPU ทำ skinning
 * ซอมบี้ทั้งพันธุ์จึงใช้ draw call เดียว
 */

export const B = {
  pelvis: 0, chest: 1, head: 2, uArmL: 3, fArmL: 4, uArmR: 5, fArmR: 6, thighL: 7, shinL: 8, thighR: 9, shinR: 10, aux: 11,
} as const;
export const BONES = 12;
const PARENT = [-1, 0, 1, 1, 3, 1, 5, 0, 7, 0, 9, 1];
const TEXELS = BONES * 3 + 2;

export type Pivots = Float32Array; // BONES*3

export interface Ring {
  y: number;
  rx: number;
  rz: number;
  x?: number;
  z?: number;
  bone: number;
  bone2?: number;
  w2?: number;
  color: number;
  glow?: number;
}

/** ตัวปั้นผิว: ทุกส่วนเป็นท่อแนวตั้งในท่ายืนแขนแนบตัว */
export class Sculpt {
  private readonly pos: number[] = [];
  private readonly col: number[] = [];
  private readonly glow: number[] = [];
  private readonly bone: number[] = [];
  private readonly wt: number[] = [];
  private readonly idx: number[] = [];
  private readonly rng: Rng;
  private readonly c = new THREE.Color();
  /** ความขรุขระของผิว และปริมาณคราบเลือด */
  lump = 0;
  gore = 0;

  constructor(seed: number) {
    this.rng = new Rng(seed);
  }

  private vert(x: number, y: number, z: number, color: number, glow: number, b: number, b2: number, w2: number): number {
    const r = this.rng;
    const l = this.lump;
    this.pos.push(x + r.range(-l, l), y + r.range(-l, l) * 0.6, z + r.range(-l, l));
    this.c.set(color);
    const k = glow > 0 ? 1 : r.range(0.86, 1.1);
    let { r: cr, g: cg, b: cb } = this.c;
    if (glow === 0 && r.chance(this.gore)) {
      cr = cr * 0.35 + 0.16;
      cg *= 0.18;
      cb *= 0.16;
    }
    this.col.push(cr * k, cg * k, cb * k);
    this.glow.push(glow);
    this.bone.push(b, b2);
    this.wt.push(w2);
    return this.pos.length / 3 - 1;
  }

  tube(rings: Ring[], seg = 10, cap = true): this {
    const start: number[] = [];
    for (const g of rings) {
      start.push(this.pos.length / 3);
      for (let i = 0; i < seg; i++) {
        const a = (i / seg) * Math.PI * 2;
        this.vert((g.x ?? 0) + Math.sin(a) * g.rx, g.y, (g.z ?? 0) + Math.cos(a) * g.rz, g.color, g.glow ?? 0, g.bone, g.bone2 ?? g.bone, g.w2 ?? 0);
      }
    }
    const up = rings[0]!.y < rings[rings.length - 1]!.y;
    for (let r = 0; r + 1 < rings.length; r++) {
      for (let i = 0; i < seg; i++) {
        const a = start[r]! + i;
        const b = start[r]! + ((i + 1) % seg);
        const c = start[r + 1]! + i;
        const d = start[r + 1]! + ((i + 1) % seg);
        if (up) this.idx.push(a, b, d, a, d, c);
        else this.idx.push(a, d, b, a, c, d);
      }
    }
    if (cap) {
      for (const end of [0, rings.length - 1]) {
        const g = rings[end]!;
        const v = this.vert(g.x ?? 0, g.y, g.z ?? 0, g.color, g.glow ?? 0, g.bone, g.bone2 ?? g.bone, g.w2 ?? 0);
        const s = start[end]!;
        const flip = (end === 0) === up;
        for (let i = 0; i < seg; i++) {
          const a = s + i;
          const b = s + ((i + 1) % seg);
          if (flip) this.idx.push(v, b, a);
          else this.idx.push(v, a, b);
        }
      }
    }
    return this;
  }

  /** ก้อนรีติดกับกระดูกเดียว */
  blob(x: number, y: number, z: number, rx: number, ry: number, rz: number, bone: number, color: number, glow = 0, seg = 8, rows = 5): this {
    const rings: Ring[] = [];
    for (let i = 0; i <= rows; i++) {
      const a = (i / rows) * Math.PI;
      const s = Math.max(0.04, Math.sin(a));
      rings.push({ y: y - Math.cos(a) * ry, rx: rx * s, rz: rz * s, x, z, bone, color, glow });
    }
    return this.tube(rings, seg);
  }

  /** กล่องมุมคม ใช้กับอุปกรณ์ */
  box(x: number, y: number, z: number, w: number, h: number, d: number, bone: number, color: number, glow = 0): this {
    const f: [number, number, number][][] = [
      [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]], [[1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1]],
      [[1, -1, 1], [1, -1, -1], [1, 1, -1], [1, 1, 1]], [[-1, -1, -1], [-1, -1, 1], [-1, 1, 1], [-1, 1, -1]],
      [[-1, 1, 1], [1, 1, 1], [1, 1, -1], [-1, 1, -1]], [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1]],
    ];
    const lump = this.lump;
    this.lump = 0;
    for (const q of f) {
      const k = q.map(([a, b, c]) => this.vert(x + (a * w) / 2, y + (b * h) / 2, z + (c * d) / 2, color, glow, bone, bone, 0));
      this.idx.push(k[0]!, k[1]!, k[2]!, k[0]!, k[2]!, k[3]!);
    }
    this.lump = lump;
    return this;
  }

  build(): THREE.InstancedBufferGeometry {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aGlow', new THREE.Float32BufferAttribute(this.glow, 1));
    g.setAttribute('aBone', new THREE.Float32BufferAttribute(this.bone, 2));
    g.setAttribute('aW2', new THREE.Float32BufferAttribute(this.wt, 1));
    g.setIndex(this.idx);
    g.computeVertexNormals();
    return g;
  }
}

/** ท่าทางของหนึ่งตัวในหนึ่งเฟรม */
export class Pose {
  /** euler ต่อกระดูก (ลำดับหมุน X → Z → Y) */
  readonly r = new Float32Array(BONES * 3);
  /** ขนาดต่อกระดูก (0 = ขาดหาย) */
  readonly s = new Float32Array(BONES).fill(1);
  x = 0;
  y = 0;
  z = 0;
  yaw = 0;
  pitch = 0;
  roll = 0;
  scale = 1;
  /** ยุบตัวตอนย่อ/เดิน */
  bob = 0;
  tint = 0xffffff;
  flash = 0;
  char = 0;
  glow = 1;
  shock = 0;

  reset(): this {
    this.r.fill(0);
    this.s.fill(1);
    this.x = this.y = this.z = this.yaw = this.pitch = this.roll = this.bob = 0;
    this.scale = 1;
    this.tint = 0xffffff;
    this.flash = this.char = this.shock = 0;
    this.glow = 1;
    return this;
  }
  set(b: number, x: number, y = 0, z = 0): this {
    this.r[b * 3] = x;
    this.r[b * 3 + 1] = y;
    this.r[b * 3 + 2] = z;
    return this;
  }
  add(b: number, x: number, y = 0, z = 0): this {
    this.r[b * 3] = this.r[b * 3]! + x;
    this.r[b * 3 + 1] = this.r[b * 3 + 1]! + y;
    this.r[b * 3 + 2] = this.r[b * 3 + 2]! + z;
    return this;
  }
}

const VERT_PARS = /* glsl */ `
  uniform highp sampler2D uBones;
  attribute vec2 aBone; attribute float aW2; attribute float aGlow;
  varying float vGlow; varying vec4 vFx; varying vec3 vTint;
  mat4 rigM(float b){ int i=int(b+0.5)*3; 
    vec4 a=texelFetch(uBones, ivec2(i,gl_InstanceID),0), c=texelFetch(uBones, ivec2(i+1,gl_InstanceID),0), d=texelFetch(uBones, ivec2(i+2,gl_InstanceID),0);
    return mat4(a.x,c.x,d.x,0.0, a.y,c.y,d.y,0.0, a.z,c.z,d.z,0.0, a.w,c.w,d.w,1.0); }
  mat4 rigSkin(){ return rigM(aBone.x)*(1.0-aW2) + rigM(aBone.y)*aW2; }
`;
const VERT_POS = /* glsl */ `
  vec3 transformed = (rigSkin()*vec4(position,1.0)).xyz;
  vGlow = aGlow;
  { vec4 t0=texelFetch(uBones, ivec2(${BONES * 3},gl_InstanceID),0); vFx=texelFetch(uBones, ivec2(${BONES * 3 + 1},gl_InstanceID),0);
    vTint = aGlow < 0.0 ? t0.rgb : vec3(1.0); vFx.x=t0.a; }
`;

function patch(mat: THREE.Material, tex: { value: THREE.Texture | null }, mode: 'lit' | 'depth' | 'ghost'): void {
  mat.onBeforeCompile = (s) => {
    s.uniforms.uBones = tex;
    s.uniforms.uTime = shared.uTime;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${VERT_PARS}`)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = mat3(rigSkin()) * normal;')
      .replace('#include <begin_vertex>', VERT_POS);
    if (mode === 'ghost') {
      // ดันความลึกเข้าหากล้อง 1.6 ม. เงาจึงขึ้นเฉพาะเมื่อมีสิ่งใหญ่บังจริง ไม่ทับแขนขาหรือปืนของตัวเอง
      s.vertexShader = s.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
        { vec4 gp = projectionMatrix * (mvPosition + vec4(0.0,0.0,1.6,0.0)); gl_Position.z = gp.z / gp.w * gl_Position.w; }`);
    }
    if (mode === 'lit') {
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\n varying float vGlow; varying vec4 vFx; varying vec3 vTint; uniform float uTime;')
        .replace('#include <color_fragment>', `#include <color_fragment>
          diffuseColor.rgb *= vTint * mix(1.0, 0.12, vFx.y);`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          totalEmissiveRadiance += diffuseColor.rgb * max(vGlow,0.0) * vFx.z;
          totalEmissiveRadiance += vec3(1.0,0.82,0.7) * vFx.x * 0.9;
          totalEmissiveRadiance += vec3(0.25,0.7,1.6) * vFx.w * (0.5+0.5*sin(uTime*70.0));`);
    }
  };
  mat.customProgramCacheKey = () => `rig-${mode}`;
}

const tintC = new THREE.Color();

/** กลุ่มตัวละครรูปร่างเดียวกัน */
export class RigBatch {
  readonly group = new THREE.Group();
  readonly pivots: Pivots;
  readonly cap: number;
  private readonly geo: THREE.InstancedBufferGeometry;
  private readonly data: Float32Array;
  private readonly tex: THREE.DataTexture;
  private count = 0;
  private readonly meshes: THREE.Mesh[] = [];

  constructor(geo: THREE.InstancedBufferGeometry, pivots: Pivots, cap: number, q: Quality, ghost: number | null) {
    this.geo = geo;
    this.pivots = pivots;
    this.cap = cap;
    this.data = new Float32Array(TEXELS * cap * 4);
    this.tex = new THREE.DataTexture(this.data, TEXELS, cap, THREE.RGBAFormat, THREE.FloatType);
    this.tex.needsUpdate = true;
    const u = { value: this.tex };
    const lit = q === 'low' ? new THREE.MeshLambertMaterial({ vertexColors: true }) : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0.02 });
    patch(lit, u, 'lit');
    const body = new THREE.Mesh(geo, lit);
    body.castShadow = true;
    body.receiveShadow = q === 'high';
    const depth = new THREE.MeshDepthMaterial();
    patch(depth, u, 'depth');
    body.customDepthMaterial = depth;
    body.renderOrder = 3;
    this.meshes.push(body);
    if (ghost !== null) {
      // เงาสีเมื่อถูกตึกบัง ให้เห็นตัวตลอด
      const g = new THREE.MeshBasicMaterial({ color: ghost, transparent: true, opacity: 0.34, depthFunc: THREE.GreaterDepth, depthWrite: false });
      patch(g, u, 'ghost');
      const gm = new THREE.Mesh(geo, g);
      gm.renderOrder = 2;
      this.meshes.push(gm);
    }
    for (const m of this.meshes) {
      m.frustumCulled = false;
      m.visible = false;
      this.group.add(m);
    }
  }

  begin(): void {
    this.count = 0;
  }

  /** เพิ่มหนึ่งตัว คืน index หรือ -1 ถ้าเต็ม */
  push(p: Pose): number {
    if (this.count >= this.cap) return -1;
    const i = this.count++;
    const o = i * TEXELS * 4;
    const d = this.data;
    const pv = this.pivots;

    // รากตัว: T * Ry(yaw) * Rx(pitch) * Rz(roll) * S
    const cy = Math.cos(p.yaw), sy = Math.sin(p.yaw);
    const cx = Math.cos(p.pitch), sx = Math.sin(p.pitch);
    const cz = Math.cos(p.roll), sz = Math.sin(p.roll);
    const k = p.scale;
    const R = root;
    R[0] = (cy * cz + sy * sx * sz) * k; R[1] = (-cy * sz + sy * sx * cz) * k; R[2] = sy * cx * k; R[3] = p.x;
    R[4] = cx * sz * k; R[5] = cx * cz * k; R[6] = -sx * k; R[7] = p.y;
    R[8] = (-sy * cz + cy * sx * sz) * k; R[9] = (sy * sz + cy * sx * cz) * k; R[10] = cy * cx * k; R[11] = p.z;

    for (let b = 0; b < BONES; b++) {
      const par = PARENT[b]!;
      const po = par < 0 ? -1 : o + par * 12;
      const px = pv[b * 3]!, py = pv[b * 3 + 1]!, pz = pv[b * 3 + 2]!;
      const ax = p.r[b * 3]!, ay = p.r[b * 3 + 1]!, az = p.r[b * 3 + 2]!;
      const s = p.s[b]!;
      const Cx = Math.cos(ax), Sx = Math.sin(ax), Cy = Math.cos(ay), Sy = Math.sin(ay), Cz = Math.cos(az), Sz = Math.sin(az);
      // L = Ry * Rz * Rx * s
      const l00 = Cy * Cz * s, l01 = (-Cy * Sz * Cx + Sy * Sx) * s, l02 = (Cy * Sz * Sx + Sy * Cx) * s;
      const l10 = Sz * s, l11 = Cz * Cx * s, l12 = -Cz * Sx * s;
      const l20 = -Sy * Cz * s, l21 = (Sy * Sz * Cx + Cy * Sx) * s, l22 = (-Sy * Sz * Sx + Cy * Cx) * s;
      // ย้ายจุดหมุนไปที่ pivot
      const tx = px - (l00 * px + l01 * py + l02 * pz);
      const ty = py - (l10 * px + l11 * py + l12 * pz) + (b === 0 ? p.bob : 0);
      const tz = pz - (l20 * px + l21 * py + l22 * pz);
      const bo = o + b * 12;
      for (let r = 0; r < 3; r++) {
        const m0 = po < 0 ? R[r * 4]! : d[po + r * 4]!;
        const m1 = po < 0 ? R[r * 4 + 1]! : d[po + r * 4 + 1]!;
        const m2 = po < 0 ? R[r * 4 + 2]! : d[po + r * 4 + 2]!;
        const m3 = po < 0 ? R[r * 4 + 3]! : d[po + r * 4 + 3]!;
        d[bo + r * 4] = m0 * l00 + m1 * l10 + m2 * l20;
        d[bo + r * 4 + 1] = m0 * l01 + m1 * l11 + m2 * l21;
        d[bo + r * 4 + 2] = m0 * l02 + m1 * l12 + m2 * l22;
        d[bo + r * 4 + 3] = m0 * tx + m1 * ty + m2 * tz + m3;
      }
    }
    const f = o + BONES * 12;
    tintC.set(p.tint);
    d[f] = tintC.r; d[f + 1] = tintC.g; d[f + 2] = tintC.b; d[f + 3] = p.flash;
    d[f + 4] = 0; d[f + 5] = p.char; d[f + 6] = p.glow; d[f + 7] = p.shock;
    return i;
  }

  /** เมทริกซ์ของกระดูก คูณด้วยจุดในท่าตั้งต้น */
  boneMatrix(i: number, b: number, out: THREE.Matrix4): THREE.Matrix4 {
    const o = i * TEXELS * 4 + b * 12;
    const d = this.data;
    return out.set(
      d[o]!, d[o + 1]!, d[o + 2]!, d[o + 3]!,
      d[o + 4]!, d[o + 5]!, d[o + 6]!, d[o + 7]!,
      d[o + 8]!, d[o + 9]!, d[o + 10]!, d[o + 11]!,
      0, 0, 0, 1,
    );
  }

  end(): void {
    this.geo.instanceCount = this.count;
    for (const m of this.meshes) m.visible = this.count > 0;
    if (this.count) this.tex.needsUpdate = true;
  }

  dispose(): void {
    this.tex.dispose();
    for (const m of this.meshes) {
      (m.material as THREE.Material).dispose();
      (m.customDepthMaterial as THREE.Material | undefined)?.dispose();
    }
    this.geo.dispose();
  }
}
const root = new Float32Array(12);
