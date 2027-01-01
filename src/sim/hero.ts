import {
  ADREN, BARREL, CAR, COMBO, NADE, PLAYER, SUPPLIES, TRAP, UPGRADES, VENDING, ENDLESS_RESPAWN, upgradePrice,
  type PickupKind, type SupplyId, type UpgradeId,
} from '../config/balance.ts';
import { DASH, ELITE, MISSION, PERK, PERKS, PERK_IDS, TURRET, type PerkId } from '../config/extras.ts';
import { GUN_TRACKS, SLOTS, WEAPONS, gunTrackPrice, type GunTrack, type Slot, type WeaponId } from '../config/weapons.ts';
import { BLOATER_BLAST, type ZombieDef } from '../config/zombies.ts';
import { clamp, damp, lerpAngle, wrapAngle } from '../core/math.ts';
import { KF, ZS, type BoomSrc, type Player } from './types.ts';
import type { World } from './world.ts';

/** คำสั่งหนึ่งเฟรม ไม่ว่าจะมาจากคีย์บอร์ด เมาส์ หรือจอสัมผัส */
export interface Command {
  mx: number;
  mz: number;
  aim: number;
  /** ระยะถึงจุดเล็ง ใช้โยนระเบิด */
  reach: number;
  /** auto = เล็งให้เอง (มือถือ), soft = ช่วยดูดเป้าเล็กน้อย */
  assist: 'none' | 'soft' | 'auto';
  fire: boolean;
  melee: boolean;
  reload: boolean;
  nade: boolean;
  adren: boolean;
  interact: boolean;
  dash: boolean;
  turret: boolean;
  /** เลือกการ์ดพลังใบที่ 0-2 */
  perk: number;
  slot: Slot | null;
  cycle: number;
}
export const idleCommand = (): Command => ({
  mx: 0, mz: 0, aim: 0, reach: 6, assist: 'none', fire: false, melee: false, reload: false, nade: false,
  adren: false, interact: false, dash: false, turret: false, perk: -1, slot: null, cycle: 0,
});

export interface Gun { id: WeaponId; mag: number; reserve: number; up: Record<GunTrack, number> }

export type Prompt =
  | { kind: 'shop' }
  | { kind: 'revive'; name: string; k: number }
  | { kind: 'supply'; k: number }
  | { kind: 'gen'; k: number }
  | { kind: 'grab'; k: number }
  | { kind: 'carry' }
  | { kind: 'trap'; price: number; ready: boolean; cd: number }
  | { kind: 'vending'; price: number; ready: boolean; cd: number };

const newGun = (id: WeaponId): Gun => ({ id, mag: WEAPONS[id].mag, reserve: WEAPONS[id].reserve, up: { dmg: 0, mag: 0, rel: 0 } });

/** ตัวละครของเครื่องนี้: เดิน ยิง ฟัน รีโหลด ซื้อของ บาดเจ็บ ชุบเพื่อน */
export class Hero {
  readonly w: World;
  readonly p: Player;
  cmd: Command = idleCommand();

  readonly guns = new Map<WeaponId, Gun>();
  readonly equip: Record<Slot, WeaponId> = { primary: 'mp5', secondary: 'm1911', melee: 'knife' };
  slot: Slot = 'primary';
  readonly ups: Record<UpgradeId, number> = { hp: 0, speed: 0, armor: 0, adren: 0, luck: 0 };
  /** การ์ดพลังที่สะสมไว้ และใบที่รอเลือก */
  readonly perks = Object.fromEntries(PERK_IDS.map((k) => [k, 0])) as Record<PerkId, number>;
  offer: PerkId[] | null = null;
  private owed = 0;
  /** ป้อมปืนในกระเป๋า */
  turrets = 0;
  private turretSeq = 1;
  dashCd = 0;
  private dashT = 0;
  private dashX = 0;
  private dashZ = 0;
  private readonly rammed = new Set<number>();
  nades = PLAYER.nadeStart;
  charm = 0;

  adren = 0;
  adrenT = 0;
  combo = 0;
  comboT = 0;
  bestCombo = 0;
  bloom = 0;
  reloadT = 0;
  reloadDur = 1;
  bleed = 0;
  respawnT = 0;
  /** ความคืบหน้าการกดค้าง 0..1 */
  hold = 0;
  prompt: Prompt | null = null;
  reviver = 0;
  lastHurt = 99;
  vendCd = new Map<number, number>();
  readonly stats = { shots: 0, hits: 0, dmg: 0, revives: 0 };

  private cool = 0;
  private meleeCool = 0;
  private nadeCool = 0;
  private iframe = 0;
  private kx = 0;
  private kz = 0;
  private triggerHeld = false;
  private meleeHit: { t: number; id: WeaponId; a: number } | null = null;
  private seed = 1;

  constructor(w: World, p: Player) {
    this.w = w;
    this.p = p;
    for (const id of ['mp5', 'm1911', 'knife'] as WeaponId[]) this.guns.set(id, newGun(id));
    this.guns.get('mp5')!.reserve = 120;
    p.coins = PLAYER.startCoins;
    p.weapon = 'mp5';
  }

