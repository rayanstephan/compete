"""Step 6: things seen from afar, ray traced once and used as a picture: a tile of real grass blades.
scene.py grass. The spectators are in fans.py"""
import os, sys, math
import numpy as np
import bpy
from mathutils import Vector
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import mh, shape as S
from garments import OUT
REPO = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../..'))


def reset(w, h, samples):
    bpy.ops.wm.read_factory_settings(use_empty=True); s = bpy.context.scene; s.render.engine = 'CYCLES'; s.cycles.samples = samples; s.cycles.use_denoising = False; s.render.threads_mode = 'FIXED'; s.render.threads = int(os.environ.get('THREADS', 4))
    s.render.resolution_x, s.render.resolution_y = w, h; s.view_settings.view_transform = 'Standard'; return s


def mat(name, col, rough=.7, emit=False, alpha=None, trans=0):
    m = bpy.data.materials.new(name); m.use_nodes = True; n = m.node_tree; b = n.nodes.get('Principled BSDF')
    if emit: e = n.nodes.new('ShaderNodeEmission'); e.inputs[0].default_value = (*col, 1); n.links.new(e.outputs[0], n.nodes['Material Output'].inputs[0]); return m
    b.inputs['Base Color'].default_value = (*col, 1); b.inputs['Roughness'].default_value = rough; b.inputs['Subsurface Weight'].default_value = trans; return m


def sun(s, e, rot, ang=.3):
    l = bpy.data.objects.new('l', bpy.data.lights.new('l', 'SUN')); l.data.energy = e; l.data.angle = ang; l.rotation_euler = rot; s.collection.objects.link(l)


def world(s, col, k=1):
    w = bpy.data.worlds.new('w'); s.world = w; w.use_nodes = True; b = w.node_tree.nodes['Background']; b.inputs[0].default_value = (*col, 1); b.inputs[1].default_value = k


def grass():
    N = 1024; s = reset(N, N, 48); r = np.random.default_rng(3); T = .5; n = 15000  # half a metre of pitch, 3 cm blades
    x, y = r.random((2, n)) * T; L = r.normal(.03, .005, n).clip(.016, .045); wd = r.normal(.0022, .0004, n).clip(.0012, .0034); a = r.random(n) * 2 * np.pi; tilt = r.normal(.75, .32, n).clip(.05, 1.35)
    bx, by = np.cos(a) * .65, np.sin(a) * .65 + .5 # mown one way
    q = np.hypot(bx, by); bx /= q; by /= q; V, F, C = [], [], []
    tone = r.random(n); dry = r.random(n) < .05
    for ox in (-T, 0, T):
        for oy in (-T, 0, T):
            k = (x + ox > -.06) & (x + ox < T + .06) & (y + oy > -.06) & (y + oy < T + .06); idx = np.where(k)[0]; m = len(idx); X, Y = x[idx] + ox, y[idx] + oy; px, py = -by[idx], bx[idx]
            ring = []
            for t in (0, .35, .7, 1): d = L[idx] * np.sin(tilt[idx] * (.4 + .6 * t)) * t; h = L[idx] * np.cos(tilt[idx] * (.4 + .6 * t)) * t; w = wd[idx] * (1 - .92 * t ** 2.2); c = np.stack([X + bx[idx] * d, Y + by[idx] * d, h], 1); e = np.stack([px, py, 0 * px], 1) * w[:, None] / 2; ring += [c - e, c + e]
            base = sum(len(v) for v in V); V.append(np.stack(ring, 1).reshape(-1, 3)); b0 = base + np.arange(m)[:, None] * 8
            for j in (0, 2, 4): F.append(b0 + np.array([j, j + 1, j + 3, j + 2])); C.append(np.stack([tone[idx], dry[idx]], 1))
    V, F, C = np.concatenate(V), np.concatenate(F), np.concatenate(C); me = bpy.data.meshes.new('g'); me.from_pydata(V.tolist(), [], F.tolist()); me.update(); o = bpy.data.objects.new('g', me); s.collection.objects.link(o)
    cols = [(.085, .17, .022), (.115, .215, .03), (.15, .25, .042), (.19, .28, .055), (.36, .33, .13)]
    for i, c in enumerate(cols): me.materials.append(mat(f'b{i}', c, .5, trans=.0))
    me.polygons.foreach_set('material_index', np.where(C[:, 1] > .5, 4, (C[:, 0] * 3.999).astype(int)).astype(np.int32)); me.update()
    gm = bpy.data.meshes.new('d'); gm.from_pydata([(-1, -1, 0), (2, -1, 0), (2, 2, 0), (-1, 2, 0)], [], [(0, 1, 2, 3)]); go = bpy.data.objects.new('d', gm); gm.materials.append(mat('soil', (.035, .045, .014), 1)); s.collection.objects.link(go)
    world(s, (.75, .85, 1), .75); sun(s, 3.2, (.55, .2, .4), .12); sun(s, 1.0, (-.7, -.4, 0), .2)
    c = bpy.data.objects.new('c', bpy.data.cameras.new('c')); c.data.type = 'ORTHO'; c.data.ortho_scale = T; c.location = (T / 2, T / 2, 1); s.collection.objects.link(c); s.camera = c; s.render.filepath = OUT + '/grass.png'; bpy.ops.render.render(write_still=True)
    im = Image.open(OUT + '/grass.png').convert('RGB'); print(np.array(im).reshape(-1, 3).mean(0)); im.save(REPO + '/assets/grass.jpg', quality=84)


# --- used by fans.py
def pose(v, J, ang):
    M = {}
    for n in S.ORDER:
        par, p, _ = J[n]; e = ang.get(n, (0, 0, 0)); R = S.rot(np.array([0, 1., 0]), e[1]) @ S.rot(np.array([1., 0, 0]), e[0]) @ S.rot(np.array([0, 0, 1.]), e[2]) if any(e) else np.eye(3)
        L = np.eye(4); L[:3, :3] = R; L[:3, 3] = p - R @ p; M[n] = (M[par] if par else np.eye(4)) @ L
    A = np.stack([M[n] for n in S.ORDER]); h = np.concatenate([v, np.ones((len(v), 1))], 1); return np.einsum('vb,bij,vj->vi', S.W19, A, h)[:, :3]


if __name__ == '__main__': grass()
