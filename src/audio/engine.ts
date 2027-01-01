import { clamp } from '../core/math.ts';
import { assets } from '../render/assets.ts';
import { SOUND_NAMES, SR, impulse, noiseLoop, synth } from './synth.ts';

/** ตัวเล่นเสียง: ไฟล์จริงถ้ามี ไม่งั้นเสียงสังเคราะห์; จัดตำแหน่งซ้ายขวา จำกัดจำนวนเสียงพร้อมกัน */

export interface PlayOpts { x?: number; z?: number; vol?: number; rate?: number; jitter?: number; echo?: number; gap?: number; bus?: 'sfx' | 'music'; at?: number }

const MAX_VOICES = 44;
const RANGE = 30;

export class AudioEngine {
  ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfx!: GainNode;
  music!: GainNode;
  private amb!: GainNode;
  private echo!: GainNode;
  private readonly buffers = new Map<string, AudioBuffer>();
  private readonly last = new Map<string, number>();
  private voices = 0;
  private ambNodes: AudioNode[] = [];
  listener = { x: 0, z: 0 };
  private vol = { master: 0.8, music: 0.5 };

  /** ต้องเรียกจากการแตะ/คลิกครั้งแรก (กฎของเบราว์เซอร์) */
  unlock(): void {
    if (this.ctx) {
      // iOS ใช้สถานะ 'interrupted' ตอนมีสายเข้าหรือสลับแอป จึงเช็กแค่ว่ายังไม่วิ่ง
      if (this.ctx.state !== 'running') void this.ctx.resume().catch(() => {});
      return;
    }
    // iPhone ที่ปิดเสียงด้วยสวิตช์ข้างเครื่องจะตัด Web Audio ทิ้ง ต้องประกาศว่าเป็นสื่อ
    const ses = (navigator as { audioSession?: { type: string } }).audioSession;
    if (ses) ses.type = 'playback';
    let ctx: AudioContext;
    try {
      ctx = new AudioContext({ latencyHint: 'interactive' });
    } catch {
      return; // เครื่องไม่มีระบบเสียง: เล่นแบบเงียบ
    }
    this.ctx = ctx;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -15;
    comp.ratio.value = 7;
    comp.attack.value = 0.002;
    comp.release.value = 0.16;
    this.master = ctx.createGain();
    this.sfx = ctx.createGain();
    this.music = ctx.createGain();
    this.amb = ctx.createGain();
    this.echo = ctx.createGain();
    try {
      // ConvolverNode รับเฉพาะ buffer ที่ sample rate เท่ากับเครื่อง (มือถือ/คอมส่วนใหญ่ 48000 ไม่ใช่ 44100)
      const conv = ctx.createConvolver();
      const [l, r] = impulse(1.5, ctx.sampleRate);
      const ir = ctx.createBuffer(2, l.length, ctx.sampleRate);
      ir.copyToChannel(l, 0);
      ir.copyToChannel(r, 1);
      conv.buffer = ir;
      this.echo.connect(conv).connect(this.sfx);
    } catch (e) {
      console.warn('ใช้เสียงก้องไม่ได้ เล่นเสียงแบบไม่ก้องแทน', e);
    }
    this.sfx.connect(this.master);
    this.music.connect(this.master);
    this.amb.connect(this.master);
    this.master.connect(comp).connect(ctx.destination);
    this.setVolume(this.vol.master, this.vol.music);
    void ctx.resume().catch(() => {});
    this.warmUp();
    if (this.ambKind) this.ambience(this.ambKind);
  }

  setVolume(master: number, music: number): void {
    this.vol = { master, music };
    if (!this.ctx) return;
    this.master.gain.value = master * master * 1.1;
    this.music.gain.value = music * music * 0.9;
    this.amb.gain.value = 0.5;
    this.sfx.gain.value = 0.9;
  }

