import type * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/**
 * โหลดไฟล์จริงแบบปลอดภัย
 * Vite สแกน assets/ ตอน build จึงรู้ล่วงหน้าว่ามีไฟล์อะไรบ้าง: ไม่มีไฟล์ = ไม่มี request = ไม่มี 404
 * ไฟล์ไหนโหลดพังก็แค่เตือนใน console แล้วใช้ของที่สร้างด้วยโค้ดแทน
 */
const modelUrls = import.meta.glob('/assets/models/*.glb', { query: '?url', import: 'default', eager: true }) as Record<string, string>;
const audioUrls = import.meta.glob('/assets/audio/*.{mp3,ogg}', { query: '?url', import: 'default', eager: true }) as Record<string, string>;

const stem = (p: string): string => p.replace(/^.*\//, '').replace(/\.[^.]+$/, '').toLowerCase();

export interface LoadedModel { scene: THREE.Group; clips: THREE.AnimationClip[] }

export const assets = {
  models: new Map<string, LoadedModel>(),
  audioUrls: new Map(Object.entries(audioUrls).map(([k, v]) => [stem(k), v])),

  async loadModels(): Promise<void> {
    const entries = Object.entries(modelUrls);
    if (!entries.length) return;
    const loader = new GLTFLoader();
    await Promise.all(entries.map(async ([path, url]) => {
      try {
        const g = await loader.loadAsync(url);
        g.scene.traverse((o) => {
          const m = o as THREE.Mesh;
          if (m.isMesh) m.castShadow = m.receiveShadow = true;
        });
        this.models.set(stem(path), { scene: g.scene, clips: g.animations });
      } catch (e) {
        console.warn(`โหลดโมเดล ${path} ไม่สำเร็จ ใช้โมเดลในตัวแทน`, e);
      }
    }));
  },
};
