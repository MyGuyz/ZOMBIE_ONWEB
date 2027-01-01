import { el } from '../ui/dom.ts';
import { icon, type IconName } from '../ui/icons.ts';

/** จอยสติ๊กเสมือน: ครึ่งซ้ายเดิน (ลอยตามนิ้ว) ปุ่มยิงขวาลากเพื่อเล็งเอง หรือแตะค้างให้ล็อกเป้าอัตโนมัติ */

type Btn = 'melee' | 'reload' | 'nade' | 'adren' | 'use' | 'swap' | 'dash' | 'turret';
const R = 52;

export class TouchControls {
  readonly root: HTMLElement;
  move = { x: 0, y: 0 };
  aim = { x: 0, y: 0 };
  firing = false;
  private readonly taps = new Set<Btn>();
  private readonly holds = new Set<Btn>();
  private readonly btns = new Map<Btn, HTMLElement>();
  private readonly fireKnob: HTMLElement;
  private readonly stick: HTMLElement;
  private readonly knob: HTMLElement;
  private movePtr = -1;
  private origin = { x: 0, y: 0 };

  constructor(layer: HTMLElement) {
    this.knob = el('i');
    this.stick = el('div', { class: 'stick' }, [this.knob]);
    const zone = el('div', { class: 'move-zone' }, [this.stick]);
    this.fireKnob = el('i', {}, [icon('fire')]);
    const fire = el('div', { class: 'fire' }, [this.fireKnob]);
    const mk = (id: Btn, ic: IconName, label: string): HTMLElement => {
      const b = el('div', { class: `tb tb-${id}` }, [icon(ic), el('span', {}, [label])]);
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        b.setPointerCapture(e.pointerId);
        this.taps.add(id);
        this.holds.add(id);
        b.classList.add('on');
      });
      const up = (): void => {
        this.holds.delete(id);
        b.classList.remove('on');
      };
      b.addEventListener('pointerup', up);
      b.addEventListener('pointercancel', up);
      this.btns.set(id, b);
      return b;
    };
    this.root = el('div', { class: 'touch' }, [
      zone, fire, mk('swap', 'swap', 'สลับ'), mk('melee', 'knife', 'ฟัน'), mk('reload', 'reload', 'รีโหลด'), mk('nade', 'nade', 'ระเบิด'), mk('adren', 'bolt', 'คลั่ง'), mk('use', 'hand', 'ใช้'), mk('dash', 'dash', 'พุ่ง'), mk('turret', 'turret', 'ป้อม'),
    ]);
    layer.append(this.root);

    zone.addEventListener('pointerdown', (e) => {
      if (this.movePtr >= 0) return;
      e.preventDefault();
      this.movePtr = e.pointerId;
      zone.setPointerCapture(e.pointerId);
      this.origin = { x: e.clientX, y: e.clientY };
      this.stick.style.cssText = `left:${e.clientX}px;top:${e.clientY}px;bottom:auto;opacity:1`;
    });
    zone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.movePtr) return;
      let dx = e.clientX - this.origin.x;
      let dy = e.clientY - this.origin.y;
      const d = Math.hypot(dx, dy);
      if (d > R) {
        // ฐานจอยลากตามนิ้ว ไม่หลุดขอบ
        this.origin.x += dx - (dx / d) * R;
        this.origin.y += dy - (dy / d) * R;
        this.stick.style.left = `${this.origin.x}px`;
        this.stick.style.top = `${this.origin.y}px`;
        dx = (dx / d) * R;
        dy = (dy / d) * R;
      }
      this.move = d < 7 ? { x: 0, y: 0 } : { x: dx / R, y: dy / R };
      this.knob.style.transform = `translate(${dx}px,${dy}px)`;
    });
    const end = (e: PointerEvent): void => {
      if (e.pointerId !== this.movePtr) return;
      this.endMove();
    };
    zone.addEventListener('pointerup', end);
    zone.addEventListener('pointercancel', end);

    let c = { x: 0, y: 0 };
    fire.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      fire.setPointerCapture(e.pointerId);
      const r = fire.getBoundingClientRect();
      c = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      this.firing = true;
      fire.classList.add('on');
    });
    fire.addEventListener('pointermove', (e) => {
      if (!this.firing) return;
      const dx = e.clientX - c.x;
      const dy = e.clientY - c.y;
      const d = Math.hypot(dx, dy);
      const k = d > R ? R / d : 1;
      this.aim = { x: (dx * k) / R, y: (dy * k) / R };
      this.fireKnob.style.transform = `translate(${dx * k * 0.7}px,${dy * k * 0.7}px)`;
    });
    const fend = (): void => {
      this.firing = false;
      this.aim = { x: 0, y: 0 };
      this.fireKnob.style.transform = '';
      fire.classList.remove('on');
    };
    fire.addEventListener('pointerup', fend);
    fire.addEventListener('pointercancel', fend);
  }

  private endMove(): void {
    this.movePtr = -1;
    this.move = { x: 0, y: 0 };
    this.knob.style.transform = '';
    this.stick.style.cssText = '';
  }
  reset(): void {
    this.endMove();
    this.firing = false;
    this.aim = { x: 0, y: 0 };
    this.fireKnob.style.transform = '';
    this.taps.clear();
    this.holds.clear();
  }
  taken(b: Btn): boolean {
    return this.taps.delete(b);
  }
  held(b: Btn): boolean {
    return this.holds.has(b);
  }
  /** แสดงสถานะบนปุ่ม */
  state(b: Btn, visible: boolean, ready = false, badge = ''): void {
    const e = this.btns.get(b)!;
    e.classList.toggle('hide', !visible);
    e.classList.toggle('ready', ready);
    if (e.dataset.badge !== badge) e.dataset.badge = badge;
  }
}
