import * as THREE from 'three';
import type { ZombieKind } from '../config/zombies.ts';
import { ELITE } from '../config/extras.ts';
import { WEAPONS } from '../config/weapons.ts';
import { clamp, damp, lerp, smooth, wrapAngle } from '../core/math.ts';
import { ZS, type Player, type Zombie } from '../sim/types.ts';
import { J, UPPER, type CharModel, type ClipBank, type SkelPose } from './skinned.ts';
import { HOLDS } from './weaponModels.ts';

/** เลือกและผสมท่าทางจากสถานะในเกม: คลิปเคลื่อนไหวจริง + การหมุนเสริม (โดนยิง เล็ง แรงถีบ) + IK มือจับปืน */

interface Gait { walk: readonly string[]; idle: string; attack: string; hitAt: number; lean: number }
const GAIT: Record<Exclude<ZombieKind, 'krasue'>, Gait> = {
  walker: { walk: ['zombie-walk', 'zombie-walk-2', 'zombie-walk-3', 'walk-injured', 'drunk-walk'], idle: 'zombie-idle-2', attack: 'zombie-scratch', hitAt: 0.42, lean: 0.12 },
  runner: { walk: ['zombie-run', 'sprint'], idle: 'zombie-idle-2', attack: 'zombie-scratch', hitAt: 0.42, lean: 0.2 },
  brute: { walk: ['walk-large'], idle: 'zombie-idle-2', attack: 'two-handed-overhead-slam', hitAt: 0.55, lean: 0.14 },
  spitter: { walk: ['zombie-walk-2'], idle: 'zombie-idle', attack: 'zombie-scratch', hitAt: 0.42, lean: 0.1 },
  bloater: { walk: ['walk-large', 'zombie-walk-3'], idle: 'zombie-idle-2', attack: 'zombie-scratch', hitAt: 0.42, lean: -0.08 },
  golden: { walk: ['sprint'], idle: 'idle-hurt', attack: 'zombie-scratch', hitAt: 0.42, lean: 0.1 },
  titan: { walk: ['walk-large'], idle: 'zombie-idle-2', attack: 'attack-ground-pound', hitAt: 0.5, lean: 0.16 },
  pret: { walk: ['zombie-walk-3'], idle: 'zombie-idle-2', attack: 'zombie-scratch', hitAt: 0.42, lean: 0.2 },
};
/** ความเร็วจริงของคลิปวิ่ง (เท้าลอยพ้นพื้นจึงวัดอัตโนมัติไม่ได้) */
const CLIP_SPEED: Record<string, number> = { jog: 3.1, sprint: 5.2, 'zombie-run': 3.9, 'walk-backwards': 1.5 };
const clipSpeed = (b: ClipBank, n: string): number => CLIP_SPEED[n] ?? Math.max(0.5, b.clips[n]!.speed);

/** ความจำแอนิเมชันของซอมบี้หนึ่งตัว */
export interface ZombieAnim { gen: number; t: number; move: number; flinch: number; fx: number; fz: number; act: number; actT: number; seen: number }
export const zombieAnim = (gen: number): ZombieAnim => ({ gen, t: 0, move: 0, flinch: 0, fx: 0, fz: 0, act: 0, actT: 0, seen: 0 });

