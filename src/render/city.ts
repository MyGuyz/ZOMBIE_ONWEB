import * as THREE from 'three';
import { SIGNS, type Building, type MapData } from '../config/maps.ts';
import { PROPS, type PropKind } from '../config/props.ts';
import { Rng } from '../core/math.ts';
import type { World } from '../sim/world.ts';
import { assets } from './assets.ts';
import { beamMaterial, surface, type Quality } from './materials.ts';
import { Parts } from './parts.ts';
import { propGeometry, wreckGeometry } from './propModels.ts';

/** สร้างเมืองทั้งด่านจาก MapData: พื้นถนน ตึก ป้าย ของในฉาก แนวกันชน */

const GROUND_PX = 2048;

function paintGround(m: MapData, k: number): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = cv.height = GROUND_PX * k;
  const g = cv.getContext('2d')!;
  g.scale(k, k);
  const rng = new Rng(77);
  const s = GROUND_PX / (m.half * 2);
  const X = (v: number): number => (v + m.half) * s;
  const night = m.night;
  g.fillStyle = night ? '#3b3f47' : '#5a5a5e';
  g.fillRect(0, 0, GROUND_PX, GROUND_PX);
  // ปะยางมะตอย
  for (let i = 0; i < 110; i++) {
    g.fillStyle = `rgba(${rng.chance(0.5) ? '20,20,24' : '120,118,116'},${rng.range(0.05, 0.16)})`;
    g.fillRect(rng.range(0, GROUND_PX), rng.range(0, GROUND_PX), rng.range(20, 130), rng.range(20, 130));
  }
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
  const white = night ? 'rgba(190,195,200,.5)' : 'rgba(238,234,222,.78)';
  const yellow = night ? 'rgba(205,165,50,.6)' : 'rgba(250,196,40,.9)';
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
    for (const e of [-1, 1]) a((w / 2 - 0.1) * e, -m.half, m.half, 0.16, night ? 'rgba(170,170,165,.5)' : 'rgba(240,238,230,.8)', [1, 1]);
    for (const e of [-1, 1]) {
      g.lineDashOffset = s;
      a((w / 2 - 0.1) * e, -m.half, m.half, 0.16, night ? 'rgba(150,40,40,.5)' : 'rgba(205,45,40,.8)', [1, 1]);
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
      g.fillStyle = night ? '#373b43' : '#56565a';
      g.fillRect(X(a.c - a.w / 2), X(b.c - b.w / 2), a.w * s, b.w * s);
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
  // ทางเท้าปูตัวหนอน / พื้นลานแต่ละแบบ
  for (const b of m.blocks) {
    const w = b.x1 - b.x0;
    const d = b.z1 - b.z0;
    const base: Record<string, string> = { P: night ? '#39452f' : '#64804a', T: '#3a4433', K: night ? '#33363d' : '#4a4a4f', C: '#40403f', G: '#77736a' };
    g.fillStyle = base[b.lot] ?? (night ? '#565a60' : '#a39c90');
    g.fillRect(X(b.x0), X(b.z0), w * s, d * s);
    if (!'PT'.includes(b.lot)) {
      const t = b.lot === 'K' || b.lot === 'C' ? 2.4 : 0.6;
      for (let x = 0; x < w; x += t) {
        for (let z = 0; z < d; z += t) {
          g.fillStyle = `rgba(${rng.chance(0.5) ? '0,0,0' : '255,240,220'},${rng.range(0, 0.09)})`;
          g.fillRect(X(b.x0 + x) + 1, X(b.z0 + z) + 1, t * s - 1.5, t * s - 1.5);
        }
      }
    } else {
      for (let i = 0; i < 500; i++) {
        g.fillStyle = rng.chance(0.5) ? 'rgba(30,45,20,.25)' : 'rgba(150,175,90,.18)';
        g.fillRect(X(rng.range(b.x0, b.x1)), X(rng.range(b.z0, b.z1)), 3, 5);
      }
      g.strokeStyle = night ? '#6a675f' : '#c4bba6';
      g.lineWidth = 1.3 * s;
      g.beginPath();
      g.moveTo(X(b.x0), X((b.z0 + b.z1) / 2));
      g.lineTo(X(b.x1), X((b.z0 + b.z1) / 2));
      g.stroke();
    }
    if (b.lot === 'K') for (let i = 0; i < 5; i++) line(b.x0 + 0.85 + i * 2.75, b.z0 + 1.2, b.x0 + 0.85 + i * 2.75, b.z0 + 6.2, 0.1, white);
    g.strokeStyle = night ? '#74787d' : '#cfc8ba';
    g.lineWidth = 0.22 * s;
    g.strokeRect(X(b.x0) + 2, X(b.z0) + 2, w * s - 4, d * s - 4);
  }
  // จุดปลอดภัย
  const z = m.safe;
  g.fillStyle = 'rgba(20,120,95,.5)';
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
  g.lineWidth = 1.4;
  for (let i = 0; i < 130; i++) {
    g.strokeStyle = `rgba(15,15,18,${rng.range(0.25, 0.6)})`;
    let x = rng.range(0, GROUND_PX);
    let y = rng.range(0, GROUND_PX);
    g.beginPath();
    g.moveTo(x, y);
    for (let k = 0; k < 6; k++) g.lineTo((x += rng.range(-16, 16)), (y += rng.range(-16, 16)));
    g.stroke();
  }
  for (let i = 0; i < 170; i++) {
    g.save();
    g.translate(rng.range(0, GROUND_PX), rng.range(0, GROUND_PX));
    g.rotate(rng.range(0, 6));
    g.fillStyle = rng.pick(['rgba(225,222,210,.6)', 'rgba(200,170,120,.5)', 'rgba(90,110,60,.6)', 'rgba(220,90,70,.5)']);
    g.fillRect(0, 0, rng.range(3, 8), rng.range(3, 7));
    g.restore();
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
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function addBuilding(p: Parts, b: Building, rng: Rng, night: boolean): void {
  const { x, z, hw, hd, h } = b;
  const c = b.color;
  const south = z + hd;
  const dark = new THREE.Color(c).multiplyScalar(0.62).getHex();
  const light = new THREE.Color(c).lerp(new THREE.Color(0xffffff), 0.25).getHex();
  p.box(hw * 2 - 0.02, h, hd * 2, x, h / 2, z, c);
  // ดาดฟ้า ขอบกันตก
  const roof = [0x8d8274, 0x7b7f82, 0x93705c, 0x6f7d70][b.variant]!;
  p.box(hw * 2 - 0.3, 0.05, hd * 2 - 0.3, x, h + 0.02, z, roof, { ao: false });
  for (const e of [-1, 1]) {
    p.box(hw * 2, 0.36, 0.15, x, h + 0.14, z + e * (hd - 0.075), light, { ao: false });
    p.box(0.15, 0.36, hd * 2, x + e * (hw - 0.075), h + 0.14, z, light, { ao: false });
  }
  // ด้านหน้าหันใต้ (ด้านที่กล้องเห็น)
  const w = hw * 2;
  const lit = (k: number): number => (night ? (rng.chance(0.3) ? k : 0) : rng.chance(0.18) ? k * 0.4 : 0);
  if (b.style === 'mart') {
    const g = night ? 1.1 : 0.45;
    p.box(w - 0.5, 1.9, 0.06, x, 1.05, south + 0.02, 0xd6f2ea, { glow: g }).box(w, 0.12, 0.14, x, 0.1, south + 0.04, 0x4a4f52);
    for (let i = 0; i <= 4; i++) p.box(0.07, 1.95, 0.1, x - w / 2 + 0.3 + (i * (w - 0.6)) / 4, 1.05, south + 0.05, 0xe8ecec);
    p.box(w, 0.16, 0.12, x, 2.1, south + 0.05, 0xff7a1f, { glow: 0.5 }).box(w, 0.1, 0.12, x, 2.24, south + 0.05, 0x1f9d4d, { glow: 0.5 });
  } else {
    // ประตูม้วน + หน้าต่างชั้นลอย
    const shut = rng.pick([0x8a9499, 0x6f8f9c, 0x9c8a6f, 0x5f7f6f]);
    p.box(w - 0.7, 1.75, 0.05, x, 0.9, south + 0.01, shut);
    for (let i = 0; i < 9; i++) p.box(w - 0.7, 0.03, 0.05, x, 0.18 + i * 0.19, south + 0.045, 0x59636a, { ao: false });
    const n = Math.max(2, Math.floor(w / 1.5));
    for (let i = 0; i < n; i++) {
      const wx = x - w / 2 + ((i + 0.5) * w) / n;
      const gl = lit(1.3);
      p.box(0.82, 0.62, 0.05, wx, h - 0.62, south + 0.02, gl ? 0xffd28a : 0x24303a, { glow: gl }).box(0.96, 0.07, 0.14, wx, h - 0.96, south + 0.06, light);
      p.box(0.04, 0.62, 0.07, wx, h - 0.62, south + 0.04, 0xd9d9d2);
      if (rng.chance(0.35)) p.box(0.6, 0.36, 0.3, wx, h - 1.18, south + 0.18, 0xdadedf).cyl(0.13, 0.13, 0.02, wx - 0.1, h - 1.18, south + 0.34, 0x4b5257, { rx: Math.PI / 2, seg: 10 });
    }
    // กันสาดผ้าใบ
    const aw = rng.pick([0xc8202a, 0x1f7d4d, 0x1d4fb8, 0xe08a1f]);
    const strips = Math.max(4, Math.round(w / 0.55));
    for (let i = 0; i < strips; i++) p.box(w / strips, 0.04, 0.95, x - w / 2 + ((i + 0.5) * w) / strips, 1.98, south + 0.42, i % 2 ? 0xf2eee2 : aw, { rx: 0.32, ao: false });
  }
  p.box(0.14, h, 0.14, x - hw + 0.05, h / 2, south + 0.02, dark);
  // ของบนดาดฟ้า: แท็งก์น้ำสแตนเลส คอมแอร์ จานดาวเทียม ราวตากผ้า
  const rx = (): number => x + rng.range(-hw + 0.8, hw - 0.8);
  const rz = (): number => z + rng.range(-hd + 0.7, hd - 0.7);
  if (rng.chance(0.7)) {
    const tx = rx();
    const tz = rz();
    p.cyl(0.42, 0.42, 0.95, tx, h + 0.75, tz, 0xc3ccd1, { seg: 14, ao: false }).cyl(0.42, 0.1, 0.16, tx, h + 1.3, tz, 0xaab4ba, { seg: 14, ao: false });
    for (const a of [0.3, 0.6]) p.cyl(0.43, 0.43, 0.03, tx, h + 0.4 + a, tz, 0x8f9aa0, { seg: 14, ao: false });
    p.box(0.7, 0.25, 0.7, tx, h + 0.15, tz, 0x6a6f72, { ao: false });
  }
  for (let i = 0; i < 2; i++) {
    if (rng.chance(0.6)) {
      const ax = rx();
      const az = rz();
      p.box(0.8, 0.55, 0.4, ax, h + 0.32, az, 0xd5dadb, { ao: false }).cyl(0.2, 0.2, 0.03, ax - 0.12, h + 0.34, az + 0.21, 0x3e464b, { rx: Math.PI / 2, seg: 10 });
    }
  }
  if (rng.chance(0.45)) p.add(new THREE.SphereGeometry(0.42, 12, 6, 0, 6.3, 0, 0.9), rx(), h + 0.75, rz(), rng.pick([0xd8232a, 0xe8e8e2, 0xff8a1f]), { rx: 2.3, ry: 0.4, ao: false });
  if (rng.chance(0.5) && hw > 1.9) {
    const lz = rz();
    p.box(hw * 1.3, 0.03, 0.03, x, h + 1.25, lz, 0x9aa1a5, { ao: false });
    for (const e of [-1, 1]) p.box(0.05, 1.2, 0.05, x + e * hw * 0.65, h + 0.65, lz, 0x9aa1a5, { ao: false });
    for (let i = 0; i < 4; i++) p.box(0.36, 0.55, 0.03, x - hw * 0.5 + i * hw * 0.34, h + 0.97, lz, rng.pick([0xffffff, 0xff5fa8, 0x4fa3d8, 0xffd21f, 0x6a4fb8]), { rx: rng.range(-0.2, 0.2), ao: false });
  }
  if (rng.chance(0.3)) {
    const px = rx();
    const pz = rz();
    p.box(0.9, 0.34, 0.5, px, h + 0.2, pz, 0x8a4a34, { ao: false });
    for (let i = 0; i < 3; i++) p.ball(0.2, px - 0.28 + i * 0.28, h + 0.48, pz, 0x4a7a3a, { ao: false });
  }
}

interface PropBatch { mesh: THREE.InstancedMesh; ids: number[] }

export class City {
  readonly group = new THREE.Group();
  private readonly map: MapData;
  private readonly world: World;
  private readonly batches: PropBatch[] = [];
  private readonly loaded: { i: number; obj: THREE.Object3D }[] = [];
  private readonly wreck: THREE.InstancedMesh;
  private wrecks = 0;
  private readonly barrier: THREE.ShaderMaterial;
  private barrierHit = 0;
  private readonly trapMeshes: THREE.Mesh[] = [];
  private readonly alive: boolean[];

  constructor(w: World, q: Quality) {
    this.world = w;
    const m = (this.map = w.map);
    this.alive = w.props.map(() => true);
    const rng = new Rng(m.half * 999);

    // พื้น
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(m.half * 2, m.half * 2), surface(q, { map: paintGround(m, q === 'low' ? 1 : 2), grime: 0.55, wet: m.night, rough: 0.9 }));
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.group.add(ground);
    const skirt = new THREE.Mesh(new THREE.PlaneGeometry(260, 260), new THREE.MeshBasicMaterial({ color: m.night ? 0x05070c : 0x2b2733 }));
    skirt.rotation.x = -Math.PI / 2;
    skirt.position.y = -0.06;
    this.group.add(skirt);

    // ตึก แบ่งเป็น 4 ก้อนตามมุมเมืองเพื่อ frustum culling
    const wall = surface(q, { glow: true, hole: true, grime: 0.5 });
    const quads = [new Parts(), new Parts(), new Parts(), new Parts()];
    const signPos: number[] = [];
    const signUv: number[] = [];
    for (const b of m.buildings) {
      const k = (b.x > 0 ? 1 : 0) + (b.z > 0 ? 2 : 0);
      addBuilding(quads[k]!, b, rng, m.night);
      // ป้ายเอียงขึ้นรับกล้อง
      const sw = Math.min(b.hw * 2 - 0.3, 4.2);
      const y0 = b.style === 'mart' ? 2.3 : 2.12;
      const y1 = y0 + 0.86;
      const z0 = b.z + b.hd + 0.56;
      const z1 = b.z + b.hd + 0.16;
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
      quads[k]!.box(sw + 0.1, 0.06, 0.06, b.x, y0, z0 - 0.03, 0x2a2c2e, { ao: false });
    }
    this.addPerimeter(quads, rng);
    for (const p of quads) {
      const mesh = new THREE.Mesh(p.build(), wall);
      mesh.castShadow = mesh.receiveShadow = true;
      this.group.add(mesh);
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.Float32BufferAttribute(signPos, 3));
    sg.setAttribute('uv', new THREE.Float32BufferAttribute(signUv, 2));
    sg.computeVertexNormals();
    const atlas = signAtlas();
    const signMat = new THREE.MeshLambertMaterial({ map: atlas, emissive: 0xffffff, emissiveMap: atlas, emissiveIntensity: m.night ? 0.95 : 0.22, side: THREE.DoubleSide });
    this.group.add(new THREE.Mesh(sg, signMat));

    // ของในฉาก
    const propMat = surface(q, { glow: true, hole: true, grime: 0.35 });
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
      const im = new THREE.InstancedMesh(propGeometry(kind), propMat, ids.length);
      ids.forEach((i, n) => {
        const s = m.props[i]!;
        mat.makeRotationY((s.rot ? Math.PI / 2 : 0) + s.yaw).setPosition(s.x, 0, s.z);
        im.setMatrixAt(n, mat);
      });
      im.castShadow = im.receiveShadow = true;
      im.frustumCulled = false;
      this.group.add(im);
      this.batches.push({ mesh: im, ids });
    }
    this.wreck = new THREE.InstancedMesh(wreckGeometry(), propMat, 40);
    this.wreck.count = 0;
    this.wreck.frustumCulled = false;
    this.wreck.receiveShadow = true;
    this.group.add(this.wreck);

    // ลำแสงไฟถนนตอนกลางคืน
    if (m.night) {
      const cone = new THREE.CylinderGeometry(0.2, 2.5, 4, 20, 1, true);
      for (const l of m.lights) {
        if (l.y < 3.5) continue;
        const c = new THREE.Mesh(cone, beamMaterial(l.color, 0.1));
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
    const posts = new Parts();
    for (const ex of [-1, 0, 1]) for (const ez of [-1, 1]) {
      posts.box(0.16, 1.3, 0.16, s.x + ex * s.hw, 0.65, s.z + ez * s.hd, 0xffd21f).box(0.2, 0.1, 0.2, s.x + ex * s.hw, 1.34, s.z + ez * s.hd, 0x38f0b8, { glow: 2.5 });
    }
    const pm = new THREE.Mesh(posts.build(), propMat);
    pm.castShadow = true;
    this.group.add(pm);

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

  /** ขอบเมือง: กำแพงคอนกรีต แผงกั้น และแนวตึกไกล ๆ */
  private addPerimeter(q: Parts[], rng: Rng): void {
    const m = this.map;
    const h = m.half;
    const put = (x: number, z: number): Parts => q[(x > 0 ? 1 : 0) + (z > 0 ? 2 : 0)]!;
    for (let a = -h; a < h; a += 3) {
      for (const e of [-1, 1]) {
        put(a, e * h).box(2.9, 1.5, 0.4, a + 1.5, 0.75, e * (h + 0.1), 0x8f8b82).box(2.9, 0.22, 0.44, a + 1.5, 1.2, e * (h + 0.1), rng.chance(0.5) ? 0xffd21f : 0xd8232a, { ao: false });
        put(e * h, a).box(0.4, 1.5, 2.9, e * (h + 0.1), 0.75, a + 1.5, 0x8f8b82).box(0.44, 0.22, 2.9, e * (h + 0.1), 1.2, a + 1.5, rng.chance(0.5) ? 0xffd21f : 0xd8232a, { ao: false });
      }
    }
    // ตึกสูงด้านเหนือและสองข้าง เป็นฉากหลัง
    const tower = (x: number, z: number, w: number, d: number, ht: number): void => {
      const p = put(x, z);
      const c = rng.pick(m.night ? [0x3a3f4a, 0x444049, 0x36424a] : [0xa58f86, 0x8f95a3, 0xb09c84]);
      p.box(w, ht, d, x, ht / 2, z, c);
      for (let y = 1.4; y < ht - 0.5; y += 1.3) {
        for (let u = -w / 2 + 0.7; u < w / 2 - 0.3; u += 1.2) {
          const on = rng.chance(m.night ? 0.22 : 0.1);
          p.box(0.66, 0.7, 0.05, x + u, y, z + d / 2 + 0.02, on ? 0xffc879 : 0x232a33, { glow: on ? 1.1 : 0, ao: false });
        }
      }
      p.box(w * 0.4, 0.8, d * 0.4, x, ht + 0.4, z, c, { ao: false });
    };
    for (let x = -h - 6; x < h + 8; ) {
      const w = rng.range(5, 8);
      tower(x + w / 2, -h - 4.2, w - 0.3, 6, rng.range(6, 15));
      x += w;
    }
    for (const e of [-1, 1]) {
      for (let z = -h; z < h + 2; ) {
        const d = rng.range(5, 8);
        tower(e * (h + 4), z + d / 2, 6, d - 0.3, rng.range(4, 8));
        z += d;
      }
    }
    for (let x = -h; x < h; x += 7) put(x, h).box(6.6, 1.4, 4, x + 3.3, 0.7, h + 3.4, m.night ? 0x343943 : 0x8f8379);
  }

  hitBarrier(): void {
    this.barrierHit = 1;
  }

  update(dt: number, time: number): void {
    const w = this.world;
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
          b.mesh.setMatrixAt(n, mat.makeScale(0, 0, 0));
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
          b.mesh.setMatrixAt(n, mat);
          dirty = true;
        }
      });
      if (dirty) b.mesh.instanceMatrix.needsUpdate = true;
    }
    for (const l of this.loaded) l.obj.visible = w.props[l.i]!.alive;
  }

  dispose(): void {
    this.group.traverse((o) => {
      const me = o as THREE.Mesh;
      if (!me.isMesh) return;
      me.geometry.dispose();
      for (const mt of Array.isArray(me.material) ? me.material : [me.material]) {
        const mm = mt as THREE.MeshStandardMaterial;
        mm.map?.dispose();
        mm.dispose();
      }
    });
  }
}
const tmpM = new THREE.Matrix4();
