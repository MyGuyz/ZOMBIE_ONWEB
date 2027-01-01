import * as THREE from 'three';
import type { ZombieKind } from '../config/zombies.ts';
import type { Quality } from './materials.ts';
import { ClipBank, Glb, fetchBuf, loadChar, type CharModel } from './skinned.ts';

/**
 * คลังภาพทั้งหมดของเกม (ไฟล์ใน assets/ ที่สร้างจาก tools/art)
 * ชุดแรก = ของที่ต้องมีก่อนเปิดฉากได้, ที่เหลือโหลดต่อเบื้องหลังระหว่างอยู่หน้าเมนู
 */
type Urls = Record<string, string>;
const charUrls = import.meta.glob('/assets/chars/*.glb', { query: '?url', import: 'default', eager: true }) as Urls;
const setUrls = import.meta.glob('/assets/sets/*.glb', { query: '?url', import: 'default', eager: true }) as Urls;
const texUrls = import.meta.glob('/assets/tex/*.webp', { query: '?url', import: 'default', eager: true }) as Urls;

/** ชุดโมเดลของซอมบี้แต่ละชนิด (สุ่มจาก seed) */
export const LOOKS: Record<ZombieKind, readonly string[]> = {
  walker: ['office', 'woman', 'win', 'thin', 'fat'],
  runner: ['runner'],
  brute: ['brute'],
  spitter: ['spitter'],
  bloater: ['bloater'],
  golden: ['office'],
  titan: ['titan'],
  pret: ['pret'],
  krasue: ['krasue'],
};
export const HERO_LOOKS = ['hero_m', 'hero_f'] as const;

export interface SetItem { geo: THREE.BufferGeometry; set: ItemSet }
export interface ItemSet { color: THREE.Texture; detail: THREE.Texture }

const FIRST = ['clips', 'hero_m', 'office', 'woman', 'runner'];

class Library {
  clips!: ClipBank;
  readonly chars = new Map<string, CharModel>();
  readonly items = new Map<string, SetItem>();
  readonly tex = new Map<string, THREE.Texture>();
  onProgress: (k: number) => void = () => {};
  private total = 1;
  private done = 0;
  private rest: Promise<void> | null = null;

  private async step<T>(p: Promise<T>): Promise<T> {
    const r = await p;
    this.done++;
    this.onProgress(Math.min(1, this.done / this.total));
    return r;
  }

  /** โหลดของที่จำเป็นก่อนเปิดฉาก */
  async core(q: Quality): Promise<void> {
    const sets = Object.keys(setUrls);
    const tex = Object.keys(texUrls).filter((k) => q !== 'low' || !/_n\.webp$/.test(k));
    this.total = FIRST.length + sets.length + tex.length;
    await Promise.all([
      this.step(fetchBuf(charUrls['/assets/chars/clips.glb']!).then((b) => void (this.clips = new ClipBank(b)))),
      ...FIRST.slice(1).map((n) => this.step(this.char(n))),
      ...sets.map((k) => this.step(this.set(k))),
      ...tex.map((k) => this.step(this.texture(k))),
    ]);
  }
  /** โหลดตัวละครที่เหลือ (เรียกซ้ำได้) */
  remaining(): Promise<void> {
    this.rest ??= (async () => {
      for (const k of Object.keys(charUrls)) {
        const n = stem(k);
        if (n === 'clips' || this.chars.has(n)) continue;
        try {
          await this.char(n);
        } catch (e) {
          // เน็ตสะดุด: ตัวนี้ใช้โมเดลอื่นแทนไปก่อน
          console.warn(e);
        }
      }
    })();
    return this.rest;
  }

  private async char(n: string): Promise<void> {
    this.chars.set(n, await loadChar(n, charUrls[`/assets/chars/${n}.glb`]!));
  }
  private async set(k: string): Promise<void> {
    const g = new Glb(await fetchBuf(setUrls[k]!));
    const [color, detail] = await Promise.all([g.texture(0, true), g.texture(1, false)]);
    const set = { color: color!, detail: detail! };
    g.j.meshes!.forEach((m, i) => this.items.set(m.name, { geo: g.geometry(i), set }));
  }
  private async texture(k: string): Promise<void> {
    const r = await fetch(texUrls[k]!);
    if (!r.ok) throw new Error(`โหลด ${k} ไม่ได้ (${r.status})`);
    const bmp = await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none', imageOrientation: 'flipY' });
    const t = new THREE.Texture(bmp);
    const n = stem(k);
    t.flipY = false;
    t.wrapS = t.wrapT = n.startsWith('facade') ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
    t.colorSpace = n.endsWith('_n') || n.endsWith('_e') ? THREE.NoColorSpace : THREE.SRGBColorSpace;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.anisotropy = 8;
    t.needsUpdate = true;
    this.tex.set(n, t);
  }

  item(n: string): SetItem {
    const i = this.items.get(n);
    if (!i) throw new Error(`ไม่มีโมเดล ${n}`);
    return i;
  }
  t(n: string): THREE.Texture | null {
    return this.tex.get(n) ?? null;
  }
  /** รุ่นที่ใช้ได้ตอนนี้ของชนิดนี้ (ถ้ายังโหลดไม่ถึงใช้ตัวที่มีแทน) */
  look(kind: ZombieKind, seed: number): string {
    const l = LOOKS[kind];
    const n = l[Math.floor(seed * 97.3) % l.length]!;
    if (this.chars.has(n)) return n;
    return l.find((x) => this.chars.has(x)) ?? 'office';
  }
  hero(id: number): string {
    const n = HERO_LOOKS[(id - 1) % HERO_LOOKS.length]!;
    return this.chars.has(n) ? n : 'hero_m';
  }
}
const stem = (p: string): string => p.replace(/^.*\//, '').replace(/\.[^.]+$/, '');
export const lib = new Library();
