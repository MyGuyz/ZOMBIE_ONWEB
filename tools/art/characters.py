"""ปั้นตัวละครทั้งหมด: ร่างกาย MakeHuman + เสื้อผ้า/อุปกรณ์ → bake สี/normal/roughness → .glb
ใช้: python characters.py <โฟลเดอร์ผลลัพธ์> [ชื่อ ...]"""
import sys, os, math, tempfile, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
import bpy, bmesh
import mh
from glb import Glb

BI = {b: i for i, b in enumerate(mh.BONES)}
rng = np.random.default_rng(7)


# ---------------------------------------------------------------- เรขาคณิต
def noise3(p, f, seed=0):
    """value noise 3 มิติ 0..1"""
    q = p * f + seed * 17.31
    i = np.floor(q).astype(int); u = q - i; u = u * u * (3 - 2 * u)

    def h(a):
        n = a[:, 0] * 374761393 + a[:, 1] * 668265263 + a[:, 2] * 2147483647 + seed * 974711
        n = (n ^ (n >> 13)) * 1274126177
        return ((n ^ (n >> 16)) & 0xFFFF) / 65535.0
    o = 0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                w = (u[:, 0] if dx else 1 - u[:, 0]) * (u[:, 1] if dy else 1 - u[:, 1]) * (u[:, 2] if dz else 1 - u[:, 2])
                o = o + w * h(i + np.array([dx, dy, dz]))
    return o


class Part:
    """ชิ้นส่วน: verts, polygons, น้ำหนักกระดูก, วัสดุ และหน้ากากสี"""
    def __init__(self, v, f, w, mat, tint=0.0, glow=0.0, blood=None, torn=None):
        self.v = np.asarray(v, float); self.f = [tuple(x) for x in f]
        self.w = np.asarray(w, float); self.mat = mat
        n = len(self.v)
        self.tint = np.full(n, tint) if np.isscalar(tint) else tint
        self.glow = np.full(n, glow) if np.isscalar(glow) else glow
        self.blood = np.zeros(n) if blood is None else blood

    def normals(self):
        n = np.zeros_like(self.v)
        for f in self.f:
            p = self.v[list(f)]
            c = np.cross(p[1] - p[0], p[-1] - p[0]) if len(f) == 3 else np.cross(p[2] - p[0], p[3] - p[1])
            for i in f: n[i] += c
        l = np.linalg.norm(n, axis=1, keepdims=True); l[l == 0] = 1
        return n / l

    def move(self, x, y, z, ry=0.0):
        self.v = self.v @ mh.axis_rot([0, 1, 0], ry).T + np.array([x, y, z])
        return self

    def smooth(self, it, k=0.5):
        n = len(self.v); e = set()
        for f in self.f:
            for a, b in zip(f, f[1:] + f[:1]): e.add((min(a, b), max(a, b)))
        e = np.array(list(e))
        cnt = {}
        for f in self.f:
            for a, b in zip(f, f[1:] + f[:1]):
                key = (min(a, b), max(a, b)); cnt[key] = cnt.get(key, 0) + 1
        border = np.zeros(n, bool)
        for (a, b), c in cnt.items():
            if c == 1: border[a] = border[b] = True
        deg = np.zeros(n); np.add.at(deg, e[:, 0], 1); np.add.at(deg, e[:, 1], 1); deg[deg == 0] = 1
        for _ in range(it):
            s = np.zeros_like(self.v)
            np.add.at(s, e[:, 0], self.v[e[:, 1]]); np.add.at(s, e[:, 1], self.v[e[:, 0]])
            d = s / deg[:, None] - self.v
            d[border] *= 0.25
            self.v = self.v + d * k
        return self

    def subdiv(self):
        """แบ่งหน้าละ 4 ส่วน ให้ขอบรอยขาดละเอียด"""
        n = len(self.v); em = {}; A = [self.v, self.w, self.tint, self.glow, self.blood]; ex = [[] for _ in A]; k = n; nf = []

        def new(ids):
            nonlocal k
            for a, e in zip(A, ex): e.append(a[list(ids)].mean(0))
            k += 1
            return k - 1

        def mid(a, b):
            q = (min(a, b), max(a, b))
            if q not in em: em[q] = new(q)
            return em[q]
        for f in self.f:
            c = new(f); m = [mid(a, b) for a, b in zip(f, f[1:] + f[:1])]
            for i in range(len(f)): nf.append((f[i], m[i], c, m[i - 1]))
        self.v, self.w, self.tint, self.glow, self.blood = [np.concatenate([a, np.array(e)]) for a, e in zip(A, ex)]
        self.f = nf
        return self.smooth(1, 0.35)

    def keep(self, mask):
        """เก็บเฉพาะหน้าที่ทุกจุดผ่าน mask"""
        f = [x for x in self.f if all(mask[i] for i in x)]
        used = sorted({i for x in f for i in x}); m = {a: b for b, a in enumerate(used)}
        u = np.array(used, int)
        self.v = self.v[u]; self.w = self.w[u]; self.tint = self.tint[u]; self.glow = self.glow[u]; self.blood = self.blood[u]
        self.f = [tuple(m[i] for i in x) for x in f]
        return self

    def islands(self, frac):
        """ทิ้งเศษผ้าเล็กที่ไม่ติดกับชิ้นใหญ่"""
        r = list(range(len(self.v)))

        def find(a):
            while r[a] != a: r[a] = r[r[a]]; a = r[a]
            return a
        for f in self.f:
            for a in f[1:]: r[find(a)] = find(f[0])
        g = np.array([find(i) for i in range(len(r))]); u, c = np.unique(g, return_counts=True)
        big = set(u[c > frac * len(g)])
        return self.keep(np.array([x in big for x in g]))

    def rim(self, t):
        """พับขอบผ้าเข้าด้านในให้ดูมีความหนา"""
        cnt = {}
        for f in self.f:
            for a, b in zip(f, f[1:] + f[:1]): cnt[(a, b)] = 1
        border = [(a, b) for (a, b) in cnt if (b, a) not in cnt]
        if not border: return self
        n = self.normals(); ids = sorted({i for e in border for i in e}); base = len(self.v)
        m = {a: base + k for k, a in enumerate(ids)}; ii = np.array(ids)
        self.v = np.concatenate([self.v, self.v[ii] - n[ii] * t])
        for at in ('w', 'tint', 'glow', 'blood'): setattr(self, at, np.concatenate([getattr(self, at), getattr(self, at)[ii]]))
        self.f += [(b, a, m[a], m[b]) for a, b in border]
        return self


