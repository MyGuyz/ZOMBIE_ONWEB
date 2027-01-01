import type { ZombieKind } from '../config/zombies.ts';
import { clamp, damp, lerp, smooth, wrapAngle } from '../core/math.ts';
import { ZS, type Player, type Zombie } from '../sim/types.ts';
import { WEAPONS } from '../config/weapons.ts';
import { B, type Pose } from './rig.ts';

/** ท่าทางทั้งหมดคำนวณสด (procedural) จากสถานะในเกม ไม่มีไฟล์แอนิเมชัน */

const GAIT: Record<ZombieKind, { stride: number; legs: number; arms: number; lean: number; bob: number }> = {
  walker: { stride: 3.0, legs: 0.5, arms: 0.1, lean: 0.14, bob: 0.03 },
  runner: { stride: 1.75, legs: 0.95, arms: 0.9, lean: 0.5, bob: 0.07 },
  brute: { stride: 2.0, legs: 0.5, arms: 0.35, lean: 0.24, bob: 0.05 },
  spitter: { stride: 2.6, legs: 0.5, arms: 0.2, lean: 0.34, bob: 0.03 },
  bloater: { stride: 3.0, legs: 0.36, arms: 0.15, lean: -0.06, bob: 0.03 },
  golden: { stride: 1.75, legs: 0.95, arms: 1.0, lean: 0.25, bob: 0.07 },
  titan: { stride: 1.05, legs: 0.5, arms: 0.3, lean: 0.3, bob: 0.06 },
  pret: { stride: 0.95, legs: 0.5, arms: 0.25, lean: 0.3, bob: 0.05 },
  krasue: { stride: 1, legs: 0, arms: 0, lean: 0, bob: 0 },
};

