"""ชุดของแข็ง (อาวุธ ของเก็บ ของในฉาก รถ): หลายชิ้นใช้ texture แผ่นเดียวกัน
ใช้: python sets.py <โฟลเดอร์ผลลัพธ์> <ชื่อชุด>"""
import sys, os, math, time, tempfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np, bpy
from characters import *


def low_object(ps, dx, name, mats, budget):
    """รุ่นเหลี่ยมน้อย: ชิ้นพื้นฐานสร้างใหม่ ชิ้นผิวโค้งอิสระค่อยบีบทีละชิ้น"""
    obs = []
    for i, p in enumerate(ps):
        q = p
        if hasattr(p, 'low') and np.array_equal(p.v0 + [dx, 0, 0], p.v): q = p.low(); q.v = q.v + [dx, 0, 0]; q.item = p.item
        o = to_object([q], f'{name}{i}', {**mats, id(q.mat): mats[id(p.mat)]}); n = sum(len(f.vertices) - 2 for f in o.data.polygons)
        decimate(o, n if q is not p or n < 400 else max(300, int(n * 0.3))); obs.append(o)
    bpy.ops.object.select_all(action='DESELECT'); [o.select_set(True) for o in obs]; bpy.context.view_layer.objects.active = obs[0]
    if len(obs) > 1: bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active; n = len(o.data.polygons); cap = int(budget * 1.9)
    if n > cap: decimate(o, cap)
    only(o); bpy.ops.object.shade_smooth_by_angle(angle=math.radians(48)); print("low", name, n, "->", len(o.data.polygons), flush=True)
    return o


def bake_set(name, items, out, size, extrude=0.008, mats_only=False):
    """items: {ชื่อ: (ชิ้นส่วน, จำนวนสามเหลี่ยมสูงสุด, extras)}"""
    t0 = time.time(); draft = bool(os.environ.get('DRAFT')); size = size // 2 if draft else size
    bpy.ops.wm.read_factory_settings(use_empty=True); s = bpy.context.scene; s.render.engine = 'CYCLES'; s.cycles.use_denoising = False
    mats = {}; names = list(items); hi_all, lo_all = [], []; x = 0.0; off = []
    for k, n in enumerate(names):
        ps = items[n][0]; V = np.concatenate([p.v for p in ps]); x += -V[:, 0].min() + 0.8; off.append(x)
        for p in ps:
            if repr(p.mat) not in mats: mats[repr(p.mat)] = (len(mats), material(p.mat))
            p.item = k; p.v = p.v + [x, 0, 0]
        x += V[:, 0].max() + 0.8
        by = {id(p.mat): mats[repr(p.mat)] for p in ps}
        # to_object ต้องการวัสดุครบชุดเพื่อให้ index ตรงกันหลังรวม
        allm = dict(by); [allm.setdefault('k%d' % i, (i, m)) for i, m in mats.values()]; allm = dict(sorted(allm.items(), key=lambda q: q[1][0]))
        h = to_object(ps, 'h' + n, allm); l = low_object(ps, x, 'l' + n, allm, items[n][1]); hi_all.append(h); lo_all.append(l)

    def join(obs):
        bpy.ops.object.select_all(action='DESELECT'); [o.select_set(True) for o in obs]; bpy.context.view_layer.objects.active = obs[0]; bpy.ops.object.join(); return bpy.context.view_layer.objects.active
    hi, lo = join(hi_all), join(lo_all)
    only(lo); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(50), island_margin=0.0015, area_weight=0.4)
    bpy.ops.uv.average_islands_scale(); bpy.ops.uv.pack_islands(margin=0.0015, rotate=True); bpy.ops.object.mode_set(mode='OBJECT')
    lo.data.materials.clear(); bm = bpy.data.materials.new('bake'); bm.use_nodes = True; tn = bm.node_tree.nodes.new('ShaderNodeTexImage'); bm.node_tree.nodes.active = tn
    lo.data.materials.append(bm); lo.data.polygons.foreach_set('material_index', [0] * len(lo.data.polygons)); lo.data.update()
    bpy.ops.object.select_all(action='DESELECT'); hi.select_set(True); lo.select_set(True); bpy.context.view_layer.objects.active = lo
    px = {}
    for k, ty in (('col', 'EMIT'), ('nor', 'NORMAL'), ('rgh', 'ROUGHNESS')):
        if os.environ.get('GEO'): px[k] = np.full((64, 64, 3), 150 if k != 'nor' else 128, 'uint8'); continue  # ดูแต่รูปทรง
        im = bpy.data.images.new(k, size, size, is_data=(k != 'col')); tn.image = im; s.cycles.samples = (4 if draft else 12) if k == 'col' else (1 if draft else 4)
        bpy.ops.object.bake(type=ty, use_selected_to_active=True, cage_extrusion=extrude, max_ray_distance=extrude * 2.5, margin=4, normal_space='TANGENT')
        a = np.zeros(size * size * 4, 'f'); im.pixels.foreach_get(a); px[k] = (np.clip(a.reshape(size, size, 4)[::-1, :, :3], 0, 1) * 255 + 0.5).astype('uint8')
    from PIL import Image
    nr = px['nor'].copy(); nr[:, :, 2] = px['rgh'][:, :, 0]; td = tempfile.mkdtemp()
    Image.fromarray(px['col']).save(f'{td}/c.webp', quality=78, method=6); Image.fromarray(nr).save(f'{td}/n.webp', quality=66, method=6)
    a = arrays(lo); g = Glb(); tot = 0; tri = a['idx'].reshape(-1, 3)
    for k, n in enumerate(names):
        t = tri[a['item'] == k]; u, inv = np.unique(t, return_inverse=True); inv = inv.ravel(); tot += len(t)
        g.mesh(n, a['pos'][u] - [off[k], 0, 0], a['nor'][u], a['uv'][u], inv, a['col'][u])
    g.image(f'{td}/c.webp'); g.image(f'{td}/n.webp'); os.makedirs(out, exist_ok=True)
    g.save(f'{out}/{name}.glb', dict(items={n: (items[n][2] if len(items[n]) > 2 else {}) for n in names}))
    print(f"{name}: {len(names)} ชิ้น {tot} tris, {os.path.getsize(f'{out}/{name}.glb') // 1024} KB, {time.time() - t0:.0f}s", flush=True)