export function poseZombie(p: SkelPose, m: CharModel, bank: ClipBank, z: Zombie, a: ZombieAnim, time: number, dt: number): void {
  p.x = z.x;
  p.z = z.z;
  p.yaw = z.a;
  p.scale = z.def.scale * (0.95 + z.seed * 0.1) * (z.elite ? ELITE.scale : 1);
  p.flash = z.flash;
  p.shock = z.shock > 0 ? 1 : 0;
  p.gore = clamp(1 - z.hp / z.maxHp, 0, 1) * 0.9;
  if (z.kind === 'krasue') {
    poseKrasue(p, m, z, time);
    return;
  }
  const g = GAIT[z.kind];
  const s = z.seed;
  const walk = g.walk[Math.floor(s * 7.3) % g.walk.length]!;
  // เท้าเดินเร็วเท่าตัวจริง
  a.t += (z.moving / (clipSpeed(bank, walk) * p.scale)) * dt;
  const mv = clamp(z.moving / 0.8, 0, 1);
  a.move += (mv - a.move) * damp(9, dt);
  p.sample(bank, g.idle, time * (0.8 + s * 0.4) + s * 9);
  if (a.move > 0.01) p.sample(bank, walk, a.t + s * 3, a.move);

  const fighting = z.state === ZS.windup || z.state === ZS.recover;
  if (z.state === ZS.rise) {
    const total = z.def.boss ? 1.8 : 0.9;
    const u = 1 - clamp(z.t / total, 0, 1);
    p.sample(bank, 'zombie-rise', u * bank.dur('zombie-rise') * 0.97, 1 - smooth((u - 0.8) / 0.2));
    p.y = -0.35 * (1 - smooth(u / 0.5)) * p.scale;
  } else if (z.state === ZS.cast) {
    a.actT += dt;
    p.sample(bank, 'zombie-yell', 0.7 + (a.actT % 1.6), 1);
    p.glow = 2;
  } else if (z.state === ZS.charge) {
    a.t += dt;
    p.sample(bank, 'zombie-run', a.t * 1.3, 1);
    p.bend(J.spine1, 0.3);
  } else if (fighting) {
    const d = bank.dur(g.attack);
    const u = z.state === ZS.windup ? (1 - clamp(z.t / z.def.windup, 0, 1)) * g.hitAt : g.hitAt + (1 - clamp(z.t / 0.35, 0, 1)) * (0.92 - g.hitAt);
    a.actT = u * d;
    a.act = Math.min(1, a.act + dt * 10);
  }
  if (!fighting) a.act = Math.max(0, a.act - dt * 6);
  if (a.act > 0) p.sample(bank, g.attack, a.actT, a.act, a.move > 0.4 && !z.def.boss ? UPPER : undefined);
  if (z.state !== ZS.cast && z.state !== ZS.charge && !fighting) a.actT = a.act > 0 ? a.actT : 0;

  // สะดุ้งตามจังหวะกระสุน
  if (z.flash > 0.9) {
    a.flinch = Math.min(1, a.flinch + 0.55);
    a.fx = Math.random() * 2 - 1;
    a.fz = Math.random() * 2 - 1;
  }
  a.flinch *= Math.exp(-7 * dt);
  const fl = a.flinch * (z.def.boss ? 0.12 : z.kind === 'brute' ? 0.25 : 0.62);
  const stag = z.state === ZS.stagger ? clamp(z.t / 0.28, 0, 1) : 0;
  p.bend(J.spine1, g.lean * a.move - stag * 0.55 - fl * 0.35, a.fx * fl * 0.5, (s - 0.5) * 0.18 + a.fz * fl * 0.3);
  p.bend(J.neck, -stag * 0.4 - fl * 0.5 - g.lean * 0.6, a.fx * fl * 0.6 + Math.sin(time * 0.9 + s * 20) * 0.12, (s - 0.5) * 0.5 + Math.sin(time * 1.7 + s * 30) * 0.06);
  if (fl > 0.05) p.bend(a.fx > 0 ? J.uArmL : J.uArmR, 0, a.fx * fl * 1.1, 0);
  p.solve(m);
}

