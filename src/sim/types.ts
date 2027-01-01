import type { PickupKind } from '../config/balance.ts';
import type { DiffId, MissionKind } from '../config/extras.ts';
import type { MapId } from '../config/maps.ts';
import type { WeaponId } from '../config/weapons.ts';
import type { ZombieDef, ZombieKind } from '../config/zombies.ts';

export type Mode = 'wave' | 'endless';

/** สถานะซอมบี้ (ส่งผ่านเน็ต 4 บิต) */
export const ZS = { rise: 0, chase: 1, windup: 2, recover: 3, stagger: 4, cast: 5, charge: 6 } as const;
export type ZState = (typeof ZS)[keyof typeof ZS];

export interface Zombie {
  slot: number;
  gen: number;
  active: boolean;
  kind: ZombieKind;
  def: ZombieDef;
  x: number;
  z: number;
  a: number;
  /** ความเร็วกระเด็น */
  kx: number;
  kz: number;
  hp: number;
  maxHp: number;
  state: ZState;
  t: number;
  cd: number;
  cd2: number;
  flash: number;
  phase: number;
  /** ความเร็วจริงล่าสุด ใช้ทำแอนิเมชัน */
  moving: number;
  speed: number;
  target: number;
  think: number;
  los: boolean;
  atZone: boolean;
  seed: number;
  /** เครื่องลูกข่าย: ตำแหน่งเป้าหมายจาก snapshot */
  nx: number;
  nz: number;
  na: number;
  /** เครื่องลูกข่าย: ทายว่าตายแล้ว ซ่อนไว้จนเซิร์ฟเวอร์ยืนยัน */
  ghost: number;
  shock: number;
  move: number;
  /** ไฟลุก: เวลาที่เหลือ และใครเป็นคนจุด */
  burn: number;
  burnBy: number;
  /** ตัวหัวโจก 0 = ธรรมดา (ดู ELITE_NAMES) */
  elite: number;
  /** วินาทีที่หาทางไปไม่ได้ */
  stuck: number;
  /** จุดอ้างอิงวัดความคืบหน้า และเวลาที่เดินแต่ไม่ไปไหน */
  ax: number;
  az: number;
  still: number;
}

export type PState = 'up' | 'down' | 'dead';

export interface Player {
  id: number;
  name: string;
  x: number;
  z: number;
  vx: number;
  vz: number;
  aim: number;
  hp: number;
  maxHp: number;
  armor: number;
  weapon: WeaponId;
  state: PState;
  adren: boolean;
  reloading: boolean;
  /** มียันต์คืนชีพทำงานอยู่ตอนล้ม */
  selfRev: boolean;
  coins: number;
  score: number;
  kills: number;
  downs: number;
  /** ตัวจับเวลาแอนิเมชัน (วินาทีตั้งแต่เหตุการณ์ล่าสุด) */
  shotT: number;
  swingT: number;
  hurtT: number;
  dashT: number;
  /** กำลังแบกลังภารกิจ */
  carry: boolean;
  phase: number;
  /** เป้าหมาย interpolation ของผู้เล่นเครื่องอื่น */
  nx: number;
  nz: number;
  na: number;
}

export interface Bullet {
  on: boolean;
  x: number;
  z: number;
  px: number;
  pz: number;
  dx: number;
  dz: number;
  v: number;
  left: number;
  dmg: number;
  pierce: number;
  knock: number;
  owner: number;
  mine: boolean;
  w: WeaponId;
  blast: number;
  /** ติดไฟให้เป้าหมาย */
  burn: boolean;
  last: number;
  /** ลำดับเม็ดลูกปราย ใช้ลดเสียง/เอฟเฟกต์ซ้ำ */
  n: number;
}

export interface Pickup { id: number; kind: PickupKind; x: number; z: number; val: number; ttl: number; asked: number }
export interface Spit { x: number; z: number; sx: number; sz: number; tx: number; tz: number; t: number; dur: number; dmg: number; fire: boolean }
export interface Puddle { x: number; z: number; r: number; t: number; fire: boolean; tick: number }
export interface Nade { x: number; z: number; sx: number; sz: number; tx: number; tz: number; t: number; dur: number; owner: number }
export interface Tele { shape: 0 | 1; x: number; z: number; r: number; len: number; a: number; t: number; dur: number; dmg: number }
export interface PropState { hp: number; alive: boolean; alarm: number; alarmed: boolean }
export interface TrapState { t: number; cd: number; by: number }

/** ป้อมปืน: เครื่องเจ้าของเป็นคนเล็งและยิง */
export interface Turret { id: number; owner: number; x: number; z: number; a: number; ammo: number; cool: number; shotT: number }

/** จุดในภารกิจ s: 0 = รอ, 1 = มีคนแบกอยู่, 2 = เสร็จ */
export interface MissionPoint { x: number; z: number; s: 0 | 1 | 2; by: number }
export interface Mission { id: number; kind: MissionKind; pts: MissionPoint[]; k: number; t: number; dur: number; slot: number; gen: number }

export type PhaseName = 'prep' | 'fight' | 'over';
export interface Phase {
  name: PhaseName;
  wave: number;
  /** เวลานับถอยหลัง (prep) หรือเวลาของระดับ (endless) */
  t: number;
  /** ซอมบี้ที่ยังไม่เกิด */
  left: number;
  total: number;
  boss: boolean;
  time: number;
  /** ตัวคูณเงินชั่วคราว */
  bonusT: number;
}

