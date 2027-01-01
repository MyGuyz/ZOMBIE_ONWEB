import { RoomCore, cleanName, validCode, type Peer, type Seat } from './room.ts';

/**
 * Cloudflare Worker: เสิร์ฟไฟล์เกม + ห้องออนไลน์ (Durable Object หนึ่งตัวต่อหนึ่งห้อง)
 * ประกาศ type เท่าที่ใช้ จะได้ไม่ต้องลง @cloudflare/workers-types ที่ชนกับ DOM types ของเกม
 */
interface CfSocket extends WebSocket {
  serializeAttachment(v: unknown): void;
  deserializeAttachment(): unknown;
}
interface DoState {
  acceptWebSocket(ws: CfSocket): void;
  getWebSockets(): CfSocket[];
}
interface Env {
  ASSETS: { fetch(req: Request): Promise<Response> };
  ROOMS: { idFromName(n: string): unknown; get(id: unknown): { fetch(req: Request): Promise<Response> } };
}
declare const WebSocketPair: new () => { 0: CfSocket; 1: CfSocket };

class CfPeer implements Peer {
  readonly ws: CfSocket;
  constructor(ws: CfSocket) {
    this.ws = ws;
  }
  getSeat(): Seat | null {
    return (this.ws.deserializeAttachment() as Seat | null) ?? null;
  }
  setSeat(s: Seat): void {
    this.ws.serializeAttachment(s);
  }
  send(d: string | ArrayBuffer): void {
    this.ws.send(d);
  }
  close(code: number, reason: string): void {
    this.ws.close(code, reason);
  }
}

export class RoomObject {
  private readonly ctx: DoState;
  private readonly core: RoomCore;
  /** ให้ socket เดิมได้ Peer ตัวเดิมเสมอ (ใช้เทียบตัวตนใน RoomCore) */
  private readonly wrap = new WeakMap<CfSocket, CfPeer>();
  private readonly gone = new WeakSet<CfSocket>();

  constructor(ctx: DoState) {
    this.ctx = ctx;
    this.core = new RoomCore(() => this.ctx.getWebSockets().filter((w) => !this.gone.has(w)).map((w) => this.peer(w)));
  }

  private peer(ws: CfSocket): CfPeer {
    let p = this.wrap.get(ws);
    if (!p) this.wrap.set(ws, (p = new CfPeer(ws)));
    return p;
  }

  fetch(req: Request): Response {
    const url = new URL(req.url);
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    this.core.join(this.peer(pair[1]), cleanName(url.searchParams.get('name')), url.searchParams.get('new') === '1');
    return new Response(null, { status: 101, webSocket: pair[0] } as ResponseInit);
  }

  webSocketMessage(ws: CfSocket, data: string | ArrayBuffer): void {
    this.core.message(this.peer(ws), data, Date.now());
  }
  webSocketClose(ws: CfSocket, code: number): void {
    this.drop(ws);
    try {
      ws.close(code === 1005 || code === 1006 ? 1000 : code, 'bye');
    } catch {
      /* ปิดไปแล้ว */
    }
  }
  webSocketError(ws: CfSocket): void {
    this.drop(ws);
  }
  private drop(ws: CfSocket): void {
    if (this.gone.has(ws)) return;
    this.gone.add(ws);
    this.core.leave(this.peer(ws));
  }
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname.startsWith('/ws/')) {
      const code = url.pathname.slice(4);
      if (!validCode(code)) return new Response('bad room code', { status: 400 });
      if (req.headers.get('Upgrade') !== 'websocket') return new Response('expected websocket', { status: 426 });
      return env.ROOMS.get(env.ROOMS.idFromName(code)).fetch(req);
    }
    return env.ASSETS.fetch(req);
  },
};
