"""Step 6b: the spectators. Real clothes, hair, shoes and skin from the MakeHuman data (CC0) on posed bodies, ray traced
once and used as small pictures. fans.py draw <first> <last>, then fans.py sheet.
crowd.webp is the picture; crowd-dye.webp says what the game may colour: red the shirt, green and blue the scarf's stripes."""
import glob, math, os, sys
import numpy as np
from PIL import Image, ImageFilter
import bpy
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import mh, shape as S
from scene import reset, sun, world, pose, REPO
from garments import OUT
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.ndimage import distance_transform_edt

CW, CH, PEOPLE, POSES, SEE = 100, 160, 32, 4, 2  # picture size of one person, and how much finer it is drawn
MEN = ['male_casualsuit03', 'male_casualsuit04', 'male_casualsuit06', 'male_casualsuit02', 'male_casualsuit04', 'male_casualsuit05']
WOMEN = ['female_casualsuit01', 'female_sportsuit01', 'female_casualsuit01']
HIM = ['short01', 'short02', 'short03', 'short04', 'short02', 'short04']
HER = ['long01', 'ponytail01', 'bob01', 'bob02', 'braid01', 'toigo_blunt_bob_with_bangs', 'toigo_curled_under_bob']
HAIR = [(.018, .012, .009), (.03, .018, .012), (.06, .033, .018), (.11, .062, .03), (.3, .19, .08)]
KNIT = [(.045, .05, .06), (.02, .02, .024), (.07, .075, .085), (.03, .045, .085), (.1, .085, .06)]


def small(name, grey=False, size=512):
    """A texture, made small, as a Blender picture. grey: colour taken out and evened, ready to be dyed."""
    f = glob.glob(f'{mh.ROOT}/textures/{name}.*')[0]; out = f'{OUT}/s{"g" if grey else ""}_{name}.png'
    if not os.path.exists(out):
        im = Image.open(f).convert('RGBA').resize((size, size), Image.LANCZOS)
        if grey: a = np.asarray(im.convert('L')).astype(float); m = np.median(a); a = np.clip(206 * (a / max(m, 1)) ** .7, 60, 245).astype(np.uint8); im = Image.fromarray(a).convert('RGBA')
        im.save(out + f'.{os.getpid()}.png'); os.replace(out + f'.{os.getpid()}.png', out)
    i = bpy.data.images.load(out); return i


def stuff(name, colour=None, image=None, rough=.8, cut=False, mask=None):
    m = bpy.data.materials.new(name); m.use_nodes = True; n, l = m.node_tree.nodes, m.node_tree.links; out = n['Material Output']; b = n['Principled BSDF']; b.inputs['Roughness'].default_value = rough
    if mask is not None: e = n.new('ShaderNodeEmission'); e.inputs[0].default_value = (*mask, 1); src = e.outputs[0]
    else: b.inputs['Base Color'].default_value = (*(colour or (1, 1, 1)), 1); src = b.outputs[0]
    if image is not None:
        t = n.new('ShaderNodeTexImage'); t.image = image
        if mask is None:
            if colour: x = n.new('ShaderNodeMix'); x.data_type = 'RGBA'; x.blend_type = 'MULTIPLY'; x.inputs[0].default_value = 1; l.new(t.outputs[0], x.inputs[6]); x.inputs[7].default_value = (*colour, 1); l.new(x.outputs[2], b.inputs['Base Color'])
            else: l.new(t.outputs[0], b.inputs['Base Color'])
        if cut: k = n.new('ShaderNodeMixShader'); c = n.new('ShaderNodeBsdfTransparent'); l.new(t.outputs[1], k.inputs[0]); l.new(c.outputs[0], k.inputs[1]); l.new(src, k.inputs[2]); src = k.outputs[0]
    l.new(src, out.inputs[0]); return m


