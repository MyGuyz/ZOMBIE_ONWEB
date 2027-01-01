import { AudioEngine } from './audio/engine.ts';
import { GameSounds } from './audio/gameSounds.ts';
import { Music } from './audio/music.ts';
import { clamp } from './core/math.ts';
import { saveSettings, settings, submitBest } from './core/settings.ts';
import { backgroundTicker } from './core/ticker.ts';
import { Input } from './input/input.ts';
import { randomCode } from './net/client.ts';
import { Session } from './net/session.ts';
import type { Quality } from './render/materials.ts';
import { Stage } from './render/stage.ts';
import { GameView } from './render/view.ts';
import type { Fx, StartInfo } from './sim/types.ts';
import { World } from './sim/world.ts';
import { Hud } from './ui/hud.ts';
import { Overlay } from './ui/overlay.ts';
import { Screens } from './ui/screens.ts';
import { Shop } from './ui/shop.ts';

/** ประกอบทุกระบบเข้าด้วยกันและขับลูปหลัก */

const MAX_DT = 0.05;

export function pickQuality(): Quality {
  if (settings.quality !== 'auto') return settings.quality;
  if (matchMedia('(pointer: coarse)').matches) return (navigator.hardwareConcurrency ?? 4) >= 8 ? 'medium' : 'low';
  return (navigator.hardwareConcurrency ?? 4) >= 6 ? 'high' : 'medium';
}

export class Game {
  readonly session = new Session();
  readonly audio = new AudioEngine();
  readonly music = new Music(this.audio);
  readonly stage: Stage;
  readonly input: Input;
  readonly screens: Screens;
  readonly overlay: Overlay;
  /** โลกที่กำลังแสดง: เกมจริง หรือฉากโชว์หลังเมนู */
  world!: World;
  view!: GameView;
  hud: Hud | null = null;
  shop: Shop | null = null;
  private sounds: GameSounds | null = null;
  private readonly ui: HTMLElement;
  private demo = false;
  private menuOpen = false;
  private overT = 0;
  private overShown = false;
  private last = 0;
  private time = 0;
  /** เวลาที่ยังไม่ได้คำนวณ (เฟรมช้ากว่า MAX_DT จะซอยเป็นหลายก้าว) */
  private debt = 0;

  constructor(canvas: HTMLCanvasElement, over: HTMLCanvasElement, ui: HTMLElement) {
    this.ui = ui;
    this.stage = new Stage(canvas, pickQuality());
    this.stage.shakeScale = settings.shake;
    this.input = new Input(canvas, ui);
    this.overlay = new Overlay(over);
    const invite = (new URLSearchParams(location.search).get('room') ?? '').toUpperCase().slice(0, 4);
    this.screens = new Screens(ui, this.session, {
      solo: () => this.session.start(this.playerName()),
      create: () => this.createRoom(),
      join: (c) => this.session.net.connect(c, this.playerName(), false).then(() => this.entered()),
      startRoom: () => this.session.start(this.playerName()),
      leave: () => this.toMenu(),
      resume: () => this.closeMenu(),
      restart: () => this.session.start(this.playerName()),
      applySettings: (reload) => this.applySettings(reload),
      pickMap: () => this.showDemo(),
      click: () => this.audio.play('ui', { vol: 0.35, jitter: 0 }),
    }, invite);
    this.screens.toLobby = () => this.toLobby();
    this.wire();
    this.audio.setVolume(settings.master, settings.music);
    this.showDemo();
    this.screens.menu();
    this.last = performance.now();
    requestAnimationFrame((t) => this.frame(t));
    backgroundTicker(50, () => {
      if (document.hidden && this.session.online && !this.demo) this.advance(performance.now(), false);
    });
  }

  private hudMute: () => boolean = () => true;

  private playerName(): string {
    const n = settings.name.trim();
    return n || `ผู้รอดชีวิต ${Math.floor(Math.random() * 90 + 10)}`;
  }

