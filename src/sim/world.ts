import {
  ALIVE_CAP, BARREL, CAR, COMBO, DROP_CHANCE, DROP_TABLE, MAX_ZOMBIES, NADE, PICKUP_TTL, PLAYER, TRAP, ZONE,
  dmgScale, hpScale, bossHpScale, speedScale, type PickupKind,
} from '../config/balance.ts';
import { BURN, DIFFS, ELITE, PERK, TURRET } from '../config/extras.ts';
import { getMap, type MapData } from '../config/maps.ts';
import { PROPS } from '../config/props.ts';
import { WEAPONS, WEAPON_IDS, type WeaponId } from '../config/weapons.ts';
import { BLOATER_BLAST, KIND_INDEX, ZOMBIES, ZOMBIE_KINDS, type ZombieKind } from '../config/zombies.ts';
import { Rng, TAU, clamp, damp, lerpAngle, segCircle, weightedPick, wrapAngle } from '../core/math.ts';
import { CollisionWorld, pushOut, type RayHit } from './collision.ts';
import { Director } from './director.ts';
import { FlowField } from './flowfield.ts';
import { Hero } from './hero.ts';
import { SpatialHash } from './spatial.ts';
import {
  KF, ZS, type Bullet, type Ev, type FullState, type Fx, type Mission, type Mode, type Nade, type Phase, type Pickup, type Player,
  type PropState, type Puddle, type Rq, type Spit, type StartInfo, type Tele, type TrapState, type Turret, type Zombie,
} from './types.ts';
import { stepZombies } from './zombieAi.ts';

const BULLETS = 420;

export function makePlayer(id: number, name: string): Player {
  return {
    id, name, x: 0, z: 0, vx: 0, vz: 0, aim: 0, hp: PLAYER.hp, maxHp: PLAYER.hp, armor: 0, weapon: 'm1911',
    state: 'up', adren: false, reloading: false, selfRev: false, coins: 0, score: 0, kills: 0, downs: 0,
    shotT: 9, swingT: 9, hurtT: 9, dashT: 9, carry: false, phase: 0, nx: 0, nz: 0, na: 0,
  };
}

/**
 * โลกของเกมทั้งใบ (ไม่มี Three.js / DOM)
 * - authority = true  : เครื่องนี้คำนวณซอมบี้ ดรอป เวฟ (เล่นเดี่ยว หรือเจ้าของห้อง)
 * - authority = false : รับ snapshot มาแสดง แต่ยังคุมตัวละคร/กระสุนของตัวเองเต็มที่
 */
export class World {
  readonly mode: Mode;
  readonly diff: (typeof DIFFS)[StartInfo['diff']];
  readonly info: StartInfo;
  readonly map: MapData;
  readonly col: CollisionWorld;
  readonly flow: FlowField;
  readonly lureFlow: FlowField;
  readonly goldFlow: FlowField;
  readonly hash: SpatialHash;
  readonly rng = new Rng((Math.random() * 2 ** 32) >>> 0);

  authority: boolean;
  me: number;
  time = 0;
  paused = false;

  readonly players = new Map<number, Player>();
  readonly zombies: Zombie[] = [];
  readonly bullets: Bullet[] = [];
  readonly pickups = new Map<number, Pickup>();
  readonly props: PropState[];
  private readonly propCol: number[] = [];
  readonly traps: TrapState[];
  spits: Spit[] = [];
  puddles: Puddle[] = [];
  nades: Nade[] = [];
  teles: Tele[] = [];
  readonly turrets = new Map<number, Turret>();
  mission: Mission | null = null;
  readonly zone = { hp: ZONE.hp, max: ZONE.hp, up: true, calm: 99 };
  lure = { x: 0, z: 0, t: 0 };
  goldGoal = { x: 0, z: 0 };

  phase: Phase = { name: 'prep', wave: 1, t: 9, left: 0, total: 0, boss: false, time: 0, bonusT: 0 };
  over: { win: boolean } | null = null;
  readonly director: Director;
  readonly hero: Hero;

  /** ผู้รับภาพ/เสียง และคิวส่งเน็ต */
  onFx: (fx: Fx) => void = () => {};
  online = false;
  outEv: Ev[] = [];
  outRq: Rq[] = [];
  private outHits: number[] = [];

  nextId = 1;
  private fuses: { t: number; fn: () => void }[] = [];
  private flowT = 0;
  private bulletCursor = 0;
  private readonly rayHit: RayHit = { t: 2, c: null };

  constructor(info: StartInfo, me: number, name: string, authority: boolean) {
    this.mode = info.mode;
    this.info = info;
    this.diff = DIFFS[info.diff] ?? DIFFS.normal;
    this.map = getMap(info.map);
    this.me = me;
    this.authority = authority;
    const half = this.map.half;
    this.col = new CollisionWorld(half);
    for (const b of this.map.buildings) this.col.add({ x: b.x, z: b.z, r: 0, hw: b.hw, hd: b.hd, low: false, prop: -1 });
    this.props = this.map.props.map((p, i) => {
      const d = PROPS[p.kind];
      const c = this.col.add({ x: p.x, z: p.z, r: d.r, hw: p.rot ? d.hd : d.hw, hd: p.rot ? d.hw : d.hd, low: d.low, prop: i });
      this.propCol[i] = c.id;
      return { hp: d.hp, alive: true, alarm: 0, alarmed: false };
    });
    this.flow = new FlowField(half);
    this.flow.rebuildBlocked(this.col);
    this.lureFlow = new FlowField(half);
    this.goldFlow = new FlowField(half);
    this.lureFlow.blocked.set(this.flow.blocked);
    this.goldFlow.blocked.set(this.flow.blocked);
    this.hash = new SpatialHash(half, 2, MAX_ZOMBIES);
    this.traps = this.map.traps.map(() => ({ t: 0, cd: 0, by: 0 }));

    for (let i = 0; i < MAX_ZOMBIES; i++) {
      this.zombies.push({
        slot: i, gen: 0, active: false, kind: 'walker', def: ZOMBIES.walker, x: 0, z: 0, a: 0, kx: 0, kz: 0, hp: 0, maxHp: 1,
        state: ZS.chase, t: 0, cd: 0, cd2: 0, flash: 0, phase: 0, moving: 0, speed: 1, target: 0, think: 0, los: false,
        atZone: false, seed: 0, nx: 0, nz: 0, na: 0, ghost: 0, shock: 0, move: 0, burn: 0, burnBy: 0, elite: 0, stuck: 0, ax: 0, az: 0, still: 0,
      });
    }
    for (let i = 0; i < BULLETS; i++) {
      this.bullets.push({
        on: false, x: 0, z: 0, px: 0, pz: 0, dx: 0, dz: 0, v: 0, left: 0, dmg: 0, pierce: 0, knock: 0, owner: 0,
        mine: false, w: 'mp5', blast: 0, burn: false, last: -1, n: 0,
      });
    }
    const p = makePlayer(me, name);
    const slot = (me - 1) % 4;
    p.x = this.map.start.x + (slot % 2 ? 1 : -1) * 0.9;
    p.z = this.map.start.z + (slot > 1 ? 1.1 : 0);
    p.nx = p.x;
    p.nz = p.z;
    this.players.set(me, p);
    this.hero = new Hero(this, p);
    this.director = new Director(this);
  }

