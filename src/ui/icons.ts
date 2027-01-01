import type { SupplyId, UpgradeId } from '../config/balance.ts';
import type { PerkId } from '../config/extras.ts';
import type { WeaponId } from '../config/weapons.ts';

/** ไอคอนเส้นทึบวาดเอง (SVG path ใน viewBox 24×24) */
const PATHS = {
  fire: 'M12 1v5M12 18v5M1 12h5M18 12h5M12 5a7 7 0 1 0 0 14 7 7 0 0 0 0-14z',
  swap: 'M4 8h13l-3.5-3.5M20 16H7l3.5 3.5',
  knife: 'M3 21l5-5M7 13l4 4L21 5c0-1-1-2-2-2L7 13z',
  reload: 'M20 12a8 8 0 1 1-2.6-5.9M20 3v5h-5',
  nade: 'M12 9a6 6 0 1 0 0 12 6 6 0 0 0 0-12zM10 9V5h4v4M14 5l4 1v4',
  bolt: 'M13 2L5 14h6l-1 8 9-13h-6z',
  hand: 'M7 12V6.5a1.5 1.5 0 0 1 3 0V11V4.5a1.5 1.5 0 0 1 3 0V11V5.5a1.5 1.5 0 0 1 3 0V12 8.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-1.5a6 6 0 0 1-4.6-2.2L4 15.2a1.5 1.5 0 0 1 2.3-2z',
  pause: 'M8 5v14M16 5v14',
  heart: 'M12 20s-8-5-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 9c0 6-8 11-8 11z',
  shield: 'M12 2l8 3v6c0 5-3.4 9-8 11-4.6-2-8-6-8-11V5z',
  ammo: 'M5 21V9l2-4 2 4v12zM10.5 21V9l2-4 2 4v12zM16 21V9l2-4 2 4v12z',
  fence: 'M4 21V7l2-3 2 3v14M10 21V7l2-3 2 3v14M16 21V7l2-3 2 3v14M2 11h20M2 17h20',
  charm: 'M7 3h10v18H7zM10 7h4M10 10h4M12 13v5',
  shoe: 'M3 17V9l4 1 4 4 7 1.5c2 .5 3 1.5 3 3.5H3z',
  star: 'M12 3l2.7 5.8 6.3.8-4.6 4.3 1.2 6.2L12 17l-5.6 3.1 1.2-6.2L3 9.6l6.3-.8z',
  dash: 'M3 7h7M2 12h6M3 17h7M12 5l8 7-8 7',
  turret: 'M4 21l4-7h6l4 7M6 14V8h8v6M14 10h8M9 8V5h3v3',
  skull: 'M12 3a8 8 0 0 0-5 14v4h10v-4a8 8 0 0 0-5-14zM9 11v2M15 11v2M11 17v4M13 17v4',
  flame: 'M12 2c1 5 6 7 6 13a6 6 0 0 1-12 0c0-3 2-4 2-7 2 1 3 2 3 4 1-3 2-6 1-10z',
  drop: 'M12 3c4 5 6 8 6 11a6 6 0 0 1-12 0c0-3 2-6 6-11z',
  burst: 'M12 2l2 6 6-3-3 6 5 3-6 1 1 6-5-4-5 4 1-6-6-1 5-3-3-6 6 3z',
  plus: 'M9 3h6v6h6v6h-6v6H9v-6H3V9h6z',
  flag: 'M5 22V3h12l-2 4 2 4H5',
  sound: 'M4 9v6h4l5 4V5L8 9zM16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11',
  mute: 'M4 9v6h4l5 4V5L8 9zM16 9l6 6M22 9l-6 6',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  link: 'M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1',
  coin: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM9.5 8H13a2 2 0 0 1 0 4H9.5zM9.5 12h4a2 2 0 0 1 0 4h-4zM11.5 6v12',
} as const;
export type IconName = keyof typeof PATHS;

