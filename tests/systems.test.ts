import { describe, expect, it } from 'vitest';
import { BURN, DASH, DIFFS, ELITE, MISSION, PERKS, PERK_IDS, TURRET, type MissionKind } from '../src/config/extras.ts';
import { KF, ZS, type Fx } from '../src/sim/types.ts';
import { World } from '../src/sim/world.ts';
import { checkSane } from './helpers.ts';

const DT = 1 / 30;
const make = (diff: 'easy' | 'normal' | 'hard' = 'normal', me = 1, host = true): World => new World({ mode: 'wave', map: 'daybreak', diff }, me, 'A', host);
/** โลกที่ไม่มีซอมบี้มากวน */
const calm = (): World => {
  const w = make();
  w.phase.t = 9999;
  w.self.coins = 9999;
  return w;
};
const run = (w: World, sec: number, f?: (i: number) => void): void => {
  for (let i = 0; i < sec / DT; i++) {
    f?.(i);
    w.step(DT);
    checkSane(w);
    const c = w.hero.cmd;
    c.dash = c.turret = c.melee = false;
    c.perk = -1;
  }
};
const start = (w: World, kind: MissionKind): void => {
  w.phase.name = 'fight';
  w.phase.t = 0;
  w.flow.compute([{ x: w.self.x, z: w.self.z }]);
  expect(w.director.missions.start(kind)).toBe(true);
};

describe('พุ่งหลบ', () => {
  it('moves far, ignores damage while dashing, then cools down', () => {
    const w = calm();
    const x0 = w.self.x;
    w.hero.cmd.mx = 1;
    w.hero.cmd.dash = true;
    w.step(DT);
    w.hero.cmd.dash = false;
    const hp = w.self.hp;
    w.hero.hurt(50, 1, 0);
    expect(w.self.hp).toBe(hp);
    w.hero.cmd.mx = 0;
    run(w, DASH.time + 0.1);
    expect(Math.abs(w.self.x - x0)).toBeGreaterThan(1.8);
    expect(w.hero.dashCd).toBeGreaterThan(0);
    run(w, DASH.cooldown);
    expect(w.hero.dashCd).toBeLessThanOrEqual(0);
    w.hero.hurt(20, 1, 0);
    expect(w.self.hp).toBeLessThan(hp);
  });
  it('never goes through a building', () => {
    const w = calm();
    for (const b of w.map.buildings) {
      w.self.x = b.x;
      w.self.z = b.z + b.hd + 1;
      if (w.col.overlaps(w.self.x, w.self.z, 0.5) || Math.abs(w.self.z) > w.map.half - 1) continue;
      w.hero.dashCd = 0;
      w.hero.cmd.mz = -1;
      w.hero.cmd.dash = true;
      run(w, 0.4);
      w.hero.cmd.mz = 0;
      expect(Math.abs(w.self.x - b.x) < b.hw && Math.abs(w.self.z - b.z) < b.hd, `อาคาร ${b.x},${b.z}`).toBe(false);
    }
  });
});

describe('การ์ดพลัง', () => {
  it('offers three different cards and applies the chosen one', () => {
    const w = calm();
    w.hero.offerPerk();
    const o = w.hero.offer!;
    expect(new Set(o).size).toBe(3);
    w.hero.cmd.perk = 1;
    w.step(DT);
    expect(w.hero.perks[o[1]!]).toBe(1);
    expect(w.hero.offer).toBeNull();
  });
  it('never exceeds a card limit and stops when everything is full', () => {
    const w = calm();
    for (let i = 0; i < 80; i++) {
      w.hero.offerPerk();
      w.hero.takePerk(0);
    }
    for (const id of PERK_IDS) expect(w.hero.perks[id], id).toBeLessThanOrEqual(PERKS[id].max);
  });
  it('vampire heals on kill', () => {
    const w = calm();
    w.hero.perks.vamp = 2;
    w.self.hp = 20;
    const z = w.spawnZombie('walker', w.self.x + 3, w.self.z)!;
    w.hitZombie(z, 9999, 1, 0, 0, 0, 'bullet');
    expect(w.self.hp).toBeGreaterThan(20);
  });
});

