import { ADREN, COMBO, PICKUP_INFO, PLAYER, WAVES_TO_WIN, ZONE } from '../config/balance.ts';
import { DASH, MISSIONS, PERK, PERKS } from '../config/extras.ts';
import { SLOTS, WEAPONS } from '../config/weapons.ts';
import { ZOMBIES } from '../config/zombies.ts';
import { clamp } from '../core/math.ts';
import type { Input } from '../input/input.ts';
import { playerColor } from '../render/view.ts';
import type { Fx, Player } from '../sim/types.ts';
import type { World } from '../sim/world.ts';
import { cls, el, mmss, num, style, text } from './dom.ts';
import { PERK_ICON, gunIcon, icon } from './icons.ts';
import { Minimap } from './minimap.ts';

/** HUD ระหว่างเล่น: อ่านสถานะจาก World ทุกเฟรม และแสดงประกาศจากเหตุการณ์ */

const hex = (c: number): string => `#${c.toString(16).padStart(6, '0')}`;

export class Hud {
  readonly root: HTMLElement;
  onPause: () => void = () => {};
  onShop: () => void = () => {};
  onSkip: () => void = () => {};
  onPing: (x: number, z: number) => void = () => {};

  private readonly w: World;
  private readonly input: Input;
  private readonly map: Minimap;
  private readonly hp = el('b');
  private readonly hpBar = el('i');
  private readonly arBar = el('i');
  private readonly adBar = el('i');
  private readonly adBox = el('div', { class: 'adren' }, [this.adBar, el('span')]);
  private readonly mates = el('div', { class: 'mates' });
  private readonly mateRows = new Map<number, { root: HTMLElement; name: HTMLElement; bar: HTMLElement; note: HTMLElement }>();
  private readonly score = el('span', { class: 'score' });
  private readonly who = el('span', { class: 'who' });
  private readonly arN = el('em');
  private readonly dashBar = el('i');
  private readonly sound = el('button', { class: 'pause sound', type: 'button', 'aria-label': 'ปิดเปิดเสียง', onclick: () => this.setSound(this.onMute()) });
  private readonly mission = el('div', { class: 'mission' });
  private readonly mName = el('b');
  private readonly mHow = el('span');
  private readonly mTime = el('em');
  private readonly mBar = el('i');
  private readonly cards = el('div', { class: 'cards' });
  private readonly perkRow = el('div', { class: 'perks' });
  onMute: () => boolean = () => true;
  private readonly wave = el('strong');
  private readonly sub = el('span');
  private readonly waveBar = el('i');
  private readonly skip = el('button', { class: 'skip', type: 'button' });
  private readonly boss = el('div', { class: 'boss' });
  private readonly bossName = el('b');
  private readonly bossBar = el('i');
  private readonly coins = el('b');
  private readonly coinGain = el('em');
  private readonly slots: { root: HTMLElement; id: string; name: HTMLElement; count: HTMLElement }[] = [];
  private readonly ammo = el('b');
  private readonly reserve = el('span');
  private readonly gunName = el('span', { class: 'gun-name' });
  private readonly nades = el('div', { class: 'nades' });
  private readonly combo = el('div', { class: 'combo' });
  private readonly comboN = el('b');
  private readonly comboX = el('span');
  private readonly comboBar = el('i');
  private readonly prompt = el('div', { class: 'prompt' });
  private readonly feed = el('div', { class: 'feed', role: 'status' });
  private readonly banner = el('div', { class: 'banner', role: 'status' });
  private readonly hurtFx = el('div', { class: 'vig hurt' });
  private readonly adrenFx = el('div', { class: 'vig rage' });
  private readonly zone = el('div', { class: 'zone' });
  private readonly zoneBar = el('i');
  private readonly center = el('div', { class: 'downed' });
  private readonly bonus = el('div', { class: 'bonus' }, ['เงินคูณ 2']);
  private queue: { a: string; b: string; tone: string }[] = [];
  private bannerT = 0;
  private gain = 0;
  private gainT = 0;
  private hurtK = 0;
  private wasPhase = '';
  private tipT = 0;
  onWave: (start: boolean) => void = () => {};