function poseKrasue(p: SkelPose, m: CharModel, z: Zombie, time: number): void {
  const t = time + z.seed * 9;
  const rise = z.state === ZS.rise ? clamp(z.t / 1.8, 0, 1) : 0;
  const mv = clamp(z.moving / 4, 0, 1.4);
  p.y = -0.35 + Math.sin(t * 2.3) * 0.12 - rise * 3;
  p.pitch = mv * 0.25 + (z.state === ZS.charge ? 0.6 : 0);
  for (let b = 0; b < 22; b++) p.q.set(m.rest.subarray(b * 4, b * 4 + 4), b * 4); // ท่าพักไม่มีการหมุน
  p.px = 0;
  p.pz = 0;
  const sway = (b: number, o: number, k: number): void => void p.bend(b, Math.sin(t * 3.1 + o) * k + mv * 0.35, Math.sin(t * 1.9 + o) * k * 0.6, Math.cos(t * 2.6 + o) * k);
  p.bend(J.head, -0.1 + Math.sin(t * 2.9) * 0.08 - (z.state === ZS.cast ? 0.5 : z.state === ZS.windup ? 0.6 : 0), Math.sin(t * 1.3) * 0.2, Math.sin(t * 1.9) * 0.1);
  sway(J.spine3, 0, 0.06);
  sway(J.spine2, 1, 0.1);
  sway(J.spine1, 2, 0.14);
  for (const [i, b] of [J.uArmL, J.uArmR, J.thighL, J.thighR].entries()) {
    sway(b, i + 1, 0.22);
    sway(b + 1, i + 2.4, 0.34);
  }
  p.glow = z.state === ZS.cast ? 2.6 : 0.9 + Math.sin(t * 7) * 0.25;
  p.solve(m);
}

/* ---------------------------------------------------------------- ศพ */

export interface Corpse {
  kind: ZombieKind;
  model: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  scale: number;
  seed: number;
  t: number;
  /** ล้มหงาย 1 / คว่ำ -1 */
  dir: number;
  spin: number;
  tumble: number;
  head: boolean;
  limb: number;
  char: number;
  shock: number;
  tint: number;
  boom: boolean;
}
export const CORPSE_LIFE = 15;

export function poseCorpse(p: SkelPose, m: CharModel, bank: ClipBank, c: Corpse): void {
  const s = c.seed;
  p.x = c.x;
  p.z = c.z;
  p.yaw = c.yaw;
  p.scale = c.scale;
  p.char = c.char;
  p.glow = Math.max(0, 1 - c.t * 1.6);
  p.shock = c.shock > c.t ? 1 : 0;
  p.tint = c.tint;
  p.gore = 1;
  const clip = c.dir > 0 ? (s < 0.5 ? 'hit-knockback' : 'death-b') : s < 0.5 ? 'death-c' : 'death-d';
  const d = bank.dur(clip);
  const rate = c.boom ? 2.4 : 1.7;
  p.sample(bank, clip, Math.min(d, c.t * rate));
  // กระเด็นหมุนกลางอากาศ
  if (c.y > 0.02) p.pitch = c.tumble * Math.min(1, c.y);
  p.y = c.y - smooth((c.t - CORPSE_LIFE + 2.5) / 2.5) * 0.8 * c.scale;
  const limp = clamp(c.t * 3, 0, 1);
  p.bend(J.uArmL, 0, (s - 0.5) * 0.9 * limp, 0).bend(J.uArmR, 0, (0.5 - ((s * 7) % 1)) * 0.9 * limp, 0).bend(J.neck, 0, (((s * 13) % 1) - 0.5) * 1.1 * limp, 0);
  if (c.head) p.s[J.head] = 0.001;
  if (c.limb === 1) p.s[J.uArmL] = p.s[J.fArmL] = p.s[J.handL] = 0.001;
  if (c.limb === 2) p.s[J.uArmR] = p.s[J.fArmR] = p.s[J.handR] = 0.001;
  if (c.limb === 3) p.s[J.calfL] = p.s[J.footL] = p.s[J.ballL] = 0.001;
  p.solve(m);
}

/* ---------------------------------------------------------------- ผู้เล่น */

export interface PlayerAnim { legYaw: number; down: number; speed: number; t: number; lean: number; gun: THREE.Matrix4; lastWeapon: string; draw: number }
export const playerAnim = (): PlayerAnim => ({ legYaw: 0, down: 0, speed: 0, t: 0, lean: 0, gun: new THREE.Matrix4(), lastWeapon: '', draw: 1 });

