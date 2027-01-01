"""เรนเดอร์ชุดของแข็งเรียงแถวไว้ตรวจ: python preset.py <ไฟล์.glb> <ออก.png> [คอลัมน์] [ระยะ]"""
import sys, os, math, tempfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np, bpy
from mh import read_glb, accessor
src, out = sys.argv[1:3]; cols = int(sys.argv[3]) if len(sys.argv) > 3 else 6; gap = float(sys.argv[4]) if len(sys.argv) > 4 else 0
bpy.ops.wm.read_factory_settings(use_empty=True); s = bpy.context.scene; td = tempfile.mkdtemp(); j, b = read_glb(src)
m = bpy.data.materials.new('m'); m.use_nodes = True; t = m.node_tree; bs = t.nodes['Principled BSDF']; im = []
for i, x in enumerate(j['images']):
    v = j['bufferViews'][x['bufferView']]; f = f'{td}/{i}.webp'; open(f, 'wb').write(b[v['byteOffset']:v['byteOffset'] + v['byteLength']]); q = bpy.data.images.load(f); q.colorspace_settings.name = 'sRGB' if i == 0 else 'Non-Color'
    e = t.nodes.new('ShaderNodeTexImage'); e.image = q; im.append(e)
t.links.new(im[0].outputs[0], bs.inputs['Base Color']); sp = t.nodes.new('ShaderNodeSeparateColor'); t.links.new(im[1].outputs[0], sp.inputs[0]); t.links.new(sp.outputs[2], bs.inputs['Roughness'])
cb = t.nodes.new('ShaderNodeCombineColor'); t.links.new(sp.outputs[0], cb.inputs[0]); t.links.new(sp.outputs[1], cb.inputs[1]); cb.inputs[2].default_value = 0.95; nm = t.nodes.new('ShaderNodeNormalMap'); t.links.new(cb.outputs[0], nm.inputs[1]); t.links.new(nm.outputs[0], bs.inputs['Normal'])
P = []
for g in j['meshes']: P.append(accessor(j, b, g['primitives'][0]['attributes']['POSITION']))
gap = gap or max(np.ptp(p, 0).max() for p in P) * 1.15
for k, g in enumerate(j['meshes']):
    at = g['primitives'][0]['attributes']; p = P[k]; uv = accessor(j, b, at['TEXCOORD_0']); ix = accessor(j, b, g['primitives'][0]['indices']).astype(int).reshape(-1, 3)
    me = bpy.data.meshes.new(g['name']); me.from_pydata([(a[0], -a[2], a[1]) for a in p], [], ix.tolist()); me.polygons.foreach_set('use_smooth', [True] * len(ix))
    l = me.uv_layers.new(); l.data.foreach_set('uv', np.stack([uv[ix.ravel(), 0], 1 - uv[ix.ravel(), 1]], 1).ravel()); nr = accessor(j, b, at['NORMAL'])[:, :3]; me.normals_split_custom_set_from_vertices([(a[0], -a[2], a[1]) for a in nr]); me.materials.append(m)
    o = bpy.data.objects.new(g['name'], me); o.location = ((k % cols) * gap, -(k // cols) * gap, 0.3 if gap < 2 else 0); o.rotation_euler[2] = 1.1 if gap < 2 else 0.5; s.collection.objects.link(o)
rows = (len(P) - 1) // cols + 1; c = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', c); s.collection.objects.link(co); c.type = 'ORTHO'; c.ortho_scale = cols * gap; cy = -(rows - 1) * gap / 2
co.location = ((cols - 1) * gap / 2, cy - 30 * math.cos(math.radians(50)), 30 * math.sin(math.radians(50))); co.rotation_euler = (math.radians(40), 0, 0); c.clip_end = 200; s.camera = co
for e, r in ((4.0, (0.7, 0.5, 0)), (1.5, (1.1, 0, 2.6))):
    l = bpy.data.lights.new('l', 'SUN'); l.energy = e; lo = bpy.data.objects.new('l', l); lo.rotation_euler = r; s.collection.objects.link(lo)
wd = bpy.data.worlds.new('w'); s.world = wd; wd.use_nodes = True; wd.node_tree.nodes['Background'].inputs[0].default_value = (.3, .33, .38, 1)
g = bpy.data.meshes.new('g'); g.from_pydata([(-99, -99, 0), (99, -99, 0), (99, 99, 0), (-99, 99, 0)], [], [(0, 1, 2, 3)]); s.collection.objects.link(bpy.data.objects.new('g', g))
s.render.engine = 'CYCLES'; s.cycles.samples = 16; s.render.resolution_x = 1500; s.render.resolution_y = int(1500 * (rows * 0.8 + 0.25) / cols); s.view_settings.view_transform = 'AgX'; s.render.filepath = out; bpy.ops.render.render(write_still=True)