  constructor(w: World, input: Input) {
    this.w = w;
    this.input = input;
    this.map = new Minimap(w);
    this.map.onPing = (x, z) => this.onPing(x, z);
    const slots = el('div', { class: 'slots' });
    SLOTS.forEach((s, i) => {
      const count = el('small');
      const name = el('span');
      const r = el('button', { class: 'slot', type: 'button', 'aria-label': s, onclick: () => (w.hero.cmd.slot = s, w.hero.setSlot(s)) }, [el('kbd', {}, [String(i + 1)]), name, count]);
      slots.append(r);
      this.slots.push({ root: r, id: '', name, count });
    });
    this.skip.addEventListener('click', () => this.onSkip());
    this.boss.append(this.bossName, el('div', { class: 'bar' }, [this.bossBar]));
    this.combo.append(this.comboN, this.comboX, el('div', { class: 'bar' }, [this.comboBar]));
    this.zone.append(el('span', {}, ['แนวกันชน']), el('div', { class: 'bar' }, [this.zoneBar]));
    this.root = el('div', { class: 'hud' }, [
      this.hurtFx, this.adrenFx,
      el('div', { class: 'tl' }, [
        el('div', { class: 'vitals' }, [
          this.who,
          el('div', { class: 'vrow' }, [icon('plus'), el('div', { class: 'bar hp' }, [this.hpBar, this.hp])]),
          el('div', { class: 'vrow ar' }, [icon('shield'), el('div', { class: 'bar armor' }, [this.arBar, this.arN])]),
          el('div', { class: 'vrow ds' }, [icon('dash'), el('div', { class: 'bar' }, [this.dashBar])]),
          this.adBox,
        ]),
        this.mission, this.mates,
      ]),
      el('div', { class: 'tc' }, [
        el('div', { class: 'wave' }, [this.wave, this.score, this.sub, el('div', { class: 'bar' }, [this.waveBar])]),
        this.skip, this.boss, this.zone, this.bonus,
      ]),
      el('div', { class: 'tr' }, [
        el('button', { class: 'pause', type: 'button', 'aria-label': 'หยุดเกม', onclick: () => this.onPause() }, [icon('pause')]),
        this.map.canvas, this.sound,
        el('div', { class: 'coins' }, [icon('coin'), this.coins, this.coinGain]),
      ]),
      this.combo, this.banner, this.feed, this.center, this.prompt, this.cards,
      el('div', { class: 'br' }, [
        el('div', { class: 'ammo' }, [this.gunName, el('div', {}, [this.ammo, this.reserve])]),
        this.perkRow, slots, this.nades,
      ]),
    ]);
    this.mission.append(el('div', {}, [icon('flag'), this.mName, this.mTime]), this.mHow, el('div', { class: 'bar' }, [this.mBar]));
    this.prompt.addEventListener('pointerdown', (e) => {
      if (w.hero.prompt?.kind === 'shop') {
        e.preventDefault();
        this.onShop();
      }
    });
  }

  setSound(on: boolean): void {
    this.sound.replaceChildren(icon(on ? 'sound' : 'mute'));
    cls(this.sound, 'off', !on);
  }

  /* ---------------- events ---------------- */

  say(a: string, b = '', tone = 'info'): void {
    this.queue.push({ a, b, tone });
    if (this.queue.length > 3) this.queue.shift();
  }
  note(s: string): void {
    const n = el('p', {}, [s]);
    this.feed.append(n);
    while (this.feed.children.length > 4) this.feed.firstChild!.remove();
    setTimeout(() => n.remove(), 4200);
  }