def body_part(h, group, mat, **k):
    c = mh.load()
    f = [x[0] for x, g in zip(c['faces'], c['groups']) if g == group or (group.endswith('*') and g.startswith(group[:-1]))]
    used = sorted({i for x in f for i in x}); m = {a: b for b, a in enumerate(used)}
    return Part(h['v'][used], [tuple(m[i] for i in x) for x in f], h['w'][used], mat, **k)


def rigid(bone, n):
    w = np.zeros((n, len(mh.BONES)))
    if isinstance(bone, str): w[:, BI[bone]] = 1
    else:
        for b, k in bone.items(): w[:, BI[b]] = k
    return w


def keep_low(make):
    """แนบรุ่นเหลี่ยมน้อยไว้กับชิ้นส่วน: สร้างใหม่ให้ด้านน้อยลง แทนการบีบ mesh ซึ่งทำของกลมกลายเป็นลูกบาศก์"""
    names = make.__code__.co_varnames

    def go(*a, **k):
        q = {**dict(zip(names, a)), **k}; p = make(**q)
        p.v0 = p.v; p.low = lambda: make(**{**q, **shrink(make.__name__, q)})
        return p
    return go


def shrink(name, q):
    """จำนวนด้านที่พอดีกับขนาดจริงของชิ้น"""
    if name == 'prof': return dict(b=0)
    if name == 'tube':
        r = float(np.max(q['r'])); return dict(sides=min(q.get('sides', 8), 4 if r < 0.012 else 5 if r < 0.03 else 7 if r < 0.1 else 9))
    size = q['size']; b = q.get('bevel', 0); r = max(size[0], size[2]) / 2; o = dict(bevel=b if b > min(size) * 0.19 else 0, seg=1)
    if q['kind'] == 'cyl': o['sides'] = min(q.get('sides', 14), 6 if r < 0.02 else 8 if r < 0.06 else 12 if r < 0.2 else 16)
    if q['kind'] == 'ball': o['sub'] = min(q.get('sub', 2), 1 if r < 0.03 else 2 if r < 0.2 else 3)
    return o


@keep_low
def prim(kind, size, at, bone, mat, rot=(0, 0, 0), bevel=0.0, seg=2, **k):
    """ของแข็งมุมมน: กล่อง ทรงกระบอก ทรงกลม (แกน y ขึ้น)"""
    bm = bmesh.new()
    if kind == 'box': bmesh.ops.create_cube(bm, size=1)
    elif kind == 'cyl': bmesh.ops.create_cone(bm, cap_ends=True, segments=k.pop('sides', 14), radius1=0.5, radius2=0.5 * k.pop('taper', 1), depth=1)
    else: bmesh.ops.create_icosphere(bm, subdivisions=k.pop('sub', 2), radius=0.5)
    if kind == 'cyl':
        for v in bm.verts: v.co = (v.co.x, v.co.z, -v.co.y)  # bmesh ตั้งแกนที่ z แต่ที่นี่แกนยาวคือ y
    for v in bm.verts: v.co = (v.co.x * size[0], v.co.y * size[1], v.co.z * size[2])
    if bevel:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=seg, affect='EDGES', profile=0.6)
    bm.verts.ensure_lookup_table()
    v = np.array([x.co[:] for x in bm.verts]); f = [tuple(x.index for x in p.verts) for p in bm.faces]
    bm.free()
    rx, ry, rz = rot
    R = mh.axis_rot([0, 1, 0], ry) @ mh.axis_rot([1, 0, 0], rx) @ mh.axis_rot([0, 0, 1], rz)
    return Part(v @ R.T + np.array(at), f, rigid(bone, len(v)), mat, **k)


@keep_low
def tube(pts, r, bone, mat, sides=8, **k):
    """ท่อโค้งตามจุด รัศมีเปลี่ยนได้"""
    P = np.array(pts, float); n = len(P); r = np.broadcast_to(r, n)
    v, f = [], []
    up = np.array([0.13, 0.31, 0.94])
    for i in range(n):
        t = P[min(i + 1, n - 1)] - P[max(i - 1, 0)]; t /= np.linalg.norm(t) + 1e-9
        a = np.cross(t, up); a /= np.linalg.norm(a) + 1e-9; b = np.cross(t, a)
        for s in range(sides):
            g = s / sides * 2 * math.pi
            v.append(P[i] + (a * math.cos(g) + b * math.sin(g)) * r[i])
    for i in range(n - 1):
        for s in range(sides):
            a, b = i * sides + s, i * sides + (s + 1) % sides
            f.append((a, b, b + sides, a + sides))
    f.append(tuple(range(sides))[::-1]); f.append(tuple(range((n - 1) * sides, n * sides)))
    if isinstance(bone, list):
        w = np.zeros((len(v), len(mh.BONES)))
        for i in range(n):
            for b, q in bone[i].items(): w[i * sides:(i + 1) * sides, BI[b]] = q
    else: w = rigid(bone, len(v))
    return Part(v, f, w, mat, **k)


# ---------------------------------------------------------------- วัสดุ (node) สำหรับ bake
class Nodes:
    def __init__(self, mat):
        self.t = mat.node_tree; self.n = self.t.nodes; self.l = self.t.links

    def add(self, kind, **k):
        x = self.n.new('ShaderNode' + kind)
        for a, b in k.items(): setattr(x, a, b)
        return x

    def link(self, a, b): self.l.new(a, b)

    def math(self, op, a, b=None, clamp=False):
        x = self.add('Math', operation=op, use_clamp=clamp)
        for i, q in enumerate((a, b)):
            if q is None: continue
            if isinstance(q, (int, float)): x.inputs[i].default_value = q
            else: self.link(q, x.inputs[i])
        return x.outputs[0]

    def noise(self, vec, scale, detail=4, rough=0.55, dist=0.0):
        x = self.add('TexNoise'); x.inputs['Scale'].default_value = scale; x.inputs['Detail'].default_value = detail
        x.inputs['Roughness'].default_value = rough; x.inputs['Distortion'].default_value = dist
        self.link(vec, x.inputs['Vector'])
        return x.outputs[0]

    def ramp(self, v, a, b):
        x = self.add('MapRange', interpolation_type='SMOOTHSTEP'); x.inputs['From Min'].default_value = a; x.inputs['From Max'].default_value = b
        self.link(v, x.inputs['Value'])
        return x.outputs[0]

    def mix(self, k, a, b, mode='MIX'):
        x = self.add('Mix', data_type='RGBA', blend_type=mode, clamp_factor=True)
        for s, q in ((x.inputs[0], k), (x.inputs[6], a), (x.inputs[7], b)):
            if isinstance(q, (int, float)): s.default_value = q
            elif isinstance(q, tuple): s.default_value = (*q, 1)
            else: self.link(q, s)
        return x.outputs[2]

    def scale(self, vec, s):
        x = self.add('Mapping'); x.inputs['Scale'].default_value = s; self.link(vec, x.inputs['Vector'])
        return x.outputs[0]


