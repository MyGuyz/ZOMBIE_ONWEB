import type { AudioEngine } from './engine.ts';

/**
 * เพลงประกอบสดแนว "หมอลำแอ็กชัน": พิณ ฉิ่ง กลอง เบส เรียงโน้ตด้วยโค้ด
 * ความหนาของวงเพิ่มตามความตึงเครียดในเกม (0 = เงียบ ๆ, 3 = บอส)
 */
/** ไมเนอร์เพนทาโทนิก (ลายใหญ่) */
const SCALE = [0, 3, 5, 7, 10, 12, 15, 17, 19];
const RIFFS = [
  [0, -1, 2, 3, 4, -1, 3, 2, 3, -1, 2, 0, 1, 0, -1, -1],
  [5, -1, 4, 3, 4, -1, 3, -1, 2, 3, 2, 1, 0, -1, 1, 2],
  [3, 3, -1, 4, 5, -1, 4, 3, 2, -1, 3, 2, 1, -1, 0, -1],
  [5, 6, 5, 4, 3, -1, 4, -1, 5, 4, 3, 2, 3, -1, -1, -1],
];
const BASS = [[0, 0, 0, 3], [0, 0, -2, 0], [0, 3, 5, 3], [0, 0, 7, 5]];
const semi = (n: number): number => Math.pow(2, n / 12);

export class Music {
  private readonly a: AudioEngine;
  private next = 0;
  private step = 0;
  private level = 0;
  target = 0;
  on = false;

  constructor(a: AudioEngine) {
    this.a = a;
  }

  /** เรียกถี่ ๆ; จองโน้ตล่วงหน้า 0.18 วินาที */
  tick(): void {
    const ctx = this.a.ctx;
    if (!ctx || !this.on || ctx.state !== 'running') return;
    if (this.next < ctx.currentTime - 0.3) this.next = ctx.currentTime + 0.05;
    while (this.next < ctx.currentTime + 0.18) {
      this.play(this.step, this.next);
      const bpm = 112 + this.level * 9;
      this.next += 60 / bpm / 4;
      this.step = (this.step + 1) % 256;
      if (this.step % 16 === 0) this.level = this.target;
    }
  }

  private play(step: number, at: number): void {
    const s = step % 16;
    const bar = Math.floor(step / 16);
    const L = this.level;
    const hit = (n: string, vol: number, rate = 1, echo = 0): void => this.a.play(n, { vol, rate, at, jitter: 0, bus: 'music', echo });
    const riff = RIFFS[(bar >> 1) % RIFFS.length]!;
    const deg = riff[s]!;
    // ท่อนพัก: ดีดโน้ตห่าง ๆ
    if (deg >= 0 && (L > 0 || (s % 4 === 0 && bar % 2 === 0))) {
      hit('m_pluck', L === 0 ? 0.3 : 0.42, semi(SCALE[deg]!), 0.18);
      if (L >= 2 && s % 4 === 2) hit('m_pluck', 0.16, semi(SCALE[deg]! + 12));
    }
    const b = BASS[(bar >> 1) % BASS.length]![s >> 2]!;
    if (L === 0) {
      if (s === 0 && bar % 2 === 0) hit('m_bass', 0.35, semi(b));
      if (s === 8) hit('m_ching', 0.07);
      return;
    }
    if (s % 4 === 0 || (L >= 2 && s % 4 === 3) || (L >= 3 && s % 2 === 0)) hit('m_bass', 0.6, semi(b) * (L >= 3 && s % 4 === 2 ? 2 : 1));
    if (s === 0 || s === 8 || (L >= 2 && (s === 6 || s === 11)) || (L >= 3 && s % 4 === 0)) hit('m_kick', 0.75);
    if (L >= 2 ? s === 4 || s === 12 : s === 12) hit('m_snare', 0.5);
    if (L >= 2 || s % 2 === 0) hit('m_hat', s % 4 === 2 ? 0.34 : 0.17);
    if (s % 8 === 4) hit('m_ching', 0.13);
    if (L >= 3 && bar % 4 === 3 && s > 11) hit('m_snare', 0.3 + (s - 11) * 0.08, 1.1);
  }
}
