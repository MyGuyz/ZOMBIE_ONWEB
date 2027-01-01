import { WEAPONS } from '../config/weapons.ts';
import type { Input } from '../input/input.ts';
import type { Stage } from '../render/stage.ts';
import { playerColor } from '../render/view.ts';
import { ELITE_NAMES } from '../config/extras.ts';
import type { Fx, Zombie } from '../sim/types.ts';
import type { World } from '../sim/world.ts';

/** ชั้นวาด 2D ทับฉาก: ตัวเลขดาเมจ ชื่อเพื่อน ลูกศรชี้ของนอกจอ เป้าเล็ง */
interface Num { x: number; y: number; z: number; t: number; v: number; crit: boolean; ox: number; slot: number }

export class Overlay {
  private readonly cv: HTMLCanvasElement;
  private readonly g: CanvasRenderingContext2D;
  private nums: Num[] = [];
  private hitT = 0;
  private killT = 0;
  private dpr = 1;

  constructor(cv: HTMLCanvasElement) {
    this.cv = cv;
    this.g = cv.getContext('2d')!;
    this.resize();
  }
  resize(): void {
    this.dpr = Math.min(2, devicePixelRatio || 1);
    this.cv.width = innerWidth * this.dpr;
    this.cv.height = innerHeight * this.dpr;
  }
  clear(): void {
    this.g.setTransform(1, 0, 0, 1, 0, 0);
    this.g.clearRect(0, 0, this.cv.width, this.cv.height);
    this.nums = [];
  }

  fx(f: Fx, w: World): void {
    if (f.k === 'zombieHit') {
      this.hitT = 0.12;
      // รวมดาเมจตัวเดิมที่โดนติด ๆ กัน ตัวเลขจะได้ไม่ท่วมจอ
      const same = this.nums.find((n) => n.slot === f.slot && n.t < 0.14);
      if (same) {
        same.v += f.dmg;
        same.crit ||= f.crit;
        return;
      }
      if (this.nums.length > 45) this.nums.shift();
      this.nums.push({ x: f.x, y: 1.9 * (w.zombies[f.slot]?.def.scale ?? 1), z: f.z, t: 0, v: f.dmg, crit: f.crit, ox: (Math.random() - 0.5) * 26, slot: f.slot });
    } else if (f.k === 'kill' && (f.by === w.me || f.by === -1)) this.killT = 0.22;
  }