  private wire(): void {
    const s = this.session;
    s.onStart = (w, late) => this.startWorld(w, late);
    s.onNotice = (t) => (this.hud ? this.hud.note(t) : this.screens.toast(t));
    s.onLobby = () => {
      if (this.screens.current === 'lobby') this.screens.lobby();
      else if (this.screens.current === 'over' && this.world.over) this.screens.over(this.world, false);
    };
    s.onLost = () => {
      // ต่อห้องไม่ได้แล้ว แต่ยังเล่นต่อคนเดียวได้
      if (this.demo) {
        this.screens.toast('หลุดจากห้อง ลองเข้าใหม่อีกครั้ง');
        this.toMenu();
        return;
      }
      this.world.online = false;
      this.world.promote();
      for (const id of [...this.world.players.keys()]) if (id !== this.world.me) this.world.removePlayer(id);
      this.hud?.say('หลุดจากห้อง', 'เล่นต่อคนเดียวได้', 'danger');
    };
    s.net.onStatus = () => {
      if (s.net.status === 'retry') this.hud?.note('เน็ตสะดุด กำลังต่อใหม่');
    };

    const unlock = (): void => this.audio.unlock();
    addEventListener('pointerdown', unlock);
    addEventListener('pointerup', unlock);
    addEventListener('click', unlock);
    addEventListener('touchend', unlock);
    addEventListener('keydown', unlock);
    addEventListener('resize', () => {
      this.stage.resize();
      this.overlay.resize();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.input.release();
        if (this.demo) return;
        if (this.session.online) this.session.yieldHost();
        else if (!this.world.over) this.openMenu();
      } else {
        this.last = performance.now();
        this.audio.unlock();
      }
    });
    this.hudMute = (): boolean => {
      settings.master = settings.master > 0 ? 0 : 0.8;
      saveSettings();
      this.audio.unlock();
      this.audio.setVolume(settings.master, settings.music);
      return settings.master > 0;
    };
    this.input.onDevice = () => this.applyDevice();
    this.input.onKey = (c) => this.key(c);
    this.applyDevice();
  }

  private applyDevice(): void {
    document.body.classList.toggle('is-touch', this.input.isTouch);
  }

  private key(code: string): boolean {
    if (this.demo || this.overShown) return false;
    if (code === 'Escape' || code === 'KeyP') {
      if (this.shop?.open) this.shop.close();
      else if (this.menuOpen) this.closeMenu();
      else this.openMenu();
      return true;
    }
    if (this.menuOpen) return false;
    if (code === 'KeyM') {
      this.hud?.setSound(this.hudMute());
      return true;
    }
    if (code === 'KeyE') {
      if (this.shop?.open) {
        this.shop.close();
        return true;
      }
      if (this.world.hero.prompt?.kind === 'shop') {
        this.openShop();
        return true;
      }
    }
    if (code === 'KeyB' && this.world.hero.canShop) {
      this.openShop();
      return true;
    }
    if (code === 'KeyN') {
      this.world.request({ k: 'skip' });
      return true;
    }
    return false;
  }

  /* ---------------- flow ---------------- */

  private async createRoom(): Promise<void> {
    for (let i = 0; ; i++) {
      try {
        await this.session.net.connect(randomCode(), this.playerName(), true);
        break;
      } catch (e) {
        // รหัสชนห้องอื่น: สุ่มใหม่ไม่กี่ครั้ง ถ้าเน็ตมีปัญหาจริงก็จะฟ้องผู้เล่นเอง
        if (i >= 2) throw e;
      }
    }
    this.entered();
  }
  private entered(): void {
    const code = this.session.net.code;
    history.replaceState(null, '', `${location.pathname}?room=${code}`);
    if (this.demo) this.screens.lobby();
  }

  private clearWorld(): void {
    this.sounds?.dispose();
    this.sounds = null;
    this.hud?.root.remove();
    this.hud = null;
    this.shop?.root.remove();
    this.shop = null;
    this.view?.dispose();
    this.overlay.clear();
    this.music.on = false;
    this.menuOpen = false;
    this.overShown = false;
    this.overT = 0;
    this.input.release();
  }

  private startWorld(w: World, late: boolean): void {
    this.clearWorld();
    this.demo = false;
    this.world = w;
    this.view = new GameView(w, this.stage);
    this.view.gore = settings.gore;
    this.sounds = new GameSounds(this.audio, w);
    const sounds = this.sounds;
    const hud = new Hud(w, this.input);
    this.hud = hud;
    this.shop = new Shop(w);
    hud.onPause = () => this.openMenu();
    hud.onMute = () => this.hudMute();
    hud.setSound(settings.master > 0);
    hud.onShop = () => this.openShop();
    hud.onSkip = () => w.request({ k: 'skip' });
    hud.onPing = (x, z) => this.ping(x, z);
    hud.onWave = (start) => (start ? sounds.waveStart() : sounds.waveClear());
    this.shop.onClose = () => this.syncInput();
    w.onFx = (f) => this.onFx(f);
    this.ui.prepend(hud.root);
    this.ui.append(this.shop.root);
    this.screens.hide();
    this.music.on = true;
    this.stage.zoom = 1;
    document.body.classList.add('playing');
    this.syncInput();
    if (late) hud.say('เข้าร่วมกลางเกม', 'มีเงินตั้งตัวให้ แวะร้านค้าก่อนได้', 'good');
    else if (!settings.seenHelp) {
      settings.seenHelp = true;
      saveSettings();
      hud.say('ยิงให้รอดครบทุกเวฟ', this.input.isTouch ? 'นิ้วซ้ายเดิน กดปุ่มยิงค้าง เกมเล็งให้เอง' : 'WASD เดิน เมาส์เล็งยิง Space พุ่งหลบ R รีโหลด', 'info');
    }
  }

  private onFx(f: Fx): void {
    this.view.fx(f);
    this.sounds?.fx(f);
    this.hud?.fx(f);
    this.overlay.fx(f, this.world);
  }

  /** ฉากหลังเมนู: เมืองจริงที่มีผู้รอดชีวิตยิงซอมบี้ไปเรื่อย ๆ */
  private showDemo(): void {
    this.clearWorld();
    this.demo = true;
    const info: StartInfo = { mode: 'endless', map: this.session.lobby.map, diff: 'normal' };
    const w = new World(info, 1, '', true);
    w.phase.wave = 6;
    w.request({ k: 'skip' });
    this.world = w;
    // เดินเวลาล่วงหน้าให้เปิดมาก็เจอฝูงแล้ว
    for (let i = 0; i < 180; i++) {
      this.driveDemo();
      w.step(MAX_DT);
    }
    this.view = new GameView(w, this.stage);
    this.view.gore = settings.gore;
    w.onFx = (f) => this.view.fx(f);
    this.stage.zoom = 0.86;
    document.body.classList.remove('playing');
    this.syncInput();
  }
  private driveDemo(): void {
    const w = this.world;
    const me = w.self;
    const c = w.hero.cmd;
    me.hp = me.maxHp;
    let best = 1e9;
    for (const z of w.zombies) if (z.active) best = Math.min(best, Math.hypot(z.x - me.x, z.z - me.z));
    c.assist = 'auto';
    c.fire = best < 10;
    c.melee = best < 1.8;
    c.mx = Math.sin(this.time * 0.23) * 0.35;
    c.mz = Math.cos(this.time * 0.17) * 0.35;
    if (best > 10) c.aim = Math.atan2(c.mx, c.mz);
    if (w.hero.gun.reserve < 40) w.hero.gun.reserve = 200;
    w.zone.hp = w.zone.max;
  }

  private toMenu(): void {
    this.session.leave();
    this.screens.invite = '';
    history.replaceState(null, '', location.pathname);
    this.showDemo();
    this.screens.menu();
  }
  private toLobby(): void {
    this.session.endWorld();
    this.showDemo();
    this.screens.lobby();
  }

  private openMenu(): void {
    if (this.demo || this.overShown) return;
    this.shop?.close();
    this.menuOpen = true;
    this.screens.pause(this.session.online);
    this.syncInput();
  }
  private closeMenu(): void {
    this.menuOpen = false;
    this.screens.hide();
    this.syncInput();
  }
  private openShop(): void {
    if (!this.world.hero.canShop || this.menuOpen || this.overShown) return;
    this.shop!.show();
    this.syncInput();
  }
  private pingAt = 0;
  private ping(x: number, z: number): void {
    if (this.time - this.pingAt < 0.7) return; // กันสแปมหมุดใส่เพื่อน
    this.pingAt = this.time;
    const r = (v: number): number => Math.round(v * 10) / 10;
    this.world.emit({ k: 'ping', p: this.world.me, x: r(x), z: r(z) });
  }
  private syncInput(): void {
    const blocked = this.demo || this.menuOpen || this.overShown || !!this.shop?.open;
    if (blocked && !this.input.blocked) this.input.release();
    this.input.blocked = blocked;
    this.input.setCursor(!blocked);
    document.body.classList.toggle('blocked', blocked);
    // เล่นคนเดียวเท่านั้นที่หยุดเวลาได้ ออนไลน์เกมเดินต่อ
    this.world.paused = !this.demo && !this.session.online && (this.menuOpen || !!this.shop?.open);
  }

  private applySettings(reload: boolean): void {
    this.audio.setVolume(settings.master, settings.music);
    this.stage.shakeScale = settings.shake;
    this.view.gore = settings.gore;
    if (reload) {
      if (this.demo && !this.session.online) location.reload();
      else this.screens.toast('คุณภาพภาพจะเปลี่ยนเมื่อเปิดหน้าเกมใหม่');
    }
  }

  /* ---------------- loop ---------------- */

  private frame(now: number): void {
    requestAnimationFrame((t) => this.frame(t));
    this.advance(now, true);
  }

  private advance(now: number, draw: boolean): void {
    const raw = Math.max(0, (now - this.last) / 1000);
    this.last = now;
    // กันทะลุกำแพงตอนเฟรมตก: แต่ละก้าวไม่เกิน MAX_DT และไล่ตามเวลาจริงได้ไม่เกิน 3 ก้าว
    this.debt = Math.min(this.debt + raw, MAX_DT * 3);
    const w = this.world;
    if (draw) this.readInput();
    else Object.assign(w.hero.cmd, { mx: 0, mz: 0, fire: false });
    if (this.demo) this.driveDemo();

    let hold = 0;
    if (!this.session.online && this.view.hitstop > 0) {
      hold = Math.min(this.debt, this.view.hitstop);
      this.view.hitstop -= hold;
    } else if (this.session.online) this.view.hitstop = 0;
    let left = this.debt - hold;
    const shown = w.paused ? 0 : left;
    this.debt = 0;
    while (left > 1e-5) {
      const dt = Math.min(left, MAX_DT);
      left -= dt;
      w.step(dt);
      const c = w.hero.cmd;
      c.melee = c.reload = c.nade = c.adren = c.dash = c.turret = false;
      c.perk = -1;
      c.slot = null;
      c.cycle = 0;
    }
    this.session.tick(Math.min(raw, 0.25));
    // step อาจสลับโลก (เช่นเจ้าของห้องเริ่มรอบใหม่) จึงอ่านใหม่เสมอ
    if (draw) this.draw(Math.min(raw, MAX_DT), shown, raw);
  }

  private readInput(): void {
    if (this.demo) return;
    const w = this.world;
    const m = this.input.mouse;
    const at = this.stage.pick(m.x, m.y, 1.2);
    if (!this.input.blocked && this.input.hit('KeyT')) this.ping(at.x, at.z);
    this.input.fill(w.hero.cmd, { dx: at.x - w.self.x, dz: at.z - w.self.z }, settings.assist);
  }

  private draw(dt: number, simDt: number, raw: number): void {
    const w = this.world;
    const me = w.self;
    this.time += dt;
    let px = 0;
    let pz = 0;
    if (this.demo) {
      if (innerWidth > 900) px = -4.5;
      else pz = 2;
    } else if (!this.input.isTouch && !this.input.blocked) {
      px = clamp((this.input.mouse.x / innerWidth) * 2 - 1, -1, 1) * 3.2;
      pz = clamp((this.input.mouse.y / innerHeight) * 2 - 1, -1, 1) * 2.4;
    } else if (this.input.isTouch) {
      px = Math.sin(me.aim) * 1.4;
      pz = Math.cos(me.aim) * 1.4;
    }
    this.stage.follow(me.x, me.z, px, pz, dt);
    this.stage.update(dt, this.time, this.demo ? Math.sin(this.time * 0.05) * 0.5 : 0);
    this.view.update(simDt);
    if (!document.hidden) this.stage.adapt(raw);
    this.stage.render();

    if (this.demo) return;
    this.sounds?.update(w.paused ? 0 : dt, this.music);
    this.hud?.update(w.paused ? 0 : dt);
    this.shop?.update();
    this.overlay.draw(w, this.stage, this.input, w.paused ? 0 : dt, !this.input.blocked);
    if (w.over && !this.overShown) {
      this.overT += dt;
      if (this.overT > 1.8) this.showOver();
    }
  }

  private showOver(): void {
    const w = this.world;
    this.overShown = true;
    this.menuOpen = false;
    this.shop?.close();
    this.syncInput();
    const record = submitBest(w.mode, w.map.id, w.self.score, w.phase.wave);
    this.screens.over(w, record);
  }
}
