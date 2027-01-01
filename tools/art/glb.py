"""เขียนไฟล์ .glb มาตรฐานแบบเล็กที่สุด (mesh หลายตัว + รูป + extras)"""
import json, struct
import numpy as np

CT = {np.dtype('float32'): 5126, np.dtype('uint16'): 5123, np.dtype('uint32'): 5125, np.dtype('uint8'): 5121, np.dtype('int16'): 5122, np.dtype('int8'): 5120}
TY = {1: 'SCALAR', 2: 'VEC2', 3: 'VEC3', 4: 'VEC4'}


class Glb:
    def __init__(self):
        self.j = dict(asset=dict(version='2.0', generator='soi-zombie tools/art'), buffers=[], bufferViews=[], accessors=[], meshes=[], nodes=[], scenes=[dict(nodes=[])], scene=0)
        self.b = bytearray()

    def view(self, data, target=None):
        while len(self.b) % 4: self.b.append(0)
        v = dict(buffer=0, byteOffset=len(self.b), byteLength=len(data))
        if target: v['target'] = target
        self.b += data
        self.j['bufferViews'].append(v)
        return len(self.j['bufferViews']) - 1

    def acc(self, a, norm=False, index=False, minmax=False):
        a = np.ascontiguousarray(a)
        if a.ndim == 1: a = a[:, None]
        # glTF ต้องการให้แต่ละ vertex ยาวหาร 4 ลงตัว
        pad = a
        size = a.shape[1] * a.dtype.itemsize
        stride = None
        if not index and size % 4:
            extra = (4 - size % 4) // a.dtype.itemsize
            pad = np.concatenate([a, np.zeros((len(a), extra), a.dtype)], 1)
            stride = pad.shape[1] * a.dtype.itemsize
        v = self.view(pad.tobytes(), 34963 if index else 34962)
        if stride: self.j['bufferViews'][v]['byteStride'] = stride
        d = dict(bufferView=v, componentType=CT[a.dtype], count=len(a), type=TY[a.shape[1]])
        if norm: d['normalized'] = True
        if minmax: d['min'] = [float(x) for x in a.min(0)]; d['max'] = [float(x) for x in a.max(0)]
        self.j['accessors'].append(d)
        return len(self.j['accessors']) - 1

    def image(self, path):
        import os
        ext = os.path.splitext(path)[1][1:]
        v = self.view(open(path, 'rb').read())
        self.j.setdefault('images', []).append(dict(bufferView=v, mimeType='image/' + ext))
        return len(self.j['images']) - 1

    def mesh(self, name, pos, nor, uv, idx, col=None, joints=None, weights=None):
        at = dict(POSITION=self.acc(pos.astype('float32'), minmax=True),
                  NORMAL=self.acc(np.clip(np.round(nor * 127), -127, 127).astype('int8'), norm=True),
                  TEXCOORD_0=self.acc(np.clip(np.round(uv * 65535), 0, 65535).astype('uint16'), norm=True) if uv.min() >= 0 and uv.max() <= 1 else self.acc(uv.astype('float32')))
        if col is not None: at['COLOR_0'] = self.acc(np.clip(np.round(col * 255), 0, 255).astype('uint8'), norm=True)
        if joints is not None:
            at['JOINTS_0'] = self.acc(joints.astype('uint8'))
            at['WEIGHTS_0'] = self.acc(weights.astype('uint8'), norm=True)
        i = self.acc(idx.reshape(-1).astype('uint16' if len(pos) < 65536 else 'uint32'), index=True)
        self.j['meshes'].append(dict(name=name, primitives=[dict(attributes=at, indices=i)]))
        self.j['nodes'].append(dict(name=name, mesh=len(self.j['meshes']) - 1))
        self.j['scenes'][0]['nodes'].append(len(self.j['nodes']) - 1)

    def save(self, path, extras=None):
        if extras: self.j['asset']['extras'] = extras
        while len(self.b) % 4: self.b.append(0)
        self.j['buffers'] = [dict(byteLength=len(self.b))]
        for k in ('accessors', 'meshes', 'nodes'):
            if not self.j[k]: del self.j[k]
        s = json.dumps(self.j, separators=(',', ':')).encode()
        s += b' ' * (-len(s) % 4)
        with open(path, 'wb') as f:
            f.write(struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(s) + 8 + len(self.b)))
            f.write(struct.pack('<II', len(s), 0x4E4F534A) + s)
            f.write(struct.pack('<II', len(self.b), 0x004E4942) + bytes(self.b))
