import * as THREE from 'three';
import { BARREL, type PickupKind } from '../config/balance.ts';
import { PROPS } from '../config/props.ts';
import { MISSION } from '../config/extras.ts';
import { WEAPONS, type WeaponId } from '../config/weapons.ts';
import { ZOMBIES, ZOMBIE_KINDS, type ZombieKind } from '../config/zombies.ts';
import { clamp, wrapAngle } from '../core/math.ts';
import { KF, ZS, type Fx } from '../sim/types.ts';
import type { World } from '../sim/world.ts';
import { GlbActors, type Act } from './actors.ts';
import { groundFog, rain } from './ambience.ts';
import { assets } from './assets.ts';
import { CORPSE_LIFE, playerAnim, poseCorpse, posePlayer, poseZombie, zombieAnim, type Corpse, type PlayerAnim, type ZombieAnim } from './anim.ts';
import { City } from './city.ts';
import { lib } from './library.ts';
import { beamMaterial, plainTint, shared, solid, type Quality } from './materials.ts';
import { DK, Debris, GroundDecals, Particles, SH } from './particles.ts';
import { SkelPose, SkinBatch } from './skinned.ts';
import type { Stage } from './stage.ts';

/** แปลสถานะของ World เป็นภาพ 3D และเอฟเฟกต์ ไม่แก้สถานะเกมใด ๆ */

export const PLAYER_COLORS = [0xffd21f, 0x35c8ff, 0xff5fa8, 0x6fdc5a] as const;
export const playerColor = (id: number): number => PLAYER_COLORS[(id - 1) % 4]!;

const CAPS: Record<ZombieKind, number> = { walker: 130, runner: 120, brute: 34, spitter: 44, bloater: 40, golden: 3, titan: 4, pret: 4, krasue: 4 };
/** ไฟบอกชนิดหัวโจก: เกราะหนา คลั่ง ไฟลุก */
const ELITE_COLOR = [0, 0x8fbcff, 0xff3a2a, 0xff8a20] as const;
const SHIRTS = [0xffffff, 0xc9d4dc, 0xd8c8b0, 0xb8c4b0, 0xc8b0b0, 0xa8b0c0, 0xe0dccc];
const PICK_ITEM: Record<PickupKind, string> = { ammo: 'p_ammo', med: 'p_med', armor: 'p_armor', nade: 'p_nade', coins: 'p_coins', supply: 'p_supply' };
const TRACER: Partial<Record<WeaponId, number>> = { spas: 0xffb45a, magnum: 0xfff0b0, m249: 0xff8a4a, ak: 0xffc25a };
const rnd = (a: number, b: number): number => a + Math.random() * (b - a);

const PICK_COLOR: Record<PickupKind, number> = { ammo: 0xffd21f, med: 0xff5a5a, armor: 0x58b4ff, nade: 0x9fe05a, coins: 0xffc93a, supply: 0xff6a3a };

export class GameView {
  readonly world: World;
  readonly stage: Stage;
  readonly city: City;
  readonly root = new THREE.Group();
  /** เวลาหยุดภาพสั้น ๆ ที่ขอไว้ (main loop ใช้เฉพาะเล่นเดี่ยว) */
  hitstop = 0;
  gore = true;

  /** ฝูงแยกตามโมเดล (สร้างเมื่อโมเดลโหลดเสร็จ) */
  private readonly skins = new Map<string, SkinBatch>();
  private readonly zAnims: ZombieAnim[] = [];
  private readonly quality: Quality;
  private readonly glbs = new Map<ZombieKind, GlbActors>();
  private readonly heroGlb: GlbActors | null;
  private readonly pose = new SkelPose();
  private corpses: Corpse[] = [];
  private readonly predicted = new Set<string>();
  private readonly particles: Particles;
  private readonly decals: GroundDecals;
  private readonly shells: Debris;
  private readonly gibs: Debris;
  private readonly tracers: THREE.InstancedMesh;
  private readonly orbs: THREE.InstancedMesh;
  private readonly rockets: THREE.InstancedMesh;
  private readonly nadeMesh: THREE.InstancedMesh;

  private readonly pickMeshes = new Map<number, THREE.Mesh>();
  private readonly mat: THREE.Material;
  private readonly held = new Map<number, { id: WeaponId; obj: THREE.Object3D }>();
  private readonly anims = new Map<number, PlayerAnim>();
  private readonly torchBeams: THREE.Mesh[] = [];
  private readonly rainFocus = { value: new THREE.Vector2() };
  private readonly budget: number;
  private ambT = 0;
  time = 0;

  constructor(world: World, stage: Stage) {
    this.world = world;
    this.stage = stage;
    const q = stage.quality;
    this.budget = q === 'high' ? 1 : q === 'medium' ? 0.65 : 0.35;
    stage.setup(world.map, Math.max(1, world.players.size));
    stage.scene.add(this.root);
    this.city = new City(world, q);
    this.root.add(this.city.group);
    this.quality = q;
    this.mat = solid(q, lib.item('m4').set, { metal: 0.45 });
    for (const k of ['m4', 'nade', ...Object.values(PICK_ITEM)]) plainTint(lib.item(k).geo);

    for (const k of ZOMBIE_KINDS) {
      const model = assets.models.get(k);
      if (model) {
        const g = new GlbActors(model, CAPS[k]);
        this.glbs.set(k, g);
        this.root.add(g.group);
      }
    }
    const hm = assets.models.get('player');
    this.heroGlb = hm ? new GlbActors(hm, 4) : null;
    if (this.heroGlb) this.root.add(this.heroGlb.group);

    this.particles = new Particles(Math.round(1600 * this.budget) + 200);
    this.decals = new GroundDecals(Math.round(260 * this.budget) + 40, 140, world.map.night);
    this.shells = new Debris(Math.round(160 * this.budget) + 30, lib.item('shells').geo, [0.022, 0.022, 0.05]);
    this.gibs = new Debris(Math.round(110 * this.budget) + 20, lib.item('gib').geo, [0.2, 0.12, 0.24]);
    this.gibs.onLand = (x, z, big) => {
      if (big && this.gore && Math.random() < 0.5) this.decals.stamp(DK.blood, x, z, rnd(0.5, 1), 0x6e0d0a, 0.85);
    };
    this.root.add(this.particles.mesh, this.decals.mesh, this.shells.mesh, this.gibs.mesh);

    const addMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
    const tg = new THREE.BoxGeometry(0.045, 0.045, 1);
    tg.translate(0, 0, -0.5);
    this.tracers = this.instanced(tg, addMat, 180);
    this.orbs = this.instanced(new THREE.IcosahedronGeometry(0.2, 1), new THREE.MeshBasicMaterial({ color: 0xffffff }), 40);
    for (const m of [this.tracers, this.orbs]) m.setColorAt(0, new THREE.Color(1, 1, 1));
    this.rockets = this.instanced(plainTint(lib.item('bangfai').geo.clone().translate(0, -0.1, -0.2).scale(0.5, 0.5, 0.6)), this.mat, 16);
    this.nadeMesh = this.instanced(plainTint(lib.item('nade').geo.clone().scale(1.5, 1.5, 1.5)), this.mat, 12);

    stage.extra = this.city.fires.map((f) => ({ x: f.x, z: f.z, y: 1.5, color: 0xff8a34, power: 11, flicker: false }));
    stage.noMirror.push(...this.city.grounds, this.decals.mesh);
    if (q !== 'low') {
      const fog = groundFog(world.map.half, world.map.night, q === 'high' ? 44 : 24);
      this.root.add(fog);
      stage.noMirror.push(fog);
    }
    if (world.map.night) {
      if (q !== 'low') this.root.add(rain(q === 'high' ? 900 : 450, this.rainFocus));
      const cone = new THREE.CylinderGeometry(0.06, 3.3, 9, 20, 1, true);
      cone.rotateX(-Math.PI / 2);
      cone.translate(0, 0, 4.5);
      for (let i = 0; i < 4; i++) {
        const b = new THREE.Mesh(cone, beamMaterial(0xfff1d6, i === 0 ? 0.11 : 0.08));
        b.visible = false;
        b.renderOrder = 6;
        this.torchBeams.push(b);
        this.root.add(b);
      }
    }
    const p = world.self;
    stage.follow(p.x, p.z, 0, 0, 1, true);
  }

