"""พื้นผิวปูต่อเนื่อง (ถนน ทางเท้า คอนกรีต อิฐ ปูน ดาดฟ้า ดินหญ้า): python tiles.py <โฟลเดอร์>
คำนวณด้วย numpy บนตารางวนรอบ จึงต่อขอบสนิท ได้ <ชื่อ>.webp (สี) และ <ชื่อ>_n.webp (normal xy + roughness)"""
import sys, os
import numpy as np
from PIL import Image
N = 1024
yy, xx = np.mgrid[0:N, 0:N] / N


def spec(beta, lo=1, hi=N, seed=0, ax=1, ay=1):
    """สัญญาณรบกวน 1/f แบบวนรอบ กรองช่วงความถี่ lo..hi รอบต่อแผ่น"""
    r = np.random.default_rng(seed); f = np.fft.fft2(r.normal(size=(N, N))); k = np.fft.fftfreq(N) * N; kx, ky = np.meshgrid(k * ax, k * ay); q = np.hypot(kx, ky); q[0, 0] = 1
    f *= q ** -beta * (q >= lo) * (q <= hi); f[0, 0] = 0; g = np.fft.ifft2(f).real; return g / g.std()


def cells(n, seed, warp=0.0):
    """Voronoi วนรอบ: ระยะถึงขอบเซลล์ และเลขเซลล์"""
    r = np.random.default_rng(seed); P = r.random((n, 2)); X = (xx + warp * spec(1.6, 2, 60, seed + 9) * 0.01) % 1; Y = (yy + warp * spec(1.6, 2, 60, seed + 10) * 0.01) % 1
    d1 = np.full((N, N), 9.0); d2 = d1.copy(); id1 = np.zeros((N, N), int)
    for i, (a, b) in enumerate(P):
        dx = np.abs(X - a); dx = np.minimum(dx, 1 - dx); dy = np.abs(Y - b); dy = np.minimum(dy, 1 - dy); d = np.hypot(dx, dy)
        m = d < d1; d2 = np.where(m, d1, np.minimum(d2, d)); id1 = np.where(m, i, id1); d1 = np.where(m, d, d1)
    return d2 - d1, id1


st = lambda x, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
mixc = lambda a, b, k: np.asarray(a, float) * (1 - k[..., None]) + np.asarray(b, float) * k[..., None]
C = lambda h: np.array([(h >> 16) & 255, (h >> 8) & 255, h & 255], float)
blur = lambda a, s: np.fft.ifft2(np.fft.fft2(a) * np.exp(-2 * (np.pi * s / N) ** 2 * ((lambda k: k[None, :] ** 2 + k[:, None] ** 2)(np.fft.fftfreq(N) * N)))).real


