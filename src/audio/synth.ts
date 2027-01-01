/** สังเคราะห์เสียงทั้งหมดด้วยคณิตศาสตร์ล้วน → Float32Array (ไม่ต้องมีไฟล์เสียง) */

export const SR = 44100;
const TAU = Math.PI * 2;

const buf = (sec: number): Float32Array<ArrayBuffer> => new Float32Array(Math.ceil(sec * SR));
type Buf = Float32Array<ArrayBuffer>;

let seed = 1234567;
const noise = (): number => {
  seed = (seed * 16807) % 2147483647;
  return (seed / 2147483647) * 2 - 1;
};

interface NoiseLayer { at?: number; dur: number; gain: number; lp: number; lpEnd?: number; hp?: number; decay: number; attack?: number }
/** ชั้นเสียงซ่าผ่านฟิลเตอร์ที่กวาดความถี่ลง */
function addNoise(b: Buf, o: NoiseLayer): void {
  const s = Math.floor((o.at ?? 0) * SR);
  const n = Math.min(b.length - s, Math.floor(o.dur * SR));
  let l1 = 0;
  let l2 = 0;
  let h = 0;
  let hx = 0;
  const hk = o.hp ? Math.exp((-TAU * o.hp) / SR) : 0;
  const atk = Math.max(1, (o.attack ?? 0.0006) * SR);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const k = i / n;
    const fc = o.lpEnd ? o.lp * Math.pow(o.lpEnd / o.lp, k) : o.lp;
    const a = 1 - Math.exp((-TAU * fc) / SR);
    l1 += (noise() - l1) * a;
    l2 += (l1 - l2) * a;
    let v = l2;
    if (o.hp) {
      h = hk * (h + v - hx);
      hx = v;
      v = h;
    }
    b[s + i] = b[s + i]! + v * o.gain * Math.exp(-t / o.decay) * Math.min(1, i / atk);
  }
}

interface ToneLayer { at?: number; dur: number; gain: number; f0: number; f1: number; decay: number; attack?: number; curve?: number; wave?: 'sin' | 'saw' | 'sq' | 'tri'; vib?: number; vibHz?: number }
function addTone(b: Buf, o: ToneLayer): void {
  const s = Math.floor((o.at ?? 0) * SR);
  const n = Math.min(b.length - s, Math.floor(o.dur * SR));
  const atk = Math.max(1, (o.attack ?? 0.001) * SR);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const k = Math.pow(i / n, o.curve ?? 1);
    let f = o.f0 * Math.pow(o.f1 / o.f0, k);
    if (o.vib) f *= 1 + Math.sin(TAU * (o.vibHz ?? 6) * t) * o.vib;
    ph += f / SR;
    const p = ph % 1;
    const w = o.wave === 'saw' ? p * 2 - 1 : o.wave === 'sq' ? (p < 0.5 ? 1 : -1) : o.wave === 'tri' ? 1 - Math.abs(p * 4 - 2) : Math.sin(TAU * p);
    b[s + i] = b[s + i]! + w * o.gain * Math.exp(-t / o.decay) * Math.min(1, i / atk);
  }
}

