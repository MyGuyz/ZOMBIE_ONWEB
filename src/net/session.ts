import { DIFF_IDS, type DiffId } from '../config/extras.ts';
import type { MapId } from '../config/maps.ts';
import { MAP_IDS } from '../config/maps.ts';
import type { Ev, FullState, Mode, Rq, StartInfo } from '../sim/types.ts';
import { World } from '../sim/world.ts';
import { NetClient } from './client.ts';

/** เชื่อมห้องออนไลน์เข้ากับ World: ล็อบบี้ เริ่มเกม ส่งสถานะ 15 ครั้ง/วินาที และย้ายเจ้าของห้อง */

type Msg =
  | { t: 'lobby'; mode: Mode; map: MapId; diff: DiffId; playing: boolean }
  | { t: 'start'; mode: Mode; map: MapId; diff: DiffId }
  | { t: 'full'; f: FullState }
  | { t: 's'; p: number[]; e?: Ev[]; r?: Rq[] };

/** เหตุการณ์ที่เจ้าของห้องเท่านั้นมีสิทธิ์ประกาศ */
const HOST_EV = new Set<Ev['k']>(['kill', 'bite', 'boom', 'spit', 'tele', 'drop', 'take', 'prop', 'alarm', 'trap', 'phase', 'news', 'zonefix', 'mission', 'mstep', 'mdone', 'over']);
const RATE = 1 / 15;

const validStart = (m: { mode: unknown; map: unknown; diff: unknown }): boolean =>
  (m.mode === 'wave' || m.mode === 'endless') && MAP_IDS.includes(m.map as MapId) && DIFF_IDS.includes(m.diff as DiffId);

export class Session {
  readonly net = new NetClient();
  world: World | null = null;
  lobby: StartInfo = { mode: 'wave', map: 'daybreak', diff: 'normal' };
  /** ห้องกำลังเล่นอยู่ (รู้จากเจ้าของห้อง) */
  hostPlaying = false;

  onLobby: () => void = () => {};
  onStart: (w: World, late: boolean) => void = () => {};
  onNotice: (text: string) => void = () => {};
  onLost: () => void = () => {};

  private acc = 0;
  private quiet = 0;

  constructor() {
    const n = this.net;
    n.onWelcome = (again) => this.welcome(again);
    n.onJoin = (m) => {
      this.onNotice(`${m.name} เข้าห้องแล้ว`);
      if (n.isHost) {
        this.sendLobby();
        if (this.world && !this.world.over) n.sendTo(m.id, { t: 'full', f: this.world.encodeFull() } satisfies Msg);
      }
      this.onLobby();
    };
    n.onLeave = (m) => {
      this.onNotice(`${m.name || 'เพื่อน'} ออกจากห้อง`);
      this.world?.removePlayer(m.id);
      this.onLobby();
    };
    n.onHost = () => {
      this.quiet = 0;
      if (this.world) {
        if (n.isHost) this.world.promote();
        else this.world.demote();
      }
      if (n.isHost) {
        this.hostPlaying = !!this.world && !this.world.over;
        this.onNotice('คุณเป็นเจ้าของห้องแล้ว');
        this.sendLobby();
      }
      this.onLobby();
    };
    n.onText = (from, text) => {
      try {
        this.receive(from, JSON.parse(text) as Msg);
      } catch (e) {
        console.warn('ข้ามข้อความเน็ตที่อ่านไม่ได้', e);
      }
    };
    n.onBinary = (from, buf) => {
      if (from !== n.host) return;
      this.quiet = 0;
      this.world?.applySnapshot(buf);
    };
    n.onLost = () => this.onLost();
  }

  get online(): boolean {
    return this.net.status !== 'off';
  }

  private welcome(again: boolean): void {
    const n = this.net;
    this.quiet = 0;
    if (again && this.world) {
      this.world.rebind(n.id);
      for (const id of [...this.world.players.keys()]) if (!n.members.has(id)) this.world.removePlayer(id);
      // ห้องว่างแล้ว (คนอื่นก็หลุด) เราจึงเล่นต่อเองเป็นเจ้าของห้อง
      if (n.isHost) this.world.promote();
      else this.world.demote();
    }
    this.onLobby();
  }