def rgb(h):
    c = [(h >> 16 & 255) / 255, (h >> 8 & 255) / 255, (h & 255) / 255]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


def material(spec):
    """spec = (ชนิด, สีหลัก, ตัวเลือก)"""
    kind, color, o = spec[0], rgb(spec[1]), (spec[2] if len(spec) > 2 else {})
    m = bpy.data.materials.new(kind); m.use_nodes = True
    N = Nodes(m); N.n.clear()
    out = N.add('OutputMaterial'); bs = N.add('BsdfPrincipled'); N.link(bs.outputs[0], out.inputs[0])
    at = N.add('Attribute', attribute_name='rest'); P = at.outputs['Vector']
    bl = N.add('Attribute', attribute_name='blood').outputs['Fac']
    fine = N.noise(P, 220, 3); mid = N.noise(P, 34, 5); big = N.noise(P, 7, 5, 0.6)
    col = None; rough = 0.8; height = None; bump = 0.3; dist = 0.004
    if kind == 'skin':
        dead = o.get('dead', 1.0)
        base = N.mix(N.ramp(big, 0.35, 0.68), color, rgb(o.get('c2', 0x6d6f5c)))
        base = N.mix(N.math('MULTIPLY', N.ramp(mid, 0.5, 0.72), 0.55 * dead), base, rgb(o.get('c3', 0x5a3a44)))
        vor = N.add('TexVoronoi', feature='DISTANCE_TO_EDGE'); vor.inputs['Scale'].default_value = 17
        wv = N.add('VectorMath', operation='ADD'); ns = N.add('TexNoise'); ns.inputs['Scale'].default_value = 14; N.link(P, ns.inputs['Vector'])
        sc = N.add('VectorMath', operation='SCALE'); sc.inputs['Scale'].default_value = 0.09; N.link(ns.outputs[1], sc.inputs[0]); N.link(P, wv.inputs[0]); N.link(sc.outputs[0], wv.inputs[1]); N.link(wv.outputs[0], vor.inputs['Vector'])
        vein = N.math('SUBTRACT', 1, N.ramp(vor.outputs[0], 0.0, 0.07))
        vk = N.math('MULTIPLY', N.math('MULTIPLY', vein, N.ramp(big, 0.42, 0.62)), 0.6 * dead)
        base = N.mix(vk, base, rgb(0x2c2436))
        col = N.mix(N.math('MULTIPLY', N.ramp(fine, 0.35, 0.65), 0.22), base, tuple(x * 0.55 for x in color))
        height = N.math('ADD', N.math('MULTIPLY', mid, 0.7), N.math('ADD', N.math('MULTIPLY', fine, 0.25), N.math('MULTIPLY', vein, 0.35 * dead)))
        rough = 0.52; bump = 0.5; dist = 0.006
    elif kind == 'cloth':
        fold = N.noise(N.scale(P, (1.0, o.get('fy', 1.0), 1.0)), o.get('fold', 9), 3, 0.5, 1.6)
        dark = tuple(x * 0.42 for x in color)
        col = N.mix(N.ramp(fold, 0.32, 0.62), dark, color)
        col = N.mix(N.math('MULTIPLY', N.ramp(mid, 0.45, 0.75), 0.4), col, tuple(min(1, x * 1.3 + 0.015) for x in color))
        col = N.mix(N.math('MULTIPLY', N.ramp(fine, 0.4, 0.7), 0.2), col, dark)
        if 'plaid' in o:
            sx = N.add('SeparateXYZ'); N.link(P, sx.inputs[0])
            for ax, s in ((0, o.get('ps', 70)), (1, o.get('ps', 70))):
                q = N.ramp(N.math('SINE', N.math('MULTIPLY', sx.outputs[ax], s)), 0.1, 0.35)
                col = N.mix(N.math('MULTIPLY', q, 0.55), col, rgb(o['plaid']))
        if 'camo' in o:
            for i, c in enumerate(o['camo']):
                col = N.mix(N.ramp(N.noise(N.scale(P, (1, 1.5, 1)), 16 + i * 7, 2, 0.5, 0.8), 0.54, 0.57), col, rgb(c))
            col = N.mix(N.math('MULTIPLY', N.ramp(fold, 0.5, 0.3), 0.55), col, (0.01, 0.01, 0.01))
        height = N.math('ADD', N.math('MULTIPLY', fold, 1.6), N.math('ADD', N.math('MULTIPLY', mid, 0.25), N.math('MULTIPLY', fine, 0.06)))
        rough = 0.86; bump = 0.85; dist = o.get('depth', 0.022)
    elif kind in ('gear', 'leather', 'rubber'):
        col = N.mix(N.ramp(mid, 0.3, 0.75), tuple(x * 0.55 for x in color), color)
        ao = N.add('AmbientOcclusion', inside=True, samples=6); ao.inputs['Distance'].default_value = 0.012
        edge = N.math('SUBTRACT', 1, ao.outputs[1])
        col = N.mix(N.math('MULTIPLY', N.ramp(edge, 0.25, 0.7), N.ramp(mid, 0.35, 0.6)), col, tuple(min(1, x * 2.2 + 0.05) for x in color))
        if kind == 'gear':
            weave = N.add('TexWave', wave_type='BANDS', bands_direction='Y'); weave.inputs['Scale'].default_value = 22; N.link(P, weave.inputs['Vector'])
            height = N.math('ADD', N.math('MULTIPLY', weave.outputs[1], 0.35 if o.get('molle') else 0.0), N.math('MULTIPLY', mid, 0.5))
        else: height = N.math('ADD', N.math('MULTIPLY', mid, 0.8), N.math('MULTIPLY', fine, 0.3))
        rough = {'gear': 0.72, 'leather': 0.45, 'rubber': 0.6}[kind]; bump = 0.4; dist = 0.006
    elif kind == 'metal':
        col = N.mix(N.ramp(mid, 0.4, 0.7), color, tuple(x * 0.45 for x in color)); rough = 0.35; height = mid; bump = 0.2
    elif kind == 'hair':
        st = N.noise(N.scale(P, (1, 0.07, 1)), 190, 3, 0.7, 0.4); cl = N.noise(N.scale(P, (1, 0.2, 1)), 42, 3, 0.5, 0.5)
        col = N.mix(N.ramp(st, 0.35, 0.7), tuple(x * 0.25 for x in color), color)
        col = N.mix(N.math('MULTIPLY', N.ramp(cl, 0.6, 0.35), 0.8), col, tuple(x * 0.12 for x in color))
        height = N.math('ADD', st, N.math('MULTIPLY', cl, 1.5)); rough = 0.5; bump = 1.0; dist = 0.012
    elif kind == 'flesh':
        st = N.noise(N.scale(P, (1, o.get('fib', 0.35), 1)), 70, 4, 0.6, 0.8)
        col = N.mix(N.ramp(st, 0.35, 0.65), rgb(0x2a0404), color); col = N.mix(N.ramp(mid, 0.62, 0.75), col, rgb(0xb89a78))
        height = N.math('ADD', st, mid); rough = 0.24; bump = 0.9; dist = 0.012
    elif kind == 'bone':
        col = N.mix(N.ramp(mid, 0.45, 0.7), color, rgb(0x6a4a30)); height = mid; rough = 0.5; bump = 0.4
    elif kind == 'eye':
        col = color; rough = 0.12
    elif kind == 'steel':
        ao = N.add('AmbientOcclusion', inside=True, samples=6); ao.inputs['Distance'].default_value = o.get('edge', 0.01)
        edge = N.ramp(N.math('SUBTRACT', 1, ao.outputs[1]), 0.3, 0.65)
        col = N.mix(N.ramp(N.noise(N.scale(P, (1, 1, 0.25)), 60, 4), 0.3, 0.7), tuple(x * 0.6 for x in color), color)
        col = N.mix(N.math('MULTIPLY', edge, N.ramp(mid, 0.3, 0.62)), col, rgb(o.get('bare', 0x9aa0a4)))
        rough = o.get('rough', 0.38); height = N.math('ADD', N.math('MULTIPLY', fine, 0.3), mid); bump = 0.16
    elif kind == 'paint':
        ao = N.add('AmbientOcclusion', inside=True, samples=6); ao.inputs['Distance'].default_value = o.get('edge', 0.04)
        edge = N.ramp(N.math('SUBTRACT', 1, ao.outputs[1]), 0.3, 0.7)
        rust = o.get('rust', 0.5); rn = N.noise(P, o.get('rs', 5), 8, 0.68, 0.4)
        col = N.mix(N.ramp(big, 0.35, 0.7), tuple(x * o.get('tone', 0.72) for x in color), color)
        col = N.mix(N.math('MULTIPLY', edge, N.ramp(mid, 0.35, 0.6)), col, rgb(0x6f6a62))
        if 'mud' in o:  # ฝุ่นโคลนไล่จากล่างขึ้นบน
            sx = N.add('SeparateXYZ'); N.link(P, sx.inputs[0])
            col = N.mix(N.math('MULTIPLY', N.ramp(N.math('ADD', sx.outputs[1], N.math('MULTIPLY', mid, 0.3)), o['mud'] + 0.15, 0.3), 0.7), col, rgb(0x4d453a))
        k = N.ramp(N.math('ADD', rn, N.math('MULTIPLY', edge, 0.12)), 0.72 - rust * 0.3, 0.77 - rust * 0.3)
        col = N.mix(k, col, N.mix(N.ramp(mid, 0.35, 0.65), rgb(0x2a130a), rgb(0x7a3a17)))
        height = N.math('ADD', N.math('MULTIPLY', k, -1.2), N.math('MULTIPLY', mid, o.get('wave', 0.25))); rough = o.get('rough', 0.42); bump = 0.35; dist = 0.006
    elif kind == 'glass':
        col = N.mix(N.ramp(big, 0.3, 0.75), color, tuple(x * 1.3 + 0.006 for x in color)); rough = 0.08
        if o.get('broken'):
            vor = N.add('TexVoronoi', feature='DISTANCE_TO_EDGE'); vor.inputs['Scale'].default_value = 9; N.link(P, vor.inputs['Vector'])
            col = N.mix(N.ramp(vor.outputs[0], 0.03, 0.0), col, rgb(0xb8c4c8))
    elif kind == 'wood':
        g = N.noise(N.scale(P, o.get('dir', (8, 8, 0.7))), 6, 6, 0.7, 1.2); g2 = N.noise(N.scale(P, o.get('dir', (8, 8, 0.7))), 24, 3)
        col = N.mix(N.ramp(g, 0.3, 0.7), tuple(x * 0.35 for x in color), color); col = N.mix(N.math('MULTIPLY', N.ramp(g2, 0.5, 0.75), 0.5), col, tuple(x * 0.25 for x in color))
        height = N.math('ADD', g, N.math('MULTIPLY', g2, 0.6)); rough = o.get('rough', 0.78); bump = 0.6; dist = 0.006
    elif kind == 'concrete':
        col = N.mix(N.ramp(big, 0.3, 0.7), tuple(x * 0.6 for x in color), color); col = N.mix(N.math('MULTIPLY', N.ramp(fine, 0.52, 0.7), 0.5), col, tuple(x * 0.35 for x in color))
        st = N.noise(N.scale(P, (1, 0.12, 1)), 9, 4, 0.6); col = N.mix(N.math('MULTIPLY', N.ramp(st, 0.5, 0.72), 0.55), col, rgb(0x24221d))
        ao = N.add('AmbientOcclusion', inside=True, samples=6); ao.inputs['Distance'].default_value = 0.05
        col = N.mix(N.math('MULTIPLY', N.ramp(N.math('SUBTRACT', 1, ao.outputs[1]), 0.3, 0.6), N.ramp(mid, 0.45, 0.6)), col, tuple(min(1, x * 1.5) for x in color))
        height = N.math('ADD', N.math('MULTIPLY', fine, 0.6), N.math('ADD', mid, N.math('MULTIPLY', big, 0.5))); rough = 0.88; bump = 0.7; dist = 0.01
    elif kind in ('brick', 'plaster'):
        st = N.noise(N.scale(P, (1, 0.1, 1)), 5, 5, 0.65); rn = N.ramp(N.noise(P, 1.6, 6, 0.7, 0.5), 0.5, 0.62)
        if kind == 'brick':
            b = N.add('TexBrick', offset=0.5); b.inputs['Scale'].default_value = 1; b.inputs['Brick Width'].default_value = 0.23; b.inputs['Row Height'].default_value = 0.077; b.inputs['Mortar Size'].default_value = 0.007; b.inputs['Mortar Smooth'].default_value = 0.3
            b.inputs['Color1'].default_value = (*color, 1); b.inputs['Color2'].default_value = (*[x * 0.5 for x in color], 1); b.inputs['Mortar'].default_value = (0.2, 0.19, 0.17, 1); N.link(P, b.inputs['Vector'])
            pc = N.mix(N.ramp(fine, 0.3, 0.7), rgb(0x8c8474), rgb(0x6a6458)); k = N.math('MULTIPLY', rn, 0.85)
            col = N.mix(k, N.mix(0.5, b.outputs[0], N.mix(N.ramp(mid, 0.3, 0.7), tuple(x * 0.5 for x in color), color)), pc); height = N.math('ADD', N.math('MULTIPLY', b.outputs[1], -1.0), N.math('MULTIPLY', k, 0.9))
        else:
            col = N.mix(N.ramp(big, 0.3, 0.7), tuple(x * 0.72 for x in color), color); col = N.mix(N.math('MULTIPLY', rn, 0.7), col, rgb(0x55504a)); height = N.math('ADD', N.math('MULTIPLY', rn, -0.8), N.math('MULTIPLY', fine, 0.3))
        sep = N.add('SeparateXYZ'); N.link(P, sep.inputs[0]); foot = N.ramp(sep.outputs[1], 0.9, 0.0)
        col = N.mix(N.math('MULTIPLY', N.ramp(st, 0.48, 0.7), 0.65), col, rgb(0x1d1b18)); col = N.mix(N.math('MULTIPLY', foot, N.ramp(mid, 0.3, 0.6)), col, rgb(0x1f1d19)); rough = 0.9; bump = 0.9; dist = 0.008
    elif kind == 'room':
        # ห้องเปิดไฟหลังม่าน: แสงไล่จากหลอดด้านบน ม่านเป็นริ้ว ของเป็นเงา
        cu = N.noise(N.scale(P, (1, 0.03, 1)), 9, 3, 0.6); bl = N.noise(N.scale(P, (1, 0.5, 1)), 3.2, 2)
        col = N.mix(N.ramp(cu, 0.3, 0.72), tuple(x * 0.35 for x in color), color); col = N.mix(N.ramp(bl, 0.56, 0.5), N.mix(0.82, col, (0.02, 0.012, 0.008)), col); rough = 0.4
    elif kind == 'light':
        col = color; rough = 0.3
    elif kind == 'crack':
        vor = N.add('TexVoronoi', feature='DISTANCE_TO_EDGE'); vor.inputs['Scale'].default_value = 6.5
        ns = N.add('TexNoise'); ns.inputs['Scale'].default_value = 9; N.link(P, ns.inputs['Vector']); wv = N.add('VectorMath', operation='MULTIPLY_ADD'); N.link(ns.outputs[1], wv.inputs[0]); wv.inputs[1].default_value = (0.16, 0.16, 0.16); N.link(P, wv.inputs[2]); N.link(wv.outputs[0], vor.inputs['Vector'])
        k = N.math('MAXIMUM', N.ramp(vor.outputs[0], 0.012, 0.05), N.ramp(big, 0.52, 0.44))
        rock = N.mix(N.ramp(mid, 0.3, 0.7), tuple(x * 0.4 for x in color), color)
        col = N.mix(k, rgb(o.get('hot', 0xff5a10)), rock); height = N.math('ADD', N.math('MULTIPLY', k, 1.4), mid); rough = 0.7; bump = 1.0; dist = 0.02
    # คราบสกปรก + เลือด
    dirt = o.get('dirt', 0.5)
    if dirt and kind not in ('eye', 'crack', 'light', 'room'):
        col = N.mix(N.math('MULTIPLY', N.ramp(N.noise(P, 5.5, 6, 0.65), 0.46, 0.7), dirt), col, rgb(0x1f1a14))
    spl = N.math('ADD', N.math('MULTIPLY', N.noise(P, 13, 6, 0.62, 0.6), 0.75), N.math('MULTIPLY', N.noise(P, 60, 3), 0.25))
    bk = N.ramp(N.math('ADD', spl, N.math('MULTIPLY', bl, 0.42)), 0.73, 0.79)
    bk = N.math('MULTIPLY', bk, N.ramp(bl, 0.02, 0.12))
    wet = N.mix(N.ramp(N.noise(P, 26, 3), 0.35, 0.65), rgb(0x1a0202), rgb(o.get('bloodc', 0x4a0806)))
    col = N.mix(N.math('MULTIPLY', bk, 0.93), col, wet)
    # AO ฝังในสี
    ao = N.add('AmbientOcclusion', samples=10); ao.inputs['Distance'].default_value = o.get('ao', 0.16)
    if kind not in ('eye', 'light', 'room'): col = N.mix(1.0, col, N.mix(N.ramp(ao.outputs[1], 0.1, 0.85), (0.16, 0.13, 0.13), (1, 1, 1)), 'MULTIPLY')
    N.link(col, bs.inputs['Emission Color']) if not isinstance(col, tuple) else setattr(bs.inputs['Emission Color'], 'default_value', (*col, 1))
    bs.inputs['Emission Strength'].default_value = 1
    r = N.add('MapRange'); N.link(bk, r.inputs['Value']); r.inputs['To Min'].default_value = rough; r.inputs['To Max'].default_value = 0.22
    N.link(r.outputs[0], bs.inputs['Roughness'])
    if height is not None:
        b = N.add('Bump'); b.inputs['Strength'].default_value = bump; b.inputs['Distance'].default_value = dist
        N.link(height, b.inputs['Height']); N.link(b.outputs[0], bs.inputs['Normal'])
    return m