  get gun(): Gun {
    return this.guns.get(this.equip[this.slot])!;
  }
  magMax(g: Gun): number {
    return Math.round(WEAPONS[g.id].mag * (1 + g.up.mag * GUN_TRACKS.mag.step));
  }
  reserveMax(g: Gun): number {
    return Math.round(WEAPONS[g.id].reserve * (1 + g.up.mag * 0.15));
  }
  dmgMul(id: WeaponId): number {
    const rage = this.p.hp < this.p.maxHp * 0.5 ? this.perks.rage * PERK.rage : 0;
    return (1 + (this.guns.get(id)?.up.dmg ?? 0) * GUN_TRACKS.dmg.step) * (1 + rage);
  }
  get critChance(): number {
    return 0.06 + this.ups.luck * 0.04 + this.perks.skull * PERK.crit;
  }
  get turretDmg(): number {
    return TURRET.dmg * (1 + this.w.phase.wave * TURRET.perWave) * (1 + this.perks.tower * PERK.towerDmg);
  }
  private get fireRate(): number {
    return (this.adrenT > 0 ? ADREN.fire : 1) * (1 + this.perks.hands * PERK.rate);
  }
  get spreadNow(): number {
    const moving = Math.hypot(this.p.vx, this.p.vz) > 1 ? 1.25 : 1;
    return WEAPONS[this.gun.id].spread * moving + this.bloom;
  }
  get speed(): number {
    return PLAYER.speed * (1 + this.ups.speed * 0.06) * (this.adrenT > 0 ? ADREN.speed : 1) * (this.p.carry ? MISSION.carrySlow : 1);
  }

  /* ---------------- step ---------------- */

  step(dt: number): void {
    const { p, w, cmd } = this;
    this.cool -= dt;
    this.meleeCool -= dt;
    this.nadeCool -= dt;
    this.iframe -= dt;
    this.lastHurt += dt;
    this.bloom = Math.max(0, this.bloom - dt * 0.35);
    if (this.comboT > 0) {
      this.comboT -= dt;
      if (this.comboT <= 0) this.combo = 0;
    }
    if (this.adrenT > 0) {
      this.adrenT -= dt;
      this.adren = clamp((this.adrenT / ADREN.time) * ADREN.need, 0, ADREN.need);
      if (this.adrenT <= 0) this.adren = 0;
    }
    p.adren = this.adrenT > 0;
    if (cmd.perk >= 0) this.takePerk(cmd.perk);
    if (this.dashCd > 0) {
      this.dashCd -= dt;
      if (this.dashCd <= 0) w.onFx({ k: 'dashReady' });
    }
    for (const [k, v] of this.vendCd) this.vendCd.set(k, Math.max(0, v - dt));

    // แรงกระแทก
    p.x += this.kx * dt;
    p.z += this.kz * dt;
    const f = damp(8, dt);
    this.kx -= this.kx * f;
    this.kz -= this.kz * f;

    if (p.state === 'dead') {
      p.vx = p.vz = 0;
      if (w.mode === 'endless' && this.someoneUp()) {
        this.respawnT -= dt;
        if (this.respawnT <= 0) this.respawn();
      }
      this.prompt = null;
      return;
    }
    if (p.state === 'down') {
      this.stepDown(dt);
      return;
    }

    const cap = p.maxHp * (0.5 + this.perks.tough * 0.25);
    if (this.lastHurt > PLAYER.regenDelay / (1 + this.perks.tough * 0.6) && p.hp < cap) p.hp = Math.min(cap, p.hp + PLAYER.regenRate * (1 + this.perks.tough * 0.75) * dt);
    if (cmd.turret) this.placeTurret();

    // เดิน
    let mx = cmd.mx;
    let mz = cmd.mz;
    const ml = Math.hypot(mx, mz);
    if (ml > 1) {
      mx /= ml;
      mz /= ml;
    }
    if (cmd.dash) this.dash(mx, mz);
    if (this.dashT > 0) {
      this.dashStep(dt);
      this.aimStep(dt);
      this.weaponStep(dt);
      return;
    }
    const sp = this.speed * (this.hold > 0 ? 0 : 1);
    const k = damp(14, dt);
    p.vx += (mx * sp - p.vx) * k;
    p.vz += (mz * sp - p.vz) * k;
    p.x += p.vx * dt;
    p.z += p.vz * dt;
    this.pushByZombies();
    w.col.resolve(p, PLAYER.radius);

    this.aimStep(dt);
    this.weaponStep(dt);
    this.interactStep(dt);
    this.pickupStep();
  }

