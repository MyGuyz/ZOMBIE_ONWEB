"""เรนเดอร์ตัวละครที่ bake แล้วไว้ตรวจด้วยตา: python preview.py <โฟลเดอร์> <ออก.png> ชื่อ..."""
import sys, os, math, tempfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np, bpy
from mh import read_glb, accessor

src, out, names = sys.argv[1], sys.argv[2], sys.argv[3:]
bpy.ops.wm.read_factory_settings(use_empty=True); s = bpy.context.scene; td = tempfile.mkdtemp()
step = 2.0
for k, n in enumerate(names):
    j, b = read_glb(f'{src}/{n}.glb'); at = j['meshes'][0]['primitives'][0]['attributes']
    p = accessor(j, b, at['POSITION']); uv = accessor(j, b, at['TEXCOORD_0']); ix = accessor(j, b, j['meshes'][0]['primitives'][0]['indices']).astype(int).reshape(-1, 3)
    me = bpy.data.meshes.new(n); me.from_pydata([(a[0], -a[2], a[1]) for a in p], [], ix.tolist()); me.polygons.foreach_set('use_smooth', [True] * len(ix))
    l = me.uv_layers.new(); l.data.foreach_set('uv', np.stack([uv[ix.ravel(), 0], 1 - uv[ix.ravel(), 1]], 1).ravel())
    nr = accessor(j, b, at['NORMAL'])[:, :3]; me.normals_split_custom_set_from_vertices([(a[0], -a[2], a[1]) for a in nr])
    m = bpy.data.materials.new(n); m.use_nodes = True; t = m.node_tree; bs = t.nodes['Principled BSDF']; im = []
    for i, x in enumerate(j['images']):
        v = j['bufferViews'][x['bufferView']]; f = f'{td}/{n}{i}.webp'; open(f, 'wb').write(b[v['byteOffset']:v['byteOffset'] + v['byteLength']]); q = bpy.data.images.load(f); q.colorspace_settings.name = 'sRGB' if i == 0 else 'Non-Color'
        e = t.nodes.new('ShaderNodeTexImage'); e.image = q; im.append(e)
    t.links.new(im[0].outputs[0], bs.inputs['Base Color']); sp = t.nodes.new('ShaderNodeSeparateColor'); t.links.new(im[1].outputs[0], sp.inputs[0]); t.links.new(sp.outputs[2], bs.inputs['Roughness'])
    cb = t.nodes.new('ShaderNodeCombineColor'); t.links.new(sp.outputs[0], cb.inputs[0]); t.links.new(sp.outputs[1], cb.inputs[1]); cb.inputs[2].default_value = 0.95; nm = t.nodes.new('ShaderNodeNormalMap'); t.links.new(cb.outputs[0], nm.inputs[1]); t.links.new(nm.outputs[0], bs.inputs['Normal'])
    me.materials.append(m)
    for r, a in enumerate((0.35, math.pi + 0.5)):
        o = bpy.data.objects.new(n, me); o.location = (k * step, r * 2.6, 0); o.rotation_euler[2] = a; s.collection.objects.link(o)
c = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', c); s.collection.objects.link(co); w = (len(names)) * step
c.type = 'ORTHO'; c.ortho_scale = w; co.location = ((len(names) - 1) * step / 2, -10, 7.9); co.rotation_euler = (math.radians(60), 0, 0); s.camera = co
for e, r in ((4.0, (0.7, 0.5, 0)), (2.0, (1.1, 0, 2.6))):
    l = bpy.data.lights.new('l', 'SUN'); l.energy = e; lo = bpy.data.objects.new('l', l); lo.rotation_euler = r; s.collection.objects.link(lo)
wd = bpy.data.worlds.new('w'); s.world = wd; wd.use_nodes = True; wd.node_tree.nodes['Background'].inputs[0].default_value = (.3, .33, .38, 1)
g = bpy.data.meshes.new('g'); g.from_pydata([(-20, -20, 0), (40, -20, 0), (40, 20, 0), (-20, 20, 0)], [], [(0, 1, 2, 3)]); s.collection.objects.link(bpy.data.objects.new('g', g))
s.render.engine = 'CYCLES'; s.cycles.samples = 24; s.render.resolution_x = min(1800, 420 * len(names)); s.render.resolution_y = int(s.render.resolution_x * 4.4 / w); s.view_settings.view_transform = 'AgX'; s.render.filepath = out; bpy.ops.render.render(write_still=True)