  /** เจ้าของห้องเปลี่ยนโหมด/ด่าน */
  setLobby(i: Partial<StartInfo>): void {
    Object.assign(this.lobby, i);
    if (this.net.isHost) this.sendLobby();
    this.onLobby();
  }
  private sendLobby(): void {
    this.net.send({ t: 'lobby', ...this.lobby, playing: this.hostPlaying } satisfies Msg);
  }

  /** เริ่มเกม: เล่นเดี่ยว หรือเจ้าของห้องกดเริ่มให้ทุกคน */
  start(name: string): void {
    if (this.online) {
      if (!this.net.isHost) return;
      this.hostPlaying = true;
      this.net.send({ t: 'start', ...this.lobby } satisfies Msg);
      this.sendLobby();
    }
    this.begin(this.lobby, name, null);
  }

  private begin(info: StartInfo, name: string, full: FullState | null): void {
    const id = this.online ? this.net.id : 1;
    const w = new World(info, id, name, !this.online || this.net.isHost);
    w.online = this.online;
    if (full) w.applyFull(full, true);
    this.world = w;
    this.quiet = 0;
    this.acc = RATE;
    this.onStart(w, full !== null);
  }

  private receive(from: number, m: Msg): void {
    const fromHost = from === this.net.host;
    if (m.t === 'lobby') {
      if (!fromHost || !validStart(m)) return;
      this.lobby = { mode: m.mode, map: m.map, diff: m.diff };
      this.hostPlaying = m.playing;
      this.onLobby();
    } else if (m.t === 'start') {
      if (!fromHost || !validStart(m)) return;
      this.lobby = { mode: m.mode, map: m.map, diff: m.diff };
      this.hostPlaying = true;
      this.begin(this.lobby, this.net.name, null);
    } else if (m.t === 'full') {
      if (!fromHost || !validStart(m.f)) return;
      const w = this.world;
      if (w && !w.over && w.map.id === m.f.map && w.mode === m.f.mode) w.applyFull(m.f, false);
      else {
        this.lobby = { mode: m.f.mode, map: m.f.map, diff: m.f.diff };
        this.hostPlaying = true;
        this.begin(this.lobby, this.net.name, m.f);
      }
    } else if (m.t === 's') {
      const w = this.world;
      if (!w) return;
      w.applyPlayer(from, this.net.members.get(from) ?? '', m.p);
      for (const ev of m.e ?? []) {
        if (HOST_EV.has(ev.k) ? !fromHost : ev.k === 'revive' ? ev.by !== from : 'p' in ev && ev.p !== from) continue;
        w.apply(ev);
      }
      if (w.authority) for (const r of m.r ?? []) w.handle(r, from);
    }
  }

  /** เรียกทุกเฟรมหลังจาก world.step */
  tick(dt: number): void {
    const w = this.world;
    if (!w || !this.online) return;
    this.acc += dt;
    this.quiet += dt;
    if (!w.authority && this.quiet > 5 && this.net.status === 'on') {
      // เจ้าของห้องเงียบหายไป ขอย้ายเจ้าของห้อง
      this.quiet = 2;
      this.net.raw('!stale');
    }
    if (this.acc < RATE) return;
    this.acc = Math.min(this.acc - RATE, RATE);
    if (this.net.status !== 'on') return;
    const { ev, rq } = w.flush();
    const m: Msg = { t: 's', p: w.encodePlayer() as number[] };
    if (ev.length) m.e = ev;
    if (rq.length) m.r = rq;
    this.net.send(m);
    if (w.authority) this.net.raw(w.encodeSnapshot());
  }

  /** แท็บถูกพับ: ยกห้องให้เพื่อนที่ยังเปิดจออยู่ */
  yieldHost(): void {
    if (this.net.isHost && this.net.members.size > 1) this.net.raw('!yield');
  }

  endWorld(): void {
    this.world = null;
    if (this.net.isHost) {
      this.hostPlaying = false;
      this.sendLobby();
    }
  }

  leave(): void {
    this.net.close();
    this.world = null;
    this.hostPlaying = false;
  }
}
