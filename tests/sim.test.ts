import { describe, expect, it } from 'vitest';
import { MAP_IDS, getMap } from '../src/config/maps.ts';
import { PROPS } from '../src/config/props.ts';
import { segAabb, segCircle } from '../src/core/math.ts';
import { pushOut } from '../src/sim/collision.ts';
import { World } from '../src/sim/world.ts';
import { impulse } from '../src/audio/synth.ts';
import { KF, ZS, type Ev, type Fx } from '../src/sim/types.ts';
import { botCommand, checkSane } from './helpers.ts';

const DT = 1 / 30;
const solo = (map: 'daybreak' | 'quarantine' = 'daybreak', mode: 'wave' | 'endless' = 'wave'): World => new World({ mode, map, diff: 'normal' }, 1, 'A', true);

describe('geometry', () => {
  it('segment hits', () => {
    expect(segCircle(0, 0, 10, 0, 5, 0, 1)).toBeCloseTo(0.4);
    expect(segCircle(0, 0, 10, 0, 5, 3, 1)).toBe(-1);
    expect(segAabb(0, 0, 10, 0, 4, -1, 6, 1)).toBeCloseTo(0.4);
    expect(segAabb(0, 5, 10, 5, 4, -1, 6, 1)).toBe(-1);
  });
  it('pushes circles out of boxes even from inside', () => {
    const p = { x: 0.9, z: 0 };
    expect(pushOut(p, 0.4, { x: 0, z: 0, r: 0, hw: 1, hd: 1 })).toBe(true);
    expect(p.x).toBeCloseTo(1.4);
  });
});

describe.each(MAP_IDS)('map %s', (id) => {
  const w = solo(id);
  it('every spawn, trap panel and the shop can reach the start', () => {
    w.flow.compute([w.map.start]);
    for (const s of w.map.spawns) expect(w.flow.dist[w.flow.idx(s.x, s.z)], `spawn ${s.x},${s.z}`).toBeLessThan(1e8);
    expect(w.flow.dist[w.flow.idx(w.map.shop.x, w.map.shop.z + 1.5)]).toBeLessThan(1e8);
  });
  it('still connected when the safe zone is closed', () => {
    w.flow.compute([w.map.start], w.map.safe);
    for (const s of w.map.spawns) expect(w.flow.dist[w.flow.idx(s.x, s.z)]).toBeLessThan(1e8);
  });
  it('has the promised props and no prop inside a building', () => {
    const m = getMap(id);
    expect(m.props.filter((p) => p.kind === 'barrel').length).toBeGreaterThan(8);
    expect(m.props.some((p) => p.kind === 'vending')).toBe(true);
    for (const p of m.props) {
      const d = PROPS[p.kind];
      for (const b of m.buildings) {
        const ox = b.hw + (d.r || (p.rot ? d.hd : d.hw)) - Math.abs(b.x - p.x);
        const oz = b.hd + (d.r || (p.rot ? d.hw : d.hd)) - Math.abs(b.z - p.z);
        expect(ox > 0.05 && oz > 0.05, `${p.kind} in building`).toBe(false);
      }
    }
  });
});