  /** พุ่งหลบไปทางที่เดิน (ยืนนิ่ง = ถอยหลัง) ระหว่างพุ่งไม่โดนทำร้าย */
  private dash(mx: number, mz: number): void {
    const { p, w } = this;
    if (this.dashCd > 0 || this.dashT > 0) return;
    const l = Math.hypot(mx, mz);
    this.dashX = l > 0.15 ? mx / l : -Math.sin(p.aim);
    this.dashZ = l > 0.15 ? mz / l : -Math.cos(p.aim);
    this.dashT = DASH.time;
    this.dashCd = DASH.cooldown * (1 - this.perks.ram * PERK.ramCd);
    this.iframe = Math.max(this.iframe, DASH.iframe);
    this.hold = 0;
    this.rammed.clear();
    w.emit({ k: 'dash', p: p.id, a: Math.round(Math.atan2(this.dashX, this.dashZ) * 100) / 100 });
  }
  private dashStep(dt: number): void {
    const { p, w } = this;
    const t = Math.min(dt, this.dashT);
    this.dashT -= dt;
    // ซอยก้าว ไม่ให้ทะลุแบริเออร์บาง ๆ
    for (let i = 0; i < 4; i++) {
      p.x += (this.dashX * DASH.speed * t) / 4;
      p.z += (this.dashZ * DASH.speed * t) / 4;
      w.col.resolve(p, PLAYER.radius);
    }
    p.vx = this.dashX * this.speed;
    p.vz = this.dashZ * this.speed;
    if (!this.perks.ram) return;
    for (const z of w.zombies) {
      if (!z.active || z.ghost > 0 || z.state === ZS.rise || this.rammed.has(z.slot)) continue;
      const dx = z.x - p.x;
      const dz = z.z - p.z;
      const d = Math.hypot(dx, dz);
      if (d > DASH.ramR + z.def.radius) continue;
      this.rammed.add(z.slot);
      w.hitZombie(z, DASH.ramDmg * this.perks.ram * (1 + w.phase.wave * 0.08), dx / (d || 1), dz / (d || 1), 14, KF.melee, 'melee');
    }
  }

  private placeTurret(): void {
    const { p, w } = this;
    if (this.turrets <= 0) return;
    const pos = { x: p.x + Math.sin(p.aim) * 1.3, z: p.z + Math.cos(p.aim) * 1.3 };
    if (!w.col.clear(p.x, p.z, pos.x, pos.z, 0.2, false)) {
      pos.x = p.x;
      pos.z = p.z;
    }
    const mine = [...w.turrets.values()].filter((t) => t.owner === p.id);
    if (mine.length >= TURRET.perPlayer) w.emit({ k: 'tgone', p: p.id, id: mine[0]!.id });
    this.turrets--;
    const r2 = (v: number): number => Math.round(v * 100) / 100;
    w.emit({
      k: 'turret', p: p.id, id: p.id * 1000 + this.turretSeq++, x: r2(pos.x), z: r2(pos.z),
      ammo: Math.round(TURRET.ammo * (1 + this.perks.tower * PERK.towerAmmo)),
    });
  }

  /* ---------------- การ์ดพลัง ---------------- */

  /** ได้สิทธิ์เลือกการ์ดหนึ่งครั้ง (ถ้ายังไม่ได้เลือกของเก่า จะต่อคิวไว้) */
  offerPerk(): void {
    this.owed++;
    this.deal();
  }
  private deal(): void {
    if (this.offer || this.owed <= 0) return;
    const pool = PERK_IDS.filter((k) => this.perks[k] < PERKS[k].max);
    const out: PerkId[] = [];
    while (out.length < 3 && pool.length) out.push(pool.splice(this.w.rng.int(0, pool.length - 1), 1)[0]!);
    this.owed--;
    if (!out.length) return;
    this.offer = out;
    this.w.onFx({ k: 'perkOffer' });
  }
  takePerk(i: number): void {
    const id = this.offer?.[i];
    if (!id) return;
    this.perks[id]++;
    this.offer = null;
    if (id === 'plate') this.p.armor = Math.min(PLAYER.armorMax, this.p.armor + PERK.plate);
    if (id === 'tower') this.turrets = Math.min(TURRET.carry, this.turrets + 1);
    this.w.onFx({ k: 'perk', id });
    this.deal();
  }

  onMission(coins: number): void {
    this.earn(coins);
    this.p.score += Math.round(MISSION.score * this.w.diff.score);
  }

  private someoneUp(): boolean {
    for (const q of this.w.players.values()) if (q.state === 'up') return true;
    return false;
  }

  private pushByZombies(): void {
    const { p, w } = this;
    w.hash.query(p.x - 2, p.z - 2, p.x + 2, p.z + 2, (i) => {
      const z = w.zombies[i]!;
      if (!z.active || z.ghost > 0 || z.state === ZS.rise) return;
      const dx = p.x - z.x;
      const dz = p.z - z.z;
      const rr = PLAYER.radius + z.def.radius * 0.85;
      const d = Math.hypot(dx, dz);
      if (d < rr && d > 1e-4) {
        p.x += (dx / d) * (rr - d) * 0.5;
        p.z += (dz / d) * (rr - d) * 0.5;
      }
    });
  }

