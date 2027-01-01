import * as THREE from 'three';
import { SIGNS, type Building, type MapData } from '../config/maps.ts';
import { PROPS, type PropKind } from '../config/props.ts';
import { Rng } from '../core/math.ts';
import type { World } from '../sim/world.ts';
import { assets } from './assets.ts';
import { lib, type ItemSet } from './library.ts';
import { beamMaterial, ground as groundMat, solid, wall as wallMat, type Quality } from './materials.ts';

/** สร้างเมืองทั้งด่านจาก MapData: พื้นถนน ตึก ป้าย ของในฉาก แนวกันชน */

const GROUND_PX = 2048;

/** สีเส้นถนน ป้ายบนพื้น และคราบ (โปร่งใส) วางทับลายพื้นใน shader */
function paintGround(m: MapData, k: number): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = cv.height = GROUND_PX * k;
  const g = cv.getContext('2d')!;
  g.scale(k, k);
  const rng = new Rng(77);
  const s = GROUND_PX / (m.half * 2);
  const X = (v: number): number => (v + m.half) * s;
  // เส้นแบ่งเลนตามถนน
  const line = (x0: number, z0: number, x1: number, z1: number, w: number, c: string, dash: number[] = []): void => {
    g.strokeStyle = c;
    g.lineWidth = w * s;
    g.setLineDash(dash.map((d) => d * s));
    g.beginPath();
    g.moveTo(X(x0), X(z0));
    g.lineTo(X(x1), X(z1));
    g.stroke();
    g.setLineDash([]);
  };
  const white = 'rgba(214,212,200,.85)';
  const yellow = 'rgba(214,160,40,.9)';
  const road = (c: number, w: number, vertical: boolean): void => {
    const a = (u: number, v0: number, v1: number, lw: number, col: string, d?: number[]): void =>
      vertical ? line(c + u, v0, c + u, v1, lw, col, d) : line(v0, c + u, v1, c + u, lw, col, d);
    if (w > 9) {
      a(-0.14, -m.half, m.half, 0.1, yellow);
      a(0.14, -m.half, m.half, 0.1, yellow);
      a(-w / 4, -m.half, m.half, 0.12, white, [1.6, 1.8]);
      a(w / 4, -m.half, m.half, 0.12, white, [1.6, 1.8]);
    } else a(0, -m.half, m.half, 0.11, w > 5 ? yellow : white, [1.3, 1.6]);
    // ขอบทางขาวแดง
    for (const e of [-1, 1]) a((w / 2 - 0.1) * e, -m.half, m.half, 0.16, 'rgba(205,202,192,.75)', [1, 1]);
    for (const e of [-1, 1]) {
      g.lineDashOffset = s;
      a((w / 2 - 0.1) * e, -m.half, m.half, 0.16, 'rgba(170,40,34,.75)', [1, 1]);
      g.lineDashOffset = 0;
    }
  };
  const roadsX = m.cols.slice(1).map(([x0], i) => ({ c: (x0 + m.cols[i]![1]) / 2, w: x0 - m.cols[i]![1] }));
  const roadsZ = m.rows.slice(1).map(([z0], i) => ({ c: (z0 + m.rows[i]![1]) / 2, w: z0 - m.rows[i]![1] }));
  for (const r of roadsX) road(r.c, r.w, true);
  for (const r of roadsZ) road(r.c, r.w, false);
  // สี่แยก: ลบเส้นแล้ววาดทางม้าลาย
  for (const a of roadsX) {
    for (const b of roadsZ) {
      g.clearRect(X(a.c - a.w / 2), X(b.c - b.w / 2), a.w * s, b.w * s);
      if (a.w > 5 && b.w > 5) {
        g.fillStyle = white;
        for (let i = -a.w / 2 + 0.5; i < a.w / 2 - 0.4; i += 1) for (const e of [-1, 1]) g.fillRect(X(a.c + i), X(b.c + e * (b.w / 2 + 1) - 0.8), 0.52 * s, 1.6 * s);
        for (let i = -b.w / 2 + 0.5; i < b.w / 2 - 0.4; i += 1) for (const e of [-1, 1]) g.fillRect(X(a.c + e * (a.w / 2 + 1) - 0.8), X(b.c + i), 1.6 * s, 0.52 * s);
      }
      // ฝาท่อ
      g.fillStyle = '#26282c';
      g.beginPath();
      g.arc(X(a.c), X(b.c), 0.62 * s, 0, 7);
      g.fill();
      g.strokeStyle = '#6b6f75';
      g.lineWidth = 2;
      for (const q of [0.58, 0.4, 0.2]) {
        g.beginPath();
        g.arc(X(a.c), X(b.c), q * s, 0, 7);
        g.stroke();
      }
    }
  }
  // ช่องจอดรถ
  for (const b of m.blocks) if (b.lot === 'K') for (let i = 0; i < 5; i++) line(b.x0 + 0.85 + i * 2.75, b.z0 + 1.2, b.x0 + 0.85 + i * 2.75, b.z0 + 6.2, 0.1, white);
  // จุดปลอดภัย
  const z = m.safe;
  g.fillStyle = 'rgba(20,90,72,.42)';
  g.fillRect(X(z.x - z.hw), X(z.z - z.hd), z.hw * 2 * s, z.hd * 2 * s);
  g.strokeStyle = '#ffd21f';
  g.lineWidth = 0.2 * s;
  g.strokeRect(X(z.x - z.hw), X(z.z - z.hd), z.hw * 2 * s, z.hd * 2 * s);
  g.fillStyle = 'rgba(255,255,255,.9)';
  g.font = `700 ${0.95 * s}px K2D`;
  g.textAlign = 'center';
  g.fillText('จุดปลอดภัย', X(z.x), X(z.z + z.hd - 0.7));
  // พื้นที่รั้วไฟฟ้า
  for (const t of m.traps) {
    g.save();
    g.beginPath();
    g.rect(X(t.x - t.hw), X(t.z - t.hd), t.hw * 2 * s, t.hd * 2 * s);
    g.clip();
    g.strokeStyle = 'rgba(255,210,31,.5)';
    g.lineWidth = 0.28 * s;
    for (let i = -8; i < 12; i++) {
      g.beginPath();
      g.moveTo(X(t.x - t.hw + i), X(t.z + t.hd));
      g.lineTo(X(t.x - t.hw + i + t.hd * 2), X(t.z - t.hd));
      g.stroke();
    }
    g.restore();
    g.strokeStyle = 'rgba(255,210,31,.85)';
    g.lineWidth = 0.1 * s;
    g.strokeRect(X(t.x - t.hw), X(t.z - t.hd), t.hw * 2 * s, t.hd * 2 * s);
  }
  // คราบน้ำมัน รอยร้าว ใบปลิว
  for (let i = 0; i < 90; i++) {
    const x = rng.range(0, GROUND_PX);
    const y = rng.range(0, GROUND_PX);
    const r = rng.range(8, 46);
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, `rgba(12,12,14,${rng.range(0.12, 0.4)})`);
    gr.addColorStop(1, 'rgba(12,12,14,0)');
    g.fillStyle = gr;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // รอยเบรก
  for (let i = 0; i < 26; i++) {
    const x = rng.range(0, GROUND_PX);
    const y = rng.range(0, GROUND_PX);
    const a = rng.range(0, 6.28);
    const l = rng.range(50, 170);
    g.strokeStyle = `rgba(14,14,15,${rng.range(0.25, 0.55)})`;
    g.lineWidth = 0.19 * s;
    for (const o of [-0.72, 0.72]) {
      g.beginPath();
      g.moveTo(x - Math.sin(a) * o * s, y + Math.cos(a) * o * s);
      g.quadraticCurveTo(x + Math.cos(a) * l * 0.5 - Math.sin(a) * (o * s + 14), y + Math.sin(a) * l * 0.5 + Math.cos(a) * (o * s + 14), x + Math.cos(a) * l - Math.sin(a) * o * s, y + Math.sin(a) * l + Math.cos(a) * o * s);
      g.stroke();
    }
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** แผ่นป้ายร้านทั้งหมดในเท็กซ์เจอร์เดียว (4×4) */
function signAtlas(): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = 1024;
  cv.height = 1024;
  const g = cv.getContext('2d')!;
  SIGNS.forEach(([text, bg, fg], i) => {
    const x = (i % 4) * 256;
    const y = Math.floor(i / 4) * 256;
    g.save();
    g.beginPath();
    g.rect(x, y, 256, 256);
    g.clip();
    g.fillStyle = bg;
    g.fillRect(x, y, 256, 256);
    g.strokeStyle = fg;
    g.lineWidth = 6;
    g.strokeRect(x + 9, y + 20, 238, 216);
    g.fillStyle = fg;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    let px = 120;
    do g.font = `800 ${px}px K2D`; while (g.measureText(text).width > 206 && (px -= 4) > 30);
    g.translate(x + 128, y + 136);
    // ป้ายจริงกว้าง ~4:1 จึงยืดตัวอักษรแนวตั้งชดเชย
    g.scale(1, Math.min(2.6, 190 / px));
    g.fillText(text, 0, 0);
    g.restore();
  });
  // แดดเลีย คราบน้ำ สนิมขอบ รูพรุน
  const rng = new Rng(5);
  for (let i = 0; i < 900; i++) {
    const x = rng.range(0, 1024);
    const y = rng.range(0, 1024);
    const r = rng.range(3, 34);
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    const c = rng.pick(['30,26,20', '30,26,20', '88,52,26', '190,186,170']);
    gr.addColorStop(0, `rgba(${c},${rng.range(0.08, 0.34)})`);
    gr.addColorStop(1, `rgba(${c},0)`);
    g.fillStyle = gr;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (let i = 0; i < 260; i++) {
    const y = Math.floor(rng.range(0, 4)) * 256 + 18;
    g.fillStyle = `rgba(34,26,18,${rng.range(0.08, 0.3)})`;
    g.fillRect(rng.range(0, 1024), y, rng.range(1, 5), rng.range(30, 220));
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** สะสมแผ่นสี่เหลี่ยมพร้อม uv สี และความสว่างหน้าต่าง */
class Quads {
  private readonly p: number[] = [];
  private readonly n: number[] = [];
  private readonly u: number[] = [];
  private readonly c: number[] = [];
  private readonly l: number[] = [];
  /** มุมเรียงทวนเข็มเมื่อมองจากด้านหน้า: ล่างซ้าย ล่างขวา บนขวา บนซ้าย */
  quad(v: readonly (readonly [number, number, number])[], uv: readonly [number, number, number, number], col: THREE.Color, lit = 0): this {
    const a = v[0]!;
    const b = v[1]!;
    const d = v[3]!;
    const e1 = [b[0]! - a[0]!, b[1]! - a[1]!, b[2]! - a[2]!];
    const e2 = [d[0]! - a[0]!, d[1]! - a[1]!, d[2]! - a[2]!];
    const n = [e1[1]! * e2[2]! - e1[2]! * e2[1]!, e1[2]! * e2[0]! - e1[0]! * e2[2]!, e1[0]! * e2[1]! - e1[1]! * e2[0]!];
    const len = Math.hypot(n[0]!, n[1]!, n[2]!) || 1;
    const [u0, v0, u1, v1] = uv;
    const us = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
    for (const i of [0, 1, 2, 0, 2, 3]) {
      this.p.push(...v[i]!);
      this.n.push(n[0]! / len, n[1]! / len, n[2]! / len);
      this.u.push(us[i]![0]!, us[i]![1]!);
      this.c.push(col.r, col.g, col.b);
      this.l.push(lit);
    }
    return this;
  }
  /** กล่องปูลายต่อเนื่อง t เมตรต่อแผ่น (เลือกหน้า) */
  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, t: number, col: THREE.Color, faces = 'tnswe'): this {
    const f = (v: [number, number, number][], a: number, b: number, w: number, h: number): void => void this.quad(v, [a / t, b / t, (a + w) / t, (b + h) / t], col);
    if (faces.includes('t')) f([[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], x0, -z1, x1 - x0, z1 - z0);
    if (faces.includes('s')) f([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], x0, y0, x1 - x0, y1 - y0);
    if (faces.includes('n')) f([[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], -x1, y0, x1 - x0, y1 - y0);
    if (faces.includes('e')) f([[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], -z1, y0, z1 - z0, y1 - y0);
    if (faces.includes('w')) f([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], z0, y0, z1 - z0, y1 - y0);
    return this;
  }
  get empty(): boolean {
    return !this.p.length;
  }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('aLit', new THREE.Float32BufferAttribute(this.l, 1));
    return g;
  }
}

/** ช่องในแผ่นหน้าตึก (3x3) ตามลำดับใน tools/art/street.py */
const FACADE = { shops: [0, 1, 3, 4, 5], mart: 2, uppers: [6, 7, 8] } as const;
const cell = (i: number): [number, number, number, number] => {
  const x = (i % 3) / 3;
  const y = 1 - (Math.floor(i / 3) + 1) / 3;
  return [x + 0.0008, y + 0.0008, x + 1 / 3 - 0.0008, y + 1 / 3 - 0.0008];
};

/** ผิวของตึกหนึ่งมุมเมือง: หน้าร้าน ผนังปูน ผนังอิฐ ดาดฟ้า */
interface Skin { face: Quads; plaster: Quads; brick: Quads; roof: Quads }
const newSkin = (): Skin => ({ face: new Quads(), plaster: new Quads(), brick: new Quads(), roof: new Quads() });
const grey = (v: number): THREE.Color => new THREE.Color(v, v, v);

/** ตำแหน่งของตกแต่งที่วางด้วย InstancedMesh */
class Scatter {
  readonly at = new Map<string, { m: THREE.Matrix4; tint: THREE.Color }[]>();
  put(k: string, x: number, y: number, z: number, yaw = 0, sx = 1, sy = 1, sz = 1, tint: THREE.Color = WHITE): void {
    const l = this.at.get(k) ?? [];
    l.push({ m: new THREE.Matrix4().makeRotationY(yaw).scale(new THREE.Vector3(sx, sy, sz)).setPosition(x, y, z), tint });
    this.at.set(k, l);
  }
}
const WHITE = new THREE.Color(1, 1, 1);

function addBuilding(s: Skin, d: Scatter, b: Building, rng: Rng, night: boolean): void {
  const { x, z, hw, hd, h } = b;
  const w = hw * 2;
  const tint = new THREE.Color(b.color).lerp(new THREE.Color(0x8c8a84), 0.45);
  const side = b.variant % 2 ? s.brick : s.plaster;
  const tile = b.variant % 2 ? 1.84 : 3.6;
  const kind = b.style === 'mart' ? FACADE.mart : FACADE.shops[(b.sign * 3 + b.variant) % FACADE.shops.length]!;
  const lit = night ? (rng.chance(0.7) ? rng.range(0.5, 1) * (rng.chance(0.15) ? -1 : 1) : 0) : 0.5;
  s.face.quad([[x - hw, 0, z + hd], [x + hw, 0, z + hd], [x + hw, h, z + hd], [x - hw, h, z + hd]], cell(kind), grey(1).lerp(tint, 0.35), lit);
  side.box(x - hw, 0, z - hd, x + hw, h, z + hd, tile, side === s.brick ? grey(0.95) : tint, 'nwe');
  s.roof.box(x - hw, h - 0.1, z - hd, x + hw, h, z + hd, 4, grey(rng.range(0.8, 1.1)), 't');
  // ขอบกันตก
  const top = tint.clone().multiplyScalar(0.85);
  for (const e of [-1, 1]) {
    s.plaster.box(x - hw, h - 0.05, z + e * (hd - 0.09) - 0.09, x + hw, h + 0.32, z + e * (hd - 0.09) + 0.09, 3.6, top);
    s.plaster.box(x + e * (hw - 0.09) - 0.09, h - 0.05, z - hd + 0.18, x + e * (hw - 0.09) + 0.09, h + 0.32, z + hd - 0.18, 3.6, top, 'twe');
  }
  const rx = (): number => x + rng.range(-hw + 0.9, hw - 0.9);
  const rz = (): number => z + rng.range(-hd + 0.8, hd - 0.8);
  if (rng.chance(0.7)) d.put('tank', rx(), h, rz(), rng.range(0, 6));
  for (let i = 0; i < 2; i++) if (rng.chance(0.65)) d.put('ac', rx(), h, rz(), rng.pick([0, 0.1, 1.6, 3.1]));
  if (rng.chance(0.45)) d.put('dish', rx(), h, rz(), rng.range(-0.6, 0.6));
  if (rng.chance(0.3)) d.put('trash', rx(), h, rz(), rng.range(0, 6), 0.9);
  if (b.style !== 'mart') {
    const c = new THREE.Color(rng.pick([0x8c2a22, 0x2c5a48, 0x2a4468, 0xa06a24, 0x5a5650])).multiplyScalar(1.7);
    d.put('awning', x, 2.18, z + hd + 0.42, 0, (w - 0.3) / 4, 1, 1, c);
    if (rng.chance(0.5)) d.put('ac', x + rng.range(-hw + 0.9, hw - 0.9), h - 1.35, z + hd + 0.17, 0, 0.9, 0.9, 0.9);
  }
}

/** รัศมีรอบจุดที่กล้องมองซึ่งอาจเห็นได้ (เผื่อเงาและจอกว้าง) */
const SIGHT = 27;
/** ของชนิดเดียวกันทั้งแผนที่ แต่ส่งให้ GPU วาดเฉพาะชิ้นใกล้จอ */
class Near {
  readonly mesh: THREE.InstancedMesh;
  readonly all: Float32Array;
  private readonly tints: Float32Array;
  readonly n: number;
  constructor(mesh: THREE.InstancedMesh) {
    this.mesh = mesh;
    this.n = mesh.count;
    this.all = (mesh.instanceMatrix.array as Float32Array).slice();
    this.tints = (mesh.geometry.attributes.aTint!.array as Float32Array).slice();
  }
  set(i: number, m: THREE.Matrix4): void {
    m.toArray(this.all, i * 16);
  }
  pick(x: number, z: number): void {
    const M = this.mesh.instanceMatrix;
    const T = this.mesh.geometry.attributes.aTint as THREE.InstancedBufferAttribute;
    let k = 0;
    for (let i = 0; i < this.n; i++) {
      const o = i * 16;
      const dx = this.all[o + 12]! - x;
      const dz = this.all[o + 14]! - z;
      if (dx * dx + dz * dz > SIGHT * SIGHT || this.all[o + 15] === 0 || this.all[o + 5] === 0) continue;
      (M.array as Float32Array).set(this.all.subarray(o, o + 16), k * 16);
      (T.array as Float32Array).set(this.tints.subarray(i * 4, i * 4 + 4), k * 4);
      k++;
    }
    this.mesh.count = k;
    this.mesh.visible = k > 0;
    M.needsUpdate = T.needsUpdate = true;
  }
}
interface PropBatch { near: Near; ids: number[] }

export class City {
  readonly group = new THREE.Group();
  private readonly map: MapData;
  private readonly world: World;
  private readonly batches: PropBatch[] = [];
  private readonly decor: Near[] = [];
  private seenX = 1e9;
  private seenZ = 1e9;
  private readonly loaded: { i: number; obj: THREE.Object3D }[] = [];
  private readonly wreck: THREE.InstancedMesh;
  private wrecks = 0;
  private readonly barrier: THREE.ShaderMaterial;
  private barrierHit = 0;
  /** เท็กซ์เจอร์ที่ฉากนี้สร้างเอง (ของในคลังกลางใช้ร่วมกัน ห้ามทิ้ง) */
  private readonly owned: THREE.Texture[] = [];
  private readonly trapMeshes: THREE.Mesh[] = [];
  private readonly alive: boolean[];

  constructor(w: World, q: Quality) {
    this.world = w;
    const m = (this.map = w.map);
    this.quality = q;
    this.alive = w.props.map(() => true);
    const rng = new Rng(m.half * 999);

    const d = new Scatter();
    this.buildGround(q);

    // ตึก แบ่งเป็น 4 ก้อนตามมุมเมืองเพื่อ frustum culling
    const quads = [newSkin(), newSkin(), newSkin(), newSkin()];
    const signPos: number[] = [];
    const signUv: number[] = [];
    for (const b of m.buildings) {
      const k = (b.x > 0 ? 1 : 0) + (b.z > 0 ? 2 : 0);
      addBuilding(quads[k]!, d, b, rng, m.night);
      // ป้ายเอียงขึ้นรับกล้อง
      const sw = Math.min(b.hw * 2 - 0.3, 4.2);
      const y0 = b.style === 'mart' ? 2.3 : 2.36;
      const y1 = y0 + 0.8;
      const z0 = b.z + b.hd + 0.3;
      const z1 = b.z + b.hd + 0.14;
      const u = (b.sign % 4) / 4;
      const v = 1 - Math.floor(b.sign / 4) / 4;
      const quad: [number, number, number, number, number][] = [
        [b.x - sw / 2, y0, z0, u, v - 0.25], [b.x + sw / 2, y0, z0, u + 0.25, v - 0.25], [b.x + sw / 2, y1, z1, u + 0.25, v], [b.x - sw / 2, y1, z1, u, v],
      ];
      for (const i of [0, 1, 2, 0, 2, 3]) {
        const c = quad[i]!;
        signPos.push(c[0], c[1], c[2]);
        signUv.push(c[3], c[4]);
      }
      // กล่องป้าย
      const dk = grey(0.28);
      quads[k]!.plaster.quad([[b.x - sw / 2, y1, z1], [b.x + sw / 2, y1, z1], [b.x + sw / 2, y1, b.z + b.hd], [b.x - sw / 2, y1, b.z + b.hd]], [0, 0, 1, 0.1], dk)
        .quad([[b.x + sw / 2, y0, z0], [b.x + sw / 2, y0, b.z + b.hd], [b.x + sw / 2, y1, b.z + b.hd], [b.x + sw / 2, y1, z1]], [0, 0, 0.1, 0.2], dk)
        .quad([[b.x - sw / 2, y0, b.z + b.hd], [b.x - sw / 2, y0, z0], [b.x - sw / 2, y1, z1], [b.x - sw / 2, y1, b.z + b.hd]], [0, 0, 0.1, 0.2], dk);
    }
    this.addPerimeter(quads, d, rng);
    this.addStreetLife(d, rng);
    const faceMat = wallMat(q, lib.t('facade'), lib.t('facade_n'), lib.t('facade_e'));
    const mats = { face: faceMat, plaster: wallMat(q, lib.t('plaster'), lib.t('plaster_n')), brick: wallMat(q, lib.t('brick'), lib.t('brick_n')), roof: wallMat(q, lib.t('roof'), lib.t('roof_n')) };
    for (const sk of quads) {
      for (const k of ['face', 'plaster', 'brick', 'roof'] as const) {
        if (sk[k].empty) continue;
        const mesh = new THREE.Mesh(sk[k].build(), mats[k]);
        mesh.castShadow = mesh.receiveShadow = true;
        this.group.add(mesh);
      }
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.Float32BufferAttribute(signPos, 3));
    sg.setAttribute('uv', new THREE.Float32BufferAttribute(signUv, 2));
    sg.computeVertexNormals();
    const atlas = signAtlas();
    this.owned.push(atlas);
    const signMat = new THREE.MeshLambertMaterial({ map: atlas, emissive: 0xffffff, emissiveMap: atlas, emissiveIntensity: m.night ? 0.3 : 0.1, side: THREE.DoubleSide });
    this.group.add(new THREE.Mesh(sg, signMat));

    // ของในฉาก
    const byKind = new Map<PropKind, number[]>();
    m.props.forEach((p, i) => {
      const l = byKind.get(p.kind) ?? [];
      l.push(i);
      byKind.set(p.kind, l);
    });
    const mat = new THREE.Matrix4();
    for (const [kind, ids] of byKind) {
      if (assets.models.has(kind)) {
        for (const i of ids) {
          const s = m.props[i]!;
          const o = assets.models.get(kind)!.scene.clone(true);
          o.position.set(s.x, 0, s.z);
          o.rotation.y = (s.rot ? Math.PI / 2 : 0) + s.yaw;
          this.group.add(o);
          this.loaded.push({ i, obj: o });
        }
        continue;
      }
      const im = this.instances(kind, ids.length);
      ids.forEach((i, n) => {
        const s = m.props[i]!;
        mat.makeRotationY((s.rot ? Math.PI / 2 : 0) + s.yaw).setPosition(s.x, 0, s.z);
        im.setMatrixAt(n, mat);
        if (kind === 'sedan') setTint(im, n, new THREE.Color(SEDANS[i % SEDANS.length]!), 1);
      });
      this.batches.push({ near: new Near(im), ids });
    }
    for (const [k, l] of d.at) {
      const im = this.instances(k, l.length);
      l.forEach((e, n) => {
        im.setMatrixAt(n, e.m);
        setTint(im, n, e.tint, 1);
      });
      this.decor.push(new Near(im));
    }
    this.wreck = this.instances('wreck', 40);
    this.wreck.count = 0;

    // ลำแสงไฟถนนตอนกลางคืน
    if (m.night) {
      const cone = new THREE.CylinderGeometry(0.16, 2.7, 4.1, 24, 1, true);
      for (const l of m.lights) {
        if (l.y < 3.5) continue;
        const c = new THREE.Mesh(cone, beamMaterial(l.color, 0.16));
        c.position.set(l.x, l.y - 2, l.z);
        c.renderOrder = 6;
        this.group.add(c);
      }
    }

    // แนวกันชนจุดปลอดภัย
    this.barrier = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      uniforms: { uT: { value: 0 }, uHp: { value: 1 }, uHit: { value: 0 }, uUp: { value: 1 } },
      vertexShader: 'varying vec2 vUv; varying vec3 vP; void main(){ vUv=uv; vP=(modelMatrix*vec4(position,1.0)).xyz; gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.0); }',
      fragmentShader: `uniform float uT,uHp,uHit,uUp; varying vec2 vUv; varying vec3 vP;
        void main(){ float u=vP.x+vP.z; float h=1.0-vUv.y;
          float mesh=smoothstep(0.86,1.0,abs(fract((u+vP.y)*1.6)*2.0-1.0))+smoothstep(0.86,1.0,abs(fract((u-vP.y)*1.6)*2.0-1.0));
          float scan=smoothstep(0.92,1.0,sin(vP.y*9.0-uT*5.0));
          vec3 c=mix(vec3(1.0,0.18,0.1),vec3(0.15,0.95,0.7),uHp);
          float a=(0.12+mesh*0.34+scan*0.25)*(0.25+h*0.75)+uHit*0.6*h;
          a*=uUp; gl_FragColor=vec4(c*a,a); }`,
    });
    const s = m.safe;
    for (const [x, z, len, ry] of [[s.x, s.z - s.hd, s.hw * 2, 0], [s.x, s.z + s.hd, s.hw * 2, 0], [s.x - s.hw, s.z, s.hd * 2, Math.PI / 2], [s.x + s.hw, s.z, s.hd * 2, Math.PI / 2]] as const) {
      const f = new THREE.Mesh(new THREE.PlaneGeometry(len, 1.15), this.barrier);
      f.position.set(x, 0.575, z);
      f.rotation.y = ry;
      f.renderOrder = 7;
      this.group.add(f);
    }
    // ตะแกรงไฟฟ้า
    const zap = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uT: this.barrier.uniforms.uT! },
      vertexShader: 'varying vec3 vP; void main(){ vP=(modelMatrix*vec4(position,1.0)).xyz; gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.0); }',
      fragmentShader: `uniform float uT; varying vec3 vP;
        float h(float n){ return fract(sin(n)*43758.5453); }
        void main(){ float a=0.0; for(int i=0;i<5;i++){ float k=float(i); float z=sin(vP.x*(2.0+k)+uT*(9.0+k*3.0))*0.35+sin(vP.x*9.0+uT*31.0+k)*0.14+(k-2.0)*0.85; 
          a+=0.05/(abs(fract(vP.z*0.2+0.5)*5.0-2.5-z)+0.03)*step(0.25,h(floor(uT*22.0)+k)); }
          a=min(a,1.6)+0.1; gl_FragColor=vec4(vec3(0.35,0.75,1.0)*a,a); }`,
    });
    for (const t of m.traps) {
      const f = new THREE.Mesh(new THREE.PlaneGeometry(t.hw * 2, t.hd * 2), zap);
      f.rotation.x = -Math.PI / 2;
      f.position.set(t.x, 0.12, t.z);
      f.visible = false;
      f.renderOrder = 5;
      this.group.add(f);
      this.trapMeshes.push(f);
    }
  }

  private readonly mats = new Map<ItemSet, THREE.Material>();
  private readonly quality: Quality;
  private instances(kind: string, n: number): THREE.InstancedMesh {
    const it = lib.item(kind);
    let mat = this.mats.get(it.set);
    if (!mat) this.mats.set(it.set, (mat = solid(this.quality, it.set, { hole: true, wet: true })));
    const g = it.geo.clone();
    const im = new THREE.InstancedMesh(g, mat, n);
    g.setAttribute('aTint', new THREE.InstancedBufferAttribute(new Float32Array(n * 4).fill(1), 4));
    im.castShadow = im.receiveShadow = true;
    im.frustumCulled = false;
    this.group.add(im);
    return im;
  }

  /** พื้นถนน บล็อกทางเท้า/ลาน และขอบทาง */
  private buildGround(q: Quality): void {
    const m = this.map;
    const paint = paintGround(m, q === 'low' ? 1 : 2);
    this.owned.push(paint);
    const wet = m.night ? 1 : 0.35;
    const mk = (n: string, w: number): THREE.Material => groundMat(q, lib.t(n), lib.t(`${n}_n`), paint, m.half, w);
    const add = (g: THREE.BufferGeometry, mt: THREE.Material): void => {
      const me = new THREE.Mesh(g, mt);
      me.receiveShadow = true;
      this.group.add(me);
      this.grounds.push(me);
    };
    const flat = (x0: number, z0: number, x1: number, z1: number, y: number, t: number, o: Quads): Quads => o.quad([[x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0]], [x0 / t, -z1 / t, x1 / t, -z0 / t], WHITE);
    const h = m.half;
    add(flat(-h - 9, -h - 9, h + 9, h + 9, 0, 4, new Quads()).build(), mk('asphalt', wet));
    const by: Record<string, { q: Quads; t: number }> = { paver: { q: new Quads(), t: 2.4 }, concrete: { q: new Quads(), t: 4 }, dirt: { q: new Quads(), t: 4 } };
    const curb = new Quads();
    for (const b of m.blocks) {
      const k = 'PT'.includes(b.lot) ? 'dirt' : 'KCGQ'.includes(b.lot) ? 'concrete' : 'paver';
      flat(b.x0, b.z0, b.x1, b.z1, 0.012, by[k]!.t, by[k]!.q);
      const c = grey(0.8);
      for (const e of [b.z0, b.z1]) curb.box(b.x0 - 0.1, 0, e - 0.1, b.x1 + 0.1, 0.075, e + 0.1, 3.6, c);
      for (const e of [b.x0, b.x1]) curb.box(e - 0.1, 0, b.z0 + 0.1, e + 0.1, 0.075, b.z1 - 0.1, 3.6, c, 'twe');
    }
    for (const [k, v] of Object.entries(by)) if (!v.q.empty) add(v.q.build(), mk(k, wet * 0.55));
    const cm = new THREE.Mesh(curb.build(), wallMat(q, lib.t('plaster'), lib.t('plaster_n')));
    cm.receiveShadow = true;
    this.group.add(cm);
    const skirt = new THREE.Mesh(new THREE.PlaneGeometry(300, 300), new THREE.MeshBasicMaterial({ color: m.night ? 0x05070a : 0x2b2624 }));
    skirt.rotation.x = -Math.PI / 2;
    skirt.position.y = -0.06;
    this.group.add(skirt);
  }
  /** พื้นทั้งหมด ไม่ต้องวาดในเงาสะท้อน */
  readonly grounds: THREE.Object3D[] = [];
  /** จุดที่มีไฟลุก (ถังไฟ) ให้ view ใส่เปลวไฟ */
  readonly fires: { x: number; z: number }[] = [];

  /** ของเล็ก ๆ ริมทางที่ไม่มีผลกับการเดิน: ถุงขยะ กรวย หัวดับเพลิง ลวดหนาม ถังไฟ ป้อมจุดปลอดภัย */
  private addStreetLife(d: Scatter, rng: Rng): void {
    const m = this.map;
    const busy = (x: number, z: number, r: number): boolean =>
      m.buildings.some((b) => Math.abs(x - b.x) < b.hw + r && Math.abs(z - b.z) < b.hd + r)
      || m.props.some((p) => Math.hypot(p.x - x, p.z - z) < (PROPS[p.kind].r || Math.hypot(PROPS[p.kind].hw, PROPS[p.kind].hd)) + r)
      || (Math.abs(x - m.safe.x) < m.safe.hw + r + 0.3 && Math.abs(z - m.safe.z) < m.safe.hd + r + 0.3);
    for (const b of m.blocks) {
      if (b.lot === 'S') continue;
      for (let i = 0; i < 9; i++) {
        // ตามขอบทางเท้า ชิดตึก
        const onX = rng.chance(0.5);
        const e = rng.chance(0.5);
        const x = onX ? rng.range(b.x0 + 0.6, b.x1 - 0.6) : e ? b.x0 + 0.5 : b.x1 - 0.5;
        const z = onX ? (e ? b.z0 + 0.5 : b.z1 - 0.5) : rng.range(b.z0 + 0.6, b.z1 - 0.6);
        const k = rng.pick(['trash', 'trash', 'trash', 'trash', 'cone', 'hydrant']);
        const r = k === 'trash' ? 0.25 : 0.15;
        if (busy(x, z, r)) continue;
        d.put(k, x, 0, z, rng.range(0, 6.28), k === 'trash' ? rng.range(0.8, 1.15) : 1, 1, 1);
      }
    }
    // กรวยรอบฝาท่อบางจุด
    for (const s of m.spawns) {
      if (Math.abs(s.x) > m.half - 3 || Math.abs(s.z) > m.half - 3 || !rng.chance(0.5)) continue;
      for (const a of [0.4, 2.3, 4.4]) d.put('cone', s.x + Math.sin(a) * 1.3, 0, s.z + Math.cos(a) * 1.3, a);
    }
    // ถังไฟผิงริมสี่แยก
    for (const l of m.lights) {
      if (l.y < 3.5 || this.fires.length >= (m.night ? 9 : 5) || !rng.chance(0.42)) continue;
      const x = l.x - 1.9;
      const z = l.z - 1.75;
      if (busy(x, z, 0.35)) continue;
      d.put('firedrum', x, 0, z, rng.range(0, 6));
      this.fires.push({ x, z });
    }
    // ป้อมและกระสอบทรายมุมจุดปลอดภัย
    const s = m.safe;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        d.put('bags', s.x + sx * (s.hw - 0.75), 0, s.z + sz * (s.hd + 0.15), 0, 0.8);
        d.put('bags', s.x + sx * (s.hw + 0.15), 0, s.z + sz * (s.hd - 0.95), Math.PI / 2, 0.8);
      }
      d.put('flood', s.x + sx * (s.hw + 0.3), 0, s.z - s.hd - 0.3, -sx * 0.7, 1, 0.9);
    }
    d.put('booth', s.x - s.hw - 1.4, 0, s.z + s.hd - 0.9, 0.0);
  }

  /** ขอบเมือง: กำแพงคอนกรีตลวดหนาม และแนวตึกสูงเป็นฉากหลัง */
  private addPerimeter(q: Skin[], d: Scatter, rng: Rng): void {
    const m = this.map;
    const h = m.half;
    const put = (x: number, z: number): Skin => q[(x > 0 ? 1 : 0) + (z > 0 ? 2 : 0)]!;
    for (let a = -h; a < h - 1; a += 2.62) {
      for (const e of [-1, 1]) {
        const k = rng.chance(0.6) ? 'razor' : 'jersey';
        d.put(k, a + 1.3, 0, e * (h + 0.1), 0, 1, 1.35);
        d.put(k, e * (h + 0.1), 0, a + 1.3, Math.PI / 2, 1, 1.35);
      }
    }
    const tower = (x: number, z: number, w: number, dp: number, floors: number, face: 's' | 'e' | 'w'): void => {
      const p = put(x, z);
      const c = new THREE.Color(rng.pick([0x8a8278, 0x74808a, 0x96806c, 0x7c8a80])).multiplyScalar(m.night ? 0.8 : 1);
      const H = 3.6;
      const ht = floors * H;
      const len = face === 's' ? w : dp;
      const bays = Math.max(1, Math.round(len / 4.5));
      for (let f = 0; f < floors; f++) {
        const up = FACADE.uppers[rng.int(0, 2)]!;
        for (let i = 0; i < bays; i++) {
          const u0 = -len / 2 + (i * len) / bays;
          const u1 = u0 + len / bays;
          const lit = m.night ? (rng.chance(0.4) ? rng.range(0.3, 0.9) : 0) : rng.chance(0.3) ? 0.5 : 0;
          const uv = cell(f === 0 ? FACADE.shops[rng.int(0, 4)]! : up);
          const y0 = f * H;
          const y1 = y0 + H;
          if (face === 's') p.face.quad([[x + u0, y0, z + dp / 2], [x + u1, y0, z + dp / 2], [x + u1, y1, z + dp / 2], [x + u0, y1, z + dp / 2]], uv, c, lit);
          else if (face === 'e') p.face.quad([[x + w / 2, y0, z - u0], [x + w / 2, y0, z - u1], [x + w / 2, y1, z - u1], [x + w / 2, y1, z - u0]], uv, c, lit);
          else p.face.quad([[x - w / 2, y0, z + u0], [x - w / 2, y0, z + u1], [x - w / 2, y1, z + u1], [x - w / 2, y1, z + u0]], uv, c, lit);
        }
      }
      (rng.chance(0.5) ? p.brick : p.plaster).box(x - w / 2, 0, z - dp / 2, x + w / 2, ht, z + dp / 2, 3.6, c, 'nswe'.replace(face, ''));
      p.roof.box(x - w / 2, ht - 0.1, z - dp / 2, x + w / 2, ht, z + dp / 2, 4, WHITE, 't');
      d.put('tank', x + rng.range(-1, 1), ht, z, 0, 1.3, 1.3, 1.3);
    };
    for (let x = -h - 6; x < h + 8; ) {
      const w = rng.range(6, 10);
      tower(x + w / 2, -h - 4.6, w - 0.2, 6, rng.int(2, 4), 's');
      x += w;
    }
    for (const e of [-1, 1] as const) {
      for (let z = -h; z < h + 2; ) {
        const dp = rng.range(6, 10);
        tower(e * (h + 4.6), z + dp / 2, 6, dp - 0.2, rng.int(1, 2), e < 0 ? 'e' : 'w');
        z += dp;
      }
    }
  }

  hitBarrier(): void {
    this.barrierHit = 1;
  }

  update(dt: number, time: number): void {
    const w = this.world;
    const me = w.self;
    const moved = Math.abs(me.x - this.seenX) + Math.abs(me.z - this.seenZ) > 2.5;
    if (moved) {
      this.seenX = me.x;
      this.seenZ = me.z;
      for (const d of this.decor) d.pick(me.x, me.z);
    }
    this.barrierHit = Math.max(0, this.barrierHit - dt * 5);
    const u = this.barrier.uniforms;
    u.uT!.value = time;
    u.uHp!.value = w.zone.hp / w.zone.max;
    u.uHit!.value = this.barrierHit;
    u.uUp!.value = w.zone.up ? 1 : 0;
    this.trapMeshes.forEach((f, i) => (f.visible = w.traps[i]!.t > 0));

    // ของที่พังแล้วหายไป / รถกลายเป็นซาก / รถกันขโมยดังจะสั่น
    const mat = tmpM;
    for (const b of this.batches) {
      let dirty = false;
      b.ids.forEach((i, n) => {
        const st = w.props[i]!;
        const s = this.map.props[i]!;
        if (!st.alive && this.alive[i]) {
          this.alive[i] = false;
          b.near.set(n, mat.makeScale(0, 0, 0));
          dirty = true;
          if (PROPS[s.kind].boom === 'car' && this.wrecks < 40) {
            mat.makeRotationY((s.rot ? Math.PI / 2 : 0) + s.yaw).setPosition(s.x, 0, s.z);
            this.wreck.setMatrixAt(this.wrecks++, mat);
            this.wreck.count = this.wrecks;
            this.wreck.instanceMatrix.needsUpdate = true;
          }
        } else if (st.alive && st.alarmed && this.alive[i]) {
          const k = st.alarm > 0 ? Math.sin(time * 42) * 0.025 : 0;
          mat.makeRotationY((s.rot ? Math.PI / 2 : 0) + s.yaw + k).setPosition(s.x, Math.abs(k), s.z);
          b.near.set(n, mat);
          dirty = true;
        }
      });
      if (dirty || moved) b.near.pick(this.seenX, this.seenZ);
    }
    for (const l of this.loaded) l.obj.visible = w.props[l.i]!.alive;
  }

  dispose(): void {
    for (const t of this.owned) t.dispose();
    this.group.traverse((o) => {
      const me = o as THREE.Mesh;
      if (!me.isMesh) return;
      me.geometry.dispose();
      for (const mt of Array.isArray(me.material) ? me.material : [me.material]) {
        const mm = mt as THREE.MeshStandardMaterial;
        mm.dispose();
      }
    });
  }
}
const tmpM = new THREE.Matrix4();
const SEDANS = [0xd8d8d4, 0x6a7078, 0x2c3a4e, 0x7c2a26, 0x3a3d3c, 0xa8a294, 0x2f4a40];
function setTint(im: THREE.InstancedMesh, i: number, c: THREE.Color, clean: number): void {
  (im.geometry.attributes.aTint as THREE.InstancedBufferAttribute).setXYZW(i, c.r, c.g, c.b, clean);
}
