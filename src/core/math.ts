/** ฟังก์ชันคณิตศาสตร์พื้นฐานบนระนาบ XZ — ไม่มี dependency กับ Three.js */

export const TAU = Math.PI * 2;

export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
/** ค่าหน่วงแบบไม่ขึ้นกับเฟรมเรต */
export const damp = (rate: number, dt: number): number => 1 - Math.exp(-rate * dt);
export const smooth = (t: number): number => {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
};

export const wrapAngle = (a: number): number => {
  let r = (a + Math.PI) % TAU;
  if (r < 0) r += TAU;
  return r - Math.PI;
};
export const lerpAngle = (a: number, b: number, t: number): number => a + wrapAngle(b - a) * t;

export const dist2 = (ax: number, az: number, bx: number, bz: number): number => {
  const dx = ax - bx;
  const dz = az - bz;
  return dx * dx + dz * dz;
};

/** ตัวสุ่มแบบกำหนด seed ได้ (mulberry32) — ทุกเครื่องสร้างเมืองได้เหมือนกันเป๊ะ */
export class Rng {
  private s: number;
  constructor(seed: number) {
    this.s = seed >>> 0;
  }
  next(): number {
    this.s = (this.s + 0x6d2b79f5) >>> 0;
    let t = this.s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a: number, b: number): number {
    return a + this.next() * (b - a);
  }
  int(a: number, b: number): number {
    return Math.floor(this.range(a, b + 1));
  }
  chance(p: number): boolean {
    return this.next() < p;
  }
  pick<T>(arr: readonly T[]): T {
    return arr[Math.floor(this.next() * arr.length)]!;
  }
}

/** สุ่มจากน้ำหนัก คืน key ที่ได้ */
export function weightedPick<K extends string>(table: Partial<Record<K, number>>, r: number): K {
  const entries = Object.entries(table) as [K, number][];
  let total = 0;
  for (const [, w] of entries) total += w;
  let x = r * total;
  for (const [k, w] of entries) {
    x -= w;
    if (x <= 0) return k;
  }
  return entries[entries.length - 1]![0];
}

/**
 * ระยะตามเส้น (0..1) ที่จุดเคลื่อนจาก a ไป b ชนวงกลมรัศมี r ครั้งแรก
 * คืน -1 ถ้าไม่ชน, คืน 0 ถ้าเริ่มต้นอยู่ในวงแล้ว
 */
export function segCircle(
  ax: number, az: number, bx: number, bz: number,
  cx: number, cz: number, r: number,
): number {
  const dx = bx - ax;
  const dz = bz - az;
  const fx = ax - cx;
  const fz = az - cz;
  const c = fx * fx + fz * fz - r * r;
  if (c <= 0) return 0;
  const a = dx * dx + dz * dz;
  if (a < 1e-9) return -1;
  const b = fx * dx + fz * dz;
  if (b >= 0) return -1;
  const disc = b * b - a * c;
  if (disc < 0) return -1;
  const t = (-b - Math.sqrt(disc)) / a;
  return t >= 0 && t <= 1 ? t : -1;
}

/** segment ชนกล่อง AABB (ขยายขอบแล้ว) คืน t ของจุดเข้า หรือ -1 */
export function segAabb(
  ax: number, az: number, bx: number, bz: number,
  x0: number, z0: number, x1: number, z1: number,
): number {
  let t0 = 0;
  let t1 = 1;
  const dx = bx - ax;
  const dz = bz - az;
  if (Math.abs(dx) < 1e-9) {
    if (ax < x0 || ax > x1) return -1;
  } else {
    let ta = (x0 - ax) / dx;
    let tb = (x1 - ax) / dx;
    if (ta > tb) [ta, tb] = [tb, ta];
    t0 = Math.max(t0, ta);
    t1 = Math.min(t1, tb);
    if (t0 > t1) return -1;
  }
  if (Math.abs(dz) < 1e-9) {
    if (az < z0 || az > z1) return -1;
  } else {
    let ta = (z0 - az) / dz;
    let tb = (z1 - az) / dz;
    if (ta > tb) [ta, tb] = [tb, ta];
    t0 = Math.max(t0, ta);
    t1 = Math.min(t1, tb);
    if (t0 > t1) return -1;
  }
  return t0;
}
