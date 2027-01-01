import * as THREE from 'three';
import { shared, type Quality } from './materials.ts';

/**
 * ตัวละครสมจริงแบบ instanced
 * - รูปร่าง + texture + น้ำหนักกระดูก: assets/chars/<ชื่อ>.glb (สร้างจาก tools/art)
 * - ท่าทาง: assets/chars/clips.glb ใช้ร่วมกันทุกตัว เพราะทุกตัวพักในท่า T ทิศกระดูกเดียวกัน
 * CPU คิดกระดูก 22 ชิ้นต่อตัวแล้วเขียนลง DataTexture, GPU ทำ skinning ตัวละครแบบเดียวกันจึงใช้ draw call เดียว
 */

export const J = {
  pelvis: 0, spine1: 1, spine2: 2, spine3: 3, neck: 4, head: 5,
  clavL: 6, uArmL: 7, fArmL: 8, handL: 9, clavR: 10, uArmR: 11, fArmR: 12, handR: 13,
  thighL: 14, calfL: 15, footL: 16, ballL: 17, thighR: 18, calfR: 19, footR: 20, ballR: 21,
} as const;
export const JOINTS = 22;
const PARENT = [-1, 0, 1, 2, 3, 4, 3, 6, 7, 8, 3, 10, 11, 12, 0, 14, 15, 16, 0, 18, 19, 20];
const TEXELS = JOINTS * 3 + 3;

/* ---------------------------------------------------------------- โหลดไฟล์ */

interface GlbJson {
  asset: { extras: Record<string, unknown> };
  accessors: { bufferView: number; componentType: number; count: number; type: string; normalized?: boolean }[];
  bufferViews: { byteOffset: number; byteLength: number; byteStride?: number }[];
  meshes?: { name: string; primitives: { attributes: Record<string, number>; indices: number }[] }[];
  images?: { bufferView: number; mimeType: string }[];
}
const SIZE: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };

export class Glb {
  readonly j: GlbJson;
  private readonly bin: ArrayBuffer;
  constructor(buf: ArrayBuffer) {
    const v = new DataView(buf);
    const n = v.getUint32(12, true);
    this.j = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, n))) as GlbJson;
    this.bin = buf.slice(28 + n);
  }
  attribute(i: number): THREE.BufferAttribute | THREE.InterleavedBufferAttribute {
    const a = this.j.accessors[i]!;
    const v = this.j.bufferViews[a.bufferView]!;
    const T = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }[a.componentType]!;
    const n = SIZE[a.type]!;
    const arr = new T(this.bin, v.byteOffset, v.byteLength / T.BYTES_PER_ELEMENT);
    if (!v.byteStride) return new THREE.BufferAttribute(arr, n, a.normalized ?? false);
    return new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(arr, v.byteStride / T.BYTES_PER_ELEMENT), n, 0, a.normalized ?? false);
  }
  async texture(i: number, color: boolean): Promise<THREE.Texture> {
    const im = this.j.images![i]!;
    const v = this.j.bufferViews[im.bufferView]!;
    const blob = new Blob([new Uint8Array(this.bin, v.byteOffset, v.byteLength)], { type: im.mimeType });
    const bmp = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
    const t = new THREE.Texture(bmp);
    t.flipY = false;
    t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.anisotropy = 4;
    t.needsUpdate = true;
    return t;
  }
  geometry(i: number): THREE.BufferGeometry {
    const p = this.j.meshes![i]!.primitives[0]!;
    const g = new THREE.BufferGeometry();
    const map: Record<string, string> = { POSITION: 'position', NORMAL: 'normal', TEXCOORD_0: 'uv', COLOR_0: 'aMask', JOINTS_0: 'aJoint', WEIGHTS_0: 'aWeight' };
    for (const [k, name] of Object.entries(map)) if (p.attributes[k] !== undefined) g.setAttribute(name, this.attribute(p.attributes[k]!));
    g.setIndex(this.attribute(p.indices) as THREE.BufferAttribute);
    return g;
  }
}

export interface ClipInfo { start: number; frames: number; loop: boolean; speed: number }
export class ClipBank {
  readonly fps: number;
  readonly clips: Record<string, ClipInfo>;
  readonly rot: Int16Array;
  readonly pos: Float32Array;
  constructor(buf: ArrayBuffer) {
    const g = new Glb(buf);
    const x = g.j.asset.extras as { fps: number; clips: Record<string, ClipInfo>; rot: number; pos: number };
    this.fps = x.fps;
    this.clips = x.clips;
    this.rot = (g.attribute(x.rot) as THREE.BufferAttribute).array as Int16Array;
    this.pos = (g.attribute(x.pos) as THREE.BufferAttribute).array as Float32Array;
  }
  dur(name: string): number {
    return (this.clips[name]!.frames - 1) / this.fps;
  }
}