  fx(f: Fx): void {
    const w = this.w;
    const name = (id: number): string => (id === w.me ? 'คุณ' : w.players.get(id)?.name ?? 'เพื่อน');
    switch (f.k) {
      case 'news':
        if (f.id === 'boss') this.say(`${ZOMBIES[f.z2!].name} มาแล้ว`, 'หลบวงแดง แล้วยิงตอนมันพัก', 'danger');
        else if (f.id === 'supply') this.say('ฮ. หย่อนเสบียง', 'ตามควันส้มในแผนที่ ทุกคนได้ของเท่ากัน', 'good');
        else if (f.id === 'golden') this.say('ซอมบี้ทองโผล่', 'มันหนีเร็ว ยิงให้ทันใน 30 วินาที', 'gold');
        else if (f.id === 'siren') this.say('ไซเรนเรียกฝูง', 'Runner แห่มาทางเดียว ช่วงนี้เงินคูณ 2', 'danger');
        else if (f.id === 'zoneDown') this.say('แนวกันชนแตก', 'ซอมบี้เข้าจุดปลอดภัยได้แล้ว', 'danger');
        else if (f.id === 'zoneUp') this.note('แนวกันชนกลับมาทำงาน');
        else if (f.id === 'goldenGone') this.note('ซอมบี้ทองหนีไปได้');
        break;
      case 'down':
        if (f.p !== w.me) this.say(`${name(f.p)} ล้ม`, 'เข้าไปใกล้แล้วกดค้างเพื่อชุบ', 'danger');
        break;
      case 'dead':
        if (f.p !== w.me) this.note(`${name(f.p)} ตายแล้ว`);
        break;
      case 'revive':
        this.note(`${name(f.by)} ชุบ${name(f.p)}ขึ้นมา`);
        break;
      case 'mission':
        if (f.m && f.m.id !== this.missionId) {
          this.missionId = f.m.id;
          this.say(`ภารกิจ: ${MISSIONS[f.m.kind].name}`, MISSIONS[f.m.kind].how, 'gold');
        }
        break;
      case 'mdone':
        if (f.ok) this.say('ภารกิจสำเร็จ', `ได้ ${num(f.c)} เหรียญ และกล่องเสบียงตรงจุดภารกิจ`, 'good');
        else this.say('ภารกิจล้มเหลว', 'ฝูงเสริมกำลังบุกเข้ามา', 'danger');
        break;
      case 'mstep':
        if (f.p !== w.me) this.note(f.kind === 'gens' ? `${name(f.p)} เปิดเครื่องปั่นไฟแล้ว` : f.done ? `${name(f.p)} ส่งลังแล้ว` : `${name(f.p)} แบกลังอยู่`);
        break;
      case 'perk': {
        const d = PERKS[f.id as keyof typeof PERKS];
        this.note(`ได้พลัง ${d.name}`);
        break;
      }
      case 'tgone':
        if (f.p === w.me) this.note('ป้อมปืนกระสุนหมด');
        break;
      case 'adrenReady':
        this.note(this.input.isTouch ? 'Adrenaline เต็ม แตะปุ่มคลั่ง' : 'Adrenaline เต็ม กด Q');
        break;
      case 'earn':
        this.gain += f.v;
        this.gainT = 1.1;
        break;
      case 'got':
        if (f.kind === 'supply') this.say('ได้กล่องเสบียง', 'กระสุนเต็ม เกราะ ยา ระเบิด และเงิน', 'good');
        else if (f.kind !== 'coins') this.note(`เก็บ${PICKUP_INFO[f.kind].name}`);
        break;
      case 'hurt':
        this.hurtK = Math.min(1, this.hurtK + 0.3 + f.d * 0.02);
        break;
      case 'ping':
        this.map.ping(f.x, f.z, playerColor(f.p));
        break;
      default:
        break;
    }
  }

  /* ---------------- per frame ---------------- */

