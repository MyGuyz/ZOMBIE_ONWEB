"""ดึงท่าทาง Mesh2Motion (CC0) ที่เกมใช้ เก็บเป็น quaternion 16 บิต 22 กระดูก 30 fps → assets/chars/clips.glb"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from mh import M2M, BONES, read_glb, accessor, rest_skeleton
from glb import Glb

FPS = 30
CLIPS = '''idle-a rifle-idle jog sprint walk walk-backwards strafe-left strafe-right crawl death-a death-b death-c death-d
zombie-idle zombie-idle-2 zombie-walk zombie-walk-2 zombie-walk-3 zombie-run zombie-scratch zombie-yell zombie-rise walk-injured drunk-walk walk-large
hit-chest hit-head hit-knockback attack-ground-pound two-handed-overhead-slam melee-hook punch-cross sword-regular-a sword-regular-b two-handed-horizontal-swing dagger-stab
grenade-throw kneel help-one-arm victory cheer-two-arms idle-hurt'''.split()


def sample(t, v, ts, kind):
    i = np.clip(np.searchsorted(t, ts, side='right') - 1, 0, len(t) - 1)
    k = np.clip(i + 1, 0, len(t) - 1)
    d = np.where(k > i, t[k] - t[i], 1)
    u = np.clip((ts - t[i]) / d, 0, 1)[:, None]
    a, b = v[i], v[k]
    if kind == 'rotation':
        s = np.sign((a * b).sum(1, keepdims=True)); s[s == 0] = 1
        o = a * (1 - u) + b * s * u
        return o / np.linalg.norm(o, axis=1, keepdims=True)
    return a * (1 - u) + b * u


def foot_speed(q, pos, rest):
    from mh import PARENT, qmat
    f = len(q); foot = np.zeros((f, 2, 3))
    for i in range(f):
        R, T = [None] * 22, [None] * 22
        for b in range(22):
            p = PARENT[b]; L = qmat(q[i, b])
            if p < 0: R[b], T[b] = L, pos[i]
            else:
                rp, tp = rest[BONES[p]]
                R[b] = R[p] @ L; T[b] = T[p] + R[p] @ (rp.T @ (rest[BONES[b]][1] - tp))
        foot[i] = [T[BONES.index('ball_l')], T[BONES.index('ball_r')]]
    v = np.diff(foot[:, :, [0, 2]], axis=0) * FPS
    low = np.argmin(foot[:-1, :, 1], 1)
    return float(np.median(np.linalg.norm(v[np.arange(f - 1), low], axis=1)))


def main(out):
    rest = rest_skeleton()
    hip = rest['pelvis'][1][1]
    g = Glb()
    meta = {}
    Q, P = [], []
    n = 0
    for name in CLIPS:
        j, b = read_glb(f'{M2M}/animations/{name}.glb')
        nodes = {x['name']: i for i, x in enumerate(j['nodes'])}
        an = j['animations'][0]
        ch = {(c['target']['node'], c['target']['path']): an['samplers'][c['sampler']] for c in an['channels']}
        dur = max(j['accessors'][s['input']]['max'][0] for s in an['samplers'])
        f = max(2, int(round(dur * FPS)) + 1)
        ts = np.arange(f) / FPS

        def get(bone, path, d):
            i = nodes[bone]
            s = ch.get((i, path))
            if s is None: return np.repeat(np.array([j['nodes'][i].get(path, d)], float), f, 0)
            return sample(accessor(j, b, s['input'])[:, 0], accessor(j, b, s['output']), ts, path)
        q = np.stack([get(x, 'rotation', [0, 0, 0, 1]) for x in BONES], 1)
        # root อาจหมุน/เลื่อน รวมเข้ากับ pelvis
        from mh import qmat
        rr = get('root', 'rotation', [0, 0, 0, 1]); rt = get('root', 'translation', [0, 0, 0]); rs = j['nodes'][nodes['root']].get('scale', [1, 1, 1])[0]
        pt = get('pelvis', 'translation', [0, 0, 0]) * rs
        parent = [k for k, x in enumerate(j['nodes']) if nodes['root'] in x.get('children', [])]
        M0 = np.eye(3); s0 = 1
        for k in parent:
            M0 = qmat(j['nodes'][k].get('rotation', [0, 0, 0, 1])); s0 = j['nodes'][k].get('scale', [1, 1, 1])[0]
        pos = np.array([M0 @ (rt[i] + qmat(rr[i]) @ pt[i]) * s0 for i in range(f)])

        def qmul(a, c):
            ax, ay, az, aw = a.T; bx, by, bz, bw = c.T
            return np.stack([aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx, aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz], 1)
        pr = qmul(rr, q[:, 0])
        for k in parent: pr = qmul(np.repeat(np.array([j['nodes'][k].get('rotation', [0, 0, 0, 1])], float), f, 0), pr)
        q[:, 0] = pr
        pos /= hip
        travel = float(np.linalg.norm(pos[-1, [0, 2]] - pos[0, [0, 2]])) * hip
        # ความเร็วเดินของคลิป (ม./วิ): เท้าที่ติดพื้นไถลถอยหลังเร็วเท่าไร
        sp = foot_speed(q, pos * hip, rest)
        meta[name] = dict(start=n, frames=f, speed=round(sp, 3), loop=bool(np.abs(q[0] - q[-1]).max() < 0.12 or np.abs(q[0] + q[-1]).max() < 0.12))
        print(name, f, 'hip y %.2f..%.2f' % (pos[:, 1].min(), pos[:, 1].max()), 'speed %.2f' % sp, meta[name]['loop'])
        Q.append(q); P.append(pos); n += f
    Q = np.concatenate(Q); P = np.concatenate(P)
    # glTF แบบมาตรฐานเล่นเองไม่ได้ เก็บเป็นตารางล้วน เกมอ่านด้วย render/skinned.ts
    a = g.acc(np.round(Q.reshape(-1, 4) * 32767).astype('int16'), norm=True)
    p = g.acc(P.astype('float32'))
    g.save(out, dict(fps=FPS, bones=BONES, clips=meta, rot=a, pos=p))
    print(n, 'frames', os.path.getsize(out) // 1024, 'KB')


main(sys.argv[1])
