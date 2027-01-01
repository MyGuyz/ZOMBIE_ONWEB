import * as THREE from 'three';
import type { WeaponId } from '../config/weapons.ts';
import { Parts } from './parts.ts';

/** โมเดลอาวุธ: แกนยาวชี้ +z จุดกำเนิดอยู่ที่ด้ามจับ */

const STEEL = 0x3a3f45;
const DARK = 0x1d1f22;
const WOOD = 0x7a4a24;
const CHROME = 0xa9b0b6;
const A = { ao: false } as const;

export function weaponGeometry(id: WeaponId): THREE.BufferGeometry {
  const p = new Parts();
  const rod = (r: number, len: number, y: number, z: number, c: number, seg = 8): Parts => p.cyl(r, r, len, 0, y, z, c, { rx: Math.PI / 2, seg, ao: false });
  switch (id) {
    case 'mp5':
      p.box(0.055, 0.09, 0.4, 0, 0.05, 0.1, DARK, A).box(0.045, 0.11, 0.05, 0, -0.04, -0.02, DARK, { rx: 0.25, ao: false });
      p.box(0.035, 0.2, 0.055, 0, -0.07, 0.16, STEEL, { rx: -0.22, ao: false }).box(0.06, 0.07, 0.19, 0, 0.045, 0.36, 0x26292c, A);
      rod(0.014, 0.16, 0.055, 0.52, STEEL);
      p.box(0.03, 0.035, 0.24, 0, 0.05, -0.22, STEEL, A).box(0.035, 0.12, 0.03, 0, 0.02, -0.34, DARK, A).box(0.02, 0.03, 0.03, 0, 0.115, 0.02, STEEL, A);
      break;
    case 'spas':
      p.box(0.06, 0.1, 0.34, 0, 0.05, 0.08, 0x2b2e31, A).box(0.05, 0.13, 0.06, 0, -0.05, -0.05, DARK, { rx: 0.3, ao: false });
      rod(0.022, 0.62, 0.075, 0.52, STEEL);
      rod(0.02, 0.5, 0.028, 0.46, DARK);
      p.box(0.075, 0.07, 0.2, 0, 0.03, 0.42, 0x15171a, A).box(0.04, 0.05, 0.28, 0, 0.055, -0.22, STEEL, A).box(0.045, 0.14, 0.035, 0, 0.02, -0.36, DARK, A);
      break;
    case 'ak':
      p.box(0.055, 0.09, 0.36, 0, 0.05, 0.08, STEEL, A).box(0.045, 0.12, 0.05, 0, -0.05, -0.04, WOOD, { rx: 0.3, ao: false });
      p.box(0.035, 0.13, 0.065, 0, -0.04, 0.17, 0x6b3a1c, { rx: -0.2, ao: false }).box(0.034, 0.12, 0.06, 0, -0.13, 0.215, 0x6b3a1c, { rx: -0.5, ao: false });
      p.box(0.06, 0.07, 0.22, 0, 0.045, 0.37, WOOD, A);
      rod(0.013, 0.34, 0.06, 0.62, DARK);
      rod(0.014, 0.28, 0.092, 0.42, STEEL);
      p.box(0.014, 0.06, 0.02, 0, 0.1, 0.74, DARK, A).wedge(0.045, 0.1, 0.3, 1, 1, 0, 0.02, -0.25, WOOD, { ...A, rx: 0.12 });
      break;
    case 'm249':
      p.box(0.08, 0.12, 0.46, 0, 0.05, 0.1, 0x2c2f2a, A).box(0.045, 0.12, 0.05, 0, -0.06, -0.05, DARK, { rx: 0.3, ao: false });
      p.box(0.16, 0.15, 0.17, 0.03, -0.07, 0.17, 0x4a5238, A).box(0.06, 0.03, 0.12, 0.075, 0.07, 0.16, 0xc9a13a, A);
      rod(0.018, 0.5, 0.07, 0.62, STEEL);
      rod(0.034, 0.24, 0.07, 0.5, DARK);
      p.box(0.012, 0.012, 0.3, 0.06, 0.0, 0.6, STEEL, { ry: 0.12, ao: false }).box(0.012, 0.012, 0.3, -0.06, 0.0, 0.6, STEEL, { ry: -0.12, ao: false });
      p.box(0.055, 0.13, 0.27, 0, 0.02, -0.26, DARK, A).box(0.02, 0.05, 0.14, 0, 0.15, 0.12, STEEL, A);
      break;
    case 'bangfai': {
      // กระบอกไม้ไผ่พันเทปแดงทอง หัวพญานาค
      rod(0.085, 0.95, 0.1, 0.16, 0xb98a3e, 12);
      for (const z of [-0.2, 0.05, 0.3, 0.52]) rod(0.092, 0.05, 0.1, z, 0xc8202a, 12);
      rod(0.097, 0.03, 0.1, 0.6, 0xffcf3a, 12);
      p.add(cone(0.06, 0.2), 0, 0.1, 0.72, 0xe02a30, { rx: Math.PI / 2, glow: 0.25 });
      for (let i = 0; i < 4; i++) p.box(0.012, 0.09, 0.11, 0, 0.22 - i * 0.006, 0.42 - i * 0.14, 0x1f9d55, { rx: 0.5, ao: false });
      p.box(0.045, 0.14, 0.05, 0, -0.05, 0, WOOD, { rx: 0.2, ao: false }).box(0.045, 0.12, 0.05, 0, -0.04, 0.3, WOOD, A);
      break;
    }
    case 'm1911':
      p.box(0.036, 0.045, 0.24, 0, 0.055, 0.08, CHROME, A).box(0.034, 0.03, 0.18, 0, 0.022, 0.07, STEEL, A).box(0.036, 0.13, 0.055, 0, -0.045, -0.015, WOOD, { rx: 0.22, ao: false });
      break;
    case 'magnum':
      rod(0.019, 0.26, 0.06, 0.19, CHROME);
      p.box(0.024, 0.03, 0.24, 0, 0.035, 0.18, CHROME, A);
      rod(0.036, 0.085, 0.045, 0.035, 0x8b9299, 10);
      p.box(0.036, 0.14, 0.055, 0, -0.045, -0.05, WOOD, { rx: 0.4, ao: false }).box(0.014, 0.03, 0.02, 0, 0.09, -0.02, STEEL, A);
      break;
    case 'uzi':
      for (const x of [0, 0.42]) {
        p.box(0.05, 0.07, 0.25, x, 0.05, 0.05, DARK, A).box(0.04, 0.22, 0.045, x, -0.07, 0.03, STEEL, A);
        p.cyl(0.014, 0.014, 0.1, x, 0.055, 0.21, STEEL, { rx: Math.PI / 2, seg: 7, ao: false });
      }
      break;
    case 'knife':
      p.box(0.028, 0.035, 0.13, 0, 0, 0, DARK, A).box(0.05, 0.05, 0.016, 0, 0, 0.07, STEEL, A).wedge(0.01, 0.045, 0.24, 0.2, 0.86, 0, 0.004, 0.2, 0xdde3e8, A);
      break;
    case 'eto':
      p.cyl(0.02, 0.024, 0.2, 0, 0, 0, WOOD, { rx: Math.PI / 2, seg: 7, ao: false }).box(0.012, 0.15, 0.36, 0, -0.03, 0.29, 0xb9c0c6, A).box(0.008, 0.02, 0.36, 0, -0.112, 0.29, 0xf2f6f8, A);
      break;
    case 'axe':
      p.cyl(0.02, 0.024, 0.85, 0, 0, 0.25, WOOD, { rx: Math.PI / 2, seg: 7, ao: false }).box(0.05, 0.1, 0.12, 0, 0, 0.64, 0xc8202a, A);
      p.wedge(0.035, 0.17, 0.2, 0.2, 1.35, 0, -0.13, 0.64, 0xc3c9ce, { ...A, rz: Math.PI }).box(0.04, 0.12, 0.05, 0, 0.1, 0.64, 0xc8202a, A);
      break;
  }
  return p.build();
}

const cone = (r: number, h: number): THREE.BufferGeometry => new THREE.ConeGeometry(r, h, 10);