/** เสียงคำรามจากคอ: ฟันเลื่อยสั่น + ฟอร์แมนต์ + ลมหายใจ */
function growl(dur: number, f0: number, f1: number, rough: number, breath: number, formant: number): Buf {
  const b = buf(dur);
  let ph = 0;
  let wob = 0;
  let y1 = 0, y2 = 0, z1 = 0, z2 = 0;
  for (let i = 0; i < b.length; i++) {
    const k = i / b.length;
    wob += (noise() - wob) * 0.004;
    const f = f0 * Math.pow(f1 / f0, k) * (1 + wob * rough * 4);
    ph += f / SR;
    const p = ph % 1;
    const src = (p * 2 - 1) * (0.7 + 0.3 * Math.sin(ph * TAU * 0.5)) + noise() * breath;
    const fm = formant * (1 + 0.35 * Math.sin(k * 5 + 1));
    const r = 0.985;
    const c = 2 * r * Math.cos((TAU * fm) / SR);
    const y = src * 0.06 + c * y1 - r * r * y2;
    y2 = y1;
    y1 = y;
    const c2 = 2 * 0.97 * Math.cos((TAU * fm * 2.4) / SR);
    const z = src * 0.05 + c2 * z1 - 0.9409 * z2;
    z2 = z1;
    z1 = z;
    b[i] = (y + z * 0.6) * Math.sin(Math.PI * Math.min(1, k * 1.02)) ** 0.7;
  }
  // ตัวกรองเรโซแนนซ์ขยายสัญญาณมาก ต้องปรับระดับก่อนเข้า tanh ไม่งั้นกลายเป็นเสียงแตกล้วน
  let m = 1e-6;
  for (const v of b) m = Math.max(m, Math.abs(v));
  for (let i = 0; i < b.length; i++) b[i] = (b[i]! / m) * 0.9;
  return b;
}

function finish(b: Buf, drive: number, peak: number): Buf {
  let m = 0;
  for (let i = 0; i < b.length; i++) {
    b[i] = Math.tanh(b[i]! * drive);
    m = Math.max(m, Math.abs(b[i]!));
  }
  const g = m > 0 ? peak / m : 1;
  const fade = Math.min(400, b.length);
  for (let i = 0; i < b.length; i++) b[i] = b[i]! * g * Math.min(1, (b.length - i) / fade);
  return b;
}

interface GunSpec { crack: number; bright: number; body: number; bodyLp: number; thump: number; f: number; tail: number; drive: number; len: number; mech: number }
/** ปืน = แคร็กแหลม + ตัวเสียง + แรงอัดทุ้ม + กลไก + หางสะท้อนตึก */
function gun(g: GunSpec): Buf {
  const b = buf(g.len);
  addNoise(b, { dur: 0.04, gain: g.crack * 2.2, lp: g.bright, hp: 1800, decay: 0.009, attack: 0.0002 });
  addNoise(b, { dur: 0.22, gain: g.body * 4.2, lp: g.bodyLp, lpEnd: 260, decay: 0.05 });
  addTone(b, { dur: 0.2, gain: g.thump, f0: g.f * 2.9, f1: g.f * 0.55, decay: 0.065, curve: 0.45 });
  addNoise(b, { at: 0.012, dur: g.len - 0.02, gain: g.tail * 3.2, lp: 2300, lpEnd: 240, decay: g.len * 0.27, attack: 0.012 });
  if (g.mech) {
    addNoise(b, { at: 0.045, dur: 0.03, gain: g.mech, lp: 7500, hp: 2600, decay: 0.006 });
    addTone(b, { at: 0.046, dur: 0.03, gain: g.mech * 0.25, f0: 2900, f1: 2100, decay: 0.008, wave: 'tri' });
  }
  return finish(b, g.drive, 0.95);
}

function click(at: number[], f: number, len: number, heavy = 0): Buf {
  const b = buf(len);
  for (const t of at) {
    addNoise(b, { at: t, dur: 0.05, gain: 1.4, lp: 6800, hp: 1300, decay: 0.009 });
    addTone(b, { at: t, dur: 0.06, gain: 0.35, f0: f, f1: f * 0.7, decay: 0.014, wave: 'tri' });
    if (heavy) addTone(b, { at: t, dur: 0.08, gain: heavy, f0: 210, f1: 90, decay: 0.025 });
  }
  return finish(b, 1.3, 0.7);
}

function chime(notes: [number, number][], len: number, decay: number, wave: ToneLayer['wave'] = 'tri'): Buf {
  const b = buf(len);
  for (const [t, f] of notes) {
    addTone(b, { at: t, dur: len - t, gain: 0.5, f0: f, f1: f, decay, wave });
    addTone(b, { at: t, dur: len - t, gain: 0.16, f0: f * 2.01, f1: f * 2.01, decay: decay * 0.5 });
  }
  return finish(b, 1, 0.6);
}

