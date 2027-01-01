"""อ่านฐานร่างกาย MakeHuman (CC0) → ปรับรูปร่าง → จัดเป็นท่า T ให้ตรงกับโครงกระดูกของ Mesh2Motion (CC0)"""
import json, os, struct
import numpy as np

MH = os.environ.get('MH_DATA', '/home/user/makehumancommunity/makehuman/makehuman/data')
M2M = os.environ.get('M2M_HUMAN', '/tmp/claude-0/s/336913252472/scratchpad/m2m')  # ผลลัพธ์จาก unpack.mjs

# กระดูกที่เกมใช้ (ตัดนิ้วออก นิ้วถูกงอไว้ในท่าพักแทน)
BONES = ['pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'head',
         'clavicle_l', 'upperarm_l', 'lowerarm_l', 'hand_l', 'clavicle_r', 'upperarm_r', 'lowerarm_r', 'hand_r',
         'thigh_l', 'calf_l', 'foot_l', 'ball_l', 'thigh_r', 'calf_r', 'foot_r', 'ball_r']
PARENT = [-1, 0, 1, 2, 3, 4, 3, 6, 7, 8, 3, 10, 11, 12, 0, 14, 15, 16, 0, 18, 19, 20]
# จุดหมุนของแต่ละกระดูกบนโครง MakeHuman
JOINT = {'pelvis': 'root', 'spine_01': 'spine04', 'spine_02': 'spine03', 'spine_03': 'spine02', 'neck_01': 'neck01', 'head': 'head'}
for s in 'lr':
    S = s.upper()
    JOINT.update({f'clavicle_{s}': f'clavicle.{S}', f'upperarm_{s}': f'upperarm01.{S}', f'lowerarm_{s}': f'lowerarm01.{S}', f'hand_{s}': f'wrist.{S}',
                  f'thigh_{s}': f'upperleg01.{S}', f'calf_{s}': f'lowerleg01.{S}', f'foot_{s}': f'foot.{S}', f'ball_{s}': f'toe1-1.{S}'})


def bone_map(b):
    side = '_l' if b.endswith('.L') else '_r' if b.endswith('.R') else ''
    n = b.split('.')[0]
    if n in ('root', 'spine05', 'pelvis', 'special03', 'special04'): return 'pelvis'
    if n == 'spine04': return 'spine_01'
    if n == 'spine03': return 'spine_02'
    if n in ('spine02', 'spine01', 'breast'): return 'spine_03'
    if n in ('clavicle', 'shoulder01'): return 'clavicle' + side
    if n.startswith('upperarm'): return 'upperarm' + side
    if n.startswith('lowerarm'): return 'lowerarm' + side
    if n.startswith(('wrist', 'metacarpal', 'finger')): return 'hand' + side
    if n.startswith('upperleg'): return 'thigh' + side
    if n.startswith('lowerleg'): return 'calf' + side
    if n == 'foot': return 'foot' + side
    if n.startswith('toe'): return 'ball' + side
    if n.startswith('neck'): return 'neck_01'
    return 'head'


def read_glb(path):
    d = open(path, 'rb').read()
    n = struct.unpack('<I', d[12:16])[0]
    j = json.loads(d[20:20 + n])
    b = d[20 + n + 8:]
    return j, b


def accessor(j, b, i):
    a = j['accessors'][i]
    v = j['bufferViews'][a['bufferView']]
    T = {5126: np.float32, 5123: np.uint16, 5125: np.uint32, 5121: np.uint8, 5122: np.int16, 5120: np.int8}[a['componentType']]
    c = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}[a['type']]
    o = v.get('byteOffset', 0) + a.get('byteOffset', 0)
    sz = np.dtype(T).itemsize
    st = v.get('byteStride', 0) or sz * c
    raw = np.frombuffer(b, np.uint8, st * (a['count'] - 1) + sz * c, o)
    rows = np.lib.stride_tricks.as_strided(raw, (a['count'], sz * c), (st, 1)).copy()
    r = rows.view(T).reshape(a['count'], c).astype(float)
    if a.get('normalized'): r = np.maximum(r / {np.int16: 32767, np.int8: 127, np.uint8: 255, np.uint16: 65535}[T], -1)
    return r


def qmat(q):
    x, y, z, w = q
    return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                     [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                     [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])