describe('ป้อมปืน', () => {
  it('is placed, kills on its own and runs out', () => {
    const w = calm();
    w.hero.turrets = 1;
    w.hero.cmd.turret = true;
    run(w, 0.1);
    expect(w.turrets.size).toBe(1);
    expect(w.hero.turrets).toBe(0);
    const t = [...w.turrets.values()][0]!;
    let kills = 0;
    w.onFx = (f: Fx) => { if (f.k === 'kill') kills++; };
    run(w, 12, (i) => {
      w.self.hp = 100;
      if (i % 30 === 0) {
        const z = w.spawnZombie('walker', t.x, t.z + 6);
        if (z) z.state = ZS.chase;
      }
    });
    expect(kills).toBeGreaterThan(3);
    expect(t.ammo).toBeLessThan(TURRET.ammo);
    t.ammo = 1;
    w.spawnZombie('brute', t.x, t.z + 6)!.state = ZS.chase;
    run(w, 3, () => { w.self.hp = 100; });
    expect(w.turrets.size).toBe(0);
  });
});

describe('หัวโจกและไฟ', () => {
  it('elites are tougher and pay more', () => {
    const w = calm();
    const a = w.spawnZombie('walker', w.self.x + 8, w.self.z)!;
    const b = w.spawnZombie('walker', w.self.x + 9, w.self.z, 1)!;
    expect(b.maxHp).toBeGreaterThan(a.maxHp * (ELITE.hp[1]! - 0.5));
    const c0 = w.self.coins;
    w.hitZombie(a, 1e6, 1, 0, 0, 0, 'bullet');
    const c1 = w.self.coins;
    w.hitZombie(b, 1e6, 1, 0, 0, 0, 'bullet');
    expect(w.self.coins - c1).toBeGreaterThan((c1 - c0) * 2);
  });
  it('fire keeps hurting after the hit', () => {
    const w = calm();
    const z = w.spawnZombie('brute', w.self.x + 9, w.self.z)!;
    w.hitZombie(z, 1, 1, 0, 0, KF.burn, 'bullet');
    const hp = z.hp;
    run(w, BURN.time * 0.8, () => { w.self.hp = 100; });
    expect(z.hp).toBeLessThan(hp - 20);
  });
  it('snapshot carries burn and elite marks', () => {
    const a = make();
    const z = a.spawnZombie('runner', 5, 5, 2)!;
    z.burn = 2;
    const b = make('normal', 2, false);
    b.applySnapshot(a.encodeSnapshot());
    expect(b.zombies[z.slot]!.elite).toBe(2);
    expect(b.zombies[z.slot]!.burn).toBeGreaterThan(0);
  });
  it('runners leap at you', () => {
    const w = calm();
    w.phase.wave = 6;
    w.phase.name = 'fight'; // แนวกันชนปิด
    w.zone.up = false;
    w.self.x = w.map.safe.x + 9; // ออกมานอกแนวกันชน
    w.self.z = w.map.safe.z + 7;
    w.col.resolve(w.self, 0.5);
    const seen = new Set<number>();
    for (let i = 0; i < 6; i++) w.spawnZombie('runner', w.self.x + 10 + i, w.self.z + 1);
    const x = w.self.x;
    const zz = w.self.z;
    run(w, 9, () => {
      w.self.hp = 100;
      w.self.x = x;
      w.self.z = zz;
      for (const z of w.zombies) if (z.active) seen.add(z.move);
    });
    expect(seen.has(4)).toBe(true);
  });
});

describe('ความยาก', () => {
  it('scales zombies and money', () => {
    const e = make('easy');
    const h = make('hard');
    expect(h.spawnZombie('walker', 0, 0)!.maxHp).toBeGreaterThan(e.spawnZombie('walker', 0, 0)!.maxHp * 1.4);
    expect(h.biteDamage(h.zombies.find((z) => z.active)!)).toBeGreaterThan(e.biteDamage(e.zombies.find((z) => z.active)!) * (DIFFS.hard.dmg / DIFFS.easy.dmg) * 0.8);
  });
});