  draw(w: World, stage: Stage, input: Input, dt: number, active: boolean): void {
    const g = this.g;
    const W = innerWidth;
    const H = innerHeight;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    g.textAlign = 'center';
    g.lineJoin = 'round';

    for (const q of w.players.values()) {
      if (q.id === w.me) continue;
      const s = stage.project(q.x, 2.35, q.z);
      const c = `#${playerColor(q.id).toString(16).padStart(6, '0')}`;
      if (s.x > 0 && s.x < W && s.y > 0 && s.y < H) {
        g.font = '700 14px K2D';
        g.lineWidth = 4;
        g.strokeStyle = 'rgba(8,18,24,.8)';
        g.strokeText(q.name, s.x, s.y);
        g.fillStyle = q.state === 'up' ? c : '#ff5a4a';
        g.fillText(q.name, s.x, s.y);
        if (q.state === 'down') this.cross(s.x, s.y - 26, w.time);
      } else this.arrow(s.x, s.y, s.behind, q.state === 'up' ? c : '#ff4a3a', q.name);
    }
    const ms = w.mission;
    if (ms) {
      if (ms.kind === 'hunt') {
        const z = w.zombies[ms.slot];
        if (z?.active && z.gen === ms.gen) this.target(stage, z.x, z.z, '#ffb02a', 'หัวโจก');
      } else if (w.self.carry) this.target(stage, w.map.safe.x, w.map.safe.z, '#3ddc7a', 'ส่งลังที่นี่');
      else for (const p of ms.pts) if (p.s === 0) this.target(stage, p.x, p.z, '#ffd21f', ms.kind === 'hold' ? 'ยึดจุดนี้' : ms.kind === 'gens' ? 'เครื่องปั่นไฟ' : 'ลังเสบียง');
    }
    for (const z of w.zombies) if (z.active && z.elite && z.ghost <= 0 && z.state !== 0) this.eliteBar(stage, z);
    for (const k of w.pickups.values()) if (k.kind === 'supply') this.target(stage, k.x, k.z, '#ff9a4a', 'เสบียง');
    let left = 0;
    for (const z of w.zombies) if (z.active) left++;
    for (const z of w.zombies) {
      if (!z.active || z.ghost > 0) continue;
      if (z.def.boss) this.target(stage, z.x, z.z, '#ff4a3a', z.def.name);
      else if (z.kind === 'golden') this.target(stage, z.x, z.z, '#ffd21f', 'ทอง');
      else if (left <= 4 && w.phase.left <= 0 && w.mode === 'wave' && w.phase.name === 'fight') this.target(stage, z.x, z.z, '#ff7a6a', '');
    }
    if (w.phase.name === 'prep' && !w.hero.canShop) this.target(stage, w.map.safe.x, w.map.safe.z, '#3fe0a6', 'ร้านค้า');

    this.nums = this.nums.filter((n) => {
      n.t += dt;
      const life = n.crit ? 0.95 : 0.7;
      if (n.t > life) return false;
      const s = stage.project(n.x, n.y, n.z);
      const k = n.t / life;
      const pop = Math.min(1, n.t * 14);
      const size = (n.crit ? 27 : 17) * (1.5 - pop * 0.5) + Math.min(9, n.v / 45);
      g.globalAlpha = 1 - k * k;
      g.font = `800 ${size.toFixed(0)}px K2D`;
      g.lineWidth = n.crit ? 5 : 3.5;
      g.strokeStyle = 'rgba(20,8,6,.85)';
      const y = s.y - 34 * (1 - (1 - k) * (1 - k));
      const txt = `-${Math.round(n.v)}`;
      g.strokeText(txt, s.x + n.ox, y);
      g.fillStyle = n.crit ? '#ffc21f' : '#ff4a3c';
      g.fillText(txt, s.x + n.ox, y);
      return true;
    });
    g.globalAlpha = 1;

    this.hitT -= dt;
    this.killT -= dt;
    if (active && !input.isTouch && w.self.state === 'up') this.crosshair(w, stage, input.mouse.x, input.mouse.y);
    else if (active && input.isTouch && w.hero.reloadT > 0) {
      const s = stage.project(w.self.x, 2.5, w.self.z);
      this.ring(s.x, s.y, 13, 1 - w.hero.reloadT / w.hero.reloadDur);
    }
  }