def rest_skeleton():
    """ทิศและตำแหน่งกระดูกในโลก (y ขึ้น, หันหน้า +z) ของท่าพัก Mesh2Motion"""
    j, _ = read_glb(f'{M2M}/skeleton.glb')
    nodes = j['nodes']
    par = {c: i for i, n in enumerate(nodes) for c in n.get('children', [])}
    G = {}

    def glob(i):
        if i in G: return G[i]
        n = nodes[i]
        M = np.eye(4)
        M[:3, :3] = qmat(n.get('rotation', [0, 0, 0, 1])) * np.array(n.get('scale', [1, 1, 1]))
        M[:3, 3] = n.get('translation', [0, 0, 0])
        G[i] = glob(par[i]) @ M if i in par else M
        return G[i]
    out = {}
    for i, n in enumerate(nodes):
        M = glob(i)
        R = M[:3, :3] / np.linalg.norm(M[:3, :3], axis=0)
        out[n['name']] = (R, M[:3, 3].copy())
    return out


_cache = {}


def load():
    if _cache: return _cache
    V, UV, faces, groups = [], [], [], []
    g = ''
    for l in open(f'{MH}/3dobjs/base.obj'):
        if l.startswith('v '): V.append([float(x) for x in l.split()[1:4]])
        elif l.startswith('vt '): UV.append([float(x) for x in l.split()[1:3]])
        elif l.startswith('g '): g = l.split()[1]
        elif l.startswith('f '):
            p = [t.split('/') for t in l.split()[1:]]
            faces.append(([int(t[0]) - 1 for t in p], [int(t[1]) - 1 if len(t) > 1 and t[1] else 0 for t in p]))
            groups.append(g)
    rig = json.load(open(f'{MH}/rigs/default.mhskel'))
    w = json.load(open(f'{MH}/rigs/default_weights.mhw'))['weights']
    _cache.update(V=np.array(V), UV=np.array(UV), faces=faces, groups=groups, rig=rig, w=w)
    return _cache


def target(name):
    p = f'{MH}/targets/{name}.target'
    idx, d = [], []
    for l in open(p):
        if l.startswith('#') or not l.strip(): continue
        a = l.split()
        idx.append(int(a[0])); d.append([float(x) for x in a[1:4]])
    return np.array(idx, int), np.array(d, float).reshape(-1, 3)


def rot_between(a, b):
    a = a / np.linalg.norm(a); b = b / np.linalg.norm(b)
    v = np.cross(a, b); c = a @ b
    K = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + K + K @ K / (1 + c)


def axis_rot(ax, t):
    ax = np.array(ax, float) / np.linalg.norm(ax)
    K = np.array([[0, -ax[2], ax[1]], [ax[2], 0, -ax[0]], [-ax[1], ax[0], 0]])
    return np.eye(3) + np.sin(t) * K + (1 - np.cos(t)) * K @ K


def lerp3(v):
    """0..1 → น้ำหนักของ (min, average, max)"""
    return (max(0, 1 - 2 * v), 1 - abs(2 * v - 1), max(0, 2 * v - 1))


