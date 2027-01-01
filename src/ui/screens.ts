import { DIFFS, DIFF_IDS } from '../config/extras.ts';
import { MAP_IDS, getMap, type MapId } from '../config/maps.ts';
import { bestOf, saveSettings, settings } from '../core/settings.ts';
import { ERR, ONLINE, normalizeCode } from '../net/client.ts';
import type { Session } from '../net/session.ts';
import { playerColor } from '../render/view.ts';
import type { Mode } from '../sim/types.ts';
import type { World } from '../sim/world.ts';
import { el, mmss, num } from './dom.ts';
import { icon } from './icons.ts';

/** ทุกหน้าจอนอกเกม: หน้าแรก ล็อบบี้ วิธีเล่น ตั้งค่า หยุด จบเกม */

const MODES: [Mode, string, string][] = [
  ['wave', 'Wave Mode', 'รอดให้ครบ 15 เวฟ มีช่วงพักซื้อของ'],
  ['endless', 'Endless Mode', 'ไม่มีพัก โหดขึ้นเรื่อย ๆ'],
];

export interface ScreenActions {
  solo(): void;
  create(): Promise<void>;
  join(code: string): Promise<void>;
  startRoom(): void;
  leave(): void;
  resume(): void;
  restart(): void;
  applySettings(reload: boolean): void;
  pickMap(m: MapId): void;
  click(): void;
}

export class Screens {
  readonly root: HTMLElement;
  private readonly act: ScreenActions;
  private readonly session: Session;
  private readonly toastBox = el('div', { class: 'toasts', role: 'status' });
  private busy = false;
  private error = '';
  current: 'menu' | 'lobby' | 'pause' | 'over' | 'none' = 'none';
  /** รหัสจากลิงก์ชวน */
  invite: string;

  constructor(layer: HTMLElement, session: Session, act: ScreenActions, invite: string) {
    this.act = act;
    this.session = session;
    this.invite = invite;
    this.root = el('div', { class: 'screens' });
    layer.append(this.root, this.toastBox);
    this.root.addEventListener('click', (e) => {
      if ((e.target as Element).closest('button')) act.click();
    });
  }

  toast(s: string): void {
    const t = el('p', {}, [s]);
    this.toastBox.append(t);
    setTimeout(() => t.remove(), 3200);
  }
  hide(): void {
    this.current = 'none';
    this.root.replaceChildren();
  }
  private put(...n: Node[]): void {
    this.root.replaceChildren(...n);
  }
  private btn(label: string, cls: string, fn: () => void, disabled = false): HTMLButtonElement {
    return el('button', { class: `btn ${cls}`, type: 'button', disabled, onclick: fn }, [label]);
  }

  /* ---------------- menu ---------------- */

  private title(): HTMLElement {
    return el('div', { class: 'vinyl' }, [
      el('i', { class: 'rope l' }), el('i', { class: 'rope r' }),
      el('h1', {}, ['ซอยซอมบี้']), el('p', {}, ['ยิงซอมบี้กับเพื่อน เปิดลิงก์แล้วเล่นได้เลย']),
    ]);
  }
  private nameField(): HTMLElement {
    const i = el('input', { type: 'text', maxlength: 14, placeholder: 'ใส่ชื่อของคุณ', value: settings.name, autocomplete: 'nickname', enterkeyhint: 'done' });
    i.addEventListener('input', () => {
      settings.name = i.value;
      saveSettings();
    });
    return el('label', { class: 'field' }, [el('span', {}, ['ชื่อในเกม']), i]);
  }

