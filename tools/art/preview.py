"""Quick look at meshes with Cycles: preview.py out.png name:colour:npz-keys ... (development only)."""
import sys, os
import numpy as np, bpy
from mathutils import Vector


def shot(items, out, eye=(0.9, 1.35, 3.4), at=(0, .95, 0), lens=60, size=(700, 1000), samples=24):
    bpy.ops.wm.read_factory_settings(use_empty=True); s = bpy.context.scene
    for v, f, col in items:
        m = bpy.data.meshes.new('m'); m.from_pydata([(x, -z, y) for x, y, z in v], [], [tuple(int(i) for i in q) for q in f]); m.update()
        for p in m.polygons: p.use_smooth = True
        o = bpy.data.objects.new('o', m); bpy.context.collection.objects.link(o); mt = bpy.data.materials.new('x'); mt.use_nodes = True
        mt.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (*col, 1); mt.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = .6; m.materials.append(mt)
    w = bpy.data.worlds.new('w'); s.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.35, .42, .5, 1)
    l = bpy.data.objects.new('l', bpy.data.lights.new('l', 'SUN')); l.data.energy = 3; l.rotation_euler = (.9, 0, .7); s.collection.objects.link(l)
    c = bpy.data.objects.new('c', bpy.data.cameras.new('c')); s.collection.objects.link(c); s.camera = c; c.data.lens = lens
    e = Vector((eye[0], -eye[2], eye[1])); t = Vector((at[0], -at[2], at[1])); c.location = e; c.rotation_euler = (t - e).to_track_quat('-Z', 'Y').to_euler()
    s.render.engine = 'CYCLES'; s.cycles.samples = samples; s.cycles.use_denoising = False; s.render.resolution_x, s.render.resolution_y = size; s.render.filepath = out; bpy.ops.render.render(write_still=True)


if __name__ == '__main__':
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import shape as S
    L = lambda n: np.load(os.path.expanduser(f'~/w/art/{n}.npz')); v, k = S.body(S.ADULT, 1.8); q = S.QUADS[(S.QUADS < S.NB).all(1)]
    it = [(v[:S.NB], q, (.6, .38, .27))] + [(L(n)['v'], L(n)['f'], c) for n, c in (('shirt', (.8, .65, .05)), ('shorts', (.03, .05, .2)))]
    shot(it, '/tmp/p%s.png' % sys.argv[1], eye=(0.9, 1.35, 3.4) if sys.argv[1] == '1' else (-1.6, 1.4, -3))
