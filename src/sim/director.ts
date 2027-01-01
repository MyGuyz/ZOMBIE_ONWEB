import {
  BOSS_EVERY, ENDLESS_BOSS_EVERY, ENDLESS_LEVEL_TIME, FIRST_PREP, PREP_TIME, WAVES_TO_WIN, composition, spawnGap, waveSize,
} from '../config/balance.ts';
import { ELITE, MISSION } from '../config/extras.ts';
import type { ZombieKind } from '../config/zombies.ts';
import { weightedPick } from '../core/math.ts';
import { Missions } from './missions.ts';
import type { World } from './world.ts';

/** ผู้กำกับเกม: เวฟ การเกิดซอมบี้ บอส และ micro-event (ทำงานเฉพาะ authority) */
export class Director {
  private readonly w: World;
  private gap = 0;
  private sync = 0;
  private wipe = 0;
  private eventT = 30;
  private goldT = 0;
  private siren: { left: number; x: number; z: number; t: number } | null = null;
  private bossQueue = 0;
  private trickle = 0;
  readonly missions: Missions;

  constructor(w: World) {
    this.w = w;
    this.missions = new Missions(w);
    const endless = w.mode === 'endless';
    w.phase = { name: 'prep', wave: 1, t: FIRST_PREP, left: 0, total: 0, boss: false, time: 0, bonusT: 0 };
    if (endless) w.phase.t = 6;
  }

  /** เจ้าของห้องใหม่รับช่วงต่อ: ใช้ phase ล่าสุดที่ได้รับ */
  resume(): void {
    this.gap = 1;
    this.sync = 0;
    this.eventT = 25;
  }

  skip(): void {
    const ph = this.w.phase;
    if (ph.name === 'prep' && ph.t > 1) {
      ph.t = 1;
      this.push();
    }
  }

  private push(): void {
    this.sync = 1;
    this.w.emit({ k: 'phase', ph: { ...this.w.phase } });
  }

  step(dt: number): void {
    const w = this.w;
    const ph = w.phase;
    if (ph.name === 'over') return;
    this.sync -= dt;
    ph.t -= dt;

    if (this.checkWipe(dt)) return;

    if (ph.name === 'prep') {
      if (ph.t <= 0) this.begin();
      else if (this.sync <= 0) this.push();
      return;
    }

    this.spawnLoop(dt);
    this.microEvents(dt);
    this.missions.step(dt);
    // เวฟหมดแล้วแต่ภารกิจยังไม่จบ: ปล่อยมาเรื่อย ๆ ไม่ให้ว่าง
    if (this.missions.busy && ph.left <= 0 && w.mode === 'wave' && w.aliveCount() < 8 + ph.wave) {
      this.trickle -= dt;
      if (this.trickle <= 0) {
        this.trickle = MISSION.trickle;
        ph.left++;
        ph.total++;
      }
    }

    if (w.mode === 'endless') {
      if (ph.t <= 0) {
        ph.wave++;
        ph.t = ENDLESS_LEVEL_TIME;
        ph.boss = ph.wave % ENDLESS_BOSS_EVERY === 0;
        if (ph.boss) this.bossQueue = ph.wave >= 15 ? 2 : 1;
        else if (ph.wave % 2 === 0 && !this.missions.busy) this.missions.arm();
        this.push();
      }
    } else if (ph.left <= 0 && !this.siren && !this.missions.busy && this.bossQueue === 0 && !w.zombies.some((z) => z.active && z.kind !== 'golden')) {
      this.clearWave();
      return;
    }
    if (this.sync <= 0) this.push();
  }

