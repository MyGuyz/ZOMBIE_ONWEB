import type * as THREE from 'three';
import type { ZombieKind } from '../config/zombies.ts';
import { B, BONES, Sculpt, type Pivots, type Ring } from './rig.ts';

/** รูปร่างตัวละครแต่ละพันธุ์ — สัดส่วนคนจริง (สูง ~1.75 ม.) แล้วบิดสัดส่วนตามพันธุ์ */

interface Spec {
  seed: number;
  skin: number;
  skinDark: number;
  top: number;
  bottom: number;
  shoes: number;
  hair: number | null;
  /** ความกว้างไหล่ หนาลำตัว พุง หนาแขน หนาขา ยาวแขน ยาวขา ขนาดหัว */
  shoulder: number;
  chest: number;
  belly: number;
  arm: number;
  leg: number;
  armLen: number;
  legLen: number;
  head: number;
  eyes: number;
  eyeGlow: number;
  gore: number;
  lump: number;
  sleeves: 'long' | 'short' | 'none';
  shorts: boolean;
  seg: number;
}

const HUMAN: Spec = {
  seed: 1, skin: 0x8f9c78, skinDark: 0x5f6b4e, top: 0x5b6472, bottom: 0x39404f, shoes: 0x241f1c, hair: 0x1d1916,
  shoulder: 1, chest: 1, belly: 1, arm: 1, leg: 1, armLen: 1, legLen: 1, head: 1, eyes: 0xffc23a, eyeGlow: 2.4,
  gore: 0.09, lump: 0.006, sleeves: 'short', shorts: false, seg: 10,
};

export interface Body { geo: THREE.InstancedBufferGeometry; pivots: Pivots }