  get self(): Player {
    return this.hero.p;
  }
  get playerCount(): number {
    return Math.max(1, this.players.size);
  }

  /* ---------------- events ---------------- */

  /** เหตุการณ์ที่เกิดจากเครื่องนี้: ใช้ทันทีแล้วส่งต่อให้ทุกคน */
  emit(ev: Ev): void {
    if (this.online) this.outEv.push(ev);
    this.apply(ev);
  }

  /** ขอให้ authority ทำงานให้ */
  request(rq: Rq): void {
    if (this.authority) this.handle(rq, this.me);
    else this.outRq.push(rq);
  }

  /** รวมคิวขาออกหนึ่งรอบ */
  flush(): { ev: Ev[]; rq: Rq[] } {
    if (this.outHits.length) {
      this.outRq.push({ k: 'hits', h: this.outHits });
      this.outHits = [];
    }
    const r = { ev: this.outEv, rq: this.outRq };
    this.outEv = [];
    this.outRq = [];
    return r;
  }

  apply(ev: Ev): void {
    const mine = 'p' in ev && ev.p === this.me;
    const pl = 'p' in ev ? this.players.get(ev.p) : undefined;
    switch (ev.k) {
      case 'shot':
        if (pl) pl.shotT = 0;
        this.fireBullets(ev.p, ev.w, ev.x, ev.z, ev.a, ev.s);
        break;
      case 'swing':
        if (pl) pl.swingT = 0;
        break;
      case 'dash':
        if (pl) pl.dashT = 0;
        break;
      case 'turret':
        this.turrets.set(ev.id, { id: ev.id, owner: ev.p, x: ev.x, z: ev.z, a: 0, ammo: ev.ammo, cool: 0.6, shotT: 9 });
        break;
      case 'tshot': {
        const t = this.turrets.get(ev.id);
        if (!t || t.owner !== ev.p) break;
        t.a = ev.a;
        t.ammo = ev.n;
        t.shotT = 0;
        this.fireBullets(ev.p, 'm249', t.x + Math.sin(ev.a) * 0.8, t.z + Math.cos(ev.a) * 0.8, ev.a, ev.s, this.hero.turretDmg);
        break;
      }
      case 'tgone':
        if (this.turrets.get(ev.id)?.owner === ev.p) this.turrets.delete(ev.id);
        break;
      case 'mission':
        this.mission = ev.m ? { ...ev.m, pts: ev.m.pts.map((p) => ({ ...p })) } : null;
        break;
      case 'mdone':
        if (ev.ok) this.hero.onMission(ev.c);
        break;
      case 'nade':
        this.nades.push({ x: ev.x, z: ev.z, sx: ev.x, sz: ev.z, tx: ev.tx, tz: ev.tz, t: 0, dur: NADE.fuse, owner: ev.p });
        break;
      case 'revive':
        if (mine) this.hero.revived(PLAYER.reviveHp);
        break;
      case 'bite':
        if (mine) this.hero.hurt(ev.d, ev.dx, ev.dz);
        break;
      case 'kill':
        this.onKill(ev);
        break;
      case 'boom':
        this.hero.onBoom(ev.x, ev.z, ev.r, ev.src, ev.by, ev.d);
        break;
      case 'spit':
        this.spits.push({ x: ev.x, z: ev.z, sx: ev.x, sz: ev.z, tx: ev.tx, tz: ev.tz, t: 0, dur: ev.t, dmg: ev.d, fire: ev.f === 1 });
        break;
      case 'tele':
        this.teles.push({ shape: ev.sh, x: ev.x, z: ev.z, r: ev.r, len: ev.len, a: ev.a, t: 0, dur: ev.t, dmg: ev.d });
        break;
      case 'drop':
        this.pickups.set(ev.id, { id: ev.id, kind: ev.kind, x: ev.x, z: ev.z, val: ev.v, ttl: ev.kind === 'supply' ? 75 : PICKUP_TTL, asked: 0 });
        this.nextId = Math.max(this.nextId, ev.id + 1);
        break;
      case 'take': {
        const pk = this.pickups.get(ev.id);
        this.pickups.delete(ev.id);
        if (pk && (mine || pk.kind === 'supply')) this.hero.collect(pk.kind, pk.val);
        break;
      }
      case 'prop':
        this.setProp(ev.i, ev.hp);
        break;
      case 'alarm': {
        const s = this.props[ev.i]!;
        s.alarm = CAR.alarm;
        s.alarmed = true;
        break;
      }
      case 'trap': {
        const t = this.traps[ev.i]!;
        t.t = TRAP.time;
        t.cd = TRAP.time + TRAP.cooldown;
        t.by = ev.p;
        break;
      }
      case 'phase': {
        const was = this.phase;
        this.phase = { ...ev.ph };
        if (ev.ph.name === 'prep' && was.name !== 'prep') this.hero.onPrep(ev.ph.wave);
        else if (this.mode === 'endless' && ev.ph.wave > was.wave) this.hero.offerPerk();
        break;
      }
      case 'over':
        this.over = { win: ev.win };
        this.phase.name = 'over';
        break;
      case 'zonefix':
        this.zone.hp = this.zone.max;
        this.zone.up = true;
        break;
      case 'news':
        if (ev.id === 'zoneDown') this.zone.up = false;
        if (ev.id === 'zoneUp') this.zone.up = true;
        break;
      default:
        break;
    }
    this.onFx(ev);
  }

