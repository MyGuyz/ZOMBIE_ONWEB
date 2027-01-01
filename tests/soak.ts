import { expect, it } from 'vitest';
import type { MapId } from '../src/config/maps.ts';
import type { Mode } from '../src/sim/types.ts';
import { World } from '../src/sim/world.ts';
import { botCommand, checkSane } from './helpers.ts';

/** ให้บอทเล่นยาว ๆ แบบอมตะ เพื่อหาอาการค้าง/NaN และยืนยันว่าเกมเดินถึงจบได้ (แยกไฟล์ต่อด่านเพื่อรันขนาน) */
export function soak(mode: Mode, map: MapId): void {
  it(`soak ${mode} ${map}`, () => {
    const w = new World({ mode, map, diff: 'normal' }, 1, 'Bot', true);
    for (const g of w.hero.guns.values()) g.up.dmg = 5;
    let peak = 0;
    const missions = { ok: 0, fail: 0 };
    w.onFx = (f) => { if (f.k === 'mdone') missions[f.ok ? 'ok' : 'fail']++; };
    const waves = new Map<number, number>();
    for (let i = 0; i < 30 * 60 * 25 && !w.over && !(mode === 'endless' && w.phase.wave > 20); i++) {
      w.self.hp = Math.max(w.self.hp, 80);
      botCommand(w);
      if (w.phase.name === 'prep' && w.phase.t > 2) w.request({ k: 'skip' });
      w.step(1 / 30);
      if (i % 15 === 0) checkSane(w);
      peak = Math.max(peak, w.aliveCount());
      if (!waves.has(w.phase.wave)) waves.set(w.phase.wave, Math.round(w.time));
    }
    console.log(mode, map, 'wave', w.phase.wave, 'kills', w.self.kills, 'peak', peak, 'sec', Math.round(w.time), 'coins', w.self.coins, missions, [...waves].map(([a, b]) => `${a}:${b}`).join(' '));
    expect(w.self.kills).toBeGreaterThan(150);
    expect(missions.ok).toBeGreaterThan(0);
    if (mode === 'wave') expect(w.over).toEqual({ win: true });
    else expect(w.phase.wave).toBeGreaterThan(20);
  }, 60_000);
}