export function poseZombie(p: Pose, z: Zombie, time: number): void {
  const g = GAIT[z.kind];
  const s = z.seed;
  p.x = z.x;
  p.z = z.z;
  p.yaw = z.a;
  p.scale = z.def.scale * (0.95 + s * 0.1);
  p.flash = z.flash;
  p.shock = z.shock > 0 ? 1 : 0;
  if (z.kind === 'krasue') {
    poseKrasue(p, z, time);
    return;
  }
  const mv = clamp(z.moving / Math.max(0.5, z.def.speed), 0, 1.5);
  const k = clamp(mv, 0, 1);
  const ph = (z.phase / p.scale) * g.stride + s * 6;
  const sn = Math.sin(ph);
  const cs = Math.cos(ph);
  const limp = z.kind === 'walker' ? 0.5 + s * 0.5 : 1;
  const idle = Math.sin(time * 1.6 + s * 20);

  p.set(B.thighL, -sn * g.legs * k).set(B.thighR, sn * g.legs * k * limp);
  p.set(B.shinL, Math.max(0, cs) * g.legs * 1.3 * k + 0.08).set(B.shinR, Math.max(0, -cs) * g.legs * 1.3 * k * limp + 0.08);
  p.bob = Math.abs(cs) * g.bob * k - g.bob * 0.5;
  p.set(B.pelvis, g.lean * 0.35 * (0.4 + k * 0.6), 0, sn * 0.05 * k);
  p.set(B.chest, g.lean * 0.65 + idle * 0.03, sn * 0.14 * k, (s - 0.5) * 0.25 + cs * 0.05 * k);
  p.set(B.head, -g.lean * 0.7 + idle * 0.06, idle * 0.1, (s - 0.5) * 0.5);

  switch (z.kind) {
    case 'walker': {
      // แขนยื่นไม่เท่ากัน
      const lift = -1.15 - s * 0.35;
      p.set(B.uArmL, lift + idle * 0.08, -0.12, 0.1).set(B.fArmL, -0.25 - s * 0.3);
      p.set(B.uArmR, lift * (0.35 + s * 0.65) - idle * 0.08, 0.12, -0.1).set(B.fArmR, -0.35);
      break;
    }
    case 'runner':
    case 'golden':
      p.set(B.uArmL, sn * g.arms * k - 0.2, 0, 0.25).set(B.fArmL, -1.1 * k - 0.2);
      p.set(B.uArmR, -sn * g.arms * k - 0.2, 0, -0.25).set(B.fArmR, -1.1 * k - 0.2);
      break;
    case 'brute':
    case 'titan':
      p.set(B.uArmL, sn * g.arms * k - 0.25, 0, 0.32).set(B.fArmL, -0.5);
      p.set(B.uArmR, -sn * g.arms * k - 0.25, 0, -0.32).set(B.fArmR, -0.5);
      break;
    case 'spitter':
      p.set(B.uArmL, -0.5 + sn * 0.2, 0, 0.35).set(B.fArmL, -1.2);
      p.set(B.uArmR, -0.5 - sn * 0.2, 0, -0.35).set(B.fArmR, -1.2);
      break;
    case 'bloater':
      p.set(B.uArmL, -0.25 + sn * 0.2, 0, 0.6).set(B.fArmL, -0.4);
      p.set(B.uArmR, -0.25 - sn * 0.2, 0, -0.6).set(B.fArmR, -0.4);
      p.r[B.pelvis * 3 + 2] = sn * 0.12 * k;
      break;
    case 'pret':
      p.set(B.uArmL, -0.35 + sn * 0.25 * k, 0, 0.16).set(B.fArmL, -0.5);
      p.set(B.uArmR, -0.35 - sn * 0.25 * k, 0, -0.16).set(B.fArmR, -0.5);
      break;
  }

  switch (z.state) {
    case ZS.rise: {
      // ตะกายขึ้นจากพื้น
      const u = smooth(1 - clamp(z.t / (z.def.boss ? 1.8 : 0.9), 0, 1));
      p.y = -1.5 * p.scale * (1 - u);
      p.set(B.uArmL, -2.7 + u * 1.3, 0, 0.2).set(B.uArmR, -2.5 + u * 1.2, 0, -0.2);
      p.add(B.chest, 0.4 * (1 - u));
      break;
    }
    case ZS.windup: {
      const u = smooth(1 - clamp(z.t / z.def.windup, 0, 1));
      armsUp(p, z, u);
      break;
    }
    case ZS.recover: {
      const u = clamp(z.t / 0.28, 0, 1);
      armsUp(p, z, -0.45 * u);
      p.add(B.chest, 0.35 * u);
      break;
    }
    case ZS.stagger:
      p.add(B.chest, -0.55).add(B.head, -0.5).add(B.pelvis, -0.15);
      p.add(B.uArmL, 0.5, 0, 0.5).add(B.uArmR, 0.5, 0, -0.5);
      break;
    case ZS.cast: {
      const u = Math.sin(time * 18) * 0.05;
      p.add(B.chest, -0.5 + u).add(B.head, -0.25);
      if (z.def.boss) p.set(B.uArmL, -2.7, 0, 0.35).set(B.uArmR, -2.7, 0, -0.35).set(B.fArmL, -0.35).set(B.fArmR, -0.35);
      p.glow = 2.2;
      break;
    }
    case ZS.charge:
      p.add(B.chest, 0.45).set(B.uArmL, 0.7, 0, 0.4).set(B.uArmR, 0.7, 0, -0.4);
      break;
    default:
      break;
  }
}

function armsUp(p: Pose, z: Zombie, u: number): void {
  const both = z.def.boss || z.kind === 'brute' || z.kind === 'pret';
  const up = (k: number): number => lerp(-1.3, -2.75, k);
  p.set(B.uArmL, up(u), 0, 0.15).set(B.fArmL, -0.5 + u * 0.2);
  p.set(B.uArmR, up(both ? u : u * 0.5), 0, -0.15).set(B.fArmR, -0.5 + u * 0.2);
  p.add(B.chest, -0.3 * u);
}

