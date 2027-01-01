import type { CollisionWorld } from './collision.ts';

/** Flow field (BFS 8 ทิศจากหลายจุดหมาย) ซอมบี้ทั้งฝูงใช้ร่วมกัน จึงไม่ต้องหาเส้นทางรายตัว */
export class FlowField {
  readonly n: number;
  readonly half: number;
  readonly blocked: Uint8Array;
  readonly dist: Float32Array;
  private readonly heapNode: Int32Array;
  private readonly heapNext: Int32Array;
  private readonly buckets: Int32Array;

  constructor(half: number) {
    this.half = half;
    this.n = Math.ceil(half * 2);
    const c = this.n * this.n;
    this.blocked = new Uint8Array(c);
    this.dist = new Float32Array(c).fill(1e9);
    // bucket queue: ระยะคูณ 5/7 (ตรง/ทแยง) แทน 1/1.4
    this.heapNode = new Int32Array(c * 9);
    this.heapNext = new Int32Array(c * 9);
    this.buckets = new Int32Array(this.n * 40);
  }

  idx(x: number, z: number): number {
    const i = Math.min(this.n - 1, Math.max(0, Math.floor(x + this.half)));
    const j = Math.min(this.n - 1, Math.max(0, Math.floor(z + this.half)));
    return j * this.n + i;
  }

  rebuildBlocked(col: CollisionWorld): void {
    for (let j = 0; j < this.n; j++) {
      for (let i = 0; i < this.n; i++) {
        this.blocked[j * this.n + i] = col.overlaps(i + 0.5 - this.half, j + 0.5 - this.half, 0.36) ? 1 : 0;
      }
    }
  }

  compute(goals: readonly { x: number; z: number }[], extraBlock?: { x: number; z: number; hw: number; hd: number }): void {
    const { n, dist, blocked, heapNode, heapNext, buckets } = this;
    dist.fill(1e9);
    buckets.fill(-1);
    let used = 0;
    const push = (node: number, d: number): void => {
      if (d >= buckets.length || used >= heapNode.length) return;
      heapNode[used] = node;
      heapNext[used] = buckets[d]!;
      buckets[d] = used++;
    };
    for (const g of goals) {
      const k = this.idx(g.x, g.z);
      dist[k] = 0;
      push(k, 0);
    }
    const ex = extraBlock;
    for (let d = 0; d < buckets.length; d++) {
      let e = buckets[d]!;
      while (e >= 0) {
        const node = heapNode[e]!;
        e = heapNext[e]!;
        if (dist[node]! < d) continue;
        const ci = node % n;
        const cj = (node / n) | 0;
        for (let dj = -1; dj <= 1; dj++) {
          for (let di = -1; di <= 1; di++) {
            if (!di && !dj) continue;
            const ni = ci + di;
            const nj = cj + dj;
            if (ni < 0 || nj < 0 || ni >= n || nj >= n) continue;
            const k = nj * n + ni;
            if (blocked[k]) continue;
            if (di && dj && (blocked[cj * n + ni] || blocked[nj * n + ci])) continue;
            if (ex) {
              const wx = ni + 0.5 - this.half;
              const wz = nj + 0.5 - this.half;
              if (Math.abs(wx - ex.x) < ex.hw + 0.4 && Math.abs(wz - ex.z) < ex.hd + 0.4) continue;
            }
            const nd = d + (di && dj ? 7 : 5);
            if (nd < dist[k]!) {
              dist[k] = nd;
              push(k, nd);
            }
          }
        }
      }
    }
  }

  /** ทิศลงเนินที่จุด (x,z) เขียนลง out เป็นเวกเตอร์หนึ่งหน่วย คืน false ถ้าไปไม่ถึง */
  sample(x: number, z: number, out: { x: number; z: number }): boolean {
    const { n, dist, blocked } = this;
    const k = this.idx(x, z);
    const ci = k % n;
    const cj = (k / n) | 0;
    let best = blocked[k] ? 1e9 : dist[k]!;
    let bi = -1;
    let bj = -1;
    for (let dj = -1; dj <= 1; dj++) {
      for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const ni = ci + di;
        const nj = cj + dj;
        if (ni < 0 || nj < 0 || ni >= n || nj >= n) continue;
        const m = nj * n + ni;
        if (blocked[m]) continue;
        if (di && dj && (blocked[cj * n + ni] || blocked[nj * n + ci])) continue;
        if (dist[m]! < best) {
          best = dist[m]!;
          bi = ni;
          bj = nj;
        }
      }
    }
    if (bi < 0 || best >= 1e9) return false;
    const dx = bi + 0.5 - this.half - x;
    const dz = bj + 0.5 - this.half - z;
    const l = Math.hypot(dx, dz) || 1;
    out.x = dx / l;
    out.z = dz / l;
    return true;
  }
}