  private aimStep(dt: number): void {
    const { p, cmd, w } = this;
    let aim = cmd.aim;
    if (cmd.assist !== 'none') {
      const range = this.slot === 'melee' ? 5 : Math.min(17, WEAPONS[this.gun.id].range);
      let best = 1e9;
      for (const z of w.zombies) {
        if (!z.active || z.ghost > 0 || z.state === ZS.rise) continue;
        const dx = z.x - p.x;
        const dz = z.z - p.z;
        const d = Math.hypot(dx, dz);
        if (d > range) continue;
        const a = Math.atan2(dx, dz);
        const off = Math.abs(wrapAngle(a - cmd.aim));
        if (cmd.assist === 'soft' && off > 0.3) continue;
        const score = cmd.assist === 'auto' ? d : d * 0.3 + off * 20;
        if (score < best && w.col.clear(p.x, p.z, z.x, z.z, 0.05, true)) {
          best = score;
          aim = a;
        }
      }
    }
    p.aim = lerpAngle(p.aim, aim, damp(cmd.assist === 'none' ? 40 : 22, dt));
  }

  /* ---------------- weapons ---------------- */

  private weaponStep(dt: number): void {
    const { cmd, p, w } = this;
    if (cmd.slot && cmd.slot !== this.slot) this.setSlot(cmd.slot);
    if (cmd.cycle) this.setSlot(SLOTS[(SLOTS.indexOf(this.slot) + cmd.cycle + 3) % 3]!);

    if (this.meleeHit) {
      this.meleeHit.t -= dt;
      if (this.meleeHit.t <= 0) {
        this.resolveMelee(this.meleeHit.id);
        this.meleeHit = null;
      }
    }

    if (cmd.adren) this.activateAdren();
    if (cmd.nade && this.nadeCool <= 0 && this.nades > 0) {
      this.nades--;
      this.nadeCool = 0.6;
      const d = clamp(cmd.assist === 'auto' ? 7 : cmd.reach, 2, NADE.range);
      // ไม่ให้ระเบิดทะลุกำแพง
      let t = 1;
      for (; t > 0.15; t -= 0.1) {
        if (w.col.clear(p.x, p.z, p.x + Math.sin(p.aim) * d * t, p.z + Math.cos(p.aim) * d * t, 0.1, true)) break;
      }
      const r2 = (v: number): number => Math.round(v * 100) / 100;
      w.emit({ k: 'nade', p: p.id, x: r2(p.x), z: r2(p.z), tx: r2(p.x + Math.sin(p.aim) * d * t), tz: r2(p.z + Math.cos(p.aim) * d * t) });
    }

    if (this.reloadT > 0) {
      this.reloadT -= dt;
      if (this.reloadT <= 0) this.finishReload();
    }
    p.reloading = this.reloadT > 0;

    if (this.hold > 0) return;
    if (cmd.melee || (this.slot === 'melee' && cmd.fire)) this.swing();

    const fresh = cmd.fire && !this.triggerHeld;
    this.triggerHeld = cmd.fire;
    if (this.slot === 'melee' || !cmd.fire) {
      if (cmd.reload) this.startReload();
      return;
    }
    const g = this.gun;
    const d = WEAPONS[g.id];
    if (cmd.reload) this.startReload();
    if (!d.auto && !fresh && cmd.assist === 'none') return;
    if (this.cool > 0 || this.meleeCool > 0.12) return;
    if (g.mag <= 0 && this.adrenT <= 0) {
      if (fresh) w.onFx({ k: 'dry' });
      this.startReload();
      if (this.reloadT <= 0 && fresh) this.setSlot('secondary');
      return;
    }
    // ลูกซองยิงขัดจังหวะการเติมได้
    if (this.reloadT > 0) {
      if (!d.shellReload) return;
      this.reloadT = 0;
    }
    this.shoot(g);
  }

  private shoot(g: Gun): void {
    const { p, w } = this;
    const d = WEAPONS[g.id];
    this.cool = Math.max(this.cool, -0.05) + 1 / (d.rate * this.fireRate);
    if (this.adrenT <= 0) g.mag--;
    this.stats.shots++;
    this.seed = (this.seed * 1103515245 + 12345) & 0xffff;
    // ไม่ให้ปากกระบอกทะลุกำแพงแล้วยิงอีกฝั่ง
    let m = d.muzzle + 0.15;
    while (m > 0.1 && !w.col.clear(p.x, p.z, p.x + Math.sin(p.aim) * m, p.z + Math.cos(p.aim) * m, 0.04, true)) m -= 0.2;
    m = Math.max(0, m);
    const side = 0.14;
    const r2 = (v: number): number => Math.round(v * 100) / 100;
    const x = p.x + Math.sin(p.aim) * m - Math.cos(p.aim) * side;
    const z = p.z + Math.cos(p.aim) * m + Math.sin(p.aim) * side;
    w.emit({ k: 'shot', p: p.id, w: g.id, x: r2(x), z: r2(z), a: Math.round(p.aim * 1000) / 1000, s: this.seed });
    this.bloom = Math.min(0.16, this.bloom + d.bloom);
    this.kx -= Math.sin(p.aim) * d.knock * 0.12;
    this.kz -= Math.cos(p.aim) * d.knock * 0.12;
    if (g.mag <= 0) this.startReload();
  }

