"""รายชื่อตัวละครทั้งหมดและเสื้อผ้าของแต่ละตัว"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from characters import *


def skin(c=0x8f8b74, **k): return ('skin', c, k)


def hero(female=False):
    sk = skin(0xa87452 if not female else 0xb98766, dead=0.0, c2=0x8f5c40, c3=0x7a4434, dirt=0.35)
    B = Body(sk, male=0.0 if female else 1.0, muscle=0.72 if not female else 0.62, weight=0.5 if not female else 0.42, race=('asian',), curl=0.75)
    B.body.blood[:] = 0.05
    J, h = B.J, B.h
    B.eyes(0x1b120c)
    shirt = ('cloth', 0x3d4136 if not female else 0x33373c, dict(camo=[0x2a2e24, 0x56573f] if not female else [0x24272b, 0x4a4e50], depth=0.02, dirt=0.35))
    pants = ('cloth', 0x3a3a33 if not female else 0x2c2f34, dict(fold=8, depth=0.03, dirt=0.5))
    gear = ('gear', 0x2b2f26 if not female else 0x24272a, dict(molle=True, dirt=0.35)); web = ('gear', 0x1c1e1a, dict(dirt=0.3)); acc = ('gear', 0xd8d8d0, dict(dirt=0.35))
    hip = J['pelvis'][1]
    B.wrap(shirt, 0.012, 4, B.torso(2.02, hip - 0.02), blood=0.03)
    B.wrap(pants, lambda p: 0.014 + 0.012 * np.exp(-((p.v[:, 1] - J['calf_l'][1] + 0.1) / 0.16) ** 2), 5, B.legs(hip + 0.06, 1.93), blood=0.03)
    B.shoes(('leather', 0x2a2119, dict(dirt=0.7)), 0.17, 0.014)
    B.gloves(('leather', 0x1d1d1b, dict(dirt=0.4)), 0.005)
    # เสื้อเกราะ
    top, bot = J['neck_01'][1] - 0.075, hip + 0.13
    vest = B.wrap(gear, 0.036, 10, lambda p: (p.v[:, 1] > bot) & (p.v[:, 1] < top + 0.03) & (np.abs(p.v[:, 0]) < abs(J['upperarm_l'][0]) - 0.035), blood=0.03, rim=0.03)
    fz = max(vest.v[(np.abs(vest.v[:, 0]) < 0.08) & (abs(vest.v[:, 1] - (bot + 0.1)) < 0.07), 2]); bz = min(vest.v[(np.abs(vest.v[:, 0]) < 0.08) & (abs(vest.v[:, 1] - (bot + 0.16)) < 0.1), 2])
    P = B.parts
    for i in (-1, 0, 1):
        P.append(prim('box', (0.075, 0.15, 0.04), (i * 0.083, bot + 0.1, fz + 0.012), {'spine_02': .5, 'spine_03': .5}, gear, bevel=0.01))
        P.append(prim('box', (0.07, 0.035, 0.045), (i * 0.083, bot + 0.178, fz + 0.012), {'spine_02': .5, 'spine_03': .5}, web, bevel=0.008))
    P.append(prim('box', (0.1, 0.055, 0.014), (0.07, top - 0.05, fz - 0.005), 'spine_03', acc, rot=(-0.25, 0, 0), bevel=0.004, tint=1.0))
    P.append(prim('box', (0.05, 0.1, 0.035), (-0.085, top - 0.055, fz - 0.005), 'spine_03', web, rot=(-0.2, 0, 0), bevel=0.008))
    P.append(tube([(-0.1, top - 0.01, fz - 0.01), (-0.13, top + 0.09, fz - 0.06), (-0.14, top + 0.2, fz - 0.1)], [0.004, 0.003, 0.002], 'spine_03', web, 5))
    # เป้
    by = bot + 0.19
    P.append(prim('box', (0.3, 0.38, 0.17), (0, by, bz - 0.065), 'spine_03', gear, bevel=0.045, seg=3))
    P.append(prim('box', (0.25, 0.17, 0.07), (0, by - 0.075, bz - 0.165), 'spine_03', gear, bevel=0.025))
    P.append(prim('box', (0.2, 0.075, 0.03), (0, by + 0.09, bz - 0.155), 'spine_03', acc, bevel=0.008, tint=1.0))
    P.append(prim('cyl', (0.11, 0.34, 0.11), (0, by + 0.225, bz - 0.06), 'spine_03', ('cloth', 0x5d5a48, dict(fold=18)), rot=(0, 0, math.pi / 2), bevel=0.012))
    for x in (-0.09, 0.09): P.append(prim('box', (0.022, 0.13, 0.13), (x, by + 0.225, bz - 0.06), 'spine_03', web, bevel=0.005))
    P.append(prim('cyl', (0.07, 0.2, 0.07), (0.185, by - 0.08, bz - 0.06), 'spine_03', ('metal', 0x4a4f48), bevel=0.01))
    for s in (1, -1):
        P.append(tube([(s * 0.1, by + 0.15, bz + 0.0), (s * 0.115, top + 0.095, -0.02), (s * 0.12, top + 0.03, fz - 0.05), (s * 0.13, bot + 0.16, fz - 0.06)], 0.017, 'spine_03', web, 6))
    # เข็มขัด กระเป๋า ซองปืน สนับเข่า
    B.wrap(web, 0.026, 4, lambda p: (np.abs(p.v[:, 1] - hip - 0.065) < 0.032) & (np.abs(p.v[:, 0]) < 0.3), rim=0.012, hide=False)
    for a in (-2.3, -1.3, 1.2, 2.2, 3.1):
        P.append(prim('box', (0.1, 0.11, 0.055), (math.sin(a) * 0.185, hip + 0.03, math.cos(a) * 0.14 - 0.01), 'pelvis', gear, rot=(0, a, 0), bevel=0.014))
    th = J['thigh_r']; P.append(prim('box', (0.05, 0.19, 0.1), (th[0] - 0.105, th[1] - 0.14, 0.0), 'thigh_r', web, bevel=0.014)); P.append(prim('box', (0.035, 0.1, 0.045), (th[0] - 0.11, th[1] - 0.03, -0.015), 'thigh_r', ('metal', 0x24262a), rot=(0.3, 0, 0), bevel=0.008))
    for s in 'lr':
        k = J[f'calf_{s}']
        P.append(prim('box', (0.125, 0.16, 0.05), (k[0], k[1] - 0.0, k[2] + 0.072), {f'calf_{s}': .6, f'thigh_{s}': .4}, ('rubber', 0x20221f, dict(dirt=0.6)), rot=(-0.05, 0, 0), bevel=0.022, seg=3))
        e = J[f'lowerarm_{s}']
        P.append(prim('box', (0.11, 0.09, 0.045), (e[0], e[1], e[2] - 0.058), {f'lowerarm_{s}': .6, f'upperarm_{s}': .4}, ('rubber', 0x20221f, dict(dirt=0.6)), bevel=0.018))
    hd = J['head']
    if not female:
        # หมวกเหล็ก + แว่น + ผ้าปิดหน้า
        p = body_part(h, 'body', ('gear', 0x34382d, dict(camo=1, dirt=0.4))); m = B.scalp(p, -0.012, 0.15); base = p.v.copy()
        p.smooth(25, 0.6); p.v = p.v + p.normals() * 0.034; B.cover.append(base[m]); P.append(p.keep(m).rim(0.016))
        t = h['height']
        P.append(prim('box', (0.05, 0.035, 0.03), (0, t - 0.035, hd[2] + 0.155), 'head', web, bevel=0.006))
        for s in (1, -1):
            P.append(prim('cyl', (0.07, 0.04, 0.07), (s * 0.098, t - 0.115, hd[2] + 0.03), 'head', ('rubber', 0x23251f), rot=(0, 0, math.pi / 2), bevel=0.01))
            P.append(prim('box', (0.012, 0.022, 0.12), (s * 0.106, t - 0.058, hd[2] + 0.03), 'head', web, bevel=0.004))
        P.append(prim('box', (0.1, 0.03, 0.075), (0, t + 0.018, hd[2] + 0.02), 'head', acc, bevel=0.008, tint=1.0))
        gy = t - 0.098
        P.append(prim('box', (0.15, 0.05, 0.03), (0, gy, hd[2] + 0.145), 'head', ('rubber', 0x15171a), bevel=0.014))
        P.append(prim('box', (0.13, 0.034, 0.02), (0, gy, hd[2] + 0.156), 'head', ('metal', 0x3a4a52, dict(dirt=0.1)), bevel=0.008))
        p = body_part(h, 'body', ('cloth', 0x2f332d, dict(fold=26, depth=0.008))); base = p.v.copy()
        m = (p.v[:, 1] < t - 0.125) & (p.v[:, 1] > J['neck_01'][1] - 0.03) & (np.abs(p.v[:, 0]) < 0.12)
        p.smooth(6); p.v = p.v + p.normals() * 0.011; B.cover.append(base[m]); P.append(p.keep(m).rim(0.006))
    else:
        t = h['height']
        B.hair(0x17110d, 0.014, 0.0, 0.17)
        P.append(tube([(0, t - 0.05, hd[2] - 0.085), (0, t - 0.035, hd[2] - 0.14), (0, t - 0.1, hd[2] - 0.175), (0.01, t - 0.21, hd[2] - 0.165), (0, t - 0.3, hd[2] - 0.14)], [0.022, 0.034, 0.036, 0.028, 0.008], 'head', ('hair', 0x17110d), 8))
        p = body_part(h, 'body', acc, tint=1.0); base = p.v.copy(); m = np.abs(p.v[:, 1] - (t - 0.062 + (p.v[:, 2] - hd[2]) * 0.1)) < 0.014
        p.v = p.v + p.normals() * 0.016; P.append(p.keep(m).rim(0.004))
        for s in (1, -1): P.append(prim('cyl', (0.06, 0.03, 0.06), (s * 0.083, t - 0.115, hd[2] + 0.03), 'head', ('rubber', 0x23251f), rot=(0, 0, math.pi / 2), bevel=0.008))
        P.append(tube([(0.085, t - 0.13, hd[2] + 0.04), (0.07, t - 0.175, hd[2] + 0.1), (0.03, t - 0.18, hd[2] + 0.125)], 0.004, 'head', ('rubber', 0x1a1a1a), 5))
        p = body_part(h, 'body', ('cloth', 0x6b6350, dict(fold=24, depth=0.01))); base = p.v.copy()
        m = (p.v[:, 1] < J['neck_01'][1] + 0.05) & (p.v[:, 1] > J['neck_01'][1] - 0.05) & (np.abs(p.v[:, 0]) < 0.13)
        p.smooth(8); p.v = p.v + p.normals() * 0.024; P.append(p.keep(m).rim(0.01))
    return B


def office():
    B = Body(skin(), muscle=0.35, weight=0.3, age=0.75, race=('asian',), jaw=0.3, curl=0.6)
    hip = B.J['pelvis'][1]; B.eyes(0xd8d4bc, 0.25); B.teeth(); B.wounds(5, 3)
    B.wrap(('cloth', 0xc9c5b6, dict(fold=10, dirt=0.75)), 0.016, 5, B.torso(1.75, hip - 0.1), tint=0.0, blood=0.55, tear=0.3, seed=4)
    B.wrap(('cloth', 0x2a2c35, dict(fold=7, depth=0.03, dirt=0.8)), 0.02, 6, B.legs(hip + 0.05, 1.9), blood=0.3, tear=0.17, seed=6)
    B.shoes(('leather', 0x1b1512, dict(dirt=0.8)), 0.09)
    n = B.J['neck_01']; fz = 0.125
    B.parts.append(tube([(0, n[1] - 0.03, n[2] + 0.075), (0.01, n[1] - 0.12, fz + 0.015), (0.03, n[1] - 0.27, fz + 0.03), (0.055, n[1] - 0.4, fz + 0.01)], [0.014, 0.018, 0.026, 0.03], [{'neck_01': 1}, {'spine_03': 1}, {'spine_03': 1}, {'spine_02': 1}], ('cloth', 0x7a1a1c, dict(fold=20)), 6))
    B.hair(0x15110e, 0.013, 0.006, 0.16, bald=0.33)
    return B


def woman():
    B = Body(skin(0x95907c), male=0.0, muscle=0.35, weight=0.3, race=('asian',), jaw=0.33, curl=0.6)
    hip = B.J['pelvis'][1]; B.eyes(0xd8d4bc, 0.25); B.teeth(); B.wounds(6, 8, 0.045)
    B.wrap(('cloth', 0xbab4a8, dict(fold=12, dirt=0.7)), 0.012, 4, B.torso(0.5, hip - 0.05), tint=0.9, blood=0.6, tear=0.3, seed=14)
    lo = B.J['calf_l'][1] + 0.02
    B.wrap(('cloth', 0x23262e, dict(fold=9, depth=0.03, dirt=0.7)), 0.012, 2, lambda p: p.v[:, 1] > lo + noise3(p.v, 9, 5) * 0.14, blood=0.35, src='helper-skirt', seed=8)
    B.shoes(('leather', 0x26201d, dict(dirt=0.8)), 0.05, 0.007)
    B.long_hair(0x120e0c, B.J['neck_01'][1] - 0.2, spread=0.02); B.hair(0x120e0c, 0.012, 0.0, 0.17)
    return B


def win():
    """วินมอเตอร์ไซค์เสื้อกั๊กส้ม"""
    B = Body(skin(0x8a7f66), muscle=0.55, weight=0.5, race=('asian',), jaw=0.28, curl=0.6)
    hip = B.J['pelvis'][1]; B.eyes(0xd8d4bc, 0.25); B.teeth(); B.wounds(5, 21)
    B.wrap(('cloth', 0x6f7478, dict(fold=10, dirt=0.7)), 0.012, 4, B.torso(0.75, hip - 0.05), tint=0.9, blood=0.4, tear=0.24, seed=24)
    B.wrap(('cloth', 0xd2521a, dict(fold=8, depth=0.025, dirt=0.75)), 0.028, 7, lambda p: B.torso(0.0, hip - 0.0, 0.03)(p) & ~((p.v[:, 2] > 0.02) & (np.abs(p.v[:, 0]) < 0.045)), blood=0.45, tear=0.12, seed=27, rim=0.014)
    bz = -0.155
    B.parts.append(prim('box', (0.2, 0.14, 0.006), (0, B.J['spine_03'][1] + 0.12, bz), 'spine_03', ('cloth', 0xe8e0cc, dict(dirt=0.8))))
    B.wrap(('cloth', 0x3c4a60, dict(fold=8, depth=0.03, dirt=0.8)), 0.018, 5, B.legs(hip + 0.05, 1.85), blood=0.3, tear=0.24, seed=29)
    B.shoes(('rubber', 0x3a3531, dict(dirt=0.8)), 0.09)
    B.hair(0x14100d, 0.014, 0.0, 0.16, bald=0.3)
    return B


def thin():
    B = Body(skin(0x8a8a78, dirt=0.6), muscle=0.3, weight=0.0, age=0.8, race=('caucasian', 'asian'), jaw=0.4, curl=0.7)
    hip = B.J['pelvis'][1]; B.eyes(0xe0dcc0, 0.4); B.teeth(); B.wounds(9, 33, 0.055); B.body.blood = np.clip(B.body.blood + 0.18, 0, 1)
    B.wrap(('cloth', 0x3f4a58, dict(fold=8, depth=0.03, dirt=0.85)), 0.018, 5, B.legs(hip + 0.03, 1.7), blood=0.45, tear=0.3, seed=36)
    B.hair(0x2a2420, 0.008, 0.01, 0.15, bald=0.52)
    return B


def fat():
    """ลุงเสื้อกล้าม กางเกงขาสั้นลายตาราง"""
    B = Body(skin(0x94866c), muscle=0.25, weight=0.92, age=0.8, race=('asian',), jaw=0.3, curl=0.55)
    hip = B.J['pelvis'][1]; B.eyes(0xd8d4bc, 0.25); B.teeth(); B.wounds(6, 41, 0.06)
    B.wrap(('cloth', 0xcfcabc, dict(fold=9, dirt=0.85)), 0.01, 3, B.torso(0.0, hip - 0.0, 0.05), tint=0.0, blood=0.65, tear=0.28, seed=44)
    B.wrap(('cloth', 0x39455c, dict(fold=8, depth=0.03, plaid=0xa8442c, ps=90)), 0.022, 5, B.legs(hip + 0.05, 0.95), blood=0.35, tear=0.12, seed=46)
    B.hair(0x3a3632, 0.008, 0.03, 0.15, bald=0.42)
    return B


def runner():
    """วัยรุ่นฮู้ดขาสั้น ตัวเพรียว ตาแดง"""
    B = Body(skin(0x86795f, c2=0x6a4a40), muscle=0.62, weight=0.22, race=('asian',), jaw=0.45, curl=0.8)
    hip = B.J['pelvis'][1]; B.eyes(0xff3a1c, 1.0); B.teeth(); B.wounds(7, 51); B.body.blood = np.clip(B.body.blood + 0.12, 0, 1)
    B.wrap(('cloth', 0x8a8a86, dict(fold=11, dirt=0.8)), 0.013, 5, B.torso(1.25, hip - 0.04), tint=0.9, blood=0.5, tear=0.42, seed=54)
    B.wrap(('cloth', 0x23262a, dict(fold=8, depth=0.03, dirt=0.7)), 0.02, 5, B.legs(hip + 0.04, 0.9), blood=0.35, tear=0.2, seed=56)
    B.shoes(('rubber', 0x8d8a84, dict(dirt=0.85)), 0.09)
    B.hair(0x120f0d, 0.018, 0.0, 0.16, bald=0.22)
    return B


def brute():
    B = Body(skin(0x8c7f72, c2=0x6d4a44, dirt=0.6), muscle=1.0, weight=0.72, race=('african', 'caucasian'), jaw=0.35, curl=0.9)
    hip = B.J['pelvis'][1]; v = B.body.v; w = B.body.w
    # แขน ไหล่ อกใหญ่เกินคน
    n = B.body.normals(); k = np.zeros(len(v))
    for b, a in (('upperarm_l', .045), ('upperarm_r', .045), ('lowerarm_l', .035), ('lowerarm_r', .035), ('clavicle_l', .05), ('clavicle_r', .05), ('spine_03', .035), ('hand_l', .012), ('hand_r', .012), ('neck_01', .035), ('thigh_l', .02), ('thigh_r', .02)): k += w[:, BI[b]] * a
    B.body.v = v + n * k[:, None]
    tp = body_part(B.h, 'helper-tights', None); B.h['v'][:] = B.h['v']
    B.eyes(0xffb02a, 0.9); B.teeth(); B.wounds(12, 61, 0.07); B.body.blood = np.clip(B.body.blood + 0.16, 0, 1)
    B.wrap(('cloth', 0x3b3d35, dict(fold=7, depth=0.035, dirt=0.85)), 0.034, 5, B.legs(hip + 0.05, 1.55), blood=0.4, tear=0.28, seed=66)
    B.wrap(('leather', 0x2a1f17, dict(dirt=0.6)), 0.046, 4, lambda p: np.abs(p.v[:, 1] - hip - 0.045) < 0.03, rim=0.012, hide=False)
    B.shoes(('leather', 0x1e1813, dict(dirt=0.8)), 0.16, 0.022)
    for s in 'lr':
        wr = B.J[f'hand_{s}']; sg = 1 if s == 'l' else -1
        for i in range(3): B.parts.append(tube([(wr[0] - sg * (0.05 + i * 0.03), wr[1] + math.cos(a) * 0.055, wr[2] + math.sin(a) * 0.055) for a in np.linspace(0, 6.283, 13)], 0.008, f'lowerarm_{s}', ('metal', 0x4b4742), 5))
    return B


def spitter():
    B = Body(skin(0x7d8a5c, c2=0x55663a, c3=0x3c4a22, dirt=0.5, bloodc=0x2c3d08), male=0.3, muscle=0.2, weight=0.05, age=0.9, race=('asian',), jaw=0.62, curl=0.7)
    hip = B.J['pelvis'][1]; v = B.body.v
    # คอและแก้มบวมพิษ
    nk = B.J['neck_01'] + np.array([0, 0.045, 0.05]); d = np.exp(-(((v - nk) / [0.1, 0.085, 0.09]) ** 2).sum(1))
    B.body.v = v + B.body.normals() * (d * 0.05)[:, None]; B.body.glow = np.clip(d * 1.3 - 0.45, 0, 1) * 0.55
    B.eyes(0xc8ff3a, 1.0); B.teeth(); B.wounds(7, 71, 0.05)
    B.wrap(('cloth', 0x9fb0ac, dict(fold=9, depth=0.03, dirt=0.85, bloodc=0x2c3d08)), 0.016, 5, B.torso(0.7, hip - 0.1, 0.04), blood=0.6, tear=0.3, seed=74)
    B.wrap(('cloth', 0x9fb0ac, dict(fold=9, depth=0.03, dirt=0.85, bloodc=0x2c3d08)), 0.014, 2, lambda p: p.v[:, 1] > B.J['calf_l'][1] + 0.05 + noise3(p.v, 10, 5) * 0.2, blood=0.4, src='helper-skirt', tear=0.16, seed=78)
    B.hair(0x4a463c, 0.008, 0.0, 0.16, bald=0.55)
    return B


def bloater():
    B = Body(skin(0x8f8f62, c2=0x6f6a3a, c3=0x6a3a30, dirt=0.45), muscle=0.1, weight=1.0, age=0.7, race=('caucasian',), jaw=0.3, curl=0.3, extra=(('stomach/stomach-pregnant-incr', 1.0),))
    hip = B.J['pelvis'][1]; v = B.body.v; w = B.body.w; n = B.body.normals()
    k = np.zeros(len(v))
    for b, a in (('spine_01', .1), ('spine_02', .1), ('spine_03', .06), ('pelvis', .05), ('upperarm_l', .035), ('upperarm_r', .035), ('thigh_l', .035), ('thigh_r', .035), ('neck_01', .04), ('lowerarm_l', .02), ('lowerarm_r', .02)): k += w[:, BI[b]] * a
    B.body.v = v + n * k[:, None]
    B.eyes(0xd8d4bc, 0.3); B.teeth(); B.wounds(8, 81, 0.06)
    # ตุ่มหนองเรืองแสง
    r = np.random.default_rng(5); v = B.body.v; n = B.body.normals()
    c = [i for i in range(len(v)) if hip - 0.05 < v[i, 1] < B.J['neck_01'][1] and abs(v[i, 0]) < 0.45]
    for i in r.choice(c, 26, replace=False):
        s = r.uniform(0.06, 0.17); q = prim('ball', (s, s * 0.9, s), v[i] - n[i] * s * 0.22, 'pelvis', ('skin', 0x9c9458, dict(c2=0x8a6a3a, c3=0x8a3a20, dirt=0.3, bloodc=0x5a6a10)), sub=3, glow=0.2); q.w = np.repeat(B.body.w[i][None], len(q.v), 0); B.parts.append(q)
    B.wrap(('cloth', 0x3a3f4a, dict(fold=8, depth=0.03, dirt=0.85)), 0.055, 5, B.legs(hip + 0.02, 1.0), blood=0.35, tear=0.2, seed=86)
    return B


def titan():
    B = Body(('crack', 0x4a4240, dict(hot=0xff5208)), muscle=1.0, weight=0.85, race=('african',), jaw=0.55, curl=0.9)
    v = B.body.v; w = B.body.w; n = B.body.normals(); k = np.zeros(len(v))
    for b, a in (('upperarm_l', .07), ('upperarm_r', .07), ('lowerarm_l', .07), ('lowerarm_r', .07), ('clavicle_l', .075), ('clavicle_r', .075), ('spine_03', .06), ('spine_02', .03), ('hand_l', .03), ('hand_r', .03), ('neck_01', .05), ('thigh_l', .03), ('thigh_r', .03), ('calf_l', .02), ('calf_r', .02)): k += w[:, BI[b]] * a
    B.body.v = v + n * k[:, None]; B.body.glow = np.full(len(v), 0.16)
    B.eyes(0xff7a1a, 1.0); B.teeth()
    r = np.random.default_rng(9); v = B.body.v; n = B.body.normals()
    c = [i for i in range(len(v)) if v[i, 1] > B.J['spine_02'][1] and (n[i, 2] < -0.25 or n[i, 1] > 0.6) and abs(v[i, 0]) < abs(B.J['lowerarm_l'][0])]
    for i in r.choice(c, 26, replace=False):
        L = r.uniform(0.07, 0.17); d = n[i] + np.array([0, 0.5, -0.25]); d /= np.linalg.norm(d)
        q = tube([v[i] - n[i] * 0.02, v[i] + d * L * 0.5, v[i] + d * L + np.array([0, 0.025, 0])], [0.03, 0.02, 0.003], 'pelvis', ('bone', 0x6a5d4c), 6); q.w = np.repeat(B.body.w[i][None], len(q.v), 0); B.parts.append(q)
    return B


def pret():
    """เปรต: สูงโย่ง ผอมแห้ง มือใบลาน ผ้าขาวม้าพันเอว"""
    B = Body(skin(0x5f5a50, c2=0x3c3a38, c3=0x2c2026, dirt=0.7), muscle=0.0, weight=0.0, age=1.0, race=('asian',), jaw=0.15, curl=0.25)
    J = B.h['joints']
    # ยืดแขน ขา คอ ให้ยาวผิดคน
    def stretch(bone, axis, k):
        i = BI[bone]; o = J[i].copy(); subs = [i]
        for j in range(i + 1, len(mh.BONES)):
            if mh.PARENT[j] in subs: subs.append(j)
        child = [j for j in range(len(mh.BONES)) if mh.PARENT[j] == i][0]; L = (J[child] - o)[axis]
        for V, W in ((B.h['v'], B.h['w']), (B.body.v, B.body.w)):
            sub = W[:, subs].sum(1); d = (V[:, axis] - o[axis]); V[:, axis] += np.where(sub > 0.02, np.clip(d / L, 0, 1) * L * (k - 1) * np.minimum(1, sub * 1.5), 0)
        for j in subs[1:]: J[j, axis] += L * (k - 1)
    for s in 'lr':
        stretch(f'upperarm_{s}', 0, 1.35); stretch(f'lowerarm_{s}', 0, 1.5); stretch(f'hand_{s}', 0, 1.0) if False else None
        stretch(f'calf_{s}', 1, 1.3); stretch(f'thigh_{s}', 1, 1.18)
    stretch('neck_01', 1, 1.9)
    for V in (B.h['v'], B.body.v):
        for s in (1, -1):
            hx = abs(J[BI['hand_l']][0]); m = V[:, 0] * s > hx; V[m, 0] = s * (hx + (np.abs(V[m, 0]) - hx) * 1.8); V[m, 2] = J[BI['hand_l']][2] + (V[m, 2] - J[BI['hand_l']][2]) * 1.35
    low = min(B.body.v[:, 1].min(), 0); J[:, 1] -= low; B.h['v'][:, 1] -= low; B.body.v[:, 1] -= low; B.h['height'] = B.body.v[:, 1].max()
    B.J = {b: J[i] for b, i in BI.items()}
    B.eyes(0xff2a10, 1.0); B.wounds(8, 91, 0.05)
    hip = B.J['pelvis'][1]
    B.wrap(('cloth', 0x8a2a22, dict(fold=10, depth=0.03, plaid=0xc9b48a, ps=80, dirt=0.85)), 0.03, 6, B.legs(hip + 0.07, 0.55), blood=0.2, tear=0.18, seed=96)
    B.long_hair(0x2a2724, B.J['neck_01'][1] - 0.12, spread=0.01); B.hair(0x2a2724, 0.008, 0.0, 0.17, bald=0.35)
    return B


def krasue():
    """กระสือ: หัวผู้หญิงผมยาว ลากไส้เรืองแสง (กระดูกแขนขาใช้เป็นเส้นไส้)"""
    B = Body(skin(0x9a8f80, c3=0x5a2a34), male=0.0, muscle=0.4, weight=0.3, race=('asian',), jaw=0.5)
    J = B.J; n = J['neck_01']
    B.body.keep(B.body.v[:, 1] > n[1] - 0.0); B.body.w = rigid('head', len(B.body.v))
    B.eyes(0xff3a1a, 1.0); B.teeth()
    for p in B.parts: p.w = rigid('head', len(p.v))
    B.long_hair(0x0e0a09, n[1] - 0.4, spread=0.05); B.hair(0x0e0a09, 0.014, 0.0, 0.17)
    c = np.array([0, n[1] + 0.02, n[2]]); fl = ('flesh', 0x8a1a16); gut = ('flesh', 0xa84a38, dict(fib=1.0))
    P = B.parts; joints = {b: c.copy() for b in mh.BONES}; joints['head'] = J['head'].copy()
    chain = ['spine_03', 'spine_02', 'spine_01', 'pelvis']
    for i, b in enumerate(chain): joints[b] = c - np.array([0, 0.08 + i * 0.16, 0.0])
    P.append(tube([c + [0, 0.04, 0], c - [0, 0.1, 0.01], c - [0, 0.28, 0.03], c - [0, 0.46, 0.0], c - [0, 0.66, 0.03]], [0.045, 0.036, 0.032, 0.024, 0.01], [{'neck_01': 1}, {'spine_03': 1}, {'spine_02': 1}, {'spine_01': 1}, {'pelvis': 1}], ('bone', 0xa8946c), 9))
    for s in (1, -1):
        P.append(prim('ball', (0.13, 0.25, 0.12), c + np.array([s * 0.085, -0.2, 0.01]), {'spine_03': .6, 'spine_02': .4}, ('flesh', 0x9a3a34), sub=3))
    P.append(prim('ball', (0.1, 0.12, 0.1), c + np.array([0.02, -0.21, 0.08]), 'spine_03', ('flesh', 0xc01a10), sub=3, glow=0.85))
    P.append(prim('ball', (0.2, 0.1, 0.13), c + np.array([-0.03, -0.37, 0.03]), 'spine_02', ('flesh', 0x6a1a14), sub=3))
    r = np.random.default_rng(3)
    for i, (a, b) in enumerate((('upperarm_l', 'lowerarm_l'), ('upperarm_r', 'lowerarm_r'), ('thigh_l', 'calf_l'), ('thigh_r', 'calf_r'))):
        g = i * 1.57 + 0.5; o = c + np.array([math.sin(g) * 0.05, -0.3 - 0.03 * i, math.cos(g) * 0.05]); joints[a] = o.copy(); L = 0.62 + r.uniform(0, 0.25); pts = []; bn = []
        for k in range(12):
            u = k / 11; q = r.uniform(0, 6.28)
            pts.append(o + np.array([math.sin(g + u * 5) * 0.07, -u * L, math.cos(g + u * 5) * 0.07])); bn.append({a: 1 - max(0, min(1, u * 3 - 1)), b: max(0, min(1, u * 3 - 1))})
        joints[b] = o - np.array([0, L * 0.45, 0])
        P.append(tube(pts, [0.026 + 0.008 * math.sin(k * 2.1) for k in range(11)] + [0.008], bn, gut, 7, glow=0.12))
    for b in mh.BONES: B.h['joints'][BI[b]] = joints[b]
    B.h['rot'][:] = np.eye(3); B.h['height'] = J['head'][1] + 0.18
    return B


ROSTER = dict(hero_m=(hero, 7800, 2600), hero_f=(lambda: hero(True), 7800, 2600), office=(office, 5200, 1500), woman=(woman, 5200, 1500), win=(win, 5200, 1500), thin=(thin, 4800, 1500), fat=(fat, 5000, 1500),
              runner=(runner, 5200, 1500), brute=(brute, 6000, 1800), spitter=(spitter, 5000, 1500), bloater=(bloater, 5400, 1700), titan=(titan, 7000, 2400), pret=(pret, 6500, 2200), krasue=(krasue, 7000, 2400))

if __name__ == '__main__':
    out = sys.argv[1]; names = sys.argv[2:] or list(ROSTER)
    for n in names:
        fn, a, b = ROSTER[n]; B = fn(); bake(n, B.finish(), B.h, out, a, b)
