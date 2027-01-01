import { TURRET } from './extras.ts';
import type { ZombieKind } from './zombies.ts';

/** ค่าสมดุลทั่วไปของเกม — ผู้เล่น ร้านค้า เวฟ ดรอป */

export const MAX_PLAYERS = 4;
export const MAX_ZOMBIES = 120;
/** ซอมบี้ที่ยืนอยู่พร้อมกันสูงสุด (ไม่รวมบอส) */
export const ALIVE_CAP = 70;

export const PLAYER = {
  radius: 0.38,
  speed: 5.7,
  hp: 100,
  armorMax: 100,
  /** เกราะรับดาเมจแทนกี่ส่วน */
  armorAbsorb: 0.7,
  regenDelay: 7,
  regenRate: 4,
  iframe: 0.28,
  bleedout: 30,
  reviveTime: 2.6,
  reviveHp: 45,
  startCoins: 150,
  nadeMax: 5,
  nadeStart: 2,
};

export const NADE = { r: 4.6, dmg: 260, fuse: 0.95, range: 13 };
export const BARREL = { r: 5.0, dmg: 320, playerDmg: 30, hp: 30 };
export const CAR = { r: 5.2, dmg: 300, playerDmg: 34, hp: 360, alarm: 9 };

export const COMBO = { window: 3.6, step: 5, perStep: 0.1, maxBonus: 2 };
export const ADREN = { need: 100, time: 7.5, fire: 1.55, speed: 1.28, perKill: 3.6, perCoin: 0.055 };

export const ZONE = { hp: 700, hpPerWave: 90, repairDelay: 16, repairRate: 45 };

export const TRAP = { price: 150, time: 12, cooldown: 24, dps: 210, hw: 3.4, hd: 2.2 };
export const VENDING = { price: 60, heal: 35, cooldown: 12 };

export type UpgradeId = 'hp' | 'speed' | 'armor' | 'adren' | 'luck';
export const UPGRADES: Record<UpgradeId, { name: string; desc: string; max: number; price: number }> = {
  hp: { name: 'ร่างถึก', desc: 'พลังชีวิตสูงสุด +25', max: 5, price: 300 },
  speed: { name: 'ขาไว', desc: 'วิ่งเร็วขึ้น 6%', max: 4, price: 350 },
  armor: { name: 'หนังเหนียว', desc: 'รับดาเมจน้อยลง 7%', max: 5, price: 380 },
  adren: { name: 'เลือดเดือด', desc: 'เกจ Adrenaline เต็มไวขึ้น 20%', max: 4, price: 280 },
  luck: { name: 'ดวงดี', desc: 'โอกาสคริติคอล +4%', max: 5, price: 320 },
};
export const upgradePrice = (id: UpgradeId, lv: number): number =>
  Math.round((UPGRADES[id].price * (1 + lv * 0.8)) / 10) * 10;

export type SupplyId = 'ammo' | 'med' | 'armor' | 'nade' | 'zone' | 'self' | 'turret';
export const SUPPLIES: Record<SupplyId, { name: string; desc: string; price: number }> = {
  ammo: { name: 'กระสุนเต็มกระเป๋า', desc: 'เติมกระสุนอาวุธหลักที่ถืออยู่จนเต็ม', price: 0 },
  med: { name: 'ชุดปฐมพยาบาล', desc: 'ฟื้นพลังชีวิตเต็ม', price: 120 },
  armor: { name: 'เสื้อเกราะ', desc: 'เกราะ +50 ดูดซับดาเมจ 70%', price: 180 },
  nade: { name: 'ระเบิดมือ', desc: 'ระเบิดมือ +1 (พกได้ 5 ลูก)', price: 110 },
  turret: { name: 'ป้อมปืนอัตโนมัติ', desc: 'วางไว้ที่ไหนก็ยิงให้เอง จนกระสุนหมด (พกได้ 2)', price: TURRET.price },
  zone: { name: 'ซ่อมแนวกันชน', desc: 'แนวกันชนของจุดปลอดภัยกลับมาเต็ม', price: 250 },
  self: { name: 'ยันต์คืนชีพ', desc: 'ลุกขึ้นเองได้ 1 ครั้งเมื่อล้ม', price: 900 },
};

/* ---------- เวฟ ---------- */
export const WAVES_TO_WIN = 15;
export const PREP_TIME = 22;
export const FIRST_PREP = 9;
export const BOSS_EVERY = 5;
export const ENDLESS_LEVEL_TIME = 32;
export const ENDLESS_BOSS_EVERY = 5;
export const ENDLESS_RESPAWN = 30;

export const waveSize = (wave: number, players: number): number =>
  Math.round((11 + wave * 5.5) * (0.65 + players * 0.35));
export const hpScale = (wave: number, players: number): number =>
  (1 + (wave - 1) * 0.085) * (1 + (players - 1) * 0.12);
export const bossHpScale = (wave: number, players: number): number =>
  (0.55 + wave * 0.1) * (1 + (players - 1) * 0.65);
/** วินาทีระหว่างการเกิดแต่ละตัว */
export const spawnGap = (wave: number, players: number): number =>
  Math.max(0.16, 1.05 - wave * 0.055) / (0.7 + players * 0.3);
export const dmgScale = (wave: number): number => 1 + (wave - 1) * 0.035;
export const speedScale = (wave: number): number => Math.min(1.3, 1 + (wave - 1) * 0.018);

export function composition(wave: number): Partial<Record<ZombieKind, number>> {
  const c: Partial<Record<ZombieKind, number>> = { walker: Math.max(24, 100 - wave * 5) };
  if (wave >= 2) c.runner = Math.min(50, 10 + wave * 4);
  if (wave >= 3) c.spitter = Math.min(18, 3 + wave * 1.4);
  if (wave >= 4) c.bloater = Math.min(16, 2 + wave * 1.2);
  if (wave >= 4) c.brute = Math.min(14, wave * 0.9);
  return c;
}

/* ---------- ดรอป ---------- */
export type PickupKind = 'ammo' | 'med' | 'armor' | 'nade' | 'coins' | 'supply';
export const DROP_CHANCE = 0.115;
export const DROP_TABLE: Partial<Record<PickupKind, number>> = { ammo: 48, med: 19, armor: 9, nade: 8, coins: 16 };
export const PICKUP_TTL = 28;
export const PICKUP_INFO: Record<PickupKind, { name: string }> = {
  ammo: { name: 'กระสุน' },
  med: { name: 'ยา' },
  armor: { name: 'เกราะ' },
  nade: { name: 'ระเบิดมือ' },
  coins: { name: 'เงิน' },
  supply: { name: 'กล่องเสบียง' },
};