  private swing(): void {
    if (this.meleeCool > 0) return;
    const id = this.equip.melee;
    const d = WEAPONS[id];
    this.meleeCool = 1 / (d.rate * this.fireRate);
    this.meleeHit = { t: Math.min(0.14, this.meleeCool * 0.35), id, a: this.p.aim };
    // ฟันระหว่างรีโหลดได้ แต่ต้องเริ่มรีโหลดใหม่
    this.reloadT = 0;
    this.w.emit({ k: 'swing', p: this.p.id, w: id, a: Math.round(this.p.aim * 100) / 100 });
  }

  private resolveMelee(id: WeaponId): void {
    const { p, w } = this;
    const d = WEAPONS[id];
    const mul = this.dmgMul(id) * (this.adrenT > 0 ? 1.8 : 1);
    this.kx += Math.sin(p.aim) * 3;
    this.kz += Math.cos(p.aim) * 3;
    for (const z of w.zombies) {
      if (!z.active || z.ghost > 0 || z.state === ZS.rise) continue;
      const dx = z.x - p.x;
      const dz = z.z - p.z;
      const dist = Math.hypot(dx, dz);
      if (dist > d.range + z.def.radius) continue;
      if (dist > 0.9 && Math.abs(wrapAngle(Math.atan2(dx, dz) - p.aim)) > d.arc / 2) continue;
      if (!w.col.clear(p.x, p.z, z.x, z.z, 0.02, true)) continue;
      const crit = w.rng.chance(this.critChance + 0.1);
      w.hitZombie(z, d.dmg * mul * (crit ? 2 : 1), dx / (dist || 1), dz / (dist || 1), d.knock, KF.melee | (crit ? KF.crit : 0), 'melee');
    }
    w.map.props.forEach((s, i) => {
      if (!w.props[i]!.alive || w.props[i]!.hp <= 0) return;
      const dx = s.x - p.x;
      const dz = s.z - p.z;
      if (Math.hypot(dx, dz) < d.range + 0.7 && Math.abs(wrapAngle(Math.atan2(dx, dz) - p.aim)) < d.arc / 2 + 0.2) {
        // มีดไม่จุดระเบิดถังแดงใส่ตัวเอง
        if (s.kind === 'crate' || s.kind === 'stall') w.request({ k: 'hitprop', i, d: Math.round(d.dmg * mul) });
      }
    });
  }

  startReload(): void {
    const g = this.gun;
    const d = WEAPONS[g.id];
    if (d.slot === 'melee' || this.reloadT > 0 || g.mag >= this.magMax(g)) return;
    if (d.reserve > 0 && g.reserve <= 0) return;
    this.reloadDur = this.reloadT = d.reload / (1 + g.up.rel * GUN_TRACKS.rel.step) / (1 + this.perks.hands * PERK.reload) / (this.adrenT > 0 ? 1.4 : 1);
    this.w.emit({ k: 'reload', p: this.p.id, w: g.id });
  }

  private finishReload(): void {
    const g = this.gun;
    const d = WEAPONS[g.id];
    const need = d.shellReload ? 1 : this.magMax(g) - g.mag;
    const got = d.reserve > 0 ? Math.min(need, g.reserve) : need;
    g.mag += got;
    if (d.reserve > 0) g.reserve -= got;
    this.w.onFx({ k: 'reloaded', w: g.id });
    if (d.shellReload && g.mag < this.magMax(g) && g.reserve > 0) this.startReload();
  }

  setSlot(s: Slot): void {
    if (s === this.slot) return;
    this.slot = s;
    this.reloadT = 0;
    this.cool = Math.max(this.cool, 0.16);
    this.p.weapon = this.equip[s];
    this.w.onFx({ k: 'switch', w: this.p.weapon });
    if (this.gun.mag <= 0) this.startReload();
  }

  activateAdren(): void {
    if (this.adren < ADREN.need || this.adrenT > 0) return;
    this.adrenT = ADREN.time;
    this.reloadT = 0;
    this.w.emit({ k: 'adren', p: this.p.id });
  }

  /* ---------------- damage ---------------- */

  hurt(dmg: number, dx: number, dz: number): void {
    const { p, w } = this;
    if (p.state !== 'up' || this.iframe > 0 || w.over) return;
    this.iframe = PLAYER.iframe;
    let d = dmg * (1 - this.ups.armor * 0.07) * (this.adrenT > 0 ? 0.6 : 1);
    const soak = Math.min(p.armor, d * PLAYER.armorAbsorb);
    p.armor -= soak;
    d -= soak;
    p.hp -= d;
    p.hurtT = 0;
    this.lastHurt = 0;
    this.kx += dx * 6;
    this.kz += dz * 6;
    this.hold = 0;
    w.onFx({ k: 'hurt', d, dx, dz, armor: soak > d });
    if (p.hp <= 0) this.goDown();
  }