  /** authority จัดการคำขอจากผู้เล่น from */
  handle(rq: Rq, from: number): void {
    if (!this.authority) return;
    switch (rq.k) {
      case 'hits':
        for (let i = 0; i + 6 < rq.h.length; i += 7) {
          const z = this.zombies[rq.h[i]!];
          if (!z || !z.active || z.gen !== rq.h[i + 1]!) continue;
          this.damageZombie(z, rq.h[i + 2]!, from, rq.h[i + 3]! / 100, rq.h[i + 4]! / 100, rq.h[i + 5]! / 10, rq.h[i + 6]!);
        }
        break;
      case 'hitprop':
        this.damageProp(rq.i, rq.d, from);
        break;
      case 'boom':
        this.explode(rq.x, rq.z, rq.r, rq.d, from, rq.src);
        break;
      case 'take':
        if (this.pickups.has(rq.id)) this.emit({ k: 'take', id: rq.id, p: from });
        break;
      case 'trap':
        if (this.traps[rq.i] && this.traps[rq.i]!.cd <= 0) this.emit({ k: 'trap', i: rq.i, p: from });
        break;
      case 'zonefix':
        this.emit({ k: 'zonefix', p: from });
        break;
      case 'mission':
        this.director.missions.use(rq.i, rq.a, from);
        break;
      case 'skip':
        this.director.skip();
        break;
    }
  }

  /* ---------------- bullets ---------------- */

  private fireBullets(owner: number, w: WeaponId, x: number, z: number, a: number, seed: number, turret = 0): void {
    const d = WEAPONS[w];
    const r = new Rng(seed);
    const mine = owner === this.me;
    const spread = turret ? 0.05 : mine ? this.hero.spreadNow : d.spread;
    for (let i = 0; i < d.pellets; i++) {
      const b = this.bullets[this.bulletCursor]!;
      this.bulletCursor = (this.bulletCursor + 1) % BULLETS;
      const ang = a + (r.next() + r.next() - 1) * (d.pellets > 1 ? d.spread : spread);
      b.on = true;
      b.x = b.px = x;
      b.z = b.pz = z;
      b.dx = Math.sin(ang);
      b.dz = Math.cos(ang);
      b.v = d.speed * (d.pellets > 1 ? 0.85 + r.next() * 0.3 : 1);
      b.left = d.range;
      b.dmg = !mine ? 0 : turret || d.dmg * this.hero.dmgMul(w);
      b.pierce = d.pierce + (mine ? this.hero.perks.pierce : 0);
      b.burn = mine && (d.burn > 0 || this.rng.chance(this.hero.perks.fire * PERK.fire));
      b.knock = d.knock / (d.pellets > 1 ? 3 : 1);
      b.owner = owner;
      b.mine = mine;
      b.w = w;
      b.blast = d.blast;
      b.last = -1;
      b.n = i;
    }
  }

  private stepBullets(dt: number): void {
    for (const b of this.bullets) {
      if (!b.on) continue;
      const step = Math.min(b.v * dt, b.left);
      const ax = b.x;
      const az = b.z;
      let ex = ax + b.dx * step;
      let ez = az + b.dz * step;
      b.px = ax;
      b.pz = az;
      const wall = this.col.ray(ax, az, ex, ez, 0.05, true, this.rayHit);
      const wallT = wall.t;
      const wallC = wall.c;
      // ไล่ชนซอมบี้ตามลำดับใกล้ไปไกล
      for (let guard = 0; guard < 6 && b.on; guard++) {
        let bt = wallT;
        let bz: Zombie | null = null;
        this.hash.query(Math.min(ax, ex) - 1.4, Math.min(az, ez) - 1.4, Math.max(ax, ex) + 1.4, Math.max(az, ez) + 1.4, (i) => {
          const z = this.zombies[i]!;
          if (!z.active || z.ghost > 0 || i === b.last || z.state === ZS.rise) return;
          const t = segCircle(b.x, b.z, ex, ez, z.x, z.z, z.def.radius + 0.1);
          if (t >= 0) {
            const full = Math.hypot(b.x - ax + (ex - b.x) * t, b.z - az + (ez - b.z) * t) / (step || 1);
            if (full < bt) {
              bt = full;
              bz = z;
            }
          }
        });
        const hit = bz as Zombie | null;
        if (!hit) break;
        b.x = ax + b.dx * step * bt;
        b.z = az + b.dz * step * bt;
        b.last = hit.slot;
        if (b.blast > 0) {
          this.blast(b);
          break;
        }
        const crit = b.mine && this.rng.chance(this.hero.critChance);
        const dmg = crit ? b.dmg * (2.2 + this.hero.perks.skull * PERK.critMul) : b.dmg;
        this.onFx({ k: 'impact', x: b.x, z: b.z, dx: b.dx, dz: b.dz, on: 'flesh', dmg, crit, w: b.w, mine: b.mine, n: b.n });
        if (b.mine) {
          this.hitZombie(hit, dmg, b.dx, b.dz, b.knock, (crit ? KF.crit : 0) | (b.burn ? KF.burn : 0), 'bullet');
          if (this.hero.perks.chain && this.rng.chance(this.hero.perks.chain * PERK.chain)) this.chain(hit, dmg * PERK.chainDmg);
        }
        else hit.flash = 1;
        if (b.pierce > 0) {
          b.pierce--;
          b.dmg *= 0.75;
        } else b.on = false;
      }
      if (!b.on) continue;
      if (wallC) {
        b.x = ax + (ex - ax) * wallT;
        b.z = az + (ez - az) * wallT;
        if (b.blast > 0) {
          this.blast(b);
          continue;
        }
        this.onFx({ k: 'impact', x: b.x, z: b.z, dx: b.dx, dz: b.dz, on: wallC.prop >= 0 ? 'prop' : 'wall', dmg: 0, crit: false, w: b.w, mine: b.mine, n: b.n });
        if (b.mine && wallC.prop >= 0 && PROPS[this.map.props[wallC.prop]!.kind].hp > 0) {
          this.request({ k: 'hitprop', i: wallC.prop, d: Math.round(b.dmg) });
        }
        b.on = false;
        continue;
      }
      b.x = ex;
      b.z = ez;
      b.left -= step;
      if (b.left <= 0.01) {
        if (b.blast > 0) this.blast(b);
        b.on = false;
      }
      ex = ez = 0;
    }
  }

  /** สายฟ้ากระโดดจากตัวที่โดนยิงไปยังตัวใกล้ ๆ */
  private chain(from: Zombie, dmg: number): void {
    const near = this.zombies
      .filter((z) => z.active && z.ghost <= 0 && z !== from && z.state !== ZS.rise && Math.hypot(z.x - from.x, z.z - from.z) < PERK.chainR)
      .slice(0, PERK.chainN);
    let prev = from;
    for (const z of near) {
      this.onFx({ k: 'arc', x: prev.x, z: prev.z, tx: z.x, tz: z.z });
      this.hitZombie(z, dmg, 0, 0, 0, KF.shock, 'bullet');
      prev = z;
    }
  }

