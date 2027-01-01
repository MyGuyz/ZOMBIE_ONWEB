import { Rng } from '../core/math.ts';
import { PROPS, type PropKind } from './props.ts';

/** ข้อมูลด่านล้วน ๆ — สร้างจาก seed คงที่ ทุกเครื่องจึงได้เมืองเดียวกันโดยไม่ต้องส่งผ่านเน็ต */

export type MapId = 'daybreak' | 'quarantine';

export interface Rect { x: number; z: number; hw: number; hd: number }
export interface Building extends Rect {
  h: number;
  color: number;
  style: 'shop' | 'mart' | 'block';
  sign: number;
  variant: number;
}
export interface PropSpawn { kind: PropKind; x: number; z: number; rot: 0 | 1; yaw: number }
export interface LightSpot { x: number; z: number; y: number; color: number; power: number; flicker: boolean }
export interface TrapSpot extends Rect { panel: number }

export interface MapData {
  id: MapId;
  name: string;
  tagline: string;
  night: boolean;
  half: number;
  blocks: { x0: number; z0: number; x1: number; z1: number; lot: string }[];
  cols: [number, number][];
  rows: [number, number][];
  buildings: Building[];
  props: PropSpawn[];
  lights: LightSpot[];
  safe: Rect;
  shop: { x: number; z: number };
  spawns: { x: number; z: number }[];
  start: { x: number; z: number };
  traps: TrapSpot[];
}

/** ข้อความป้ายร้าน [ข้อความ, สีพื้น, สีตัวอักษร] — Building.sign คือ index ในตารางนี้ */
export const SIGNS: [string, string, string][] = [
  ['ก๋วยเตี๋ยวเรือ', '#c8202a', '#ffe14a'],
  ['ร้านยา', '#0d7a4a', '#ffffff'],
  ['อู่ช่างเอ็กซ์', '#1d3f8f', '#ffd21f'],
  ['ร้านทอง', '#b3121d', '#ffd766'],
  ['ซักอบรีด', '#1283b8', '#ffffff'],
  ['ข้าวมันไก่', '#ffd21f', '#b3121d'],
  ['ตัดผมชาย', '#f4f4f0', '#1d3f8f'],
  ['มือถือมือสอง', '#5b2a91', '#ffffff'],
  ['ส้มตำแซ่บ', '#2f8f2f', '#fff3a0'],
  ['โรงแรมม่านรูด', '#c2276b', '#ffe6f2'],
  ['คลินิก', '#ffffff', '#c8202a'],
  ['ของชำเจ๊แดง', '#e85f1a', '#ffffff'],
  ['คาราโอเกะ', '#27104f', '#ff5fc0'],
  ['เปิด 24 ชม.', '#0f6b5c', '#ffd21f'],
  ['ลอตเตอรี่', '#d8c020', '#1b1b1b'],
  ['ร้านเกม', '#101828', '#48f0c8'],
];

interface Plan {
  id: MapId; name: string; tagline: string; night: boolean; seed: number; half: number;
  cols: [number, number][]; rows: [number, number][]; lots: string[];
  walls: number[];
  carDensity: number;
}

const PLANS: Record<MapId, Plan> = {
  daybreak: {
    id: 'daybreak', name: 'Downtown Daybreak',
    tagline: 'สี่แยกใจกลางเมืองตอนฟ้าสาง ถนนกว้าง มองเห็นไกล ถังแดงเพียบ',
    night: false, seed: 20481, half: 42,
    cols: [[-40, -28], [-20, -8], [8, 20], [28, 40]],
    rows: [[-40, -28], [-20, -8], [8, 20], [28, 40]],
    lots: ['BKBB', 'MBSB', 'BGBP', 'BBKB'],
    walls: [0xd9c7a8, 0xc9a58a, 0x9fb7b0, 0xe0d4bd, 0xb9c4cf, 0xd7a08c, 0xcfc08f],
    carDensity: 1,
  },
  quarantine: {
    id: 'quarantine', name: 'Night Quarantine',
    tagline: 'ตรอกแคบในเขตกักกันกลางคืน ไฟดับเป็นหย่อม พึ่งไฟฉายกับเพื่อน',
    night: true, seed: 90210, half: 38,
    cols: [[-36, -25], [-21, -10], [-6, 5], [11, 21], [25, 36]],
    rows: [[-36, -26], [-22, -12], [-7, 4], [9, 19], [23, 36]],
    lots: ['BBCBB', 'BQBBK', 'CBSBB', 'BBKQB', 'BTBBC'],
    walls: [0x8d8a86, 0x7f8c8d, 0x9a8c7c, 0x6f7f8c, 0x8a7a84, 0x75806f],
    carDensity: 0.75,
  },
};