describe('combat', () => {
  it('bullets kill, pay coins and raise combo', () => {
    const w = solo();
    const z = w.spawnZombie('walker', w.self.x, w.self.z + 5)!;
    z.state = ZS.chase;
    const coins = w.self.coins;
    w.hero.cmd.aim = 0;
    w.hero.cmd.fire = true;
    for (let i = 0; i < 60 && z.active; i++) w.step(DT);
    expect(z.active).toBe(false);
    expect(w.self.coins).toBeGreaterThan(coins);
    expect(w.hero.combo).toBe(1);
  });
  it('red barrels chain and damage zombies', () => {
    const w = solo();
    const b = w.map.props.findIndex((p) => p.kind === 'barrel');
    const p = w.map.props[b]!;
    const z = w.spawnZombie('walker', p.x + 1.2, p.z)!;
    w.damageProp(b, 999, 1);
    expect(w.props[b]!.alive).toBe(false);
    expect(z.active).toBe(false);
  });
  it('safe zone barrier stops zombies, then breaks and repairs', () => {
    const w = solo();
    const s = w.map.safe;
    const pos = { x: s.x, z: s.z + s.hd };
    expect(w.pushFromZone(pos, 0.4)).toBe(true);
    w.phase.name = 'fight';
    w.hitZone(99999);
    expect(w.zone.up).toBe(false);
    expect(w.pushFromZone(pos, 0.4)).toBe(false);
    w.phase.name = 'prep';
    w.phase.t = 20;
    for (let i = 0; i < 30 * 5; i++) w.step(DT);
    expect(w.zone.up).toBe(true);
  });
  it('shop only sells inside the safe zone and never below zero coins', () => {
    const w = solo();
    w.self.coins = 5000;
    expect(w.hero.buyWeapon('ak')).toBe(false);
    w.self.x = w.map.safe.x;
    w.self.z = w.map.safe.z + 2;
    expect(w.hero.buyWeapon('ak')).toBe(true);
    expect(w.self.coins).toBe(3500);
    expect(w.hero.buyWeapon('bangfai')).toBe(false);
    expect(w.self.coins).toBe(3500);
  });
  it('solo death ends the run', () => {
    const w = solo();
    w.hero.hurt(9999, 0, 0);
    for (let i = 0; i < 90; i++) w.step(DT);
    expect(w.over).toEqual({ win: false });
  });
  it('self-revive charm stands you back up', () => {
    const w = solo();
    w.hero.charm = 1;
    w.hero.hurt(9999, 0, 0);
    for (let i = 0; i < 120; i++) w.step(DT);
    expect(w.over).toBeNull();
    expect(w.self.state).toBe('up');
  });
});

describe('bosses', () => {
  it.each(['titan', 'pret', 'krasue'] as const)('%s uses its specials and can die', (kind) => {
    const w = solo('quarantine');
    const seen = new Set<string>();
    w.onFx = (f: Fx) => seen.add(f.k);
    const b = w.spawnZombie(kind, w.self.x, w.self.z - 7)!;
    const at = { x: w.self.x, z: w.self.z };
    for (let i = 0; i < 30 * 25; i++) {
      // ยืนสู้ที่เดิม ไม่งั้นฝูงดันออกไปไกลจนบอสเดินตามไม่ทันเป็นบางครั้ง
      Object.assign(w.self, at, { hp: 100 });
      w.step(DT);
      checkSane(w);
    }
    expect(seen.has('tele') || seen.has('spit')).toBe(true);
    w.damageZombie(b, 1e6, 1, 0, 0, 0, KF.boom);
    expect(b.active).toBe(false);
    expect([...w.pickups.values()].some((p) => p.kind === 'supply')).toBe(true);
  });
});

/** ต่อโลกสองใบเข้าหากันแบบเดียวกับ Session (มีดีเลย์) */
class Link {
  a: World;
  b: World;
  q: { at: number; fn: () => void }[] = [];
  t = 0;
  acc = 0;
  constructor() {
    this.a = new World({ mode: 'wave', map: 'daybreak', diff: 'normal' }, 1, 'A', true);
    this.b = new World({ mode: 'wave', map: 'daybreak', diff: 'normal' }, 2, 'B', false);
    this.a.online = this.b.online = true;
  }
  private ship(from: World, to: World): void {
    const wire = JSON.stringify({ p: from.encodePlayer(), ...from.flush() });
    const snap = from.authority ? from.encodeSnapshot() : null;
    const id = from.me;
    this.q.push({ at: this.t + 0.06, fn: () => {
      const m = JSON.parse(wire) as { p: number[]; ev: Ev[]; rq: never[] };
      to.applyPlayer(id, 'x', m.p);
      m.ev.forEach((e) => to.apply(e));
      if (to.authority) m.rq.forEach((r) => to.handle(r, id));
      if (snap) to.applySnapshot(snap);
    } });
  }
  step(): void {
    this.t += DT;
    while (this.q.length && this.q[0]!.at <= this.t) this.q.shift()!.fn();
    for (const w of [this.a, this.b]) { botCommand(w); w.step(DT); checkSane(w); }
    this.acc += DT;
    if (this.acc >= 1 / 15) { this.acc = 0; this.ship(this.a, this.b); this.ship(this.b, this.a); }
  }
}

