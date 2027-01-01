import { WEAPONS } from '../config/weapons.ts';
import { ZS, type Fx } from '../sim/types.ts';
import type { World } from '../sim/world.ts';
import type { AudioEngine } from './engine.ts';
import type { Music } from './music.ts';

/** จับคู่เหตุการณ์ในเกมกับเสียง */
export class GameSounds {
  private readonly a: AudioEngine;
  private readonly w: World;
  private groan = 1;
  private step = 0;
  private beat = 0;
  private alarmT = 0;
  private zapT = 0;
  private birds = 4;
  private missionId = 0;
  private fireT = 0;

  constructor(a: AudioEngine, w: World) {
    this.a = a;
    this.w = w;
    a.ambience(w.map.night ? 'night' : 'day');
  }

  fx(f: Fx): void {
    const a = this.a;
    const w = this.w;
    const mine = 'p' in f && f.p === w.me;
    const pos = (p: number): { x: number; z: number } => {
      const q = w.players.get(p);
      return { x: q?.x ?? 0, z: q?.z ?? 0 };
    };
    switch (f.k) {
      case 'shot':
        a.play(`shot_${f.w}`, { x: f.x, z: f.z, vol: f.w === 'flame' ? 0.4 : mine ? 0.95 : 0.5, echo: f.w === 'flame' ? 0 : WEAPONS[f.w].shake > 0.25 ? 0.6 : 0.3, gap: f.w === 'flame' ? 0.09 : 0 });
        if (f.w === 'flame') break;
        if (mine && (f.w === 'spas' || f.w === 'awm')) setTimeout(() => a.play('pump', { vol: 0.5 }), 230);
        if (mine && Math.random() < 0.6) setTimeout(() => a.play('shell', { vol: 0.13, jitter: 0.15 }), 380);
        break;
      case 'impact':
        if (f.n > 2) break;
        a.play(f.on === 'flesh' ? 'hit_flesh' : f.on === 'prop' ? 'hit_metal' : 'hit_wall', { x: f.x, z: f.z, vol: f.on === 'flesh' ? 0.5 : 0.32, gap: 0.03, rate: f.crit ? 0.8 : 1 });
        break;
      case 'zombieHit':
        if (f.by === 'melee') a.play('hit_melee', { x: f.x, z: f.z, vol: 0.9, gap: 0.04 });
        break;
      case 'swing':
        a.play('swing', { ...pos(f.p), vol: 0.6, rate: f.w === 'axe' ? 0.7 : f.w === 'bat' ? 0.75 : f.w === 'eto' ? 0.85 : 1.1 });
        break;
      case 'kill':
        a.play(f.z === 'runner' ? 'runner' : 'zombie_die', { x: f.x, z: f.y, vol: 0.5, gap: 0.05, rate: f.z === 'brute' ? 0.62 : 1 });
        if (w.zombies[f.s]?.def.boss) a.play(f.z === 'krasue' ? 'krasue' : 'boss_roar', { vol: 0.9, rate: 0.8, echo: 0.6 });
        break;
      case 'attack': {
        const z = w.zombies[f.slot]!;
        a.play(z.def.boss ? 'boss_roar' : 'zombie_attack', { x: z.x, z: z.z, vol: 0.5, gap: 0.09, rate: z.kind === 'brute' ? 0.65 : z.def.boss ? 1.3 : 1 });
        break;
      }
      case 'boom':
        a.play(f.src === 'bloat' ? 'boom_acid' : 'explosion', { x: f.x, z: f.z, vol: 1, echo: 0.5, rate: f.src === 'perk' ? 1.5 : f.src === 'nade' ? 1.15 : f.src === 'rocket' ? 1.05 : 0.9 });
        break;
      case 'spit':
        a.play('spit', { x: f.x, z: f.z, vol: 0.55, gap: 0.05 });
        break;
      case 'splash':
        a.play('splash', { x: f.x, z: f.z, vol: 0.5, gap: 0.05 });
        break;
      case 'tele':
        a.play('tele', { x: f.x, z: f.z, vol: 0.5, gap: 0.1 });
        break;
      case 'slam':
        a.play('slam', { x: f.x, z: f.z, vol: 0.95, echo: 0.4, gap: 0.05 });
        break;
      case 'nade':
        a.play('throw', { ...pos(f.p), vol: 0.6 });
        break;
      case 'reload':
        if (mine) a.play(WEAPONS[f.w].shellReload ? 'shell_in' : 'reload_out', { vol: 0.55 });
        break;
      case 'reloaded':
        if (!WEAPONS[f.w].shellReload) a.play('reload_in', { vol: 0.6 });
        break;
      case 'dry':
        a.play('dry', { vol: 0.6 });
        break;
      case 'switch':
        a.play('reload_out', { vol: 0.35, rate: 1.3 });
        break;
      case 'hurt':
        a.play('hurt', { vol: 0.75, gap: 0.12 });
        break;
      case 'down':
        a.play('down', { ...pos(f.p), vol: 0.9 });
        break;
      case 'revive':
      case 'back':
        a.play('revive', { ...pos(f.p), vol: 0.8 });
        break;
      case 'got':
        a.play(f.kind === 'coins' ? 'coin' : f.kind === 'supply' ? 'buy' : 'pickup', { vol: 0.6 });
        break;
      case 'earn':
        a.play('coin', { vol: 0.09, gap: 0.09, rate: 1.1 });
        break;
      case 'bought':
        a.play('buy', { vol: 0.6 });
        break;
      case 'denied':
        a.play('denied', { vol: 0.5, gap: 0.2 });
        break;
      case 'drink':
        a.play('drink', { vol: 0.7 });
        break;
      case 'combo':
        a.play('combo', { vol: 0.35, rate: Math.min(1.7, 1 + f.n * 0.014), jitter: 0 });
        break;
      case 'adrenReady':
        a.play('adren_ready', { vol: 0.4, jitter: 0 });
        break;
      case 'adren':
        a.play('adren_on', { ...pos(f.p), vol: 0.9 });
        break;
      case 'alarm': {
        this.alarmT = 0;
        break;
      }
      case 'trap':
        a.play('zap', { x: w.map.traps[f.i]!.x, z: w.map.traps[f.i]!.z, vol: 1 });
        break;
      case 'zoneHit':
        a.play('barrier_hit', { x: w.map.safe.x, z: w.map.safe.z, vol: 0.55, gap: 0.12 });
        break;
      case 'dash':
        a.play('dash', { ...pos(f.p), vol: mine ? 0.6 : 0.35 });
        break;
      case 'tshot': {
        const t = w.turrets.get(f.id);
        if (t) a.play('shot_uzi', { x: t.x, z: t.z, vol: 0.4, rate: 0.85, echo: 0.15 });
        break;
      }
      case 'turret':
        a.play('reload_in', { x: f.x, z: f.z, vol: 0.8, rate: 0.7 });
        break;
      case 'tgone':
        a.play('denied', { ...pos(f.p), vol: 0.4 });
        break;
      case 'perkOffer':
        a.play('perk', { vol: 0.4, jitter: 0 });
        break;
      case 'perk':
        a.play('buy', { vol: 0.7, rate: 0.9 });
        break;
      case 'arc':
        a.play('zap', { x: f.x, z: f.z, vol: 0.3, rate: 1.5, gap: 0.08 });
        break;
      case 'mstep':
        a.play(f.done ? 'combo' : 'pickup', { x: f.x, z: f.z, vol: 0.7 });
        break;
      case 'mdone':
        a.play(f.ok ? 'wave_clear' : 'lose', { vol: 0.6, jitter: 0, rate: f.ok ? 1.15 : 1.4 });
        break;
      case 'mission':
        if (f.m && f.m.id !== this.missionId) {
          this.missionId = f.m.id;
          a.play('mission', { vol: 0.55, jitter: 0 });
        }
        break;
      case 'ping':
        a.play('ping', { vol: 0.5, jitter: 0 });
        break;
      case 'news':
        if (f.id === 'siren') a.play('siren', { vol: 0.75, echo: 0.5, jitter: 0 });
        else if (f.id === 'supply') a.play('supply', { vol: 0.7 });
        else if (f.id === 'golden') a.play('golden', { vol: 0.6 });
        else if (f.id === 'boss') a.play(f.z2 === 'krasue' ? 'krasue' : 'boss_roar', { vol: 1, echo: 0.7, rate: 0.85 });
        else if (f.id === 'zoneDown') a.play('barrier_down', { vol: 0.8 });
        else if (f.id === 'zoneUp') a.play('barrier_up', { vol: 0.5 });
        break;
      case 'over':
        a.play(f.win ? 'win' : 'lose', { vol: 0.9, jitter: 0, echo: 0.4 });
        break;
      default:
        break;
    }
  }