  onBoom(x: number, z: number, r: number, src: BoomSrc, by: number, dmg: number): void {
    const { p } = this;
    const d = Math.hypot(p.x - x, p.z - z);
    if (d > r) return;
    const k = 1 - (d / r) * 0.7;
    const nx = (p.x - x) / (d || 1);
    const nz = (p.z - z) / (d || 1);
    if (src === 'barrel') this.hurt(BARREL.playerDmg * k, nx, nz);
    else if (src === 'car') this.hurt(CAR.playerDmg * k, nx, nz);
    else if (src === 'bloat') this.hurt(BLOATER_BLAST.playerDmg * k, nx, nz);
    else if (src === 'elite') this.hurt(ELITE.blast.playerDmg * k, nx, nz);
    else if (src !== 'perk' && by === this.p.id) this.hurt(Math.min(26, dmg * 0.14) * k, nx * 1.4, nz * 1.4);
  }

  private goDown(): void {
    const { p, w } = this;
    p.hp = 0;
    p.state = 'down';
    p.downs++;
    this.combo = 0;
    this.adrenT = 0;
    this.reloadT = 0;
    this.hold = 0;
    this.dashT = 0;
    p.carry = false;
    this.meleeHit = null;
    this.bleed = PLAYER.bleedout;
    p.selfRev = this.charm > 0;
    w.emit({ k: 'down', p: p.id });
  }

  private stepDown(dt: number): void {
    const { p, w, cmd } = this;
    this.prompt = null;
    p.vx = cmd.mx * 0.9;
    p.vz = cmd.mz * 0.9;
    p.x += p.vx * dt;
    p.z += p.vz * dt;
    w.col.resolve(p, PLAYER.radius);
    this.bleed -= dt;
    if (p.selfRev && this.bleed < PLAYER.bleedout - 2.2) {
      this.charm--;
      p.selfRev = false;
      this.revived(p.maxHp * 0.6);
      w.emit({ k: 'back', p: p.id });
      return;
    }
    if (this.bleed <= 0) {
      p.state = 'dead';
      this.respawnT = ENDLESS_RESPAWN;
      w.emit({ k: 'dead', p: p.id });
    }
  }

  revived(hp: number): void {
    const { p } = this;
    if (p.state !== 'down') return;
    p.state = 'up';
    p.selfRev = false;
    p.hp = Math.min(p.maxHp, hp);
    this.iframe = 1.6;
  }

  private respawn(): void {
    const { p, w } = this;
    p.state = 'up';
    p.hp = p.maxHp * 0.7;
    p.armor = 0;
    p.x = w.map.safe.x + (p.id - 2) * 0.8;
    p.z = w.map.safe.z + 2.2;
    this.iframe = 2.5;
    w.emit({ k: 'back', p: p.id });
  }

  /** จบเวฟ: โบนัส และคนตายเกิดใหม่ */
  onPrep(wave: number): void {
    if (this.p.state === 'dead') this.respawn();
    else if (this.p.state === 'down') this.revived(PLAYER.reviveHp);
    this.earn(90 + wave * 25);
    if (this.perks.plate) this.p.armor = Math.min(PLAYER.armorMax, this.p.armor + PERK.plate * this.perks.plate);
    this.offerPerk();
  }

  lateJoin(wave: number): void {
    this.p.coins = PLAYER.startCoins + (wave - 1) * 260;
    for (let i = 1; i < wave; i += 2) this.offerPerk();
    this.p.x = this.w.map.safe.x + (this.p.id - 2) * 0.8;
    this.p.z = this.w.map.safe.z + 2.2;
  }

  /* ---------------- economy ---------------- */

  earn(v: number): void {
    const n = Math.round(v * this.w.diff.coins * (1 + this.perks.rich * PERK.coins));
    if (n <= 0) return;
    this.p.coins += n;
    this.w.onFx({ k: 'earn', v: n });
  }

  onKill(def: ZombieDef, mine: boolean, mul: number, flags: number, x: number, z: number): void {
    const { p, w } = this;
    if (p.state === 'dead') return;
    if (!mine) {
      // เพื่อนฆ่า ได้ส่วนแบ่ง; บอสได้เต็มทุกคน
      this.earn(def.coins * mul * (def.boss ? 1 : 0.35));
      p.score += Math.round(def.score * 0.2 * w.diff.score);
      return;
    }
    this.combo++;
    this.comboT = COMBO.window;
    this.bestCombo = Math.max(this.bestCombo, this.combo);
    const cm = w.comboMul(this.combo);
    p.kills++;
    if (this.perks.vamp && p.state === 'up') p.hp = Math.min(p.maxHp, p.hp + this.perks.vamp * PERK.vamp);
    // ศพที่ตายเพราะแรงระเบิดไม่จุดต่อ กันระเบิดลูกโซ่ไม่รู้จบ
    if (this.perks.boom && !(flags & KF.boom) && w.rng.chance(this.perks.boom * PERK.boom)) {
      w.request({ k: 'boom', x, z, r: PERK.boomR, d: PERK.boomDmg + PERK.boomPerWave * w.phase.wave, src: 'perk' });
    }
    p.score += Math.round(def.score * w.diff.score * cm * (flags & KF.melee ? 1.25 : 1));
    this.earn(def.coins * cm * mul);
    if (this.combo % COMBO.step === 0) w.onFx({ k: 'combo', n: this.combo });
    if (this.adrenT <= 0 && this.adren < ADREN.need) {
      this.adren = Math.min(ADREN.need, this.adren + (ADREN.perKill + def.coins * ADREN.perCoin) * (1 + this.ups.adren * 0.2));
      if (this.adren >= ADREN.need) w.onFx({ k: 'adrenReady' });
    }
  }

