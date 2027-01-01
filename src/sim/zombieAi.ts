import { PLAYER } from '../config/balance.ts';
import { BRUTE_CHARGE, LEAP } from '../config/extras.ts';
import { damp, lerpAngle, clamp, TAU } from '../core/math.ts';
import { ZS, type Player, type Zombie } from './types.ts';
import type { World } from './world.ts';

const dir = { x: 0, z: 0 };

function nearest(w: World, z: Zombie): Player | null {
  let best: Player | null = null;
  let bd = 1e9;
  for (const p of w.players.values()) {
    if (p.state !== 'up') continue;
    const d = (p.x - z.x) ** 2 + (p.z - z.z) ** 2;
    if (d < bd) {
      bd = d;
      best = p;
    }
  }
  return best;
}

/** AI ซอมบี้ทั้งฝูง — รันเฉพาะเครื่องที่เป็น authority */
export function stepZombies(w: World, dt: number): void {
  for (const z of w.zombies) {
    if (!z.active) continue;
    stepOne(w, z, dt);
  }
  separate(w);
  for (const z of w.zombies) {
    if (!z.active) continue;
    // ตัวใหญ่ติดช่องแคบ: ยอมเบียดผ่านชั่วคราว
    w.col.resolve(z, z.still > 1.2 ? Math.min(0.36, z.def.radius * 0.9) : z.def.radius * 0.9);
    w.pushFromZone(z, z.def.radius);
    const t = w.players.get(z.target);
    // มีระยะเผื่อ จะได้ไม่หลุดสถานะ "ประชิดแนวกันชน" ตอนหยุดเงื้อโจมตี
    z.atZone = w.zone.up && !!t && w.inZone(t.x, t.z) && w.nearZone(z.x, z.z, z.def.radius + 0.35);
  }
}

