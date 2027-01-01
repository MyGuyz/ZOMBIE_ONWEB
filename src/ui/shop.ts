import { SUPPLIES, UPGRADES, upgradePrice, type SupplyId, type UpgradeId } from '../config/balance.ts';
import { GUN_TRACKS, SLOTS, WEAPONS, WEAPON_IDS, gunTrackPrice, type GunTrack, type Slot } from '../config/weapons.ts';
import type { World } from '../sim/world.ts';
import { el, num, text } from './dom.ts';
import { SUPPLY_ICON, UPGRADE_ICON, gunIcon, icon } from './icons.ts';

/** ร้านค้ารถพุ่มพวงในจุดปลอดภัย */
type Tab = 'guns' | 'tune' | 'supply' | 'body';
const TABS: [Tab, string][] = [['supply', 'ของใช้'], ['guns', 'อาวุธ'], ['tune', 'แต่งอาวุธ'], ['body', 'ตัวละคร']];
const SLOT_NAME: Record<Slot, string> = { primary: 'อาวุธหลัก (กระสุนจำกัด)', secondary: 'อาวุธรอง (กระสุนไม่จำกัด)', melee: 'ตีใกล้' };

export class Shop {
  readonly root: HTMLElement;
  open = false;
  onClose: () => void = () => {};
  private tab: Tab = 'supply';
  private readonly w: World;
  private readonly body = el('div', { class: 'shop-body' });
  private readonly tabs = el('div', { class: 'tabs', role: 'tablist' });
  private readonly coins = el('b');
  private last = '';

  constructor(w: World) {
    this.w = w;
    const panel = el('div', { class: 'panel shop', role: 'dialog', 'aria-label': 'ร้านค้า' }, [
      el('header', {}, [el('h2', {}, ['ร้านรถพุ่มพวง']), el('div', { class: 'coins' }, [icon('coin'), this.coins]), el('button', { class: 'btn quiet', type: 'button', onclick: () => this.close() }, ['ปิดร้าน'])]),
      this.tabs, this.body,
    ]);
    this.root = el('div', { class: 'shade side' }, [panel]);
    this.root.addEventListener('pointerdown', (e) => {
      if (e.target === this.root) this.close();
    });
  }

  show(): void {
    this.open = true;
    this.root.classList.add('show');
    this.last = '';
    this.render();
  }
  close(): void {
    if (!this.open) return;
    this.open = false;
    this.root.classList.remove('show');
    this.onClose();
  }

  /** เรียกทุกเฟรมตอนเปิดอยู่: เงินเปลี่ยนระหว่างเปิดร้านได้ (เพื่อนยิงได้ส่วนแบ่ง) */
  update(): void {
    if (!this.open) return;
    if (!this.w.hero.canShop || this.w.over) {
      this.close();
      return;
    }
    this.render();
  }

  private render(): void {
    const h = this.w.hero;
    const p = this.w.self;
    text(this.coins, num(p.coins));
    const sig = JSON.stringify([this.tab, p.coins, [...h.guns.values()], h.equip, h.ups, h.nades, h.charm, h.turrets, Math.ceil(p.hp), Math.ceil(p.armor), h.supplyFull('zone')]);
    if (sig === this.last) return;
    this.last = sig;
    this.tabs.replaceChildren(...TABS.map(([id, name]) => el('button', {
      type: 'button', role: 'tab', 'aria-selected': String(this.tab === id), class: this.tab === id ? 'on' : '',
      onclick: () => {
        this.tab = id;
        this.render();
      },
    }, [name])));
    const scroll = this.body.scrollTop;
    this.body.replaceChildren(...(this.tab === 'guns' ? this.guns() : this.tab === 'tune' ? this.tune() : this.tab === 'supply' ? this.supply() : this.upgrades()));
    this.body.scrollTop = scroll;
  }

  private price(v: number, label: string | null, disabled: boolean, act: () => void): HTMLElement {
    const poor = label === null && this.w.self.coins < v;
    return el('button', { class: `buy${poor ? ' poor' : ''}${label ? ' plain' : ''}`, type: 'button', disabled: disabled || poor, onclick: () => {
      act();
      this.render();
    } }, label ? [label] : [icon('coin'), num(v)]);
  }