const GUNS: Record<WeaponId, string> = {
  m4: 'M2 8h5l1 2h5V8h3l1-3h5v3h11l1 1h9v2h-9v2h-9l2 8h-5l-2-8h-3l-2 6h-3l1-6H8l-1 3H2z',
  awm: 'M1 11l10-1h5l-1-2V5h14v3h-4v2h18v2H25v3h-7l-3 4h-3l1-5-7 3H1z',
  flame: 'M2 10h8V6h10v4h4V8h12l3-2v8l-3-2H24v3h-3v6h-9v-5H9l-1 4H5l1-6H2z',
  bat: 'M2 13l12-1 20-4c5-1 7 1 7 4s-2 5-7 4l-20-2-12 1zM26 6l1-3 1 3zM33 5l1-3 1 3zM26 19l1 3 1-3zM33 19l1 3 1-3z',
  mp5: 'M2 9h6l1-2h15l1 2h8v2h-8v3h-5l-1 8h-4l1-8h-4l-2 5H8l1-7H2z',
  spas: 'M2 10h7l2-3h13v2h18v2H30v3H18v-2h-4l-2 6H8l1-6H2z',
  ak: 'M2 9l8 1 2-3h12l1 2h16v2H30l-5 2c1 4 2 7 5 9l-4 2c-4-3-5-7-5-11h-4l-2 5h-4l1-6-9 1z',
  m249: 'M2 8h8l2-2h14l2 2h15v3H30v2l4 7h-2l-5-7v8H17v-8h-3l-2 5H8l1-6H2z',
  bangfai: 'M3 8h28l6 3-6 3H3zM7 8V5l4 3M15 8V5l4 3M12 14l-1 7h4l1-7M25 14l1 6h3l-1-6',
  m1911: 'M8 6h26v5H20l-1 3h-3l-2 9H8l2-12H8z',
  magnum: 'M8 9l4-4h6v1h22v4H24v3h-7l-1 2c-1 3-2 5-3 8H7c0-5 1-9 3-12z',
  uzi: 'M4 6h22v3h8v2h-8v3h-6v10h-5V14h-3l-1 6H7l1-9H4z',
  knife: 'M3 12h12v-2h3v2l22 0c-3 4-7 5-12 5H18v2h-3v-2H3z',
  eto: 'M2 11h13v3H2zM15 7h25c1 5 0 9-3 12H15z',
  axe: 'M2 15h27v3H2zM29 15V8c4 0 8-2 10-5 2 6 2 16 0 22-2-4-6-5-10-5z',
};

const NS = 'http://www.w3.org/2000/svg';
function svg(box: string, d: string, fill: boolean, c: string): SVGSVGElement {
  const s = document.createElementNS(NS, 'svg');
  s.setAttribute('viewBox', box);
  s.setAttribute('class', c);
  s.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(NS, 'path');
  p.setAttribute('d', d);
  p.setAttribute('fill', fill ? 'currentColor' : 'none');
  if (!fill) {
    p.setAttribute('stroke', 'currentColor');
    p.setAttribute('stroke-width', '2');
    p.setAttribute('stroke-linejoin', 'round');
    p.setAttribute('stroke-linecap', 'round');
  }
  s.append(p);
  return s;
}
/** ไอคอนประจำการ์ดพลัง */
export const PERK_ICON: Record<PerkId, IconName> = {
  vamp: 'drop', boom: 'burst', fire: 'flame', chain: 'bolt', pierce: 'link', skull: 'skull', rage: 'heart', hands: 'reload', ram: 'dash', tough: 'plus', rich: 'coin', tower: 'turret', plate: 'shield',
};
export const icon = (n: IconName): SVGSVGElement => svg('0 0 24 24', PATHS[n], false, 'ic');
export const gunIcon = (id: WeaponId): SVGSVGElement => svg('0 0 44 28', GUNS[id], true, 'gun');
export const SUPPLY_ICON: Record<SupplyId, IconName> = { ammo: 'ammo', med: 'heart', armor: 'shield', nade: 'nade', zone: 'fence', self: 'charm', turret: 'turret' };
export const UPGRADE_ICON: Record<UpgradeId, IconName> = { hp: 'heart', speed: 'shoe', armor: 'shield', adren: 'bolt', luck: 'star' };