  private instanced(g: THREE.BufferGeometry, m: THREE.Material, n: number): THREE.InstancedMesh {
    const im = new THREE.InstancedMesh(g, m, n);
    im.count = 0;
    im.frustumCulled = false;
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.root.add(im);
    return im;
  }

  /* ---------------- per frame ---------------- */

  update(dt: number): void {
    this.time += dt;
    const t = this.time;
    this.decals.begin(t);
    this.drawZombies(dt);
    this.drawPlayers(dt);
    this.drawShots();
    this.drawPickups(dt);
    this.drawTurrets(dt);
    this.drawGround();
    this.ambient(dt);
    this.shells.update(dt);
    this.gibs.update(dt);
    this.particles.update(dt);
    this.decals.end();
    this.city.update(dt, t);
    const me = this.world.self;
    this.rainFocus.value.set(me.x, me.z);

    // ช่องเจาะตึกให้เห็นตัวเรา
    const s = this.stage.project(me.x, 0.9, me.z);
    const r = this.stage.pixelRatio;
    const d = this.stage.camera.position.distanceTo(v3.set(me.x, 0.9, me.z));
    shared.uHole.value.set(s.x * r, (window.innerHeight - s.y) * r, (window.innerHeight / d) * 3.4 * r, d - 0.7);
  }

  private drawZombies(dt: number): void {
    const w = this.world;
    for (const r of this.skins.values()) r.begin();
    for (const g of this.glbs.values()) g.begin();
    const p = this.pose;
    for (const z of w.zombies) {
      if (!z.active || z.ghost > 0) continue;
      p.reset();
      const glb = this.glbs.get(z.kind);
      if (glb) {
        const act: Act = z.state === ZS.windup || z.state === ZS.cast ? 'attack' : z.moving > 3.4 ? 'run' : z.moving > 0.3 ? 'walk' : 'idle';
        glb.put(z.slot * 256 + z.gen, z.x, 0, z.z, z.a, 0, z.def.scale, act, 1, dt);
      } else {
        let an = this.zAnims[z.slot];
        if (!an || an.gen !== z.gen) this.zAnims[z.slot] = an = zombieAnim(z.gen);
        const batch = this.skin(lib.look(z.kind, z.seed));
        if (z.kind === 'walker') p.tint = SHIRTS[Math.floor(z.seed * 31.7) % SHIRTS.length]!;
        if (z.kind === 'golden') p.gold = 1;
        poseZombie(p, batch.model, lib.clips, z, an, this.time, dt);
        batch.push(p);
      }
      if (z.burn > 0 || z.elite === 3) {
        if (Math.random() < dt * 26) this.particles.emit({ x: z.x + rnd(-0.28, 0.28), y: rnd(0.3, 1.5) * z.def.scale, z: z.z + rnd(-0.28, 0.28), vx: rnd(-0.3, 0.3), vy: rnd(1, 2.2), vz: rnd(-0.3, 0.3), life: rnd(0.3, 0.6), size: rnd(0.35, 0.65), grow: 0.25, color: Math.random() < 0.5 ? 0xff6a1a : 0xffb040, add: 0.95, hot: 1.7, shape: SH.smoke });
        if (Math.random() < dt * 5) this.particles.emit({ x: z.x, y: 1.7 * z.def.scale, z: z.z, vy: 1.3, life: 1.1, size: 0.5, grow: 2.4, color: 0x1c1a19, alpha: 0.4, shape: SH.smoke });
        this.decals.draw(DK.glow, z.x, z.z, 2.6, 2.6, 0, 0xff7a20, 0.4);
      }
      if (z.elite) this.decals.draw(DK.ring, z.x, z.z, z.def.radius * 3.6, z.def.radius * 3.6, 0, ELITE_COLOR[z.elite]!, 0.6);
      if (z.state === ZS.charge && z.kind === 'runner') this.particles.emit({ x: z.x, y: 0.15, z: z.z, vy: 0.5, life: 0.4, size: 0.4, grow: 2, color: 0x8a8378, alpha: 0.35, shape: SH.smoke });
      if (z.state === ZS.rise && Math.random() < dt * 30 * this.budget) {
        this.particles.emit({ x: z.x + rnd(-0.5, 0.5), y: 0.1, z: z.z + rnd(-0.5, 0.5), vx: rnd(-1, 1), vy: rnd(1, 2.6), vz: rnd(-1, 1), life: 0.6, size: 0.4, grow: 2.2, color: 0x6b6257, alpha: 0.5, shape: SH.smoke, grav: 3 });
      }
      if (z.kind === 'golden' && Math.random() < dt * 30) this.particles.emit({ x: z.x + rnd(-0.3, 0.3), y: rnd(0.4, 1.6), z: z.z + rnd(-0.3, 0.3), vy: 0.6, life: 0.7, size: 0.22, color: 0xffe07a, add: 1, shape: SH.star, hot: 2 });
      if (z.def.boss) {
        const c = z.kind === 'krasue' ? 0xff3a1a : z.kind === 'pret' ? 0xb02020 : 0xff6a1a;
        this.decals.draw(DK.glow, z.x, z.z, z.def.radius * 5, z.def.radius * 5, 0, c, 0.35);
        if (z.kind === 'krasue' && Math.random() < dt * 40) this.particles.emit({ x: z.x + rnd(-0.4, 0.4), y: rnd(0.5, 1.8), z: z.z + rnd(-0.4, 0.4), vy: rnd(0.4, 1.4), life: 0.6, size: 0.3, grow: 0.3, color: 0xff5a20, add: 1, hot: 1.6 });
        if (z.state === ZS.charge && Math.random() < dt * 60) this.particles.emit({ x: z.x + rnd(-0.6, 0.6), y: 0.2, z: z.z + rnd(-0.6, 0.6), vy: 1, life: 0.7, size: 0.8, grow: 2.4, color: 0x8a7f70, alpha: 0.5, shape: SH.smoke });
      }
    }
    this.corpses = this.corpses.filter((c) => {
      c.t += dt;
      if (c.y > 0 || c.vy > 0) {
        c.vy -= 16 * dt;
        c.y = Math.max(0, c.y + c.vy * dt);
        if (c.y <= 0) c.vy = 0;
      }
      const air = c.y > 0;
      c.x += c.vx * dt;
      c.z += c.vz * dt;
      const f = Math.exp(-(air ? 0.6 : 6) * dt);
      c.vx *= f;
      c.vz *= f;
      w.col.resolve(c, 0.3);
      if (air) {
        c.yaw += c.spin * dt;
        c.tumble += c.spin * 0.8 * dt;
      } else c.tumble *= Math.exp(-14 * dt);
      const glb = this.glbs.get(c.kind);
      if (glb) glb.put(-1 - Math.floor(c.seed * 1e9), c.x, c.y, c.z, c.yaw, 0, c.scale, 'death', 1, dt);
      else {
        p.reset();
        const batch = this.skin(c.model);
        poseCorpse(p, batch.model, lib.clips, c);
        if (c.kind === 'golden') p.gold = 1;
        batch.push(p);
      }
      return c.t < CORPSE_LIFE;
    });
    for (const g of this.glbs.values()) g.end();
  }