  collect(kind: PickupKind, v: number): void {
    const { p } = this;
    const g = this.guns.get(this.equip.primary)!;
    const d = WEAPONS[g.id];
    switch (kind) {
      case 'ammo':
        g.reserve = Math.min(this.reserveMax(g), g.reserve + Math.ceil(d.reserve * 0.3));
        break;
      case 'med':
        p.hp = Math.min(p.maxHp, p.hp + 35);
        break;
      case 'armor':
        p.armor = Math.min(PLAYER.armorMax, p.armor + 30);
        break;
      case 'nade':
        this.nades = Math.min(PLAYER.nadeMax, this.nades + 1);
        break;
      case 'coins':
        this.earn(v);
        break;
      case 'supply':
        g.reserve = this.reserveMax(g);
        p.armor = Math.min(PLAYER.armorMax, p.armor + 50);
        if (p.state === 'up') p.hp = Math.min(p.maxHp, p.hp + 50);
        this.nades = Math.min(PLAYER.nadeMax, this.nades + 2);
        this.earn(v);
        break;
    }
    this.w.onFx({ k: 'got', kind, v });
  }

  private pickupStep(): void {
    const { p, w } = this;
    for (const k of w.pickups.values()) {
      if (k.kind === 'supply' || k.asked > 0) continue;
      if (Math.hypot(k.x - p.x, k.z - p.z) > 1.25) continue;
      const g = this.guns.get(this.equip.primary)!;
      if (k.kind === 'med' && p.hp >= p.maxHp) continue;
      if (k.kind === 'armor' && p.armor >= PLAYER.armorMax) continue;
      if (k.kind === 'nade' && this.nades >= PLAYER.nadeMax) continue;
      if (k.kind === 'ammo' && g.reserve >= this.reserveMax(g)) continue;
      k.asked = 0.8;
      w.request({ k: 'take', id: k.id });
    }
  }

  /* ---------------- interact ---------------- */

  get canShop(): boolean {
    const s = this.w.map.safe;
    return this.p.state === 'up' && Math.abs(this.p.x - s.x) < s.hw + 0.4 && Math.abs(this.p.z - s.z) < s.hd + 0.4;
  }

  private pressed = false;
  private interactStep(dt: number): void {
    const { p, w, cmd } = this;
    const edge = cmd.interact && !this.pressed;
    this.pressed = cmd.interact;
    this.prompt = null;

    for (const q of w.players.values()) {
      if (q.id === p.id || q.state !== 'down' || Math.hypot(q.x - p.x, q.z - p.z) > 1.9) continue;
      const done = this.holdStep(cmd.interact, dt, PLAYER.reviveTime);
      this.prompt = { kind: 'revive', name: q.name, k: this.hold };
      if (done) {
        this.stats.revives++;
        p.score += 300;
        w.emit({ k: 'revive', p: q.id, by: p.id });
      }
      return;
    }
    for (const k of w.pickups.values()) {
      if (k.kind !== 'supply' || k.asked > 0 || Math.hypot(k.x - p.x, k.z - p.z) > 1.9) continue;
      const done = this.holdStep(cmd.interact, dt, 1.4);
      this.prompt = { kind: 'supply', k: this.hold };
      if (done) {
        k.asked = 1;
        w.request({ k: 'take', id: k.id });
      }
      return;
    }
    if (this.missionStep(dt)) return;
    this.hold = 0;
    for (let i = 0; i < w.map.traps.length; i++) {
      const pn = w.map.props[w.map.traps[i]!.panel]!;
      if (Math.hypot(pn.x - p.x, pn.z - p.z) > 1.8) continue;
      const cd = w.traps[i]!.cd;
      this.prompt = { kind: 'trap', price: TRAP.price, ready: cd <= 0, cd };
      if (edge) {
        if (cd <= 0 && this.pay(TRAP.price)) w.request({ k: 'trap', i });
        else if (cd > 0) w.onFx({ k: 'denied' });
      }
      return;
    }
    for (let i = 0; i < w.map.props.length; i++) {
      const s = w.map.props[i]!;
      if (s.kind !== 'vending' || Math.hypot(s.x - p.x, s.z - p.z) > 1.7) continue;
      const cd = this.vendCd.get(i) ?? 0;
      this.prompt = { kind: 'vending', price: VENDING.price, ready: cd <= 0, cd };
      if (edge) {
        if (cd <= 0 && p.hp < p.maxHp && this.pay(VENDING.price)) {
          p.hp = Math.min(p.maxHp, p.hp + VENDING.heal);
          this.vendCd.set(i, VENDING.cooldown);
          w.onFx({ k: 'drink' });
        } else if (cd > 0 || p.hp >= p.maxHp) w.onFx({ k: 'denied' });
      }
      return;
    }
    if (this.canShop) this.prompt = { kind: 'shop' };
  }