describe('ภารกิจ', () => {
  const won = (w: World): (() => boolean | null) => {
    let r: boolean | null = null;
    w.onFx = (f: Fx) => { if (f.k === 'mdone') r = f.ok; };
    return () => r;
  };
  const goto = (w: World, p: { x: number; z: number }): void => {
    w.self.x = p.x;
    w.self.z = p.z;
    w.self.hp = 100;
    for (const z of w.zombies) z.active = false; // ทดสอบเฉพาะตัวภารกิจ ไม่ให้ฝูงรุมล้ม
  };
  it('hold: standing in the circle finishes it and drops supplies', () => {
    const w = calm();
    const r = won(w);
    start(w, 'hold');
    const p = { ...w.mission!.pts[0]! };
    const c = w.self.coins;
    run(w, MISSION.holdTime + 2, () => goto(w, p));
    expect(r()).toBe(true);
    expect(w.mission).toBeNull();
    expect(w.self.coins).toBeGreaterThan(c);
    expect([...w.pickups.values()].some((k) => k.kind === 'supply')).toBe(true);
  });
  it('gens: hold the button at every generator', () => {
    const w = calm();
    const r = won(w);
    start(w, 'gens');
    run(w, 40, () => {
      const p = w.mission?.pts.find((q) => q.s === 0);
      if (p) goto(w, p);
      w.hero.cmd.interact = !!p;
    });
    expect(r()).toBe(true);
  });
  it('haul: carry crates home one at a time', () => {
    const w = calm();
    const r = won(w);
    start(w, 'haul');
    let carried = false;
    run(w, 40, () => {
      const m = w.mission;
      if (!m) return;
      const mine = m.pts.some((q) => q.s === 1 && q.by === w.me);
      carried ||= mine;
      goto(w, mine ? { x: w.map.safe.x, z: w.map.safe.z + 1.5 } : m.pts.find((q) => q.s === 0) ?? w.self);
      w.hero.cmd.interact = true;
    });
    expect(carried).toBe(true);
    expect(r()).toBe(true);
  });
  it('hunt: killing the marked zombie wins', () => {
    const w = calm();
    const r = won(w);
    start(w, 'hunt');
    const z = w.zombies[w.mission!.slot]!;
    expect(z.elite).toBeGreaterThan(0);
    w.hitZombie(z, 1e6, 1, 0, 0, 0, 'bullet');
    run(w, 0.3);
    expect(r()).toBe(true);
  });
  it('timeout fails and calls reinforcements, the wave never hangs on it', () => {
    const w = calm();
    const r = won(w);
    start(w, 'gens');
    w.mission!.t = 0.5;
    run(w, 1, () => { w.self.hp = 100; });
    expect(r()).toBe(false);
    expect(w.mission).toBeNull();
  });
  it('a crate carried by someone who leaves can be picked up again', () => {
    const w = calm();
    start(w, 'haul');
    const p = w.mission!.pts[0]!;
    p.s = 1;
    p.by = 9;
    run(w, 0.3, () => { w.self.hp = 100; });
    expect(w.mission!.pts[0]!.s).toBe(0);
  });
  it('late joiner sees the mission, turrets and difficulty', () => {
    const a = make('hard');
    start(a, 'gens');
    a.emit({ k: 'turret', p: 1, id: 1001, x: 3, z: 4, ammo: 99 });
    const b = make('hard', 2, false);
    b.applyFull(JSON.parse(JSON.stringify(a.encodeFull())), true);
    expect(b.mission?.kind).toBe('gens');
    expect(b.turrets.get(1001)?.ammo).toBe(99);
  });
  it('a client can finish an objective through the host', () => {
    const a = make();
    const b = make('normal', 2, false);
    a.online = b.online = true;
    a.applyPlayer(2, 'B', b.encodePlayer() as number[]);
    start(a, 'gens');
    a.flush().ev.forEach((e) => b.apply(JSON.parse(JSON.stringify(e))));
    expect(b.mission?.pts.length).toBe(a.mission!.pts.length);
    b.request({ k: 'mission', i: 0, a: 'use' });
    b.flush().rq.forEach((r) => a.handle(r, 2));
    expect(a.mission!.pts[0]!.s).toBe(2);
    a.flush().ev.forEach((e) => b.apply(JSON.parse(JSON.stringify(e))));
    expect(b.mission!.pts[0]!.s).toBe(2);
  });
});