function poseKrasue(p: Pose, z: Zombie, time: number): void {
  const t = time + z.seed * 9;
  const rise = z.state === ZS.rise ? clamp(z.t / 1.8, 0, 1) : 0;
  p.y = 0.35 + Math.sin(t * 2.3) * 0.16 - rise * 2.6;
  const mv = clamp(z.moving / 4, 0, 1.4);
  p.pitch = mv * 0.3;
  p.set(B.head, -0.15 + Math.sin(t * 2.9) * 0.08, Math.sin(t * 1.3) * 0.2, Math.sin(t * 1.9) * 0.08);
  const sway = (b: number, o: number, a: number): void => {
    p.set(b, Math.sin(t * 3.1 + o) * a + mv * 0.5, 0, Math.cos(t * 2.6 + o) * a);
  };
  sway(B.chest, 0, 0.1);
  sway(B.pelvis, 1, 0.08);
  sway(B.uArmL, 1, 0.3); sway(B.uArmR, 2, 0.3); sway(B.thighL, 3, 0.3); sway(B.thighR, 4, 0.3);
  sway(B.fArmL, 2, 0.5); sway(B.fArmR, 3, 0.5); sway(B.shinL, 4, 0.5); sway(B.shinR, 5, 0.5);
  sway(B.aux, 2, 0.16);
  p.glow = 0.85 + Math.sin(t * 7) * 0.25;
  if (z.state === ZS.cast) {
    p.glow = 2.6;
    p.add(B.head, -0.5);
  } else if (z.state === ZS.charge) p.pitch = 0.9;
  else if (z.state === ZS.windup) p.add(B.head, -0.6);
}

export interface Corpse {
  kind: ZombieKind;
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
  /** 1 = หงายหลัง, -1 = คว่ำหน้า */
  dir: number;
  spin: number;
  head: boolean;
  arm: number;
  char: number;
  shock: number;
  tint: number;
}

export const CORPSE_LIFE = 11;

export function poseCorpse(p: Pose, c: Corpse): void {
  const u = smooth(c.t / 0.42);
  const s = c.seed;
  p.x = c.x;
  p.z = c.z;
  p.yaw = c.yaw;
  p.scale = c.scale;
  p.pitch = -c.dir * (Math.PI / 2) * u;
  p.y = c.y + 0.13 * c.scale * u - smooth((c.t - CORPSE_LIFE + 2.2) / 2.2) * 0.9 * c.scale;
  p.char = c.char;
  p.glow = Math.max(0, 1 - c.t * 1.6);
  p.shock = c.shock > c.t ? 1 : 0;
  p.tint = c.tint;
  const f = u * (0.5 + s * 0.5);
  p.set(B.uArmL, -1.2 * f * (s > 0.5 ? 1 : -0.3), 0, 0.5 + s * 0.9 * u).set(B.fArmL, -0.7 * f);
  p.set(B.uArmR, -1.4 * f * (s < 0.4 ? 1 : 0.2), 0, -0.5 - (1 - s) * 0.9 * u).set(B.fArmR, -0.5 * f);
  p.set(B.thighL, -0.5 * f * s, 0, 0.16 * u).set(B.shinL, 0.9 * f * s);
  p.set(B.thighR, -0.7 * f * (1 - s), 0, -0.18 * u).set(B.shinR, 1.1 * f * (1 - s));
  p.set(B.head, c.dir * 0.3 * u, (s - 0.5) * 1.4 * u, 0).set(B.chest, 0, (s - 0.5) * 0.5 * u);
  if (c.head) p.s[B.head] = 0.001;
  if (c.arm === 1) p.s[B.uArmL] = 0.001;
  if (c.arm === 2) p.s[B.uArmR] = 0.001;
}

/** สถานะแอนิเมชันที่ต้องจำข้ามเฟรมของผู้เล่นหนึ่งคน */
export interface PlayerAnim { legYaw: number; down: number; speed: number }
export const playerAnim = (): PlayerAnim => ({ legYaw: 0, down: 0, speed: 0 });