# ---------------------------------------------------------------- รวมชิ้น → low poly → bake → glb
def to_object(parts, name, mats):
    V = np.concatenate([p.v for p in parts]); F = []; M = []; o = 0
    for p in parts:
        F += [tuple(i + o for i in f) for f in p.f]; M += [mats[id(p.mat)][0]] * len(p.f); o += len(p.v)
    me = bpy.data.meshes.new(name); me.from_pydata([(a[0], -a[2], a[1]) for a in V], [], F)
    me.polygons.foreach_set('material_index', M); me.polygons.foreach_set('use_smooth', [True] * len(F))
    for k in ('tint', 'glow', 'blood'):
        a = me.attributes.new(k, 'FLOAT', 'POINT'); a.data.foreach_set('value', np.concatenate([getattr(p, k) for p in parts]).astype('f'))
    gi = me.attributes.new('item', 'INT', 'FACE'); gi.data.foreach_set('value', [getattr(p, 'item', 0) for p in parts for _ in p.f])
    r = me.attributes.new('rest', 'FLOAT_VECTOR', 'POINT'); r.data.foreach_set('vector', V.astype('f').ravel())
    me.update()
    ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob)
    W = np.concatenate([p.w for p in parts])
    for b in range(W.shape[1]):
        g = ob.vertex_groups.new(name=mh.BONES[b])
        for i in np.nonzero(W[:, b] > 0.004)[0]: g.add([int(i)], float(W[i, b]), 'REPLACE')
    for _, m in sorted(dict(mats.values()).items()): me.materials.append(m)  # หลายชิ้นใช้วัสดุเดียวกันได้ นับครั้งเดียว
    return ob