class Placer {
  readonly props: PropSpawn[] = [];
  private readonly taken: { x0: number; z0: number; x1: number; z1: number }[] = [];
  private readonly half: number;
  constructor(half: number) {
    this.half = half;
  }
  block(r: Rect, m = 0): void {
    this.taken.push({ x0: r.x - r.hw - m, z0: r.z - r.hd - m, x1: r.x + r.hw + m, z1: r.z + r.hd + m });
  }
  /** วางของโดยเว้นช่องเดินอย่างน้อย gap เมตร คืน index หรือ -1 ถ้าวางไม่ได้ */
  put(kind: PropKind, x: number, z: number, rot: 0 | 1 = 0, yaw = 0, gap = 0.95): number {
    const d = PROPS[kind];
    const hw = d.r || (rot ? d.hd : d.hw);
    const hd = d.r || (rot ? d.hw : d.hd);
    if (Math.abs(x) + hw > this.half - 1 || Math.abs(z) + hd > this.half - 1) return -1;
    for (const t of this.taken) {
      if (x + hw + gap > t.x0 && x - hw - gap < t.x1 && z + hd + gap > t.z0 && z - hd - gap < t.z1) return -1;
    }
    this.taken.push({ x0: x - hw, z0: z - hd, x1: x + hw, z1: z + hd });
    this.props.push({ kind, x, z, rot, yaw });
    return this.props.length - 1;
  }
  /** วางชิดกันเป็นกลุ่ม (ไม่ตรวจระยะห่าง) */
  force(kind: PropKind, x: number, z: number, rot: 0 | 1 = 0, yaw = 0): number {
    const d = PROPS[kind];
    const hw = d.r || (rot ? d.hd : d.hw);
    const hd = d.r || (rot ? d.hw : d.hd);
    this.taken.push({ x0: x - hw, z0: z - hd, x1: x + hw, z1: z + hd });
    this.props.push({ kind, x, z, rot, yaw });
    return this.props.length - 1;
  }
}

function gaps(iv: [number, number][], half: number): { c: number; w: number }[] {
  const out: { c: number; w: number }[] = [];
  for (let i = 0; i + 1 < iv.length; i++) {
    const a = iv[i]![1];
    const b = iv[i + 1]![0];
    out.push({ c: (a + b) / 2, w: b - a });
  }
  void half;
  return out;
}