function humanoid(o: Partial<Spec>, extra?: (s: Sculpt, m: Measures) => void): Body {
  const q = { ...HUMAN, ...o };
  const s = new Sculpt(q.seed);
  s.lump = q.lump;
  s.gore = q.gore;
  const hip = 0.92 * q.legLen;
  const knee = hip - 0.42 * q.legLen;
  const ankle = 0.09;
  const waist = hip + 0.16;
  const sh = hip + 0.52;
  const neck = sh + 0.07;
  const headC = neck + 0.05 + 0.13 * q.head;
  const sx = 0.2 * q.shoulder;
  const hx = 0.095 * (0.6 + 0.4 * q.leg);
  const elbow = sh - 0.28 * q.armLen;
  const wrist = elbow - 0.25 * q.armLen;
  const bw = 0.155 * (0.45 + 0.55 * q.shoulder);

  // ลำตัว
  const torso: Ring[] = [
    { y: hip - 0.06, rx: 0.13 * q.leg, rz: 0.105 * q.leg, bone: B.pelvis, color: q.bottom },
    { y: hip + 0.02, rx: 0.165 * q.leg, rz: 0.12 * q.belly, bone: B.pelvis, color: q.bottom },
    { y: waist - 0.06, rx: 0.155 * q.belly, rz: 0.115 * q.belly, z: 0.015 * q.belly, bone: B.pelvis, bone2: B.chest, w2: 0.3, color: q.bottom },
    { y: waist - 0.04, rx: 0.165 * q.belly, rz: 0.125 * q.belly, z: 0.02 * q.belly, bone: B.pelvis, bone2: B.chest, w2: 0.4, color: q.top },
    { y: waist + 0.08, rx: 0.158 * q.belly, rz: 0.118 * q.belly, z: 0.02 * (q.belly - 0.6), bone: B.pelvis, bone2: B.chest, w2: 0.75, color: q.top },
    { y: waist + 0.2, rx: bw * 1.1 * q.chest, rz: 0.122 * q.chest, bone: B.chest, color: q.top },
    { y: sh - 0.06, rx: bw * 1.28 * q.chest, rz: 0.118 * q.chest, bone: B.chest, color: q.top },
    { y: sh + 0.015, rx: bw * 1.12, rz: 0.092 * q.chest, bone: B.chest, color: q.top },
    { y: neck - 0.01, rx: 0.07, rz: 0.068, bone: B.chest, color: q.skin },
  ];
  s.tube(torso, q.seg + 2);
  s.tube([
    { y: neck - 0.05, rx: 0.058, rz: 0.06, bone: B.chest, color: q.skin },
    { y: neck + 0.06, rx: 0.054, rz: 0.058, bone: B.head, color: q.skin },
  ], 8, false);

  // ศีรษะ: คาง กราม โหนกแก้ม เบ้าตา หน้าผาก กะโหลก
  const h = q.head;
  const hy = (v: number): number => headC + v * h;
  s.tube([
    { y: hy(-0.125), rx: 0.03 * h, rz: 0.034 * h, z: 0.052 * h, bone: B.head, color: q.skin },
    { y: hy(-0.1), rx: 0.058 * h, rz: 0.07 * h, z: 0.03 * h, bone: B.head, color: q.skin },
    { y: hy(-0.05), rx: 0.074 * h, rz: 0.092 * h, z: 0.012 * h, bone: B.head, color: q.skin },
    { y: hy(0.0), rx: 0.083 * h, rz: 0.1 * h, z: 0.006 * h, bone: B.head, color: q.skinDark },
    { y: hy(0.05), rx: 0.086 * h, rz: 0.105 * h, bone: B.head, color: q.skin },
    { y: hy(0.095), rx: 0.076 * h, rz: 0.094 * h, z: -0.006 * h, bone: B.head, color: q.skin },
    { y: hy(0.13), rx: 0.046 * h, rz: 0.058 * h, z: -0.01 * h, bone: B.head, color: q.skin },
    { y: hy(0.142), rx: 0.012 * h, rz: 0.014 * h, z: -0.01 * h, bone: B.head, color: q.skin },
  ], q.seg);
  s.blob(0, hy(-0.02), 0.104 * h, 0.015 * h, 0.026 * h, 0.018 * h, B.head, q.skinDark, 0, 5, 3);
  for (const e of [-1, 1]) {
    s.blob(e * 0.036 * h, hy(0.012), 0.088 * h, 0.017 * h, 0.013 * h, 0.014 * h, B.head, q.eyes, q.eyeGlow, 6, 3);
    s.blob(e * 0.084 * h, hy(-0.005), 0, 0.012 * h, 0.03 * h, 0.018 * h, B.head, q.skinDark, 0, 5, 3);
  }
  s.box(0, hy(-0.075), 0.096 * h, 0.05 * h, 0.018 * h, 0.012 * h, B.head, 0x2a0b0b);
  if (q.hair !== null) {
    s.tube([
      { y: hy(0.02), rx: 0.09 * h, rz: 0.09 * h, z: -0.03 * h, bone: B.head, color: q.hair },
      { y: hy(0.075), rx: 0.094 * h, rz: 0.106 * h, z: -0.014 * h, bone: B.head, color: q.hair },
      { y: hy(0.13), rx: 0.068 * h, rz: 0.08 * h, z: -0.01 * h, bone: B.head, color: q.hair },
      { y: hy(0.16), rx: 0.022 * h, rz: 0.03 * h, z: -0.01 * h, bone: B.head, color: q.hair },
    ], q.seg);
  }

  // แขน
  for (const e of [1, -1]) {
    const u = e > 0 ? B.uArmL : B.uArmR;
    const f = e > 0 ? B.fArmL : B.fArmR;
    const a = q.arm;
    const sleeve = q.sleeves === 'none' ? q.skin : q.top;
    const fore = q.sleeves === 'long' ? q.top : q.skin;
    s.tube([
      { y: sh + 0.045, rx: 0.04 * a, rz: 0.045 * a, x: e * sx, bone: u, color: sleeve },
      { y: sh + 0.01, rx: 0.068 * a, rz: 0.07 * a, x: e * (sx + 0.008), bone: u, color: sleeve },
      { y: sh - 0.1 * q.armLen, rx: 0.056 * a, rz: 0.06 * a, x: e * (sx + 0.018), bone: u, color: sleeve },
      { y: elbow + 0.07, rx: 0.047 * a, rz: 0.05 * a, x: e * (sx + 0.02), bone: u, color: q.sleeves === 'short' ? q.skin : sleeve },
      { y: elbow, rx: 0.042 * a, rz: 0.045 * a, x: e * (sx + 0.02), bone: u, bone2: f, w2: 0.5, color: fore },
      { y: elbow - 0.07, rx: 0.044 * a, rz: 0.046 * a, x: e * (sx + 0.02), bone: f, color: fore },
      { y: wrist + 0.03, rx: 0.029 * a, rz: 0.032 * a, x: e * (sx + 0.02), bone: f, color: fore },
      { y: wrist - 0.01, rx: 0.028 * a, rz: 0.038 * a, x: e * (sx + 0.02), bone: f, color: q.skin },
      { y: wrist - 0.06, rx: 0.02 * a, rz: 0.048 * a, x: e * (sx + 0.018), bone: f, color: q.skin },
      { y: wrist - 0.13, rx: 0.014 * a, rz: 0.034 * a, x: e * (sx + 0.012), bone: f, color: q.skinDark },
    ], Math.max(6, q.seg - 2));
  }

  // ขา
  for (const e of [1, -1]) {
    const t = e > 0 ? B.thighL : B.thighR;
    const c = e > 0 ? B.shinL : B.shinR;
    const l = q.leg;
    const low = q.shorts ? q.skin : q.bottom;
    s.tube([
      { y: hip + 0.03, rx: 0.07 * l, rz: 0.08 * l, x: e * hx, bone: t, bone2: B.pelvis, w2: 0.4, color: q.bottom },
      { y: hip - 0.08, rx: 0.084 * l, rz: 0.092 * l, x: e * hx, bone: t, color: q.bottom },
      { y: knee + 0.1, rx: 0.064 * l, rz: 0.07 * l, x: e * hx, bone: t, color: q.bottom },
      { y: knee, rx: 0.054 * l, rz: 0.06 * l, x: e * hx, z: 0.006, bone: t, bone2: c, w2: 0.5, color: low },
      { y: knee - 0.1, rx: 0.056 * l, rz: 0.064 * l, x: e * hx, z: -0.01, bone: c, color: low },
      { y: ankle + 0.05, rx: 0.04 * l, rz: 0.044 * l, x: e * hx, bone: c, color: low },
      { y: ankle, rx: 0.042 * l, rz: 0.05 * l, x: e * hx, bone: c, color: q.shoes },
    ], Math.max(7, q.seg - 1));
    s.blob(e * hx, 0.045, 0.045, 0.048 * (0.5 + l / 2), 0.046, 0.125 * (0.6 + l * 0.4), c, q.shoes, 0, 7, 4);
  }

  const m: Measures = { hip, waist, sh, neck, headC, sx, elbow, wrist, hx, knee, h };
  extra?.(s, m);

  const pv = new Float32Array(BONES * 3);
  const put = (b: number, x: number, y: number, z = 0): void => {
    pv[b * 3] = x;
    pv[b * 3 + 1] = y;
    pv[b * 3 + 2] = z;
  };
  put(B.pelvis, 0, hip);
  put(B.chest, 0, waist);
  put(B.head, 0, neck);
  put(B.uArmL, sx, sh);
  put(B.fArmL, sx + 0.02, elbow);
  put(B.uArmR, -sx, sh);
  put(B.fArmR, -sx - 0.02, elbow);
  put(B.thighL, hx, hip);
  put(B.shinL, hx, knee);
  put(B.thighR, -hx, hip);
  put(B.shinR, -hx, knee);
  put(B.aux, 0, waist + 0.15, -0.1);
  return { geo: s.build(), pivots: pv };
}