def only(ob):
    bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True); bpy.context.view_layer.objects.active = ob


def decimate(ob, tris):
    only(ob); bpy.ops.object.mode_set(mode='OBJECT')
    n = sum(len(p.vertices) - 2 for p in ob.data.polygons)
    if n > tris:
        m = ob.modifiers.new('d', 'DECIMATE'); m.ratio = tris / n; m.use_collapse_triangulate = True; bpy.ops.object.modifier_apply(modifier=m.name)
    else:
        m = ob.modifiers.new('t', 'TRIANGULATE'); bpy.ops.object.modifier_apply(modifier=m.name)


def arrays(ob):
    me = ob.data; me.calc_loop_triangles()
    nl = len(me.loops); uv = np.zeros(nl * 2, 'f'); me.uv_layers.active.data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
    vi = np.zeros(nl, 'i'); me.loops.foreach_get('vertex_index', vi)
    nr = np.zeros(nl * 3, 'f'); me.corner_normals.foreach_get('vector', nr); nr = nr.reshape(-1, 3)
    co = np.zeros(len(me.vertices) * 3, 'f'); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
    at = {}
    for k in ('tint', 'glow'):
        a = np.zeros(len(me.vertices), 'f'); me.attributes[k].data.foreach_get('value', a); at[k] = a
    W = np.zeros((len(me.vertices), len(mh.BONES)))
    for i, v in enumerate(me.vertices):
        for g in v.groups: W[i, g.group] = g.weight
    key = np.round(np.concatenate([vi[:, None], uv * 8192, nr * 24], 1)).astype(int)
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); inv = inv.ravel()
    t = np.zeros(len(me.loop_triangles) * 3, 'i'); me.loop_triangles.foreach_get('loops', t)
    idx = inv[t]; v = vi[first]
    p = co[v]; n = nr[first]
    j = np.argsort(-W[v], 1)[:, :4]; w = np.take_along_axis(W[v], j, 1); w /= np.maximum(w.sum(1, keepdims=True), 1e-6)
    q = np.floor(w * 255).astype(int); q[:, 0] += 255 - q.sum(1)
    toY = lambda a: np.stack([a[:, 0], a[:, 2], -a[:, 1]], 1)
    u = uv[first]; u = np.stack([u[:, 0], 1 - u[:, 1]], 1)
    col = np.stack([at['tint'][v], at['glow'][v], np.zeros(len(v))], 1)
    it = np.zeros(len(me.polygons), 'i'); me.attributes['item'].data.foreach_get('value', it)
    tp = np.zeros(len(me.loop_triangles), 'i'); me.loop_triangles.foreach_get('polygon_index', tp)
    return dict(item=it[tp], pos=toY(p), nor=toY(n), uv=np.clip(u, 0, 1), idx=idx, col=np.clip(col, 0, 1), joints=j, weights=q)


