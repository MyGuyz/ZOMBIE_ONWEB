import type { WeaponId } from '../config/weapons.ts';

/** ท่าถืออาวุธ: ตำแหน่งปืนเทียบหน้าอก และจุดวางข้อมือ (แกนปืน: +z = ปากกระบอก, 0 = ด้ามจับ) */
export interface Hold {
  x: number; y: number; z: number;
  /** ปากกระบอกเชิดตอนยิง (เรเดียน) และระยะถีบถอยหลัง (เมตร) */
  climb: number; push: number;
  right: readonly [number, number, number];
  left: readonly [number, number, number] | null;
  mag: readonly [number, number, number];
  /** ใช้สองมือตอนฟัน */
  two?: boolean;
}
const rifle = (left: number, climb: number, push: number, o: Partial<Hold> = {}): Hold => ({
  x: -0.1, y: 0.1, z: 0.34, climb, push, right: [-0.02, -0.06, -0.08], left: [0.05, -0.03, left], mag: [0.04, -0.12, 0.1], ...o,
});
export const HOLDS: Record<WeaponId, Hold> = {
  m4: rifle(0.24, 0.035, 0.05),
  mp5: rifle(0.2, 0.03, 0.04),
  spas: rifle(0.26, 0.13, 0.13),
  ak: rifle(0.22, 0.05, 0.065),
  awm: rifle(0.2, 0.17, 0.16),
  m249: rifle(0.24, 0.03, 0.05, { y: 0.02 }),
  bangfai: rifle(0.24, 0.16, 0.18, { y: 0.14, x: -0.14 }),
  flame: rifle(0.27, 0.01, 0.02, { y: -0.06 }),
  m1911: { x: -0.03, y: 0.2, z: 0.5, climb: 0.22, push: 0.06, right: [-0.02, -0.04, -0.08], left: [0.04, -0.06, -0.05], mag: [0.03, -0.12, 0] },
  magnum: { x: -0.03, y: 0.2, z: 0.5, climb: 0.42, push: 0.09, right: [-0.02, -0.05, -0.1], left: [0.04, -0.07, -0.06], mag: [0.03, -0.06, 0.02] },
  uzi: { x: -0.18, y: 0.12, z: 0.48, climb: 0.1, push: 0.04, right: [-0.02, -0.04, -0.08], left: [0.38, -0.04, -0.08], mag: [0.34, -0.14, 0] },
  knife: { x: 0, y: 0, z: 0, climb: 0, push: 0, right: [0, -0.02, -0.06], left: null, mag: [0, 0, 0] },
  eto: { x: 0, y: 0, z: 0, climb: 0, push: 0, right: [0, -0.02, -0.04], left: null, mag: [0, 0, 0] },
  axe: { x: 0, y: 0, z: 0, climb: 0, push: 0, right: [0, -0.02, -0.02], left: [0.02, -0.02, 0.28], mag: [0, 0, 0], two: true },
  bat: { x: 0, y: 0, z: 0, climb: 0, push: 0, right: [0, -0.02, 0.0], left: [0.02, -0.02, -0.1], mag: [0, 0, 0], two: true },
};