  private skin(name: string): SkinBatch {
    let b = this.skins.get(name);
    if (!b) {
      const hero = name.startsWith('hero');
      const big = name === 'titan' || name === 'pret' || name === 'krasue';
      b = new SkinBatch(lib.chars.get(name)!, hero ? 4 : big ? 6 : name === 'runner' ? 130 : 90, this.quality, this.quality === 'low' ? null : hero ? 0x5fe8ff : big ? null : 0xff3b2a, hero);
      b.begin();
      this.skins.set(name, b);
      this.root.add(b.group);
    }
    return b;
  }

  private weaponObject(id: WeaponId): THREE.Object3D {
    const glb = assets.models.get(id);
    if (glb) return glb.scene.clone(true);
    const m = new THREE.Mesh(plainTint(lib.item(id).geo), this.mat);
    m.castShadow = true;
    return m;
  }

  private drawPlayers(dt: number): void {
    const w = this.world;
    const night = w.map.night;
    if (night && this.stage.torchCount < w.players.size) this.stage.setTorches(w.players.size);
    this.heroGlb?.begin();
    for (const b of this.torchBeams) b.visible = false;
    let ti = 1;
    for (const q of w.players.values()) {
      let an = this.anims.get(q.id);
      if (!an) this.anims.set(q.id, (an = playerAnim()));
      const p = this.pose.reset();
      const col = playerColor(q.id);
      const batch = this.skin(lib.hero(q.id));
      posePlayer(p, batch.model, lib.clips, q, an, col, this.time, dt);
      const mine = q.id === w.me;
      if (this.heroGlb) {
        const act: Act = q.state !== 'up' ? 'death' : q.swingT < 0.3 ? 'attack' : an.speed > 0.6 ? 'run' : 'idle';
        this.heroGlb.put(q.id, q.x, 0, q.z, q.aim, p.pitch, 1, act, 1, dt);
      } else batch.push(p);

      // อาวุธในมือ
      let h = this.held.get(q.id);
      if (!h || h.id !== q.weapon) {
        if (h) this.root.remove(h.obj);
        h = { id: q.weapon, obj: this.weaponObject(q.weapon) };
        h.obj.matrixAutoUpdate = false;
        this.root.add(h.obj);
        this.held.set(q.id, h);
      }
      h.obj.visible = q.state === 'up';
      h.obj.matrix.copy(an.gun);
      h.obj.matrixWorldNeedsUpdate = true;

      // วงสีใต้เท้า + ไฟฉาย
      const up = q.state === 'up';
      this.decals.draw(DK.marker, q.x, q.z, 1.3, 1.3, 0, up ? col : 0xff3a2a, up ? (mine ? 0.28 : 0.55) : 1);
      if (q.adren) {
        this.decals.draw(DK.glow, q.x, q.z, 4.4, 4.4, 0, 0xff3a5a, 0.55);
        if (Math.random() < dt * 30) this.particles.emit({ x: q.x + rnd(-0.3, 0.3), y: rnd(0.2, 1.5), z: q.z + rnd(-0.3, 0.3), vy: 1.6, life: 0.5, size: 0.22, color: 0xff4a6a, add: 1, hot: 1.8 });
      }
      if (night) {
        const slot = mine ? 0 : ti++;
        this.stage.torch(slot, q.x, q.z, q.aim, up);
        if (q.id === w.me) this.stage.fill.position.set(q.x + 0.6, 3.2, q.z + 1.6);
        const b = this.torchBeams[slot];
        if (b && up) {
          b.visible = true;
          b.position.set(q.x + Math.sin(q.aim) * 0.4, 1.45, q.z + Math.cos(q.aim) * 0.4);
          b.rotation.set(0.1, q.aim, 0, 'YXZ');
        }
      }
    }
    for (const [id, h] of this.held) {
      if (w.players.has(id)) continue;
      this.root.remove(h.obj);
      this.held.delete(id);
      this.anims.delete(id);
    }
    if (night) for (; ti < this.stage.torchCount; ti++) this.stage.torch(ti, 0, 0, 0, false);
    for (const r of this.skins.values()) r.end();
    this.heroGlb?.end();
  }

  private drawShots(): void {
    const w = this.world;
    let n = 0;
    let r = 0;
    for (const b of w.bullets) {
      if (!b.on) continue;
      const a = Math.atan2(b.dx, b.dz);
      if (b.blast > 0) {
        if (r < 16) this.rockets.setMatrixAt(r++, m4.makeRotationY(a).setPosition(b.x, 1.25, b.z));
        this.particles.emit({ x: b.x - b.dx * 0.3, y: 1.25, z: b.z - b.dz * 0.3, vx: rnd(-0.5, 0.5), vy: rnd(0, 0.8), vz: rnd(-0.5, 0.5), life: 0.6, size: 0.35, grow: 2.6, color: 0xb0a8a0, alpha: 0.55, shape: SH.smoke });
        this.particles.emit({ x: b.x - b.dx * 0.3, y: 1.25, z: b.z - b.dz * 0.3, life: 0.14, size: 0.6, color: 0xffa23a, add: 1, hot: 2.4 });
        continue;
      }
      if (b.w === 'flame') {
        const k = 1 - b.left / WEAPONS.flame.range;
        if (Math.random() < 0.55) this.particles.emit({ x: b.x, y: 1.2 - k * 0.3, z: b.z, vx: b.dx * 4, vy: rnd(0.2, 1.3), vz: b.dz * 4, life: 0.26 + k * 0.25, size: 0.35 + k * 0.9, grow: 1.4, color: Math.random() < 0.45 ? 0xff5a14 : 0xffb03a, add: 0.95, hot: 1.9, shape: SH.smoke, drag: 3 });
        continue;
      }
      const gone = WEAPONS[b.w].range - b.left;
      if (gone < 0.4 || n >= 180) continue;
      const len = Math.min(gone, WEAPONS[b.w].pellets > 1 ? 1 : 2.1);
      m4.makeRotationY(a).scale(v3.set(1, 1, len)).setPosition(b.x, 1.24, b.z);
      this.tracers.setMatrixAt(n, m4);
      this.tracers.setColorAt(n, c3.set(TRACER[b.w] ?? 0xffdc8a).multiplyScalar(1.7));
      n++;
    }
    this.tracers.count = n;
    this.rockets.count = r;
    this.tracers.instanceMatrix.needsUpdate = this.rockets.instanceMatrix.needsUpdate = true;
    if (this.tracers.instanceColor) this.tracers.instanceColor.needsUpdate = true;

    let o = 0;
    for (const s of w.spits) {
      if (o >= 40) break;
      const k = clamp(s.t / s.dur, 0, 1);
      const y = 1.3 * (1 - k) + Math.sin(k * Math.PI) * 1.7 + 0.1;
      this.orbs.setMatrixAt(o, m4.makeScale(1.1, 1.1, 1.1).setPosition(s.x, y, s.z));
      this.orbs.setColorAt(o++, c3.set(s.fire ? 0xff6a20 : 0x9fe02a).multiplyScalar(2));
      this.decals.draw(DK.ring, s.tx, s.tz, 2.3, 2.3, 0, s.fire ? 0xff5a20 : 0xa6e02a, 0.5, k);
      this.particles.emit({ x: s.x, y, z: s.z, vx: rnd(-0.4, 0.4), vy: rnd(-0.3, 0.3), vz: rnd(-0.4, 0.4), life: 0.35, size: 0.35, grow: 0.3, color: s.fire ? 0xff7a2a : 0x9fe02a, add: 0.7, hot: 1.3 });
    }
    this.orbs.count = o;
    this.orbs.instanceMatrix.needsUpdate = true;
    if (this.orbs.instanceColor) this.orbs.instanceColor.needsUpdate = true;

    let g = 0;
    for (const s of w.nades) {
      if (g >= 12) break;
      const k = clamp(s.t / (s.dur * 0.72), 0, 1);
      m4.makeRotationX(s.t * 14).setPosition(s.x, 1.2 * (1 - k) + Math.sin(k * Math.PI) * 2.2 + 0.15, s.z);
      this.nadeMesh.setMatrixAt(g++, m4);
      if (s.owner === w.me) this.decals.draw(DK.ring, s.tx, s.tz, 9.2, 9.2, 0, 0xffd21f, 0.28, s.t / s.dur);
    }
    this.nadeMesh.count = g;
    this.nadeMesh.instanceMatrix.needsUpdate = true;
  }