  private begin(): void {
    const w = this.w;
    const ph = w.phase;
    ph.name = 'fight';
    this.gap = 0.3;
    if (w.mode === 'endless') {
      ph.t = ENDLESS_LEVEL_TIME;
      ph.left = ph.total = 0;
      ph.boss = false;
    } else {
      ph.t = 0;
      ph.total = ph.left = Math.round(waveSize(ph.wave, w.playerCount) * w.diff.count);
      ph.boss = ph.wave % BOSS_EVERY === 0;
      if (ph.boss) {
        ph.left = ph.total = Math.round(ph.total * 0.7);
        this.bossQueue = ph.wave >= WAVES_TO_WIN ? 2 : 1;
      }
    }
    if (w.mode === 'wave' && ph.wave >= MISSION.from && !ph.boss) this.missions.arm();
    this.eventT = w.rng.range(14, 26);
    this.push();
  }

  /** ภารกิจล้มเหลว: ฝูงเสริมพร้อมหัวโจก */
  reinforce(n: number): void {
    const s = this.pickSpawn();
    this.w.spawnZombie('brute', s.x, s.z, this.w.rng.int(1, 3));
    if (this.w.mode === 'wave') {
      this.w.phase.left += n;
      this.w.phase.total += n;
    }
  }

  private clearWave(): void {
    const w = this.w;
    const ph = w.phase;
    this.missions.cancel();
    if (ph.wave >= WAVES_TO_WIN) {
      this.push();
      w.emit({ k: 'over', win: true });
      return;
    }
    for (const z of w.zombies) if (z.active && z.kind === 'golden') z.active = false;
    ph.name = 'prep';
    ph.wave++;
    ph.t = PREP_TIME;
    ph.boss = ph.wave % BOSS_EVERY === 0;
    ph.left = ph.total = 0;
    this.push();
    if (w.rng.chance(ph.wave % 2 === 0 ? 0.9 : 0.35)) this.supply();
  }

  private checkWipe(dt: number): boolean {
    const w = this.w;
    let hope = false;
    for (const p of w.players.values()) if (p.state === 'up' || (p.state === 'down' && p.selfRev)) hope = true;
    this.wipe = hope ? 0 : this.wipe + dt;
    if (this.wipe < 1.6) return false;
    w.emit({ k: 'over', win: false });
    return true;
  }

  private pickSpawn(near?: { x: number; z: number }): { x: number; z: number } {
    const w = this.w;
    const ups = [...w.players.values()].filter((p) => p.state !== 'dead');
    let best = w.map.spawns[0]!;
    let score = -1e9;
    for (let i = 0; i < 9; i++) {
      const s = w.rng.pick(w.map.spawns);
      let d = 1e9;
      for (const p of ups) d = Math.min(d, Math.hypot(p.x - s.x, p.z - s.z));
      // อยากได้จุดที่พ้นจอแต่ไม่ไกลเกินไป
      let v = d < 15 ? d - 60 : -Math.abs(d - 20);
      if (w.zone.up && Math.abs(s.x - w.map.safe.x) < 7 && Math.abs(s.z - w.map.safe.z) < 7) v -= 50;
      if (near) v -= Math.hypot(near.x - s.x, near.z - s.z) * 2;
      v += w.rng.range(0, 7);
      if (v > score) {
        score = v;
        best = s;
      }
    }
    return { x: best.x + w.rng.range(-1, 1), z: best.z + w.rng.range(-1, 1) };
  }