  /** ทยอยสังเคราะห์ทีละเสียง ไม่ให้หน้าเว็บกระตุก */
  private warmUp(): void {
    const order = ['ui', ...SOUND_NAMES];
    const next = (): void => {
      const n = order.shift();
      if (!n) return;
      this.buffer(n);
      setTimeout(next, 4);
    };
    next();
    for (const [name, url] of assets.audioUrls) {
      fetch(url)
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
        .then((b) => this.ctx!.decodeAudioData(b))
        .then((b) => this.buffers.set(name, b))
        .catch((e: unknown) => console.warn(`โหลดเสียง ${name} ไม่สำเร็จ ใช้เสียงสังเคราะห์แทน`, e));
    }
  }

  buffer(name: string): AudioBuffer | null {
    const have = this.buffers.get(name);
    if (have || !this.ctx) return have ?? null;
    const d = synth(name);
    if (!d) return null;
    const b = this.ctx.createBuffer(1, d.length, SR);
    b.copyToChannel(d, 0);
    this.buffers.set(name, b);
    return b;
  }

  play(name: string, o: PlayOpts = {}): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    if (o.gap && now - (this.last.get(name) ?? -9) < o.gap) return;
    let vol = o.vol ?? 1;
    let pan = 0;
    if (o.x !== undefined && o.z !== undefined) {
      const dx = o.x - this.listener.x;
      const dz = o.z - this.listener.z;
      const d = Math.hypot(dx, dz);
      if (d > RANGE) return;
      vol *= (1 - d / RANGE) ** 1.5;
      pan = clamp(dx / 15, -0.8, 0.8);
    }
    if (vol < 0.012 || (this.voices >= MAX_VOICES && vol < 0.6 && o.bus !== 'music')) return;
    const b = this.buffer(name);
    if (!b) return;
    this.last.set(name, now);
    const src = ctx.createBufferSource();
    src.buffer = b;
    const j = o.jitter ?? 0.06;
    src.playbackRate.value = (o.rate ?? 1) * (1 + (Math.random() * 2 - 1) * j);
    const g = ctx.createGain();
    g.gain.value = vol;
    src.connect(g);
    let out: AudioNode = g;
    if (pan) {
      const p = ctx.createStereoPanner();
      p.pan.value = pan;
      g.connect(p);
      out = p;
    }
    out.connect(o.bus === 'music' ? this.music : this.sfx);
    if (o.echo) {
      const e = ctx.createGain();
      e.gain.value = o.echo;
      out.connect(e).connect(this.echo);
    }
    this.voices++;
    src.onended = () => {
      this.voices--;
      g.disconnect();
      if (out !== g) out.disconnect();
    };
    src.start(o.at ?? 0);
  }

  get running(): boolean {
    return this.ctx?.state === 'running';
  }
  private ambKind: 'day' | 'night' | null = null;

  /** เสียงบรรยากาศวนตามด่าน (ถ้ายังไม่ปลดล็อกเสียง จะเริ่มเองตอนปลดล็อก) */
  ambience(kind: 'day' | 'night' | null): void {
    for (const n of this.ambNodes) {
      try {
        (n as AudioBufferSourceNode).stop?.();
      } catch {
        /* หยุดไปแล้ว */
      }
      n.disconnect();
    }
    this.ambNodes = [];
    this.ambKind = kind;
    const ctx = this.ctx;
    if (!ctx || !kind) return;
    const layer = (d: Float32Array<ArrayBuffer>, vol: number, lfo: number): void => {
      const b = ctx.createBuffer(1, d.length, SR);
      b.copyToChannel(d, 0);
      const s = ctx.createBufferSource();
      s.buffer = b;
      s.loop = true;
      const g = ctx.createGain();
      g.gain.value = vol;
      const o = ctx.createOscillator();
      const og = ctx.createGain();
      o.frequency.value = lfo;
      og.gain.value = vol * 0.45;
      o.connect(og).connect(g.gain);
      s.connect(g).connect(this.amb);
      s.start();
      o.start();
      this.ambNodes.push(s, g, o, og);
    };
    if (kind === 'night') {
      layer(noiseLoop(5, 6500, 1400), 0.11, 0.07); // ฝน
      layer(noiseLoop(6, 260, 40), 0.3, 0.05);
    } else layer(noiseLoop(6, 420, 60), 0.34, 0.09); // ลมเช้า
  }
}