def human(male=1.0, age=0.5, muscle=0.5, weight=0.5, race=('caucasian',), extra=(), jaw=0.0, curl=0.35, palm=0.0, limb=1.0):
    """คืน verts (เมตร, y ขึ้น, หน้า +z), กระดูก และน้ำหนักผิว"""
    c = load()
    V = c['V'].copy()

    def add(name, k):
        if k <= 0.001: return
        i, d = target(name)
        V[i] += d * k
    ages = {'young': 1 - max(0, age - 0.5) * 2, 'old': max(0, age - 0.5) * 2}
    for gn, gk in (('male', male), ('female', 1 - male)):
        for an, ak in ages.items():
            for r in race: add(f'macrodetails/{r}-{gn}-{an}', gk * ak / len(race))
            for mn, mk in zip(('minmuscle', 'averagemuscle', 'maxmuscle'), lerp3(muscle)):
                for wn, wk in zip(('minweight', 'averageweight', 'maxweight'), lerp3(weight)):
                    add(f'macrodetails/universal-{gn}-{an}-{mn}-{wn}', gk * ak * mk * wk)
    for n, k in extra: add(n, k)
    V *= 0.1
    rig = c['rig']
    J = {k: V[v].mean(0) for k, v in rig['joints'].items()}
    B = rig['bones']
    head = {b: J[B[b]['head']] for b in B}
    tail = {b: J[B[b]['tail']] for b in B}
    rest = rest_skeleton()

    # --- หมุนแขนขาให้ตรงกับท่าพักของชุดท่าทาง ---
    Q, H = {}, {}

    def dirof(a, b): return rest[b][1] - rest[a][1]
    want = {}
    for s in 'lr':
        S = s.upper(); sg = 1 if s == 'l' else -1
        tw = axis_rot([1, 0, 0], palm * sg)
        R = rot_between(head[f'lowerarm01.{S}'] - head[f'upperarm01.{S}'], dirof(f'upperarm_{s}', f'lowerarm_{s}'))
        want[f'upperarm01.{S}'] = tw @ R
        R2 = rot_between(R @ (head[f'wrist.{S}'] - head[f'lowerarm01.{S}']), dirof(f'lowerarm_{s}', f'hand_{s}')) @ R
        want[f'lowerarm01.{S}'] = tw @ R2
        hd = head[f'finger3-1.{S}'] - head[f'wrist.{S}']
        R3 = rot_between(R2 @ hd, dirof(f'hand_{s}', f'middle_01_{s}')) @ R2
        want[f'wrist.{S}'] = tw @ R3
        for f in range(1, 6):
            for k in range(1, 4):
                a = curl * (0.55 if f == 1 else 1.0) * (0.8 + 0.35 * k) * (1 + 0.06 * (f - 3))
                # หลังจัดท่า T: นิ้วชี้ออกด้านข้าง ฝ่ามือคว่ำ → งอลง
                want[f'finger{f}-{k}.{S}'] = ('curl', a * sg)
        L = rot_between(head[f'lowerleg01.{S}'] - head[f'upperleg01.{S}'], dirof(f'thigh_{s}', f'calf_{s}'))
        want[f'upperleg01.{S}'] = L
        want[f'lowerleg01.{S}'] = rot_between(head[f'foot.{S}'] - head[f'lowerleg01.{S}'], dirof(f'calf_{s}', f'foot_{s}'))
        want[f'foot.{S}'] = rot_between(head[f'toe3-1.{S}'] - head[f'foot.{S}'], (dirof(f'foot_{s}', f'ball_{s}') * np.array([1, 0, 1]) + np.array([0, head[f'toe3-1.{S}'][1] - head[f'foot.{S}'][1], 0]) * 1.0))

    def solve(b):
        if b in Q: return
        p = B[b]['parent']
        if p: solve(p)
        pq = Q[p] if p else np.eye(3)
        if p: H[b] = H[p] + pq @ (head[b] - head[p])
        else: H[b] = head[b].copy()
        w = want.get(b)
        if w is None: q = pq
        elif isinstance(w, tuple): q = axis_rot([0, 0, 1], -w[1]) @ pq
        else: q = w
        if b == 'jaw' and jaw: q = axis_rot([1, 0, 0], jaw) @ pq
        Q[b] = q
    for b in B: solve(b)
    out = np.zeros_like(V); tot = np.zeros(len(V))
    W = np.zeros((len(V), len(BONES)))
    for b, lst in c['w'].items():
        a = np.array(lst); i = a[:, 0].astype(int); w = a[:, 1]
        out[i] += w[:, None] * ((V[i] - head[b]) @ Q[b].T + H[b])
        tot[i] += w
        np.add.at(W[:, BONES.index(bone_map(b))], i, w)
    none = tot < 1e-6
    out[none] = V[none]; W[none, 0] = 1; tot[none] = 1
    out /= tot[:, None]; W /= W.sum(1, keepdims=True)
    foot = out[[i for f, g in zip(c['faces'], c['groups']) if g == 'body' for i in f[0]]][:, 1].min()
    out[:, 1] -= foot
    joints = np.array([H[JOINT[b]] for b in BONES]); joints[:, 1] -= foot
    R = np.array([rest[b][0] for b in BONES])
    return dict(v=out, w=W, joints=joints, rot=R, height=out[[i for f, g in zip(c['faces'], c['groups']) if g == 'body' for i in f[0]]][:, 1].max())


if __name__ == '__main__':
    h = human(muscle=.7)
    print('height', h['height']); r = rest_skeleton()
    for b, p in zip(BONES, h['joints']): print(b, p.round(3), r[b][1].round(3))