  update(dt: number): void {
    const { w } = this;
    const h = w.hero;
    const p = w.self;
    const touch = this.input.isTouch;

    text(this.who, p.name || 'ผู้รอดชีวิต');
    text(this.hp, `${Math.max(0, Math.ceil(p.hp))} HP`);
    text(this.arN, p.armor > 0 ? Math.ceil(p.armor) : '');
    style(this.dashBar, 'transform', `scaleX(${clamp(1 - h.dashCd / (DASH.cooldown * (1 - h.perks.ram * PERK.ramCd)), 0, 1).toFixed(2)})`);
    cls(this.hpBar, 'low', p.hp < p.maxHp * 0.35);
    text(this.score, `คะแนน ${num(p.score)}`);
    this.updateMission();
    this.updateCards();
    style(this.hpBar, 'transform', `scaleX(${clamp(p.hp / p.maxHp, 0, 1).toFixed(3)})`);
    style(this.arBar, 'transform', `scaleX(${clamp(p.armor / PLAYER.armorMax, 0, 1).toFixed(3)})`);
    style(this.adBar, 'transform', `scaleX(${clamp(h.adren / ADREN.need, 0, 1).toFixed(3)})`);
    const ready = h.adren >= ADREN.need && h.adrenT <= 0;
    cls(this.adBox, 'ready', ready);
    cls(this.adBox, 'live', h.adrenT > 0);
    text(this.adBox.lastChild as Element, h.adrenT > 0 ? 'คลั่ง!' : ready && !touch ? 'กด Q เพื่อคลั่ง' : 'Adrenaline');

    this.updateMates();
    this.updatePhase(dt);

    // อาวุธ
    SLOTS.forEach((s, i) => {
      const u = this.slots[i]!;
      const id = h.equip[s];
      if (u.id !== id) {
        u.id = id;
        u.root.querySelector('svg')?.remove();
        u.root.append(gunIcon(id));
        text(u.name, WEAPONS[id].name);
      }
      cls(u.root, 'on', h.slot === s);
      const g = h.guns.get(id)!;
      text(u.count, s === 'melee' ? '' : s === 'primary' ? `${g.mag}/${g.reserve}` : `${g.mag}/∞`);
      cls(u.root, 'rel', h.slot === s && h.reloadT > 0);
      cls(u.root, 'low', s !== 'melee' && g.mag <= h.magMax(g) * 0.25);
      cls(u.root, 'empty', s === 'primary' && g.mag + g.reserve === 0);
    });
    const g = h.gun;
    const d = WEAPONS[g.id];
    text(this.gunName, d.name);
    text(this.ammo, d.slot === 'melee' ? '∞' : g.mag);
    text(this.reserve, d.slot === 'melee' ? '' : d.reserve ? `/ ${g.reserve}` : '/ ∞');
    cls(this.ammo, 'low', d.slot !== 'melee' && g.mag <= h.magMax(g) * 0.25);
    cls(this.ammo, 'rel', h.reloadT > 0);
    const nk = `${h.nades}|${h.charm}|${h.turrets}`;
    if (this.nades.dataset.k !== nk) {
      this.nades.dataset.k = nk;
      this.nades.replaceChildren(...Array.from({ length: h.nades }, () => icon('nade')), ...(h.charm ? [icon('charm')] : []), ...Array.from({ length: h.turrets }, () => icon('turret')));
    }

    // เงิน คอมโบ
    text(this.coins, num(p.coins));
    this.gainT -= dt;
    if (this.gainT <= 0) this.gain = 0;
    text(this.coinGain, this.gain ? `+${num(this.gain)}` : '');
    cls(this.combo, 'show', h.combo >= 3);
    if (h.combo >= 3) {
      text(this.comboN, h.combo);
      text(this.comboX, `คอมโบ เงิน ×${w.comboMul(h.combo).toFixed(1)}`);
      style(this.comboBar, 'transform', `scaleX(${clamp(h.comboT / COMBO.window, 0, 1).toFixed(3)})`);
    }

    // ภาพขอบจอ
    this.hurtK = Math.max(0, this.hurtK - dt * 1.7);
    const low = p.state === 'up' ? clamp(0.42 - p.hp / p.maxHp, 0, 0.42) * 1.7 : 0.75;
    style(this.hurtFx, 'opacity', Math.max(this.hurtK, low * (0.8 + Math.sin(w.time * 5) * 0.2)).toFixed(2));
    style(this.adrenFx, 'opacity', h.adrenT > 0 ? '1' : '0');

    this.updatePrompt(touch);
    this.updateDowned();
    if (touch) this.updateTouch(ready);

    // ประกาศกลางจอ
    this.bannerT -= dt;
    if (this.bannerT <= 0) {
      const n = this.queue.shift();
      if (n) {
        this.banner.className = `banner show ${n.tone}`;
        this.banner.replaceChildren(el('strong', {}, [n.a]), el('span', {}, [n.b]));
        this.bannerT = this.queue.length ? 1.9 : 3;
      } else cls(this.banner, 'show', false);
    }
    this.map.draw(dt);
    this.tipT += dt;
  }

  private missionId = 0;
  private updateMission(): void {
    const m = this.w.mission;
    cls(this.mission, 'show', !!m);
    if (!m) return;
    const M = MISSIONS[m.kind];
    const done = m.pts.filter((p) => p.s === 2).length;
    text(this.mName, M.name);
    text(this.mHow, m.kind === 'gens' || m.kind === 'haul' ? `${M.how} (${done}/${m.pts.length})` : M.how);
    text(this.mTime, mmss(m.t));
    cls(this.mission, 'late', m.t < 15);
    const z = this.w.zombies[m.slot];
    const k = m.kind === 'hunt' && z ? 1 - z.hp / z.maxHp : m.k;
    style(this.mBar, 'transform', `scaleX(${clamp(k, 0, 1).toFixed(3)})`);
  }