export class CharModel {
  readonly name: string;
  readonly lods: THREE.BufferGeometry[];
  readonly color: THREE.Texture;
  readonly detail: THREE.Texture;
  readonly joints: Float32Array;
  /** quaternion ท่าพักในโลกของแต่ละกระดูก */
  readonly rest: Float32Array;
  /** ตำแหน่งกระดูกเทียบแม่ (ในแกนของแม่) */
  readonly local: Float32Array;
  readonly height: number;
  constructor(name: string, lods: THREE.BufferGeometry[], color: THREE.Texture, detail: THREE.Texture, x: { joints: number[][]; rot: number[][]; height: number }) {
    this.name = name;
    this.lods = lods;
    this.color = color;
    this.detail = detail;
    this.joints = new Float32Array(x.joints.flat());
    this.rest = new Float32Array(x.rot.flat());
    this.height = x.height;
    this.local = new Float32Array(JOINTS * 3);
    for (let b = 0; b < JOINTS; b++) {
      const p = PARENT[b]!;
      if (p < 0) continue;
      const q = this.rest;
      vrot(this.local, b * 3, -q[p * 4]!, -q[p * 4 + 1]!, -q[p * 4 + 2]!, q[p * 4 + 3]!,
        this.joints[b * 3]! - this.joints[p * 3]!, this.joints[b * 3 + 1]! - this.joints[p * 3 + 1]!, this.joints[b * 3 + 2]! - this.joints[p * 3 + 2]!);
    }
  }
}

export async function loadChar(name: string, url: string): Promise<CharModel> {
  const g = new Glb(await fetchBuf(url));
  const [c, d] = await Promise.all([g.texture(0, true), g.texture(1, false)]);
  return new CharModel(name, g.j.meshes!.map((_, i) => g.geometry(i)), c, d, g.j.asset.extras as unknown as { joints: number[][]; rot: number[][]; height: number });
}
export async function fetchBuf(url: string): Promise<ArrayBuffer> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`โหลด ${url} ไม่ได้ (${r.status})`);
  return r.arrayBuffer();
}

/* ---------------------------------------------------------------- คณิตศาสตร์ quaternion บนอาร์เรย์ */

function vrot(o: Float32Array, i: number, x: number, y: number, z: number, w: number, a: number, b: number, c: number): void {
  const tx = 2 * (y * c - z * b), ty = 2 * (z * a - x * c), tz = 2 * (x * b - y * a);
  o[i] = a + w * tx + y * tz - z * ty;
  o[i + 1] = b + w * ty + z * tx - x * tz;
  o[i + 2] = c + w * tz + x * ty - y * tx;
}
function qmulTo(o: Float32Array, i: number, ax: number, ay: number, az: number, aw: number, bx: number, by: number, bz: number, bw: number): void {
  o[i] = aw * bx + ax * bw + ay * bz - az * by;
  o[i + 1] = aw * by - ax * bz + ay * bw + az * bx;
  o[i + 2] = aw * bz + ax * by - ay * bx + az * bw;
  o[i + 3] = aw * bw - ax * bx - ay * by - az * bz;
}

/* ---------------------------------------------------------------- ท่าทางหนึ่งตัว */

const tq = new THREE.Quaternion();
const te = new THREE.Euler();

export class SkelPose {
  /** การหมุนในแกนแม่ (จากคลิป) */
  readonly q = new Float32Array(JOINTS * 4);
  /** การหมุนเสริมในแกนตัวละคร (x = ก้ม/เงย, y = บิดซ้ายขวา, z = เอียง) */
  private readonly ex = new Float32Array(JOINTS * 4);
  private readonly has = new Uint8Array(JOINTS);
  /** ขนาดต่อกระดูก 0 = ขาดหาย */
  readonly s = new Float32Array(JOINTS);
  /** ตำแหน่งเชิงกราน หน่วยเป็นเท่าของความสูงสะโพก */
  px = 0;
  py = 1;
  pz = 0;
  x = 0;
  y = 0;
  z = 0;
  yaw = 0;
  pitch = 0;
  roll = 0;
  scale = 1;
  tint = 0xffffff;
  flash = 0;
  char = 0;
  glow = 1;
  shock = 0;
  gold = 0;
  /** ความเปียกเลือด 0..1 */
  gore = 0;
  /** กระดูกในแกนตัวละครหลัง solve */
  readonly gq = new Float32Array(JOINTS * 4);
  readonly gp = new Float32Array(JOINTS * 3);