  private blast(b: Bullet): void {
    b.on = false;
    if (b.mine) this.request({ k: 'boom', x: b.x, z: b.z, r: b.blast, d: b.dmg, src: 'rocket' });
  }

  /* ---------------- zombies ---------------- */

  spawnZombie(kind: ZombieKind, x: number, z: number, elite = 0): Zombie | null {
    const s = this.zombies.find((q) => !q.active && q.ghost <= 0);
    if (!s) return null;
    const def = ZOMBIES[kind];
    const wave = this.phase.wave;
    const n = this.playerCount;
    s.gen = (s.gen + 1) & 255;
    s.active = true;
    s.kind = kind;
    s.def = def;
    s.x = s.nx = x;
    s.z = s.nz = z;
    s.a = s.na = this.rng.range(-3, 3);
    s.kx = s.kz = 0;
    s.maxHp = s.hp = Math.round(def.hp * (def.boss ? bossHpScale(wave, n) : hpScale(wave, n)) * this.diff.hp * ELITE.hp[elite]!);
    s.state = ZS.rise;
    s.t = def.boss ? 1.8 : 0.9;
    s.cd = this.rng.range(0, 1);
    s.cd2 = def.boss ? 4 : this.rng.range(0.8, 3); // บอสรอตั้งหลัก ตัวทั่วไปมีจังหวะพุ่งต่างกัน
    s.flash = 0;
    s.phase = this.rng.range(0, TAU);
    s.moving = 0;
    s.speed = def.speed * (kind === 'golden' || def.boss ? 1 : speedScale(wave) * this.diff.speed * ELITE.speed[elite]! * this.rng.range(0.82, 1.15));
    s.target = 0;
    s.think = this.rng.range(0, 0.3);
    s.los = false;
    s.atZone = false;
    s.seed = this.rng.next();
    s.ghost = 0;
    s.shock = 0;
    s.move = 0;
    s.burn = 0;
    s.burnBy = 0;
    s.elite = elite;
    s.stuck = 0;
    s.ax = x;
    s.az = z;
    s.still = 0;
    return s;
  }

  aliveCount(): number {
    let n = 0;
    for (const z of this.zombies) if (z.active) n++;
    return n;
  }
  get aliveCap(): number {
    return ALIVE_CAP;
  }

  /** ผู้เล่นเครื่องนี้โจมตีโดน: เห็นผลทันที แล้วรายงาน authority */
  hitZombie(z: Zombie, dmg: number, dx: number, dz: number, knock: number, flags: number, by: 'melee' | 'bullet'): void {
    const d = Math.max(1, Math.round(dmg));
    this.onFx({ k: 'zombieHit', slot: z.slot, x: z.x, z: z.z, by, dmg: d, crit: (flags & KF.crit) !== 0, dx, dz });
    if (this.authority) {
      this.damageZombie(z, d, this.me, dx, dz, knock, flags);
      return;
    }
    z.flash = 1;
    z.hp -= d;
    z.x += dx * knock * 0.02 * z.def.push;
    z.z += dz * knock * 0.02 * z.def.push;
    this.outHits.push(z.slot, z.gen, d, Math.round(dx * 100), Math.round(dz * 100), Math.round(knock * 10), flags);
    if (z.hp <= 0 && !z.def.boss && z.ghost <= 0) {
      // ทายผลล่วงหน้า: ล้มทันทีไม่ต้องรอเน็ต
      z.ghost = 1.2;
      this.onFx({ k: 'kill', s: z.slot, g: z.gen, z: z.kind, by: -1, x: z.x, y: z.z, a: z.a, dx: dx * knock, dz: dz * knock, f: flags });
    }
  }

  damageZombie(z: Zombie, dmg: number, by: number, dx: number, dz: number, knock: number, flags: number): void {
    if (!this.authority || !z.active) return;
    z.hp -= dmg;
    z.flash = 1;
    z.kx += dx * knock * z.def.push;
    z.kz += dz * knock * z.def.push;
    if (flags & KF.shock) z.shock = 0.3;
    if (flags & KF.burn && z.elite !== 3) {
      z.burn = BURN.time;
      z.burnBy = by;
    }
    if (z.hp <= 0) {
      this.killZombie(z, by, dx * knock, dz * knock, flags);
      return;
    }
    const heavy = dmg > z.maxHp * 0.34 || flags & KF.melee;
    if (heavy && !z.def.boss && z.kind !== 'brute' && z.elite !== 1 && z.state !== ZS.rise) {
      z.state = ZS.stagger;
      z.t = 0.28;
    }
  }

  private killZombie(z: Zombie, by: number, dx: number, dz: number, f: number): void {
    const r2 = (v: number): number => Math.round(v * 100) / 100;
    const { x, z: zz, kind, def } = z;
    this.emit({ k: 'kill', s: z.slot, g: z.gen, z: kind, by, x: r2(x), y: r2(zz), a: r2(z.a), dx: r2(dx), dz: r2(dz), f, ...(z.elite ? { e: z.elite } : {}) });
    if (z.elite === 3) this.fuses.push({ t: 0.2, fn: () => this.explode(x, zz, ELITE.blast.r, ELITE.blast.dmg, by, 'elite') });
    if (kind === 'bloater') this.fuses.push({ t: 0.16, fn: () => this.explode(x, zz, BLOATER_BLAST.r, BLOATER_BLAST.dmg, by, 'bloat') });
    if (def.boss) {
      this.dropAt('supply', x, zz, 300);
      for (let i = 0; i < 4; i++) this.dropAt(i % 2 ? 'ammo' : 'coins', x + this.rng.range(-2, 2), zz + this.rng.range(-2, 2), 60);
    } else if (kind === 'golden') {
      for (let i = 0; i < 6; i++) this.dropAt('coins', x + this.rng.range(-1.6, 1.6), zz + this.rng.range(-1.6, 1.6), 50);
    } else if (z.elite) {
      this.dropAt(weightedPick(DROP_TABLE, this.rng.next()), x + 0.6, zz, 60);
      this.dropAt('coins', x - 0.6, zz, 50 + this.phase.wave * 6);
    } else if (this.rng.chance(DROP_CHANCE * (kind === 'brute' ? 4 : 1))) {
      const k = weightedPick(DROP_TABLE, this.rng.next());
      this.dropAt(k, x, zz, k === 'coins' ? 25 + this.phase.wave * 3 : 0);
    }
  }

