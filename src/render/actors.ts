import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import type { LoadedModel } from './assets.ts';

/** ใช้แทน RigBatch เมื่อมีไฟล์ .glb จริง: โคลนโมเดลต่อหนึ่งตัวและเล่นคลิปตามชื่อ */

export type Act = 'idle' | 'walk' | 'run' | 'attack' | 'death';
interface Actor { root: THREE.Object3D; mixer: THREE.AnimationMixer; acts: Map<Act, THREE.AnimationAction>; cur: Act | null; seen: boolean }

const HEIGHT = 1.75;

export class GlbActors {
  readonly group = new THREE.Group();
  private readonly model: LoadedModel;
  private readonly cap: number;
  private readonly unit: number;
  private readonly lift: number;
  private readonly active = new Map<number, Actor>();
  private readonly free: Actor[] = [];

  constructor(model: LoadedModel, cap: number) {
    this.model = model;
    this.cap = cap;
    const box = new THREE.Box3().setFromObject(model.scene);
    const h = box.max.y - box.min.y;
    this.unit = h > 0.01 ? HEIGHT / h : 1;
    this.lift = -box.min.y * this.unit;
  }

  private make(): Actor {
    const root = new THREE.Group();
    root.add(cloneSkinned(this.model.scene));
    const mixer = new THREE.AnimationMixer(root);
    const acts = new Map<Act, THREE.AnimationAction>();
    for (const a of ['idle', 'walk', 'run', 'attack', 'death'] as Act[]) {
      const clip = this.model.clips.find((c) => c.name.toLowerCase().includes(a));
      if (!clip) continue;
      const action = mixer.clipAction(clip);
      if (a === 'death') {
        action.setLoop(THREE.LoopOnce, 1);
        action.clampWhenFinished = true;
      }
      acts.set(a, action);
    }
    this.group.add(root);
    return { root, mixer, acts, cur: null, seen: true };
  }

  begin(): void {
    for (const a of this.active.values()) a.seen = false;
  }

  put(key: number, x: number, y: number, z: number, yaw: number, pitch: number, scale: number, act: Act, rate: number, dt: number): void {
    let a = this.active.get(key);
    if (!a) {
      if (this.active.size >= this.cap) return;
      a = this.free.pop() ?? this.make();
      a.root.visible = true;
      a.cur = null;
      this.active.set(key, a);
    }
    a.seen = true;
    a.root.position.set(x, y + this.lift * scale, z);
    a.root.rotation.set(a.acts.has('death') ? 0 : pitch, yaw, 0, 'YXZ');
    a.root.scale.setScalar(this.unit * scale);
    const pick = a.acts.has(act) ? act : act === 'run' && a.acts.has('walk') ? 'walk' : act === 'walk' && a.acts.has('run') ? 'run' : a.acts.has('idle') ? 'idle' : null;
    if (pick !== a.cur) {
      if (a.cur) a.acts.get(a.cur)?.fadeOut(0.15);
      if (pick) a.acts.get(pick)!.reset().fadeIn(0.15).play();
      a.cur = pick;
    }
    a.mixer.timeScale = rate;
    a.mixer.update(dt);
  }

  end(): void {
    for (const [k, a] of this.active) {
      if (a.seen) continue;
      a.root.visible = false;
      a.mixer.stopAllAction();
      this.active.delete(k);
      this.free.push(a);
    }
  }
}