/** สายดีดแบบ Karplus-Strong (พิณอีสาน) */
export function pluck(freq: number, len: number, damping: number, buzz: number): Buf {
  const b = buf(len);
  const n = Math.round(SR / freq);
  const d = new Float32Array(n);
  let lp = 0;
  for (let i = 0; i < n; i++) {
    lp += (noise() - lp) * 0.55;
    d[i] = lp;
  }
  let p = 0;
  for (let i = 0; i < b.length; i++) {
    const q = (p + 1) % n;
    const v = d[p]!;
    d[p] = (v * 0.52 + d[q]! * 0.48) * damping;
    p = q;
    b[i] = Math.tanh(v * (1 + buzz)) + v * 0.3;
  }
  return finish(b, 1.5, 0.8);
}

const RECIPES: Record<string, () => Buf> = {
  shot_m4: () => gun({ crack: 1.4, bright: 12500, body: 1.25, bodyLp: 3300, thump: 1.2, f: 84, tail: 0.3, drive: 2.8, len: 0.7, mech: 0.8 }),
  shot_awm: () => gun({ crack: 1.7, bright: 9000, body: 2.6, bodyLp: 2100, thump: 2.6, f: 44, tail: 0.75, drive: 3.6, len: 1.9, mech: 0 }),
  shot_flame: () => {
    const b = buf(0.3);
    addNoise(b, { dur: 0.3, gain: 3.4, lp: 1300, lpEnd: 700, hp: 90, decay: 0.14, attack: 0.03 });
    addNoise(b, { dur: 0.28, gain: 1.1, lp: 5200, hp: 1800, decay: 0.1, attack: 0.02 });
    return finish(b, 1.3, 0.6);
  },
  dash: () => {
    const b = buf(0.34);
    addNoise(b, { dur: 0.32, gain: 3.4, lp: 600, lpEnd: 3600, hp: 200, decay: 0.1, attack: 0.03 });
    addTone(b, { dur: 0.12, gain: 0.7, f0: 150, f1: 60, decay: 0.04 });
    return finish(b, 1.1, 0.65);
  },
  perk: () => chime([[0, 440], [0.07, 659.25], [0.14, 880], [0.21, 1318.5]], 1.1, 0.25, 'saw'),
  mission: () => chime([[0, 392], [0.12, 392], [0.24, 587.3]], 0.9, 0.2, 'saw'),
  shot_mp5: () => gun({ crack: 1, bright: 11000, body: 0.9, bodyLp: 3600, thump: 0.75, f: 92, tail: 0.13, drive: 2.1, len: 0.42, mech: 0.5 }),
  shot_uzi: () => gun({ crack: 1.1, bright: 12500, body: 0.75, bodyLp: 4300, thump: 0.55, f: 110, tail: 0.11, drive: 2.1, len: 0.34, mech: 0.6 }),
  shot_m1911: () => gun({ crack: 1.1, bright: 10500, body: 1.1, bodyLp: 3000, thump: 1, f: 82, tail: 0.18, drive: 2.3, len: 0.5, mech: 0.55 }),
  shot_magnum: () => gun({ crack: 1.3, bright: 9500, body: 1.7, bodyLp: 2500, thump: 1.7, f: 60, tail: 0.38, drive: 3, len: 1.15, mech: 0.2 }),
  shot_ak: () => gun({ crack: 1.25, bright: 10500, body: 1.35, bodyLp: 2900, thump: 1.25, f: 74, tail: 0.24, drive: 2.9, len: 0.66, mech: 0.65 }),
  shot_m249: () => gun({ crack: 1.2, bright: 9800, body: 1.45, bodyLp: 2600, thump: 1.45, f: 66, tail: 0.2, drive: 3.1, len: 0.55, mech: 0.9 }),
  shot_spas: () => gun({ crack: 1.15, bright: 8200, body: 2.3, bodyLp: 2200, thump: 2.2, f: 52, tail: 0.5, drive: 3.3, len: 1.25, mech: 0 }),
  shot_bangfai: () => {
    const b = buf(1.3);
    addNoise(b, { dur: 1.2, gain: 3.2, lp: 1400, lpEnd: 5200, decay: 0.42, attack: 0.02 });
    addTone(b, { dur: 0.9, gain: 0.35, f0: 420, f1: 1500, decay: 0.4, wave: 'saw', vib: 0.02, vibHz: 24 });
    addTone(b, { dur: 0.25, gain: 1.4, f0: 170, f1: 48, decay: 0.09 });
    return finish(b, 1.9, 0.9);
  },
  explosion: () => {
    const b = buf(2.7);
    addNoise(b, { dur: 0.07, gain: 4, lp: 9000, decay: 0.02, attack: 0.0002 });
    addNoise(b, { dur: 2.6, gain: 8, lp: 1900, lpEnd: 70, decay: 0.5 });
    addTone(b, { dur: 1.1, gain: 2.6, f0: 120, f1: 24, decay: 0.4, curve: 0.5 });
    for (let i = 0; i < 16; i++) addNoise(b, { at: 0.18 + Math.abs(noise()) * 1.2, dur: 0.07, gain: 0.5 + Math.abs(noise()), lp: 3600, hp: 500, decay: 0.014 });
    return finish(b, 2.7, 0.98);
  },
  boom_acid: () => {
    const b = buf(1.1);
    addNoise(b, { dur: 0.9, gain: 5, lp: 1500, lpEnd: 160, decay: 0.16 });
    addTone(b, { dur: 0.4, gain: 1.5, f0: 190, f1: 42, decay: 0.12 });
    for (let i = 0; i < 12; i++) addTone(b, { at: 0.05 + Math.abs(noise()) * 0.5, dur: 0.07, gain: 0.3, f0: 260 + Math.abs(noise()) * 300, f1: 700 + Math.abs(noise()) * 600, decay: 0.03 });
    return finish(b, 2, 0.9);
  },
  swing: () => {
    const b = buf(0.24);
    addNoise(b, { dur: 0.22, gain: 3, lp: 900, lpEnd: 5200, hp: 500, decay: 0.07, attack: 0.05 });
    return finish(b, 1, 0.55);
  },
  hit_flesh: () => {
    const b = buf(0.16);
    addNoise(b, { dur: 0.1, gain: 3.4, lp: 1700, lpEnd: 420, decay: 0.026 });
    addTone(b, { dur: 0.09, gain: 0.9, f0: 210, f1: 70, decay: 0.03 });
    return finish(b, 1.6, 0.75);
  },
  hit_melee: () => {
    const b = buf(0.38);
    addNoise(b, { dur: 0.05, gain: 2.2, lp: 7000, hp: 900, decay: 0.012 });
    addNoise(b, { dur: 0.3, gain: 5, lp: 1300, lpEnd: 260, decay: 0.06 });
    addTone(b, { dur: 0.22, gain: 1.7, f0: 170, f1: 46, decay: 0.07 });
    return finish(b, 2.2, 0.92);
  },
  hit_wall: () => {
    const b = buf(0.2);
    addNoise(b, { dur: 0.15, gain: 2.4, lp: 5200, lpEnd: 1200, hp: 500, decay: 0.022 });
    return finish(b, 1.4, 0.5);
  },
  hit_metal: () => {
    const b = buf(0.42);
    addNoise(b, { dur: 0.05, gain: 1.2, lp: 9000, hp: 2200, decay: 0.008 });
    for (const [f, g] of [[1850, 0.5], [2740, 0.35], [4130, 0.22]] as const) addTone(b, { dur: 0.4, gain: g, f0: f, f1: f * 0.985, decay: 0.075 });
    return finish(b, 1.3, 0.5);
  },
  shell: () => {
    const b = buf(0.5);
    for (const [t, g] of [[0, 0.6], [0.1, 0.34], [0.17, 0.2], [0.22, 0.1]] as const) {
      addTone(b, { at: t, dur: 0.14, gain: g, f0: 5200, f1: 5000, decay: 0.022 });
      addTone(b, { at: t, dur: 0.14, gain: g * 0.6, f0: 7900, f1: 7800, decay: 0.014 });
    }
    return finish(b, 1, 0.45);
  },
  reload_out: () => click([0, 0.1], 900, 0.3, 0.3),
  reload_in: () => click([0, 0.13, 0.2], 1300, 0.4, 0.6),
  shell_in: () => click([0, 0.045], 760, 0.18, 0.5),
  pump: () => click([0, 0.03, 0.15, 0.18], 620, 0.34, 0.5),
  dry: () => click([0], 2100, 0.1),
  ui: () => click([0], 1500, 0.08),
  zombie_a: () => finish(growl(1.1, 88, 62, 1, 0.35, 480), 2.2, 0.7),
  zombie_b: () => finish(growl(0.9, 112, 74, 1.3, 0.5, 620), 2.2, 0.7),
  zombie_c: () => finish(growl(1.4, 70, 96, 1.1, 0.4, 400), 2.2, 0.7),
  zombie_attack: () => finish(growl(0.5, 150, 92, 1.6, 0.6, 850), 3, 0.8),
  zombie_die: () => finish(growl(0.75, 165, 52, 1.8, 0.7, 700), 2.6, 0.75),
  runner: () => finish(growl(0.6, 260, 175, 2, 0.8, 1250), 3, 0.7),
  boss_roar: () => {
    const b = growl(2.3, 66, 38, 1.4, 0.55, 330);
    addTone(b, { dur: 2, gain: 0.3, f0: 52, f1: 31, decay: 0.9, attack: 0.1 });
    return finish(b, 2.6, 0.98);
  },
  krasue: () => {
    const b = buf(2.2);
    for (const [f, g] of [[620, 0.5], [655, 0.45], [935, 0.25]] as const) addTone(b, { dur: 2.1, gain: g, f0: f, f1: f * 1.7, decay: 1.1, attack: 0.5, vib: 0.045, vibHz: 7.5 });
    addNoise(b, { dur: 2, gain: 0.5, lp: 3000, hp: 1200, decay: 1, attack: 0.5 });
    return finish(b, 1.9, 0.75);
  },
  spit: () => {
    const b = buf(0.42);
    addNoise(b, { dur: 0.36, gain: 3, lp: 2600, lpEnd: 600, hp: 260, decay: 0.09, attack: 0.02 });
    addTone(b, { dur: 0.3, gain: 0.6, f0: 300, f1: 110, decay: 0.09, vib: 0.2, vibHz: 34 });
    return finish(b, 1.7, 0.65);
  },
  splash: () => {
    const b = buf(0.6);
    addNoise(b, { dur: 0.5, gain: 3, lp: 3600, lpEnd: 700, hp: 300, decay: 0.1 });
    for (let i = 0; i < 7; i++) addTone(b, { at: 0.04 + i * 0.05, dur: 0.05, gain: 0.25, f0: 400 + i * 70, f1: 900 + i * 60, decay: 0.02 });
    return finish(b, 1.4, 0.6);
  },
  hurt: () => {
    const b = growl(0.3, 205, 128, 0.7, 0.3, 720);
    addTone(b, { dur: 0.18, gain: 0.6, f0: 130, f1: 48, decay: 0.06 });
    addNoise(b, { dur: 0.1, gain: 1.4, lp: 1600, decay: 0.03 });
    return finish(b, 2.2, 0.8);
  },
  down: () => {
    const b = buf(1.5);
    addTone(b, { dur: 1.4, gain: 0.8, f0: 210, f1: 46, decay: 0.7, wave: 'saw' });
    addTone(b, { dur: 1.4, gain: 1, f0: 92, f1: 30, decay: 0.6 });
    return finish(b, 1.9, 0.8);
  },
  revive: () => chime([[0, 392], [0.1, 523.25], [0.2, 659.25], [0.32, 1046.5]], 1.1, 0.25),
  pickup: () => chime([[0, 740], [0.06, 1108]], 0.35, 0.08),
  coin: () => chime([[0, 1318], [0.05, 1976]], 0.4, 0.09),
  buy: () => chime([[0, 880], [0.07, 1175], [0.14, 1760]], 0.55, 0.13),
  denied: () => {
    const b = buf(0.3);
    for (const t of [0, 0.13]) addTone(b, { at: t, dur: 0.11, gain: 0.6, f0: 165, f1: 150, decay: 0.09, wave: 'sq' });
    return finish(b, 0.8, 0.4);
  },
  drink: () => {
    const b = buf(0.7);
    addNoise(b, { dur: 0.16, gain: 1.6, lp: 8000, hp: 3000, decay: 0.05 });
    for (let i = 0; i < 4; i++) addTone(b, { at: 0.2 + i * 0.11, dur: 0.08, gain: 0.6, f0: 190, f1: 330, decay: 0.04 });
    return finish(b, 1.2, 0.55);
  },
  combo: () => chime([[0, 587.3], [0.05, 880], [0.1, 1174.7]], 0.5, 0.12, 'saw'),
  adren_ready: () => chime([[0, 440], [0.09, 659.25], [0.18, 880], [0.27, 1318.5]], 0.9, 0.2, 'saw'),
  adren_on: () => {
    const b = buf(1.3);
    addNoise(b, { dur: 1.2, gain: 2, lp: 400, lpEnd: 7000, decay: 0.5, attack: 0.15 });
    addTone(b, { dur: 1, gain: 1, f0: 70, f1: 190, decay: 0.6, wave: 'saw', attack: 0.05 });
    addTone(b, { dur: 0.6, gain: 1.6, f0: 130, f1: 36, decay: 0.2 });
    return finish(b, 2.5, 0.88);
  },
  siren: () => {
    const b = buf(4.2);
    addTone(b, { dur: 4.1, gain: 0.6, f0: 330, f1: 330, decay: 5, attack: 0.6, wave: 'saw', vib: 0.32, vibHz: 0.48 });
    addTone(b, { dur: 4.1, gain: 0.5, f0: 332.5, f1: 332.5, decay: 5, attack: 0.6, wave: 'sq', vib: 0.32, vibHz: 0.48 });
    let l = 0;
    for (let i = 0; i < b.length; i++) b[i] = l += (b[i]! - l) * 0.14;
    return finish(b, 1.4, 0.65);
  },
  alarm: () => {
    const b = buf(1.1);
    for (let i = 0; i < 5; i++) addTone(b, { at: i * 0.22, dur: 0.17, gain: 0.6, f0: i % 2 ? 980 : 740, f1: i % 2 ? 980 : 740, decay: 0.5, wave: 'sq', attack: 0.004 });
    return finish(b, 1, 0.5);
  },
  zap: () => {
    const b = buf(0.6);
    for (let i = 0; i < 20; i++) addNoise(b, { at: Math.abs(noise()) * 0.5, dur: 0.03, gain: 1.6, lp: 11000, hp: 2200, decay: 0.005 });
    addTone(b, { dur: 0.58, gain: 0.5, f0: 100, f1: 100, decay: 0.6, wave: 'saw' });
    return finish(b, 2, 0.6);
  },
  barrier_hit: () => {
    const b = buf(0.5);
    addTone(b, { dur: 0.45, gain: 0.8, f0: 410, f1: 210, decay: 0.1, vib: 0.06, vibHz: 50 });
    addNoise(b, { dur: 0.15, gain: 2, lp: 2000, decay: 0.03 });
    return finish(b, 1.7, 0.6);
  },
  barrier_down: () => {
    const b = buf(1.6);
    addTone(b, { dur: 1.5, gain: 0.8, f0: 880, f1: 44, decay: 0.8, wave: 'saw' });
    addNoise(b, { dur: 0.9, gain: 3, lp: 4000, lpEnd: 200, decay: 0.3 });
    return finish(b, 1.8, 0.8);
  },
  barrier_up: () => chime([[0, 220], [0.1, 330], [0.2, 440], [0.3, 660]], 1, 0.3, 'saw'),
  supply: () => {
    const b = buf(3);
    for (let i = 0; i < 26; i++) addNoise(b, { at: i * 0.105, dur: 0.1, gain: 2.6 * Math.sin((Math.PI * i) / 26), lp: 420, decay: 0.03, attack: 0.01 });
    addNoise(b, { dur: 2.9, gain: 0.7, lp: 900, decay: 2, attack: 0.9 });
    return finish(b, 1.5, 0.7);
  },
  wave_start: () => {
    // ฆ้องใหญ่ + เสียงทุ้ม
    const b = buf(3);
    for (const [r, g, d] of [[1, 1, 1.2], [1.48, 0.5, 0.9], [2.12, 0.42, 0.7], [2.9, 0.3, 0.5], [4.2, 0.16, 0.3]] as const) addTone(b, { dur: 2.9, gain: g, f0: 98 * r, f1: 96 * r, decay: d, attack: 0.008, vib: 0.006, vibHz: 4 });
    addNoise(b, { dur: 0.5, gain: 1, lp: 2400, decay: 0.1 });
    return finish(b, 1.7, 0.85);
  },
  wave_clear: () => chime([[0, 440], [0.12, 523.25], [0.24, 659.25], [0.36, 880], [0.48, 1046.5]], 1.7, 0.4),
  win: () => chime([[0, 440], [0.15, 554.4], [0.3, 659.25], [0.45, 880], [0.75, 659.25], [0.9, 880], [1.05, 1108.7], [1.2, 1318.5]], 3, 0.6),
  lose: () => chime([[0, 440], [0.3, 392], [0.6, 329.6], [0.95, 220], [1.0, 110]], 3, 0.8, 'saw'),
  footstep: () => {
    const b = buf(0.11);
    addNoise(b, { dur: 0.09, gain: 2, lp: 900, lpEnd: 300, decay: 0.02 });
    return finish(b, 1, 0.35);
  },
  slam: () => {
    const b = buf(1.1);
    addTone(b, { dur: 0.8, gain: 2, f0: 100, f1: 25, decay: 0.26 });
    addNoise(b, { dur: 0.9, gain: 4, lp: 1000, lpEnd: 130, decay: 0.16 });
    return finish(b, 2.5, 0.95);
  },
  tele: () => {
    const b = buf(0.55);
    addTone(b, { dur: 0.5, gain: 0.5, f0: 190, f1: 560, decay: 0.6, attack: 0.1, wave: 'saw' });
    return finish(b, 1, 0.35);
  },
  heartbeat: () => {
    const b = buf(0.6);
    for (const [t, g] of [[0, 1], [0.19, 0.7]] as const) addTone(b, { at: t, dur: 0.2, gain: g, f0: 72, f1: 34, decay: 0.065, attack: 0.006 });
    return finish(b, 1.5, 0.8);
  },
  golden: () => chime([[0, 1568], [0.07, 2093], [0.14, 2637], [0.21, 3136]], 1, 0.25),
  ping: () => chime([[0, 1174.7], [0.09, 1568]], 0.5, 0.12),
  throw: () => {
    const b = buf(0.3);
    addTone(b, { dur: 0.04, gain: 0.5, f0: 3200, f1: 2700, decay: 0.01 });
    addNoise(b, { at: 0.05, dur: 0.22, gain: 2.5, lp: 700, lpEnd: 2600, hp: 300, decay: 0.07, attack: 0.04 });
    return finish(b, 1, 0.5);
  },
  // เครื่องดนตรี
  m_kick: () => {
    const b = buf(0.34);
    addTone(b, { dur: 0.32, gain: 1.5, f0: 190, f1: 42, decay: 0.1, curve: 0.35 });
    addNoise(b, { dur: 0.012, gain: 0.7, lp: 6000, decay: 0.003 });
    return finish(b, 1.9, 0.9);
  },
  m_snare: () => {
    const b = buf(0.26);
    addNoise(b, { dur: 0.24, gain: 1.9, lp: 8200, hp: 900, decay: 0.06 });
    addTone(b, { dur: 0.1, gain: 0.8, f0: 260, f1: 160, decay: 0.03 });
    return finish(b, 1.5, 0.7);
  },
  m_hat: () => {
    const b = buf(0.07);
    addNoise(b, { dur: 0.06, gain: 2, lp: 14000, hp: 7000, decay: 0.013 });
    return finish(b, 1, 0.4);
  },
  m_ching: () => {
    // ฉิ่ง
    const b = buf(0.9);
    for (const [f, g] of [[3130, 0.5], [4780, 0.3], [6900, 0.16]] as const) addTone(b, { dur: 0.85, gain: g, f0: f, f1: f, decay: 0.2 });
    return finish(b, 1, 0.35);
  },
  m_bass: () => {
    const b = buf(0.5);
    addTone(b, { dur: 0.48, gain: 0.8, f0: 55, f1: 55, decay: 0.22, wave: 'saw', attack: 0.003 });
    addTone(b, { dur: 0.48, gain: 0.9, f0: 55, f1: 55, decay: 0.28 });
    let l = 0;
    for (let i = 0; i < b.length; i++) b[i] = l += (b[i]! - l) * (0.06 + 0.1 * Math.exp(-i / 2600));
    return finish(b, 2.3, 0.8);
  },
  m_pluck: () => pluck(220, 1.1, 0.9965, 1.4),
};