def save(out, name, col, h, rough, size=N, amp=1.0):
    gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * amp; gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * amp; l = np.sqrt(gx ** 2 + gy ** 2 + 1)
    nr = np.stack([-gx / l * 0.5 + 0.5, gy / l * 0.5 + 0.5, np.clip(rough, 0.02, 1)], 2)
    cav = np.clip((h - blur(h, 5)) * 0.35 * amp, -0.35, 0.3); c = np.clip(col * (1 + cav[..., None]), 0, 255)
    a, b = Image.fromarray(c.astype('uint8')), Image.fromarray((nr * 255).astype('uint8'))
    if size != N: a, b = a.resize((size, size), 1), b.resize((size, size), 1)
    a.save(f'{out}/{name}.webp', quality=80, method=6); b.save(f'{out}/{name}_n.webp', quality=78, method=6); print(name, [os.path.getsize(f'{out}/{name}{e}.webp') // 1024 for e in ('', '_n')], flush=True)


def asphalt(out):
    """ยางมะตอย 4 x 4 ม. เม็ดหิน รอยแตกลายงา รอยปะ"""
    g, _ = cells(1, 0) if False else (None, None); fine = spec(0.35, 70, 420, 1); mid = spec(1.2, 6, 60, 2); big = spec(1.7, 1, 7, 3)
    stone = st(fine, 0.7, 1.5); pit = st(-fine, 0.8, 1.7)
    c1, _ = cells(9, 4, 2.6); c2, _ = cells(70, 5, 1.6); net = st(big, 0.55, 1.3); crack = np.maximum(st(c1, 0.0045, 0.0), st(c2, 0.0035, 0.0) * net)
    col = mixc(C(0x3a3b3d), C(0x55565a), st(mid + big * 0.9, -1.8, 1.8)); col = mixc(col, C(0x8a8882), stone * 0.5); col = mixc(col, C(0x1b1c1d), pit * 0.6); col = mixc(col, C(0x111112), crack * 0.95); col = mixc(col, C(0x2b2c2f), st(spec(1.9, 1, 5, 8), 0.9, 1.3) * 0.55)
    save(out, 'asphalt', col, stone * 1.1 - pit * 0.9 + mid * 0.25 - crack * 3.2, 0.86 - stone * 0.12 + crack * 0.1 - st(big, 0.4, 1.6) * 0.12, amp=0.55)


def paver(out):
    """ทางเท้าแผ่นคอนกรีต 2.4 x 2.4 ม. (แผ่นละ 40 ซม.)"""
    n = 6; gx, gy = xx * n, yy * n; ix, iy = np.floor(gx).astype(int), np.floor(gy).astype(int); d = np.minimum(np.minimum(gx % 1, 1 - gx % 1), np.minimum(gy % 1, 1 - gy % 1)); r = np.random.default_rng(3); t = r.random((n, n))[iy, ix]; tilt = (r.random((n, n))[iy, ix] - 0.5) * (gx % 1 - 0.5) + (r.random((n, n))[iy, ix] - 0.5) * (gy % 1 - 0.5)
    joint = st(d, 0.032, 0.012); ed = st(d, 0.07, 0.02); fine = spec(0.5, 50, 380, 5); mid = spec(1.3, 4, 60, 6); big = spec(1.8, 1, 6, 7); ck, _ = cells(13, 8, 2.4); crack = st(ck, 0.0035, 0) * (r.random((n, n))[iy, ix] > 0.72)
    col = mixc(C(0x6d6a64), C(0x8f8b82), t); col = mixc(col, C(0x4a4842), st(mid + big, 0.2, 2.6) * 0.7); col *= (1 + fine * 0.05)[..., None]; col = mixc(col, C(0x24231f), np.maximum(joint, crack)); moss = joint * st(big, 0.2, 1.2); col = mixc(col, C(0x3a4526), moss * 0.7); gum = st(spec(0.8, 14, 40, 12), 2.5, 2.9); col = mixc(col, C(0x2c2b29), gum * 0.6)
    save(out, 'paver', col, t * 1.5 + tilt * 9 - joint * 6 - ed * 1.2 - crack * 3 + mid * 0.3 + fine * 0.2, 0.84 - st(big, 0, 2) * 0.16, amp=0.5)


def concrete(out):
    """พื้นคอนกรีตเก่า 4 x 4 ม."""
    fine = spec(0.6, 40, 400, 11); mid = spec(1.3, 4, 60, 12); big = spec(1.9, 1, 5, 13); ck, _ = cells(6, 14, 3.2); crack = st(ck, 0.004, 0); d = np.minimum(np.minimum(xx, 1 - xx), np.minimum(yy, 1 - yy)); j = st(d, 0.006, 0.002)
    col = mixc(C(0x6a6862), C(0x8b887f), st(mid + big, -2, 2)); col = mixc(col, C(0x3e3b36), st(big * 1.2 - mid * 0.5, 0.8, 2.4) * 0.7); col *= (1 + fine * 0.06)[..., None]; col = mixc(col, C(0x22211e), np.maximum(crack, j))
    save(out, 'concrete', col, mid * 0.5 + fine * 0.5 - np.maximum(crack, j) * 4, 0.85 - st(big, 0.5, 2) * 0.2, amp=0.5)


def brick(out):
    """กำแพงอิฐ 1.84 x 1.84 ม. (24 แถว)"""
    R, Q = 24, 8; row = np.floor(yy * R).astype(int); u = xx * Q + (row % 2) * 0.5; ci = np.floor(u).astype(int) % Q; dx = np.minimum(u % 1, 1 - u % 1) / Q; dy = np.minimum(yy * R % 1, 1 - yy * R % 1) / R; w = spec(1.2, 8, 90, 21) * 0.0006; d = np.minimum(dx, dy) + w
    r = np.random.default_rng(22); t = r.random((R, Q))[row, ci]; h0 = r.random((R, Q))[row, ci]; m = st(d, 0.0052, 0.0028); fine = spec(0.6, 40, 400, 23); mid = spec(1.3, 4, 60, 24); big = spec(1.8, 1, 6, 25, 1, 0.4); pl = st(big + mid * 0.4, 1.15, 1.35)
    col = mixc(C(0x5c3026), C(0x8f5240), t); col = mixc(col, C(0x38241f), (h0 > 0.86) * 0.7 + 0 * t); col *= (1 + fine * 0.07 + mid * 0.07)[..., None]; col = mixc(col, C(0x77705f), m); col = mixc(col, C(0x8b8577) * 1.0, pl * 0.95); col = mixc(col, C(0x23201c), st(spec(1.5, 2, 40, 26, 0.12, 1), 0.7, 2.2) * 0.6)
    save(out, 'brick', col, (h0 * 1.4 - m * 5 + mid * 0.4 + fine * 0.3) * (1 - pl) + pl * (3 + mid * 0.5), 0.9 - t * 0.08, amp=0.55)


def plaster(out):
    """ผนังปูนเก่า 3.6 x 3.6 ม. โทนขาวเทา (ย้อมสีต่อตึก)"""
    fine = spec(0.7, 30, 400, 31); mid = spec(1.3, 4, 60, 32); big = spec(1.8, 1, 6, 33); pe = st(spec(1.5, 2, 90, 34), 1.0, 1.25); ck, _ = cells(8, 35, 3.5); crack = st(ck, 0.0025, 0) * st(big, -0.2, 0.8); drip = st(spec(1.5, 2, 60, 36, 0.07, 1), 0.5, 2.3)
    col = mixc(C(0xa8a49a), C(0xc8c4b8), st(mid + big, -2, 2)); col = mixc(col, C(0x6f6a60), pe * 0.9); col = mixc(col, C(0x3a3731), drip * 0.65); col *= (1 + fine * 0.035)[..., None]; col = mixc(col, C(0x2d2b27), crack)
    save(out, 'plaster', col, mid * 0.3 + fine * 0.35 - pe * 2.2 - crack * 2.5, 0.9 - drip * 0.05, amp=0.5)


def roof(out):
    """ดาดฟ้าปูแผ่นกันซึม 4 x 4 ม."""
    fine = spec(0.4, 60, 420, 41); mid = spec(1.3, 4, 60, 42); big = spec(1.8, 1, 5, 43); s = np.minimum(xx * 4 % 1, 1 - xx * 4 % 1) / 4; seam = st(s, 0.006, 0.003); tar = st(mid * 0.5 + big, 1.2, 1.4)
    col = mixc(C(0x46474a), C(0x66645f), st(mid + big, -2, 2)); col = mixc(col, C(0x8a877e), st(fine, 0.9, 1.9) * 0.4); col = mixc(col, C(0x26272a), np.maximum(seam, tar * 0.8)); col = mixc(col, C(0x35332c), st(-big, 0.4, 1.8) * 0.6)
    save(out, 'roof', col, fine * 0.5 + mid * 0.3 + seam * 2.5, 0.88 - tar * 0.35 - st(-big, 0.6, 1.8) * 0.25, 512, amp=0.5)


def dirt(out):
    """ดินปนหญ้าแห้ง 4 x 4 ม."""
    fine = spec(0.5, 40, 420, 51); mid = spec(1.2, 5, 70, 52); big = spec(1.7, 1, 7, 53); bl = spec(0.4, 60, 420, 54, 3.0, 0.5) + spec(0.4, 60, 420, 55, 0.5, 3.0); gr = st(mid + big, -0.5, 0.9)
    col = mixc(C(0x3d3326), C(0x5d4e3a), st(mid, -2, 2)); col = mixc(col, mixc(C(0x2c3320), C(0x5f6140), st(bl, -1, 2.4)), gr); col *= (1 + fine * 0.09)[..., None]; leaf = st(spec(0.7, 20, 60, 56), 2.3, 2.6); col = mixc(col, C(0x7a5a2a), leaf * 0.8)
    save(out, 'dirt', col, fine * 0.7 + mid * 0.6 + bl * gr * 0.9 + leaf, 0.93 - gr * 0.03, 1024, amp=0.5)


if __name__ == '__main__':
    os.makedirs(sys.argv[1], exist_ok=True)
    for n in sys.argv[2:] or ['asphalt', 'paver', 'concrete', 'brick', 'plaster', 'roof', 'dirt']: globals()[n](sys.argv[1])