  waveStart(): void {
    this.a.play('wave_start', { vol: 0.85, echo: 0.5, jitter: 0 });
  }
  waveClear(): void {
    this.a.play('wave_clear', { vol: 0.55, echo: 0.3, jitter: 0 });
  }

  /** เสียงต่อเนื่อง: ครางของฝูง ฝีเท้า หัวใจเต้น สัญญาณกันขโมย และระดับดนตรี */
  update(dt: number, music: Music): void {
    const { a, w } = this;
    const me = w.self;
    a.listener.x = me.x;
    a.listener.z = me.z;
    const alive = w.zombies.filter((z) => z.active && z.state !== ZS.rise);
    this.groan -= dt;
    if (this.groan <= 0 && alive.length) {
      this.groan = (0.35 + Math.random() * 1.1) * (alive.length > 20 ? 0.6 : 1);
      const z = alive[Math.floor(Math.random() * alive.length)]!;
      const n = z.kind === 'krasue' ? 'krasue' : z.kind === 'runner' ? 'runner' : ['zombie_a', 'zombie_b', 'zombie_c'][Math.floor(Math.random() * 3)]!;
      a.play(n, { x: z.x, z: z.z, vol: 0.42, rate: z.def.boss ? 0.6 : z.kind === 'brute' ? 0.7 : 1, jitter: 0.16 });
    }
    if (me.state === 'up') {
      this.step += Math.hypot(me.vx, me.vz) * dt;
      if (this.step > 1.65) {
        this.step = 0;
        a.play('footstep', { vol: 0.3, jitter: 0.2 });
      }
    }
    const hp = me.hp / me.maxHp;
    if (hp < 0.35 && me.state !== 'dead' && !w.over) {
      this.beat -= dt;
      if (this.beat <= 0) {
        this.beat = 0.55 + hp;
        a.play('heartbeat', { vol: 0.8, jitter: 0 });
      }
    }
    this.alarmT -= dt;
    this.zapT -= dt;
    this.fireT -= dt;
    if (this.fireT <= 0) {
      this.fireT = 0.24;
      const b = alive.find((z) => z.burn > 0 || z.elite === 3);
      if (b) a.play('shot_flame', { x: b.x, z: b.z, vol: 0.22, rate: 0.8 });
    }
    if (this.alarmT <= 0) {
      this.alarmT = 1.1;
      w.props.forEach((s, i) => {
        if (s.alarm > 0) a.play('alarm', { x: w.map.props[i]!.x, z: w.map.props[i]!.z, vol: 0.55, jitter: 0 });
      });
    }
    if (this.zapT <= 0) {
      this.zapT = 0.5;
      w.traps.forEach((t, i) => {
        if (t.t > 0) a.play('zap', { x: w.map.traps[i]!.x, z: w.map.traps[i]!.z, vol: 0.45 });
      });
    }
    if (!w.map.night) {
      this.birds -= dt;
      if (this.birds <= 0) {
        this.birds = 5 + Math.random() * 9;
        const r = 1.6 + Math.random() * 0.5;
        for (let i = 0; i < 3; i++) setTimeout(() => a.play('golden', { vol: 0.03, rate: r + i * 0.1 }), i * 130);
      }
    }
    const boss = alive.some((z) => z.def.boss);
    music.target = w.over ? 0 : boss ? 3 : w.phase.name === 'prep' ? 0 : alive.length > 16 || w.phase.bonusT > 0 || me.adren ? 2 : 1;
    music.tick();
  }

  dispose(): void {
    this.a.ambience(null);
  }
}