  /** การ์ดพลังให้เลือก 1 ใน 3 เกมไม่หยุด จะเลือกตอนไหนก็ได้ */
  private cardKey = '';
  private perkKey = '';
  private updateCards(): void {
    const h = this.w.hero;
    const offer = h.offer;
    const key = offer && !this.w.over ? offer.join() + this.input.isTouch : '';
    if (key !== this.cardKey) {
      this.cardKey = key;
      this.cards.replaceChildren(...(key && offer ? [
        el('p', {}, ['เลือกพลัง 1 ใบ']),
        ...offer.map((id, i) => el('button', { type: 'button', onclick: () => h.takePerk(i) }, [
          this.input.isTouch ? '' : el('kbd', {}, [String(i + 4)]), icon(PERK_ICON[id]), el('b', {}, [PERKS[id].name]), el('span', {}, [PERKS[id].desc]),
          el('small', {}, [h.perks[id] ? `มีแล้ว ${h.perks[id]}/${PERKS[id].max}` : 'ใหม่']),
        ])),
      ] : []));
      cls(this.cards, 'show', !!key);
    }
    const pk = JSON.stringify(h.perks);
    if (pk === this.perkKey) return;
    this.perkKey = pk;
    this.perkRow.replaceChildren(...(Object.keys(PERKS) as (keyof typeof PERKS)[]).filter((id) => h.perks[id]).map((id) => {
      const e = el('span', { title: PERKS[id].name }, [icon(PERK_ICON[id])]);
      if (h.perks[id] > 1) e.append(String(h.perks[id]));
      return e;
    }));
  }

  private updateMates(): void {
    const { w } = this;
    for (const q of w.players.values()) {
      if (q.id === w.me) continue;
      let r = this.mateRows.get(q.id);
      if (!r) {
        const name = el('b');
        const bar = el('i');
        const note = el('small');
        const root = el('div', { class: 'mate' }, [name, note, el('div', { class: 'bar' }, [bar])]);
        root.style.setProperty('--c', hex(playerColor(q.id)));
        this.mates.append(root);
        this.mateRows.set(q.id, (r = { root, name, bar, note }));
      }
      text(r.name, q.name);
      style(r.bar, 'transform', `scaleX(${clamp(q.hp / q.maxHp, 0, 1).toFixed(2)})`);
      text(r.note, q.state === 'down' ? 'ล้ม!' : q.state === 'dead' ? 'ตาย' : '');
      cls(r.root, 'bad', q.state !== 'up');
    }
    for (const [id, r] of this.mateRows) {
      if (w.players.has(id)) continue;
      r.root.remove();
      this.mateRows.delete(id);
    }
  }

  private updatePhase(dt: number): void {
    const { w } = this;
    const ph = w.phase;
    const endless = w.mode === 'endless';
    const key = `${ph.name}:${ph.wave}`;
    if (key !== this.wasPhase) {
      const first = this.wasPhase === '';
      const was = this.wasPhase;
      this.wasPhase = key;
      if (ph.name === 'fight') {
        if (!endless) this.say(ph.boss ? `เวฟ ${ph.wave} บอส` : `เวฟ ${ph.wave}`, ph.boss ? 'บอสกำลังเข้ามา' : '', ph.boss ? 'danger' : 'wave');
        else if (was.startsWith('fight')) this.note(`ความโหดระดับ ${ph.wave}`);
        else this.say('ฝูงแรกมาแล้ว', 'อยู่ให้นานที่สุด', 'wave');
        if (!endless || !was.startsWith('fight')) this.onWave(true);
      } else if (ph.name === 'prep' && !first) {
        this.say('เคลียร์เวฟแล้ว', 'แวะจุดปลอดภัยซื้อของก่อนเวฟหน้า', 'good');
        this.onWave(false);
      }
    }
    void dt;
    const alive = w.aliveCount();
    if (ph.name === 'prep') {
      text(this.wave, endless ? 'เตรียมตัว' : `เวฟ ${ph.wave} กำลังจะมา`);
      text(this.sub, `อีก ${Math.ceil(Math.max(0, ph.t))} วินาที`);
      style(this.waveBar, 'transform', `scaleX(${clamp(ph.t / 22, 0, 1).toFixed(3)})`);
    } else if (endless) {
      text(this.wave, `ระดับ ${ph.wave}`);
      text(this.sub, `รอดมา ${mmss(ph.time)}`);
      style(this.waveBar, 'transform', `scaleX(${clamp(1 - ph.t / 32, 0, 1).toFixed(3)})`);
    } else {
      text(this.wave, `เวฟ ${ph.wave} / ${WAVES_TO_WIN}`);
      text(this.sub, `เหลือ ${ph.left + alive} ตัว`);
      style(this.waveBar, 'transform', `scaleX(${clamp((ph.left + alive) / Math.max(1, ph.total), 0, 1).toFixed(3)})`);
    }
    cls(this.skip, 'show', ph.name === 'prep' && ph.t > 3);
    text(this.skip, this.input.isTouch ? 'เริ่มเวฟเลย' : 'กด N เริ่มเวฟเลย');
    cls(this.bonus, 'show', ph.bonusT > 0);

    const b = w.zombies.find((z) => z.active && z.def.boss && z.ghost <= 0);
    cls(this.boss, 'show', !!b);
    if (b) {
      text(this.bossName, b.def.name);
      style(this.bossBar, 'transform', `scaleX(${clamp(b.hp / b.maxHp, 0, 1).toFixed(3)})`);
    }
    const near = w.hero.canShop || w.zone.calm < 3 || w.zone.hp < w.zone.max * 0.98;
    cls(this.zone, 'show', near && w.zone.max >= ZONE.hp && (w.hero.canShop || w.zone.hp < w.zone.max * 0.7));
    cls(this.zone, 'broken', !w.zone.up);
    style(this.zoneBar, 'transform', `scaleX(${clamp(w.zone.hp / w.zone.max, 0, 1).toFixed(3)})`);
  }

