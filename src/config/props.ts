/** สิ่งของในฉาก: ขนาดกล่องชน ความทนทาน และพฤติกรรม */

export type PropKind =
  | 'barrel' | 'taxi' | 'taxig' | 'sedan' | 'tuktuk' | 'crate' | 'sandbag' | 'jersey'
  | 'lamp' | 'pole' | 'tree' | 'planter' | 'stall' | 'vending' | 'dumpster' | 'panel'
  | 'tent' | 'container' | 'flood' | 'shrine' | 'pump' | 'foodtruck' | 'clock' | 'tires';

export interface PropDef {
  /** ครึ่งความกว้าง/ลึก ของกล่องชน (ถ้า r > 0 ใช้วงกลมแทน) */
  hw: number;
  hd: number;
  r: number;
  /** 0 = พังไม่ได้ */
  hp: number;
  /** ของเตี้ย: กระสุนผู้เล่นยิงข้ามได้ แต่ซอมบี้/น้ำพิษผ่านไม่ได้ */
  low: boolean;
  boom: 'none' | 'barrel' | 'car';
  /** พังแล้วดรอปของแน่นอน */
  loot: boolean;
}

const p = (d: Partial<PropDef>): PropDef => ({ hw: 0.5, hd: 0.5, r: 0, hp: 0, low: false, boom: 'none', loot: false, ...d });

export const PROPS: Record<PropKind, PropDef> = {
  barrel: p({ r: 0.42, hp: 30, boom: 'barrel' }),
  taxi: p({ hw: 1.0, hd: 2.15, hp: 360, boom: 'car' }),
  taxig: p({ hw: 1.0, hd: 2.15, hp: 360, boom: 'car' }),
  sedan: p({ hw: 1.0, hd: 2.15, hp: 360, boom: 'car' }),
  tuktuk: p({ hw: 0.75, hd: 1.4, hp: 170, boom: 'car' }),
  crate: p({ hw: 0.55, hd: 0.55, hp: 60, loot: true }),
  sandbag: p({ hw: 1.25, hd: 0.4, hp: 420, low: true }),
  jersey: p({ hw: 1.3, hd: 0.32, low: true }),
  lamp: p({ r: 0.16 }),
  pole: p({ r: 0.2 }),
  tree: p({ r: 0.32 }),
  planter: p({ hw: 0.9, hd: 0.45, low: true }),
  stall: p({ hw: 1.15, hd: 0.7, hp: 130, loot: true }),
  vending: p({ hw: 0.5, hd: 0.42 }),
  dumpster: p({ hw: 1.1, hd: 0.65 }),
  panel: p({ hw: 0.4, hd: 0.3 }),
  tent: p({ hw: 1.9, hd: 1.5 }),
  container: p({ hw: 1.3, hd: 3.0 }),
  flood: p({ r: 0.3 }),
  shrine: p({ r: 0.4 }),
  pump: p({ hw: 0.4, hd: 0.6, hp: 90, boom: 'barrel' }),
  foodtruck: p({ hw: 2.5, hd: 1.1 }),
  clock: p({ r: 1.5 }),
  tires: p({ r: 0.5, low: true }),
};
export const PROP_KINDS = Object.keys(PROPS) as PropKind[];