  reset(): this {
    this.has.fill(0);
    this.s.fill(1);
    for (let b = 0; b < JOINTS; b++) {
      this.q[b * 4] = this.q[b * 4 + 1] = this.q[b * 4 + 2] = 0;
      this.q[b * 4 + 3] = 1;
    }
    this.px = this.pz = 0;
    this.py = 1;
    this.x = this.y = this.z = this.yaw = this.pitch = this.roll = 0;
    this.scale = 1;
    this.tint = 0xffffff;
    this.flash = this.char = this.shock = this.gold = this.gore = 0;
    this.glow = 1;
    return this;
  }

  /** อ่านคลิปที่เวลา t (วินาที); k < 1 = ผสมทับท่าเดิม; from = เริ่มจากกระดูกไหน (ใช้เฉพาะท่อนบน) */
  sample(bank: ClipBank, name: string, t: number, k = 1, mask?: Uint8Array): this {
    const c = bank.clips[name]!;
    const n = c.frames - 1;
    let f = t * bank.fps;
    if (c.loop) f = ((f % n) + n) % n;
    else f = Math.min(n, Math.max(0, f));
    const i = Math.min(n - 1, Math.floor(f));
    const u = f - i;
    const a = (c.start + i) * JOINTS * 4;
    const b = a + JOINTS * 4;
    const R = bank.rot;
    const q = this.q;
    for (let j = 0; j < JOINTS; j++) {
      if (mask && !mask[j]) continue;
      const o = j * 4;
      const ax = R[a + o]!, ay = R[a + o + 1]!, az = R[a + o + 2]!, aw = R[a + o + 3]!;
      const bx = R[b + o]!, by = R[b + o + 1]!, bz = R[b + o + 2]!, bw = R[b + o + 3]!;
      const s = (ax * bx + ay * by + az * bz + aw * bw < 0 ? -u : u) / 32767;
      const v = (1 - u) / 32767;
      let x = ax * v + bx * s, y = ay * v + by * s, z = az * v + bz * s, w = aw * v + bw * s;
      if (k < 1) {
        const d = (q[o]! * x + q[o + 1]! * y + q[o + 2]! * z + q[o + 3]! * w < 0 ? -k : k);
        const e = 1 - k;
        x = q[o]! * e + x * d; y = q[o + 1]! * e + y * d; z = q[o + 2]! * e + z * d; w = q[o + 3]! * e + w * d;
      }
      const l = 1 / (Math.hypot(x, y, z, w) || 1);
      q[o] = x * l; q[o + 1] = y * l; q[o + 2] = z * l; q[o + 3] = w * l;
    }
    if (!mask || mask[0]) {
      const P = bank.pos;
      const pa = (c.start + i) * 3;
      const m = (o: number): number => P[pa + o]! * (1 - u) + P[pa + 3 + o]! * u;
      this.px += (m(0) - this.px) * k;
      this.py += (m(1) - this.py) * k;
      this.pz += (m(2) - this.pz) * k;
    }
    return this;
  }

  /** หมุนกระดูก (และลูกทั้งหมด) เพิ่มในแกนตัวละคร */
  bend(b: number, x: number, y = 0, z = 0): this {
    tq.setFromEuler(te.set(x, y, z, 'YXZ'));
    const o = b * 4;
    if (this.has[b]) qmulTo(this.ex, o, tq.x, tq.y, tq.z, tq.w, this.ex[o]!, this.ex[o + 1]!, this.ex[o + 2]!, this.ex[o + 3]!);
    else {
      this.ex[o] = tq.x; this.ex[o + 1] = tq.y; this.ex[o + 2] = tq.z; this.ex[o + 3] = tq.w;
      this.has[b] = 1;
    }
    return this;
  }