  private picker(enabled: boolean): HTMLElement {
    const s = this.session;
    const box = el('div', { class: 'picker' });
    const draw = (): void => {
      box.replaceChildren(
        el('div', { class: 'opts', role: 'radiogroup', 'aria-label': 'โหมด' }, MODES.map(([id, name, desc]) => el('button', {
          type: 'button', role: 'radio', class: `opt${s.lobby.mode === id ? ' on' : ''}`, 'aria-checked': String(s.lobby.mode === id), disabled: !enabled,
          onclick: () => {
            s.setLobby({ mode: id });
            draw();
          },
        }, [el('b', {}, [name]), el('span', {}, [desc])]))),
        el('div', { class: 'opts', role: 'radiogroup', 'aria-label': 'ด่าน' }, MAP_IDS.map((id) => {
          const m = getMap(id);
          return el('button', {
            type: 'button', role: 'radio', class: `opt map ${id}${s.lobby.map === id ? ' on' : ''}`, 'aria-checked': String(s.lobby.map === id), disabled: !enabled,
            onclick: () => {
              s.setLobby({ map: id });
              draw();
              this.act.pickMap(id);
            },
          }, [el('b', {}, [m.name]), el('span', {}, [m.tagline])]);
        })),
        el('div', { class: 'opts three', role: 'radiogroup', 'aria-label': 'ความยาก' }, DIFF_IDS.map((id) => el('button', {
          type: 'button', role: 'radio', class: `opt${s.lobby.diff === id ? ' on' : ''}`, 'aria-checked': String(s.lobby.diff === id), disabled: !enabled,
          onclick: () => {
            s.setLobby({ diff: id });
            draw();
          },
        }, [el('b', {}, [DIFFS[id].name])]))),
        el('p', { class: 'best' }, [DIFFS[s.lobby.diff].desc]),
        this.bestLine(),
      );
    };
    draw();
    return box;
  }
  private bestLine(): HTMLElement | string {
    const b = bestOf(this.session.lobby.mode, this.session.lobby.map);
    return b ? el('p', { class: 'best' }, [`สถิติของคุณ ${num(b.score)} คะแนน ถึง${this.session.lobby.mode === 'wave' ? 'เวฟ' : 'ระดับ'} ${b.wave}`]) : '';
  }

  private async run(job: Promise<void>): Promise<void> {
    this.busy = true;
    this.error = '';
    this.menu();
    try {
      await job;
    } catch (e) {
      this.error = ERR[(e as Error).message] ?? ERR.net!;
    }
    this.busy = false;
    if (this.current === 'menu') this.menu();
  }

