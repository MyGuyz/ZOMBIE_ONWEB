/** ตารางอาวุธทั้งหมด — ปรับสมดุลปืนที่ไฟล์นี้ไฟล์เดียว */

export type Slot = 'primary' | 'secondary' | 'melee';

export type WeaponId =
  | 'm4' | 'mp5' | 'spas' | 'ak' | 'awm' | 'm249' | 'flame' | 'bangfai'
  | 'm1911' | 'magnum' | 'uzi'
  | 'knife' | 'eto' | 'bat' | 'axe';

export interface WeaponDef {
  id: WeaponId;
  name: string;
  slot: Slot;
  price: number;
  desc: string;
  /** ดาเมจต่อนัด (หรือต่อเม็ดลูกปราย) */
  dmg: number;
  /** นัดต่อวินาที */
  rate: number;
  auto: boolean;
  pellets: number;
  /** ความกระจายพื้นฐาน (เรเดียน) และส่วนที่เพิ่มต่อนัดจากแรงถีบ */
  spread: number;
  bloom: number;
  range: number;
  speed: number;
  mag: number;
  /** กระสุนสำรองสูงสุด (0 = ไม่จำกัด) */
  reserve: number;
  reload: number;
  /** เติมทีละนัด (ลูกซอง) */
  shellReload: boolean;
  pierce: number;
  knock: number;
  shake: number;
  /** จรวด: รัศมีระเบิด */
  blast: number;
  /** ติดไฟให้เป้าหมาย: ดาเมจต่อวินาที (0 = ไม่ติด) */
  burn: number;
  /** ราคากระสุนเต็มสำรอง */
  ammoPrice: number;
  /** ระยะ/มุมฟัน สำหรับตีใกล้ */
  arc: number;
  /** ความยาวโมเดลจากมือถึงปากกระบอก */
  muzzle: number;
}

const base: Omit<WeaponDef, 'id' | 'name' | 'slot' | 'price' | 'desc'> = {
  dmg: 20, rate: 5, auto: true, pellets: 1, spread: 0.03, bloom: 0.02, range: 24, speed: 62,
  mag: 30, reserve: 0, reload: 1.4, shellReload: false, pierce: 0, knock: 1.6, shake: 0.12,
  blast: 0, burn: 0, ammoPrice: 0, arc: 0, muzzle: 0.75,
};