interface Measures { hip: number; waist: number; sh: number; neck: number; headC: number; sx: number; elbow: number; wrist: number; hx: number; knee: number; h: number }

/** ผู้รอดชีวิต: หมวกแก๊ป เสื้อเกราะ เป้ กางเกงคาร์โก้ (ส่วน glow = -1 ย้อมตามสีผู้เล่น) */
export function survivorBody(): Body {
  return humanoid({
    seed: 11, skin: 0xc68f6a, skinDark: 0xa87350, top: 0x3b4048, bottom: 0x4f4a3c, shoes: 0x17181b, hair: null, eyes: 0x1a1410, eyeGlow: 0,
    gore: 0, lump: 0.001, sleeves: 'short', shoulder: 1.06, chest: 1.05, arm: 1.12, leg: 1.1, head: 1.12, seg: 12,
  }, (s, m) => {
    const T = -1;
    // เสื้อเกราะ
    s.tube([
      { y: m.waist - 0.01, rx: 0.19, rz: 0.15, z: 0.01, bone: B.chest, bone2: B.pelvis, w2: 0.3, color: 0xffffff, glow: T },
      { y: m.waist + 0.14, rx: 0.195, rz: 0.158, bone: B.chest, color: 0xffffff, glow: T },
      { y: m.sh - 0.07, rx: 0.2, rz: 0.15, bone: B.chest, color: 0xffffff, glow: T },
      { y: m.sh + 0.035, rx: 0.15, rz: 0.115, bone: B.chest, color: 0xdddddd, glow: T },
    ], 12);
    for (const x of [-0.1, 0, 0.1]) s.box(x, m.waist + 0.06, 0.168, 0.075, 0.1, 0.05, B.chest, 0x2a2d31);
    s.box(0.085, m.sh - 0.06, 0.155, 0.06, 0.05, 0.03, B.chest, 0x2a2d31);
    // เป้
    s.box(0, m.waist + 0.17, -0.21, 0.27, 0.36, 0.15, B.chest, 0x3d4a3a);
    s.box(0, m.waist + 0.1, -0.3, 0.2, 0.17, 0.05, B.chest, 0x2e382c);
    s.tube([{ y: m.sh + 0.045, rx: 0.15, rz: 0.055, z: -0.2, bone: B.chest, color: 0xb08a55 }, { y: m.sh + 0.1, rx: 0.15, rz: 0.055, z: -0.2, bone: B.chest, color: 0xb08a55 }], 8);
    // หมวก
    const y = m.headC;
    s.tube([
      { y: y + 0.045, rx: 0.109, rz: 0.126, bone: B.head, color: 0xffffff, glow: T },
      { y: y + 0.11, rx: 0.102, rz: 0.118, z: -0.006, bone: B.head, color: 0xffffff, glow: T },
      { y: y + 0.16, rx: 0.062, rz: 0.074, z: -0.008, bone: B.head, color: 0xffffff, glow: T },
      { y: y + 0.172, rx: 0.014, rz: 0.014, z: -0.008, bone: B.head, color: 0xffffff, glow: T },
    ], 12);
    s.tube([{ y: y + 0.045, rx: 0.088, rz: 0.1, z: 0.1, bone: B.head, color: 0xbbbbbb, glow: T }, { y: y + 0.06, rx: 0.086, rz: 0.098, z: 0.1, bone: B.head, color: 0xcccccc, glow: T }], 12);
    // ถุงมือ สนับเข่า
    for (const e of [1, -1]) {
      s.blob(e * (m.sx + 0.018), m.wrist - 0.05, 0, 0.03, 0.062, 0.05, e > 0 ? B.fArmL : B.fArmR, 0x1e2023, 0, 7, 4);
      s.box(e * m.hx, m.knee, 0.065, 0.1, 0.12, 0.04, e > 0 ? B.shinL : B.shinR, 0x26292d);
    }
  });
}

