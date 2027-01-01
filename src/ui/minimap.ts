import { playerColor } from '../render/view.ts';
import type { World } from '../sim/world.ts';

/** แผนที่ย่อ: ฉากหลังวาดครั้งเดียว จุดเคลื่อนไหววาดใหม่ 12 ครั้ง/วินาที */
const SIZE = 168;
const VIEW = 27;

export class Minimap {
  readonly canvas: HTMLCanvasElement;
  private readonly g: CanvasRenderingContext2D;
  private readonly base: HTMLCanvasElement;
  private readonly w: World;
  private readonly s = 4;
  private acc = 1;
  onPing: (x: number, z: number) => void = () => {};
  private pings: { x: number; z: number; c: string; t: number }[] = [];

  constructor(w: World) {
    this.w = w;
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'minimap';
    this.canvas.width = this.canvas.height = SIZE * 2;
    this.canvas.setAttribute('aria-hidden', 'true');
    this.g = this.canvas.getContext('2d')!;
    // แตะแผนที่ = ปักหมุดบอกเพื่อน (บนมือถือไม่มีปุ่ม T)
    this.canvas.addEventListener('pointerdown', (e) => {
      const r = this.canvas.getBoundingClientRect();
      const at = (v: number, size: number): number => (v / size - 0.5) * 2 * VIEW;
      this.onPing(w.self.x + at(e.clientX - r.left, r.width), w.self.z + at(e.clientY - r.top, r.height));
    });
    const m = w.map;
    const s = this.s;
    this.base = document.createElement('canvas');
    this.base.width = this.base.height = m.half * 2 * s;
    const b = this.base.getContext('2d')!;
    b.fillStyle = 'rgba(70,86,92,.5)';
    b.fillRect(0, 0, this.base.width, this.base.height);
    const r = (x: number, z: number, hw: number, hd: number, c: string): void => {
      b.fillStyle = c;
      b.fillRect((x - hw + m.half) * s, (z - hd + m.half) * s, hw * 2 * s, hd * 2 * s);
    };
    for (const q of m.blocks) r((q.x0 + q.x1) / 2, (q.z0 + q.z1) / 2, (q.x1 - q.x0) / 2, (q.z1 - q.z0) / 2, 'rgba(42,54,60,.9)');
    for (const q of m.buildings) r(q.x, q.z, q.hw, q.hd, '#0c1418');
    for (const q of m.traps) r(q.x, q.z, q.hw, q.hd, 'rgba(90,190,255,.45)');
    r(m.safe.x, m.safe.z, m.safe.hw, m.safe.hd, '#1fae7a');
  }

  ping(x: number, z: number, color: number): void {
    this.pings.push({ x, z, c: `#${color.toString(16).padStart(6, '0')}`, t: 4 });
  }

  draw(dt: number): void {
    this.acc += dt;
    for (const p of this.pings) p.t -= dt;
    this.pings = this.pings.filter((p) => p.t > 0);
    if (this.acc < 1 / 12) return;
    this.acc = 0;
    const { g, w } = this;
    const me = w.self;
    const C = SIZE;
    const k = C / VIEW;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, C * 2, C * 2);
    g.save();
    g.beginPath();
    g.roundRect(0, 0, C * 2, C * 2, 10);
    g.clip();
    g.fillStyle = 'rgba(8,13,16,.82)';
    g.fillRect(0, 0, C * 2, C * 2);
    g.translate(C, C);
    g.scale(k, k);
    g.translate(-me.x, -me.z);
    const H = w.map.half;
    g.drawImage(this.base, -H, -H, H * 2, H * 2);
    // วงเรดาร์
    g.strokeStyle = 'rgba(170,200,205,.2)';
    g.lineWidth = 0.25;
    for (const r of [0.33, 0.66, 1]) {
      g.beginPath();
      g.arc(me.x, me.z, VIEW * r, 0, 7);
      g.stroke();
    }
    g.beginPath();
    g.moveTo(me.x - VIEW, me.z);
    g.lineTo(me.x + VIEW, me.z);
    g.moveTo(me.x, me.z - VIEW);
    g.lineTo(me.x, me.z + VIEW);
    g.stroke();
    const dot = (x: number, z: number, r: number, c: string): void => {
      g.fillStyle = c;
      g.beginPath();
      g.arc(x, z, r, 0, 7);
      g.fill();
    };
    w.map.props.forEach((p, i) => {
      if (!w.props[i]!.alive) return;
      if (p.kind === 'vending') dot(p.x, p.z, 0.8, '#58d0ff');
      else if (p.kind === 'panel') dot(p.x, p.z, 0.8, '#ffd21f');
    });
    for (const q of w.pickups.values()) dot(q.x, q.z, q.kind === 'supply' ? 1.7 : 0.8, q.kind === 'supply' ? '#ff8a3a' : '#9affc8');
    for (const z of w.zombies) {
      if (!z.active || z.ghost > 0) continue;
      dot(z.x, z.z, z.def.boss ? 2.2 : z.elite ? 1.4 : z.kind === 'golden' ? 1.6 : 0.8, z.kind === 'golden' ? '#ffd21f' : z.elite ? '#ff9a2a' : '#ff3a2c');
    }
    for (const t of w.turrets.values()) dot(t.x, t.z, 0.9, '#8fd4ff');
    const clampTo = (x: number, z: number): [number, number] => [Math.max(me.x - VIEW + 2, Math.min(me.x + VIEW - 2, x)), Math.max(me.z - VIEW + 2, Math.min(me.z + VIEW - 2, z))];
    const sq = (x: number, z: number, c: string): void => {
      const [px, pz] = clampTo(x, z);
      g.fillStyle = c;
      g.save();
      g.translate(px, pz);
      g.rotate(Math.PI / 4);
      g.fillRect(-1.2, -1.2, 2.4, 2.4);
      g.restore();
    };
    if (w.mission && w.mission.kind !== 'hunt') for (const p of w.mission.pts) if (p.s === 0) sq(p.x, p.z, '#ffd21f');
    const sf = clampTo(w.map.safe.x, w.map.safe.z);
    dot(sf[0], sf[1], 1.5, '#3ddc7a');
    for (const q of this.pings) {
      g.strokeStyle = q.c;
      g.lineWidth = 0.6;
      g.beginPath();
      g.arc(q.x, q.z, 1 + ((q.t * 2) % 1) * 3, 0, 7);
      g.stroke();
    }
    for (const p of w.players.values()) {
      const c = `#${playerColor(p.id).toString(16).padStart(6, '0')}`;
      g.save();
      // เพื่อนที่อยู่นอกกรอบเกาะขอบแผนที่
      const L = VIEW - 2;
      g.translate(Math.max(me.x - L, Math.min(me.x + L, p.x)), Math.max(me.z - L, Math.min(me.z + L, p.z)));
      g.rotate(-p.aim);
      g.fillStyle = p.state === 'up' ? c : '#ff4a3a';
      g.strokeStyle = '#0b161c';
      g.lineWidth = 0.35;
      g.beginPath();
      g.moveTo(0, 2);
      g.lineTo(1.3, -1.2);
      g.lineTo(0, -0.5);
      g.lineTo(-1.3, -1.2);
      g.closePath();
      g.fill();
      g.stroke();
      g.restore();
    }
    g.restore();
  }
}