export const WEAPONS: Record<WeaponId, WeaponDef> = {
  m4: {
    ...base, id: 'm4', name: 'M4A1', slot: 'primary', price: 800,
    desc: 'ไรเฟิลสมดุล แม่น ถีบน้อย มีไฟฉายติดราง',
    dmg: 25, rate: 11.5, spread: 0.02, bloom: 0.011, range: 27, speed: 74, mag: 30, reserve: 210, reload: 1.5,
    knock: 1.8, shake: 0.14, ammoPrice: 150, muzzle: 1.0,
  },
  mp5: {
    ...base, id: 'mp5', name: 'MP5', slot: 'primary', price: 500,
    desc: 'ยิงรัว คุมง่าย เหมาะกับฝูง Runner',
    dmg: 17, rate: 13, spread: 0.045, bloom: 0.012, mag: 30, reserve: 210, reload: 1.35,
    knock: 1.2, shake: 0.1, ammoPrice: 120, muzzle: 0.72,
  },
  spas: {
    ...base, id: 'spas', name: 'SPAS-12', slot: 'primary', price: 900,
    desc: 'ลูกปราย 9 เม็ด ระยะประชิดกวาดทั้งแถว',
    dmg: 19, rate: 1.55, auto: true, pellets: 9, spread: 0.17, bloom: 0, range: 13, mag: 8, reserve: 56,
    reload: 0.42, shellReload: true, pierce: 1, knock: 5.5, shake: 0.42, ammoPrice: 170, muzzle: 0.95,
  },
  ak: {
    ...base, id: 'ak', name: 'AK-47', slot: 'primary', price: 1500,
    desc: 'หนักแน่น เจาะทะลุ 1 ตัว',
    dmg: 36, rate: 9.2, spread: 0.028, bloom: 0.02, range: 27, speed: 72, mag: 30, reserve: 180,
    reload: 1.75, pierce: 1, knock: 2.4, shake: 0.18, ammoPrice: 190, muzzle: 0.98,
  },
  awm: {
    ...base, id: 'awm', name: 'AWM', slot: 'primary', price: 2400,
    desc: 'สไนเปอร์ นัดเดียวทะลุทั้งแถว เจาะบอสหนัก',
    dmg: 340, rate: 0.95, auto: false, spread: 0.002, bloom: 0, range: 40, speed: 120, mag: 5, reserve: 35,
    reload: 2.2, pierce: 7, knock: 9, shake: 0.5, ammoPrice: 300, muzzle: 1.25,
  },
  flame: {
    ...base, id: 'flame', name: 'FLAMETHROWER', slot: 'primary', price: 2700,
    desc: 'พ่นไฟระยะใกล้ เผาทั้งฝูงให้ลุกต่อเนื่อง',
    dmg: 11, rate: 18, spread: 0.13, bloom: 0, range: 8.5, speed: 15, mag: 90, reserve: 360, reload: 2.6,
    pierce: 9, knock: 0.35, shake: 0.03, burn: 26, ammoPrice: 300, muzzle: 1.0,
  },
  m249: {
    ...base, id: 'm249', name: 'M249', slot: 'primary', price: 3000,
    desc: 'ปืนกลสายพาน 100 นัด ยิงยาวไม่ต้องหยุด',
    dmg: 33, rate: 14, spread: 0.06, bloom: 0.008, range: 26, speed: 72, mag: 100, reserve: 400,
    reload: 3.4, pierce: 1, knock: 2.6, shake: 0.2, ammoPrice: 320, muzzle: 1.1,
  },
  bangfai: {
    ...base, id: 'bangfai', name: 'BANG FAI', slot: 'primary', price: 3600,
    desc: 'บั้งไฟดัดแปลง ระเบิดวงกว้าง ระวังโดนตัวเอง',
    dmg: 190, rate: 1.1, auto: false, spread: 0.02, bloom: 0, range: 30, speed: 24, mag: 3, reserve: 18,
    reload: 2.3, knock: 9, shake: 0.5, blast: 4.4, ammoPrice: 380, muzzle: 1.0,
  },
  m1911: {
    ...base, id: 'm1911', name: 'M1911', slot: 'secondary', price: 0,
    desc: 'ปืนพกคู่ใจ กระสุนไม่จำกัด',
    dmg: 25, rate: 5.5, auto: true, spread: 0.022, bloom: 0.025, mag: 10, reload: 1.05, knock: 1.8,
    shake: 0.13, muzzle: 0.5,
  },
  magnum: {
    ...base, id: 'magnum', name: 'MAGNUM .44', slot: 'secondary', price: 750,
    desc: 'นัดเดียวจบ เจาะทะลุ 2 ตัว',
    dmg: 88, rate: 2.3, auto: true, spread: 0.012, bloom: 0.05, range: 28, speed: 78, mag: 6, reload: 1.7,
    pierce: 2, knock: 5, shake: 0.34, muzzle: 0.58,
  },
  uzi: {
    ...base, id: 'uzi', name: 'TWIN UZI', slot: 'secondary', price: 1100,
    desc: 'อูซี่คู่ พ่นกระสุนไม่จำกัด แต่กระจาย',
    dmg: 13, rate: 17, auto: true, spread: 0.095, bloom: 0.008, range: 19, mag: 48, reload: 1.7,
    knock: 1, shake: 0.1, muzzle: 0.5,
  },
  knife: {
    ...base, id: 'knife', name: 'KNIFE', slot: 'melee', price: 0,
    desc: 'มีดพก แทงไว',
    dmg: 48, rate: 2.6, range: 2.0, arc: 1.7, knock: 4, shake: 0.1,
  },
  eto: {
    ...base, id: 'eto', name: 'E-TO', slot: 'melee', price: 450,
    desc: 'อีโต้จากร้านก๋วยเตี๋ยว ฟันกว้างขึ้น',
    dmg: 82, rate: 2.2, range: 2.35, arc: 2.2, knock: 6, shake: 0.16,
  },
  bat: {
    ...base, id: 'bat', name: 'SPIKED BAT', slot: 'melee', price: 800,
    desc: 'ไม้เบสบอลตอกตะปู ตีทีกระเด็น',
    dmg: 115, rate: 1.9, range: 2.5, arc: 2.4, knock: 13, shake: 0.22,
  },
  axe: {
    ...base, id: 'axe', name: 'FIRE AXE', slot: 'melee', price: 1300,
    desc: 'ขวานดับเพลิง เหวี่ยงรอบตัว กระเด็นทั้งวง',
    dmg: 165, rate: 1.35, range: 2.8, arc: 3.4, knock: 10, shake: 0.3,
  },
};

export const WEAPON_IDS = Object.keys(WEAPONS) as WeaponId[];
export const SLOTS: Slot[] = ['primary', 'secondary', 'melee'];

export type GunTrack = 'dmg' | 'mag' | 'rel';
export const GUN_TRACKS: Record<GunTrack, { name: string; step: number; max: number; price: number; desc: string }> = {
  dmg: { name: 'ความแรง', step: 0.22, max: 5, price: 260, desc: 'ดาเมจ +22%' },
  mag: { name: 'แม็กกาซีน', step: 0.25, max: 4, price: 180, desc: 'ความจุ +25%' },
  rel: { name: 'รีโหลด', step: 0.16, max: 4, price: 160, desc: 'เร็วขึ้น 16%' },
};

export const gunTrackPrice = (t: GunTrack, lv: number, w: WeaponDef): number =>
  Math.round((GUN_TRACKS[t].price * (1 + lv * 0.85) * (1 + w.price / 4500)) / 10) * 10;
