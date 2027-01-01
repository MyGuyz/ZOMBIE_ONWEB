import type { Mode } from '../sim/types.ts';

/** การตั้งค่าและสถิติที่จำไว้ในเครื่อง */
export interface Settings {
  name: string;
  master: number;
  music: number;
  shake: number;
  gore: boolean;
  quality: 'auto' | 'low' | 'medium' | 'high';
  assist: boolean;
  seenHelp: boolean;
}
const DEF: Settings = { name: '', master: 0.8, music: 0.5, shake: 1, gore: true, quality: 'auto', assist: true, seenHelp: false };
const KEY = 'soi-zombie-settings';
const BEST = 'soi-zombie-best';

function read<T>(k: string, d: T): T {
  try {
    return { ...d, ...(JSON.parse(localStorage.getItem(k) ?? '{}') as Partial<T>) };
  } catch {
    return d; // โหมดส่วนตัวหรือข้อมูลเสีย: ใช้ค่าเริ่มต้น
  }
}
function write(k: string, v: unknown): void {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch {
    /* บันทึกไม่ได้ก็เล่นต่อได้ */
  }
}

export const settings: Settings = read(KEY, { ...DEF });
export const saveSettings = (): void => write(KEY, settings);

type Best = Record<string, { score: number; wave: number }>;
export const bestOf = (mode: Mode, map: string): { score: number; wave: number } | null => read<Best>(BEST, {})[`${mode}:${map}`] ?? null;
/** คืน true ถ้าทำลายสถิติ */
export function submitBest(mode: Mode, map: string, score: number, wave: number): boolean {
  const b = read<Best>(BEST, {});
  const k = `${mode}:${map}`;
  if (b[k] && b[k].score >= score) return false;
  b[k] = { score, wave };
  write(BEST, b);
  return score > 0;
}
