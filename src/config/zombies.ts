/** ตารางสายพันธุ์ซอมบี้ — เพิ่มพันธุ์ใหม่: เพิ่มที่นี่ + รูปร่างใน render/bodies.ts + ท่าใน render/poses.ts */

export type ZombieKind =
  | 'walker' | 'runner' | 'brute' | 'spitter' | 'bloater' | 'golden'
  | 'titan' | 'pret' | 'krasue';

export interface ZombieDef {
  kind: ZombieKind;
  name: string;
  hp: number;
  speed: number;
  radius: number;
  dmg: number;
  /** ระยะเริ่มโจมตี (นับจากขอบตัว) */
  reach: number;
  windup: number;
  cooldown: number;
  coins: number;
  score: number;
  /** ตัวคูณแรงกระเด็น (0 = ผลักไม่ได้) */
  push: number;
  scale: number;
  boss: boolean;
  /** ระยะยิงพิษ (0 = ไม่มี) */
  spit: number;
}

const z = (d: Partial<ZombieDef> & Pick<ZombieDef, 'kind' | 'name' | 'hp' | 'speed'>): ZombieDef => ({
  radius: 0.42, dmg: 10, reach: 0.75, windup: 0.38, cooldown: 0.9, coins: 10, score: 100,
  push: 1, scale: 1, boss: false, spit: 0, ...d,
});

export const ZOMBIES: Record<ZombieKind, ZombieDef> = {
  walker: z({ kind: 'walker', name: 'Walker', hp: 62, speed: 2.1, dmg: 11 }),
  runner: z({ kind: 'runner', name: 'Runner', hp: 40, speed: 5.1, dmg: 8, windup: 0.24, cooldown: 0.65, coins: 13, score: 150, push: 1.3, scale: 0.96 }),
  brute: z({ kind: 'brute', name: 'Brute', hp: 460, speed: 2.35, radius: 0.72, dmg: 27, reach: 1.0, windup: 0.55, cooldown: 1.2, coins: 55, score: 600, push: 0.22, scale: 1.38 }),
  spitter: z({ kind: 'spitter', name: 'Spitter', hp: 78, speed: 2.5, dmg: 9, cooldown: 2.6, coins: 20, score: 250, spit: 10.5, scale: 1.02 }),
  bloater: z({ kind: 'bloater', name: 'Bloater', hp: 125, speed: 2.0, radius: 0.58, dmg: 12, coins: 20, score: 220, push: 0.6, scale: 1.1 }),
  golden: z({ kind: 'golden', name: 'Golden', hp: 260, speed: 5.6, dmg: 0, coins: 400, score: 2000, push: 0.3, scale: 0.94 }),
  titan: z({ kind: 'titan', name: 'TITAN', hp: 3600, speed: 2.7, radius: 1.25, dmg: 36, reach: 1.5, windup: 0.7, cooldown: 1.4, coins: 500, score: 6000, push: 0.02, scale: 2.35, boss: true }),
  pret: z({ kind: 'pret', name: 'เปรต', hp: 3000, speed: 3.3, radius: 0.85, dmg: 30, reach: 2.4, windup: 0.6, cooldown: 1.2, coins: 500, score: 6000, push: 0.03, scale: 2.5, boss: true }),
  krasue: z({ kind: 'krasue', name: 'กระสือ', hp: 2700, speed: 4.3, radius: 0.8, dmg: 24, reach: 1.1, windup: 0.4, cooldown: 1.0, coins: 500, score: 6000, push: 0.05, scale: 1.9, boss: true, spit: 13 }),
};

export const ZOMBIE_KINDS = Object.keys(ZOMBIES) as ZombieKind[];
export const KIND_INDEX = Object.fromEntries(ZOMBIE_KINDS.map((k, i) => [k, i])) as Record<ZombieKind, number>;

/** รัศมีและดาเมจตอน Bloater แตก */
export const BLOATER_BLAST = { r: 3.2, dmg: 95, playerDmg: 24 };
