import * as THREE from 'three';
import type { PropKind } from '../config/props.ts';
import { Parts } from './parts.ts';

/** โมเดลของในฉาก ปั้นจากรูปทรงพื้นฐาน กลิ่นอายถนนเมืองไทย */

function car(body: number, body2: number, taxi: boolean): Parts {
  const p = new Parts();
  p.box(1.84, 0.46, 4.2, 0, 0.55, 0, body);
  p.wedge(1.8, 0.16, 4.14, 0.95, 0.97, 0, 0.86, 0, body2);
  p.wedge(1.62, 0.5, 2.3, 0.82, 0.72, 0, 1.18, -0.2, 0x1a232b, { shift: -0.02 });
  p.wedge(1.36, 0.06, 1.66, 0.96, 0.96, 0, 1.45, -0.22, body2);
  // ฝากระโปรง กันชน ไฟ
  p.box(1.5, 0.03, 1.0, 0, 0.945, 1.42, body2).box(1.86, 0.2, 0.16, 0, 0.42, 2.1, 0x2a2c2f).box(1.86, 0.2, 0.16, 0, 0.42, -2.1, 0x2a2c2f);
  for (const x of [-0.66, 0.66]) {
    p.box(0.34, 0.14, 0.06, x, 0.66, 2.09, 0xfff0c8, { glow: 0.5 }).box(0.34, 0.13, 0.06, x, 0.68, -2.09, 0xd01818, { glow: 0.5 });
    p.box(0.1, 0.1, 0.18, x * 1.5, 0.98, 0.75, body);
    for (const z of [-1.32, 1.32]) {
      p.cyl(0.33, 0.33, 0.22, x * 1.3, 0.33, z, 0x141516, { rz: Math.PI / 2, seg: 14 });
      p.cyl(0.17, 0.17, 0.235, x * 1.3, 0.33, z, 0x9aa1a6, { rz: Math.PI / 2, seg: 8 });
    }
  }
  if (taxi) {
    p.box(0.56, 0.16, 0.2, 0, 1.57, -0.2, 0xffe25a, { glow: 0.9 });
    p.box(0.6, 0.05, 0.24, 0, 1.49, -0.2, 0x222222);
  }
  return p;
}

