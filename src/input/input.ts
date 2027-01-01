import type { Command } from '../sim/hero.ts';
import type { Slot } from '../config/weapons.ts';
import { TouchControls } from './touch.ts';

/** รวมคีย์บอร์ด เมาส์ และจอสัมผัสเป็น Command เดียว (ใช้ e.code จึงไม่สนว่าแป้นเป็นไทยหรืออังกฤษ) */
export class Input {
  readonly touch: TouchControls;
  mouse = { x: innerWidth / 2, y: innerHeight / 2 };
  /** ปิดรับคำสั่งเกมชั่วคราว (เปิดเมนู/ร้านค้า) */
  blocked = true;
  isTouch = matchMedia('(pointer: coarse)').matches;
  onKey: (code: string) => boolean = () => false;
  onDevice: () => void = () => {};

  private readonly down = new Set<string>();
  private readonly tapped = new Set<string>();
  private lmb = false;
  private rmb = false;
  private wheel = 0;
  private readonly canvas: HTMLElement;

  constructor(canvas: HTMLElement, layer: HTMLElement) {
    this.canvas = canvas;
    this.touch = new TouchControls(layer);
    addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement) return;
      if (['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code) && !this.blocked) e.preventDefault();
      if (e.repeat) return;
      if (this.onKey(e.code)) return;
      this.down.add(e.code);
      this.tapped.add(e.code);
    });
    addEventListener('keyup', (e) => this.down.delete(e.code));
    addEventListener('blur', () => this.release());
    addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse') return;
      this.setDevice(false);
      this.mouse.x = e.clientX;
      this.mouse.y = e.clientY;
    });
    canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'mouse') {
        this.setDevice(true);
        return;
      }
      if (e.button === 0) this.lmb = true;
      if (e.button === 2) this.rmb = true;
      if (e.button === 1) {
        this.tapped.add('KeyT');
        e.preventDefault();
      }
    });
    addEventListener('pointerup', (e) => {
      if (e.pointerType !== 'mouse') return;
      if (e.button === 0) this.lmb = false;
      if (e.button === 2) this.rmb = false;
    });
    addEventListener('touchstart', () => this.setDevice(true), { passive: true });
    addEventListener('contextmenu', (e) => {
      if (!(e.target instanceof HTMLInputElement)) e.preventDefault();
    });
    canvas.addEventListener('wheel', (e) => {
      this.wheel += Math.sign(e.deltaY);
    }, { passive: true });
  }

  private setDevice(t: boolean): void {
    if (this.isTouch === t) return;
    this.isTouch = t;
    this.onDevice();
  }

  release(): void {
    this.down.clear();
    this.tapped.clear();
    this.lmb = this.rmb = false;
    this.wheel = 0;
    this.touch.reset();
  }
  hit(code: string): boolean {
    return this.tapped.has(code);
  }

  /** เขียนคำสั่งของเฟรมนี้ aimAt = จุดบนพื้นที่เมาส์ชี้ เทียบกับผู้เล่น */
  fill(c: Command, aimAt: { dx: number; dz: number }, assist: boolean): void {
    const k = this.down;
    const t = this.tapped;
    c.slot = null;
    c.cycle = 0;
    c.perk = -1;
    if (this.blocked) {
      Object.assign(c, { mx: 0, mz: 0, fire: false, melee: false, reload: false, nade: false, adren: false, interact: false, dash: false, turret: false, perk: -1 });
      this.endFrame();
      return;
    }
    const ax = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
    const az = (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) - (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0);
    if (this.isTouch) {
      const s = this.touch;
      c.mx = s.move.x || ax;
      c.mz = s.move.y || az;
      const manual = Math.hypot(s.aim.x, s.aim.y) > 0.35;
      c.fire = s.firing;
      if (manual) {
        c.aim = Math.atan2(s.aim.x, s.aim.y);
        c.assist = assist ? 'soft' : 'none';
      } else {
        // ไม่ได้ลากเล็ง: หันตามทางเดิน แล้วให้ระบบล็อกเป้าใกล้สุด
        if (Math.hypot(c.mx, c.mz) > 0.2) c.aim = Math.atan2(c.mx, c.mz);
        c.assist = 'auto';
      }
      c.reach = 7;
      c.melee = s.taken('melee');
      c.reload = s.taken('reload');
      c.nade = s.taken('nade');
      c.adren = s.taken('adren');
      c.interact = s.held('use');
      c.dash = s.taken('dash');
      c.turret = s.taken('turret');
      c.cycle = s.taken('swap') ? 1 : 0;
    } else {
      c.mx = ax;
      c.mz = az;
      c.aim = Math.atan2(aimAt.dx, aimAt.dz);
      c.reach = Math.hypot(aimAt.dx, aimAt.dz);
      c.assist = 'none';
      c.fire = this.lmb;
      c.dash = t.has('Space') || t.has('ShiftLeft') || t.has('ShiftRight');
      c.turret = t.has('KeyX');
      c.melee = this.rmb || t.has('KeyF') || t.has('KeyV');
      c.reload = t.has('KeyR');
      c.nade = t.has('KeyG');
      c.adren = t.has('KeyQ');
      c.interact = k.has('KeyE');
      c.cycle = Math.sign(this.wheel);
    }
    const slots: [string, Slot][] = [['Digit1', 'primary'], ['Digit2', 'secondary'], ['Digit3', 'melee']];
    ['Digit4', 'Digit5', 'Digit6'].forEach((code, i) => {
      if (t.has(code)) c.perk = i;
    });
    for (const [code, s] of slots) if (t.has(code)) c.slot = s;
    this.endFrame();
  }
  private endFrame(): void {
    this.tapped.clear();
    this.wheel = 0;
  }
  setCursor(hidden: boolean): void {
    this.canvas.style.cursor = hidden ? 'none' : 'default';
  }
}
