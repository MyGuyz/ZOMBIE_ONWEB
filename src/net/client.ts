/** ตัวเชื่อมต่อห้องออนไลน์ระดับ socket: ต่อ, แยกข้อความควบคุม, ต่อใหม่เมื่อหลุด */

export interface Member { id: number; name: string }
type Ctl =
  | { t: 'welcome'; id: number; host: number; members: Member[] }
  | { t: 'join'; id: number; name: string }
  | { t: 'leave'; id: number }
  | { t: 'host'; id: number }
  | { t: 'pong' };

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
export const randomCode = (): string => Array.from({ length: 4 }, () => ALPHABET[Math.floor(Math.random() * ALPHABET.length)]).join('');
export const normalizeCode = (s: string): string => s.toUpperCase().replace(/[^A-HJ-NP-Z]/g, '').slice(0, 4);

/** รุ่นไฟล์นิ่งที่ไม่มีเซิร์ฟเวอร์ห้อง (npm run build:solo) */
export const ONLINE = import.meta.env?.VITE_SOLO !== '1';

export const ERR: Record<string, string> = {
  'no-room': 'ไม่พบห้องนี้ ตรวจรหัสอีกครั้ง หรือให้เพื่อนสร้างห้องใหม่',
  full: 'ห้องเต็มแล้ว (สูงสุด 4 คน)',
  net: 'ต่อเซิร์ฟเวอร์ห้องไม่ได้ ตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง',
};

function wsBase(): string {
  const env = import.meta.env?.VITE_RELAY_URL as string | undefined;
  if (env) return env.replace(/^http/, 'ws').replace(/\/$/, '');
  const dir = location.pathname.replace(/[^/]*$/, '');
  return `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}${dir}`.replace(/\/$/, '');
}

export class NetClient {
  id = 0;
  host = 0;
  code = '';
  name = '';
  readonly members = new Map<number, string>();
  status: 'off' | 'on' | 'retry' = 'off';
  rtt = 0;

  onWelcome: (again: boolean) => void = () => {};
  onJoin: (m: Member) => void = () => {};
  onLeave: (m: Member) => void = () => {};
  onHost: () => void = () => {};
  onText: (from: number, text: string) => void = () => {};
  onBinary: (from: number, buf: ArrayBuffer) => void = () => {};
  onStatus: () => void = () => {};
  /** หลุดถาวร */
  onLost: () => void = () => {};

  private ws: WebSocket | null = null;
  private timer = 0;
  private pingAt = 0;
  private closed = false;

  get isHost(): boolean {
    return this.id !== 0 && this.id === this.host;
  }

  connect(code: string, name: string, create: boolean): Promise<void> {
    this.code = code;
    this.name = name;
    this.closed = false;
    return this.open(create, false);
  }

  private open(create: boolean, again: boolean): Promise<void> {
    return new Promise((resolve, reject) => {
      let settled = false;
      let ws: WebSocket;
      try {
        ws = new WebSocket(`${wsBase()}/ws/${this.code}?name=${encodeURIComponent(this.name)}${create ? '&new=1' : ''}`);
      } catch {
        reject(new Error('net'));
        return;
      }
      ws.binaryType = 'arraybuffer';
      this.ws = ws;
      const guard = setTimeout(() => {
        if (!settled) ws.close();
      }, 8000);
      ws.onmessage = (e: MessageEvent<string | ArrayBuffer>) => {
        if (typeof e.data !== 'string') {
          const from = new Uint8Array(e.data, 0, 1)[0]!;
          this.onBinary(from, e.data.slice(1));
          return;
        }
        if (e.data[0] === '!') {
          const c = JSON.parse(e.data.slice(1)) as Ctl;
          if (c.t === 'welcome') {
            settled = true;
            clearTimeout(guard);
            this.id = c.id;
            this.host = c.host;
            this.members.clear();
            for (const m of c.members) this.members.set(m.id, m.name);
            this.status = 'on';
            this.startPing();
            resolve();
            this.onWelcome(again);
            this.onStatus();
          } else this.control(c);
          return;
        }
        const bar = e.data.indexOf('|');
        this.onText(Number(e.data.slice(0, bar)), e.data.slice(bar + 1));
      };
      ws.onclose = (e) => {
        clearTimeout(guard);
        if (this.ws !== ws) return;
        clearInterval(this.timer);
        if (!settled) {
          settled = true;
          reject(new Error(e.reason in ERR ? e.reason : 'net'));
          return;
        }
        if (!this.closed) void this.retry();
      };
    });
  }

  private control(c: Ctl): void {
    if (c.t === 'join') {
      this.members.set(c.id, c.name);
      this.onJoin({ id: c.id, name: c.name });
    } else if (c.t === 'leave') {
      const name = this.members.get(c.id) ?? '';
      this.members.delete(c.id);
      this.onLeave({ id: c.id, name });
    } else if (c.t === 'host') {
      this.host = c.id;
      this.onHost();
    } else if (c.t === 'pong') this.rtt = Math.round(performance.now() - this.pingAt);
  }

  private startPing(): void {
    clearInterval(this.timer);
    const ping = (): void => {
      this.pingAt = performance.now();
      this.raw('!ping');
    };
    ping();
    this.timer = setInterval(ping, 10_000) as unknown as number;
  }

  private async retry(): Promise<void> {
    this.status = 'retry';
    this.onStatus();
    for (let i = 0; i < 8 && !this.closed; i++) {
      await new Promise((r) => setTimeout(r, 600 + i * 700));
      if (this.closed) return;
      try {
        await this.open(true, true);
        return;
      } catch (e) {
        if ((e as Error).message === 'full') break;
      }
    }
    if (this.closed) return;
    this.status = 'off';
    this.onStatus();
    this.onLost();
  }

  raw(d: string | ArrayBuffer): void {
    if (this.ws && this.ws.readyState === 1) this.ws.send(d);
  }
  send(o: object): void {
    this.raw(JSON.stringify(o));
  }
  sendTo(id: number, o: object): void {
    this.raw(`@${id}|${JSON.stringify(o)}`);
  }

  close(): void {
    this.closed = true;
    clearInterval(this.timer);
    this.status = 'off';
    const ws = this.ws;
    this.ws = null;
    ws?.close(1000);
    this.members.clear();
    this.id = this.host = 0;
  }
}