export type BoomSrc = 'nade' | 'rocket' | 'barrel' | 'car' | 'bloat' | 'slam' | 'perk' | 'elite';
export type NewsId = 'supply' | 'golden' | 'siren' | 'boss' | 'zoneDown' | 'zoneUp' | 'goldenGone';

/** เหตุการณ์ที่ทุกเครื่องเห็นตรงกัน */
export type Ev =
  | { k: 'shot'; p: number; w: WeaponId; x: number; z: number; a: number; s: number }
  | { k: 'swing'; p: number; w: WeaponId; a: number }
  | { k: 'nade'; p: number; x: number; z: number; tx: number; tz: number }
  | { k: 'reload'; p: number; w: WeaponId }
  | { k: 'revive'; p: number; by: number }
  | { k: 'down'; p: number }
  | { k: 'dead'; p: number }
  | { k: 'back'; p: number }
  | { k: 'adren'; p: number }
  | { k: 'ping'; p: number; x: number; z: number }
  | { k: 'kill'; s: number; g: number; z: ZombieKind; by: number; x: number; y: number; a: number; dx: number; dz: number; f: number; e?: number }
  | { k: 'bite'; p: number; d: number; dx: number; dz: number; z: ZombieKind }
  | { k: 'boom'; x: number; z: number; r: number; d: number; by: number; src: BoomSrc }
  | { k: 'spit'; x: number; z: number; tx: number; tz: number; t: number; d: number; f: 0 | 1 }
  | { k: 'tele'; sh: 0 | 1; x: number; z: number; r: number; len: number; a: number; t: number; d: number }
  | { k: 'drop'; id: number; kind: PickupKind; x: number; z: number; v: number }
  | { k: 'take'; id: number; p: number }
  | { k: 'prop'; i: number; hp: number }
  | { k: 'alarm'; i: number }
  | { k: 'trap'; i: number; p: number }
  | { k: 'phase'; ph: Phase }
  | { k: 'news'; id: NewsId; x: number; z: number; z2?: ZombieKind }
  | { k: 'zonefix'; p: number }
  | { k: 'dash'; p: number; a: number }
  | { k: 'turret'; p: number; id: number; x: number; z: number; ammo: number }
  | { k: 'tshot'; p: number; id: number; a: number; s: number; n: number }
  | { k: 'tgone'; p: number; id: number }
  | { k: 'mission'; m: Mission | null }
  | { k: 'mstep'; p: number; kind: MissionKind; x: number; z: number; done: boolean }
  | { k: 'mdone'; ok: boolean; kind: MissionKind; x: number; z: number; c: number }
  | { k: 'over'; win: boolean };

/** เหตุการณ์เฉพาะเครื่องตัวเอง ใช้ทำภาพ/เสียงเท่านั้น */
export type Fx =
  | Ev
  | { k: 'impact'; x: number; z: number; dx: number; dz: number; on: 'flesh' | 'wall' | 'prop'; dmg: number; crit: boolean; w: WeaponId; mine: boolean; n: number }
  | { k: 'hurt'; d: number; dx: number; dz: number; armor: boolean }
  | { k: 'dry' }
  | { k: 'reloaded'; w: WeaponId }
  | { k: 'switch'; w: WeaponId }
  | { k: 'got'; kind: PickupKind; v: number }
  | { k: 'earn'; v: number }
  | { k: 'combo'; n: number }
  | { k: 'splash'; x: number; z: number; fire: boolean }
  | { k: 'slam'; x: number; z: number; r: number }
  | { k: 'adrenReady' }
  | { k: 'dashReady' }
  | { k: 'perkOffer' }
  | { k: 'perk'; id: string }
  | { k: 'arc'; x: number; z: number; tx: number; tz: number }
  | { k: 'bought' }
  | { k: 'denied' }
  | { k: 'drink' }
  | { k: 'zoneHit' }
  | { k: 'zombieHit'; slot: number; x: number; z: number; by: 'melee' | 'shock' | 'bullet'; dmg: number; crit: boolean; dx: number; dz: number }
  | { k: 'attack'; slot: number };

/** คำขอจากลูกข่ายถึงเครื่องเจ้าของห้อง */
export type Rq =
  | { k: 'hits'; h: number[] }
  | { k: 'hitprop'; i: number; d: number }
  | { k: 'boom'; x: number; z: number; r: number; d: number; src: BoomSrc }
  | { k: 'take'; id: number }
  | { k: 'trap'; i: number }
  | { k: 'zonefix' }
  | { k: 'mission'; i: number; a: 'use' | 'grab' | 'drop' }
  | { k: 'skip' };

export const KF = { crit: 1, boom: 2, shock: 4, melee: 8, burn: 16 } as const;

export interface StartInfo { mode: Mode; map: MapId; diff: DiffId }

export interface FullState extends StartInfo {
  ph: Phase;
  dead: number[];
  drops: { id: number; kind: PickupKind; x: number; z: number; v: number; ttl: number }[];
  zone: number;
  nextId: number;
  mission: Mission | null;
  turrets: Turret[];
}