def bake(name, parts, h, out, tris=5200, lod=1500, size=1024, extrude=0.016):
    draft = bool(os.environ.get('DRAFT'))
    if draft: size = 512
    t0 = time.time()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene; s.render.engine = 'CYCLES'; s.cycles.samples = 6; s.cycles.use_denoising = False
    mats = {}
    for p in parts:
        if id(p.mat) not in mats: mats[id(p.mat)] = (len(mats), material(p.mat))
    hi = to_object(parts, 'hi', mats)
    lo = to_object(parts, 'lo', mats)
    decimate(lo, tris)
    only(lo); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(62), island_margin=0.004, area_weight=0.6)
    bpy.ops.uv.pack_islands(margin=0.004, rotate=True)
    bpy.ops.object.mode_set(mode='OBJECT')
    lo.data.materials.clear()
    img = {k: bpy.data.images.new(k, size, size, float_buffer=False, is_data=(k != 'col')) for k in ('col', 'nor', 'rgh')}
    bm = bpy.data.materials.new('bake'); bm.use_nodes = True; tn = bm.node_tree.nodes.new('ShaderNodeTexImage'); bm.node_tree.nodes.active = tn
    lo.data.materials.append(bm); lo.data.polygons.foreach_set('material_index', [0] * len(lo.data.polygons)); lo.data.update()
    bpy.ops.object.select_all(action='DESELECT'); hi.select_set(True); lo.select_set(True); bpy.context.view_layer.objects.active = lo
    for k, ty in (('col', 'EMIT'), ('nor', 'NORMAL'), ('rgh', 'ROUGHNESS')):
        tn.image = img[k]; s.cycles.samples = (4 if draft else 14) if k == 'col' else (1 if draft else 4)
        bpy.ops.object.bake(type=ty, use_selected_to_active=True, cage_extrusion=extrude, max_ray_distance=extrude * 2.6, margin=8, normal_space='TANGENT')
    from PIL import Image
    px = {}
    for k in img:
        a = np.zeros(size * size * 4, 'f'); img[k].pixels.foreach_get(a); px[k] = (np.clip(a.reshape(size, size, 4)[::-1, :, :3], 0, 1) * 255 + 0.5).astype('uint8')
    nr = px['nor'].copy(); nr[:, :, 2] = px['rgh'][:, :, 0]
    td = tempfile.mkdtemp()
    Image.fromarray(px['col']).save(f'{td}/c.webp', quality=80, method=6); Image.fromarray(nr).save(f'{td}/n.webp', quality=70, method=6)
    a0 = arrays(lo); decimate(lo, lod); a1 = arrays(lo)
    g = Glb()
    for n, a in (('lod0', a0), ('lod1', a1)): g.mesh(n, a['pos'], a['nor'], a['uv'], a['idx'], a['col'], a['joints'], a['weights'])
    g.image(f'{td}/c.webp'); g.image(f'{td}/n.webp')
    os.makedirs(out, exist_ok=True)
    g.save(f'{out}/{name}.glb', dict(joints=[[round(float(x), 5) for x in p] for p in h['joints']], rot=[[round(float(x), 5) for x in quat(R)] for R in h['rot']], height=round(float(h['height']), 4)))
    print(f"{name}: {len(a0['idx']) // 3} / {len(a1['idx']) // 3} tris, {os.path.getsize(f'{out}/{name}.glb') // 1024} KB, {time.time() - t0:.0f}s", flush=True)