  private spawnLoop(dt: number): void {
    const w = this.w;
    const ph = w.phase;
    this.gap -= dt;
    if (this.bossQueue > 0 && this.gap <= 0) {
      this.bossQueue--;
      const pool: ZombieKind[] = w.map.night ? ['krasue', 'titan', 'pret'] : ['titan', 'pret', 'krasue'];
      const n = Math.floor(ph.wave / BOSS_EVERY) - 1 + this.bossQueue;
      const kind = pool[n % pool.length]!;
      const s = this.pickSpawn();
      if (w.spawnZombie(kind, s.x, s.z)) w.emit({ k: 'news', id: 'boss', x: s.x, z: s.z, z2: kind });
      this.gap = 2.5;
      return;
    }
    if (this.siren) {
      this.siren.t -= dt;
      if (this.siren.t <= 0 && w.aliveCount() < w.aliveCap) {
        this.siren.t = 0.22;
        const p = { x: this.siren.x + w.rng.range(-1.2, 1.2), z: this.siren.z + w.rng.range(-1.2, 1.2) };
        w.col.resolve(p, 0.5);
        w.spawnZombie('runner', p.x, p.z);
        if (--this.siren.left <= 0) this.siren = null;
      }
    }
    if (this.gap > 0) return;
    const endless = w.mode === 'endless';
    if (!endless && ph.left <= 0) return;
    const cap = Math.min(w.aliveCap, (endless ? 16 : 20) + ph.wave * 5 + w.playerCount * 6);
    if (w.aliveCount() >= cap) return;
    this.gap = spawnGap(endless ? ph.wave * 0.9 : ph.wave, w.playerCount) * w.rng.range(0.6, 1.4);
    const pack = w.rng.chance(0.3) ? Math.min(2 + Math.floor(ph.wave / 2), 7) : 1;
    const s = this.pickSpawn();
    for (let i = 0; i < pack; i++) {
      if (!endless && ph.left <= 0) break;
      const kind = weightedPick(composition(ph.wave), w.rng.next());
      const p = { x: s.x + w.rng.range(-1, 1) * (i ? 1.6 : 0), z: s.z + w.rng.range(-1, 1) * (i ? 1.6 : 0) };
      w.col.resolve(p, 0.6);
      const el = ph.wave >= ELITE.from && w.rng.chance(Math.min(ELITE.max, ELITE.chance + ELITE.perWave * ph.wave) * (w.diff.score > 1 ? 1.7 : 1)) ? w.rng.int(1, 3) : 0;
      if (w.spawnZombie(kind, p.x, p.z, el) && !endless) ph.left--;
    }
    if (pack > 2) this.gap += 0.8;
  }

  /* ---------- micro-events ---------- */

  private microEvents(dt: number): void {
    const w = this.w;
    if (this.goldT > 0) {
      this.goldT -= dt;
      if (this.goldT <= 0) {
        const g = w.zombies.find((z) => z.active && z.kind === 'golden');
        if (g) {
          g.active = false;
          w.emit({ k: 'news', id: 'goldenGone', x: g.x, z: g.z });
        }
      }
    }
    this.eventT -= dt;
    if (this.eventT > 0) return;
    this.eventT = w.mode === 'endless' ? w.rng.range(32, 50) : 1e9;
    const wave = w.phase.wave;
    if (wave < 2) return;
    const r = w.rng.next();
    if (w.mode === 'endless' && r < 0.36) this.supply();
    else if (r < 0.66) this.golden();
    else if (wave >= 3) this.startSiren();
  }

  private supply(): void {
    const w = this.w;
    for (let i = 0; i < 30; i++) {
      const a = { x: w.rng.range(-w.map.half + 5, w.map.half - 5), z: w.rng.range(-w.map.half + 5, w.map.half - 5) };
      const k = w.flow.idx(a.x, a.z);
      if (w.flow.blocked[k] || w.flow.dist[k]! > 400 || w.col.overlaps(a.x, a.z, 0.9) || w.inZone(a.x, a.z)) continue;
      w.dropAt('supply', a.x, a.z, 120 + w.phase.wave * 15);
      w.emit({ k: 'news', id: 'supply', x: a.x, z: a.z });
      return;
    }
  }

  private golden(): void {
    const w = this.w;
    if (w.zombies.some((z) => z.active && z.kind === 'golden')) return;
    const s = this.pickSpawn();
    const g = w.spawnZombie('golden', s.x, s.z);
    if (!g) return;
    this.goldT = 32;
    w.emit({ k: 'news', id: 'golden', x: s.x, z: s.z });
  }

  private startSiren(): void {
    const w = this.w;
    const s = this.pickSpawn();
    this.siren = { left: 9 + Math.round(w.phase.wave * 0.8) + w.playerCount * 2, x: s.x, z: s.z, t: 3 };
    w.phase.bonusT = 24;
    this.push();
    w.emit({ k: 'news', id: 'siren', x: s.x, z: s.z });
  }
}
