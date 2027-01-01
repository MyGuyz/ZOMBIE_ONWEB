/** ค่าสมดุลของระบบเสริม: ระดับความยาก ภารกิจ การ์ดพลัง ป้อมปืน ตัวหัวโจก พุ่งหลบ ไฟ */

/* ---------- ระดับความยาก ---------- */
export type DiffId = 'easy' | 'normal' | 'hard';
export const DIFF_IDS: readonly DiffId[] = ['easy', 'normal', 'hard'];
export const DIFFS: Record<DiffId, { name: string; desc: string; hp: number; dmg: number; count: number; speed: number; coins: number; score: number }> = {
  easy: { name: 'ชิล', desc: 'ซอมบี้น้อยและช้า เหมาะกับมือใหม่', hp: 0.8, dmg: 0.6, count: 0.75, speed: 0.92, coins: 1.15, score: 0.7 },
  normal: { name: 'ตึงมือ', desc: 'กำลังมันส์ ต้องช่วยกัน', hp: 1, dmg: 1, count: 1, speed: 1, coins: 1, score: 1 },
  hard: { name: 'นรก', desc: 'เยอะ เร็ว เจ็บ หัวโจกโผล่บ่อย คะแนนคูณ 1.6', hp: 1.25, dmg: 1.45, count: 1.35, speed: 1.1, coins: 1.05, score: 1.6 },
};

/* ---------- พุ่งหลบ ---------- */
export const DASH = { speed: 15.5, time: 0.2, cooldown: 1.5, iframe: 0.3, ramDmg: 110, ramR: 1.15 };

/* ---------- ไฟ ---------- */
export const BURN = { time: 3, tick: 0.25, flat: 16, pct: 0.055, boss: 55 };

/* ---------- ตัวหัวโจก ---------- */
export const ELITE_NAMES = ['', 'เกราะหนา', 'คลั่ง', 'ไฟลุก'] as const;
export const ELITE = {
  from: 4, chance: 0.035, perWave: 0.004, max: 0.11,
  /** ตัวคูณตามชนิด 1 เกราะหนา 2 คลั่ง 3 ไฟลุก */
  hp: [1, 3.6, 2.2, 2.4], speed: [1, 0.95, 1.5, 1.1], dmg: [1, 1.15, 1.35, 1.1],
  coins: 5, scale: 1.14, blast: { r: 3, dmg: 90, playerDmg: 20 },
  auraR: 1.7, auraDmg: 4,
};

/* ---------- ท่าพุ่งของซอมบี้ ---------- */
export const LEAP = { from: 3, min: 3.2, max: 6.8, speed: 12.5, time: 0.42, windup: 0.32, cd: 4.5 };
export const BRUTE_CHARGE = { from: 6, min: 4, max: 10, cd: 7 };

/* ---------- ป้อมปืน ---------- */
export const TURRET = { price: 650, carry: 2, perPlayer: 3, range: 13, rate: 6, dmg: 20, perWave: 0.07, ammo: 260, turn: 7 };

/* ---------- ภารกิจ ---------- */
export type MissionKind = 'hold' | 'gens' | 'haul' | 'hunt';
export const MISSIONS: Record<MissionKind, { name: string; how: string; time: number }> = {
  hold: { name: 'ยึดจุดส่งสัญญาณ', how: 'ยืนในวงจนเต็ม ยิ่งหลายคนยิ่งไว', time: 80 },
  gens: { name: 'เปิดเครื่องปั่นไฟ', how: 'กดค้างที่เครื่องให้ครบทุกตัว', time: 85 },
  haul: { name: 'ขนลังเสบียง', how: 'แบกลังกลับจุดปลอดภัย', time: 100 },
  hunt: { name: 'ล่าหัวโจก', how: 'ฆ่าตัวที่มีเครื่องหมายก่อนหมดเวลา', time: 70 },
};
export const MISSION = {
  from: 2, delay: 7, holdR: 4.2, holdTime: 24, perMate: 0.5, points: 3, useTime: 2.4, grabTime: 0.8, carrySlow: 0.84,
  coins: 140, coinsPerWave: 30, score: 1500, failHorde: 7, trickle: 1.3, minDist: 11, maxDist: 34,
};

/* ---------- การ์ดพลัง ---------- */
export type PerkId = 'vamp' | 'boom' | 'fire' | 'chain' | 'pierce' | 'skull' | 'rage' | 'hands' | 'ram' | 'tough' | 'rich' | 'tower' | 'plate';
export interface PerkDef { name: string; desc: string; max: number }
export const PERKS: Record<PerkId, PerkDef> = {
  vamp: { name: 'ดูดเลือด', desc: 'ฆ่าหนึ่งตัว ฟื้นเลือด 1.5', max: 3 },
  boom: { name: 'ศพระเบิด', desc: 'ฆ่าแล้วมีโอกาส 12% ที่ศพระเบิดใส่ฝูง', max: 3 },
  fire: { name: 'กระสุนเพลิง', desc: 'ยิงโดนมีโอกาส 12% ติดไฟ', max: 3 },
  chain: { name: 'สายฟ้าแลบ', desc: 'ยิงโดนมีโอกาส 9% ช็อตต่อไปอีก 3 ตัว', max: 3 },
  pierce: { name: 'หัวเจาะ', desc: 'กระสุนทะลุเพิ่ม 1 ตัว', max: 2 },
  skull: { name: 'เจาะกะโหลก', desc: 'คริติคอล +5% และแรงขึ้นอีกครึ่งเท่า', max: 3 },
  rage: { name: 'หมาจนตรอก', desc: 'เลือดต่ำกว่าครึ่ง ยิงแรงขึ้น 40%', max: 2 },
  hands: { name: 'มือไว', desc: 'รีโหลดไวขึ้น 25% ยิงรัวขึ้น 8%', max: 3 },
  ram: { name: 'พุ่งชน', desc: 'พุ่งหลบแล้วชนฝูงกระเด็น พุ่งได้ถี่ขึ้น', max: 2 },
  tough: { name: 'ใจสู้', desc: 'เลือดฟื้นเองไวขึ้น และฟื้นได้มากขึ้น', max: 2 },
  rich: { name: 'หัวการค้า', desc: 'ได้เงินเพิ่ม 20%', max: 3 },
  tower: { name: 'ช่างกล', desc: 'ป้อมปืนแรงขึ้น 60% กระสุนเพิ่มครึ่งหนึ่ง และได้ป้อมฟรี 1 ตัว', max: 2 },
  plate: { name: 'เสื้อสำรอง', desc: 'ได้เกราะ 40 ทันที และทุกครั้งที่จบเวฟ', max: 2 },
};
export const PERK_IDS = Object.keys(PERKS) as PerkId[];
export const PERK = {
  vamp: 1.5, boom: 0.12, boomR: 2.7, boomDmg: 70, boomPerWave: 10, fire: 0.12, chain: 0.09, chainN: 3, chainR: 4.5, chainDmg: 0.6,
  crit: 0.05, critMul: 0.5, rage: 0.4, reload: 0.25, rate: 0.08, ramCd: 0.25, coins: 0.2, towerDmg: 0.6, towerAmmo: 0.5, plate: 40,
};