const BUILD: Record<PropKind, () => Parts> = {
  barrel: () => {
    const p = new Parts();
    p.cyl(0.36, 0.36, 1.0, 0, 0.5, 0, 0xc41e1e, { seg: 16 });
    for (const y of [0.05, 0.36, 0.66, 0.97]) p.cyl(0.385, 0.385, 0.05, 0, y, 0, 0x8e1414, { seg: 16 });
    p.cyl(0.33, 0.33, 0.02, 0, 1.0, 0, 0xe04a3a, { seg: 16, ao: false }).cyl(0.06, 0.06, 0.04, 0.16, 1.02, 0.08, 0x2a2a2a, { seg: 8 });
    p.cyl(0.372, 0.372, 0.2, 0, 0.51, 0, 0xffd21f, { seg: 16, glow: 0.25 });
    for (let i = 0; i < 8; i++) p.box(0.09, 0.2, 0.01, Math.sin(i * 0.785) * 0.374, 0.51, Math.cos(i * 0.785) * 0.374, 0x191919, { ry: i * 0.785, rz: 0.4, ao: false });
    return p;
  },
  taxi: () => car(0xe8338c, 0xe8338c, true),
  taxig: () => car(0x1f9d4d, 0xffd21f, true),
  sedan: () => car(0x8fa0ad, 0x9fb0bd, false),
  tuktuk: () => {
    const p = new Parts();
    p.box(1.2, 0.12, 2.5, 0, 0.42, 0, 0x1d4fb8).box(1.24, 0.5, 1.15, 0, 0.66, -0.68, 0x1d4fb8).box(1.0, 0.16, 0.5, 0, 0.84, -0.55, 0xb3121d).box(1.0, 0.44, 0.14, 0, 1.08, -0.84, 0xb3121d, { rx: -0.15 });
    p.wedge(0.9, 0.62, 0.5, 0.75, 0.5, 0, 0.72, 1.08, 0xffd21f).box(0.62, 0.34, 0.04, 0, 1.2, 1.02, 0x9fc4d8, { rx: -0.25 }).box(0.42, 0.13, 0.36, 0, 0.78, 0.25, 0x222428);
    for (const x of [-0.56, 0.56]) for (const z of [-1.12, 0.84]) p.box(0.045, 1.1, 0.045, x, 1.28, z, 0xd8dde0);
    p.wedge(1.36, 0.12, 2.3, 0.9, 0.95, 0, 1.86, -0.12, 0xffd21f).box(1.38, 0.05, 2.32, 0, 1.78, -0.12, 0xb3121d).box(0.4, 0.13, 0.08, 0, 1.96, 0.96, 0x1f9d4d, { glow: 1 });
    p.cyl(0.25, 0.25, 0.15, 0, 0.25, 1.1, 0x151617, { rz: Math.PI / 2, seg: 12 });
    for (const x of [-0.58, 0.58]) p.cyl(0.25, 0.25, 0.15, x, 0.25, -0.9, 0x151617, { rz: Math.PI / 2, seg: 12 });
    p.ball(0.09, 0, 0.82, 1.35, 0xfff0c8, { glow: 0.6 });
    for (let i = 0; i < 5; i++) p.ball(0.05, -0.3 + i * 0.15, 1.74, 1.05, [0xff5fa8, 0xffd21f, 0xffffff][i % 3]!);
    return p;
  },
  crate: () => {
    const p = new Parts();
    p.box(0.98, 0.9, 0.98, 0, 0.46, 0, 0x8a6236);
    for (const y of [0.08, 0.84]) for (const r of [0, Math.PI / 2]) p.box(1.06, 0.12, 1.06, 0, y, 0, 0xa87a48, { ry: r });
    for (const x of [-0.47, 0.47]) for (const z of [-0.47, 0.47]) p.box(0.13, 0.92, 0.13, x, 0.46, z, 0xa87a48);
    p.box(0.1, 0.02, 1.2, 0, 0.91, 0, 0xa87a48, { ry: 0.78 });
    return p;
  },
  sandbag: () => {
    const p = new Parts();
    for (let r = 0; r < 3; r++) for (let i = 0; i < 4 - (r % 2); i++) p.ball(0.3, -0.93 + i * 0.62 + (r % 2) * 0.31, 0.15 + r * 0.24, 0, r % 2 ? 0xa8976c : 0x9a8a62, { sy: 0.5, sz: 0.95, sx: 1.12 });
    return p;
  },
  jersey: () => {
    const p = new Parts();
    p.wedge(2.6, 0.34, 0.62, 1, 0.55, 0, 0.17, 0, 0xb9b5aa).wedge(2.6, 0.5, 0.34, 1, 0.62, 0, 0.58, 0, 0xc4c0b5);
    for (let i = 0; i < 5; i++) p.box(0.26, 0.16, 0.36, -1.04 + i * 0.52, 0.62, 0, i % 2 ? 0xf0f0ea : 0xd8232a, { ao: false });
    return p;
  },
  lamp: () => {
    const p = new Parts();
    p.cyl(0.14, 0.14, 0.3, 0, 0.15, 0, 0x4a5258, { seg: 8 }).cyl(0.07, 0.05, 4.2, 0, 2.2, 0, 0x5a646b, { seg: 8 }).box(0.9, 0.06, 0.06, 0.42, 4.25, 0.2, 0x5a646b, { ry: -0.5 });
    p.box(0.44, 0.08, 0.2, 0.85, 4.24, 0.44, 0x3c444a, { ry: -0.5 }).box(0.36, 0.03, 0.15, 0.85, 4.19, 0.44, 0xffe2b0, { ry: -0.5, glow: 3 });
    return p;
  },
  pole: () => {
    const p = new Parts();
    p.box(0.24, 5.0, 0.24, 0, 2.5, 0, 0x9a958a).box(1.5, 0.1, 0.1, 0, 4.7, 0, 0x6e5a42).box(1.2, 0.1, 0.1, 0, 4.3, 0, 0x6e5a42);
    for (const x of [-0.65, -0.25, 0.25, 0.65]) p.cyl(0.04, 0.05, 0.14, x, 4.82, 0, 0x7a3a24, { seg: 6 });
    // กระจุกสายไฟแบบที่เห็นทุกซอย
    for (let i = 0; i < 9; i++) p.torus(0.16 + (i % 4) * 0.05, 0.014, 0.1 - (i % 3) * 0.1, 3.5 + i * 0.06, 0.16, 0x151515, { rx: (i % 5) * 0.3, ry: i });
    p.box(0.26, 0.4, 0.2, 0.18, 2.9, 0.1, 0x8a9094).cyl(0.17, 0.17, 0.5, -0.34, 3.9, 0, 0x8e979c, { seg: 10 });
    return p;
  },
  tree: () => {
    const p = new Parts();
    p.cyl(0.2, 0.12, 1.7, 0, 0.85, 0, 0x5b4632, { seg: 7 });
    const g = [0x3f6b34, 0x4d7d3c, 0x35592c];
    const at: [number, number, number, number][] = [[0, 2.1, 0, 0.8], [0.55, 1.85, 0.25, 0.55], [-0.5, 1.9, 0.3, 0.58], [0.1, 1.85, -0.55, 0.55], [-0.2, 2.55, -0.1, 0.5]];
    at.forEach(([x, y, z, r], i) => p.ball(r, x, y, z, g[i % 3]!, { sy: 0.75 }));
    // ผ้าสามสี
    p.cyl(0.21, 0.2, 0.07, 0, 0.95, 0, 0xff4f8b, { seg: 8 }).cyl(0.215, 0.205, 0.07, 0, 0.88, 0, 0xffd21f, { seg: 8 }).cyl(0.22, 0.21, 0.07, 0, 0.81, 0, 0x35b56a, { seg: 8 });
    return p;
  },
  planter: () => {
    const p = new Parts();
    p.box(1.8, 0.42, 0.9, 0, 0.21, 0, 0xa9a398).box(1.64, 0.06, 0.74, 0, 0.42, 0, 0x3b2b1e);
    for (let i = 0; i < 7; i++) p.ball(0.22, -0.66 + i * 0.22, 0.56 + (i % 2) * 0.08, (i % 3) * 0.14 - 0.14, i % 2 ? 0x4c8a3c : 0x3c7032);
    for (let i = 0; i < 5; i++) p.ball(0.06, -0.55 + i * 0.27, 0.78, (i % 2) * 0.2 - 0.1, 0xff5fa8);
    return p;
  },
  stall: () => {
    const p = new Parts();
    p.box(2.2, 0.72, 1.1, 0, 0.5, 0, 0xb9c2c6).box(2.3, 0.05, 1.2, 0, 0.88, 0, 0xdfe5e7).box(2.0, 0.34, 0.5, 0, 1.08, -0.25, 0x9fc6cf);
    for (let i = 0; i < 4; i++) p.ball(0.11, -0.75 + i * 0.5, 0.98, 0.3, [0xe8702a, 0xffd21f, 0x6fae3a, 0xc8202a][i]!);
    p.cyl(0.2, 0.18, 0.26, 0.75, 1.02, 0.1, 0x8a9297, { seg: 10 });
    for (const x of [-1.05, 1.05]) for (const z of [-0.5, 0.5]) p.box(0.05, 1.3, 0.05, x, 1.5, z, 0xd0d5d8);
    for (let i = 0; i < 6; i++) p.wedge(0.42, 0.14, 1.7, 1, 0.86, -1.05 + i * 0.42, 2.12, 0, i % 2 ? 0xffffff : 0xd8232a);
    for (const x of [-0.8, 0.8]) p.cyl(0.24, 0.24, 0.08, x, 0.24, 0.5, 0x1a1b1c, { rx: Math.PI / 2, seg: 12 });
    return p;
  },
  vending: () => {
    const p = new Parts();
    p.box(0.96, 1.85, 0.78, 0, 0.93, 0, 0x1283b8).box(0.66, 1.05, 0.04, -0.1, 1.15, 0.4, 0xc9f2ff, { glow: 1.1 }).box(0.16, 0.5, 0.04, 0.35, 1.1, 0.4, 0x222c33).box(0.5, 0.18, 0.04, -0.1, 0.3, 0.4, 0x111518);
    for (let r = 0; r < 3; r++) for (let i = 0; i < 4; i++) p.cyl(0.05, 0.05, 0.18, -0.34 + i * 0.16, 0.86 + r * 0.32, 0.43, [0xd8232a, 0xffd21f, 0x35b56a, 0xff8a2a][(i + r) % 4]!, { seg: 7, glow: 0.5 });
    p.box(0.98, 0.16, 0.8, 0, 1.9, 0, 0xf4f4f0, { glow: 0.5 }).box(0.06, 0.06, 0.02, 0.35, 1.26, 0.43, 0x5dff8a, { glow: 2.5 });
    return p;
  },
  dumpster: () => {
    const p = new Parts();
    p.wedge(2.0, 0.95, 1.15, 1.06, 1.1, 0, 0.62, 0, 0x2f6e4a).box(2.2, 0.07, 1.3, 0, 1.12, -0.05, 0x24573a, { rx: 0.05 }).box(2.24, 0.08, 0.06, 0, 0.9, 0.64, 0x1e4a31);
    p.ball(0.3, 0.9, 0.24, 0.72, 0x17181a, { sy: 0.8 }).ball(0.24, 0.5, 0.2, 0.8, 0x1f2023, { sy: 0.8 });
    return p;
  },
  panel: () => {
    const p = new Parts();
    p.box(0.72, 1.25, 0.46, 0, 0.72, 0, 0xffd21f).box(0.78, 0.1, 0.52, 0, 0.06, 0, 0x6a6a64).box(0.6, 0.9, 0.03, 0, 0.78, 0.24, 0xe6bd1a).box(0.3, 0.3, 0.02, 0, 0.9, 0.262, 0x16181a);
    p.box(0.06, 0.16, 0.02, 0.02, 0.94, 0.275, 0x7fd4ff, { rz: 0.5, glow: 3 }).box(0.06, 0.16, 0.02, -0.02, 0.85, 0.275, 0x7fd4ff, { rz: 0.5, glow: 3 });
    p.ball(0.08, 0, 1.42, 0, 0x7fd4ff, { glow: 3 });
    return p;
  },
  tent: () => {
    const p = new Parts();
    p.box(3.7, 1.1, 2.9, 0, 0.55, 0, 0xd9ddd4).wedge(3.9, 1.0, 3.1, 1, 0.08, 0, 1.6, 0, 0xe8ece2).box(0.9, 1.0, 0.04, 0, 0.5, 1.47, 0x3b423c);
    p.box(0.7, 0.2, 0.03, 1.2, 1.5, 0.86, 0xd8232a, { rx: -0.95, ao: false }).box(0.2, 0.7, 0.03, 1.2, 1.5, 0.87, 0xd8232a, { rx: -0.95, ao: false });
    return p;
  },
  container: () => {
    const p = new Parts();
    p.box(2.5, 2.4, 5.9, 0, 1.25, 0, 0xb5502a);
    for (let i = 0; i < 13; i++) for (const x of [-1.27, 1.27]) p.box(0.06, 2.1, 0.2, x, 1.25, -2.7 + i * 0.45, 0x9a4222);
    for (let i = 0; i < 13; i++) p.box(2.3, 0.04, 0.2, 0, 2.47, -2.7 + i * 0.45, 0xc55c32);
    for (const x of [-0.6, 0.6]) p.box(1.1, 2.2, 0.06, x, 1.25, 2.97, 0xa84824).box(0.05, 2.1, 0.06, x * 0.4, 1.25, 3.02, 0xc9cdd0);
    return p;
  },
  flood: () => {
    const p = new Parts();
    p.box(0.7, 0.5, 0.5, 0, 0.3, 0, 0xffb01f).cyl(0.06, 0.05, 3.9, 0, 2.3, 0, 0x8c959a, { seg: 7 }).box(1.3, 0.08, 0.08, 0, 4.2, 0, 0x8c959a);
    for (const x of [-0.5, 0.5]) for (const y of [4.35, 4.05]) p.box(0.38, 0.26, 0.14, x, y, 0.08, 0x3b4145).box(0.32, 0.2, 0.03, x, y, 0.16, 0xe8f2ff, { glow: 4 });
    return p;
  },
  shrine: () => {
    const p = new Parts();
    p.cyl(0.24, 0.2, 1.0, 0, 0.5, 0, 0xf0ece0, { seg: 10 }).box(0.95, 0.08, 0.95, 0, 1.02, 0, 0xc8202a).box(0.6, 0.45, 0.55, 0, 1.28, -0.05, 0xffcf3a);
    p.wedge(0.95, 0.3, 0.85, 0.5, 0.4, 0, 1.63, -0.05, 0xc8202a).wedge(0.6, 0.26, 0.55, 0.3, 0.2, 0, 1.86, -0.05, 0x1f9d4d).add(spire(), 0, 2.15, -0.05, 0xffcf3a, { glow: 0.3 });
    p.ball(0.05, -0.3, 1.12, 0.36, 0xffb030, { glow: 3 }).ball(0.05, 0.3, 1.12, 0.36, 0xffb030, { glow: 3 });
    for (let i = 0; i < 7; i++) p.ball(0.05, -0.3 + i * 0.1, 1.06 - Math.sin((i / 6) * 3.14) * 0.12, 0.49, i % 2 ? 0xffe9a0 : 0xff8a1f);
    return p;
  },
  pump: () => {
    const p = new Parts();
    p.box(1.0, 0.16, 1.4, 0, 0.08, 0, 0xc9c4b8).box(0.66, 1.45, 0.85, 0, 0.88, 0, 0xf0ede4).box(0.68, 0.3, 0.87, 0, 1.55, 0, 0xd8232a).box(0.45, 0.3, 0.03, 0, 1.2, 0.44, 0x1b2b22, { glow: 0.1 });
    p.box(0.3, 0.1, 0.02, 0, 1.24, 0.46, 0x6dff9a, { glow: 2 }).torus(0.2, 0.025, 0.36, 0.8, 0.1, 0x151515, { ry: Math.PI / 2 }).box(0.06, 0.2, 0.1, 0.36, 1.05, -0.15, 0x1f9d4d);
    return p;
  },
  foodtruck: () => {
    const p = new Parts();
    p.box(3.7, 1.75, 2.0, -0.45, 1.3, 0, 0xffd21f).box(3.72, 0.3, 2.02, -0.45, 0.62, 0, 0x0f6b5c).wedge(1.15, 1.35, 1.9, 0.7, 0.94, 1.95, 1.0, 0, 0x0f6b5c, {}).box(0.08, 0.5, 1.4, 2.36, 1.32, 0, 0x16222a, { rz: 0.28 });
    p.box(2.6, 0.9, 0.06, -0.5, 1.5, 1.0, 0x2b2016).box(2.5, 0.75, 0.04, -0.5, 1.5, 1.02, 0xffc46b, { glow: 0.9 }).box(2.9, 0.07, 0.5, -0.5, 1.05, 1.2, 0xe8ecee);
    for (let i = 0; i < 8; i++) p.box(0.37, 0.05, 1.0, -1.8 + i * 0.37, 2.15, 1.42, i % 2 ? 0xffffff : 0xd8232a, { rx: 0.3, ao: false });
    for (let i = 0; i < 9; i++) p.ball(0.06, -1.9 + i * 0.36, 2.02, 1.88, [0xff5fa8, 0xffd21f, 0x6fe0ff][i % 3]!, { glow: 2.6 });
    for (const x of [-1.5, 1.7]) for (const z of [-0.9, 0.9]) p.cyl(0.38, 0.38, 0.24, x, 0.38, z, 0x141516, { rx: Math.PI / 2, seg: 14 });
    p.box(1.2, 0.3, 0.8, -1.2, 2.32, -0.3, 0xb9c2c6).cyl(0.16, 0.16, 0.5, 0.3, 2.42, -0.4, 0x8a9297, { seg: 8 });
    // ชั้นวางอาวุธบนหลังคา
    for (let i = 0; i < 3; i++) p.box(0.9, 0.06, 0.08, 0.1, 1.35 + i * 0.16, 1.05, 0x24272a);
    return p;
  },
  clock: () => {
    const p = new Parts();
    p.cyl(1.5, 1.4, 0.35, 0, 0.18, 0, 0xc9bfa8, { seg: 24 }).cyl(1.15, 1.1, 0.3, 0, 0.48, 0, 0xd8cfba, { seg: 24 }).box(1.1, 2.6, 1.1, 0, 1.9, 0, 0xe2d8c0).box(1.3, 0.14, 1.3, 0, 3.2, 0, 0xb33a2a);
    p.wedge(1.3, 0.75, 1.3, 0.3, 0.3, 0, 3.62, 0, 0xb33a2a).add(spire(), 0, 4.15, 0, 0xffcf3a);
    for (const r of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
      p.cyl(0.4, 0.4, 0.06, Math.sin(r) * 0.56, 2.55, Math.cos(r) * 0.56, 0xfff6dc, { rx: Math.PI / 2, ry: r, seg: 20, glow: 0.5 });
      p.box(0.04, 0.26, 0.03, Math.sin(r) * 0.61, 2.63, Math.cos(r) * 0.61, 0x1a1a1a, { ry: r });
    }
    for (let i = 0; i < 12; i++) p.ball(0.16, Math.sin(i * 0.52) * 1.28, 0.42, Math.cos(i * 0.52) * 1.28, i % 3 ? 0x4c8a3c : 0xff8a1f);
    return p;
  },
  tires: () => {
    const p = new Parts();
    for (let i = 0; i < 3; i++) p.torus(0.34, 0.13, (i % 2) * 0.06, 0.13 + i * 0.23, 0, 0x1b1c1e, { rx: Math.PI / 2 });
    p.torus(0.33, 0.13, 0.42, 0.35, 0.3, 0x222326, { ry: 0.6 });
    return p;
  },
};

function spire(): THREE.BufferGeometry {
  return new THREE.ConeGeometry(0.12, 0.5, 8);
}

export const propGeometry = (k: PropKind): THREE.BufferGeometry => BUILD[k]().build();

/** ซากรถไหม้ ใช้แทนรถที่ระเบิดแล้ว (แบน ไม่ขวางทาง) */
export function wreckGeometry(): THREE.BufferGeometry {
  const p = new Parts();
  p.box(1.7, 0.16, 3.6, 0, 0.12, 0, 0x1c1a19, { ry: 0.1, rz: 0.04 }).box(0.9, 0.1, 1.1, 0.7, 0.14, 1.2, 0x2a2522, { ry: 0.7, rx: 0.12 }).box(0.5, 0.08, 1.4, -0.9, 0.1, -0.7, 0x332b26, { ry: -0.4 });
  p.torus(0.26, 0.1, 1.1, 0.12, -1.3, 0x121212, { rx: Math.PI / 2 }).torus(0.26, 0.1, -1.0, 0.12, 1.5, 0x121212, { rx: Math.PI / 2 });
  return p.build();
}
