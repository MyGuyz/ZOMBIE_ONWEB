import { MISSION, MISSIONS, type MissionKind } from '../config/extras.ts';
import type { Mission } from './types.ts';
import type { World } from './world.ts';

/**
 * ภารกิจประจำเวฟ (ทำงานเฉพาะ authority) สถานะอยู่ใน world.mission และประกาศด้วย Ev 'mission'
 * ทุกภารกิจมีเวลาจำกัด เวฟจึงไม่ค้างแม้ไม่มีใครสนใจทำ
 */
export class Missions {
  private readonly w: World;
  private wait = -1;
  private last: MissionKind | null = null;
  private nextId = 1;
  private sync = 0;

  constructor(w: World) {
    this.w = w;
  }

  /** เริ่มเวฟ: ตั้งเวลาเปิดภารกิจ */
  arm(): void {
    this.wait = MISSION.delay;
  }
  cancel(): void {
    this.wait = -1;
    if (this.w.mission) this.w.emit({ k: 'mission', m: null });
  }
  get busy(): boolean {
    return this.w.mission !== null;
  }

  step(dt: number): void {
    const w = this.w;
    if (this.wait > 0) {
      this.wait -= dt;
      if (this.wait <= 0) this.start();
    }
    const m = w.mission;
    if (!m) return;
    this.sync -= dt;
    if (m.kind === 'hold') {
      const p = m.pts[0]!;
      let n = 0;
      for (const q of w.players.values()) if (q.state === 'up' && Math.hypot(q.x - p.x, q.z - p.z) < MISSION.holdR) n++;
      if (n) m.k = Math.min(1, m.k + ((1 + (n - 1) * MISSION.perMate) * dt) / MISSION.holdTime);
    } else if (m.kind === 'hunt') {
      const z = w.zombies[m.slot];
      if (!z?.active || z.gen !== m.gen) m.k = 1;
    } else {
      // คนแบกล้มหรือออกจากห้อง: ลังตกตรงนั้น
      for (const p of m.pts) {
        if (p.s !== 1) continue;
        const c = w.players.get(p.by);
        if (c && c.state === 'up') {
          p.x = c.x;
          p.z = c.z;
          continue;
        }
        p.s = 0;
        p.by = 0;
        this.push();
      }
      m.k = m.pts.filter((p) => p.s === 2).length / m.pts.length;
    }
    if (m.k >= 1) this.finish(true);
    else if (m.t <= 0) this.finish(false);
    else if (this.sync <= 0) this.push();
  }

  private push(): void {
    const m = this.w.mission;
    if (!m) return;
    this.sync = 0.5;
    const r = (v: number): number => Math.round(v * 100) / 100;
    this.w.emit({ k: 'mission', m: { ...m, k: Math.round(m.k * 1000) / 1000, t: r(m.t), pts: m.pts.map((p) => ({ x: r(p.x), z: r(p.z), s: p.s, by: p.by })) } });
  }

  private finish(ok: boolean): void {
    const w = this.w;
    const m = w.mission!;
    const at = m.pts.find((p) => p.s !== 1) ?? m.pts[0]!;
    const z = w.zombies[m.slot];
    const x = m.kind === 'hunt' && z ? z.x : at.x;
    const zz = m.kind === 'hunt' && z ? z.z : at.z;
    w.emit({ k: 'mdone', ok, kind: m.kind, x, z: zz, c: ok ? MISSION.coins + MISSION.coinsPerWave * w.phase.wave : 0 });
    w.emit({ k: 'mission', m: null });
    if (ok) w.dropAt('supply', x + 0.6, zz + 0.6, 60 + w.phase.wave * 10);
    else w.director.reinforce(MISSION.failHorde);
  }

  /** จุดว่างที่เดินถึงได้ ห่างผู้เล่นพอประมาณ */
  private spot(taken: { x: number; z: number }[]): { x: number; z: number } | null {
    const w = this.w;
    const ups = [...w.players.values()].filter((p) => p.state !== 'dead');
    const h = w.map.half - 4;
    for (let i = 0; i < 90; i++) {
      const a = { x: w.rng.range(-h, h), z: w.rng.range(-h, h) };
      const k = w.flow.idx(a.x, a.z);
      if (w.flow.blocked[k] || w.flow.dist[k]! > 1e7 || w.col.overlaps(a.x, a.z, 1) || w.nearZone(a.x, a.z, 3)) continue;
      const d = Math.min(...ups.map((p) => Math.hypot(p.x - a.x, p.z - a.z)), 1e9);
      if (d > MISSION.maxDist || d < MISSION.minDist * (i < 60 ? 1 : 0.4)) continue;
      if (taken.some((t) => Math.hypot(t.x - a.x, t.z - a.z) < 9)) continue;
      return a;
    }
    return null;
  }

  start(force?: MissionKind): boolean {
    const w = this.w;
    const pool = (Object.keys(MISSIONS) as MissionKind[]).filter((k) => k !== this.last);
    const kind = force ?? w.rng.pick(pool);
    const pts: Mission['pts'] = [];
    const n = kind === 'gens' || kind === 'haul' ? MISSION.points : 1;
    for (let i = 0; i < n; i++) {
      const s = this.spot(pts);
      if (s) pts.push({ ...s, s: 0, by: 0 });
    }
    if (!pts.length) return false;
    let slot = -1;
    let gen = 0;
    if (kind === 'hunt') {
      const z = w.spawnZombie(w.phase.wave >= 5 ? 'brute' : 'runner', pts[0]!.x, pts[0]!.z, w.rng.int(1, 3));
      if (!z) return false;
      z.maxHp = z.hp = Math.round(z.hp * (z.kind === 'runner' ? 3 : 1.25));
      slot = z.slot;
      gen = z.gen;
    }
    this.last = kind;
    this.wait = -1;
    w.mission = { id: this.nextId++, kind, pts, k: 0, t: MISSIONS[kind].time, dur: MISSIONS[kind].time, slot, gen };
    this.push();
    return true;
  }

  /** ผู้เล่นทำอะไรกับจุดที่ i */
  use(i: number, a: 'use' | 'grab' | 'drop', from: number): void {
    const w = this.w;
    const m = w.mission;
    const p = m?.pts[i];
    const q = w.players.get(from);
    if (!m || !p || !q || q.state !== 'up') return;
    if (a === 'use' && m.kind === 'gens' && p.s === 0) p.s = 2;
    else if (a === 'grab' && m.kind === 'haul' && p.s === 0 && !m.pts.some((o) => o.s === 1 && o.by === from)) {
      p.s = 1;
      p.by = from;
    } else if (a === 'drop' && m.kind === 'haul' && p.s === 1 && p.by === from) {
      p.s = 2;
      p.x = w.map.safe.x;
      p.z = w.map.safe.z;
    } else return;
    w.emit({ k: 'mstep', p: from, kind: m.kind, x: q.x, z: q.z, done: p.s === 2 });
    this.push();
  }
}