export function zombieBody(kind: ZombieKind): Body {
  switch (kind) {
    case 'walker':
      return humanoid({ seed: 21, top: 0xffffff, gore: 0.13, shoulder: 0.98, hair: 0x241c17 }, (s, m) => {
        // เสื้อเชิ้ตขาด เห็นซี่โครง
        s.gore = 0.5;
        s.blob(0.07, m.waist + 0.17, 0.1, 0.07, 0.09, 0.04, B.chest, 0x6e1713, 0, 7, 4);
        for (let i = 0; i < 3; i++) s.box(0.07, m.waist + 0.12 + i * 0.045, 0.142, 0.1, 0.014, 0.014, B.chest, 0xcdbf9f);
      });
    case 'runner':
      return humanoid({
        seed: 31, skin: 0xa68a78, skinDark: 0x6e4f45, top: 0x9a2f2b, bottom: 0x23262e, shorts: true, sleeves: 'none', shoulder: 0.92, chest: 0.9, belly: 0.82,
        arm: 0.86, leg: 0.88, armLen: 1.08, legLen: 1.04, hair: null, eyes: 0xff4a2a, eyeGlow: 3.4, gore: 0.16, shoes: 0xb0b0a8,
      }, (s, m) => {
        // ปากฉีก กรงเล็บ
        s.blob(0, m.headC - 0.08, 0.085, 0.045, 0.03, 0.03, B.head, 0x3b0a0a, 0, 7, 4);
        for (const e of [1, -1]) for (let i = -1; i <= 1; i++) s.box(e * (m.sx + 0.012), m.wrist - 0.16, i * 0.026, 0.01, 0.08, 0.012, e > 0 ? B.fArmL : B.fArmR, 0xd8ceb0);
      });
    case 'brute':
      return humanoid({
        seed: 41, skin: 0x77806a, skinDark: 0x49513f, top: 0x4a3d33, bottom: 0x2c2d31, shoulder: 1.75, chest: 1.5, belly: 1.62, arm: 2.15, leg: 1.55, armLen: 1.18, legLen: 0.92,
        head: 0.98, hair: null, eyes: 0xff7a1f, eyeGlow: 3, sleeves: 'none', gore: 0.1, lump: 0.012, seg: 12,
      }, (s, m) => {
        // กล้ามบ่า ปุ่มกระดูก โซ่
        s.blob(0.19, m.sh + 0.05, -0.04, 0.17, 0.12, 0.15, B.chest, 0x6c7560);
        s.blob(-0.19, m.sh + 0.07, -0.04, 0.2, 0.15, 0.17, B.chest, 0x6c7560);
        for (let i = 0; i < 5; i++) s.tube([{ y: m.sh + 0.1, rx: 0.035, rz: 0.035, x: -0.3 + i * 0.13, z: -0.12, bone: B.chest, color: 0xc9bd9c }, { y: m.sh + 0.26 - Math.abs(i - 2) * 0.03, rx: 0.006, rz: 0.006, x: -0.3 + i * 0.13, z: -0.2, bone: B.chest, color: 0xe6dcc0 }], 5);
        s.blob(0, m.waist + 0.02, 0.2, 0.15, 0.14, 0.07, B.chest, 0x7c1d18);
        for (const e of [1, -1]) s.blob(e * (m.sx + 0.02), m.wrist - 0.06, 0.02, 0.1, 0.12, 0.12, e > 0 ? B.fArmL : B.fArmR, 0x59624c);
      });
    case 'spitter':
      return humanoid({
        seed: 51, skin: 0x86a04f, skinDark: 0x54692c, top: 0x3f5a63, bottom: 0x2b3a3c, shoulder: 0.9, chest: 0.95, belly: 0.9, arm: 0.8, leg: 0.85, armLen: 1.12, head: 1.12,
        hair: null, eyes: 0xc8ff3a, eyeGlow: 3.4, sleeves: 'none',
      }, (s, m) => {
        // ถุงพิษที่คอและหลังเรืองแสง
        s.gore = 0;
        s.blob(0, m.neck - 0.005, 0.09, 0.1, 0.09, 0.085, B.head, 0xa6e02c, 1.2, 9, 6);
        s.blob(0.09, m.sh - 0.06, -0.15, 0.11, 0.13, 0.1, B.chest, 0x98d028, 0.9, 9, 6);
        s.blob(-0.09, m.sh - 0.15, -0.14, 0.09, 0.1, 0.09, B.chest, 0x98d028, 0.9, 9, 6);
      });
    case 'bloater':
      return humanoid({
        seed: 61, skin: 0xa9a27a, skinDark: 0x77704c, top: 0xa39a72, bottom: 0x4a4438, shoulder: 1.2, chest: 1.45, belly: 2.35, arm: 1.35, leg: 1.35, armLen: 0.95, legLen: 0.88,
        head: 1.0, hair: 0x2c241c, eyes: 0xffe08a, eyeGlow: 2, sleeves: 'none', lump: 0.014, gore: 0.06, seg: 12,
      }, (s, m) => {
        s.gore = 0;
        const spots: [number, number, number, number][] = [[0.16, 0.05, 0.25, 0.09], [-0.2, 0.1, 0.2, 0.075], [0.02, 0.2, 0.24, 0.07], [-0.1, 0.02, 0.31, 0.06], [0.24, 0.16, -0.16, 0.09], [-0.16, 0.18, -0.22, 0.1], [0.02, 0.04, -0.29, 0.1]];
        for (const [x, y, z, r] of spots) s.blob(x, m.waist + y, z, r, r, r * 0.8, B.chest, 0xe2c83a, 0.85, 8, 5);
      });
    case 'golden':
      return humanoid({
        seed: 71, skin: 0xffc83c, skinDark: 0xd99410, top: 0xffd75a, bottom: 0xe0a020, shoes: 0xc98a10, shoulder: 0.95, hair: null, eyes: 0xffffff, eyeGlow: 3, gore: 0, sleeves: 'long',
      }, (s, m) => {
        s.box(0, m.waist + 0.12, -0.24, 0.34, 0.42, 0.24, B.chest, 0xffe07a, 0.5);
        for (let i = 0; i < 4; i++) s.blob(-0.09 + i * 0.06, m.waist + 0.36, -0.24 + (i % 2) * 0.05, 0.05, 0.02, 0.05, B.chest, 0xfff0a0, 1.1, 8, 3);
      });
    case 'titan':
      return humanoid({
        seed: 81, skin: 0x8a5a4c, skinDark: 0x532f28, top: 0x6b3a30, bottom: 0x26221f, shoulder: 1.95, chest: 1.65, belly: 1.5, arm: 2.45, leg: 1.6, armLen: 1.3, legLen: 0.9, head: 0.82,
        hair: null, eyes: 0xff3a10, eyeGlow: 5, sleeves: 'none', gore: 0.2, lump: 0.013, seg: 14,
      }, (s, m) => {
        // ค้อนเนื้อ แผ่นเกราะป้ายจราจร แกนเรืองแสงที่อก
        for (let i = 0; i < 6; i++) s.tube([{ y: m.sh + 0.05, rx: 0.045, rz: 0.045, x: -0.32 + i * 0.128, z: -0.14, bone: B.chest, color: 0xa89878 }, { y: m.sh + 0.34 - Math.abs(i - 2.5) * 0.05, rx: 0.008, rz: 0.008, x: -0.34 + i * 0.136, z: -0.27, bone: B.chest, color: 0xe6dcc0 }], 6);
        s.blob(0, m.sh - 0.12, 0.17, 0.1, 0.1, 0.06, B.chest, 0xff5a1a, 2.6, 10, 6);
        s.box(0.42, m.sh + 0.08, 0, 0.28, 0.05, 0.34, B.uArmL, 0xc8202a);
        s.box(0.42, m.sh + 0.11, 0, 0.18, 0.02, 0.05, B.uArmL, 0xf0f0ea);
        for (const e of [1, -1]) s.blob(e * (m.sx + 0.02), m.wrist - 0.08, 0.02, 0.14, 0.17, 0.16, e > 0 ? B.fArmL : B.fArmR, 0x4a2a24);
      });
    case 'pret':
      // เปรต: สูงโย่ง ผอมแห้ง มือเท่าใบตาล ปากเท่ารูเข็ม
      return humanoid({
        seed: 91, skin: 0x565a52, skinDark: 0x33362f, top: 0x565a52, bottom: 0x6a5b3c, shoulder: 0.82, chest: 0.74, belly: 0.62, arm: 0.62, leg: 0.6, armLen: 1.55, legLen: 1.28, head: 0.92,
        hair: null, eyes: 0xff2020, eyeGlow: 6, sleeves: 'none', shorts: true, gore: 0.02, lump: 0.006, seg: 10, shoes: 0x3c3f38,
      }, (s, m) => {
        s.gore = 0;
        for (let i = 0; i < 5; i++) s.box(0, m.waist + 0.08 + i * 0.05, 0.085, 0.19 - i * 0.008, 0.014, 0.03, B.chest, 0x8a8d80);
        for (const e of [1, -1]) {
          const b = e > 0 ? B.fArmL : B.fArmR;
          s.blob(e * (m.sx + 0.018), m.wrist - 0.12, 0, 0.022, 0.15, 0.12, b, 0x464a42, 0, 8, 5);
          for (let i = -2; i <= 2; i++) s.tube([{ y: m.wrist - 0.22, rx: 0.014, rz: 0.018, x: e * (m.sx + 0.018), z: i * 0.045, bone: b, color: 0x464a42 }, { y: m.wrist - 0.44, rx: 0.005, rz: 0.006, x: e * (m.sx + 0.01), z: i * 0.075, bone: b, color: 0x2a2c27 }], 5);
        }
        // ผมยาวรุงรังด้านหลัง
        for (let i = -3; i <= 3; i++) s.tube([{ y: m.headC + 0.11, rx: 0.03, rz: 0.03, x: i * 0.022, z: -0.05, bone: B.head, color: 0x0e0e0c }, { y: m.headC - 0.32, rx: 0.02, rz: 0.014, x: i * 0.042, z: -0.13, bone: B.head, color: 0x0e0e0c }], 5);
      });
    case 'krasue':
      return krasueBody();
  }
}