  menu(): void {
    this.current = 'menu';
    const err = this.error ? el('p', { class: 'error', role: 'alert' }, [this.error]) : null;
    if (this.invite) {
      this.put(el('div', { class: 'menu' }, [
        this.title(),
        el('div', { class: 'panel' }, [
          el('h2', {}, [`เพื่อนชวนเข้าห้อง ${this.invite}`]), this.nameField(), err ?? '',
          this.btn(this.busy ? 'กำลังเข้าห้อง' : 'เข้าไปเล่นเลย', 'main', () => void this.run(this.act.join(this.invite)), this.busy),
          this.btn('ไม่เข้าห้องนี้ ไปหน้าแรก', 'quiet', () => {
            this.invite = '';
            this.error = '';
            history.replaceState(null, '', location.pathname);
            this.menu();
          }),
        ]),
      ]));
      return;
    }
    const code = el('input', { type: 'text', maxlength: 4, placeholder: 'รหัส 4 ตัว', 'aria-label': 'รหัสห้อง', class: 'code', autocapitalize: 'characters', autocomplete: 'off', spellcheck: 'false' });
    code.addEventListener('input', () => (code.value = normalizeCode(code.value)));
    const go = (): void => {
      if (code.value.length === 4) void this.run(this.act.join(code.value));
      else code.focus();
    };
    code.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') go();
    });
    this.put(el('div', { class: 'menu' }, [
      this.title(),
      el('div', { class: 'panel' }, [
        this.nameField(), this.picker(true), err ?? '',
        ...(ONLINE ? [
          el('div', { class: 'row' }, [
            this.btn(this.busy ? 'กำลังเปิดห้อง' : 'สร้างห้องชวนเพื่อน', 'main', () => void this.run(this.act.create()), this.busy),
            this.btn('เล่นคนเดียว', 'second', () => this.act.solo(), this.busy),
          ]),
          el('div', { class: 'row join' }, [code, this.btn('เข้าห้องเพื่อน', 'quiet', go, this.busy)]),
        ] : [this.btn('เริ่มเล่น', 'main', () => this.act.solo()), el('p', { class: 'best' }, ['หน้านี้เป็นรุ่นลองเล่นคนเดียว ห้องออนไลน์ใช้ได้เมื่อนำเกมขึ้นเซิร์ฟเวอร์'])]),
      ]),
      el('div', { class: 'foot' }, [this.btn('วิธีเล่น', 'link', () => this.help()), this.btn('ตั้งค่า', 'link', () => this.options())]),
    ]));
  }

  /* ---------------- lobby ---------------- */

  lobby(): void {
    this.current = 'lobby';
    const s = this.session;
    const n = s.net;
    const url = `${location.origin}${location.pathname}?room=${n.code}`;
    const share = async (): Promise<void> => {
      if (navigator.share && matchMedia('(pointer: coarse)').matches) {
        try {
          await navigator.share({ title: 'ซอยซอมบี้', text: `มายิงซอมบี้กัน ห้อง ${n.code}`, url });
          return;
        } catch (e) {
          if ((e as Error).name === 'AbortError') return;
        }
      }
      try {
        await navigator.clipboard.writeText(url);
        this.toast('คัดลอกลิงก์แล้ว ส่งให้เพื่อนได้เลย');
      } catch {
        this.toast(`คัดลอกไม่ได้ ให้เพื่อนใส่รหัส ${n.code} แทน`);
      }
    };
    const host = n.isHost;
    const seats = Array.from({ length: 4 }, (_, i) => {
      const id = i + 1;
      const name = n.members.get(id);
      const li = el('li', { class: name ? '' : 'free' }, [el('i'), el('b', {}, [name ?? 'ที่ว่าง']), name ? el('span', {}, [[id === n.host ? 'เจ้าของห้อง' : '', id === n.id ? 'คุณ' : ''].filter(Boolean).join(', ')]) : null]);
      li.style.setProperty('--c', `#${playerColor(id).toString(16).padStart(6, '0')}`);
      return li;
    });
    const m = getMap(s.lobby.map);
    this.put(el('div', { class: 'menu' }, [
      el('div', { class: 'panel lobby' }, [
        el('div', { class: 'codebox' }, [el('span', {}, ['รหัสห้อง']), el('strong', {}, [n.code]), el('button', { class: 'btn second', type: 'button', onclick: () => void share() }, [icon('link'), 'ส่งลิงก์ชวนเพื่อน'])]),
        el('ul', { class: 'seats' }, seats),
        host ? this.picker(true) : el('p', { class: 'chosen' }, [`${MODES.find((x) => x[0] === s.lobby.mode)![1]} ที่ ${m.name} ระดับ${DIFFS[s.lobby.diff].name}`]),
        host
          ? this.btn(n.members.size > 1 ? `เริ่มเกม ${n.members.size} คน` : 'เริ่มเลย เพื่อนตามเข้ามาทีหลังได้', 'main', () => this.act.startRoom())
          : el('p', { class: 'wait' }, [s.hostPlaying ? 'กำลังพาคุณเข้าเกม' : 'รอเจ้าของห้องกดเริ่มเกม']),
        this.btn('ออกจากห้อง', 'quiet', () => this.act.leave()),
      ]),
    ]));
  }

  /* ---------------- dialogs ---------------- */

  private dialog(title: string, kids: (Node | string | null)[], onClose: () => void, wide = false): void {
    const d = el('div', { class: 'shade show' }, [el('div', { class: `panel${wide ? ' wide' : ''}`, role: 'dialog', 'aria-label': title }, [el('h2', {}, [title]), ...kids, this.btn('ปิด', 'second', () => {
      d.remove();
      onClose();
    })])]);
    this.root.append(d);
  }

  help(after: () => void = () => {}): void {
    const keys: [string, string][] = [
      ['W A S D', 'เดิน'], ['เมาส์', 'เล็ง คลิกซ้ายยิง'], ['คลิกขวา หรือ F', 'ตีใกล้ ผลักซอมบี้ออก'], ['1 2 3 หรือล้อเมาส์', 'สลับอาวุธ'], ['Space หรือ Shift', 'พุ่งหลบ ช่วงพุ่งไม่โดนทำร้าย'], ['R', 'รีโหลด'],
      ['G', 'ขว้างระเบิดมือ'], ['Q', 'ใช้ Adrenaline ตอนเกจเต็ม'], ['E', 'เปิดร้าน ชุบเพื่อน เปิดกับดัก'], ['X', 'วางป้อมปืน'], ['4 5 6', 'เลือกการ์ดพลัง'], ['T หรือคลิกกลาง', 'ปักหมุดบอกเพื่อน'], ['M', 'ปิดเปิดเสียง'], ['Esc', 'หยุดเกม'],
    ];
    const tips = [
      'ตั้งแต่เวฟ 2 จะมีภารกิจ ทำสำเร็จได้เงินและกล่องเสบียง ทำไม่ทันฝูงเสริมจะบุก',
      'จบเวฟเลือกการ์ดพลังได้ 1 ใบ ใบเดิมซ้ำได้ ยิ่งซ้อนยิ่งแรง',
      'ตัวที่มีชื่อบนหัวคือหัวโจก เลือดหนาแต่ได้เงิน 5 เท่า',
      'ยืนในจุดปลอดภัยสีเขียวแล้วเปิดร้านได้ตลอด แต่แนวกันชนแตกได้ถ้าซอมบี้รุม',
      'ถังแดง ปั๊ม และรถระเบิดได้ ยิงรถครั้งแรกสัญญาณกันขโมยจะดังล่อซอมบี้ไปหา',
      'ตู้สีเหลืองลายสายฟ้าเปิดรั้วไฟฟ้าบนถนนได้ ใช้ 150 เหรียญ',
      'ฆ่าต่อเนื่องเพื่อทำคอมโบ ได้เงินเพิ่มและเกจ Adrenaline เต็มเร็ว',
      'เพื่อนล้มต้องชุบภายใน 30 วินาที ใครตายจะเกิดใหม่เมื่อจบเวฟ',
    ];
    this.dialog('วิธีเล่น', [
      el('div', { class: 'help' }, [
        el('dl', { class: 'keys' }, keys.flatMap(([k, v]) => [el('dt', {}, [k]), el('dd', {}, [v])])),
        el('div', {}, [el('h3', {}, ['บนมือถือ']), el('p', {}, ['ลากนิ้วฝั่งซ้ายเพื่อเดิน กดปุ่มยิงค้างไว้เกมจะเล็งตัวใกล้สุดให้เอง หรือลากปุ่มยิงเพื่อเล็งเอง']), el('h3', {}, ['ควรรู้']), el('ul', {}, tips.map((t) => el('li', {}, [t])))]),
      ]),
    ], after, true);
  }

  options(): void {
    const slider = (label: string, get: () => number, set: (v: number) => void): HTMLElement => {
      const i = el('input', { type: 'range', min: 0, max: 100, value: Math.round(get() * 100) });
      i.addEventListener('input', () => {
        set(Number(i.value) / 100);
        saveSettings();
        this.act.applySettings(false);
      });
      return el('label', { class: 'field' }, [el('span', {}, [label]), i]);
    };
    const check = (label: string, get: () => boolean, set: (v: boolean) => void): HTMLElement => {
      const i = el('input', { type: 'checkbox', checked: get() });
      i.addEventListener('change', () => {
        set(i.checked);
        saveSettings();
        this.act.applySettings(false);
      });
      return el('label', { class: 'check' }, [i, el('span', {}, [label])]);
    };
    const q = el('select', {}, ([['auto', 'อัตโนมัติ'], ['low', 'ต่ำ (ลื่นสุด)'], ['medium', 'กลาง'], ['high', 'สูง (แสงฟุ้ง เงาไฟฉาย)']] as const).map(([v, t]) => el('option', { value: v, selected: settings.quality === v }, [t])));
    const before = settings.quality;
    q.addEventListener('change', () => {
      settings.quality = q.value as typeof settings.quality;
      saveSettings();
    });
    this.dialog('ตั้งค่า', [
      slider('เสียงรวม', () => settings.master, (v) => (settings.master = v)),
      slider('ดนตรี', () => settings.music, (v) => (settings.music = v)),
      slider('จอสั่น', () => settings.shake, (v) => (settings.shake = v)),
      el('label', { class: 'field' }, [el('span', {}, ['คุณภาพภาพ']), q]),
      check('แสดงเลือดและชิ้นส่วน', () => settings.gore, (v) => (settings.gore = v)),
      check('ช่วยเล็งบนมือถือ', () => settings.assist, (v) => (settings.assist = v)),
    ], () => {
      if (settings.quality !== before) this.act.applySettings(true);
    });
  }

  pause(coop: boolean): void {
    this.current = 'pause';
    this.put(el('div', { class: 'shade show' }, [el('div', { class: 'panel pausebox', role: 'dialog', 'aria-label': 'หยุดเกม' }, [
      el('h2', {}, [coop ? 'เมนู' : 'หยุดเกม']),
      coop ? el('p', {}, [`เกมยังเดินอยู่ ห้อง ${this.session.net.code} ชวนเพื่อนเข้ามากลางเกมได้`]) : null,
      this.btn('เล่นต่อ', 'main', () => this.act.resume()),
      coop ? this.btn('คัดลอกลิงก์ชวนเพื่อน', 'second', () => {
        navigator.clipboard.writeText(`${location.origin}${location.pathname}?room=${this.session.net.code}`).then(() => this.toast('คัดลอกลิงก์แล้ว'), () => this.toast(`รหัสห้อง ${this.session.net.code}`));
      }) : this.btn('เริ่มใหม่', 'second', () => this.act.restart()),
      this.btn('วิธีเล่น', 'quiet', () => this.help()),
      this.btn('ตั้งค่า', 'quiet', () => this.options()),
      this.btn(coop ? 'ออกจากห้อง' : 'กลับหน้าแรก', 'quiet', () => this.act.leave()),
    ])]));
  }

  over(w: World, record: boolean): void {
    this.current = 'over';
    const win = w.over!.win;
    const list = [...w.players.values()].sort((a, b) => b.score - a.score);
    const canRestart = !this.session.online || this.session.net.isHost;
    const unit = w.mode === 'wave' ? 'เวฟ' : 'ระดับ';
    this.put(el('div', { class: `shade show over ${win ? 'win' : 'lose'}` }, [el('div', { class: 'panel wide', role: 'dialog', 'aria-label': 'สรุปผล' }, [
      el('h2', { class: 'big' }, [win ? 'รอดแล้ว!' : 'ซอยแตก']),
      el('p', {}, [win ? `ผ่านครบ 15 เวฟที่ ${w.map.name} ใช้เวลา ${mmss(w.phase.time)}` : `ไปถึง${unit} ${w.phase.wave} ที่ ${w.map.name} ใช้เวลา ${mmss(w.phase.time)}`]),
      record ? el('p', { class: 'record' }, ['สถิติใหม่ของคุณ!']) : null,
      el('table', {}, [
        el('thead', {}, [el('tr', {}, ['ผู้เล่น', 'คะแนน', 'ฆ่า', 'ล้ม'].map((t) => el('th', {}, [t])))]),
        el('tbody', {}, list.map((p) => {
          const tr = el('tr', { class: p.id === w.me ? 'me' : '' }, [el('td', {}, [el('i'), p.name]), el('td', {}, [num(p.score)]), el('td', {}, [num(p.kills)]), el('td', {}, [num(p.downs)])]);
          tr.style.setProperty('--c', `#${playerColor(p.id).toString(16).padStart(6, '0')}`);
          return tr;
        })),
      ]),
      el('p', { class: 'mine' }, [`คอมโบสูงสุดของคุณ ${w.hero.bestCombo}${w.hero.stats.revives ? `, ชุบเพื่อน ${w.hero.stats.revives} ครั้ง` : ''}`]),
      canRestart ? this.btn('เล่นอีกครั้ง', 'main', () => this.act.restart()) : el('p', { class: 'wait' }, ['รอเจ้าของห้องเริ่มรอบใหม่']),
      this.session.online ? this.btn('กลับล็อบบี้', 'second', () => this.toLobby()) : null,
      this.btn(this.session.online ? 'ออกจากห้อง' : 'กลับหน้าแรก', 'quiet', () => this.act.leave()),
    ])]));
  }
  toLobby: () => void = () => {};
}