  private updatePrompt(touch: boolean): void {
    const pr = this.w.hero.prompt;
    cls(this.prompt, 'show', !!pr);
    if (!pr) return;
    const key = touch ? 'แตะปุ่มใช้' : 'กด E';
    let t: string;
    let k = 0;
    switch (pr.kind) {
      case 'shop': t = touch ? 'แตะที่นี่เพื่อเปิดร้าน' : 'กด E เปิดร้านค้า'; break;
      case 'revive': t = `${key}ค้างไว้ ชุบ${pr.name}`; k = pr.k; break;
      case 'supply': t = `${key}ค้างไว้ เปิดกล่องเสบียง`; k = pr.k; break;
      case 'gen': t = `${key}ค้างไว้ เปิดเครื่องปั่นไฟ`; k = pr.k; break;
      case 'grab': t = `${key}ค้างไว้ ยกลัง`; k = pr.k; break;
      case 'carry': t = 'แบกลังกลับจุดปลอดภัย'; break;
      case 'trap': t = pr.ready ? `${key} เปิดรั้วไฟฟ้า ${pr.price} เหรียญ` : `รั้วไฟฟ้ากำลังชาร์จ ${Math.ceil(pr.cd)} วินาที`; break;
      case 'vending': t = pr.ready ? `${key} ซื้อน้ำฟื้นพลัง ${pr.price} เหรียญ` : `ตู้น้ำกำลังเติม ${Math.ceil(pr.cd)} วินาที`; break;
    }
    text(this.prompt, t);
    style(this.prompt, '--k', k.toFixed(2));
  }

  private updateDowned(): void {
    const { w } = this;
    const p: Player = w.self;
    const h = w.hero;
    const show = p.state !== 'up' && !w.over;
    cls(this.center, 'show', show);
    if (!show) return;
    let a: string;
    let b: string;
    if (p.state === 'down') {
      a = p.selfRev ? 'ยันต์คืนชีพกำลังทำงาน' : 'คุณล้มแล้ว';
      b = p.selfRev ? 'กำลังลุกขึ้น' : w.players.size > 1 ? `รอเพื่อนมาชุบ เหลือ ${Math.ceil(h.bleed)} วินาที` : '';
    } else {
      a = 'คุณตายแล้ว';
      b = w.mode === 'endless' ? `เกิดใหม่ในอีก ${Math.ceil(Math.max(0, h.respawnT))} วินาที` : 'จะเกิดใหม่เมื่อเพื่อนเคลียร์เวฟนี้';
    }
    const k = a + b;
    if (this.center.dataset.k === k) return;
    this.center.dataset.k = k;
    this.center.replaceChildren(el('strong', {}, [a]), el('span', {}, [b]));
  }

  private updateTouch(ready: boolean): void {
    const h = this.w.hero;
    const t = this.input.touch;
    const up = this.w.self.state === 'up';
    const gun = h.slot !== 'melee';
    t.state('reload', up && gun, h.gun.mag <= h.magMax(h.gun) * 0.25);
    t.state('nade', up && h.nades > 0, false, String(h.nades));
    t.state('adren', up && ready, true);
    t.state('melee', up);
    t.state('swap', up);
    t.state('dash', up, h.dashCd <= 0);
    t.state('turret', up && h.turrets > 0, false, String(h.turrets));
    t.state('use', up && !!h.prompt && h.prompt.kind !== 'shop' && h.prompt.kind !== 'carry', true);
  }
}