function stepOne(w: World, z: Zombie, dt: number): void {
  const def = z.def;
  z.cd -= dt;
  z.cd2 -= dt;
  z.think -= dt;
  z.t -= dt;

  // แรงกระเด็น
  z.x += z.kx * dt;
  z.z += z.kz * dt;
  const fr = damp(9, dt);
  z.kx -= z.kx * fr;
  z.kz -= z.kz * fr;

  if (z.state === ZS.rise) {
    if (z.t <= 0) z.state = ZS.chase;
    return;
  }

  if (z.think <= 0) {
    z.think = 0.25 + w.rng.next() * 0.12;
    const t = nearest(w, z);
    z.target = t ? t.id : 0;
    z.los = !!t && Math.hypot(t.x - z.x, t.z - z.z) < 9 && w.col.clear(z.x, z.z, t.x, t.z, def.radius * 0.8, false);
  }
  const target = w.players.get(z.target);
  const live = target && target.state === 'up' ? target : null;

  if (z.kind === 'golden') {
    fleeStep(w, z, dt);
    return;
  }

  const dx = live ? live.x - z.x : 0;
  const dz = live ? live.z - z.z : 0;
  const dist = live ? Math.hypot(dx, dz) : 1e9;
  const face = Math.atan2(dx, dz);

  switch (z.state) {
    case ZS.stagger:
      if (z.t <= 0) z.state = ZS.chase;
      z.moving *= 1 - damp(10, dt);
      return;
    case ZS.windup:
      z.a = lerpAngle(z.a, live ? face : z.a, damp(7, dt));
      z.moving *= 1 - damp(10, dt);
      if (z.t <= 0) {
        strike(w, z, live, dist, dx, dz);
        z.state = ZS.recover;
        z.t = 0.28;
        z.cd = def.cooldown;
      }
      return;
    case ZS.recover:
      if (z.t <= 0) z.state = ZS.chase;
      z.moving *= 1 - damp(10, dt);
      return;
    case ZS.cast:
      if (z.move === 0) z.a = lerpAngle(z.a, live ? face : z.a, damp(6, dt));
      z.moving *= 1 - damp(10, dt);
      if (z.t <= 0) finishCast(w, z, live, dist);
      return;
    case ZS.charge: {
      if (z.kind === 'runner') {
        leapStep(w, z, live, dist, dx, dz, dt);
        return;
      }
      const v = z.def.boss ? 17 : 13;
      z.x += Math.sin(z.a) * v * dt;
      z.z += Math.cos(z.a) * v * dt;
      z.moving = v * 0.6;
      z.phase += z.moving * dt;
      if (def.boss) smash(w, z);
      if (z.t <= 0) {
        z.state = ZS.recover;
        z.t = 0.7;
      }
      return;
    }
    default:
      break;
  }

  // --- chase ---
  const reach = def.reach + def.radius + PLAYER.radius;
  if (live) {
    if (def.boss && z.cd2 <= 0 && dist < 16) {
      startSpecial(w, z, live, dist, face);
      return;
    }
    if (z.kind === 'runner' && w.phase.wave >= LEAP.from && z.cd2 <= 0 && z.los && dist > LEAP.min && dist < LEAP.max) {
      // ย่อตัวแล้วกระโจน
      z.state = ZS.cast;
      z.move = 4;
      z.t = LEAP.windup;
      z.a = face;
      z.cd2 = LEAP.cd * (0.7 + w.rng.next() * 0.8);
      return;
    }
    if (z.kind === 'brute' && w.phase.wave >= BRUTE_CHARGE.from && z.cd2 <= 0 && z.los && dist > BRUTE_CHARGE.min && dist < BRUTE_CHARGE.max) {
      z.state = ZS.cast;
      z.cd2 = BRUTE_CHARGE.cd * (0.8 + w.rng.next() * 0.6);
      beginCharge(w, z, dist, face, w.biteDamage(z));
      return;
    }
    if (def.spit > 0 && !def.boss && z.los && dist < def.spit && dist > 2.6 && z.cd <= 0) {
      z.state = ZS.cast;
      z.move = 0;
      z.t = 0.55;
      return;
    }
    if (z.cd <= 0 && (dist < reach || z.atZone)) {
      z.state = ZS.windup;
      z.t = def.windup;
      w.onFx({ k: 'attack', slot: z.slot });
      return;
    }
  }

  let speed = z.speed * (z.shock > 0 ? 0.35 : 1);
  let ok = false;
  const lure = w.lure;
  const lureD = lure.t > 0 ? Math.hypot(lure.x - z.x, lure.z - z.z) : 1e9;
  if (lureD < 22 && !def.boss && dist > 3.2) {
    ok = lureD > 2.6 && w.lureFlow.sample(z.x, z.z, dir);
    if (!ok) {
      // ถึงรถแล้ว: ยืนทุบ
      z.a = lerpAngle(z.a, Math.atan2(lure.x - z.x, lure.z - z.z), damp(6, dt));
      z.moving *= 1 - damp(8, dt);
      return;
    }
  } else if (live) {
    if (z.los) {
      dir.x = dx / (dist || 1);
      dir.z = dz / (dist || 1);
      ok = true;
      // Spitter รักษาระยะ
      if (def.spit > 0 && !def.boss && dist < 5.5 && z.cd > 0.4) speed *= dist < 4 ? -0.55 : 0;
      else if (dist < reach * 0.8) speed = 0;
    } else ok = w.flow.sample(z.x, z.z, dir);
  }
  if (!ok) {
    z.moving *= 1 - damp(6, dt);
    // หลุดไปอยู่ในซอกที่ไม่มีทางออก: ย้ายไปโผล่จุดเกิดอื่น เวฟจะได้ไม่ค้าง
    if (live) z.stuck += dt;
    if (z.stuck > 3) relocate(w, z);
    return;
  }
  // เดินอยู่แต่ไม่คืบหน้า (ไม่นับตัวที่ต่อคิวรุมผู้เล่นหรือแนวกันชน)
  if (Math.hypot(z.x - z.ax, z.z - z.az) > 0.9 || z.los || dist < 4 || (!!live && w.inZone(live.x, live.z) && w.nearZone(z.x, z.z, 4))) {
    z.ax = z.x;
    z.az = z.z;
    z.still = Math.max(0, z.los || dist < 4 ? 0 : z.still - 0.9);
  } else z.still += dt;
  if (z.still > 7) {
    relocate(w, z);
    return;
  }
  z.stuck = Math.max(0, z.stuck - dt);
  // ส่ายเล็กน้อยตามนิสัยแต่ละตัว ไม่ให้เดินเป็นเส้นตรงเท่ากันหมด
  const sway = Math.sin(w.time * (1.1 + z.seed * 1.5) + z.seed * 40) * (def.boss ? 0.05 : 0.28);
  const sx = dir.x + dir.z * sway;
  const sz = dir.z - dir.x * sway;
  const sl = Math.hypot(sx, sz) || 1;
  z.x += (sx / sl) * speed * dt;
  z.z += (sz / sl) * speed * dt;
  z.moving += (Math.abs(speed) - z.moving) * damp(8, dt);
  z.phase += z.moving * dt;
  z.a = lerpAngle(z.a, speed < 0 || z.los ? face : Math.atan2(sx, sz), damp(def.boss ? 5 : 8, dt));
}