def quat(M):
    from mathutils import Matrix
    q = Matrix([list(r) for r in M]).to_quaternion()
    return (q.x, q.y, q.z, q.w)


# ---------------------------------------------------------------- เสื้อผ้าและอุปกรณ์
def along(h, p, a, b):
    """ตำแหน่งตามกระดูก a→b (0..1)"""
    A, B = h['joints'][BI[a]], h['joints'][BI[b]]
    d = B - A
    return ((p.v - A) @ d) / (d @ d)


class Body:
    """ผู้ช่วยประกอบตัวละครหนึ่งตัว"""
    def __init__(self, skin, **k):
        self.h = mh.human(**k); self.skin = skin; self.parts = []; self.cover = []
        self.J = {b: self.h['joints'][i] for b, i in BI.items()}
        self.body = body_part(self.h, 'body', skin)
        v = self.body.v
        # เลือดรอบปาก คอ มือ
        hd = self.J['head']
        mouth = np.array([0, hd[1] - 0.0, hd[2] + 0.1])
        b = np.exp(-(((v - mouth) / [0.075, 0.11, 0.09]) ** 2).sum(1)) * 1.25
        for s in 'lr': b += np.clip((np.abs(v[:, 0]) - (abs(self.J[f'hand_{s}'][0]) - 0.03)) / 0.14, 0, 1) * 0.35
        self.body.blood = np.clip(b + 0.12, 0, 1)

    def eyes(self, color, glow=0.0):
        for g in ('helper-l-eye', 'helper-r-eye'): self.parts.append(body_part(self.h, g, ('eye', color), glow=glow))

    def teeth(self):
        for g in ('helper-upper-teeth', 'helper-lower-teeth'): self.parts.append(body_part(self.h, g, ('bone', 0xa89a78)))

    def wrap(self, mat, off, smooth, mask, tint=0.0, blood=0.15, tear=0.0, seed=1, rim=0.01, hide=True, src='helper-tights'):
        """เสื้อผ้าจากผิวตัว: ขยายตามแนวตั้งฉาก เกลี่ยให้เป็นผ้า แล้วฉีกขาดตาม noise"""
        p = body_part(self.h, src, mat, tint=tint)
        if tear or src != 'helper-tights': p.subdiv()
        base = p.v.copy()
        m = mask(p)
        p.smooth(smooth)
        n = p.normals()
        o = off(p) if callable(off) else off
        wr = noise3(base, 11, seed) * 0.5 + noise3(base, 23, seed + 3) * 0.3
        p.v = p.v + n * ((np.asarray(o) * (0.75 + wr * 0.6))[..., None] if not np.isscalar(o) else (o * (0.75 + wr * 0.6))[:, None])
        hole = np.zeros(len(p.v), bool)
        if tear:
            t = noise3(base, 6, seed + 9) * 0.62 + noise3(base * [1, 0.6, 1], 26, seed + 5) * 0.38
            hole = t > 1 - tear
        p.blood = np.clip(blood * 0.45 + (noise3(base, 4, seed + 2) - 0.35) * blood * 1.3 + (np.exp(-((base[:, 1] - self.J['neck_01'][1]) / 0.22) ** 2) * blood * 0.8), 0, 1)
        k = m & ~hole
        if hide: self.cover.append(base[k])
        p.keep(k)
        if tear: p.islands(0.06)
        p.rim(rim)
        self.parts.append(p)
        return p

    def torso(self, sleeve, bottom, neck=0.02):
        """mask เสื้อ: sleeve = ความยาวแขน (0 กุด .. 1 ศอก .. 2 ข้อมือ) bottom = ระดับชายเสื้อ"""
        def f(p):
            x = np.abs(p.v[:, 0]); y = p.v[:, 1]; sh = abs(self.J['upperarm_l'][0]); el = abs(self.J['lowerarm_l'][0]); wr = abs(self.J['hand_l'][0])
            lim = sh - 0.03 + (el - sh + 0.03) * min(sleeve, 1) + (wr - el) * max(0, sleeve - 1)
            r = np.hypot(x, p.v[:, 2] - self.J['neck_01'][2])
            return (y > bottom) & (x < lim) & ~((r < 0.07 + neck) & (y > self.J['neck_01'][1] - 0.035 - neck * 1.3))
        return f

    def legs(self, top, length):
        """mask กางเกง: length 0 = ขาหนีบ 1 = เข่า 2 = ข้อเท้า"""
        def f(p):
            y = p.v[:, 1]; kn = self.J['calf_l'][1]; hp = self.J['thigh_l'][1]; an = self.J['foot_l'][1]
            lim = hp - (hp - kn) * min(length, 1) - (kn - an) * max(0, length - 1)
            return (y < top) & (y > lim) & (np.abs(p.v[:, 0]) < 0.45)
        return f

    def shoes(self, mat, top=0.12, off=0.012):
        """รองเท้า: เปลือกนูนรอบเท้า (ไม่เห็นนิ้ว) + ข้อรองเท้า"""
        src = body_part(self.h, 'body', mat); base = src.v.copy()
        for sg in (1, -1):
            m = (base[:, 1] < 0.085) & (base[:, 0] * sg > 0)
            bm = bmesh.new()
            for v in base[m]: bm.verts.new(v)
            r = bmesh.ops.convex_hull(bm, input=bm.verts)
            bmesh.ops.delete(bm, geom=list({e for e in r['geom_interior'] + r['geom_unused'] if isinstance(e, bmesh.types.BMVert)}), context='VERTS')
            bmesh.ops.dissolve_limit(bm, angle_limit=0.12, verts=bm.verts, edges=bm.edges)
            bmesh.ops.triangulate(bm, faces=bm.faces)
            bmesh.ops.subdivide_edges(bm, edges=bm.edges, cuts=2, use_grid_fill=True)
            bm.verts.index_update(); v = np.array([x.co[:] for x in bm.verts]); f = [tuple(x.index for x in q.verts) for q in bm.faces]; bm.free()
            from mathutils import kdtree
            ix = np.nonzero(m)[0]; t = kdtree.KDTree(len(ix))
            for i, k in enumerate(ix): t.insert(base[k], i)
            t.balance(); w = np.array([src.w[ix[t.find(x)[1]]] for x in v])
            p = Part(v, f, w, mat); p.smooth(3, 0.5); p.v = p.v + p.normals() * (off + 0.004); p.v[:, 1] = np.maximum(p.v[:, 1], 0.002); p.blood[:] = 0.15
            self.parts.append(p)
            sole = Part(p.v.copy(), p.f, p.w.copy(), ('rubber', 0x14120f, dict(dirt=0.7))); c = sole.v.mean(0); sole.v = c + (sole.v - c) * [1.07, 1, 1.05]; sole.v[:, 1] = np.clip(sole.v[:, 1], 0.0, 0.021)
            self.parts.append(sole)
        if top > 0.1:
            p = src; m = (base[:, 1] < top) & (base[:, 1] > 0.05); p.smooth(8, 0.6); p.v = p.v + p.normals() * off; p.blood[:] = 0.15
            self.parts.append(p.keep(m).rim(0.01))
        self.cover.append(base[base[:, 1] < max(top, 0.1) - 0.02])

    def gloves(self, mat, off=0.004):
        p = body_part(self.h, 'body', mat); wr = abs(self.J['hand_l'][0]) - 0.07
        m = np.abs(p.v[:, 0]) > wr; base = p.v[m]
        p.keep(m); p.v = p.v + p.normals() * off; self.cover.append(base); self.parts.append(p.rim(0.006))

    def scalp(self, p, front=0.0, back=0.16):
        top = self.h['height']; z0 = self.J['head'][2]; y = p.v[:, 1]; z = p.v[:, 2]
        # แนวผมลาดจากหน้าผากลงท้ายทอย
        line = top - 0.052 - front - np.clip((z0 + 0.055 - z) / 0.11, 0, 1) * (back - 0.052)
        return y > line

    def hair(self, color, thick=0.012, front=0.0, back=0.16, bald=0.0, seed=3):
        p = body_part(self.h, 'body', ('hair', color, dict(dirt=0.3)))
        m = self.scalp(p, front, back); base = p.v.copy()
        if bald: m &= (noise3(base, 24, seed) * 0.6 + noise3(base, 55, seed) * 0.4) > bald
        k = noise3(base, 60, seed) * 0.8 + noise3(base, 130, seed) * 0.5
        p.v = p.v + p.normals() * (thick * (0.45 + k))[:, None]
        self.parts.append(p.keep(m).rim(0.008))

    def long_hair(self, color, bottom, seed=2, spread=0.0):
        p = body_part(self.h, 'helper-hair', ('hair', color, dict(dirt=0.3)))
        v = p.v; z0 = self.J['head'][2]
        ang = np.arctan2(v[:, 0], -(v[:, 2] - z0))
        m = (v[:, 1] > bottom + noise3(v * [1, 0, 1], 40, seed) * 0.12) & ~((v[:, 1] < self.h['height'] - 0.055) & (np.abs(ang) > 2.25))
        lowk = np.clip((self.J['neck_01'][1] + 0.05 - v[:, 1]) / 0.3, 0, 1)
        p.v = p.v + p.normals() * (0.006 + noise3(v * [1, 0.2, 1], 50, seed) * 0.014 + lowk * spread)[:, None]
        p.w = p.w * (1 - lowk[:, None]) + rigid({'spine_03': 1}, len(p.v)) * lowk[:, None]
        hw = rigid('head', len(p.v)); p.w = hw * (1 - lowk[:, None]) + p.w * lowk[:, None]
        self.parts.append(p.keep(m).rim(0.01))

    def wounds(self, n, seed=1, size=0.05):
        """หลุมแผลเห็นเนื้อ: บุ๋มผิวแล้วใส่วัสดุเนื้อ"""
        r = np.random.default_rng(seed); b = self.body; f = [x for x in b.f]
        pick = [i for i in range(len(b.v)) if b.v[i, 1] > 0.3 and b.v[i, 1] < self.J['neck_01'][1] + 0.02]
        nr = b.normals(); hit = np.zeros(len(b.v))
        for _ in range(n):
            c = b.v[r.choice(pick)]; s = size * r.uniform(0.6, 1.5)
            d = np.linalg.norm((b.v - c) * [1, r.uniform(0.5, 1.4), 1], axis=1) + noise3(b.v, 40, seed) * s * 0.5
            hit = np.maximum(hit, np.clip(1.25 - d / s, 0, 1))
        b.v = b.v - nr * (np.clip(hit, 0, 0.6) * 0.022)[:, None]
        b.blood = np.clip(b.blood + hit * 0.9, 0, 1)
        fl = [x for x in f if min(hit[i] for i in x) > 0.28]; fs = set(fl)
        if fl:
            q = Part(b.v.copy(), fl, b.w.copy(), ('flesh', 0x7a1510)); q.blood = b.blood * 0.3
            self.parts.append(q.keep(np.ones(len(b.v), bool)))
            b.f = [x for x in f if x not in fs]

    def finish(self):
        """ตัดผิวที่เสื้อบังมิดทิ้ง ประหยัดสามเหลี่ยม"""
        from mathutils import kdtree
        b = self.body
        if self.cover:
            C = np.concatenate(self.cover); t = kdtree.KDTree(len(C))
            for i, c in enumerate(C): t.insert(c, i)
            t.balance()
            d = np.array([t.find(v)[2] for v in b.v])
            cov = d < 0.022
            # ผิวที่ใกล้ขอบผ้า ดันเข้าในกันทะลุ
            b.v = b.v - b.normals() * np.where(d < 0.035, 0.007, 0)[:, None]
            b.f = [f for f in b.f if not all(cov[i] for i in f)]
            b.keep(np.ones(len(b.v), bool))
        self.parts.append(b)
        return self.parts

    def at(self, bone, dx=0, dy=0, dz=0): return self.J[bone] + np.array([dx, dy, dz])