export function posePlayer(p: Pose, q: Player, a: PlayerAnim, tint: number, time: number, dt: number): void {
  const d = WEAPONS[q.weapon];
  const v = Math.hypot(q.vx, q.vz);
  a.speed += (v - a.speed) * damp(12, dt);
  const k = clamp(a.speed / 5.5, 0, 1.3);
  // ขาหันตามทางเดิน ลำตัวหันตามเป้า; เดินถอยหลังเมื่อสวนทาง
  let rel = v > 0.4 ? wrapAngle(Math.atan2(q.vx, q.vz) - q.aim) : 0;
  let back = 1;
  if (Math.abs(rel) > 1.75) {
    rel = wrapAngle(rel + Math.PI);
    back = -1;
  }
  a.legYaw += (rel - a.legYaw) * damp(12, dt);
  const ph = q.phase * 2.1 * back;
  const sn = Math.sin(ph);
  const cs = Math.cos(ph);

  p.x = q.x;
  p.z = q.z;
  p.yaw = q.aim + a.legYaw;
  p.scale = 1.02;
  p.tint = tint;
  p.flash = clamp(0.35 - q.hurtT, 0, 0.35) * 2;
  if (q.adren) p.shock = 0.25;
  p.bob = -0.03 + Math.abs(cs) * 0.05 * k;
  p.set(B.thighL, -sn * 0.85 * k - 0.1, 0, 0.05).set(B.thighR, sn * 0.85 * k - 0.1, 0, -0.05);
  p.set(B.shinL, Math.max(0, cs * back) * 1.15 * k + 0.18).set(B.shinR, Math.max(0, -cs * back) * 1.15 * k + 0.18);
  p.set(B.pelvis, 0.06 * k, 0, 0);
  p.set(B.chest, 0.12 + 0.05 * k, -a.legYaw, 0);
  p.set(B.head, -0.1, 0, 0);

  const kick = Math.max(0, 1 - q.shotT * 11);
  if (d.slot === 'melee') {
    const dur = 0.34;
    const u = q.swingT / dur;
    if (u < 1) {
      // เหวี่ยงจากขวาไปซ้าย
      const sw = smooth(u * 1.25);
      p.add(B.chest, 0.15, lerp(-0.9, 0.85, sw));
      p.set(B.uArmR, -1.45, lerp(-0.9, 0.9, sw), -0.1).set(B.fArmR, -0.2);
    } else p.set(B.uArmR, -0.75, 0, -0.25).set(B.fArmR, -1.2);
    p.set(B.uArmL, -0.7, 0, 0.3).set(B.fArmL, -1.3);
  } else if (d.slot === 'secondary') {
    const twin = q.weapon === 'uzi';
    p.set(B.uArmR, -1.36 - kick * 0.25, twin ? 0 : 0.2, 0).set(B.fArmR, -0.12);
    p.set(B.uArmL, -1.36 - (twin ? kick * 0.25 : 0), twin ? 0 : -0.42, 0).set(B.fArmL, -0.12);
  } else {
    p.set(B.uArmR, -0.62 + kick * 0.16, 0.25, -0.22).set(B.fArmR, -1.05);
    p.set(B.uArmL, -1.12 + kick * 0.1, -0.5, 0.05).set(B.fArmL, -0.5);
    p.add(B.chest, -kick * 0.06, 0.12);
  }
  if (q.reloading) {
    const r = Math.sin(time * 9);
    p.set(B.uArmL, -0.95 + r * 0.25, -0.5, 0.1).set(B.fArmL, -1.15 - r * 0.3);
    p.add(B.head, 0.25);
  }
  // ตีใกล้ทั้งที่ถือปืนอยู่
  if (d.slot !== 'melee' && q.swingT < 0.3) {
    const sw = smooth(q.swingT / 0.26);
    p.add(B.chest, 0.15, lerp(0.8, -0.7, sw));
    p.set(B.uArmL, -1.4, lerp(0.9, -0.7, sw), 0).set(B.fArmL, -0.2);
  }

  a.down += ((q.state === 'up' ? 0 : 1) - a.down) * damp(7, dt);
  if (a.down > 0.02) {
    const u = a.down;
    p.pitch = (Math.PI / 2) * 0.96 * u;
    p.yaw = q.aim;
    p.y = 0.16 * u;
    const cr = Math.sin(time * 3) * 0.3 * clamp(v, 0, 1);
    p.set(B.uArmL, lerp(-1, -2.6 + cr, u), 0, 0.25).set(B.uArmR, lerp(-1, -2.3 - cr, u), 0, -0.25);
    p.set(B.fArmL, -0.5).set(B.fArmR, -0.5).set(B.head, -0.6 * u).set(B.chest, -0.1 * u);
    p.set(B.thighL, 0.1 + cr * 0.4, 0, 0.1).set(B.thighR, -0.05 - cr * 0.4, 0, -0.1);
    if (q.state === 'dead') p.char = 0.4;
  }
}