describe('co-op', () => {
  it('two linked worlds agree, and the client can take over as host', () => {
    const l = new Link();
    for (let i = 0; i < 30 * 50; i++) l.step();
    expect(l.a.players.size).toBe(2);
    expect(l.b.players.size).toBe(2);
    expect(l.b.self.kills).toBeGreaterThan(0);
    expect(l.a.self.kills).toBeGreaterThan(0);
    expect(l.b.phase.wave).toBe(l.a.phase.wave);
    const dead = (w: World): string => w.props.map((p) => (p.alive ? 1 : 0)).join('');
    expect(dead(l.b)).toBe(dead(l.a));
    // เจ้าของห้องหลุด
    l.a.demote();
    l.b.promote();
    l.b.removePlayer(1);
    l.b.self.hp = 100;
    const kills = l.b.self.kills;
    const wave = l.b.phase.wave;
    for (let i = 0; i < 30 * 40 && !l.b.over; i++) { l.b.self.hp = Math.max(l.b.self.hp, 60); botCommand(l.b); l.b.step(DT); checkSane(l.b); }
    expect(l.b.self.kills + l.b.phase.wave).toBeGreaterThan(kills + wave);
  });
  it('late joiner receives wave, broken props and drops', () => {
    const a = solo();
    a.phase.wave = 6;
    a.damageProp(a.map.props.findIndex((p) => p.kind === 'crate'), 999, 1);
    a.dropAt('med', 0, 8, 0);
    const b = new World({ mode: 'wave', map: 'daybreak', diff: 'normal' }, 2, 'B', false);
    b.applyFull(JSON.parse(JSON.stringify(a.encodeFull())), true);
    expect(b.phase.wave).toBe(6);
    expect(b.pickups.size).toBe(a.pickups.size);
    expect(b.props.filter((p) => !p.alive).length).toBe(a.props.filter((p) => !p.alive).length);
    expect(b.self.coins).toBeGreaterThan(1000);
  });
});

describe('ไม่มีใครติดจนเวฟค้าง', () => {
  // จุดที่เคยค้างจริง: Brute กว้างกว่าช่องที่ flow field พาไป
  for (const [x, z, px, pz] of [[-15.5, -21.3, -14.8, -16.7], [-18.6, -0.6, -0.8, 0.7]] as const) {
    it(`brute squeezes out of ${x},${z}`, () => {
      const w = solo('quarantine');
      w.phase.t = 999;
      w.self.x = px;
      w.self.z = pz;
      const b = w.spawnZombie('brute', x, z)!;
      let near = 1e9;
      let hitZone = false;
      for (let i = 0; i < 30 * 30; i++) {
        w.self.hp = 100;
        w.step(DT);
        near = Math.min(near, Math.hypot(b.x - w.self.x, b.z - w.self.z));
        hitZone ||= w.zone.hp < w.zone.max;
      }
      // ถึงตัวผู้เล่น หรือถึงแนวกันชนที่ผู้เล่นยืนอยู่ข้างใน
      expect(near < 3 || hitZone).toBe(true);
    });
  }
});

describe('เสียง', () => {
  it('reverb impulse follows the device sample rate', () => {
    // ConvolverNode โยน error ถ้า rate ไม่ตรงเครื่อง ทำให้เงียบทั้งเกม (เคยพังที่ 48000)
    for (const rate of [44100, 48000, 96000]) {
      const [l, r] = impulse(1.5, rate);
      expect(l.length).toBe(Math.ceil(1.5 * rate));
      expect(r.every(Number.isFinite)).toBe(true);
    }
  });
});