/** ตัวไวกระโจน: หลบได้ด้วยการพุ่งหรือเดินออกข้าง */
function leapStep(w: World, z: Zombie, live: Player | null, dist: number, dx: number, dz: number, dt: number): void {
  z.x += Math.sin(z.a) * LEAP.speed * dt;
  z.z += Math.cos(z.a) * LEAP.speed * dt;
  z.moving = LEAP.speed * 0.5;
  z.phase += z.moving * dt;
  const hit = live && dist < z.def.radius + PLAYER.radius + 0.35;
  if (hit) strike(w, z, live, dist, dx, dz);
  if (hit || z.t <= 0) {
    z.state = ZS.recover;
    z.t = 0.45;
    z.cd = z.def.cooldown;
  }
}

function relocate(w: World, z: Zombie): void {
  const s = w.rng.pick(w.map.spawns);
  z.x = z.ax = s.x;
  z.z = z.az = s.z;
  z.stuck = z.still = 0;
  z.state = ZS.rise;
  z.t = 0.9;
}

function strike(w: World, z: Zombie, live: Player | null, dist: number, dx: number, dz: number): void {
  if (z.atZone && w.zone.up) {
    w.hitZone(z.def.dmg * (z.def.boss ? 3 : 1));
    return;
  }
  if (!live) return;
  if (dist < (z.def.reach + z.def.radius + PLAYER.radius) * 1.3) {
    const k = (z.def.boss ? 1.6 : z.kind === 'brute' ? 1.1 : 0.25) / (dist || 1);
    w.emit({ k: 'bite', p: live.id, d: w.biteDamage(z), dx: Math.round(dx * k * 100) / 100, dz: Math.round(dz * k * 100) / 100, z: z.kind });
  }
}

function startSpecial(w: World, z: Zombie, t: Player, dist: number, face: number): void {
  const roll = w.rng.next();
  const d = z.def.dmg;
  z.state = ZS.cast;
  const r2 = (v: number): number => Math.round(v * 100) / 100;
  if (z.kind === 'titan') {
    if (dist < 5 || roll < 0.35) {
      z.move = 1;
      z.t = 1.0;
      w.emit({ k: 'tele', sh: 0, x: r2(z.x), z: r2(z.z), r: 4.6, len: 0, a: 0, t: 1.0, d });
    } else beginCharge(w, z, dist, face, d);
  } else if (z.kind === 'pret') {
    if (roll < 0.45) {
      z.move = 3;
      z.t = 1.3;
    } else {
      z.move = 1;
      z.t = 1.15;
      for (const p of w.players.values()) {
        if (p.state !== 'up') continue;
        w.emit({ k: 'tele', sh: 0, x: r2(p.x), z: r2(p.z), r: 2.5, len: 0, a: 0, t: 1.05, d });
        w.emit({ k: 'tele', sh: 0, x: r2(p.x + p.vx * 0.9), z: r2(p.z + p.vz * 0.9), r: 2.2, len: 0, a: 0, t: 1.45, d });
      }
    }
  } else if (roll < 0.6) {
    z.move = 0;
    z.t = 0.7;
  } else beginCharge(w, z, dist, face, d);
  // เลือดยิ่งน้อยยิ่งดุ
  z.cd2 = 2.6 + 3.2 * clamp(z.hp / z.maxHp, 0, 1) + w.rng.next();
  void t;
}

function beginCharge(w: World, z: Zombie, dist: number, face: number, d: number): void {
  z.move = 2;
  z.t = 0.85;
  z.a = face;
  const r2 = (v: number): number => Math.round(v * 100) / 100;
  w.emit({ k: 'tele', sh: 1, x: r2(z.x), z: r2(z.z), r: z.def.radius + 0.35, len: clamp(dist + 4, 8, 14), a: r2(face), t: 1.05, d });
}