  private onKill(ev: Extract<Ev, { k: 'kill' }>): void {
    const z = this.zombies[ev.s]!;
    if (z.active && z.gen === ev.g) {
      z.active = false;
      z.ghost = 0;
    }
    const def = ZOMBIES[ev.z];
    const mul = (this.phase.bonusT > 0 ? 2 : 1) * (ev.e ? ELITE.coins : 1);
    this.hero.onKill(def, ev.by === this.me, mul, ev.f, ev.x, ev.y);
  }

  dropAt(kind: PickupKind, x: number, z: number, v: number): void {
    const pos = { x, z };
    this.col.resolve(pos, 0.45);
    this.emit({ k: 'drop', id: this.nextId++, kind, x: Math.round(pos.x * 100) / 100, z: Math.round(pos.z * 100) / 100, v });
  }

  /* ---------------- explosions & props ---------------- */

  explode(x: number, z: number, r: number, dmg: number, by: number, src: Extract<Ev, { k: 'boom' }>['src']): void {
    this.emit({ k: 'boom', x: Math.round(x * 100) / 100, z: Math.round(z * 100) / 100, r, d: Math.round(dmg), by, src });
    for (const q of this.zombies) {
      if (!q.active) continue;
      const dx = q.x - x;
      const dz = q.z - z;
      const d = Math.hypot(dx, dz) - q.def.radius;
      if (d > r) continue;
      const k = 1 - clamp(d / r, 0, 1) * 0.65;
      const l = Math.hypot(dx, dz) || 1;
      this.damageZombie(q, Math.round(dmg * k * (q.def.boss ? 0.6 : 1)), by, dx / l, dz / l, 13 * k, KF.boom);
    }
    this.map.props.forEach((p, i) => {
      const st = this.props[i]!;
      if (!st.alive || PROPS[p.kind].hp === 0) return;
      const d = Math.hypot(p.x - x, p.z - z);
      if (d > r + 0.8) return;
      // หน่วงเล็กน้อยให้ระเบิดต่อเนื่องเป็นทอด ๆ
      this.fuses.push({ t: 0.09 + d * 0.045, fn: () => this.damageProp(i, dmg * (1 - d / (r + 2)), by) });
    });
  }

  damageProp(i: number, dmg: number, by: number): void {
    const s = this.props[i];
    const sp = this.map.props[i];
    if (!this.authority || !s || !sp || !s.alive) return;
    const d = PROPS[sp.kind];
    if (d.hp === 0) return;
    s.hp -= dmg;
    if (s.hp > 0) {
      if (d.boom === 'car' && !s.alarmed) {
        this.emit({ k: 'alarm', i });
        this.lure = { x: sp.x, z: sp.z, t: CAR.alarm };
        this.lureFlow.blocked.set(this.flow.blocked);
        this.lureFlow.compute(this.around(sp.x, sp.z));
      }
      return;
    }
    this.emit({ k: 'prop', i, hp: 0 });
    if (d.boom === 'barrel') this.explode(sp.x, sp.z, BARREL.r, BARREL.dmg, by, 'barrel');
    else if (d.boom === 'car') this.explode(sp.x, sp.z, CAR.r, CAR.dmg, by, 'car');
    if (d.loot && this.rng.chance(0.75)) {
      const k = weightedPick(DROP_TABLE, this.rng.next());
      this.dropAt(k, sp.x, sp.z, k === 'coins' ? 40 : 0);
    }
  }

