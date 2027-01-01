/**
 * ตรรกะห้องออนไลน์ ใช้ร่วมกันทั้ง Vite dev/preview (Node) และ Cloudflare Durable Object
 *
 * ห้องเป็นแค่ "ตัวส่งต่อ" ไม่รู้กติกาเกม และไม่เก็บสถานะนอกจากที่นั่งของแต่ละคน
 * (เก็บติดกับ socket) จึงหลับแล้วตื่นใหม่ได้โดยไม่เสียข้อมูล
 *
 * ข้อความขาเข้า (client → ห้อง)
 *   "!ping" | "!yield" | "!stale"   คำสั่งควบคุม
 *   "@3|..."                        ส่งให้ที่นั่ง 3 คนเดียว
 *   อื่น ๆ                           กระจายให้ทุกคน
 * ข้อความขาออก
 *   "!{json}"                       คำสั่งควบคุม
 *   "2|..."                         ข้อความจากที่นั่ง 2  (binary: ไบต์แรก = ที่นั่ง)
 */

export const MAX_SEATS = 4;
const MAX_TEXT = 48_000;
const MAX_BIN = 16_000;
const MSG_PER_SEC = 90;
const STALE_MS = 4000;

export interface Seat {
  id: number;
  /** ลำดับความอาวุโส — คนที่ seq น้อยสุดเป็นเจ้าของห้อง */
  seq: number;
  name: string;
}

export interface Peer {
  getSeat(): Seat | null;
  setSeat(s: Seat): void;
  send(data: string | ArrayBuffer): void;
  close(code: number, reason: string): void;
}

interface Meter { t: number; n: number; seen: number }

export const cleanName = (raw: string | null): string => {
  const s = (raw ?? '').replace(/[\p{Cc}\p{Cf}<>]/gu, '').trim();
  return [...s].slice(0, 14).join('') || 'ผู้รอดชีวิต';
};
export const validCode = (c: string): boolean => /^[A-HJ-NP-Z]{4}$/.test(c);

export class RoomCore {
  private readonly peers: () => Peer[];
  private readonly meters = new WeakMap<object, Meter>();

  constructor(peers: () => Peer[]) {
    this.peers = peers;
  }

  private seated(): Peer[] {
    return this.peers().filter((p) => p.getSeat() !== null);
  }
  private hostOf(list: Peer[]): Peer | null {
    let best: Peer | null = null;
    for (const p of list) if (!best || p.getSeat()!.seq < best.getSeat()!.seq) best = p;
    return best;
  }
  private control(list: Peer[], msg: object): void {
    const s = '!' + JSON.stringify(msg);
    for (const p of list) this.safeSend(p, s);
  }
  private safeSend(p: Peer, d: string | ArrayBuffer): void {
    try {
      p.send(d);
    } catch {
      /* socket กำลังปิด: เหตุการณ์ close จะจัดการที่นั่งเอง */
    }
  }

  join(self: Peer, name: string, create: boolean): boolean {
    const list = this.seated();
    if (!list.length && !create) {
      self.close(4004, 'no-room');
      return false;
    }
    if (list.length >= MAX_SEATS) {
      self.close(4003, 'full');
      return false;
    }
    const used = new Set(list.map((p) => p.getSeat()!.id));
    let id = 1;
    while (used.has(id)) id++;
    const seq = list.reduce((m, p) => Math.max(m, p.getSeat()!.seq), 0) + 1;
    self.setSeat({ id, seq, name });
    this.control(list, { t: 'join', id, name });
    const all = [...list, self];
    this.control([self], {
      t: 'welcome', id, host: this.hostOf(all)!.getSeat()!.id,
      members: all.map((p) => ({ id: p.getSeat()!.id, name: p.getSeat()!.name })),
    });
    return true;
  }

  message(self: Peer, data: string | ArrayBuffer, now: number): void {
    const seat = self.getSeat();
    if (!seat) return;
    let m = this.meters.get(self);
    if (!m) this.meters.set(self, (m = { t: now, n: 0, seen: now }));
    m.seen = now;
    if (now - m.t > 1000) {
      m.t = now;
      m.n = 0;
    }
    if (++m.n > MSG_PER_SEC) return;

    if (typeof data !== 'string') {
      if (data.byteLength > MAX_BIN) return;
      const out = new Uint8Array(data.byteLength + 1);
      out[0] = seat.id;
      out.set(new Uint8Array(data), 1);
      for (const p of this.seated()) if (p !== self) this.safeSend(p, out.buffer);
      return;
    }
    if (data.length > MAX_TEXT) return;
    if (data[0] === '!') {
      if (data === '!ping') this.safeSend(self, '!{"t":"pong"}');
      else if (data === '!yield') {
        if (this.hostOf(this.seated()) === self) this.rotate();
      } else if (data === '!stale') {
        const host = this.hostOf(this.seated());
        if (!host || host === self) return;
        const hm = this.meters.get(host);
        if (!hm) this.meters.set(host, { t: now, n: 0, seen: now });
        else if (now - hm.seen > STALE_MS) this.rotate();
      }
      return;
    }
    if (data[0] === '@') {
      const bar = data.indexOf('|');
      const to = Number(data.slice(1, bar));
      for (const p of this.seated()) if (p !== self && p.getSeat()!.id === to) this.safeSend(p, `${seat.id}|${data.slice(bar + 1)}`);
      return;
    }
    const msg = `${seat.id}|${data}`;
    for (const p of this.seated()) if (p !== self) this.safeSend(p, msg);
  }

  /** ย้ายเจ้าของห้องไปคนถัดไป */
  private rotate(): void {
    const list = this.seated();
    const host = this.hostOf(list);
    if (!host || list.length < 2) return;
    const seq = list.reduce((m, p) => Math.max(m, p.getSeat()!.seq), 0) + 1;
    host.setSeat({ ...host.getSeat()!, seq });
    this.control(list, { t: 'host', id: this.hostOf(list)!.getSeat()!.id });
  }

  leave(self: Peer): void {
    const seat = self.getSeat();
    if (!seat) return;
    const rest = this.seated().filter((p) => p !== self);
    if (!rest.length) return;
    this.control(rest, { t: 'leave', id: seat.id });
    const host = this.hostOf(rest)!.getSeat()!;
    if (seat.seq < host.seq) this.control(rest, { t: 'host', id: host.id });
  }
}
