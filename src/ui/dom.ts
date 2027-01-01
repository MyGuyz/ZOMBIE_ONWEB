/** ตัวช่วยสร้าง DOM เล็ก ๆ (ข้อความทั้งหมดผ่าน textContent จึงปลอดภัยจาก HTML ในชื่อผู้เล่น) */
type Attrs = Record<string, string | number | boolean | ((e: Event) => void) | undefined>;

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, kids: (Node | string | null | false)[] = []): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === false) continue;
    if (typeof v === 'function') e.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'class') e.className = String(v);
    else e.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of kids) if (c !== null && c !== false) e.append(c);
  return e;
}

/** ตั้งข้อความเฉพาะเมื่อเปลี่ยนจริง ลดงาน layout ต่อเฟรม */
export function text(e: Element, s: string | number): void {
  const v = String(s);
  if (e.textContent !== v) e.textContent = v;
}
export function style(e: HTMLElement, k: string, v: string): void {
  if (e.style.getPropertyValue(k) !== v) e.style.setProperty(k, v);
}
export function cls(e: Element, c: string, on: boolean): void {
  if (e.classList.contains(c) !== on) e.classList.toggle(c, on);
}
export const num = (n: number): string => Math.round(n).toLocaleString('en-US');
export const mmss = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
