import type { IncomingMessage, Server as HttpServer } from 'node:http';
import type { Duplex } from 'node:stream';
import type { Plugin } from 'vite';
import { WebSocketServer, type WebSocket } from 'ws';
import { RoomCore, cleanName, validCode, type Peer, type Seat } from './room.ts';

/** เซิร์ฟเวอร์ห้องสำหรับ `npm run dev` และ `npm run preview` (ไม่ต้องรันอะไรเพิ่ม) */
class NodePeer implements Peer {
  seat: Seat | null = null;
  private readonly ws: WebSocket;
  constructor(ws: WebSocket) {
    this.ws = ws;
  }
  getSeat(): Seat | null {
    return this.seat;
  }
  setSeat(s: Seat): void {
    this.seat = s;
  }
  send(d: string | ArrayBuffer): void {
    if (this.ws.readyState === this.ws.OPEN) this.ws.send(d);
  }
  close(code: number, reason: string): void {
    this.ws.close(code, reason);
  }
}

export function attachRelay(http: Pick<HttpServer, 'on'>): void {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 64_000 });
  const rooms = new Map<string, { peers: Set<NodePeer>; core: RoomCore }>();

  http.on('upgrade', (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    const url = new URL(req.url ?? '/', 'http://local');
    const m = url.pathname.match(/\/ws\/([A-Z]{4})$/);
    if (!m) return; // ปล่อยให้ HMR ของ Vite จัดการ
    const code = m[1]!;
    if (!validCode(code)) {
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      let room = rooms.get(code);
      if (!room) {
        const peers = new Set<NodePeer>();
        room = { peers, core: new RoomCore(() => [...peers]) };
        rooms.set(code, room);
      }
      const r = room;
      const peer = new NodePeer(ws);
      ws.binaryType = 'arraybuffer';
      const ok = r.core.join(peer, cleanName(url.searchParams.get('name')), url.searchParams.get('new') === '1');
      if (!ok) {
        if (!r.peers.size) rooms.delete(code);
        return;
      }
      r.peers.add(peer);
      ws.on('message', (data, isBinary) => {
        r.core.message(peer, isBinary ? (data as ArrayBuffer) : Buffer.from(data as ArrayBuffer).toString('utf8'), Date.now());
      });
      ws.on('error', () => ws.terminate());
      ws.on('close', () => {
        r.peers.delete(peer);
        r.core.leave(peer);
        if (!r.peers.size) rooms.delete(code);
      });
    });
  });
}

export function relayPlugin(): Plugin {
  return {
    name: 'soi-zombie-relay',
    configureServer(s) {
      if (s.httpServer) attachRelay(s.httpServer as HttpServer);
    },
    configurePreviewServer(s) {
      attachRelay(s.httpServer as HttpServer);
    },
  };
}
