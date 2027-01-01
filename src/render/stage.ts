import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import type { LightSpot, MapData } from '../config/maps.ts';
import { clamp, damp } from '../core/math.ts';
import { shared, skyEnv, type Quality } from './materials.ts';

/** เรนเดอเรอร์ กล้อง แสง หมอก และ bloom; ปรับความละเอียดอัตโนมัติเมื่อเครื่องไม่ไหว */

const PITCH = 0.9;
interface PooledLight { light: THREE.PointLight; spot: LightSpot | null; k: number }
interface Flash { light: THREE.PointLight; t: number; dur: number; power: number }

export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(38, 1, 2, 140);
  quality: Quality;
  private composer: EffectComposer | null = null;
  private bloom: UnrealBloomPass | null = null;
  private sun: THREE.DirectionalLight | null = null;
  private lights: PooledLight[] = [];
  private flashes: Flash[] = [];
  private torches: { spot: THREE.SpotLight; target: THREE.Object3D }[] = [];
  private map: MapData | null = null;
  private trauma = 0;
  private readonly focus = new THREE.Vector3();
  private kick = new THREE.Vector2();
  private ratio = 1;
  private slow = 0;
  private fast = 0;
  shakeScale = 1;
  zoom = 1;

  constructor(canvas: HTMLCanvasElement, quality: Quality) {
    this.quality = quality;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: quality !== 'low', powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.CustomToneMapping; // โค้งสีอยู่ใน materials.ts
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.camera.rotation.order = 'YXZ';
    this.ratio = this.maxRatio();
  }

  private maxRatio(): number {
    return Math.min(window.devicePixelRatio || 1, this.quality === 'high' ? 1.75 : this.quality === 'medium' ? 1.4 : 1);
  }

  /** จัดแสงใหม่ตามด่าน */
  setup(map: MapData, players: number): void {
    this.scene.clear();
    this.noMirror.length = 0;
    this.lights = [];
    this.flashes = [];
    this.torches = [];
    this.map = map;
    const q = this.quality;
    shared.uNight.value = map.night ? 1 : 0;
    this.scene.environment?.dispose();
    this.scene.environment = q === 'low' ? null : skyEnv(this.renderer, map.night);
    if (map.night) {
      this.scene.background = new THREE.Color(0x05080c);
      this.scene.fog = new THREE.FogExp2(0x0b1218, 0.026);
      this.scene.add(new THREE.HemisphereLight(0x7f9db8, 0x24221f, q === 'low' ? 1.9 : 1.25));
      this.sun = new THREE.DirectionalLight(0x9dbbe0, 1.5);
      this.sun.userData.dir = new THREE.Vector3(-0.5, 1, -0.28);
      this.renderer.toneMappingExposure = 1.35;
    } else {
      this.scene.background = new THREE.Color(0x3b3a40);
      this.scene.fog = new THREE.FogExp2(0xa98873, 0.0115);
      this.scene.add(new THREE.HemisphereLight(0x9db0cc, 0x54463c, q === 'low' ? 1.5 : 0.85));
      this.sun = new THREE.DirectionalLight(0xffb478, 3.6);
      this.sun.userData.dir = new THREE.Vector3(0.95, 0.72, 0.42);
      this.renderer.toneMappingExposure = 1.05;
    }
    this.scene.environmentIntensity = map.night ? 1.9 : 0.9;
    const sun = this.sun;
    sun.castShadow = true;
    const size = q === 'high' ? 2048 : q === 'medium' ? 1536 : 1024;
    sun.shadow.mapSize.set(size, size);
    const ext = 23;
    Object.assign(sun.shadow.camera, { left: -ext, right: ext, top: ext, bottom: -ext, near: 1, far: 90 });
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.035;
    this.scene.add(sun, sun.target);

    const nl = q === 'high' ? 6 : q === 'medium' ? 4 : map.night ? 2 : 0;
    for (let i = 0; i < nl; i++) {
      const light = new THREE.PointLight(0xffffff, 0, 11, 1.7);
      this.scene.add(light);
      this.lights.push({ light, spot: null, k: 0 });
    }
    for (let i = 0; i < (q === 'low' ? 1 : 3); i++) {
      const light = new THREE.PointLight(0xffffff, 0, 13, 1.6);
      this.scene.add(light);
      this.flashes.push({ light, t: 1, dur: 1, power: 0 });
    }
    if (map.night) {
      this.setTorches(players);
      this.scene.add(this.fill);
    }
    this.buildComposer();
    this.resize();
  }

  /** ไฟฉายหนึ่งดวงต่อผู้เล่น (ดวงแรกของเรามีเงา) */
  setTorches(n: number): void {
    if (!this.map?.night) return;
    while (this.torches.length < n) {
      const first = this.torches.length === 0;
      const spot = new THREE.SpotLight(0xfff1d6, first ? TORCH : TORCH * 0.6, 26, 0.46, 0.6, 0.85);
      if (first && this.quality === 'high') {
        spot.castShadow = true;
        spot.shadow.mapSize.set(1024, 1024);
        spot.shadow.camera.near = 0.6;
        spot.shadow.bias = -0.002;
        spot.shadow.normalBias = 0.03;
      }
      const target = new THREE.Object3D();
      spot.target = target;
      this.scene.add(spot, target);
      this.torches.push({ spot, target });
    }
  }
  torch(i: number, x: number, z: number, aim: number, on: boolean): void {
    const t = this.torches[i];
    if (!t) return;
    t.spot.visible = true;
    t.spot.intensity = on ? (i === 0 ? TORCH : TORCH * 0.6) : 0;
    t.spot.position.set(x + Math.sin(aim) * 0.35, 1.75, z + Math.cos(aim) * 0.35);
    t.target.position.set(x + Math.sin(aim) * 9, 0.2, z + Math.cos(aim) * 9);
  }
  /** ไฟอ่อน ๆ เหนือหัวผู้เล่นของเรา ให้แยกตัวออกจากพื้นมืดเสมอ */
  readonly fill = new THREE.PointLight(0xffe2bd, 9, 9, 1.4);
  get torchCount(): number {
    return this.torches.length;
  }

  /* ---------- ภาพสะท้อนบนถนนเปียก ---------- */

  private mirror: THREE.WebGLRenderTarget | null = null;
  private readonly mirrorCam = new THREE.PerspectiveCamera();
  /** วัตถุที่ไม่ต้องวาดในเงาสะท้อน (พื้น รอยบนพื้น หมอก) */
  readonly noMirror: THREE.Object3D[] = [];
  private mirrorTick = 0;

  private renderMirror(): void {
    const rt = this.mirror;
    if (!rt || this.mirrorTick++ % 2) return; // ครึ่งอัตราเฟรมก็เนียนพอ
    const c = this.camera;
    const m = this.mirrorCam;
    m.copy(c, false);
    m.position.set(c.position.x, -c.position.y, c.position.z);
    fwd.set(0, 0, -1).applyQuaternion(c.quaternion);
    up.set(0, 1, 0).applyQuaternion(c.quaternion);
    m.up.set(up.x, -up.y, up.z);
    m.lookAt(m.position.x + fwd.x, m.position.y - fwd.y, m.position.z + fwd.z);
    m.updateMatrixWorld();
    shared.uMirrorM.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(m.projectionMatrix).multiply(m.matrixWorldInverse);
    const seen = this.noMirror.map((o) => o.visible);
    for (const o of this.noMirror) o.visible = false;
    const shadows = this.renderer.shadowMap.autoUpdate;
    const tone = this.renderer.toneMapping;
    const hole = shared.uHole.value.w;
    shared.uHole.value.w = -1;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.setRenderTarget(rt);
    this.renderer.clear();
    this.renderer.render(this.scene, m);
    this.renderer.setRenderTarget(null);
    this.renderer.toneMapping = tone;
    this.renderer.shadowMap.autoUpdate = shadows;
    shared.uHole.value.w = hole;
    this.noMirror.forEach((o, i) => (o.visible = seen[i]!));
  }

  private buildComposer(): void {
    this.composer?.dispose();
    this.composer = null;
    this.mirror?.dispose();
    this.mirror = null;
    shared.uMirror.value = null;
    shared.uMirrorK.value = 0;
    if (this.quality !== 'high') return;
    this.mirror = new THREE.WebGLRenderTarget(640, 360, { type: THREE.HalfFloatType });
    shared.uMirror.value = this.mirror.texture;
    shared.uMirrorK.value = 1;
    const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(this.renderer, rt);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), this.map?.night ? 0.5 : 0.25, 0.6, 1.0);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
  }

  resize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setPixelRatio(this.ratio);
    this.renderer.setSize(w, h, false);
    this.composer?.setPixelRatio(this.ratio);
    this.composer?.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  /** ระยะกล้อง: จอแนวตั้งถอยออกเพื่อให้เห็นด้านข้างพอเล่น */
  private distance(): number {
    const a = this.camera.aspect;
    const small = window.innerHeight < 500 ? 0.86 : 1; // จอเตี้ย (มือถือแนวนอน) เข้าใกล้ขึ้นให้ตัวละครไม่จิ๋ว
    return (a < 1 ? 16.5 + (1 - a) * 11 : a < 1.5 ? 16.8 : 15.4) * small * this.zoom;
  }

  flash(x: number, y: number, z: number, color: number, power: number, dur: number, dist = 13): void {
    let f = this.flashes[0];
    if (!f) return;
    for (const c of this.flashes) if (c.t / c.dur > f.t / f.dur) f = c;
    f.light.position.set(x, y, z);
    f.light.color.set(color);
    f.light.distance = dist;
    f.t = 0;
    f.dur = dur;
    f.power = power;
  }
  shake(v: number): void {
    this.trauma = Math.min(1, this.trauma + v);
  }
  /** กล้องสะบัดตามแรงถีบ */
  recoil(dx: number, dz: number, k: number): void {
    this.kick.x -= dx * k;
    this.kick.y -= dz * k;
  }

  follow(x: number, z: number, panX: number, panZ: number, dt: number, snap = false): void {
    const lim = (this.map?.half ?? 40) - 5;
    const k = snap ? 1 : damp(7, dt);
    this.focus.x += (clamp(x + panX, -lim, lim) - this.focus.x) * k;
    this.focus.z += (clamp(z + panZ, -lim, lim) - this.focus.z) * k;
  }

  update(dt: number, time: number, orbit = 0): void {
    const d = this.distance();
    this.trauma = Math.max(0, this.trauma - dt * 1.9);
    this.kick.multiplyScalar(Math.exp(-16 * dt));
    const s = this.trauma * this.trauma * this.shakeScale;
    const n = (a: number): number => Math.sin(time * 47 + a * 17) * 0.6 + Math.sin(time * 83 + a * 31) * 0.4;
    const fx = this.focus.x + n(1) * s * 0.75 + this.kick.x * this.shakeScale;
    const fz = this.focus.z + n(2) * s * 0.75 + this.kick.y * this.shakeScale;
    const cam = this.camera;
    cam.position.set(fx + Math.sin(orbit) * Math.cos(PITCH) * d, Math.sin(PITCH) * d + n(3) * s * 0.4, fz + Math.cos(orbit) * Math.cos(PITCH) * d);
    cam.lookAt(fx, 0.6, fz);
    cam.rotation.z += n(4) * s * 0.03;
    cam.updateMatrixWorld();

    const sun = this.sun;
    if (sun) {
      // ล็อกตำแหน่งเงาเป็นช่วง ๆ กันขอบเงาสั่น
      const sx = Math.round(this.focus.x * 2) / 2;
      const sz = Math.round(this.focus.z * 2) / 2;
      const dir = sun.userData.dir as THREE.Vector3;
      sun.position.set(sx + dir.x * 32, dir.y * 32, sz + dir.z * 32);
      sun.target.position.set(sx, 0, sz);
    }
    this.updateLights(dt, time);
    shared.uTime.value = time;
  }

  /** แหล่งไฟเพิ่มของฉาก (ถังไฟ) */
  extra: LightSpot[] = [];
  private updateLights(dt: number, time: number): void {
    if (this.map && this.lights.length) {
      const near = [...this.map.lights, ...this.extra].map((l) => ({ l, d: (l.x - this.focus.x) ** 2 + (l.z - this.focus.z) ** 2 })).sort((a, b) => a.d - b.d).slice(0, this.lights.length);
      const want = new Set(near.map((n) => n.l));
      for (const p of this.lights) if (p.spot && !want.has(p.spot) && p.k < 0.02) p.spot = null;
      const taken = new Set(this.lights.map((p) => p.spot));
      for (const n of near) {
        if (taken.has(n.l)) continue;
        const free = this.lights.find((p) => !p.spot);
        if (!free) break;
        free.spot = n.l;
        free.k = 0;
        free.light.position.set(n.l.x, n.l.y, n.l.z);
        free.light.color.set(n.l.color);
      }
      for (const p of this.lights) {
        const on = p.spot !== null && want.has(p.spot);
        p.k += ((on ? 1 : 0) - p.k) * damp(6, dt);
        let f = 1;
        if (p.spot?.flicker) f = Math.sin(time * 31 + p.spot.x) * Math.sin(time * 7.3 + p.spot.z) > 0.55 ? 0.15 : 1;
        if (p.spot && p.spot.y < 1.6) f = 0.78 + Math.sin(time * 13 + p.spot.x) * 0.12 + Math.sin(time * 29 + p.spot.z) * 0.1;
        p.light.intensity = p.spot ? p.spot.power * p.k * f : 0;
      }
    }
    for (const f of this.flashes) {
      f.t += dt;
      const k = Math.max(0, 1 - f.t / f.dur);
      f.light.intensity = f.power * k * k;
    }
  }

  /** ลด/เพิ่มความละเอียดภาพตามเวลาที่ใช้ต่อเฟรม */
  adapt(rawDt: number): void {
    if (rawDt > 0.25) return;
    if (rawDt > 1 / 42) this.slow += rawDt;
    else this.slow = Math.max(0, this.slow - rawDt * 0.7);
    this.fast = rawDt < 1 / 57 ? this.fast + rawDt : 0;
    if (this.slow > 1.5 && this.ratio > 0.6) {
      this.ratio = Math.max(0.6, this.ratio * 0.85);
      this.slow = 0;
      this.resize();
    } else if (this.fast > 12 && this.ratio < this.maxRatio()) {
      this.ratio = Math.min(this.maxRatio(), this.ratio * 1.12);
      this.fast = 0;
      this.resize();
    }
  }

  render(): void {
    this.renderMirror();
    if (this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }
  get pixelRatio(): number {
    return this.ratio;
  }

  /** จุดบนจอ → จุดบนระนาบสูง y */
  private readonly ray = new THREE.Raycaster();
  private readonly ndc = new THREE.Vector2();
  private readonly plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly hit = new THREE.Vector3();
  pick(px: number, py: number, y: number): THREE.Vector3 {
    this.ndc.set((px / window.innerWidth) * 2 - 1, -(py / window.innerHeight) * 2 + 1);
    this.ray.setFromCamera(this.ndc, this.camera);
    this.plane.constant = -y;
    this.ray.ray.intersectPlane(this.plane, this.hit);
    return this.hit;
  }
  private readonly pv = new THREE.Vector3();
  /** จุดในโลก → พิกัด CSS pixel (z > 1 = หลังกล้อง) */
  project(x: number, y: number, z: number): { x: number; y: number; behind: boolean } {
    this.pv.set(x, y, z).project(this.camera);
    return { x: (this.pv.x * 0.5 + 0.5) * window.innerWidth, y: (-this.pv.y * 0.5 + 0.5) * window.innerHeight, behind: this.pv.z > 1 };
  }
}
/** ความแรงไฟฉาย (จางช้ากว่าจริง เพื่อให้เห็นไกลโดยไม่ขาวตรงหน้า) */
const TORCH = 21;
const fwd = new THREE.Vector3();
const up = new THREE.Vector3();