  /** ปั่นไฟ หยิบลัง และส่งลังที่จุดปลอดภัย */
  private missionStep(dt: number): boolean {
    const { p, w, cmd } = this;
    const m = w.mission;
    const held = m?.kind === 'haul' ? m.pts.findIndex((o) => o.s === 1 && o.by === p.id) : -1;
    p.carry = held >= 0;
    if (!m || (m.kind !== 'gens' && m.kind !== 'haul')) return false;
    this.asked -= dt;
    if (held >= 0) {
      this.prompt = { kind: 'carry' };
      if (this.asked <= 0 && w.nearZone(p.x, p.z, 0.6)) {
        this.asked = 0.5;
        w.request({ k: 'mission', i: held, a: 'drop' });
      }
      return false;
    }
    for (let i = 0; i < m.pts.length; i++) {
      const o = m.pts[i]!;
      if (o.s !== 0 || this.asked > 0 || Math.hypot(o.x - p.x, o.z - p.z) > 1.9) continue;
      const gen = m.kind === 'gens';
      const done = this.holdStep(cmd.interact, dt, gen ? MISSION.useTime : MISSION.grabTime);
      this.prompt = { kind: gen ? 'gen' : 'grab', k: this.hold };
      if (done) {
        this.asked = 0.5;
        w.request({ k: 'mission', i, a: gen ? 'use' : 'grab' });
      }
      return true;
    }
    return false;
  }
  private asked = 0;

  private holdStep(on: boolean, dt: number, dur: number): boolean {
    if (!on) {
      this.hold = 0;
      return false;
    }
    this.hold += dt / dur;
    if (this.hold < 1) return false;
    this.hold = 0;
    return true;
  }

  /* ---------------- shop ---------------- */

  private pay(v: number): boolean {
    if (this.p.coins < v) {
      this.w.onFx({ k: 'denied' });
      return false;
    }
    this.p.coins -= v;
    return true;
  }

  supplyPrice(id: SupplyId): number {
    return id === 'ammo' ? WEAPONS[this.equip.primary].ammoPrice : SUPPLIES[id].price;
  }
  supplyFull(id: SupplyId): boolean {
    const g = this.guns.get(this.equip.primary)!;
    switch (id) {
      case 'ammo': return g.reserve >= this.reserveMax(g);
      case 'med': return this.p.hp >= this.p.maxHp;
      case 'armor': return this.p.armor >= PLAYER.armorMax;
      case 'nade': return this.nades >= PLAYER.nadeMax;
      case 'zone': return this.w.zone.up && this.w.zone.hp >= this.w.zone.max - 1;
      case 'self': return this.charm > 0;
      case 'turret': return this.turrets >= TURRET.carry;
    }
  }

  buySupply(id: SupplyId): boolean {
    if (!this.canShop || this.supplyFull(id) || !this.pay(this.supplyPrice(id))) return false;
    const g = this.guns.get(this.equip.primary)!;
    if (id === 'ammo') g.reserve = this.reserveMax(g);
    else if (id === 'med') this.p.hp = this.p.maxHp;
    else if (id === 'armor') this.p.armor = Math.min(PLAYER.armorMax, this.p.armor + 50);
    else if (id === 'nade') this.nades++;
    else if (id === 'self') this.charm = 1;
    else if (id === 'turret') this.turrets++;
    else this.w.request({ k: 'zonefix' });
    this.w.onFx({ k: 'bought' });
    return true;
  }

  /** ซื้อ หรือถ้ามีแล้วก็หยิบมาใช้ */
  buyWeapon(id: WeaponId): boolean {
    if (!this.canShop) return false;
    const d = WEAPONS[id];
    if (!this.guns.has(id)) {
      if (!this.pay(d.price)) return false;
      this.guns.set(id, newGun(id));
      this.w.onFx({ k: 'bought' });
    }
    this.equip[d.slot] = id;
    this.reloadT = 0;
    this.slot = d.slot;
    this.p.weapon = id;
    this.w.onFx({ k: 'switch', w: id });
    return true;
  }

  buyGunTrack(id: WeaponId, t: GunTrack): boolean {
    const g = this.guns.get(id);
    if (!this.canShop || !g || g.up[t] >= GUN_TRACKS[t].max || !this.pay(gunTrackPrice(t, g.up[t], WEAPONS[id]))) return false;
    g.up[t]++;
    if (t === 'mag') g.mag = this.magMax(g);
    this.w.onFx({ k: 'bought' });
    return true;
  }

  buyUpgrade(id: UpgradeId): boolean {
    const lv = this.ups[id];
    if (!this.canShop || lv >= UPGRADES[id].max || !this.pay(upgradePrice(id, lv))) return false;
    this.ups[id]++;
    if (id === 'hp') {
      this.p.maxHp += 25;
      this.p.hp += 25;
    }
    this.w.onFx({ k: 'bought' });
    return true;
  }
}