function finishCast(w: World, z: Zombie, live: Player | null, dist: number): void {
  const r2 = (v: number): number => Math.round(v * 100) / 100;
  z.state = ZS.recover;
  z.t = 0.35;
  if (z.move === 0 && live) {
    const fire = z.kind === 'krasue';
    const n = fire ? 5 : 1;
    const t = clamp(dist / (fire ? 11 : 9.5), 0.35, 1.5);
    // เล็งดักทางเล็กน้อย
    const tx = live.x + live.vx * t * 0.5;
    const tz = live.z + live.vz * t * 0.5;
    const base = Math.atan2(tx - z.x, tz - z.z);
    const reach = Math.hypot(tx - z.x, tz - z.z);
    for (let i = 0; i < n; i++) {
      const a = base + (i - (n - 1) / 2) * 0.26;
      w.emit({ k: 'spit', x: r2(z.x), z: r2(z.z), tx: r2(z.x + Math.sin(a) * reach), tz: r2(z.z + Math.cos(a) * reach), t: r2(t), d: fire ? 18 : 14, f: fire ? 1 : 0 });
    }
    z.cd = z.def.cooldown;
  } else if (z.move === 4) {
    z.state = ZS.charge;
    z.t = LEAP.time;
    if (live) z.a = Math.atan2(live.x + live.vx * 0.2 - z.x, live.z + live.vz * 0.2 - z.z);
  } else if (z.move === 2) {
    z.state = ZS.charge;
    z.t = clamp((dist + 4) / 17, 0.5, 0.82);
  } else if (z.move === 3) {
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU;
      const pos = { x: z.x + Math.sin(a) * 2.6, z: z.z + Math.cos(a) * 2.6 };
      w.col.resolve(pos, 0.5);
      w.spawnZombie('runner', pos.x, pos.z);
    }
  }
}

/** บอสพุ่งชนของพัง */
function smash(w: World, z: Zombie): void {
  w.map.props.forEach((p, i) => {
    if (w.props[i]!.alive && Math.abs(p.x - z.x) < 2.6 && Math.abs(p.z - z.z) < 2.6) w.damageProp(i, 9999, 0);
  });
}

function fleeStep(w: World, z: Zombie, dt: number): void {
  const g = w.goldGoal;
  if (z.move === 0 || Math.hypot(g.x - z.x, g.z - z.z) < 2.5) {
    z.move = 1;
    // เลือกจุดที่ไกลผู้เล่นที่สุดจากตัวเลือกสุ่ม
    let best = -1;
    for (let i = 0; i < 6; i++) {
      const s = w.rng.pick(w.map.spawns);
      let d = 1e9;
      for (const p of w.players.values()) d = Math.min(d, Math.hypot(p.x - s.x, p.z - s.z));
      if (d > best && Math.hypot(s.x - z.x, s.z - z.z) > 5) {
        best = d;
        g.x = s.x;
        g.z = s.z;
      }
    }
    w.goldFlow.blocked.set(w.flow.blocked);
    w.goldFlow.compute([g], w.zone.up ? w.map.safe : undefined);
  }
  if (!w.goldFlow.sample(z.x, z.z, dir)) {
    z.move = 0;
    return;
  }
  const s = z.speed * (z.shock > 0 ? 0.4 : 1);
  z.x += dir.x * s * dt;
  z.z += dir.z * s * dt;
  z.moving = s;
  z.phase += s * dt;
  z.a = lerpAngle(z.a, Math.atan2(dir.x, dir.z), damp(9, dt));
}

/** ดันซอมบี้ออกจากกัน ไม่ให้ซ้อนเป็นก้อน */
function separate(w: World): void {
  const { zombies, hash } = w;
  for (const a of zombies) {
    if (!a.active) continue;
    const ra = a.def.radius;
    hash.query(a.x - ra - 1.3, a.z - ra - 1.3, a.x + ra + 1.3, a.z + ra + 1.3, (i) => {
      if (i <= a.slot) return;
      const b = zombies[i]!;
      if (!b.active) return;
      const rr = (ra + b.def.radius) * 1.05;
      let dx = b.x - a.x;
      let dz = b.z - a.z;
      const d2 = dx * dx + dz * dz;
      if (d2 >= rr * rr) return;
      let d = Math.sqrt(d2);
      if (d < 1e-4) {
        dx = a.seed - 0.5 || 0.1;
        dz = b.seed - 0.5 || 0.1;
        d = Math.hypot(dx, dz);
      }
      const ma = ra * ra * (a.def.boss ? 30 : 1);
      const mb = b.def.radius * b.def.radius * (b.def.boss ? 30 : 1);
      const k = ((rr - d) / d) * 0.55;
      const fa = mb / (ma + mb);
      a.x -= dx * k * fa;
      a.z -= dz * k * fa;
      b.x += dx * k * (1 - fa);
      b.z += dz * k * (1 - fa);
    });
  }
}
