/**
 * ตัวจับเวลาที่ไม่โดนเบราว์เซอร์หน่วงตอนพับแท็บ (requestAnimationFrame หยุดสนิท, setTimeout เหลือ 1 ครั้ง/วินาที)
 * ใช้ให้เจ้าของห้องยังขับโลกต่อได้ระหว่างรอย้ายเจ้าของห้อง
 */
export function backgroundTicker(ms: number, fn: () => void): void {
  try {
    const src = `setInterval(()=>postMessage(0),${ms})`;
    const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
    const w = new Worker(url);
    w.onmessage = fn;
    w.onerror = () => {
      w.terminate();
      setInterval(fn, ms);
    };
  } catch {
    setInterval(fn, ms);
  }
}