function build(plan: Plan): MapData {
  const rng = new Rng(plan.seed);
  const pl = new Placer(plan.half);
  const buildings: Building[] = [];
  const lights: LightSpot[] = [];
  const traps: TrapSpot[] = [];
  const blocks: MapData['blocks'] = [];
  let safe: Rect = { x: 0, z: 0, hw: 4, hd: 3.5 };
  let shop = { x: 0, z: 0 };
  let signNo = rng.int(0, SIGNS.length - 1);

  const addBuilding = (x0: number, z0: number, x1: number, z1: number, style: Building['style']): void => {
    const b: Building = {
      x: (x0 + x1) / 2, z: (z0 + z1) / 2, hw: (x1 - x0) / 2, hd: (z1 - z0) / 2,
      h: style === 'mart' ? 3.1 : rng.range(3.2, 4.3),
      color: rng.pick(plan.walls), style,
      sign: style === 'mart' ? 13 : (signNo = (signNo + 1) % SIGNS.length),
      variant: rng.int(0, 3),
    };
    buildings.push(b);
    pl.block(b, 0.1);
  };

  /** แถวตึกแถวเรียงตามแกน x */
  const row = (x0: number, x1: number, z0: number, z1: number): void => {
    let x = x0;
    while (x < x1 - 0.1) {
      let w = rng.range(3.4, 5.4);
      if (x1 - (x + w) < 3) w = x1 - x;
      addBuilding(x, z0, x + w, z1, w > 5 && rng.chance(0.4) ? 'mart' : 'shop');
      x += w;
    }
  };

  plan.rows.forEach(([z0, z1], ri) => {
    plan.cols.forEach(([x0, x1], ci) => {
      const lot = plan.lots[ri]![ci]!;
      blocks.push({ x0, z0, x1, z1, lot });
      const cx = (x0 + x1) / 2;
      const cz = (z0 + z1) / 2;
      const s = plan.night ? 0.9 : 1.5;
      if (lot === 'B') {
        const depth = (z1 - z0 - s * 2 - 3) / 2;
        // แถวเหนือเต็ม แถวใต้เว้นปากซอยให้เดินทะลุ
        row(x0 + s, x1 - s, z0 + s, z0 + s + depth);
        const gapAt = rng.chance(0.5) ? x0 + s + 3.6 : x1 - s - 6.2;
        row(x0 + s, gapAt, z1 - s - depth, z1 - s);
        row(gapAt + 2.6, x1 - s, z1 - s - depth, z1 - s);
        const mz = cz + rng.range(-0.3, 0.3);
        pl.put(rng.chance(0.5) ? 'crate' : 'barrel', x0 + s + rng.range(1, 3), mz, 0, rng.range(-0.4, 0.4), 0.6);
        pl.put(rng.chance(0.6) ? 'dumpster' : 'crate', x1 - s - rng.range(2, 3.5), z0 + s + depth + 0.72, 0, 0, 0.05);
      } else if (lot === 'S') {
        safe = { x: cx, z: cz + 0.3, hw: 4.5, hd: 4.1 };
        pl.force('foodtruck', cx, cz - 2.3);
        shop = { x: cx, z: cz - 0.4 };
        pl.block(safe, 1.1);
        lights.push({ x: cx, z: cz, y: 3.4, color: 0xffd9a0, power: 26, flicker: false });
      } else if (lot === 'K') {
        for (let i = 0; i < 4; i++) {
          const k = rng.pick<PropKind>(['taxi', 'taxig', 'sedan', 'sedan']);
          if (rng.chance(0.75)) pl.put(k, x0 + 2.2 + i * 2.75, cz - 2.2, 0, rng.range(-0.05, 0.05), 0.3);
        }
        pl.put('barrel', x0 + 1.6, z1 - 2, 0, 0, 0.4);
        pl.force('barrel', x0 + 2.5, z1 - 1.8);
        pl.put('crate', x1 - 2, z1 - 2.2, 0, 0.3);
        pl.put('vending', x1 - 1.4, z0 + 0.9, 0, 0, 0.3);
      } else if (lot === 'M') {
        for (let r = 0; r < 2; r++) {
          for (let i = 0; i < 3; i++) pl.put('stall', x0 + 2.4 + i * 3.6, z0 + 3 + r * 5, 0, rng.range(-0.1, 0.1), 0.5);
        }
        pl.put('crate', cx, cz + 0.2, 0, 0.5, 0.5);
        pl.put('barrel', x1 - 1.3, cz + 0.4, 0, 0, 0.5);
        pl.put('vending', x0 + 1, z0 + 0.8, 0, 0, 0.2);
        lights.push({ x: cx, z: cz, y: 3, color: 0xffb060, power: 16, flicker: false });
      } else if (lot === 'G') {
        addBuilding(x0 + 1.5, z0 + 1, x1 - 1.5, z0 + 4.4, 'mart');
        pl.force('pump', cx - 2.4, cz + 1.2);
        pl.force('pump', cx + 2.4, cz + 1.2);
        pl.put('barrel', x1 - 1.4, cz + 3.4, 0, 0, 0.3);
        pl.put('barrel', x0 + 1.4, cz + 3.8, 0, 0, 0.3);
        pl.put('vending', x0 + 2.4, z0 + 4.9, 0, 0, 0);
        lights.push({ x: cx, z: cz + 1, y: 4, color: 0xe8f4ff, power: 22, flicker: false });
      } else if (lot === 'P') {
        pl.put('shrine', cx, cz, 0, 0);
        for (let i = 0; i < 7; i++) pl.put('tree', rng.range(x0 + 1.5, x1 - 1.5), rng.range(z0 + 1.5, z1 - 1.5), 0, rng.range(0, 6));
        for (let i = 0; i < 3; i++) pl.put('planter', rng.range(x0 + 2, x1 - 2), rng.range(z0 + 2, z1 - 2), rng.chance(0.5) ? 1 : 0);
        pl.put('crate', x1 - 1.6, z0 + 1.6, 0, 0.3);
      } else if (lot === 'Q') {
        pl.put('tent', cx - 2.4, z0 + 2.6, 0, 0, 0.3);
        pl.put('tent', cx + 2.4, z0 + 2.6, 0, 0, 0.3);
        pl.put('flood', x0 + 1.2, z1 - 1.4, 0, 0.6, 0.2);
        lights.push({ x: x0 + 2.6, z: z1 - 3, y: 4.2, color: 0xdfeaff, power: 34, flicker: true });
        pl.put('crate', x1 - 1.6, cz + 1, 0, 0.2);
        pl.put('crate', x1 - 1.5, cz + 2.9, 0, -0.3, 0.3);
        pl.put('sandbag', cx, z1 - 1, 0, 0);
        pl.put('barrel', x0 + 1.4, cz, 0, 0, 0.4);
      } else if (lot === 'C') {
        pl.put('container', x0 + 2, cz - 0.6, 0, 0, 0.3);
        pl.put('container', x0 + 6.2, cz + 0.6, 0, 0, 0.3);
        pl.put('barrel', x1 - 1.3, z0 + 1.6, 0, 0, 0.4);
        pl.put('barrel', x1 - 1.4, z0 + 2.7, 0, 0, 0);
        pl.put('crate', x1 - 1.5, z1 - 2, 0, 0.4);
      } else if (lot === 'T') {
        pl.put('shrine', cx, cz - 1, 0, 0);
        lights.push({ x: cx, z: cz, y: 2, color: 0xff7a30, power: 16, flicker: true });
        for (let i = 0; i < 5; i++) pl.put('tree', rng.range(x0 + 1.5, x1 - 1.5), rng.range(z0 + 1.5, z1 - 1.5), 0, rng.range(0, 6));
        pl.put('tires', x0 + 1.5, z1 - 1.5);
      }
    });
  });

  const gx = gaps(plan.cols, plan.half);
  const gz = gaps(plan.rows, plan.half);
  const start = plan.night ? { x: gx[2]!.c, z: gz[2]!.c } : { x: 0, z: 3.4 };
  pl.block({ x: start.x, z: start.z, hw: 2.4, hd: 1.6 });
  if (!plan.night) pl.force('clock', 0, -1.2);

  const spawns: MapData['spawns'] = [];
  const e = plan.half - 1.2;
  for (const g of gx) spawns.push({ x: g.c, z: -e }, { x: g.c, z: e });
  for (const g of gz) spawns.push({ x: -e, z: g.c }, { x: e, z: g.c });
  // ท่อระบายน้ำตามสี่แยก
  for (const a of gx) for (const b of gz) if (Math.hypot(a.c - start.x, b.c - start.z) > 6) spawns.push({ x: a.c, z: b.c });
  // กันที่ว่างรอบจุดเกิด ไม่ให้ของมาวางขวางจนซอมบี้เดินออกไม่ได้
  for (const s of spawns) pl.block({ x: s.x, z: s.z, hw: 0.9, hd: 0.9 });

  // กับดักรั้วไฟฟ้า: คร่อมถนนใกล้กลางแผนที่ 3 จุด
  const trapAt: [number, number][] = plan.night
    ? [[gx[1]!.c, gz[1]!.c], [gx[2]!.c, gz[3]!.c], [gx[3]!.c, gz[1]!.c]]
    : [[0, -24], [24, 2], [-24, 2]];
  for (const [x, z] of trapAt) {
    const pi = pl.force('panel', x + 4.3 > plan.half ? x - 4.3 : x + 4.1, z - (plan.night ? 2.3 : 3.2));
    traps.push({ x, z, hw: 3.4, hd: 2.2, panel: pi });
    pl.block({ x, z, hw: 3.4, hd: 2.2 }, 0.2);
  }

  // เสาไฟและเสาไฟฟ้าตามมุมบล็อก
  for (const b of blocks) {
    if (pl.put('lamp', b.x1 + 0.45, b.z1 + 0.45, 0, 0, 0.3) >= 0) {
      const dead = plan.night && rng.chance(0.3);
      if (!dead) lights.push({ x: b.x1 + 1.3, z: b.z1 + 0.9, y: 3.9, color: plan.night ? 0xffb765 : 0xffc98a, power: plan.night ? 30 : 12, flicker: plan.night && rng.chance(0.3) });
    }
    pl.put('pole', b.x0 - 0.3, b.z1 + 0.3, 0, 0, 0.3);
  }

  // รถ สิ่งกีดขวาง และถังแดงตามถนน
  const roads: { x: number; z: number; along: 0 | 1; w: number }[] = [];
  for (const g of gx) for (let z = -plan.half + 4; z < plan.half - 4; z += 5.5) roads.push({ x: g.c, z, along: 0, w: g.w });
  for (const g of gz) for (let x = -plan.half + 4; x < plan.half - 4; x += 5.5) roads.push({ x, z: g.c, along: 1, w: g.w });
  const roadKinds: [PropKind, number][] = [
    ['taxi', 10], ['taxig', 9], ['sedan', 11], ['tuktuk', 13], ['barrel', 30], ['crate', 12],
    ['jersey', 12], ['sandbag', 9], ['stall', 7], ['tires', 6],
  ];
  const total = roadKinds.reduce((a, [, w]) => a + w, 0);
  for (const r of roads) {
    if (!rng.chance(0.62 * plan.carDensity)) continue;
    let pick = rng.next() * total;
    let kind: PropKind = 'barrel';
    for (const [k, w] of roadKinds) {
      pick -= w;
      if (pick <= 0) { kind = k; break; }
    }
    const off = rng.range(-r.w / 2 + 1.4, r.w / 2 - 1.4);
    const x = r.along ? r.x + rng.range(-1.5, 1.5) : r.x + off;
    const z = r.along ? r.z + off : r.z + rng.range(-1.5, 1.5);
    const isCar = PROPS[kind].boom === 'car';
    // รถจอดตามแนวถนน ที่กั้นขวางถนน
    const rot: 0 | 1 = isCar ? r.along : kind === 'jersey' || kind === 'sandbag' ? (r.along ? 1 : 0) : 0;
    const gap = r.w < 5 ? 1.15 : 1.0;
    const i = pl.put(kind, x, z, rot, isCar ? rng.range(-0.14, 0.14) : rng.range(-0.1, 0.1), gap);
    if (i >= 0 && kind === 'barrel' && rng.chance(0.55)) pl.put('barrel', x + 0.95, z + rng.range(-0.3, 0.3), 0, 0, 0);
  }

  // แสงนีออนจากป้ายร้านตอนกลางคืน
  if (plan.night) {
    for (const b of buildings) {
      if (rng.chance(0.38)) {
        lights.push({ x: b.x, z: b.z + b.hd + 0.9, y: 2.4, color: parseInt(SIGNS[b.sign]![1].slice(1), 16), power: 11, flicker: rng.chance(0.3) });
      }
    }
  }

  return {
    id: plan.id, name: plan.name, tagline: plan.tagline, night: plan.night, half: plan.half,
    blocks, cols: plan.cols, rows: plan.rows, buildings, props: pl.props, lights, safe, shop, spawns, start, traps,
  };
}

const cache = new Map<MapId, MapData>();
export function getMap(id: MapId): MapData {
  let m = cache.get(id);
  if (!m) cache.set(id, (m = build(PLANS[id])));
  return m;
}
export const MAP_IDS = Object.keys(PLANS) as MapId[];
