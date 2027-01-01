import { ZS } from '../src/sim/types.ts';
import { World } from '../src/sim/world.ts';
import { wrapAngle } from '../src/core/math.ts';

/** บอทง่าย ๆ: หันหาซอมบี้ใกล้สุด ยิง ถอยเมื่อโดนประชิด เดินเก็บของ/ชุบเพื่อนตอนว่าง */
export function botCommand(w: World): void {
  const p = w.self;
  const c = w.hero.cmd;
  Object.assign(c, { mx: 0, mz: 0, fire: false, melee: false, reload: false, nade: false, adren: false, interact: false, dash: false, turret: false, perk: w.hero.offer ? 0 : -1, slot: null, cycle: 0, assist: 'auto' });
  let bd = 1e9;
  let bx = 0;
  let bz = 0;
  for (const z of w.zombies) {
    if (!z.active || z.ghost > 0 || z.state === ZS.rise) continue;
    const d = Math.hypot(z.x - p.x, z.z - p.z);
    if (d < bd) { bd = d; bx = z.x - p.x; bz = z.z - p.z; }
  }
  const downed = [...w.players.values()].find((q) => q.id !== p.id && q.state === 'down');
  let gx = w.map.safe.x;
  let gz = w.map.safe.z + 2.5;
  if (downed) { gx = downed.x; gz = downed.z; c.interact = true; }
  else {
    for (const k of w.pickups.values()) if (Math.hypot(k.x - p.x, k.z - p.z) < 9) { gx = k.x; gz = k.z; c.interact = k.kind === 'supply'; }
  }
  const gd = Math.hypot(gx - p.x, gz - p.z);
  if (gd > 0.6) { c.mx = (gx - p.x) / gd; c.mz = (gz - p.z) / gd; }
  // ไม่มีเป้าในระยะยิง: เดินไปหาเอง ไม่แช่อยู่หลังแนวกันชน
  const near = bd < 1e8 && !w.col.clear(p.x, p.z, p.x + bx, p.z + bz, 0.05, true);
  if (near && !downed && w.phase.left <= 0 && w.aliveCount() < 6) {
    w.goldFlow.blocked.set(w.flow.blocked);
    w.goldFlow.compute([{ x: p.x + bx, z: p.z + bz }]);
    const d = { x: 0, z: 0 };
    if (w.goldFlow.sample(p.x, p.z, d)) { c.mx = d.x; c.mz = d.z; }
  } else if (bd < 16) {
    c.aim = Math.atan2(bx, bz);
    c.fire = Math.abs(wrapAngle(p.aim - c.aim)) < 0.3;
    c.melee = bd < 1.8;
    c.nade = bd < 8 && w.aliveCount() > 14;
    c.adren = true;
    if (bd < 3.5) { c.mx = -bx / bd + bz / bd * 0.5; c.mz = -bz / bd - bx / bd * 0.5; }
  }
  const h = w.hero;
  if (h.gun.mag <= 0 && h.gun.reserve <= 0 && h.slot === 'primary') c.slot = 'secondary';
  if (h.canShop && p.coins > 200) {
    if (p.hp < 60) h.buySupply('med');
    if (!h.guns.has('ak') && p.coins > 1500) h.buyWeapon('ak');
    h.buySupply('ammo');
    h.buyGunTrack(h.equip.primary, 'dmg');
    h.buyUpgrade('hp');
  }
}

export function checkSane(w: World): void {
  for (const z of w.zombies) {
    if (!z.active) continue;
    if (!Number.isFinite(z.x + z.z + z.hp + z.a)) throw new Error(`zombie NaN ${JSON.stringify({ k: z.kind, x: z.x, z: z.z, hp: z.hp })}`);
    if (Math.abs(z.x) > w.map.half || Math.abs(z.z) > w.map.half) throw new Error('zombie out of map');
  }
  for (const p of w.players.values()) if (!Number.isFinite(p.x + p.z + p.hp + p.coins + p.aim)) throw new Error('player NaN');
}