  private supply(): HTMLElement[] {
    const h = this.w.hero;
    return (Object.keys(SUPPLIES) as SupplyId[]).map((id) => {
      const s = SUPPLIES[id];
      const full = h.supplyFull(id);
      return el('div', { class: 'item' }, [
        el('div', { class: 'pic' }, [icon(SUPPLY_ICON[id])]),
        el('div', { class: 'txt' }, [el('b', {}, [s.name]), el('p', {}, [id === 'ammo' ? `${s.desc} (${WEAPONS[h.equip.primary].name})` : s.desc])]),
        this.price(h.supplyPrice(id), full ? 'เต็มแล้ว' : null, full, () => h.buySupply(id)),
      ]);
    });
  }

  private guns(): HTMLElement[] {
    const h = this.w.hero;
    return SLOTS.flatMap((slot) => [
      el('h3', {}, [SLOT_NAME[slot]]),
      ...WEAPON_IDS.filter((id) => WEAPONS[id].slot === slot).map((id) => {
        const d = WEAPONS[id];
        const on = h.equip[slot] === id;
        const own = h.guns.has(id);
        const stat = slot === 'melee' ? `ดาเมจ ${d.dmg}, ระยะ ${d.range} ม.` : d.blast ? `ระเบิด ${d.dmg}, รัศมี ${d.blast} ม., แม็ก ${d.mag}` : `ดาเมจ ${d.dmg}${d.pellets > 1 ? ` × ${d.pellets}` : ''}, แม็ก ${d.mag}, ${d.rate} นัด/วิ`;
        return el('div', { class: `item${on ? ' on' : ''}` }, [
          el('div', { class: 'pic wide' }, [gunIcon(id)]),
          el('div', { class: 'txt' }, [el('b', {}, [d.name]), el('p', {}, [d.desc]), el('small', {}, [stat])]),
          this.price(d.price, on ? 'ถืออยู่' : own ? 'หยิบใช้' : null, on, () => h.buyWeapon(id)),
        ]);
      }),
    ]);
  }

  private pips(lv: number, max: number): HTMLElement {
    return el('span', { class: 'pips', 'aria-label': `ระดับ ${lv} จาก ${max}` }, Array.from({ length: max }, (_, i) => el('i', { class: i < lv ? 'on' : '' })));
  }

  private tune(): HTMLElement[] {
    const h = this.w.hero;
    return SLOTS.flatMap((slot) => {
      const id = h.equip[slot];
      const g = h.guns.get(id)!;
      const d = WEAPONS[id];
      const tracks = (Object.keys(GUN_TRACKS) as GunTrack[]).filter((t) => slot !== 'melee' || t === 'dmg');
      return [
        el('h3', { class: 'gunhead' }, [gunIcon(id), d.name]),
        ...tracks.map((t) => {
          const T = GUN_TRACKS[t];
          const max = g.up[t] >= T.max;
          return el('div', { class: 'item slim' }, [
            el('div', { class: 'txt' }, [el('b', {}, [T.name]), el('p', {}, [T.desc])]), this.pips(g.up[t], T.max),
            this.price(gunTrackPrice(t, g.up[t], d), max ? 'สุดแล้ว' : null, max, () => h.buyGunTrack(id, t)),
          ]);
        }),
      ];
    });
  }

  private upgrades(): HTMLElement[] {
    const h = this.w.hero;
    return (Object.keys(UPGRADES) as UpgradeId[]).map((id) => {
      const u = UPGRADES[id];
      const lv = h.ups[id];
      const max = lv >= u.max;
      return el('div', { class: 'item' }, [
        el('div', { class: 'pic' }, [icon(UPGRADE_ICON[id])]),
        el('div', { class: 'txt' }, [el('b', {}, [u.name]), el('p', {}, [u.desc]), this.pips(lv, u.max)]),
        this.price(upgradePrice(id, lv), max ? 'สุดแล้ว' : null, max, () => h.buyUpgrade(id)),
      ]);
    });
  }
}