  private drawPickups(dt: number): void {
    const w = this.world;
    for (const [id, m] of this.pickMeshes) {
      if (!w.pickups.has(id)) {
        this.root.remove(m);
        this.pickMeshes.delete(id);
      }
    }
    for (const k of w.pickups.values()) {
      let m = this.pickMeshes.get(k.id);
      if (!m) {
        m = new THREE.Mesh(lib.item(PICK_ITEM[k.kind]).geo, this.mat);
        if (k.kind !== 'supply') m.scale.setScalar(1.25);
        m.castShadow = true;
        m.position.set(k.x, k.kind === 'supply' ? 14 : 0.9, k.z);
        this.pickMeshes.set(k.id, m);
        this.root.add(m);
      }
      const sup = k.kind === 'supply';
      const target = sup ? 0 : 0.32 + Math.sin(this.time * 3 + k.id) * 0.09;
      if (sup) {
        // ร่อนลงจากฟ้า
        m.position.y = Math.max(0, m.position.y - dt * 7);
        if (Math.random() < dt * 22) this.particles.emit({ x: k.x + rnd(-0.1, 0.1), y: 1.1 + m.position.y, z: k.z, vx: 0.5, vy: rnd(1.6, 2.6), vz: rnd(-0.2, 0.2), life: 2.1, size: 0.5, grow: 4, color: 0xff5a2a, alpha: 0.5, add: 0.25, shape: SH.smoke, drag: 0.4 });
      } else {
        m.position.y += (target - m.position.y) * Math.min(1, dt * 9);
        m.rotation.y += dt * 1.8;
        m.visible = k.ttl > 5 || Math.sin(k.ttl * 14) > -0.2;
      }
      const pulse = (w.map.night ? 0.5 : 0.28) + Math.sin(this.time * 4 + k.id) * 0.1;
      this.decals.draw(DK.glow, k.x, k.z, sup ? 5 : 2, sup ? 5 : 2, 0, PICK_COLOR[k.kind], pulse);
    }
  }

  /* ---------------- ป้อมปืนและภารกิจ ---------------- */

  private readonly turretObj = new Map<number, { base: THREE.Object3D; gun: THREE.Mesh }>();
  private readonly legGeo = plainTint(new THREE.CylinderGeometry(0.025, 0.035, 0.95, 6).translate(0, -0.475, 0).rotateX(0.62));
  private readonly legMat = new THREE.MeshStandardMaterial({ color: 0x2c3034, roughness: 0.5, metalness: 0.6 });
  private drawTurrets(dt: number): void {
    const w = this.world;
    for (const t of w.turrets.values()) {
      let o = this.turretObj.get(t.id);
      if (!o) {
        const base = new THREE.Group();
        for (let i = 0; i < 3; i++) {
          const leg = new THREE.Mesh(this.legGeo, this.legMat);
          leg.rotation.y = (i / 3) * 6.283;
          leg.position.y = 0.8;
          leg.castShadow = true;
          base.add(leg);
        }
        const gun = new THREE.Mesh(plainTint(lib.item('m249').geo), this.mat);
        gun.position.y = 0.92;
        gun.castShadow = true;
        base.add(gun);
        base.position.set(t.x, 0, t.z);
        this.root.add(base);
        this.turretObj.set(t.id, (o = { base, gun }));
      }
      const k = Math.exp(-t.shotT * 30) * 0.06;
      o.gun.rotation.y = t.a;
      o.gun.position.x = -Math.sin(t.a) * k;
      o.gun.position.z = -Math.cos(t.a) * k;
      this.decals.draw(DK.marker, t.x, t.z, 1.5, 1.5, 0, playerColor(t.owner), 0.5);
      if (t.ammo < 50 && Math.random() < dt * 4) this.particles.emit({ x: t.x, y: 1.1, z: t.z, vy: 0.8, life: 1, size: 0.2, grow: 2, color: 0x8a8a8a, alpha: 0.4, shape: SH.smoke });
    }
    for (const [id, o] of this.turretObj) {
      if (w.turrets.has(id)) continue;
      this.root.remove(o.base);
      this.turretObj.delete(id);
    }
  }