  /** ช่องว่างรอบสิ่งของ ใช้เป็นเป้าหมาย flow field (ตัวสิ่งของเองเดินทับไม่ได้) */
  private around(x: number, z: number): { x: number; z: number }[] {
    const out: { x: number; z: number }[] = [];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      const p = { x: x + Math.sin(a) * 3, z: z + Math.cos(a) * 3 };
      if (!this.flow.blocked[this.flow.idx(p.x, p.z)]) out.push(p);
    }
    return out;
  }

  private setProp(i: number, hp: number): void {
    const s = this.props[i]!;
    s.hp = hp;
    if (hp <= 0 && s.alive) {
      s.alive = false;
      s.alarm = 0;
      this.col.all[this.propCol[i]!]!.off = true;
      this.flow.rebuildBlocked(this.col);
    }
  }

  /* ---------------- step ---------------- */

  step(dt: number): void {
    if (this.paused) return;
    this.time += dt;
    for (let i = this.fuses.length - 1; i >= 0; i--) {
      const f = this.fuses[i]!;
      f.t -= dt;
      if (f.t <= 0) {
        this.fuses.splice(i, 1);
        f.fn();
      }
    }
    for (const p of this.players.values()) {
      p.shotT += dt;
      p.swingT += dt;
      p.hurtT += dt;
      p.dashT += dt;
      if (p.id !== this.me) {
        const k = damp(14, dt);
        p.nx += p.vx * dt;
        p.nz += p.vz * dt;
        p.x += (p.nx - p.x) * k;
        p.z += (p.nz - p.z) * k;
        p.aim = lerpAngle(p.aim, p.na, damp(18, dt));
      }
      p.phase += Math.hypot(p.vx, p.vz) * dt;
    }

    this.hash.clear();
    for (const z of this.zombies) if (z.active) this.hash.insert(z.slot, z.x, z.z);

    if (!this.over) this.hero.step(dt);
    if (this.authority) {
      this.flowT -= dt;
      if (this.flowT <= 0) {
        this.flowT = 0.22;
        this.updateFlow();
      }
      if (!this.over) this.director.step(dt);
      stepZombies(this, dt);
      this.stepZone(dt);
      this.stepTraps(dt);
      this.stepBurn(dt);
    } else {
      this.stepRemoteZombies(dt);
      this.phase.t = Math.max(0, this.phase.t - dt);
    }
    if (this.mission) this.mission.t = Math.max(0, this.mission.t - dt);
    this.stepTurrets(dt);
    this.phase.time += this.over ? 0 : dt;
    this.phase.bonusT = Math.max(0, this.phase.bonusT - dt);
    this.lure.t = Math.max(0, this.lure.t - dt);
    for (const t of this.traps) {
      t.t = Math.max(0, t.t - dt);
      t.cd = Math.max(0, t.cd - dt);
    }
    for (const s of this.props) if (s.alarm > 0) s.alarm = Math.max(0, s.alarm - dt);
    for (const z of this.zombies) {
      z.flash = Math.max(0, z.flash - dt * 7);
      z.shock = Math.max(0, z.shock - dt);
      if (z.ghost > 0) z.ghost = Math.max(0, z.ghost - dt);
    }
    this.stepBullets(dt);
    this.stepHazards(dt);
    for (const pk of this.pickups.values()) {
      pk.ttl -= dt;
      pk.asked = Math.max(0, pk.asked - dt);
      if (pk.ttl <= 0) this.pickups.delete(pk.id);
    }
  }

  private updateFlow(): void {
    const goals = [...this.players.values()].filter((p) => p.state === 'up');
    if (!goals.length) return;
    const s = this.map.safe;
    const inside = goals.some((g) => Math.abs(g.x - s.x) < s.hw + 0.5 && Math.abs(g.z - s.z) < s.hd + 0.5);
    // ไม่มีใครอยู่ในจุดปลอดภัย ซอมบี้ก็เดินอ้อมแนวกันชนไปเลย
    this.flow.compute(goals.flatMap((g) => this.openCells(g.x, g.z)), this.zone.up && !inside ? s : undefined);
  }

  /** ช่องกริดที่เดินได้ใกล้ตัวผู้เล่น (ผู้เล่นอาจยืนเบียดกำแพงจนช่องตัวเองถูกนับว่าตัน) */
  private openCells(x: number, z: number): { x: number; z: number }[] {
    if (!this.flow.blocked[this.flow.idx(x, z)]) return [{ x, z }];
    const out: { x: number; z: number }[] = [];
    for (const m of [1, 2, 3]) {
      for (let i = -m; i <= m; i++) {
        for (let j = -m; j <= m; j++) {
          const q = { x: Math.floor(x + i) + 0.5, z: Math.floor(z + j) + 0.5 };
          if (!this.flow.blocked[this.flow.idx(q.x, q.z)] && this.col.clear(x, z, q.x, q.z, 0.05, false)) out.push(q);
        }
      }
      if (out.length) return out;
    }
    return [{ x, z }];
  }

  private stepZone(dt: number): void {
    const z = this.zone;
    z.max = ZONE.hp + ZONE.hpPerWave * (this.phase.wave - 1);
    z.calm += dt;
    if (this.phase.name === 'prep' && z.hp < z.max) {
      z.hp = Math.min(z.max, z.hp + z.max * 0.25 * dt);
    } else if (z.calm > ZONE.repairDelay) z.hp = Math.min(z.max, z.hp + ZONE.repairRate * dt);
    if (!z.up && z.hp >= z.max * 0.5) this.emit({ k: 'news', id: 'zoneUp', x: this.map.safe.x, z: this.map.safe.z });
  }

  hitZone(dmg: number): void {
    const z = this.zone;
    if (!z.up) return;
    z.hp -= dmg;
    z.calm = 0;
    this.onFx({ k: 'zoneHit' });
    if (z.hp <= 0) {
      z.hp = 0;
      this.emit({ k: 'news', id: 'zoneDown', x: this.map.safe.x, z: this.map.safe.z });
    }
  }

  private trapTick = 0;
  private stepTraps(dt: number): void {
    this.trapTick -= dt;
    if (this.trapTick > 0) return;
    this.trapTick = 0.15;
    this.traps.forEach((t, i) => {
      if (t.t <= 0) return;
      const a = this.map.traps[i]!;
      for (const z of this.zombies) {
        if (!z.active || Math.abs(z.x - a.x) > a.hw || Math.abs(z.z - a.z) > a.hd) continue;
        this.damageZombie(z, Math.round(TRAP.dps * 0.15 * (z.def.boss ? 0.5 : 1)), t.by, 0, 0, 0, KF.shock);
      }
    });
  }

  private burnTick = 0;
  private stepBurn(dt: number): void {
    this.burnTick -= dt;
    const tick = this.burnTick <= 0;
    if (tick) this.burnTick = BURN.tick;
    for (const z of this.zombies) {
      if (!z.active || z.burn <= 0) continue;
      z.burn -= dt;
      if (tick) this.damageZombie(z, Math.ceil((z.def.boss ? BURN.boss : BURN.flat + z.maxHp * BURN.pct) * BURN.tick), z.burnBy, 0, 0, 0, 0);
    }
  }

  /** ป้อมปืนทุกเครื่องเห็นตรงกัน แต่เจ้าของเท่านั้นที่เล็งและยิง */
  private stepTurrets(dt: number): void {
    for (const t of this.turrets.values()) {
      t.shotT += dt;
      t.cool -= dt;
      if (t.owner !== this.me || this.over) continue;
      if (t.ammo <= 0) {
        this.emit({ k: 'tgone', p: this.me, id: t.id });
        continue;
      }
      let best = TURRET.range;
      let tz: Zombie | null = null;
      for (const z of this.zombies) {
        if (!z.active || z.ghost > 0 || z.state === ZS.rise || z.kind === 'golden') continue;
        const d = Math.hypot(z.x - t.x, z.z - t.z);
        if (d < best && this.col.clear(t.x, t.z, z.x, z.z, 0.05, true)) {
          best = d;
          tz = z;
        }
      }
      if (!tz) continue;
      const want = Math.atan2(tz.x - t.x, tz.z - t.z);
      t.a = lerpAngle(t.a, want, damp(TURRET.turn, dt));
      if (t.cool > 0 || Math.abs(wrapAngle(want - t.a)) > 0.12) continue;
      t.cool = 1 / TURRET.rate;
      this.emit({ k: 'tshot', p: this.me, id: t.id, a: Math.round(t.a * 1000) / 1000, s: this.rng.int(1, 60000), n: t.ammo - 1 });
    }
  }

  private auraT = 0;
  private stepHazards(dt: number): void {
    const me = this.self;
    // หัวโจกไฟลุก: เข้าใกล้แล้วร้อน
    this.auraT -= dt;
    if (this.auraT <= 0) {
      this.auraT = 0.5;
      for (const z of this.zombies) {
        if (z.active && z.elite === 3 && z.state !== ZS.rise && Math.hypot(me.x - z.x, me.z - z.z) < ELITE.auraR + z.def.radius) {
          this.hero.hurt(ELITE.auraDmg, 0, 0);
          break;
        }
      }
    }
    // น้ำพิษ/ลูกไฟกลางอากาศ
    this.spits = this.spits.filter((s) => {
      const ox = s.x;
      const oz = s.z;
      s.t += dt;
      const k = Math.min(1, s.t / s.dur);
      s.x = s.sx + (s.tx - s.sx) * k;
      s.z = s.sz + (s.tz - s.sz) * k;
      // ช่วงกลางทางลอยสูงข้ามของเตี้ยได้ แต่ตอนตกจะชนที่กำบัง
      const blocked = this.col.ray(ox, oz, s.x, s.z, 0.1, k < 0.65, this.rayHit).c !== null && k > 0.06;
      const body = me.state === 'up' && k > 0.25 && Math.hypot(me.x - s.x, me.z - s.z) < 0.55;
      if (k < 1 && !blocked && !body) return true;
      this.onFx({ k: 'splash', x: s.x, z: s.z, fire: s.fire });
      this.puddles.push({ x: s.x, z: s.z, r: 1.15, t: s.fire ? 2.2 : 3.4, fire: s.fire, tick: 0 });
      const d = Math.hypot(me.x - s.x, me.z - s.z);
      if (d < 1.25) this.hero.hurt(s.dmg, (me.x - s.x) / (d || 1), (me.z - s.z) / (d || 1));
      return false;
    });
    this.puddles = this.puddles.filter((p) => {
      p.t -= dt;
      p.tick -= dt;
      if (p.tick <= 0 && Math.hypot(me.x - p.x, me.z - p.z) < p.r) {
        p.tick = 0.5;
        this.hero.hurt(4, 0, 0);
      }
      return p.t > 0;
    });
    this.nades = this.nades.filter((n) => {
      n.t += dt;
      const k = Math.min(1, n.t / (n.dur * 0.72));
      n.x = n.sx + (n.tx - n.sx) * k;
      n.z = n.sz + (n.tz - n.sz) * k;
      if (n.t < n.dur) return true;
      if (n.owner === this.me) this.request({ k: 'boom', x: n.x, z: n.z, r: NADE.r, d: NADE.dmg * (1 + this.phase.wave * 0.06), src: 'nade' });
      return false;
    });
    this.teles = this.teles.filter((t) => {
      t.t += dt;
      if (t.t < t.dur) return true;
      this.onFx({ k: 'slam', x: t.x, z: t.z, r: t.r });
      const dx = me.x - t.x;
      const dz = me.z - t.z;
      let inside: boolean;
      if (t.shape === 0) inside = Math.hypot(dx, dz) < t.r + 0.25;
      else {
        const f = dx * Math.sin(t.a) + dz * Math.cos(t.a);
        const s = dx * Math.cos(t.a) - dz * Math.sin(t.a);
        inside = f > -0.5 && f < t.len && Math.abs(s) < t.r + 0.25;
      }
      if (inside) {
        const l = Math.hypot(dx, dz) || 1;
        this.hero.hurt(t.dmg, (dx / l) * 2.2, (dz / l) * 2.2);
      }
      return false;
    });
  }

  /* ---------------- snapshot (binary) ---------------- */

  /** หัว 6 ไบต์ + 12 ไบต์ต่อซอมบี้ */
  encodeSnapshot(): ArrayBuffer {
    const list = this.zombies.filter((z) => z.active);
    const v = new DataView(new ArrayBuffer(6 + list.length * 12));
    v.setUint8(0, 1);
    v.setUint8(1, list.length);
    v.setUint16(2, clamp(Math.round(this.zone.hp), 0, 65535));
    v.setUint16(4, clamp(Math.round(this.zone.max), 0, 65535));
    let o = 6;
    for (const z of list) {
      v.setUint8(o, z.slot);
      v.setUint8(o + 1, z.gen);
      v.setUint8(o + 2, KIND_INDEX[z.kind] | (z.state << 4));
      v.setUint8(o + 3, clamp(Math.ceil((z.hp / z.maxHp) * 255), 1, 255));
      v.setUint16(o + 4, clamp(z.maxHp, 1, 65535));
      v.setInt16(o + 6, Math.round(z.x * 400));
      v.setInt16(o + 8, Math.round(z.z * 400));
      v.setUint8(o + 10, Math.round(((wrapAngle(z.a) + Math.PI) / TAU) * 255));
      v.setUint8(o + 11, (z.shock > 0 ? 1 : 0) | (z.burn > 0 ? 2 : 0) | (z.elite << 2));
      o += 12;
    }
    return v.buffer as ArrayBuffer;
  }

  applySnapshot(buf: ArrayBuffer): void {
    if (this.authority) return;
    const v = new DataView(buf);
    if (v.byteLength < 6 || v.getUint8(0) !== 1) return;
    const n = v.getUint8(1);
    if (v.byteLength < 6 + n * 12) return;
    const hp = v.getUint16(2);
    if (hp < this.zone.hp - 1 && this.zone.up) this.onFx({ k: 'zoneHit' });
    this.zone.hp = hp;
    this.zone.max = v.getUint16(4);
    const seen = new Set<number>();
    for (let i = 0, o = 6; i < n; i++, o += 12) {
      const slot = v.getUint8(o);
      const z = this.zombies[slot];
      const ks = v.getUint8(o + 2);
      const kind = ZOMBIE_KINDS[ks & 15];
      if (!z || !kind) continue;
      seen.add(slot);
      const gen = v.getUint8(o + 1);
      const state = (ks >> 4) as Zombie['state'];
      const x = v.getInt16(o + 6) / 400;
      const zz = v.getInt16(o + 8) / 400;
      const a = (v.getUint8(o + 10) / 255) * TAU - Math.PI;
      if (!z.active || z.gen !== gen) {
        Object.assign(z, {
          active: true, gen, kind, def: ZOMBIES[kind], x, z: zz, a, flash: 0, ghost: 0, moving: 0, kx: 0, kz: 0,
          seed: ((slot * 37 + gen * 91) % 101) / 101, phase: slot, t: state === ZS.rise ? (ZOMBIES[kind].boss ? 1.8 : 0.9) : 0.3,
          state, speed: ZOMBIES[kind].speed, cd: 1, cd2: 4, think: 0, target: 0,
        });
      }
      if (z.state !== state) {
        z.state = state;
        z.t = state === ZS.windup ? z.def.windup : state === ZS.rise ? 0.9 : 0.4;
        if (state === ZS.windup) this.onFx({ k: 'attack', slot });
      }
      z.maxHp = v.getUint16(o + 4);
      z.hp = (v.getUint8(o + 3) / 255) * z.maxHp;
      z.nx = x;
      z.nz = zz;
      z.na = a;
      const fx = v.getUint8(o + 11);
      if (fx & 1) z.shock = 0.2;
      z.burn = fx & 2 ? 0.3 : 0;
      z.elite = (fx >> 2) & 3;
    }
    for (const z of this.zombies) if (z.active && !seen.has(z.slot)) z.active = false;
  }

  private stepRemoteZombies(dt: number): void {
    const k = damp(11, dt);
    for (const z of this.zombies) {
      if (!z.active) continue;
      const ox = z.x;
      const oz = z.z;
      if (Math.hypot(z.nx - z.x, z.nz - z.z) > 6) {
        z.x = z.nx;
        z.z = z.nz;
      }
      z.x += (z.nx - z.x) * k;
      z.z += (z.nz - z.z) * k;
      z.a = lerpAngle(z.a, z.na, k);
      z.t = Math.max(0, z.t - dt);
      const v = Math.hypot(z.x - ox, z.z - oz) / dt;
      z.moving += (v - z.moving) * damp(8, dt);
      z.phase += z.moving * dt;
    }
  }

  /* ---------------- co-op state ---------------- */

  encodePlayer(): (number | string)[] {
    const p = this.self;
    const r = (v: number): number => Math.round(v * 100) / 100;
    const st = p.state === 'up' ? 0 : p.state === 'down' ? 1 : 2;
    return [
      r(p.x), r(p.z), r(p.vx), r(p.vz), r(p.aim), WEAPON_IDS.indexOf(p.weapon), Math.ceil(p.hp), p.maxHp, Math.ceil(p.armor), st,
      (p.adren ? 1 : 0) | (p.reloading ? 2 : 0) | (p.selfRev ? 4 : 0) | (p.carry ? 8 : 0), Math.round(p.coins), Math.round(p.score), p.kills, p.downs,
    ];
  }

  applyPlayer(id: number, name: string, d: number[]): void {
    if (id === this.me || d.length < 15 || d.some((v) => typeof v !== 'number' || !Number.isFinite(v))) return;
    let p = this.players.get(id);
    const fresh = !p;
    if (!p) this.players.set(id, (p = makePlayer(id, name)));
    p.name = name;
    p.nx = d[0]!;
    p.nz = d[1]!;
    if (fresh || Math.hypot(p.x - p.nx, p.z - p.nz) > 5) {
      p.x = p.nx;
      p.z = p.nz;
    }
    p.vx = d[2]!;
    p.vz = d[3]!;
    p.na = d[4]!;
    p.weapon = WEAPON_IDS[d[5]!] ?? 'm1911';
    p.hp = d[6]!;
    p.maxHp = d[7]!;
    p.armor = d[8]!;
    p.state = d[9] === 0 ? 'up' : d[9] === 1 ? 'down' : 'dead';
    p.adren = (d[10]! & 1) !== 0;
    p.reloading = (d[10]! & 2) !== 0;
    p.selfRev = (d[10]! & 4) !== 0;
    p.carry = (d[10]! & 8) !== 0;
    p.coins = d[11]!;
    p.score = d[12]!;
    p.kills = d[13]!;
    p.downs = d[14]!;
  }

  removePlayer(id: number): void {
    if (id === this.me) return;
    this.players.delete(id);
    for (const t of this.turrets.values()) if (t.owner === id) this.turrets.delete(t.id);
  }

  /** เปลี่ยนหมายเลขตัวเองหลังต่อเน็ตใหม่ */
  rebind(id: number): void {
    if (id === this.me) return;
    const p = this.self;
    for (const t of this.turrets.values()) if (t.owner === this.me) t.owner = id;
    this.players.delete(this.me);
    p.id = id;
    this.me = id;
    this.players.set(id, p);
  }

  encodeFull(): FullState {
    return {
      ...this.info, mission: this.mission, turrets: [...this.turrets.values()], ph: this.phase, zone: this.zone.up ? 1 : 0, nextId: this.nextId,
      dead: this.props.flatMap((s, i) => (s.alive ? [] : [i])),
      drops: [...this.pickups.values()].map((p) => ({ id: p.id, kind: p.kind, x: p.x, z: p.z, v: p.val, ttl: p.ttl })),
    };
  }

  applyFull(f: FullState, newcomer: boolean): void {
    this.phase = { ...f.ph };
    this.zone.up = f.zone === 1;
    this.nextId = f.nextId;
    for (const i of f.dead) if (this.props[i]) this.setProp(i, 0);
    this.pickups.clear();
    for (const d of f.drops) this.pickups.set(d.id, { id: d.id, kind: d.kind, x: d.x, z: d.z, val: d.v, ttl: d.ttl, asked: 0 });
    this.mission = f.mission;
    for (const t of f.turrets) if (t.owner !== this.me) this.turrets.set(t.id, { ...t });
    if (newcomer) this.hero.lateJoin(f.ph.wave);
  }

  /** รับช่วงเป็นผู้คำนวณซอมบี้ต่อจากเจ้าของห้องเดิม */
  promote(): void {
    if (this.authority) return;
    this.authority = true;
    for (const z of this.zombies) {
      z.ghost = 0;
      z.cd = Math.max(z.cd, 0.3);
      z.speed = z.def.speed;
      if (z.state === ZS.charge || z.state === ZS.cast) z.state = ZS.chase;
    }
    this.nextId += 50;
    this.outRq = [];
    this.outHits = [];
    this.director.resume();
  }
  demote(): void {
    this.authority = false;
    for (const z of this.zombies) {
      z.nx = z.x;
      z.nz = z.z;
      z.na = z.a;
    }
  }

  /** กันซอมบี้ออกจากจุดปลอดภัย */
  pushFromZone(pos: { x: number; z: number }, r: number): boolean {
    if (!this.zone.up) return false;
    const s = this.map.safe;
    return pushOut(pos, r, { x: s.x, z: s.z, r: 0, hw: s.hw, hd: s.hd });
  }
  inZone(x: number, z: number): boolean {
    const s = this.map.safe;
    return Math.abs(x - s.x) < s.hw && Math.abs(z - s.z) < s.hd;
  }
  nearZone(x: number, z: number, m: number): boolean {
    const s = this.map.safe;
    return Math.abs(x - s.x) < s.hw + m && Math.abs(z - s.z) < s.hd + m;
  }
  comboMul(n: number): number {
    return 1 + Math.min(COMBO.maxBonus, Math.floor(n / COMBO.step) * COMBO.perStep);
  }
  biteDamage(z: Zombie): number {
    return Math.round(z.def.dmg * (z.def.boss ? 1 : dmgScale(this.phase.wave)) * this.diff.dmg * ELITE.dmg[z.elite]!);
  }
}