def bake_facades(F, out, W, H, px=680, cols=3):
    """หน้าตึกหลายแบบลงแผ่นเดียว: สี + แสงหน้าต่าง (alpha) และ normal/roughness"""
    t0 = time.time(); px = px // 2 if os.environ.get('DRAFT') else px; ph = round(px * H / W); names = list(F); rows = -(-len(names) // cols)
    bpy.ops.wm.read_factory_settings(use_empty=True); s = bpy.context.scene; s.render.engine = 'CYCLES'; s.cycles.use_denoising = False
    full = {k: np.zeros((ph * rows, px * cols, 3), 'uint8') for k in ('EMIT', 'NORMAL', 'ROUGHNESS', 'GLOW')}; cache = {}
    for i, n in enumerate(names):
        ps = F[n]; [cache.setdefault(repr(p.mat), material(p.mat)) for p in ps]; use = list({repr(p.mat): p.mat for p in ps}); idx = {id(p.mat): (use.index(repr(p.mat)), cache[repr(p.mat)]) for p in ps}
        hi = to_object(ps, n, idx)
        me = bpy.data.meshes.new('p'); me.from_pydata([(-W / 2, 0, 0), (W / 2, 0, 0), (W / 2, 0, H), (-W / 2, 0, H)], [], [(0, 1, 2, 3)]); me.uv_layers.new().data.foreach_set('uv', [0, 0, 1, 0, 1, 1, 0, 1])
        lo = bpy.data.objects.new('p', me); s.collection.objects.link(lo); bm = bpy.data.materials.new('b'); bm.use_nodes = True; tn = bm.node_tree.nodes.new('ShaderNodeTexImage'); bm.node_tree.nodes.active = tn; me.materials.append(bm)
        lo.matrix_world = hi.matrix_world.copy(); R0, C0 = (i // cols) * ph, (i % cols) * px
        for ty in ('EMIT', 'NORMAL', 'ROUGHNESS', 'GLOW'):
            if ty == 'GLOW':
                gm = bpy.data.materials.new('g'); gm.use_nodes = True; nt = gm.node_tree; nt.nodes.clear(); a = nt.nodes.new('ShaderNodeAttribute'); a.attribute_name = 'glow'; e = nt.nodes.new('ShaderNodeEmission'); o = nt.nodes.new('ShaderNodeOutputMaterial'); nt.links.new(a.outputs['Fac'], e.inputs[0]); nt.links.new(e.outputs[0], o.inputs[0])
                for k in range(len(hi.data.materials)): hi.data.materials[k] = gm
            im = bpy.data.images.new('i', px, ph, is_data=(ty != 'EMIT')); tn.image = im; s.cycles.samples = (4 if os.environ.get('DRAFT') else 16) if ty == 'EMIT' else 4
            bpy.ops.object.select_all(action='DESELECT'); hi.select_set(True); lo.select_set(True); bpy.context.view_layer.objects.active = lo
            bpy.ops.object.bake(type='EMIT' if ty == 'GLOW' else ty, use_selected_to_active=True, cage_extrusion=0.9, max_ray_distance=2, margin=0, normal_space='TANGENT')
            a = np.zeros(px * ph * 4, 'f'); im.pixels.foreach_get(a); full[ty][R0:R0 + ph, C0:C0 + px] = (np.clip(a.reshape(ph, px, 4)[::-1, :, :3], 0, 1) * 255 + 0.5).astype('uint8')
        bpy.data.objects.remove(hi); bpy.data.objects.remove(lo)
    from PIL import Image
    os.makedirs(out, exist_ok=True); nr = full['NORMAL'].copy(); nr[:, :, 2] = full['ROUGHNESS'][:, :, 0]
    Image.fromarray(full['EMIT']).save(f'{out}/facade.webp', quality=74, method=6); Image.fromarray(nr).save(f'{out}/facade_n.webp', quality=62, method=6); Image.fromarray(full['GLOW'][:, :, 0]).resize((px * cols // 2, ph * rows // 2)).save(f'{out}/facade_e.webp', quality=70)
    print('facades', names, f'{time.time() - t0:.0f}s', flush=True)


# ---------------------------------------------------------------- ตัวช่วยสั้น ๆ
P0 = 'pelvis'


def B(w, h, d, x, y, z, m, r=(0, 0, 0), b=0.0, seg=2, **k): return prim('box', (w, h, d), (x, y, z), P0, m, rot=r, bevel=b or min(w, h, d) * 0.14, seg=seg, **k)
def R(r, L, x, y, z, m, sides=12, b=0.0, taper=1, **k): return prim('cyl', (r * 2, L, r * 2), (x, y, z), P0, m, rot=(math.pi / 2, 0, 0), sides=sides, taper=taper, bevel=b, **k)
def C(r, h, x, y, z, m, sides=16, b=0.0, taper=1, rot=(0, 0, 0), **k): return prim('cyl', (r * 2, h, r * 2), (x, y, z), P0, m, rot=rot, sides=sides, taper=taper, bevel=b, **k)
def S(r, x, y, z, m, sy=1, sub=3, **k): return prim('ball', (r * 2, r * 2 * sy, r * 2), (x, y, z), P0, m, sub=sub, **k)
def T(pts, r, m, sides=8, **k): return tube(pts, r, P0, m, sides=sides, **k)


@keep_low
def prof(pts, w, x, m, b=0.004, taper=None, **k):
    """รูปตัดด้านข้าง (z,y) ยืดเป็นแผ่นหนา w"""
    bm = bmesh.new(); n = len(pts); L = [bm.verts.new((-w / 2, y, z)) for z, y in pts]; Q = [bm.verts.new((w / 2, y, z)) for z, y in pts]
    bm.faces.new(L); bm.faces.new(Q[::-1])
    for i in range(n): bm.faces.new((L[i], Q[i], Q[(i + 1) % n], L[(i + 1) % n])[::-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if b: bmesh.ops.bevel(bm, geom=list(bm.edges), offset=b, segments=2, affect='EDGES', profile=0.6, clamp_overlap=True)
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4]); bm.verts.index_update()
    v = np.array([q.co[:] for q in bm.verts]); f = [tuple(q.index for q in p.verts) for p in bm.faces]; bm.free()
    return Part(v + [x, 0, 0], f, rigid(P0, len(v)), m, **k)


# ---------------------------------------------------------------- อาวุธ: +z = ปากกระบอก, จุด 0 = ด้ามจับ
def weapons():
    st = ('steel', 0x2b2e31, dict(dirt=0.15, ao=0.05)); dk = ('steel', 0x17191b, dict(dirt=0.15, rough=0.5, ao=0.05)); pl = ('rubber', 0x1c1d1e, dict(dirt=0.25, ao=0.05)); wd = ('wood', 0x8a4a22, dict(rough=0.42, ao=0.05, dirt=0.3))
    cr = ('steel', 0xa9aeb2, dict(dirt=0.15, rough=0.25, ao=0.05)); tan = ('rubber', 0x6a5a40, dict(dirt=0.3, ao=0.05)); gr = ('steel', 0x3d4432, dict(dirt=0.25, rough=0.55, ao=0.05)); red = ('paint', 0xa3161a, dict(rust=0.25, edge=0.012, ao=0.05, rs=14)); brass = ('steel', 0xb58a3a, dict(dirt=0.1, ao=0.04))
    W = {}
    grip = lambda m=pl, z=-0.005: prof([(z - 0.022, 0.02), (z + 0.03, 0.02), (z + 0.012, -0.095), (z - 0.045, -0.095)], 0.034, 0, m, 0.008)
    guard = lambda z=0.05, m=dk: T([(0, 0.012, z - 0.03), (0, -0.026, z - 0.02), (0, -0.03, z + 0.02), (0, 0.012, z + 0.032)], 0.0035, m, 5)
    W['m4'] = ([prof([(-0.07, 0.085), (0.17, 0.085), (0.17, 0.02), (0.1, 0.012), (-0.07, 0.02)], 0.042, 0, dk, 0.006), B(0.036, 0.02, 0.42, 0, 0.1, 0.13, dk), grip(), guard(),
                prof([(0.075, 0.02), (0.14, 0.02), (0.165, -0.09), (0.185, -0.155), (0.122, -0.16), (0.1, -0.09)], 0.026, 0, st, 0.005),
                B(0.052, 0.056, 0.24, 0, 0.058, 0.295, pl, b=0.012, seg=3), *[B(0.058, 0.007, 0.011, 0, 0.058 + e * 0.031, 0.2 + i * 0.024, dk) for i in range(9) for e in (-1, 1)],
                R(0.0095, 0.24, 0, 0.06, 0.5, dk), R(0.0145, 0.055, 0, 0.06, 0.63, st, b=0.003), B(0.012, 0.05, 0.02, 0, 0.1, 0.43, dk),
                R(0.015, 0.13, 0, 0.055, -0.13, dk), prof([(-0.15, 0.085), (-0.3, 0.092), (-0.3, -0.035), (-0.275, -0.035), (-0.2, 0.03), (-0.15, 0.035)], 0.034, 0, pl, 0.008),
                R(0.021, 0.07, 0, 0.14, 0.05, dk, b=0.004), R(0.016, 0.074, 0, 0.14, 0.05, ('glass', 0x30120e)), B(0.02, 0.03, 0.045, 0, 0.118, 0.05, dk), C(0.016, 0.07, 0, 0.005, 0.33, pl, b=0.004),
                R(0.013, 0.1, 0.035, 0.065, 0.38, dk, b=0.003), R(0.0105, 0.012, 0.035, 0.065, 0.433, ('light', 0xfff2d0), glow=0.9)], 1500)
    W['mp5'] = ([prof([(-0.1, 0.085), (0.2, 0.085), (0.2, 0.03), (-0.1, 0.02)], 0.044, 0, dk, 0.008), grip(), guard(), R(0.013, 0.16, 0, 0.095, 0.28, dk),
                 prof([(0.1, 0.03), (0.15, 0.03), (0.165, -0.07), (0.2, -0.165), (0.155, -0.18), (0.118, -0.075)], 0.024, 0, st, 0.005), prof([(0.19, 0.085), (0.36, 0.08), (0.36, 0.028), (0.19, 0.02)], 0.052, 0, pl, 0.014),
                 R(0.011, 0.1, 0, 0.055, 0.41, dk), R(0.016, 0.03, 0, 0.055, 0.455, st), B(0.01, 0.04, 0.014, 0, 0.1, 0.35, dk), B(0.012, 0.012, 0.22, 0.014, 0.065, -0.2, st), B(0.012, 0.012, 0.22, -0.014, 0.065, -0.2, st), prof([(-0.3, 0.09), (-0.325, 0.09), (-0.325, -0.03), (-0.3, -0.03)], 0.032, 0, pl, 0.008), R(0.014, 0.03, 0, 0.105, -0.03, dk)], 1200)
    W['spas'] = ([prof([(-0.1, 0.09), (0.18, 0.09), (0.18, 0.015), (-0.1, 0.015)], 0.048, 0, st, 0.008), grip(), guard(0.055), R(0.0155, 0.56, 0, 0.078, 0.44, dk, 14), R(0.0175, 0.5, 0, 0.038, 0.41, st, 14), prof([(0.22, 0.082), (0.43, 0.08), (0.43, 0.012), (0.22, 0.008)], 0.056, 0, pl, 0.012), *[B(0.06, 0.05, 0.007, 0, 0.045, 0.25 + i * 0.022, pl) for i in range(8)],
                  *[B(0.032, 0.008, 0.016, 0, 0.1, 0.3 + i * 0.045, dk) for i in range(8)], R(0.0215, 0.03, 0, 0.078, 0.715, st), prof([(-0.1, 0.085), (-0.34, 0.06), (-0.34, -0.05), (-0.3, -0.05), (-0.1, 0.025)], 0.036, 0, pl, 0.01), *[R(0.0105, 0.06, 0.032, 0.045 + (i % 2) * 0.0, -0.06 + i * 0.027, ('rubber', 0xa01818), rot=(0, 0, 0)) if False else C(0.0105, 0.06, 0.034, 0.05, -0.06 + i * 0.027, ('rubber', 0xa01818, dict(ao=0.03)), 8) for i in range(6)]], 1500)
    W['ak'] = ([prof([(-0.09, 0.075), (-0.05, 0.095), (0.17, 0.09), (0.17, 0.02), (-0.09, 0.02)], 0.04, 0, st, 0.006), grip(wd), guard(), prof([(0.085, 0.02), (0.145, 0.02), (0.165, -0.05), (0.215, -0.13), (0.245, -0.16), (0.195, -0.2), (0.15, -0.14), (0.11, -0.06)], 0.026, 0, st, 0.005),
                prof([(0.18, 0.06), (0.37, 0.055), (0.37, 0.018), (0.18, 0.012)], 0.05, 0, wd, 0.012), prof([(0.19, 0.098), (0.35, 0.092), (0.35, 0.068), (0.19, 0.068)], 0.04, 0, wd, 0.01), R(0.011, 0.34, 0, 0.055, 0.53, dk), R(0.0105, 0.26, 0, 0.088, 0.42, st), B(0.014, 0.05, 0.02, 0, 0.085, 0.63, dk), R(0.015, 0.04, 0, 0.055, 0.71, st), B(0.02, 0.018, 0.06, 0, 0.1, 0.17, dk),
                prof([(-0.085, 0.07), (-0.34, 0.045), (-0.35, -0.065), (-0.32, -0.065), (-0.085, 0.022)], 0.036, 0, wd, 0.01), B(0.02, 0.01, 0.03, 0.028, 0.07, 0.04, cr)], 1400)
    W['awm'] = ([prof([(-0.3, 0.06), (-0.05, 0.055), (0.34, 0.05), (0.34, 0.01), (0.05, 0.0), (-0.1, -0.03), (-0.3, -0.06)], 0.046, 0, tan, 0.01), grip(tan), guard(), B(0.03, 0.055, 0.07, 0, -0.02, 0.13, dk), R(0.0165, 0.3, 0, 0.072, 0.1, st), R(0.0125, 0.62, 0, 0.072, 0.55, dk, 14), B(0.036, 0.032, 0.08, 0, 0.072, 0.88, st, b=0.007), R(0.021, 0.26, 0, 0.138, 0.06, dk, 14), R(0.03, 0.06, 0, 0.138, 0.2, dk, 14, taper=1.1, b=0.003), R(0.0265, 0.045, 0, 0.138, -0.08, dk, 14, b=0.003), R(0.0265, 0.064, 0, 0.138, 0.201, ('glass', 0x1a2a5a), 14), C(0.011, 0.03, 0, 0.165, 0.06, dk), B(0.02, 0.03, 0.02, 0, 0.11, 0.0, dk), B(0.02, 0.03, 0.02, 0, 0.11, 0.12, dk), T([(0.02, 0.07, -0.02), (0.05, 0.055, -0.03)], 0.005, cr, 6), S(0.009, 0.053, 0.052, -0.03, dk, sub=2), B(0.03, 0.018, 0.11, 0, 0.068, -0.2, tan), B(0.05, 0.13, 0.025, 0, -0.005, -0.31, pl, b=0.008), *[T([(s * 0.015, 0.02, 0.32), (s * 0.05, -0.0, 0.52)], 0.006, dk, 6) for s in (1, -1)]], 1500)
    W['m249'] = ([prof([(-0.12, 0.095), (0.26, 0.09), (0.26, 0.0), (-0.12, 0.01)], 0.07, 0, gr, 0.008), grip(), guard(), B(0.15, 0.14, 0.15, 0.03, -0.075, 0.16, ('cloth', 0x4a4a34, dict(fold=20, depth=0.008, ao=0.06)), b=0.022), B(0.075, 0.02, 0.2, 0, 0.1, 0.12, dk), *[R(0.006, 0.05, 0.045 + i * 0.012, 0.055 - i * i * 0.004, 0.16, brass, 7) for i in range(7)], R(0.014, 0.46, 0, 0.065, 0.55, dk, 14), R(0.027, 0.2, 0, 0.065, 0.42, dk, 10), *[B(0.06, 0.012, 0.016, 0, 0.065, 0.34 + i * 0.027, dk) for i in range(7)], R(0.02, 0.06, 0, 0.065, 0.79, st, b=0.003), R(0.012, 0.3, 0, 0.025, 0.42, st), T([(0, 0.09, 0.3), (0, 0.15, 0.3), (0, 0.15, 0.42), (0, 0.1, 0.43)], 0.007, pl, 6), *[T([(s * 0.02, 0.02, 0.6), (s * 0.04, 0.0, 0.38)], 0.007, st, 6) for s in (1, -1)], prof([(-0.11, 0.09), (-0.37, 0.085), (-0.37, -0.05), (-0.3, -0.045), (-0.11, 0.02)], 0.045, 0, pl, 0.012)], 1700)
    bb = ('wood', 0xb08a44, dict(rough=0.5, dir=(8, 8, 0.5), ao=0.06)); gold = ('steel', 0xc8962a, dict(rough=0.3, ao=0.05))
    W['bangfai'] = ([R(0.075, 0.94, 0, 0.1, 0.16, bb, 16, b=0.006), *[R(0.082, 0.04, 0, 0.1, z, ('cloth', 0xa81a20, dict(fold=30, depth=0.004, ao=0.05)), 16, b=0.005) for z in (-0.25, -0.05, 0.15, 0.35)], *[R(0.084, 0.015, 0, 0.1, z, gold, 16) for z in (-0.28, 0.6)], R(0.06, 0.1, 0, 0.1, 0.66, red, 16, taper=0.5, b=0.004), prim('cyl', (0.11, 0.16, 0.11), (0, 0.1, 0.72), P0, red, rot=(math.pi / 2, 0, 0), sides=14, taper=0.05), *[prof([(0.5 - i * 0.14, 0.17), (0.42 - i * 0.14, 0.17), (0.39 - i * 0.14, 0.24 - i * 0.008)], 0.012, 0, ('paint', 0x1f8a4c, dict(rust=0.1, ao=0.04)), 0.002) for i in range(5)], grip(wd), prof([(0.27, 0.03), (0.33, 0.03), (0.325, -0.08), (0.28, -0.08)], 0.036, 0, wd, 0.008), guard(0.055)], 1500)
    tank = ('paint', 0x8a2418, dict(rust=0.55, edge=0.02, ao=0.06, rs=10))
    W['flame'] = ([prof([(-0.1, 0.07), (0.22, 0.07), (0.22, 0.02), (-0.1, 0.02)], 0.046, 0, gr, 0.008), grip(), guard(), R(0.02, 0.42, 0, 0.055, 0.42, st, 12), R(0.034, 0.09, 0, 0.055, 0.66, dk, 12, b=0.004, taper=0.8), R(0.007, 0.3, 0, 0.1, 0.5, brass, 6), R(0.045, 0.2, 0, -0.03, 0.17, tank, 14, b=0.02), R(0.045, 0.2, 0, 0.13, -0.02, tank, 14, b=0.02), T([(0, 0.13, 0.08), (0, 0.17, 0.14), (0, 0.11, 0.22), (0, 0.07, 0.26)], 0.009, pl, 7), C(0.016, 0.07, 0, -0.0, 0.34, pl, b=0.004), B(0.03, 0.03, 0.2, 0, 0.045, -0.2, st), B(0.036, 0.1, 0.03, 0, 0.02, -0.31, pl, b=0.008), R(0.006, 0.02, 0, 0.1, 0.66, ('light', 0xff8a2a), 8, glow=1.0)], 1400)
    W['m1911'] = ([prof([(-0.06, 0.075), (0.15, 0.075), (0.15, 0.042), (-0.06, 0.042)], 0.028, 0, cr, 0.005), prof([(-0.05, 0.044), (0.145, 0.044), (0.145, 0.026), (0.05, 0.022), (-0.045, 0.02)], 0.026, 0, st, 0.004), prof([(-0.045, 0.03), (0.012, 0.03), (-0.005, -0.085), (-0.06, -0.085)], 0.028, 0, wd, 0.006), guard(0.03), R(0.0075, 0.02, 0, 0.055, 0.155, dk), B(0.005, 0.008, 0.012, 0, 0.08, 0.135, dk), B(0.014, 0.01, 0.012, 0, 0.08, -0.045, dk), *[B(0.0295, 0.022, 0.003, 0, 0.06, -0.045 + i * 0.007, dk) for i in range(5)]], 700)
    W['magnum'] = ([R(0.0125, 0.21, 0, 0.06, 0.16, cr, 12), prof([(0.03, 0.05), (0.25, 0.05), (0.25, 0.03), (0.03, 0.03)], 0.018, 0, cr, 0.003), prof([(-0.045, 0.085), (0.06, 0.082), (0.06, 0.015), (-0.03, 0.01)], 0.026, 0, cr, 0.005), R(0.026, 0.05, 0, 0.045, 0.02, st, 12, b=0.003), *[R(0.006, 0.052, math.sin(a) * 0.021, 0.045 + math.cos(a) * 0.021, 0.02, dk, 6) for a in np.arange(6) * 1.047], prof([(-0.045, 0.045), (-0.005, 0.02), (-0.03, -0.09), (-0.085, -0.085)], 0.03, 0, wd, 0.009), guard(0.035), B(0.006, 0.016, 0.02, 0, 0.083, 0.245, dk), B(0.01, 0.025, 0.012, 0, 0.09, -0.045, st)], 800)
    uz = lambda x: [prof([(-0.1, 0.085), (0.13, 0.085), (0.13, 0.03), (-0.1, 0.03)], 0.042, x, dk, 0.006), prof([(-0.02, 0.03), (0.03, 0.03), (0.022, -0.08), (-0.028, -0.08)], 0.034, x, pl, 0.006), B(0.022, 0.1, 0.036, x, -0.125, -0.003, st), R(0.011, 0.07, x, 0.06, 0.165, st), B(0.03, 0.014, 0.1, x, 0.09, 0.02, dk)]
    W['uzi'] = ([*uz(0), *uz(0.36)], 900)
    W['knife'] = ([prof([(-0.06, 0.014), (0.05, 0.016), (0.05, -0.014), (-0.06, -0.016)], 0.022, 0, pl, 0.006), B(0.012, 0.055, 0.01, 0, 0, 0.055, dk), prof([(0.06, 0.016), (0.2, 0.018), (0.25, -0.004), (0.21, -0.02), (0.06, -0.018)], 0.006, 0, cr, 0.002), *[B(0.0065, 0.006, 0.006, 0, 0.018, 0.08 + i * 0.012, dk) for i in range(7)]], 350)
    W['eto'] = ([R(0.016, 0.17, 0, 0, 0, wd, 10, b=0.004), prof([(0.085, 0.03), (0.42, 0.045), (0.45, -0.03), (0.42, -0.105), (0.1, -0.075), (0.085, -0.02)], 0.009, 0, ('steel', 0x8d9296, dict(rough=0.35, dirt=0.5, ao=0.04)), 0.002), prof([(0.1, -0.06), (0.42, -0.09), (0.42, -0.107), (0.1, -0.077)], 0.005, 0, cr, 0.001)], 350)
    W['axe'] = ([T([(0, 0.0, -0.16), (0, 0.01, 0.1), (0, 0, 0.35), (0, 0.004, 0.68)], [0.019, 0.016, 0.016, 0.019], wd, 9), prof([(0.58, 0.05), (0.68, 0.045), (0.68, -0.04), (0.72, -0.15), (0.54, -0.15), (0.58, -0.04)], 0.032, 0, red, 0.006), prof([(0.525, -0.145), (0.735, -0.145), (0.75, -0.18), (0.63, -0.19), (0.51, -0.18)], 0.012, 0, cr, 0.004), prof([(0.59, 0.045), (0.67, 0.045), (0.64, 0.15)], 0.024, 0, red, 0.004)], 500)
    W['bat'] = ([T([(0, 0, -0.1), (0, 0, 0.12), (0, 0, 0.35), (0, 0, 0.7)], [0.017, 0.014, 0.022, 0.034], ('wood', 0xa9773f, dict(dirt=0.6, ao=0.05)), 12), R(0.019, 0.17, 0, 0, -0.02, ('cloth', 0x1d1d1d, dict(fold=40, depth=0.003, ao=0.04)), 12), *[T([(math.sin(a) * 0.028, math.cos(a) * 0.028, z), (math.sin(a) * 0.075, math.cos(a) * 0.075, z + 0.012)], [0.0042, 0.001], ('steel', 0x7a7f83, dict(ao=0.03)), 5) for z in (0.42, 0.49, 0.56, 0.63) for a in np.arange(5) * 1.257 + z * 7]], 700)
    # ของถือและของเก็บ
    W['nade'] = ([S(0.045, 0, 0, 0, ('paint', 0x3d4a2a, dict(rust=0.1, edge=0.01, ao=0.03)), sy=1.25), C(0.017, 0.035, 0, 0.065, 0, st, 10), prof([(0.0, 0.09), (0.03, 0.085), (0.05, 0.0), (0.042, 0.0), (0.02, 0.072), (0.0, 0.075)], 0.014, 0, st, 0.002), T([(-0.02 + math.cos(a) * 0.016, 0.075 + math.sin(a) * 0.016, 0) for a in np.linspace(0, 6.28, 11)], 0.0022, cr, 5)], 400)
    ol = ('paint', 0x4a5436, dict(rust=0.35, edge=0.02, rs=9)); yl = ('paint', 0xd0a81a, dict(rust=0.2, edge=0.01))
    W['p_ammo'] = ([B(0.46, 0.24, 0.24, 0, 0.13, 0, ol, b=0.014), B(0.48, 0.05, 0.255, 0, 0.255, 0, ol, b=0.01), T([(-0.1, 0.28, 0), (-0.08, 0.33, 0), (0.08, 0.33, 0), (0.1, 0.28, 0)], 0.011, st, 7), B(0.05, 0.07, 0.02, 0.0, 0.21, 0.13, st), B(0.24, 0.06, 0.006, 0, 0.1, 0.122, yl), *[R(0.013, 0.085, -0.15 + i * 0.03, 0.29, 0.03 - (i % 3) * 0.035, brass, 8) for i in range(10)]], 700)
    wh = ('paint', 0xd8d6cc, dict(rust=0.12, edge=0.015)); rc = ('light', 0xd0181c)
    W['p_med'] = ([B(0.44, 0.27, 0.2, 0, 0.15, 0, wh, b=0.03, seg=3), B(0.455, 0.016, 0.215, 0, 0.17, 0, ('rubber', 0x55585a), b=0.005), B(0.16, 0.05, 0.01, 0, 0.13, 0.103, rc, glow=0.5), B(0.05, 0.16, 0.01, 0, 0.13, 0.103, rc, glow=0.5), B(0.18, 0.01, 0.055, 0, 0.288, 0, rc, glow=0.5), B(0.055, 0.01, 0.17, 0, 0.288, 0, rc, glow=0.5), T([(-0.07, 0.28, 0.07), (-0.06, 0.34, 0.07), (0.06, 0.34, 0.07), (0.07, 0.28, 0.07)], 0.01, pl, 7)], 700)
    kv = ('gear', 0x27313c, dict(molle=True))
    W['p_armor'] = ([prof([(-0.1, 0.0), (0.1, 0.0), (0.11, 0.26), (0.06, 0.4), (-0.06, 0.4), (-0.11, 0.26)], 0.3, 0, kv, 0.045), *[B(0.085, 0.14, 0.05, -0.1 + i * 0.1, 0.1, 0.12, kv, b=0.012) for i in range(3)], *[B(0.06, 0.12, 0.17, s * 0.1, 0.42, 0, kv, b=0.02) for s in (1, -1)], B(0.13, 0.05, 0.02, 0, 0.27, 0.115, ('light', 0x2f8fe0), glow=0.5)], 700)
    W['p_nade'] = ([B(0.3, 0.1, 0.22, 0, 0.055, 0, ('wood', 0x7a6238), b=0.008), *[q for i in (-1, 0, 1) for q in (S(0.045, i * 0.09, 0.14, 0, ('paint', 0x3d4a2a, dict(rust=0.1, edge=0.01, ao=0.05)), sy=1.25, sub=2), C(0.016, 0.03, i * 0.09, 0.205, 0, st, 8))]], 600)
    cash = ('cloth', 0x8fae7e, dict(fold=30, depth=0.003, dirt=0.3, ao=0.05)); band = ('cloth', 0xe0d8c0, dict(fold=30, depth=0.003, ao=0.05))
    W['p_coins'] = ([q for i, (x, y, z, r) in enumerate(((-0.1, 0.03, 0, 0.2), (0.1, 0.03, 0.03, -0.3), (0, 0.085, 0, 0.1), (0.03, 0.14, 0.02, 0.5))) for q in (B(0.17, 0.05, 0.08, x, y, z, cash, r=(0, r, 0), b=0.004), B(0.035, 0.054, 0.084, x, y, z, band, r=(0, r, 0), b=0.003))], 400)
    sp = ('paint', 0x3a5f50, dict(rust=0.35, edge=0.03)); sb = ('steel', 0x5a5e5c, dict(edge=0.02))
    W['p_supply'] = ([B(1.3, 0.85, 0.95, 0, 0.45, 0, sp, b=0.03), *[B(1.36, 0.07, 1.01, 0, y, 0, sb, b=0.015) for y in (0.06, 0.45, 0.85)], *[B(0.1, 0.9, 1.0, x, 0.45, 0, sb, b=0.015) for x in (-0.6, 0.6)], B(0.5, 0.18, 0.02, 0, 0.66, 0.48, yl), C(0.07, 0.05, 0.4, 0.91, 0.2, ('light', 0xff3a1a), 12, glow=1.0), *[T([(s * 0.66, 0.5, -0.12), (s * 0.73, 0.5, -0.1), (s * 0.73, 0.5, 0.1), (s * 0.66, 0.5, 0.12)], 0.016, st, 7) for s in (1, -1)], B(0.4, 0.13, 0.3, -0.25, 0.93, 0, ('cloth', 0x6a6a50, dict(fold=12)), b=0.03)], 1000)
    return W


if __name__ == '__main__':
    out, which = sys.argv[1], sys.argv[2]
    if which == 'weapons': bake_set('weapons', weapons(), out, 2048, 0.004)
    else:
        import street
        if which == 'facades': bake_facades(street.facades(), out, street.FW, street.FH); sys.exit()
        bake_set(which, getattr(street, which)(), out, 2048, 0.012)