  /** คำนวณตำแหน่ง/ทิศของทุกกระดูกในแกนตัวละคร (เริ่มจากกระดูก from เมื่อแก้บางส่วน) */
  solve(m: CharModel): this {
    const { gq, gp, q, ex, has } = this;
    const hip = m.joints[1]!;
    for (let b = 0; b < JOINTS; b++) {
      const o = b * 4;
      const p = PARENT[b]!;
      if (p < 0) {
        gq[o] = q[o]!; gq[o + 1] = q[o + 1]!; gq[o + 2] = q[o + 2]!; gq[o + 3] = q[o + 3]!;
        gp[0] = this.px * hip; gp[1] = this.py * hip; gp[2] = this.pz * hip;
      } else this.child(m, b, p);
      if (has[b]) qmulTo(gq, o, ex[o]!, ex[o + 1]!, ex[o + 2]!, ex[o + 3]!, gq[o]!, gq[o + 1]!, gq[o + 2]!, gq[o + 3]!);
    }
    return this;
  }
  private child(m: CharModel, b: number, p: number): void {
    const { gq, gp, q } = this;
    const o = b * 4;
    const r = p * 4;
    qmulTo(gq, o, gq[r]!, gq[r + 1]!, gq[r + 2]!, gq[r + 3]!, q[o]!, q[o + 1]!, q[o + 2]!, q[o + 3]!);
    const s = this.s[p]!;
    vrot(gp, b * 3, gq[r]!, gq[r + 1]!, gq[r + 2]!, gq[r + 3]!, m.local[b * 3]! * s, m.local[b * 3 + 1]! * s, m.local[b * 3 + 2]! * s);
    gp[b * 3] = gp[b * 3]! + gp[p * 3]!;
    gp[b * 3 + 1] = gp[b * 3 + 1]! + gp[p * 3 + 1]!;
    gp[b * 3 + 2] = gp[b * 3 + 2]! + gp[p * 3 + 2]!;
  }

  /**
   * งอแขนสองท่อนให้มือไปถึงจุด t (แกนตัวละคร) หลัง solve แล้ว
   * pole = ทิศที่ข้อศอกชี้ไป, hand = ทิศมือ (นิ้วชี้ไปทาง fwd ฝ่ามือหันไปทาง palm)
   */
  reach(m: CharModel, left: boolean, t: THREE.Vector3, pole: THREE.Vector3, fwd: THREE.Vector3, palm: THREE.Vector3, k = 1): void {
    const u = left ? J.uArmL : J.uArmR;
    const f = u + 1;
    const h = u + 2;
    const { gp, gq } = this;
    const S = v0.set(gp[u * 3]!, gp[u * 3 + 1]!, gp[u * 3 + 2]!);
    const jn = m.joints;
    const L1 = Math.hypot(jn[f * 3]! - jn[u * 3]!, jn[f * 3 + 1]! - jn[u * 3 + 1]!, jn[f * 3 + 2]! - jn[u * 3 + 2]!);
    const L2 = Math.hypot(jn[h * 3]! - jn[f * 3]!, jn[h * 3 + 1]! - jn[f * 3 + 1]!, jn[h * 3 + 2]! - jn[f * 3 + 2]!);
    const T = v1.copy(t);
    if (k < 1) T.lerp(v2.set(gp[h * 3]!, gp[h * 3 + 1]!, gp[h * 3 + 2]!), 1 - k);
    const d = v2.copy(T).sub(S);
    const len = Math.min(d.length(), (L1 + L2) * 0.999);
    d.normalize();
    T.copy(S).addScaledVector(d, len);
    const a = (L1 * L1 - L2 * L2 + len * len) / (2 * len);
    const r = Math.sqrt(Math.max(0, L1 * L1 - a * a));
    const n = v3.copy(pole).addScaledVector(d, -pole.dot(d)).normalize();
    const E = v4.copy(S).addScaledVector(d, a).addScaledVector(n, r);
    const side = left ? 1 : -1;
    const aim = (b: number, dir: THREE.Vector3, px: number, py: number, pz: number): void => {
      qa.setFromUnitVectors(v5.set(side, 0, 0), dir);
      const o = b * 4;
      qmulTo(gq, o, qa.x, qa.y, qa.z, qa.w, m.rest[o]!, m.rest[o + 1]!, m.rest[o + 2]!, m.rest[o + 3]!);
      gp[b * 3] = px; gp[b * 3 + 1] = py; gp[b * 3 + 2] = pz;
    };
    aim(u, v6.copy(E).sub(S).normalize(), S.x, S.y, S.z);
    aim(f, v6.copy(T).sub(E).normalize(), E.x, E.y, E.z);
    // มือ: ท่าพักนิ้วชี้ออกข้าง (side,0,0) ฝ่ามือคว่ำ (0,-1,0)
    basis(mA, v5.set(side, 0, 0), v6.set(0, -1, 0));
    basis(mB, fwd, palm);
    qa.setFromRotationMatrix(mB.multiply(mA.transpose()));
    const o = h * 4;
    qmulTo(gq, o, qa.x, qa.y, qa.z, qa.w, m.rest[o]!, m.rest[o + 1]!, m.rest[o + 2]!, m.rest[o + 3]!);
    gp[h * 3] = T.x; gp[h * 3 + 1] = T.y; gp[h * 3 + 2] = T.z;
  }