/** กระสือ: หัวผู้หญิงผมยาวลอยได้ กับไส้เรืองแสงห้อยระโยงระยาง */
function krasueBody(): Body {
  const s = new Sculpt(101);
  s.lump = 0.003;
  const y0 = 1.25;
  const skin = 0xd9c3ae;
  const hair = 0x0d0b10;
  const r = (v: number): number => v * 2.1;
  s.tube([
    { y: y0 - r(0.125), rx: r(0.028), rz: r(0.03), z: r(0.05), bone: B.head, color: skin },
    { y: y0 - r(0.1), rx: r(0.052), rz: r(0.066), z: r(0.03), bone: B.head, color: skin },
    { y: y0 - r(0.05), rx: r(0.07), rz: r(0.09), z: r(0.01), bone: B.head, color: skin },
    { y: y0, rx: r(0.08), rz: r(0.1), bone: B.head, color: skin },
    { y: y0 + r(0.06), rx: r(0.084), rz: r(0.104), bone: B.head, color: skin },
    { y: y0 + r(0.12), rx: r(0.056), rz: r(0.07), bone: B.head, color: skin },
    { y: y0 + r(0.14), rx: r(0.012), rz: r(0.014), bone: B.head, color: skin },
  ], 14);
  for (const e of [-1, 1]) {
    s.blob(e * r(0.036), y0 + r(0.01), r(0.088), r(0.022), r(0.016), r(0.014), B.head, 0xff3010, 5, 8, 4);
    for (let i = 0; i < 2; i++) s.box(e * r(0.014 + i * 0.016), y0 - r(0.088), r(0.1), r(0.01), r(0.022), r(0.01), B.head, 0xfff6e0);
  }
  s.blob(0, y0 - r(0.07), r(0.082), r(0.042), r(0.02), r(0.03), B.head, 0x5c0a0c, 0.4, 8, 4);
  // ผม
  s.tube([
    { y: y0 + r(0.0), rx: r(0.098), rz: r(0.09), z: -r(0.04), bone: B.head, color: hair },
    { y: y0 + r(0.08), rx: r(0.098), rz: r(0.108), z: -r(0.016), bone: B.head, color: hair },
    { y: y0 + r(0.145), rx: r(0.064), rz: r(0.074), z: -r(0.01), bone: B.head, color: hair },
    { y: y0 + r(0.168), rx: r(0.012), rz: r(0.014), z: -r(0.01), bone: B.head, color: hair },
  ], 14);
  for (let i = -5; i <= 5; i++) {
    const a = i * 0.3;
    const x = Math.sin(a) * r(0.095);
    const z = -Math.cos(a) * r(0.095);
    s.tube([
      { y: y0 + r(0.08), rx: r(0.032), rz: r(0.028), x, z, bone: B.head, color: hair },
      { y: y0 - r(0.12), rx: r(0.03), rz: r(0.02), x: x * 1.3, z: z * 1.35, bone: B.head, bone2: B.aux, w2: 0.5, color: hair },
      { y: y0 - r(0.34), rx: r(0.01), rz: r(0.008), x: x * 1.5, z: z * 1.8, bone: B.aux, color: hair },
    ], 6);
  }
  // หลอดลม หัวใจ ปอด ไส้
  const gut = 0xff5a3c;
  s.tube([
    { y: y0 - r(0.1), rx: r(0.03), rz: r(0.03), bone: B.head, color: 0xb43a32, glow: 0.5 },
    { y: y0 - r(0.22), rx: r(0.026), rz: r(0.026), bone: B.chest, color: 0xb43a32, glow: 0.7 },
  ], 8);
  s.blob(0.02, y0 - r(0.25), 0.04, r(0.046), r(0.055), r(0.045), B.chest, 0xff2a1a, 3.2, 9, 6);
  for (const e of [-1, 1]) s.blob(e * r(0.06), y0 - r(0.26), -0.01, r(0.04), r(0.075), r(0.04), B.chest, 0xd0605a, 0.9, 8, 6);
  const limbs = [B.uArmL, B.uArmR, B.thighL, B.thighR, B.pelvis];
  const tips = [B.fArmL, B.fArmR, B.shinL, B.shinR, B.aux];
  const at: [number, number][] = [[0.1, 0.05], [-0.1, 0.05], [0.06, -0.08], [-0.06, -0.08], [0, 0]];
  limbs.forEach((b, i) => {
    const [x, z] = at[i]!;
    const len = 0.5 + (i % 3) * 0.12;
    const top = y0 - r(0.3);
    const rings: Ring[] = [];
    for (let k = 0; k <= 7; k++) {
      const t = k / 7;
      rings.push({ y: top - t * len, rx: 0.038 * (1.1 - t * 0.7), rz: 0.038 * (1.1 - t * 0.7), x: x + Math.sin(k * 1.9 + i) * 0.035, z: z + Math.cos(k * 1.9 + i) * 0.035, bone: k < 4 ? b : tips[i]!, color: k % 2 ? gut : 0xc23a30, glow: 1.4 });
    }
    s.tube(rings, 7);
  });
  const pv = new Float32Array(BONES * 3);
  const put = (b: number, x: number, y: number, z = 0): void => {
    pv.set([x, y, z], b * 3);
  };
  put(B.pelvis, 0, y0 - r(0.3));
  put(B.chest, 0, y0 - r(0.2));
  put(B.head, 0, y0 - r(0.1));
  put(B.aux, 0, y0 - r(0.1), -r(0.1));
  limbs.forEach((b, i) => {
    if (b !== B.pelvis) put(b, at[i]![0], y0 - r(0.3), at[i]![1]);
  });
  tips.forEach((b, i) => {
    if (b !== B.aux) put(b, at[i]![0], y0 - r(0.3) - 0.25, at[i]![1]);
  });
  return { geo: s.build(), pivots: pv };
}
