import { clamp, segAabb, segCircle } from '../core/math.ts';

/** ระบบชน 2D บนระนาบ XZ: วงกลม-วงกลม และ วงกลม-AABB ผ่านตารางกริด */

export interface Collider {
  id: number;
  x: number;
  z: number;
  /** r > 0 = วงกลม ไม่งั้นเป็นกล่อง */
  r: number;
  hw: number;
  hd: number;
  low: boolean;
  /** index ของ prop หรือ -1 ถ้าเป็นตึก */
  prop: number;
  off: boolean;
}

export interface RayHit { t: number; c: Collider | null }

const CELL = 4;

export class CollisionWorld {
  readonly all: Collider[] = [];
  private readonly grid: Collider[][];
  private readonly n: number;
  readonly half: number;
  private stamp = 0;
  private readonly seen: number[] = [];

  constructor(half: number) {
    this.half = half;
    this.n = Math.ceil((half * 2) / CELL) + 2;
    this.grid = Array.from({ length: this.n * this.n }, () => []);
  }

  private ci(v: number): number {
    return clamp(Math.floor((v + this.half) / CELL) + 1, 0, this.n - 1);
  }

  add(c: Omit<Collider, 'id' | 'off'>): Collider {
    const col: Collider = { ...c, id: this.all.length, off: false };
    this.all.push(col);
    this.seen.push(0);
    const ex = c.r || c.hw;
    const ez = c.r || c.hd;
    for (let i = this.ci(c.x - ex); i <= this.ci(c.x + ex); i++) {
      for (let j = this.ci(c.z - ez); j <= this.ci(c.z + ez); j++) this.grid[j * this.n + i]!.push(col);
    }
    return col;
  }

  /** ดันวงกลมออกจากสิ่งกีดขวางทั้งหมด แก้ค่าใน pos ตรง ๆ คืน collider ตัวสุดท้ายที่ชน */
  resolve(pos: { x: number; z: number }, r: number): Collider | null {
    let hit: Collider | null = null;
    for (let pass = 0; pass < 2; pass++) {
      let moved = false;
      const i0 = this.ci(pos.x - r);
      const i1 = this.ci(pos.x + r);
      const j0 = this.ci(pos.z - r);
      const j1 = this.ci(pos.z + r);
      for (let j = j0; j <= j1; j++) {
        for (let i = i0; i <= i1; i++) {
          for (const c of this.grid[j * this.n + i]!) {
            if (c.off) continue;
            if (pushOut(pos, r, c)) {
              hit = c;
              moved = true;
            }
          }
        }
      }
      if (!moved) break;
    }
    const lim = this.half - r - 0.3;
    pos.x = clamp(pos.x, -lim, lim);
    pos.z = clamp(pos.z, -lim, lim);
    return hit;
  }

  overlaps(x: number, z: number, r: number): boolean {
    for (let j = this.ci(z - r); j <= this.ci(z + r); j++) {
      for (let i = this.ci(x - r); i <= this.ci(x + r); i++) {
        for (const c of this.grid[j * this.n + i]!) {
          if (c.off) continue;
          const dx = Math.abs(x - c.x);
          const dz = Math.abs(z - c.z);
          if (c.r) {
            if (dx * dx + dz * dz < (r + c.r) ** 2) return true;
          } else if (dx < c.hw + r && dz < c.hd + r) return true;
        }
      }
    }
    return false;
  }

  /** ยิงเส้นจาก a ไป b ด้วยความหนา r; skipLow = ข้ามของเตี้ย */
  ray(ax: number, az: number, bx: number, bz: number, r: number, skipLow: boolean, out: RayHit): RayHit {
    out.t = 2;
    out.c = null;
    const stamp = ++this.stamp;
    const len = Math.hypot(bx - ax, bz - az);
    const steps = Math.max(1, Math.ceil(len / (CELL * 0.5)));
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const ix = this.ci(ax + (bx - ax) * t);
      const iz = this.ci(az + (bz - az) * t);
      for (let j = Math.max(0, iz - 1); j <= Math.min(this.n - 1, iz + 1); j++) {
        for (let i = Math.max(0, ix - 1); i <= Math.min(this.n - 1, ix + 1); i++) {
          for (const c of this.grid[j * this.n + i]!) {
            if (c.off || this.seen[c.id] === stamp) continue;
            this.seen[c.id] = stamp;
            if (skipLow && c.low) continue;
            const h = c.r
              ? segCircle(ax, az, bx, bz, c.x, c.z, c.r + r)
              : segAabb(ax, az, bx, bz, c.x - c.hw - r, c.z - c.hd - r, c.x + c.hw + r, c.z + c.hd + r);
            if (h >= 0 && h < out.t) {
              out.t = h;
              out.c = c;
            }
          }
        }
      }
    }
    return out;
  }

  private readonly tmp: RayHit = { t: 2, c: null };
  clear(ax: number, az: number, bx: number, bz: number, r: number, skipLow: boolean): boolean {
    return this.ray(ax, az, bx, bz, r, skipLow, this.tmp).c === null;
  }
}

/** ดันวงกลมออกจาก collider หนึ่งตัว คืน true ถ้าซ้อนกันอยู่ */
export function pushOut(pos: { x: number; z: number }, r: number, c: { x: number; z: number; r: number; hw: number; hd: number }): boolean {
  if (c.r) {
    const dx = pos.x - c.x;
    const dz = pos.z - c.z;
    const rr = r + c.r;
    const d2 = dx * dx + dz * dz;
    if (d2 >= rr * rr) return false;
    const d = Math.sqrt(d2);
    if (d < 1e-5) {
      pos.x += rr;
      return true;
    }
    pos.x = c.x + (dx / d) * rr;
    pos.z = c.z + (dz / d) * rr;
    return true;
  }
  const nx = clamp(pos.x, c.x - c.hw, c.x + c.hw);
  const nz = clamp(pos.z, c.z - c.hd, c.z + c.hd);
  const dx = pos.x - nx;
  const dz = pos.z - nz;
  const d2 = dx * dx + dz * dz;
  if (d2 >= r * r) return false;
  if (d2 > 1e-9) {
    const d = Math.sqrt(d2);
    pos.x = nx + (dx / d) * r;
    pos.z = nz + (dz / d) * r;
    return true;
  }
  // จุดศูนย์กลางอยู่ในกล่อง: ดันออกด้านที่ใกล้ที่สุด
  const px = c.hw - Math.abs(pos.x - c.x);
  const pz = c.hd - Math.abs(pos.z - c.z);
  if (px < pz) pos.x = c.x + Math.sign(pos.x - c.x || 1) * (c.hw + r);
  else pos.z = c.z + Math.sign(pos.z - c.z || 1) * (c.hd + r);
  return true;
}