  private readonly goal: { mesh: THREE.Mesh; beam: THREE.Mesh }[] = [];
  private drawMission(): void {
    const w = this.world;
    const m = w.mission;
    for (const g of this.goal) g.mesh.visible = g.beam.visible = false;
    if (!m) return;
    if (m.kind === 'hunt') {
      const z = w.zombies[m.slot];
      if (z?.active && z.gen === m.gen) this.decals.draw(DK.ring, z.x, z.z, 3.4, 3.4, 0, 0xffb02a, 0.8, (this.time * 0.9) % 1);
      return;
    }
    m.pts.forEach((p, i) => {
      let g = this.goal[i];
      if (!g) {
        const mesh = new THREE.Mesh(lib.item('p_supply').geo, this.mat);
        mesh.castShadow = true;
        const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 7, 16, 1, true).rotateX(Math.PI).translate(0, 3.5, 0), beamMaterial(0xffc62a, 0.55));
        this.root.add(mesh, beam);
        this.goal[i] = g = { mesh, beam };
      }
      if (m.kind === 'hold') {
        g.beam.visible = true;
        g.beam.position.set(p.x, 0, p.z);
        this.decals.draw(DK.ring, p.x, p.z, MISSION.holdR * 2, MISSION.holdR * 2, 0, 0xffd21f, 0.5, m.k);
        return;
      }
      if (p.s === 2 && m.kind === 'haul') return;
      const gen = m.kind === 'gens';
      g.mesh.geometry = plainTint(lib.item(gen ? 'pump' : 'p_supply').geo);
      (g.mesh as THREE.Mesh).material = gen ? (this.propMat ??= solid(this.quality, lib.item('pump').set)) : this.mat;
      g.mesh.visible = true;
      const c = p.s === 1 ? w.players.get(p.by) : undefined;
      if (c) {
        // แบกไว้บนบ่า
        g.mesh.position.set(c.x - Math.sin(c.aim) * 0.3, 1.45, c.z - Math.cos(c.aim) * 0.3);
        g.mesh.rotation.y = c.aim;
        g.mesh.scale.setScalar(0.72);
        return;
      }
      g.mesh.scale.setScalar(gen ? 0.8 : 1);
      g.mesh.position.set(p.x, 0, p.z);
      g.mesh.rotation.y = i * 1.3;
      const done = p.s === 2;
      this.decals.draw(DK.glow, p.x, p.z, 4, 4, 0, done ? 0x3ddc7a : 0xffd21f, 0.5 + Math.sin(this.time * 4) * 0.15);
      g.beam.visible = !done;
      g.beam.position.set(p.x, 0, p.z);
    });
  }
  private propMat: THREE.Material | null = null;

  private drawGround(): void {
    const w = this.world;
    for (const p of w.puddles) this.decals.draw(p.fire ? DK.fire : DK.acid, p.x, p.z, p.r * 2.5, p.r * 2.5, 0, p.fire ? 0xff7a2a : 0x7fc81f, Math.min(1, p.t * 1.5), 0, (p.x * 7.3) % 1);
    for (const t of w.teles) {
      const k = clamp(t.t / t.dur, 0, 1);
      if (t.shape === 0) this.decals.draw(DK.ring, t.x, t.z, t.r * 2, t.r * 2, 0, 0xff2a1a, 1, k);
      else this.decals.draw(DK.lane, t.x + (Math.sin(t.a) * t.len) / 2, t.z + (Math.cos(t.a) * t.len) / 2, t.r * 2, t.len, t.a, 0xff2a1a, 1, k);
    }
    for (const s of w.map.props.keys()) {
      const st = w.props[s]!;
      if (st.alarm > 0) {
        const p = w.map.props[s]!;
        this.decals.draw(DK.ring, p.x, p.z, 7, 7, 0, 0xffa21f, 0.16 + Math.sin(this.time * 20) * 0.1, (this.time * 1.6) % 1);
      }
    }
    this.drawMission();
    if (w.map.night) for (const l of w.map.lights) if (l.y > 3) this.decals.draw(DK.glow, l.x, l.z, 6, 6, 0, l.color, 0.22);
  }

  private ambient(dt: number): void {
    const w = this.world;
    const me = w.self;
    this.ambT -= dt;
    if (this.ambT > 0) return;
    this.ambT = 0.12 / this.budget;
    // ฝุ่น/สะเก็ดไฟลอย
    this.particles.emit({ x: me.x + rnd(-14, 14), y: rnd(0.3, 3), z: me.z + rnd(-11, 9), vx: rnd(0.2, 0.9), vy: rnd(-0.05, 0.25), life: rnd(2.5, 5), size: rnd(0.04, 0.1), color: w.map.night ? 0xb8d0ff : 0xffcf9a, add: 1, alpha: 0.6, drag: 0 });
    // ถังไฟริมทาง
    for (const f of this.city.fires) {
      if (Math.hypot(f.x - me.x, f.z - me.z) > 20) continue;
      for (let i = 0; i < 2; i++) this.particles.emit({ x: f.x + rnd(-0.16, 0.16), y: rnd(0.8, 0.95), z: f.z + rnd(-0.16, 0.16), vx: rnd(-0.15, 0.3), vy: rnd(1.2, 2.4), life: rnd(0.35, 0.7), size: rnd(0.35, 0.6), grow: 0.2, color: Math.random() < 0.5 ? 0xff6a1a : 0xffb548, add: 0.95, hot: 1.9, shape: SH.smoke, drag: 0.4 });
      if (Math.random() < 0.35) this.particles.emit({ x: f.x, y: 1.7, z: f.z, vx: 0.3, vy: 1.2, life: 2, size: 0.4, grow: 3, color: 0x1a1817, alpha: 0.35, shape: SH.smoke, drag: 0.3 });
      if (Math.random() < 0.4) this.particles.emit({ x: f.x, y: 1, z: f.z, vx: rnd(-0.6, 0.9), vy: rnd(2, 3.4), vz: rnd(-0.6, 0.6), life: 1.1, size: 0.05, color: 0xffb040, add: 1, hot: 3, drag: 0.5 });
    }
    // ซากรถยังมีควัน
    w.map.props.forEach((p, i) => {
      if (w.props[i]!.alive || PROPS[p.kind].boom !== 'car' || Math.hypot(p.x - me.x, p.z - me.z) > 18) return;
      this.particles.emit({ x: p.x + rnd(-0.5, 0.5), y: 0.3, z: p.z + rnd(-1, 1), vx: 0.4, vy: rnd(1, 1.8), life: 2.2, size: 0.7, grow: 3, color: 0x1d1b1a, alpha: 0.42, shape: SH.smoke, drag: 0.3 });
      if (Math.random() < 0.6) this.particles.emit({ x: p.x + rnd(-0.5, 0.5), y: 0.2, z: p.z + rnd(-1, 1), vy: 1.4, life: 0.5, size: 0.7, grow: 0.3, color: 0xff7a1f, add: 1, hot: 1.5 });
    });
    for (const [i, t] of w.traps.entries()) {
      if (t.t <= 0) continue;
      const a = w.map.traps[i]!;
      for (let k = 0; k < 3; k++) this.particles.emit({ x: a.x + rnd(-a.hw, a.hw), y: 0.1, z: a.z + rnd(-a.hd, a.hd), vx: rnd(-2, 2), vy: rnd(1, 4), vz: rnd(-2, 2), life: 0.3, size: 0.12, color: 0x8fd4ff, add: 1, hot: 3, grav: 8 });
    }
  }

  /* ---------------- events → effects ---------------- */

  private near(x: number, z: number): number {
    const m = this.world.self;
    return Math.hypot(x - m.x, z - m.z);
  }
  private n(v: number): number {
    return Math.max(1, Math.round(v * this.budget));
  }

  private blood(x: number, z: number, dx: number, dz: number, amount: number, color = 0x8e120d): void {
    if (!this.gore) {
      for (let i = 0; i < 3; i++) this.particles.emit({ x, y: 1.1, z, vx: dx * 3 + rnd(-1, 1), vy: rnd(0, 2), vz: dz * 3 + rnd(-1, 1), life: 0.3, size: 0.18, color: 0xd8d0b0, alpha: 0.7, grav: 6 });
      return;
    }
    for (let i = this.n(amount); i > 0; i--) {
      const s = rnd(1, 6);
      this.particles.emit({ x, y: rnd(0.8, 1.4), z, vx: dx * s + rnd(-1.6, 1.6), vy: rnd(0, 3.2), vz: dz * s + rnd(-1.6, 1.6), life: rnd(0.3, 0.65), size: rnd(0.07, 0.2), color, shape: SH.blob, grav: 13, floor: true, drag: 1 });
    }
    this.particles.emit({ x, y: 1.1, z, vx: dx * 1.5, vy: 0.4, vz: dz * 1.5, life: 0.28, size: 0.45, grow: 2, color, alpha: 0.5, shape: SH.smoke });
  }

  private explosion(x: number, z: number, r: number, tone: 'fire' | 'acid'): void {
    const P = this.particles;
    const acid = tone === 'acid';
    const near = this.near(x, z);
    this.stage.shake(clamp(1 - near / 24, 0, 1) * (acid ? 0.45 : 0.85));
    this.stage.flash(x, 1.8, z, acid ? 0xa8ff3a : 0xffa040, acid ? 50 : 170, acid ? 0.3 : 0.5, r * 4);
    P.emit({ x, y: 0.9, z, life: 0.16, size: r * 2.1, color: acid ? 0xd8ff8a : 0xfff0c0, add: 1, hot: 3 });
    P.emit({ x, y: 0.4, z, life: 0.34, size: r * 0.7, grow: 3.2, color: acid ? 0xa8ff3a : 0xffc46a, add: 1, shape: SH.ring, alpha: 0.9, hot: 1.6 });
    for (let i = this.n(acid ? 18 : 26); i > 0; i--) {
      const a = rnd(0, 6.28);
      const s = rnd(0.5, r * 1.9);
      P.emit({ x: x + Math.sin(a) * 0.4, y: rnd(0.3, 1.4), z: z + Math.cos(a) * 0.4, vx: Math.sin(a) * s, vy: rnd(0.6, 4.4), vz: Math.cos(a) * s, life: rnd(0.3, 0.7), size: rnd(0.7, 1.7), grow: 1.7, color: acid ? 0x8fd02a : Math.random() < 0.5 ? 0xff7a1a : 0xffb83a, add: acid ? 0.3 : 0.92, hot: acid ? 1 : 2, shape: SH.smoke, drag: 3.4 });
    }
    for (let i = this.n(acid ? 6 : 17); i > 0; i--) {
      const a = rnd(0, 6.28);
      const s = rnd(0.5, r * 0.9);
      P.emit({ x: x + Math.sin(a) * s * 0.4, y: rnd(0.4, 1.6), z: z + Math.cos(a) * s * 0.4, vx: Math.sin(a) * s, vy: rnd(1, 3.4), vz: Math.cos(a) * s, life: rnd(0.9, 2), size: rnd(1, 1.9), grow: 2.2, color: acid ? 0x4f6a1f : 0x2a2523, alpha: 0.6, shape: SH.smoke, drag: 1.8 });
    }
    for (let i = this.n(26); i > 0; i--) {
      const a = rnd(0, 6.28);
      const s = rnd(4, 15);
      P.emit({ x, y: 0.8, z, vx: Math.sin(a) * s, vy: rnd(2, 9), vz: Math.cos(a) * s, life: rnd(0.4, 0.95), size: rnd(0.07, 0.17), color: acid ? 0xc8ff5a : 0xffc04a, add: 1, hot: 3, grav: 15, floor: true });
    }
    this.decals.stamp(DK.scorch, x, z, r * 1.75, acid ? 0x2c3a10 : 0x0c0a09, acid ? 0.7 : 0.92);
  }

  private gibBurst(x: number, z: number, n: number, dx: number, dz: number, color: number): void {
    if (!this.gore) return;
    for (let i = this.n(n); i > 0; i--) {
      const s = rnd(0.08, 0.22);
      this.gibs.spawn(x + rnd(-0.3, 0.3), rnd(0.6, 1.6), z + rnd(-0.3, 0.3), dx * rnd(0.2, 0.7) + rnd(-3.4, 3.4), rnd(2.4, 7), dz * rnd(0.2, 0.7) + rnd(-3.4, 3.4), s, s * rnd(0.5, 1), s * rnd(0.7, 1.7), Math.random() < 0.72 ? color : 0xd8cbb0, rnd(5, 9));
    }
  }

  fx(f: Fx): void {
    const w = this.world;
    const P = this.particles;
    switch (f.k) {
      case 'dash': {
        const q = w.players.get(f.p);
        if (!q) break;
        for (let i = this.n(12); i > 0; i--) P.emit({ x: q.x + rnd(-0.3, 0.3), y: rnd(0.05, 0.5), z: q.z + rnd(-0.3, 0.3), vx: -Math.sin(f.a) * rnd(0.5, 3), vy: rnd(0.2, 1), vz: -Math.cos(f.a) * rnd(0.5, 3), life: 0.5, size: 0.4, grow: 2.2, color: w.map.night ? 0x8a98a4 : 0xa89a88, alpha: 0.4, shape: SH.smoke, drag: 2 });
        break;
      }
      case 'tshot': {
        const t = w.turrets.get(f.id);
        if (!t) break;
        const x = t.x + Math.sin(f.a) * 0.85;
        const z = t.z + Math.cos(f.a) * 0.85;
        P.emit({ x, y: 1, z, life: 0.05, size: 0.85, color: 0xffd890, add: 1, shape: SH.star, hot: 3 });
        this.stage.flash(x, 1.3, z, 0xffb45a, 10, 0.06, 8);
        this.shells.spawn(t.x, 0.95, t.z, -Math.cos(f.a) * 2 + rnd(-0.5, 0.5), 2.4, Math.sin(f.a) * 2 + rnd(-0.5, 0.5), 0.05, 0.05, 0.11, 0xe0b04a, 4);
        break;
      }
      case 'arc': {
        const n = 9;
        for (let i = 0; i <= n; i++) {
          const k = i / n;
          P.emit({ x: f.x + (f.tx - f.x) * k + rnd(-0.14, 0.14), y: 1.15 + rnd(-0.14, 0.14), z: f.z + (f.tz - f.z) * k + rnd(-0.14, 0.14), life: 0.14, size: 0.3, color: 0x8fd4ff, add: 1, hot: 3 });
        }
        break;
      }
      case 'mdone':
        for (let i = 0; i < 30; i++) P.emit({ x: f.x + rnd(-1.5, 1.5), y: rnd(0, 0.5), z: f.z + rnd(-1.5, 1.5), vy: rnd(1.5, 4.5), life: 1.1, size: 0.18, color: f.ok ? 0xffd21f : 0xff4a3a, add: 1, hot: 2, drag: 0.5 });
        break;
      case 'perk':
        P.emit({ x: w.self.x, y: 0.5, z: w.self.z, life: 0.5, size: 1.4, grow: 3.5, color: 0xffd21f, add: 1, shape: SH.ring, hot: 2 });
        break;
      case 'shot': {
        const d = WEAPONS[f.w];
        const sx = Math.sin(f.a);
        const sz = Math.cos(f.a);
        const mine = f.p === w.me;
        const big = d.shake > 0.25;
        const spots = f.w === 'uzi' ? [-0.21, 0.21] : [0];
        for (const o of spots) {
          const x = f.x + sz * o + sx * 0.12;
          const z = f.z - sx * o + sz * 0.12;
          P.emit({ x, y: 1.27, z, life: 0.055, size: big ? 1.5 : 0.95, color: 0xffd890, add: 1, shape: SH.star, hot: 3 });
          P.emit({ x: x + sx * 0.25, y: 1.27, z: z + sz * 0.25, life: 0.05, size: big ? 1.1 : 0.7, color: 0xff9a3a, add: 1, hot: 2.4 });
          if (Math.random() < 0.6) P.emit({ x, y: 1.3, z, vx: sx * 2, vy: 0.5, vz: sz * 2, life: 0.5, size: 0.22, grow: 3, color: 0xa8a29a, alpha: 0.24, shape: SH.smoke });
          if (big) for (let i = this.n(7); i > 0; i--) P.emit({ x, y: 1.27, z, vx: sx * rnd(4, 13) + rnd(-2, 2), vy: rnd(-1, 2), vz: sz * rnd(4, 13) + rnd(-2, 2), life: 0.2, size: 0.08, color: 0xffc060, add: 1, hot: 3 });
        }
        if (f.w === 'flame') {
          if (Math.random() < 0.4) this.stage.flash(f.x + sx * 3, 1.5, f.z + sz * 3, 0xff8a30, 26, 0.18, 12);
          break;
        }
        this.stage.flash(f.x, 1.5, f.z, 0xffb45a, big ? 34 : 17, 0.075, 11);
        if (f.w !== 'magnum' && f.w !== 'bangfai') {
          const red = f.w === 'spas';
          this.shells.spawn(f.x - sx * 0.6, 1.25, f.z - sz * 0.6, -sz * rnd(2, 3.4) + rnd(-0.5, 0.5), rnd(2, 3.6), sx * rnd(2, 3.4) + rnd(-0.5, 0.5), 0.05, 0.05, red ? 0.13 : 0.1, red ? 0xc8202a : 0xe0b04a, 4);
        }
        if (mine) {
          this.stage.shake(d.shake);
          this.stage.recoil(sx, sz, d.shake * 0.55);
        }
        break;
      }
      case 'impact':
        if (f.on === 'flesh') {
          this.blood(f.x, f.z, f.dx, f.dz, f.n === 0 ? 7 : 2);
          if (this.gore && Math.random() < (f.n === 0 ? 0.35 : 0.08)) this.decals.stamp(DK.blood, f.x + f.dx * rnd(0.5, 2), f.z + f.dz * rnd(0.5, 2), rnd(0.5, 1.2), 0x6e0d0a, 0.85);
        } else {
          for (let i = this.n(f.n === 0 ? 6 : 2); i > 0; i--) P.emit({ x: f.x, y: 1.2, z: f.z, vx: -f.dx * rnd(1, 6) + rnd(-3, 3), vy: rnd(0, 4.5), vz: -f.dz * rnd(1, 6) + rnd(-3, 3), life: rnd(0.15, 0.4), size: rnd(0.05, 0.11), color: 0xffc860, add: 1, hot: 3, grav: 13, floor: true });
          P.emit({ x: f.x - f.dx * 0.1, y: 1.2, z: f.z - f.dz * 0.1, vx: -f.dx, vy: 0.5, vz: -f.dz, life: 0.5, size: 0.28, grow: 2.6, color: f.on === 'wall' ? 0xb0a595 : 0x6a6a6a, alpha: 0.5, shape: SH.smoke });
        }
        break;
      case 'zombieHit':
        if (f.by === 'melee') {
          this.blood(f.x, f.z, f.dx, f.dz, 12);
          this.stage.shake(0.14);
          this.hitstop = Math.max(this.hitstop, 0.045);
          P.emit({ x: f.x - f.dx * 0.3, y: 1.2, z: f.z - f.dz * 0.3, life: 0.1, size: 1.1, color: 0xffffff, add: 1, shape: SH.star, hot: 1.6 });
        } else if (f.crit) this.hitstop = Math.max(this.hitstop, 0.02);
        break;
      case 'swing': {
        const q = w.players.get(f.p);
        if (!q) break;
        const d = WEAPONS[f.w];
        for (let i = 0; i < 9; i++) {
          const a = f.a + (i / 8 - 0.5) * d.arc;
          P.emit({ x: q.x + Math.sin(a) * d.range * 0.82, y: 1.15, z: q.z + Math.cos(a) * d.range * 0.82, life: 0.1 + i * 0.012, size: 0.55, grow: 0.4, color: 0xe8f4ff, add: 1, alpha: 0.45 });
        }
        break;
      }
      case 'kill':
        this.kill(f);
        break;
      case 'boom':
        this.explosion(f.x, f.z, f.r, f.src === 'bloat' ? 'acid' : 'fire');
        if (f.src === 'bloat') {
          this.gibBurst(f.x, f.z, 12, 0, 0, 0xa8a04a);
          if (this.gore) for (let i = 0; i < 3; i++) this.decals.stamp(DK.blood, f.x + rnd(-1.5, 1.5), f.z + rnd(-1.5, 1.5), rnd(1, 2.2), 0x5f7a14, 0.9);
        } else if (this.near(f.x, f.z) < 9) this.hitstop = Math.max(this.hitstop, 0.05);
        if (f.r >= BARREL.r) for (let i = this.n(9); i > 0; i--) this.shells.spawn(f.x, 0.8, f.z, rnd(-7, 7), rnd(4, 10), rnd(-7, 7), rnd(0.1, 0.3), 0.04, rnd(0.1, 0.35), Math.random() < 0.5 ? 0x8e1414 : 0x2b2b2b, 6);
        break;
      case 'prop': {
        const s = w.map.props[f.i]!;
        if (PROPS[s.kind].boom === 'none') {
          for (let i = this.n(14); i > 0; i--) this.shells.spawn(s.x + rnd(-0.5, 0.5), rnd(0.2, 1), s.z + rnd(-0.5, 0.5), rnd(-4, 4), rnd(2, 6), rnd(-4, 4), rnd(0.06, 0.14), 0.05, rnd(0.2, 0.6), s.kind === 'sandbag' ? 0x9a8a62 : 0xa87a48, 5);
          for (let i = this.n(6); i > 0; i--) P.emit({ x: s.x + rnd(-0.6, 0.6), y: 0.5, z: s.z + rnd(-0.6, 0.6), vx: rnd(-1, 1), vy: rnd(0.3, 1.5), vz: rnd(-1, 1), life: 0.8, size: 0.7, grow: 2, color: 0xa8957a, alpha: 0.5, shape: SH.smoke });
          this.stage.shake(0.12);
        }
        break;
      }
      case 'splash':
        for (let i = this.n(14); i > 0; i--) P.emit({ x: f.x, y: 0.2, z: f.z, vx: rnd(-3.5, 3.5), vy: rnd(1, 4.4), vz: rnd(-3.5, 3.5), life: 0.5, size: rnd(0.1, 0.24), color: f.fire ? 0xff7a2a : 0x9fe02a, add: f.fire ? 1 : 0.3, hot: f.fire ? 2 : 1, shape: f.fire ? SH.soft : SH.blob, grav: 12, floor: true });
        if (f.fire) this.stage.flash(f.x, 1, f.z, 0xff6a20, 40, 0.3, 8);
        break;
      case 'slam':
        this.stage.shake(clamp(1 - this.near(f.x, f.z) / 18, 0, 1) * 0.8);
        P.emit({ x: f.x, y: 0.3, z: f.z, life: 0.35, size: f.r, grow: 2.4, color: 0xffb08a, add: 1, shape: SH.ring });
        for (let i = this.n(22); i > 0; i--) {
          const a = rnd(0, 6.28);
          const s = rnd(2, 6);
          P.emit({ x: f.x + Math.sin(a) * f.r * 0.5, y: 0.2, z: f.z + Math.cos(a) * f.r * 0.5, vx: Math.sin(a) * s, vy: rnd(0.6, 2.6), vz: Math.cos(a) * s, life: 0.9, size: 0.8, grow: 2.4, color: 0x8a7f70, alpha: 0.6, shape: SH.smoke, drag: 3 });
        }
        this.decals.stamp(DK.scorch, f.x, f.z, f.r * 1.5, 0x1a1614, 0.6);
        break;
      case 'hurt':
        this.stage.shake(0.22 + f.d * 0.012);
        if (!f.armor) this.blood(w.self.x, w.self.z, f.dx, f.dz, 5, 0xb01a14);
        break;
      case 'adren': {
        const q = w.players.get(f.p);
        if (!q) break;
        P.emit({ x: q.x, y: 0.5, z: q.z, life: 0.5, size: 1.6, grow: 4, color: 0xff4a6a, add: 1, shape: SH.ring, hot: 2 });
        this.stage.flash(q.x, 1.6, q.z, 0xff3a5a, 60, 0.5);
        break;
      }
      case 'back':
      case 'revive': {
        const q = w.players.get(f.p);
        if (!q) break;
        for (let i = 0; i < 18; i++) P.emit({ x: q.x + rnd(-0.6, 0.6), y: rnd(0, 0.5), z: q.z + rnd(-0.6, 0.6), vy: rnd(1.5, 3.4), life: 0.9, size: 0.18, color: 0x7affc0, add: 1, hot: 2, drag: 0.5 });
        P.emit({ x: q.x, y: 0.3, z: q.z, life: 0.6, size: 1.2, grow: 4, color: 0x7affc0, add: 1, shape: SH.ring });
        break;
      }
      case 'got':
      case 'drink':
        for (let i = 0; i < 8; i++) P.emit({ x: w.self.x + rnd(-0.4, 0.4), y: rnd(0.4, 1.4), z: w.self.z + rnd(-0.4, 0.4), vy: 1.6, life: 0.5, size: 0.16, color: f.k === 'got' ? PICK_COLOR[f.kind] : 0x7affc0, add: 1, hot: 1.8 });
        break;
      case 'zoneHit':
        this.city.hitBarrier();
        break;
      case 'trap': {
        const a = w.map.traps[f.i]!;
        this.stage.flash(a.x, 2, a.z, 0x6ac4ff, 80, 0.6, 14);
        break;
      }
      case 'ping':
        P.emit({ x: f.x, y: 0.3, z: f.z, life: 1.2, size: 1, grow: 3.5, color: playerColor(f.p), add: 1, shape: SH.ring, hot: 1.6 });
        break;
      default:
        break;
    }
  }

  private kill(f: Extract<Fx, { k: 'kill' }>): void {
    const key = `${f.s}:${f.g}`;
    if (f.by === -1) {
      if (this.predicted.size > 200) this.predicted.clear();
      this.predicted.add(key);
    } else if (this.predicted.delete(key)) return;
    const def = ZOMBIES[f.z];
    const boom = (f.f & KF.boom) !== 0;
    const crit = (f.f & KF.crit) !== 0;
    const pow = Math.hypot(f.dx, f.dz);
    const nx = pow > 0.1 ? f.dx / pow : 0;
    const nz = pow > 0.1 ? f.dz / pow : 0;
    const color = f.z === 'spitter' || f.z === 'bloater' ? 0x6f8f1a : f.z === 'golden' ? 0xffc93a : 0x8e120d;
    this.blood(f.x, f.y, nx, nz, boom ? 20 : 13, color);
    if (this.gore && f.z !== 'golden') this.decals.stamp(DK.blood, f.x + nx * 0.6, f.y + nz * 0.6, rnd(1.3, 2.3) * Math.min(1.8, def.scale), f.z === 'spitter' || f.z === 'bloater' ? 0x46600f : 0x5c0a08, 0.92);

    if (f.z === 'bloater' || (boom && Math.random() < 0.5 && !def.boss)) this.gibBurst(f.x, f.y, 13, f.dx, f.dz, 0x7c1611);
    else if (def.boss) {
      this.gibBurst(f.x, f.y, 44, 0, 0, 0x7c1611);
      this.explosion(f.x, f.y, 4, 'fire');
      this.hitstop = 0.16;
    }
    if (f.z === 'bloater' || (def.boss && f.z !== 'titan' && f.z !== 'pret')) return;
    if (crit || boom) this.gibBurst(f.x, f.y, 5, f.dx, f.dz, 0x8e1a14);
    if (this.corpses.length > 52 * this.budget + 8) this.corpses.shift();
    const seed = Math.random();
    // ล้มไปตามทิศที่โดนยิง
    const facing = nx * Math.sin(f.a) + nz * Math.cos(f.a);
    const yaw = pow > 0.1 ? Math.atan2(-f.dx, -f.dz) : f.a;
    const dir = facing > 0.3 ? -1 : 1;
    this.corpses.push({
      kind: f.z, model: lib.look(f.z, this.world.zombies[f.s]?.seed ?? seed), x: f.x, y: 0.01, z: f.y, vx: f.dx * rnd(0.5, 0.9) * Math.min(1.2, def.push + 0.15), vz: f.dz * rnd(0.5, 0.9) * Math.min(1.2, def.push + 0.15),
      vy: boom ? rnd(3.5, 7) : pow > 8 ? rnd(1.6, 3.2) : 0.5, yaw: dir < 0 ? wrapAngle(yaw + Math.PI) : yaw, scale: def.scale, seed, t: 0, dir, spin: boom ? rnd(-7, 7) : 0,
      head: this.gore && crit && f.z !== 'golden' && !def.boss, limb: this.gore && (boom || crit) ? Math.floor(rnd(0, 4)) : 0, tumble: 0, boom, char: boom ? 0.75 : f.f & KF.shock ? 0.6 : 0, shock: f.f & KF.shock ? 0.8 : 0,
      tint: f.z === 'walker' ? SHIRTS[Math.floor((this.world.zombies[f.s]?.seed ?? seed) * 31.7) % SHIRTS.length]! : 0xffffff,
    });
  }

  dispose(): void {
    this.city.dispose();
    for (const r of this.skins.values()) r.dispose();
    this.particles.dispose();
    this.decals.dispose();
    this.shells.dispose();
    this.gibs.dispose();
    for (const m of [this.tracers, this.orbs, this.rockets, this.nadeMesh]) {
      m.geometry.dispose();
      m.dispose();
    }
    for (const g of this.goal) {
      g.beam.geometry.dispose();
      (g.beam.material as THREE.Material).dispose();
    }
    this.legGeo.dispose();
    this.legMat.dispose();
    this.propMat?.dispose();
    this.mat.dispose();
    this.stage.scene.remove(this.root);
  }
}
const m4 = new THREE.Matrix4();
const v3 = new THREE.Vector3();
const c3 = new THREE.Color();