export const SOUND_NAMES = Object.keys(RECIPES);
export const synth = (name: string): Buf | null => RECIPES[name]?.() ?? null;

export function noiseLoop(sec: number, lp: number, hp: number): Buf {
  const b = buf(sec);
  addNoise(b, { dur: sec, gain: 1, lp, hp, decay: 1e6, attack: 0.001 });
  // เชื่อมหัวท้ายให้วนเนียน
  const x = Math.floor(0.25 * SR);
  for (let i = 0; i < x; i++) b[i] = b[i]! * (i / x) + b[b.length - x + i]! * (1 - i / x);
  const out = b.slice(0, b.length - x);
  let m = 0;
  for (const v of out) m = Math.max(m, Math.abs(v));
  return out.map((v) => v / (m || 1)) as Buf;
}

export function impulse(sec: number, rate = SR): [Buf, Buf] {
  const mk = (): Buf => {
    const b: Buf = new Float32Array(Math.ceil(sec * rate));
    let l = 0;
    for (let i = 0; i < b.length; i++) {
      const t = i / rate;
      l += (noise() - l) * (0.5 * Math.exp(-t * 2.2) + 0.04);
      b[i] = l * Math.exp(-t * 4.2);
    }
    // เสียงสะท้อนจากตึกช่วงแรก
    for (const t of [0.031, 0.057, 0.083, 0.126]) b[Math.floor((t + Math.abs(noise()) * 0.006) * rate)] = 0.8 * Math.exp(-t * 8);
    return b;
  };
  return [mk(), mk()];
}