  private ring(x: number, y: number, r: number, k: number): void {
    const g = this.g;
    g.lineWidth = 4;
    g.strokeStyle = 'rgba(8,18,24,.6)';
    g.beginPath();
    g.arc(x, y, r, 0, 7);
    g.stroke();
    g.strokeStyle = '#ffd21f';
    g.beginPath();
    g.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + k * Math.PI * 2);
    g.stroke();
  }

  private crosshair(w: World, stage: Stage, x: number, y: number): void {
    const g = this.g;
    const h = w.hero;
    const me = stage.project(w.self.x, 1.2, w.self.z);
    const dist = Math.hypot(x - me.x, y - me.y);
    const gap = h.slot === 'melee' ? 7 : 5 + Math.max(3, dist * h.spreadNow * 0.8 * (WEAPONS[h.gun.id].pellets > 1 ? 0.7 : 1));
    const kill = this.killT > 0;
    const draw = (c: string, lw: number): void => {
      g.strokeStyle = c;
      g.lineWidth = lw;
      g.beginPath();
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        g.moveTo(x + dx * gap, y + dy * gap);
        g.lineTo(x + dx * (gap + 8), y + dy * (gap + 8));
      }
      g.moveTo(x - 1, y);
      g.lineTo(x + 1, y);
      if (this.hitT > 0 || kill) {
        const a = gap + (kill ? 4 : 1);
        for (const [dx, dy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]] as const) {
          g.moveTo(x + dx * a * 0.7, y + dy * a * 0.7);
          g.lineTo(x + dx * (a * 0.7 + 7), y + dy * (a * 0.7 + 7));
        }
      }
      g.stroke();
    };
    g.lineCap = 'round';
    draw('rgba(8,18,24,.75)', 5);
    draw(kill ? '#ff4a3a' : '#ffffff', 2);
    if (h.reloadT > 0) this.ring(x, y, gap + 15, 1 - h.reloadT / h.reloadDur);
  }

  /** ชื่อและหลอดเลือดลอยเหนือหัวโจก */
  private eliteBar(stage: Stage, z: Zombie): void {
    const s = stage.project(z.x, 2.25 * z.def.scale, z.z);
    if (s.behind || s.x < -40 || s.x > innerWidth + 40 || s.y < -20 || s.y > innerHeight) return;
    const g = this.g;
    g.font = '700 13px K2D';
    g.lineWidth = 4;
    g.strokeStyle = 'rgba(8,12,14,.85)';
    const c = ['', '#a8ccff', '#ff6a5c', '#ffa03a'][z.elite]!;
    g.strokeText(ELITE_NAMES[z.elite]!, s.x, s.y - 5);
    g.fillStyle = c;
    g.fillText(ELITE_NAMES[z.elite]!, s.x, s.y - 5);
    g.fillStyle = 'rgba(8,12,14,.8)';
    g.fillRect(s.x - 25, s.y, 50, 5);
    g.fillStyle = c;
    g.fillRect(s.x - 24, s.y + 1, 48 * Math.max(0, Math.min(1, z.hp / z.maxHp)), 3);
  }

  private cross(x: number, y: number, t: number): void {
    const g = this.g;
    const s = 1 + Math.sin(t * 7) * 0.12;
    g.fillStyle = '#ff3a2e';
    g.fillRect(x - 3.5 * s, y - 10 * s, 7 * s, 20 * s);
    g.fillRect(x - 10 * s, y - 3.5 * s, 20 * s, 7 * s);
  }
  private target(stage: Stage, x: number, z: number, c: string, label: string): void {
    const s = stage.project(x, 1, z);
    if (s.x > 30 && s.x < innerWidth - 30 && s.y > 30 && s.y < innerHeight - 30 && !s.behind) return;
    this.arrow(s.x, s.y, s.behind, c, label);
  }
  /** ลูกศรเกาะขอบวงรีรอบจอ ไม่ทับ HUD มุมจอ */
  private arrow(x: number, y: number, behind: boolean, c: string, label: string): void {
    const g = this.g;
    const cx = innerWidth / 2;
    const cy = innerHeight / 2;
    let a = Math.atan2(y - cy, x - cx);
    if (behind) a += Math.PI;
    let px = cx + Math.cos(a) * Math.min(innerWidth * 0.39, innerWidth / 2 - 50);
    let py = cy + Math.sin(a) * innerHeight * 0.34;
    // หลบการ์ดอาวุธมุมขวาล่าง และแผงภารกิจมุมซ้ายบน
    if (innerWidth > 900) {
      if (px > innerWidth - 350 && py > innerHeight - 250) py = innerHeight - 250;
      if (px < 330 && py < 290) py = 290;
      if (px > innerWidth - 300 && py < 260) py = 260;
      px = Math.min(px, innerWidth - 60);
    } else if (innerHeight > innerWidth) py = Math.min(py, innerHeight - 330); // มือถือแนวตั้ง: ปุ่มอยู่ล่าง
    g.save();
    g.translate(px, py);
    g.rotate(a);
    g.fillStyle = c;
    g.strokeStyle = 'rgba(8,18,24,.8)';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(15, 0);
    g.lineTo(-7, 10);
    g.lineTo(-2, 0);
    g.lineTo(-7, -10);
    g.closePath();
    g.stroke();
    g.fill();
    g.restore();
    if (!label) return;
    g.font = '700 13px K2D';
    g.lineWidth = 4;
    g.strokeStyle = 'rgba(8,18,24,.8)';
    g.strokeText(label, px, py + 27);
    g.fillStyle = c;
    g.fillText(label, px, py + 27);
  }
}
