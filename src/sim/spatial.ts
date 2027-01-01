/** ตารางแฮชสำหรับหาเพื่อนบ้านของซอมบี้เร็ว ๆ (separation, กระสุน, ระเบิด) */
export class SpatialHash {
  private readonly n: number;
  private readonly half: number;
  private readonly cell: number;
  private readonly heads: Int32Array;
  private readonly next: Int32Array;

  constructor(half: number, cell: number, capacity: number) {
    this.half = half;
    this.cell = cell;
    this.n = Math.ceil((half * 2) / cell) + 1;
    this.heads = new Int32Array(this.n * this.n).fill(-1);
    this.next = new Int32Array(capacity).fill(-1);
  }
  private c(v: number): number {
    const i = Math.floor((v + this.half) / this.cell);
    return i < 0 ? 0 : i >= this.n ? this.n - 1 : i;
  }
  clear(): void {
    this.heads.fill(-1);
  }
  insert(i: number, x: number, z: number): void {
    const k = this.c(z) * this.n + this.c(x);
    this.next[i] = this.heads[k]!;
    this.heads[k] = i;
  }
  /** เรียก fn กับทุกตัวในกล่องที่กำหนด (อาจเกินขอบเล็กน้อย) */
  query(x0: number, z0: number, x1: number, z1: number, fn: (i: number) => void): void {
    const i1 = this.c(x1);
    const j1 = this.c(z1);
    for (let j = this.c(z0); j <= j1; j++) {
      for (let i = this.c(x0); i <= i1; i++) {
        for (let e = this.heads[j * this.n + i]!; e >= 0; e = this.next[e]!) fn(e);
      }
    }
  }
}