  /** เมทริกซ์ของกระดูกในโลก (ใช้ติดของกับตัว) */
  bone(b: number, out: THREE.Matrix4): THREE.Matrix4 {
    const o = b * 4;
    out.compose(v0.set(this.gp[b * 3]!, this.gp[b * 3 + 1]!, this.gp[b * 3 + 2]!), qa.set(this.gq[o]!, this.gq[o + 1]!, this.gq[o + 2]!, this.gq[o + 3]!), one);
    return out.premultiply(this.root(mA));
  }
  root(out: THREE.Matrix4): THREE.Matrix4 {
    return out.compose(v1.set(this.x, this.y, this.z), qb.setFromEuler(te.set(this.pitch, this.yaw, this.roll, 'YXZ')), v2.setScalar(this.scale));
  }
}
const v0 = new THREE.Vector3(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), v4 = new THREE.Vector3(), v5 = new THREE.Vector3(), v6 = new THREE.Vector3(), v7 = new THREE.Vector3();
const qa = new THREE.Quaternion(), qb = new THREE.Quaternion();
const mA = new THREE.Matrix4(), mB = new THREE.Matrix4();
const one = new THREE.Vector3(1, 1, 1);
function basis(m: THREE.Matrix4, f: THREE.Vector3, p: THREE.Vector3): void {
  const a = v7.copy(f).normalize();
  const c = new THREE.Vector3().crossVectors(a, p).normalize();
  const b = new THREE.Vector3().crossVectors(c, a);
  m.makeBasis(a, b, c);
}

/** กระดูกท่อนบน ใช้ผสมท่าบนล่างแยกกัน */
export const UPPER = new Uint8Array(JOINTS).fill(1, J.spine2, J.thighL);

/* ---------------------------------------------------------------- shader */

const VERT_PARS = /* glsl */ `
  uniform highp sampler2D uBones;
  attribute vec4 aJoint; attribute vec4 aWeight; attribute vec3 aMask;
  varying vec3 vMask; varying vec4 vFx; varying vec4 vFx2; varying vec3 vTint; varying vec3 vRest;
  mat4 rigB(float j){ int i=int(j+0.5)*3;
    vec4 a=texelFetch(uBones, ivec2(i,gl_InstanceID),0), c=texelFetch(uBones, ivec2(i+1,gl_InstanceID),0), d=texelFetch(uBones, ivec2(i+2,gl_InstanceID),0);
    return mat4(a.x,c.x,d.x,0.0, a.y,c.y,d.y,0.0, a.z,c.z,d.z,0.0, a.w,c.w,d.w,1.0); }
  mat4 rigSkin(){ return rigB(aJoint.x)*aWeight.x + rigB(aJoint.y)*aWeight.y + rigB(aJoint.z)*aWeight.z + rigB(aJoint.w)*aWeight.w; }
`;
const VERT_POS = /* glsl */ `
  vec3 transformed = (rigSkin()*vec4(position,1.0)).xyz;
  vMask = aMask; vRest = position;
  { vec4 t0=texelFetch(uBones, ivec2(${JOINTS * 3},gl_InstanceID),0); vTint=t0.rgb; 
    vFx=texelFetch(uBones, ivec2(${JOINTS * 3 + 1},gl_InstanceID),0); vFx2=texelFetch(uBones, ivec2(${JOINTS * 3 + 2},gl_InstanceID),0); }
`;

