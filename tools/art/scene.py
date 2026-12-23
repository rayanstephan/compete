"""Step 6: things seen from afar, ray traced once and used as pictures: a tile of real grass blades and a sheet
of spectators. scene.py grass | scene.py crowd <first> <last> | scene.py sheet"""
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


# --- spectators
CW, CH, PEOPLE = 80, 128, 24
def person(i):
    r = np.random.default_rng(100 + i); g = 'female' if i % 3 == 0 else 'male'; age = {'young': 1} if i % 5 else ({'child': .9, 'young': .1} if i % 2 else {'old': .6, 'young': .4}); wt = r.random(); race = np.array(r.dirichlet((.6, .5, .4)))
    t = {}
    for a, wa in age.items():
        for k, w in zip(('caucasian', 'african', 'asian'), race): t[f'macrodetails/{k}-{g}-{a}'] = wa * w
        t[f'macrodetails/universal-{g}-{a}-averagemuscle-averageweight'] = wa * (1 - wt * .8); t[f'macrodetails/universal-{g}-{a}-averagemuscle-maxweight'] = wa * wt * .8
    v = mh.morph(S.RAW, t); v = v - [0, v[:S.NB, 1].min(), 0]; k = .1; return v * k, S.bones(v, k), race, g, r


def pose(v, J, ang):
    M = {}
    for n in S.ORDER:
        par, p, _ = J[n]; e = ang.get(n, (0, 0, 0)); R = S.rot(np.array([0, 1., 0]), e[1]) @ S.rot(np.array([1., 0, 0]), e[0]) @ S.rot(np.array([0, 0, 1.]), e[2]) if any(e) else np.eye(3)
        L = np.eye(4); L[:3, :3] = R; L[:3, 3] = p - R @ p; M[n] = (M[par] if par else np.eye(4)) @ L
    A = np.stack([M[n] for n in S.ORDER]); h = np.concatenate([v, np.ones((len(v), 1))], 1); return np.einsum('vb,bij,vj->vi', S.W19, A, h)[:, :3]