const gripR = new THREE.Vector3(), gripL = new THREE.Vector3(), poleR = new THREE.Vector3(), poleL = new THREE.Vector3(), fw = new THREE.Vector3(), pm = new THREE.Vector3();
const gm = new THREE.Matrix4(), ge = new THREE.Euler(), rm = new THREE.Matrix4();

export function posePlayer(p: SkelPose, m: CharModel, bank: ClipBank, q: Player, a: PlayerAnim, tint: number, time: number, dt: number): void {
  const d = WEAPONS[q.weapon];
  const v = Math.hypot(q.vx, q.vz);
  a.speed += (v - a.speed) * damp(12, dt);
  // ขาหันตามทางเดิน ลำตัวหันตามเป้า เดินถอยหลังเมื่อสวนทาง
  let rel = v > 0.4 ? wrapAngle(Math.atan2(q.vx, q.vz) - q.aim) : 0;
  let back = 1;
  if (Math.abs(rel) > 1.9) {
    rel = wrapAngle(rel + Math.PI);
    back = -1;
  }
  a.legYaw += (rel - a.legYaw) * damp(11, dt);
  p.x = q.x;
  p.z = q.z;
  p.yaw = q.aim + a.legYaw;
  p.scale = 1.04;
  p.tint = tint;
  p.flash = clamp(0.3 - q.hurtT, 0, 0.3) * 2.4;
  p.shock = q.adren ? 0.2 : 0;
  p.gore = clamp(1 - q.hp / q.maxHp, 0, 1) * 0.55;

  p.sample(bank, 'rifle-idle', time);
  const k = clamp(a.speed / 2.2, 0, 1);
  const run = clamp((a.speed - 5.2) / 2.5, 0, 1);
  a.t += (a.speed / (clipSpeed(bank, 'jog') * p.scale * 1.35)) * dt * back;
  if (k > 0.01) {
    p.sample(bank, 'jog', a.t * bank.dur('jog'), k);
    if (run > 0) p.sample(bank, 'sprint', a.t * bank.dur('sprint'), run * k);
  }

  a.down += ((q.state === 'up' ? 0 : 1) - a.down) * damp(6, dt);
  if (q.state !== 'up' || a.down > 0.5) {
    // ล้ม: คลานไปหาเพื่อน
    a.t += dt * clamp(v, 0, 1) * 0.8;
    p.yaw = q.aim;
    p.sample(bank, q.state === 'dead' ? 'death-c' : 'crawl', q.state === 'dead' ? 99 : a.t, clamp(a.down * 1.4, 0, 1));
    if (q.state === 'dead') p.char = 0.3;
    p.solve(m);
    return;
  }

  // ลำตัว: บิดกลับมาหาเป้า โน้มตัวรับแรงถีบ
  const kick = Math.max(0, 1 - q.shotT * 9);
  const tw = -a.legYaw / 3;
  const sw = d.slot === 'melee' ? q.swingT / 0.34 : q.swingT / 0.3;
  const swing = sw < 1;
  const melee = d.slot === 'melee';
  const twist = swing ? lerp(-0.95, 0.8, smooth(sw * 1.3)) * (melee ? 1 : -0.8) : melee ? 0 : 0.18;
  p.bend(J.pelvis, 0, 0, 0);
  p.bend(J.spine1, 0.1 + run * 0.12 - kick * 0.03 * d.shake * 8, tw + twist * 0.35).bend(J.spine2, 0.04, tw + twist * 0.35).bend(J.spine3, -kick * d.shake * 0.35, tw + twist * 0.3);
  p.bend(J.neck, -0.06, -twist * 0.8);
  p.solve(m);

  // ปืนอยู่ในแกนเล็งเสมอ แล้วใช้ IK ให้มือไปจับ
  if (a.lastWeapon !== q.weapon) {
    a.lastWeapon = q.weapon;
    a.draw = 0;
  }
  a.draw = Math.min(1, a.draw + dt * 5);
  const H = HOLDS[q.weapon];
  const chest = p.gp[J.spine3 * 3 + 1]!;
  const sway = Math.sin(a.t * Math.PI * 4) * 0.012 * k;
  const drawn = smooth(a.draw);
  const rl = q.reloading ? 1 : 0;
  a.lean += (rl - a.lean) * damp(12, dt);
  rm.makeRotationY(-a.legYaw);
  if (melee || swing) {
    const u = swing ? smooth(sw * 1.25) : 0;
    const ang = swing ? lerp(-1.5, 1.35, u) * (melee ? 1 : -1) : -0.55;
    const r = swing ? 0.56 : 0.34;
    const hx = -0.06 - Math.sin(-ang) * r;
    const hz = 0.1 + Math.cos(ang) * r;
    if (melee) {
      ge.set(swing ? -0.1 : -0.75, ang * 1.15, swing ? -1.45 : 0, 'YXZ');
      gm.makeRotationFromEuler(ge).setPosition(hx, chest + (swing ? 0.14 - u * 0.2 : -0.08) + sway, hz);
    } else {
      // พานท้ายปืน
      ge.set(0.2, ang * 0.9, 0.5, 'YXZ');
      gm.makeRotationFromEuler(ge).setPosition(hx * 0.6, chest + 0.12, 0.3);
    }
  } else {
    const r = a.lean;
    ge.set(-kick * H.climb - r * 0.42 + (1 - drawn) * 0.9, r * 0.35, r * 0.35 + sway * 2, 'YXZ');
    gm.makeRotationFromEuler(ge).setPosition(H.x + sway, chest + H.y - r * 0.05 - (1 - drawn) * 0.25 + Math.abs(sway), H.z - kick * H.push);
  }
  gm.premultiply(rm);
  const at = (out: THREE.Vector3, o: readonly [number, number, number]): THREE.Vector3 => out.set(o[0], o[1], o[2]).applyMatrix4(gm);
  const dir = (out: THREE.Vector3, x: number, y: number, z: number): THREE.Vector3 => out.set(x, y, z).transformDirection(gm);
  at(gripR, H.right);
  poleR.set(-0.7, -0.75, -0.25).transformDirection(rm);
  if (melee) p.reach(m, false, gripR, poleR, dir(fw, 0.35, 0.94, 0), dir(pm, 1, 0, 0.1));
  else p.reach(m, false, gripR, poleR, dir(fw, 0.18, -0.25, 1), dir(pm, 1, -0.25, 0));
  // มือซ้าย: ประคองลำกล้อง / ล้วงแม็กตอนรีโหลด
  poleL.set(0.75, -0.65, -0.1).transformDirection(rm);
  if (H.left && !(melee && swing && !H.two)) {
    at(gripL, H.left);
    if (a.lean > 0.02) {
      const c = (time * 1.9) % 1;
      const pull = Math.sin(c * Math.PI);
      const belt = fw.set(0.16, chest - 0.3, 0.16).applyMatrix4(rm);
      at(pm, H.mag);
      gripL.lerp(pm.lerp(belt, pull), a.lean);
    }
    if (q.weapon === 'uzi') p.reach(m, true, gripL, poleL, dir(fw, -0.1, -0.25, 1), dir(pm, -1, -0.25, 0));
    else if (d.slot === 'secondary') p.reach(m, true, gripL, poleL, dir(fw, -0.75, -0.1, 0.7), dir(pm, -0.6, 0.3, -0.6));
    else p.reach(m, true, gripL, poleL, dir(fw, -0.55, 0.15, 0.8), dir(pm, -0.35, 0.95, 0));
  }
  p.root(rm);
  a.gun.multiplyMatrices(rm, gm);
}