def piece(name, v0, posed):
    """Clothes or hair hung on the body: points, faces, where each corner reads its picture, joined parts, body faces hidden below."""
    meta, a = mh.pack(f'proxies/{name}.pack'); r = a['refs'].reshape(-1, 3).astype(int); w = a['weights'].reshape(-1, 3); off = a['offsets'].reshape(-1, 3).astype(float)
    k = [abs(v0[p][i] - v0[q][i]) / d for i, (p, q, d) in zip((0, 1, 2), meta['scale'])]
    v = (v0[r] * w[..., None]).sum(1) + off * k; W = (S.W19[r] * w[..., None]).sum(1)
    if name.startswith('hair'): W[:] = 0; W[:, S.ORDER.index('head')] = 1
    W /= np.maximum(W.sum(1, keepdims=True), 1e-6); cut = np.cumsum(a['faceSizes'])[:-1]; fs = np.split(a['faceVerts'].astype(int), cut); uv = a['uvs'].reshape(-1, 2)[a['faceUVs'].astype(int)]
    e = np.array([(x[0], y) for x in fs for y in x[1:]]); _, part = connected_components(coo_matrix((np.ones(len(e)), e.T), (len(v), len(v))), False)
    top = np.zeros(part.max() + 1); np.maximum.at(top, part, v0[r].mean(1)[:, 1]); hung = posed(v, W)
    return hung, [f.tolist() for f in fs], uv, top[part[[f[0] for f in fs]]], a['deleteVerts'].astype(int)