function patch(mat: THREE.Material, tex: { value: THREE.Texture | null }, mode: 'lit' | 'depth' | 'ghost', detail: boolean): void {
  mat.onBeforeCompile = (s) => {
    s.uniforms.uBones = tex;
    s.uniforms.uTime = shared.uTime;
    s.uniforms.uNight = shared.uNight;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${VERT_PARS}`)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = mat3(rigSkin()) * normal;')
      .replace('#include <begin_vertex>', VERT_POS);
    if (mode === 'ghost') {
      // ดันความลึกเข้าหากล้อง 1.6 ม. เงาจึงขึ้นเฉพาะเมื่อมีสิ่งใหญ่บังจริง
      s.vertexShader = s.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
        { vec4 gp = projectionMatrix * (mvPosition + vec4(0.0,0.0,1.6,0.0)); gl_Position.z = gp.z / gp.w * gl_Position.w; }`);
    }
    if (mode !== 'lit') return;
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vMask; varying vec4 vFx; varying vec4 vFx2; varying vec3 vTint; varying vec3 vRest; uniform float uTime; uniform float uNight;
        float rh(vec3 p){ p=fract(p*0.3183+0.1); p*=17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
        float rn(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
          return mix(mix(mix(rh(i),rh(i+vec3(1,0,0)),f.x),mix(rh(i+vec3(0,1,0)),rh(i+vec3(1,1,0)),f.x),f.y),
                     mix(mix(rh(i+vec3(0,0,1)),rh(i+vec3(1,0,1)),f.x),mix(rh(i+vec3(0,1,1)),rh(i+vec3(1,1,1)),f.x),f.y),f.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float wetBlood = 0.0;
        if (vFx2.y > 0.0) { float bn = rn(vRest*9.0+vFx2.z*31.0)*0.65 + rn(vRest*31.0)*0.35; wetBlood = smoothstep(0.86-vFx2.y*0.5, 0.94-vFx2.y*0.5, bn); }
        diffuseColor.rgb *= mix(vec3(1.0), vTint, clamp(vMask.x,0.0,1.0));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.13,0.008,0.005), wetBlood*0.9);
        { float lum = dot(diffuseColor.rgb, vec3(0.3,0.59,0.11)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0,0.62,0.16)*(0.25+lum*1.6), vFx2.x); }
        diffuseColor.rgb *= mix(1.0, 0.1, vFx.y);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        { vec3 gl = diffuseColor.rgb; totalEmissiveRadiance += gl * vMask.y * vMask.y * vFx.z * 5.0;
          float fr = pow(1.0 - saturate(dot(normalize(vNormal), normalize(vViewPosition))), 3.0);
          totalEmissiveRadiance += mix(vec3(0.10,0.085,0.075), vec3(0.03,0.045,0.07), uNight) * fr * (1.0 - vFx.y);
          totalEmissiveRadiance += vec3(0.9,0.5,0.36) * vFx.x * (0.10 + fr*0.9);
          totalEmissiveRadiance += vec3(0.25,0.7,1.6) * vFx.w * (0.5+0.5*sin(uTime*70.0)) * (0.25+fr); }`);
    if (detail) {
      s.fragmentShader = s.fragmentShader
        .replace('#include <roughnessmap_fragment>', `float roughnessFactor = texture2D(normalMap, vNormalMapUv).b;
          roughnessFactor = mix(mix(roughnessFactor, 0.2, wetBlood), 0.28, vFx2.x);`)
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vFx2.x * 0.85;')
        .replace('#include <normal_fragment_maps>', `vec3 mapN = vec3(texture2D( normalMap, vNormalMapUv ).xy * 2.0 - 1.0, 0.0);
          mapN.z = sqrt(saturate(1.0 - dot(mapN.xy, mapN.xy))); mapN.xy *= normalScale; normal = normalize( tbn * mapN );`);
    }
  };
  mat.customProgramCacheKey = () => `skin-${mode}-${detail}`;
}

const tintC = new THREE.Color();

/** ฝูงตัวละครที่ใช้โมเดลเดียวกัน */
export class SkinBatch {
  readonly group = new THREE.Group();
  readonly model: CharModel;
  readonly cap: number;
  private readonly geo: THREE.InstancedBufferGeometry;
  private readonly data: Float32Array;
  private readonly tex: THREE.DataTexture;
  private count = 0;
  private readonly meshes: THREE.Mesh[] = [];

  constructor(model: CharModel, cap: number, q: Quality, ghost: number | null, hero = false) {
    this.model = model;
    this.cap = cap;
    const src = model.lods[q === 'low' ? 1 : 0] ?? model.lods[0]!;
    this.geo = new THREE.InstancedBufferGeometry();
    for (const [k, a] of Object.entries(src.attributes)) this.geo.setAttribute(k, a);
    this.geo.setIndex(src.index);
    this.data = new Float32Array(TEXELS * cap * 4);
    this.tex = new THREE.DataTexture(this.data, TEXELS, cap, THREE.RGBAFormat, THREE.FloatType);
    const u = { value: this.tex };
    const detail = q !== 'low';
    const lit = detail
      ? new THREE.MeshStandardMaterial({ map: model.color, normalMap: model.detail, envMapIntensity: hero ? 1.15 : 1 })
      : new THREE.MeshLambertMaterial({ map: model.color });
    patch(lit, u, 'lit', detail);
    const body = new THREE.Mesh(this.geo, lit);
    body.castShadow = true;
    body.receiveShadow = detail;
    const depth = new THREE.MeshDepthMaterial();
    patch(depth, u, 'depth', false);
    body.customDepthMaterial = depth;
    body.renderOrder = 3;
    this.meshes.push(body);
    if (ghost !== null) {
      const g = new THREE.MeshBasicMaterial({ color: ghost, transparent: true, opacity: 0.3, depthFunc: THREE.GreaterDepth, depthWrite: false });
      patch(g, u, 'ghost', false);
      const gm = new THREE.Mesh(this.geo, g);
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

  /** เพิ่มหนึ่งตัวจากท่าที่ solve แล้ว */
  push(p: SkelPose): void {
    if (this.count >= this.cap) return;
    const o = this.count++ * TEXELS * 4;
    const d = this.data;
    const { rest, joints } = this.model;
    const E = p.root(mA).elements;
    for (let b = 0; b < JOINTS; b++) {
      const i = b * 4;
      // หมุนสะสม * ผกผันท่าพัก
      qmulTo(sq, 0, p.gq[i]!, p.gq[i + 1]!, p.gq[i + 2]!, p.gq[i + 3]!, -rest[i]!, -rest[i + 1]!, -rest[i + 2]!, rest[i + 3]!);
      const x = sq[0]!, y = sq[1]!, z = sq[2]!, w = sq[3]!;
      const s = p.s[b]!;
      const m00 = (1 - 2 * (y * y + z * z)) * s, m01 = 2 * (x * y - z * w) * s, m02 = 2 * (x * z + y * w) * s;
      const m10 = 2 * (x * y + z * w) * s, m11 = (1 - 2 * (x * x + z * z)) * s, m12 = 2 * (y * z - x * w) * s;
      const m20 = 2 * (x * z - y * w) * s, m21 = 2 * (y * z + x * w) * s, m22 = (1 - 2 * (x * x + y * y)) * s;
      const jx = joints[b * 3]!, jy = joints[b * 3 + 1]!, jz = joints[b * 3 + 2]!;
      const tx = p.gp[b * 3]! - (m00 * jx + m01 * jy + m02 * jz);
      const ty = p.gp[b * 3 + 1]! - (m10 * jx + m11 * jy + m12 * jz);
      const tz = p.gp[b * 3 + 2]! - (m20 * jx + m21 * jy + m22 * jz);
      const q = o + b * 12;
      for (let r = 0; r < 3; r++) {
        const a = E[r]!, c = E[r + 4]!, e = E[r + 8]!;
        d[q + r * 4] = a * m00 + c * m10 + e * m20;
        d[q + r * 4 + 1] = a * m01 + c * m11 + e * m21;
        d[q + r * 4 + 2] = a * m02 + c * m12 + e * m22;
        d[q + r * 4 + 3] = a * tx + c * ty + e * tz + E[r + 12]!;
      }
    }
    const f = o + JOINTS * 12;
    tintC.set(p.tint);
    d[f] = tintC.r; d[f + 1] = tintC.g; d[f + 2] = tintC.b; d[f + 3] = 0;
    d[f + 4] = p.flash; d[f + 5] = p.char; d[f + 6] = p.glow; d[f + 7] = p.shock;
    d[f + 8] = p.gold; d[f + 9] = p.gore; d[f + 10] = (p.x + p.z) % 1; d[f + 11] = 0;
  }

  end(): void {
    this.geo.instanceCount = this.count;
    for (const m of this.meshes) m.visible = this.count > 0;
    if (!this.count) return;
    // อัปโหลดเฉพาะแถวที่ใช้
    this.tex.clearUpdateRanges?.();
    this.tex.needsUpdate = true;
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
const sq = new Float32Array(4);