def crowd(lo, hi):
    skin = [np.array(c) for c in ((.62, .38, .27), (.11, .055, .033), (.5, .32, .2))]; hairc = [(.02, .013, .009), (.05, .028, .015), (.14, .08, .035), (.3, .3, .3), (.33, .22, .09)]; legs = [(.03, .045, .09), (.02, .02, .022), (.12, .1, .075), (.06, .08, .12)]
    q = S.QUADS[(S.QUADS < S.NB).all(1)]
    for i in range(lo, hi):
        v0, J, race, g, r = person(i); w = S.W19[:S.NB]; O = S.ORDER.index; tall = v0[:S.NB, 1].max(); sleeve = r.random() < .65
        for po in range(3):
            j = lambda a: a + r.normal(0, .08); sit = {'legL': (-1.45, .12, 0), 'legR': (-1.45, -.12, 0), 'shinL': (1.5, 0, 0), 'shinR': (1.5, 0, 0)}
            if po == 0: ang = {**sit, 'armL': (-.35, 0, -.55), 'armR': (-.35, 0, .55), 'foreL': (-.6, -.5, 0), 'foreR': (-.6, .5, 0), 'spine': (j(.05), j(0), 0), 'head': (j(0), j(0), j(0))}
            elif po == 1: ang = {'armL': (-.5, 0, -.6), 'armR': (-.5, 0, .6), 'foreL': (-.75, -.9, 0), 'foreR': (-.75, .9, 0), 'head': (0, j(0), 0), 'legL': (0, 0, -.06), 'legR': (0, 0, .06)}
            else: ang = {'armL': (0, 0, 1.75 + r.normal(0, .15)), 'armR': (0, 0, -1.75 + r.normal(0, .15)), 'foreL': (0, 0, .5), 'foreR': (0, 0, -.5), 'head': (-.18, j(0), 0), 'legL': (0, 0, -.05), 'legR': (0, 0, .05)}
            v = pose(v0, J, ang)[:S.NB]
            if po == 0: v = v - [0, v[w[:, O('hips')] > .8][:, 1].min() - .06, 0]
            c = v0[q].mean(1); wq = w[q].mean(1); hd = wq[:, O('head')]; torso = wq[:, [O(n) for n in ('spine', 'chest', 'hips', 'clavL', 'clavR', 'armL', 'armR')]].sum(1); fore = wq[:, O('foreL')] + wq[:, O('foreR')]; leg = wq[:, [O(n) for n in ('legL', 'legR', 'shinL', 'shinR')]].sum(1); hipy = J['hips'][1][1]
            m = np.zeros(len(q), int); m[(torso > .5) & (c[:, 1] > hipy - .02)] = 1
            if sleeve: m[fore > .5] = 1
            m[(leg > .5) | ((torso > .5) & (c[:, 1] <= hipy - .02))] = 2; ht = J['head'][1]; crown = (hd > .6) & (c[:, 1] > ht[1] + .045) & ((c[:, 2] < ht[2] + .02) | (c[:, 1] > ht[1] + .098)); m[crown] = 3
            if g == 'female': m[(hd + wq[:, O('neck')] > .5) & (c[:, 2] < ht[2] + .012)] = 3
            from assemble import normals, tri
            nn = normals(v, tri(q)); off = np.zeros(S.NB); np.maximum.at(off, q[m == 1].ravel(), .018); np.maximum.at(off, q[m == 2].ravel(), .012); np.maximum.at(off, q[m == 3].ravel(), .02 if g == 'male' else .032); v2 = v + nn * off[:, None]
            for ps in ('col', 'mask'):
                s = reset(CW * 2, CH * 2, 20 if ps == 'col' else 6); s.render.film_transparent = True; me = bpy.data.meshes.new('p'); me.from_pydata([(a, -c_, b) for a, b, c_ in v2.tolist()], [], q.tolist()); me.update(); o = bpy.data.objects.new('p', me); s.collection.objects.link(o)
                sk = sum(a * b for a, b in zip(skin, race)); rr = np.random.default_rng(i)
                if ps == 'col': ms = [mat('s', sk), mat('t', (.62, .62, .62), .9), mat('l', legs[rr.integers(4)], .9), mat('h', hairc[3 if i % 10 == 0 else rr.integers(3) if race[0] < .7 else rr.integers(5)], .8)]
                else: ms = [mat(str(k), (1, 1, 1) if k == 1 else (0, 0, 0), emit=True) for k in range(4)]
                for x in ms: me.materials.append(x)
                me.polygons.foreach_set('material_index', m.astype(np.int32)); me.polygons.foreach_set('use_smooth', np.ones(len(q), bool)); me.update(); world(s, (.6, .7, .9), .55); sun(s, 2.6, (.75, .15, .3)); sun(s, 1.2, (.9, 0, -.8))
                cm = bpy.data.objects.new('c', bpy.data.cameras.new('c')); cm.data.type = 'ORTHO'; cm.data.ortho_scale = 2.24; cm.location = (0, -5, 1.05 + 5 * math.tan(.14)); cm.rotation_euler = (math.pi / 2 - .14, 0, 0); s.collection.objects.link(cm); s.camera = cm
                s.render.filepath = f'{OUT}/fan_{i}_{po}_{ps}.png'; bpy.ops.render.render(write_still=True)


def sheet():
    A = Image.new('RGBA', (CW * PEOPLE, CH * 3)); M = Image.new('L', A.size)
    for i in range(PEOPLE):
        for p in range(3): a = Image.open(f'{OUT}/fan_{i}_{p}_col.png').convert('RGBA').resize((CW, CH), Image.LANCZOS); A.paste(a, (i * CW, p * CH)); M.paste(Image.open(f'{OUT}/fan_{i}_{p}_mask.png').convert('L').resize((CW, CH), Image.LANCZOS), (i * CW, p * CH))
    A.save(REPO + '/assets/crowd.png'); M.save(REPO + '/assets/crowd-shirts.jpg', quality=85); b = Image.new('RGBA', A.size, (40, 60, 90, 255)); b.alpha_composite(A); b.convert('RGB').save('/tmp/crowd.jpg')


if __name__ == '__main__':
    {'grass': grass, 'crowd': lambda: crowd(int(sys.argv[2]), int(sys.argv[3])), 'sheet': sheet}[sys.argv[1]]()