def draw(lo, hi):
    for i in range(lo, hi):
        r = np.random.default_rng(700 + i); her = i % 5 in (1, 3); kid = i % 8 == 6; old = i % 9 == 4; race = ('caucasian', 'caucasian', 'african', 'caucasian', 'asian', 'african', 'caucasian', 'asian')[(i * 5 + i // 8) % 8]; g = 'female' if her else 'male'
        age = {'child': .8, 'young': .2} if kid else {'old': .7, 'young': .3} if old else {'young': 1}; heavy = 0 if kid else r.random() ** 1.4 * .9; t = {}
        for a, wa in age.items(): t[f'macrodetails/{race}-{g}-{a}'] = wa; t[f'macrodetails/universal-{g}-{a}-averagemuscle-averageweight'] = wa * (1 - heavy); t[f'macrodetails/universal-{g}-{a}-averagemuscle-maxweight'] = wa * heavy
        raw = mh.morph(S.RAW, t); raw = (raw - [0, raw[:S.NB, 1].min(), 0]) * .1; J = S.bones(raw, 1.0)
        fit = (WOMEN if her else MEN)[r.integers(3 if her else 6)]; own = fit == 'male_casualsuit05'; hair = (HER[(i * 3) % 7] if her else HIM[(i * 5) % 6]); bald = not her and old and i % 2 == 0
        if race == 'african' and not her: hair = 'short01' if i % 3 else 'afro01'
        tone = (.42, .41, .39) if old else HAIR[r.integers(5 if race == 'caucasian' else 2)]; sleeves = not own and r.random() < .6; scarf = i % 3 == 0 or r.random() < .2; beanie = not scarf and r.random() < .22; cloth = KNIT[r.integers(5)]; jeans = [(1, 1, 1), (.55, .56, .6), (.8, .8, .82), (.35, .35, .38)][r.integers(4)]
        face = f'skin_{"old" if old else "middleage" if r.random() < .4 else "young"}_{race}_{g}'; face = face if glob.glob(f'{mh.ROOT}/textures/{face}.*') else f'skin_young_{race}_{g}'; turn = r.uniform(-.5, .5)
        for po in range(POSES):
            q = np.random.default_rng(i * 10 + po); j = lambda a, s=.08: a + q.normal(0, s); sit = {'legL': (-1.42, j(.16), 0), 'legR': (-1.42, j(-.16), 0), 'shinL': (j(1.45), 0, 0), 'shinR': (j(1.45), 0, 0)}
            look = (j(.05), j(0, .22), j(0, .05)); how = (i * 7 + po) % 5
            if po == 0:
                arms = [{'armL': (-.45, 0, -.62), 'armR': (-.45, 0, .62), 'foreL': (-.75, -.35, 0), 'foreR': (-.75, .35, 0)}, # hands on the knees
                        {'armL': (-.35, 0, -.7), 'armR': (-.35, 0, .7), 'foreL': (-1.25, -1.25, 0), 'foreR': (-1.25, 1.25, 0)}, # arms folded
                        {'armL': (-.75, 0, -.6), 'armR': (-.75, 0, .6), 'foreL': (-1.0, -.75, 0), 'foreR': (-1.0, .75, 0)}, # clapping
                        {'armL': (-.35, 0, -.62), 'armR': (-.7, 0, .7), 'foreL': (-.6, -.5, 0), 'foreR': (-1.75, .35, 0)}, # hand to the chin
                        {'armL': (-.6, 0, -.7), 'armR': (-.6, 0, .7), 'foreL': (-.5, -.55, 0), 'foreR': (-.5, .55, 0)}][how]
                ang = {**sit, **arms, 'spine': (j(.16, .1), j(0), 0), 'head': look}
            elif po == 1: ang = {'armL': (j(-.6), 0, -.6), 'armR': (j(-.6), 0, .6), 'foreL': (-1.1, -.8, 0), 'foreR': (-1.1, .8, 0), 'head': look, 'legL': (0, 0, -.05), 'legR': (0, 0, .05)} if how < 3 else {'armL': (0, 0, -.78), 'armR': (0, 0, .78), 'foreL': (-.3, 0, 0), 'foreR': (-.3, 0, 0), 'head': look, 'legL': (0, 0, -.05), 'legR': (0, 0, .05)}
            elif po == 2: ang = {'armL': (0, 0, j(1.75, .2)), 'armR': (0, 0, j(-1.75, .2)), 'foreL': (0, 0, .4), 'foreR': (0, 0, -.4), 'head': (-.2, look[1], 0), 'legL': (0, 0, -.08), 'legR': (0, 0, .08)}
            elif scarf: ang = {'armL': (0, 0, 1.5), 'armR': (0, 0, -1.5), 'foreL': (0, 0, .75), 'foreR': (0, 0, -.75), 'head': (-.12, look[1], 0)}
            else: ang = {'armL': (0, 0, 1.9), 'armR': (j(-.5), 0, .5), 'foreL': (0, 0, .5), 'foreR': (-1.7, .3, 0), 'head': (-.15, look[1], 0), 'legL': (0, 0, -.08), 'legR': (0, 0, .08)} # one fist up
            full = pose(raw, J, ang); M = {}
            def posed(v, W, ang=ang):
                keep = S.W19; S.W19 = W; out = pose(v, J, ang); S.W19 = keep; return out
            drop = [0, full[:S.NB][S.W19[:S.NB, 0] > .8][:, 1].min() - .06, 0] if po == 0 else [0, 0, 0]
            hung = [piece('outfit_' + fit, raw, posed), piece(f'shoes_shoes0{1 + i % 6}', raw, posed)] + ([] if bald else [piece('hair_' + hair, raw, posed)])
            # The body, without what the clothes hide. Long sleeves are its own forearms, thickened.
            gone = np.zeros(len(raw), bool); [gone.__setitem__(h[4], True) for h in hung[:2]]; ids = np.where((S.QUADS < S.NB).all(1))[0]; Q = S.QUADS[ids]; ids = ids[~gone[Q].any(1)]; Q = S.QUADS[ids]
            w = S.W19[Q].mean(1); O = S.ORDER.index; c0 = raw[Q].mean(1); arm = w[:, O('armL')] + w[:, O('armR')] + w[:, O('foreL')] + w[:, O('foreR')]; sleeve = (arm > .5) if sleeves else np.zeros(len(Q), bool); sleeve |= (w[:, O('spine')] + w[:, O('hips')] + w[:, O('chest')] > .5) & (c0[:, 1] < J['chest'][1][1] + .12) # no bare tummies
            crown = (w[:, O('head')] > .6) & (c0[:, 1] > J['head'][1][1] + .125 * raw[:S.NB, 1].max() / 1.7) if beanie else np.zeros(len(Q), bool)
            from assemble import normals, tri
            nn = normals(full[:S.NB], tri(S.QUADS[(S.QUADS < S.NB).all(1)])); push = np.zeros(S.NB); np.maximum.at(push, Q[sleeve].ravel(), .016); np.maximum.at(push, Q[crown].ravel(), .03); body = full[:S.NB] + nn * push[:, None]
            for ps in ('col', 'mask'):
                s = reset(CW * SEE, CH * SEE, 24 if ps == 'col' else 8); s.render.threads = 1; s.render.film_transparent = True; s.cycles.max_bounces = 4; s.cycles.transparent_max_bounces = 12; dye = ps == 'mask'; K = lambda c: c if dye else None; no = (0, 0, 0)
                def add(v, f, uv, mats, which):
                    v = v - drop; me = bpy.data.meshes.new('p'); me.from_pydata([(x, -z, y) for x, y, z in v.tolist()], [], f)
                    if uv is not None: me.uv_layers.new(name='u').data.foreach_set('uv', np.asarray(uv, np.float32).ravel())
                    for m in mats: me.materials.append(m)
                    me.polygons.foreach_set('material_index', np.asarray(which, np.int32)); me.polygons.foreach_set('use_smooth', np.ones(len(f), bool)); me.update(); o = bpy.data.objects.new('p', me); s.collection.objects.link(o); o.rotation_euler = (0, 0, turn)
                shirt = stuff('t', (.66, .66, .66), mask=K((1, 0, 0)), rough=.9)
                add(body, Q.tolist(), S.UVS[S.QUV[ids]], [stuff('s', None, small(face), .5, mask=K(no)), shirt, stuff('b', cloth, mask=K((1, 0, 0) if i % 2 else no), rough=1)], np.where(sleeve, 1, np.where(crown, 2, 0)))
                v, f, uv, top, _ = hung[0]; upper = top > .62 * raw[:S.NB, 1].max(); pic = f'outfit_{fit}'; solid = pic + '_solid' if glob.glob(f'{mh.ROOT}/textures/{pic}_solid.*') else pic
                add(v, f, uv, [stuff('j', jeans, small(pic), .9, mask=K(no)), stuff('u', None, small(pic if own else solid, not own), .9, mask=K(no if own else (1, 0, 0)))], upper)
                v, f, uv, _, _ = hung[1]; add(v, f, uv, [stuff('f', None, small(f'outfit_shoes0{1 + i % 6}'), .6, mask=K(no))], np.zeros(len(f)))
                if not bald and not beanie:
                    v, f, uv, _, _ = hung[2]; name = f'hair_{hair}_dye'; name = name if glob.glob(f'{mh.ROOT}/textures/{name}.*') else f'hair_{hair}'; add(v, f, uv, [stuff('h', tuple(min(1, 2.6 * x) for x in tone), small(name), .55, True, mask=K(no))], np.zeros(len(f)))
                if scarf:
                    n1 = J['neck'][1]; n2 = J['head'][1]; size = raw[:S.NB, 1].max() / 1.75; WC = lambda n: np.eye(19)[[O('chest')] * n]; stripes = [stuff('A', (.8, .8, .8), mask=K((0, 1, 0)), rough=1), stuff('B', (.8, .8, .8), mask=K((0, 0, 1)), rough=1)]
                    if po < 3: # round the neck, both ends down the chest
                        a = np.linspace(0, 2 * np.pi, 25)[:-1]; b = np.linspace(0, 2 * np.pi, 9)[:-1]; A, B = np.meshgrid(a, b, indexing='ij'); R = (.088 + .03 * np.cos(B)) * size; ring = np.stack([np.sin(A) * R, np.sin(B) * .045 * size - .022 * np.cos(A) * size, np.cos(A) * R * 1.05], -1).reshape(-1, 3) + (n1 + n2) / 2 * [1, 1, 1] - [0, .012 * size, 0]
                        add(posed(ring, WC(len(ring))), [[x * 8 + y, (x + 1) % 24 * 8 + y, (x + 1) % 24 * 8 + (y + 1) % 8, x * 8 + (y + 1) % 8] for x in range(24) for y in range(8)], None, stripes, [x // 3 % 2 for x in range(24) for y in range(8)])
                        chest = raw[:S.NB][(S.W19[:S.NB, O('chest')] > .3) | (S.W19[:S.NB, O('spine')] > .3)]
                        for e in (-1, 1):
                            p = []; L = 10 + (e > 0) * 2
                            for k in range(L + 1):
                                y = (n1[1] - .01 * size) - k * .037 * size; x = e * (.055 + .0015 * k) * size; near = chest[(abs(chest[:, 1] - y) < .03) & (abs(chest[:, 0] - x) < .05)]; z = (near[:, 2].max() if len(near) else n1[2] + .1) + .034
                                p += [(x - .042 * size, y, z), (x + .042 * size, y, z)]
                            p = np.array(p); add(posed(p, WC(len(p))), [[2 * k, 2 * k + 1, 2 * k + 3, 2 * k + 2] for k in range(L)], None, stripes, [k // 2 % 2 for k in range(L)])
                    else: # held up between the hands
                        w9 = S.W19[:S.NB]; hands = [full[:S.NB][w9[:, O('hand' + h)] > .9].mean(0) for h in 'RL']; p = [(*(hands[0] * (1 - u) + hands[1] * u + [0, -.05 * math.sin(math.pi * u) + d, .02]),) for u in np.linspace(-.06, 1.06, 15) for d in (.075, -.085)]
                        add(np.array(p), [[2 * k, 2 * k + 1, 2 * k + 3, 2 * k + 2] for k in range(14)], None, stripes, [k // 2 % 2 for k in range(14)])
                world(s, (.62, .72, .9), .5); sun(s, 3.0, (.8, .1, .35), .4); sun(s, 1.5, (.85, 0, -.8), .4)
                cm = bpy.data.objects.new('c', bpy.data.cameras.new('c')); cm.data.type = 'ORTHO'; cm.data.ortho_scale = 2.24; cm.location = (0, -5, 1.05 + 5 * math.tan(.14)); cm.rotation_euler = (math.pi / 2 - .14, 0, 0); s.collection.objects.link(cm); s.camera = cm
                s.render.filepath = f'{OUT}/person_{i}_{po}_{ps}.png'; bpy.ops.render.render(write_still=True)


def sheet():
    A = np.zeros((CH * POSES, CW * PEOPLE, 4), np.uint8); M = np.zeros((CH * POSES, CW * PEOPLE, 3), np.uint8)
    for i in range(PEOPLE):
        for p in range(POSES):
            a = Image.open(f'{OUT}/person_{i}_{p}_col.png').convert('RGBa').resize((CW, CH), Image.LANCZOS).convert('RGBA'); a = np.array(a); near = distance_transform_edt(a[..., 3] < 128, return_distances=False, return_indices=True); a[..., :3] = a[near[0], near[1], :3] # colour runs on past the edge
            m = np.array(Image.open(f'{OUT}/person_{i}_{p}_mask.png').convert('RGB').resize((CW, CH), Image.LANCZOS))[near[0], near[1]]; A[p * CH:(p + 1) * CH, i * CW:(i + 1) * CW] = a; M[p * CH:(p + 1) * CH, i * CW:(i + 1) * CW] = m
    Image.fromarray(A).save(REPO + '/assets/crowd.webp', quality=86, alpha_quality=80, method=6, exact=True); Image.fromarray(M).save(REPO + '/assets/crowd-dye.webp', quality=80, method=6)
    b = Image.new('RGBA', (CW * PEOPLE, CH * POSES), (40, 60, 90, 255)); b.alpha_composite(Image.fromarray(A)); b.convert('RGB').save(OUT + '/people.jpg')


if __name__ == '__main__': draw(int(sys.argv[2]), int(sys.argv[3])) if sys.argv[1] == 'draw' else sheet()
