"""Step 4: face shapes, the ten-year-old, two detail levels, baked folds. Writes assets/players.bin + .json."""
import json, os, sys
import numpy as np
from PIL import Image
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from scipy.spatial import cKDTree
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import mh, shape as S, assemble as G
from garments import add, arrays, fresh, OUT
REPO = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../..'))
Z = np.load(OUT + '/source.npz'); SRC = {p: {k: Z[f'{p}_{k}'] for k in ('v', 'f', 'uv', 'src', 'ref') if f'{p}_{k}' in Z} for p in G.PARTS}
A, KA, NB = G.A, G.KA, S.NB
both = lambda k, w: {k.replace('l-', 'l-', 1): w, k.replace('/l-', '/r-', 1): w}
EX = 'expression/units/caucasian/'

FACES = {  # face sliders the game mixes for made-up faces, each about "one step" away from the average face
    'noseWide': {'nose/nose-scale-horiz-incr': .7, 'nose/nose-flaring-incr': .5}, 'noseNarrow': {'nose/nose-scale-horiz-decr': .8, 'nose/nose-flaring-decr': .3},
    'noseLong': {'nose/nose-scale-vert-incr': .5, 'nose/nose-hump-incr': .5, 'nose/nose-scale-depth-incr': .4}, 'noseSmall': {'nose/nose-scale-vert-decr': .4, 'nose/nose-scale-depth-decr': .5},
    'jawWide': {'head/head-square': .7, 'chin/chin-width-incr': .6}, 'jawNarrow': {'head/head-invertedtriangular': .7, 'chin/chin-width-decr': .4},
    'chinLong': {'chin/chin-height-incr': .5, 'chin/chin-prominent-incr': .5}, 'round': {'head/head-round': .7, 'head/head-fat-incr': .5}, 'lean': {'head/head-fat-decr': .8, **both('cheek/l-cheek-bones-incr', .5), **both('cheek/l-cheek-volume-decr', .4)},
    'longFace': {'head/head-scale-vert-incr': .35, 'head/head-oval': .5}, 'eyesBig': {**both('eyes/l-eye-scale-incr', .5)}, 'eyesNarrow': {**both('eyes/l-eye-height2-decr', .7), **both('eyes/l-eye-scale-decr', .3)},
    'eyesWide': {**both('eyes/l-eye-trans-out', .6)}, 'browLow': {'eyebrows/eyebrows-trans-down': .8, 'forehead/forehead-nubian-decr': .4}, 'lipsFull': {'mouth/mouth-upperlip-volume-incr': .7, 'mouth/mouth-lowerlip-volume-incr': .7}, 'lipsThin': {'mouth/mouth-upperlip-volume-decr': .6, 'mouth/mouth-lowerlip-volume-decr': .6},
    'mouthWide': {'mouth/mouth-scale-horiz-incr': .6}, 'ears': {**both('ears/l-ear-wing-incr', .6), **both('ears/l-ear-scale-incr', .5)}, 'older': {'head/head-age-incr': .7},
    'african': 'african', 'caucasian': 'caucasian', 'asian': 'asian',
    'smile': {EX + 'mouth-corner-puller': .75, EX + 'mouth-upward-retraction': .15, EX + 'eye-left-slit': .12, EX + 'eye-right-slit': .12},
}
# Drawn from Rayan's description and photo of Peter, by eye: a full, round face, soft wide nose, big closed smile.
PETER = {'head/head-round': .55, 'head/head-fat-incr': .75, **both('cheek/l-cheek-volume-incr', .7), 'nose/nose-scale-horiz-incr': .45, 'nose/nose-flaring-incr': .2, 'nose/nose-scale-depth-decr': .1,
         'mouth/mouth-scale-horiz-incr': .3, 'mouth/mouth-lowerlip-volume-incr': .25, 'chin/chin-width-incr': .3, **both('eyes/l-eye-height2-decr', .15),
         EX + 'mouth-corner-puller': .8, EX + 'mouth-upward-retraction': .1, EX + 'eye-left-slit': .15, EX + 'eye-right-slit': .15}

PETER_FIT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'peter-face.npz')  # his measured face shape, as moves of the child's vertices


def raw_delta(t):
    if isinstance(t, str): t = {f'macrodetails/{t}-male-young': 1, **{f'macrodetails/{r}-male-young': -1 / 3 for r in S.E3}}; t[f'macrodetails/{[k for k in S.E3][0]}-male-young'] = t.get('macrodetails/caucasian-male-young', 0); race = True
    else: race = False
    for k in t:
        if k not in S.KNOWN: print('!! no target', k)
    return mh.morph(np.zeros_like(S.RAW), {k: w for k, w in t.items() if k in S.KNOWN})


def race_delta(r):
    t = {f'macrodetails/{x}-male-young': (1 if x == r else 0) - 1 / 3 for x in S.E3}; d = mh.morph(np.zeros_like(S.RAW), t)
    return d


hw = S.W19[:, S.ORDER.index('head')]  # how much each vertex belongs to the head
def face_delta(name):
    t = FACES[name]
    if isinstance(t, str):
        d = race_delta(t); d = d - d[S.BM['joints'][next(x['head'] for x in S.BM['bones'] if x['name'] == 'head')]].mean(0)
    else: d = mh.morph(np.zeros_like(S.RAW), {k: w for k, w in t.items() if k in S.KNOWN or print('!! no target', k)})
    w = np.clip((A[:, 1] - 1.52) / .1, 0, 1)[:, None] * (hw[:, None] > .02); return d * KA * w


def fit(delta_body, p):
    """Movement of every vertex of part p when the body moves by delta_body."""
    s = SRC[p]
    if 'ref' in s: return delta_body[s['ref']]
    if p == 'eyes': return G.proxy('eyes_low-poly', A + delta_body)[0] - s['v']
    T = cKDTree(A[:NB]); d, i = T.query(s['v'], k=48); sig = .03 if p in ('shirt', 'shorts') else .012
    w = np.exp(-(d - d[:, :1]) ** 2 / (2 * sig ** 2)); w /= w.sum(1, keepdims=True); return np.einsum('ij,ijk->ik', w, delta_body[i])


def weights(p):
    s = SRC[p]
    if 'ref' in s: return S.W19[s['ref']]
    if p == 'eyes': w = np.zeros((len(s['v']), 19)); w[:, S.ORDER.index('head')] = 1; return w
    T = cKDTree(A[:NB]); d, i = T.query(s['v'], k=48); sig = {'shirt': .035, 'shorts': .03}.get(p, .01)
    w = np.exp(-(d - d[:, :1]) ** 2 / (2 * sig ** 2)); w /= w.sum(1, keepdims=True); W = np.einsum('ij,ijk->ik', w, S.W19[i]); O = S.ORDER.index
    if p == 'boots': W[:] = 0; W[:, O('footL')] = s['v'][:, 0] > 0; W[:, O('footR')] = s['v'][:, 0] <= 0; k = np.clip((s['v'][:, 1] - .085) / .05, 0, 1); W[:, O('shinL')] = k * W[:, O('footL')]; W[:, O('shinR')] = k * W[:, O('footR')]; W[:, O('footL')] *= 1 - k; W[:, O('footR')] *= 1 - k
    if p == 'shirt':  # the tail lies on the shorts and moves with them; higher up it hangs from the hips
        q, u = SRC['shorts'], weights('shorts'); dd, j = cKDTree(q['v']).query(s['v'], k=40); g = np.exp(-(dd - dd[:, :1]) ** 2 / (2 * .022 ** 2)); g /= g.sum(1, keepdims=True); lap = np.einsum('ij,ijk->ik', g, u[j])
        for b in ('legL', 'legR'): W[:, O('hips')] += W[:, O(b)]; W[:, O(b)] = 0
        k = np.clip((.99 - s['v'][:, 1]) / .07, 0, 1)[:, None] * (abs(s['v'][:, :1]) < .3); W = W * (1 - k) + lap * k
    if p == 'shorts':
        for a, b in (('spine', 'hips'), ('chest', 'hips'), ('shinL', 'legL'), ('shinR', 'legR')): W[:, O(b)] += W[:, O(a)]; W[:, O(a)] = 0
    return W


def reduce(p, ratio):
    """Fewer triangles, texture corners kept. Returns v, f, uv(corners)."""
    s = SRC[p]
    if ratio >= 1: return s['v'], s['f'], s['uv']
    fresh(); o = add('x', s['v'], s['f']); l = o.data.uv_layers.new(name='u'); l.data.foreach_set('uv', s['uv'].reshape(-1)); m = o.modifiers.new('d', 'DECIMATE'); m.ratio = ratio
    if p == 'head': # keep the face, spend less on the skull
        g = o.vertex_groups.new(name='g'); v = s['v']
        for i in range(len(v)): g.add([i], .02 if v[i, 1] < 1.56 else .05 if abs(v[i, 0]) > .066 and 1.55 < v[i, 1] < 1.73 else float(np.clip(1 - .85 * np.clip((v[i, 2] - .06) / .05, 0, 1) * np.clip((v[i, 1] - 1.55) / .03, 0, 1), .05, 1)), 'REPLACE')
        m.vertex_group = 'g'
    if p in ('head', 'arms'): # the two meet round the neck: keep every point of that edge, or a crack opens there
        e = np.sort(np.concatenate([s['f'][:, [0, 1]], s['f'][:, [1, 2]], s['f'][:, [2, 0]]]), 1); q, n = np.unique(e, axis=0, return_counts=True); rim = np.unique(q[n == 1]); rim = rim[(s['v'][rim, 1] > 1.42) & (np.abs(s['v'][rim, 0]) < .1)]
        g = o.vertex_groups.get('g') or o.vertex_groups.new(name='g')
        if p == 'arms': g.add(list(range(len(s['v']))), 1.0, 'REPLACE'); m.vertex_group = 'g'
        g.add([int(i) for i in rim], 0.0, 'REPLACE')
    e = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); e.calc_loop_triangles()
    v = np.array([x.co for x in e.vertices]); f = np.array([t.vertices for t in e.loop_triangles]); lp = np.array([t.loops for t in e.loop_triangles]); u = np.empty(len(e.uv_layers[0].data) * 2); e.uv_layers[0].data.foreach_get('uv', u)
    return v, f, u.reshape(-1, 2)[lp]


def carry(p, v, data):
    """Read per-vertex data of the full part at new points on its surface."""
    s = SRC[p]
    if v is s['v']: return data
    b = BVHTree.FromPolygons([tuple(x) for x in s['v']], [tuple(int(i) for i in t) for t in s['f']]); out = []
    for x in v:
        co, _, i, _ = b.find_nearest(Vector(x)); t = s['f'][i]; a, q, c = s['v'][t]; e0, e1, e2 = q - a, c - a, np.array(co) - a
        d00, d01, d11, d20, d21 = e0 @ e0, e0 @ e1, e1 @ e1, e2 @ e0, e2 @ e1; dn = max(d00 * d11 - d01 * d01, 1e-18); y = (d11 * d20 - d01 * d21) / dn; z = (d00 * d21 - d01 * d20) / dn
        out.append((1 - y - z) * data[t[0]] + y * data[t[1]] + z * data[t[2]])
    return np.array(out)


def main():
    child = S.body(S.CHILD, 1.585)[0]; kc = S.body(S.CHILD, 1.585)[1]
    ct = dict(S.CHILD)
    for k, w in PETER.items():
        if k in S.KNOWN: ct[k] = ct.get(k, 0) + w
        else: print('!! no target', k)
    face = mh.morph(S.RAW, ct) - mh.morph(S.RAW, S.CHILD)
    if os.path.exists(PETER_FIT): face = np.load(PETER_FIT)['delta'].astype(float) + mh.morph(S.RAW, {EX + 'mouth-corner-puller': .4, 'nose/nose-scale-depth-decr': .4, 'nose/nose-point-width-incr': .3}) - S.RAW  # measured, in place of the sliders; the smile a touch bigger, to read from further off
    child = child + face * kc * np.clip((child[:, 1] - 1.33) / .1, 0, 1)[:, None]
    JC = S.bones(child / kc, kc)
    dchild = child - A; names = list(FACES); dfaces = [face_delta(n) for n in names]
    blob, head = [], {'bones': S.ORDER, 'parts': G.PARTS, 'faces': names, 'lift': G.LIFT, 'levels': []}
    for who, J in (('adult', G.JA), ('child', JC)): head[who] = {n: [J[n][0], *[round(float(x), 5) for x in J[n][1]], None if J[n][2] is None else (['yaw', float(J[n][2][1])] if isinstance(J[n][2], tuple) else [round(float(x), 5) for x in J[n][2] / np.linalg.norm(J[n][2])])] for n in S.ORDER}
    def put(a, t):
        a = np.ascontiguousarray(a.astype(t)); off = sum(len(b) for b in blob); b = a.tobytes(); blob.append(b + b'\0' * (-len(b) % 4)); return [t, off, int(a.size)]
    per = {p: (weights(p), fit(dchild, p), np.stack([fit(d, p) for d in dfaces], 1) if p in ('head', 'eyes') else None) for p in G.PARTS}
    near = {'head': .62, 'arms': .5, 'knees': 1, 'shirt': .26, 'shorts': .3, 'socks': 1, 'boots': .6, 'eyes': 1}
    far = {'head': .17, 'arms': .1, 'knees': .35, 'shirt': .075, 'shorts': .09, 'socks': .4, 'boots': .16, 'eyes': 1}
    low = {}
    for li, R in enumerate((near, far)):
        VP, CP, WP, F, U, part, FD, base = [], [], [], [], [], [], [], 0
        for pi, p in enumerate(G.PARTS):
            v, f, uv = reduce(p, R[p]); w, c, fd = per[p]; w = carry(p, v, w); c = carry(p, v, c)
            if fd is not None: fd = carry(p, v, fd.reshape(len(fd), -1)).reshape(len(v), -1, 3); FD.append((base, fd))
            if p == 'eyes': uv = G.rect('eye', uv[..., 0], 1 - uv[..., 1], .001)
            low[li, p] = (v, f, uv); VP.append(v); CP.append(c); WP.append(w); F.append(f + base); U.append(uv); part.append(np.full(len(f), pi)); base += len(v)
        v, c, w, f, u, part = (np.concatenate(x) for x in (VP, CP, WP, F, U, part))
        key = np.concatenate([f.reshape(-1, 1), np.round(u.reshape(-1, 2) * 8192).astype(int)], 1); q, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); inv = inv.reshape(-1); pid = q[:, 0]; uu = u.reshape(-1, 2)[first]
        top = np.argsort(-w, 1)[:, :4]; tw = np.take_along_axis(w, top, 1); tw /= tw.sum(1, keepdims=True); tq = np.round(tw * 255).astype(int); tq[:, 0] += 255 - tq.sum(1)
        n = FD[0][1].shape[1]; md = []; b0 = FD[0][0]; fdv = np.zeros((len(v), n, 3)); [fdv.__setitem__(slice(b, b + len(d)), d) for b, d in FD]; hid = np.where(abs(fdv).max((1, 2)) > 2e-5)[0]
        L = {'points': len(v), 'vertices': len(pid), 'triangles': len(f), 'partOf': {p: [int(np.where(part == i)[0].min()), int((part == i).sum())] for i, p in enumerate(G.PARTS)},
             'pos': put(np.round(v * 18000), 'int16'), 'child': put(np.round((v + c) * 18000), 'int16'), 'weights': put(tq, 'uint8'), 'joints': put(top, 'uint8'), 'point': put(pid, 'uint16'), 'uv': put(np.round(uu * 65535), 'uint16'), 'index': put(inv, 'uint16'),
             'faceIds': put(hid, 'uint16'), 'face': put(np.round(np.clip(fdv[hid].transpose(1, 0, 2) * 6000, -127, 127)), 'int8')}
        head['levels'].append(L); print('level', li, len(f), 'triangles', len(pid), 'vertices', {p: int((part == i).sum()) for i, p in enumerate(G.PARTS)})
    # scalp: the part of the head that grows hair, for the hair maker
    s = SRC['head']; uvc = np.zeros((len(s['v']), 2)); uvc[s['f'].reshape(-1)] = s['uv'].reshape(-1, 2); w, c, fd = per['head']
    own = os.path.join(os.path.dirname(PETER_FIT), 'peter-hairline.png')  # his hairline, measured
    for key, m in (('scalp', np.load(OUT + '/hairmask.npy')), ('own', np.asarray(Image.open(own)).astype(float) / 255)):
        grow = m[np.clip((uvc[:, 1] * 2 * len(m)).astype(int), 0, len(m) - 1), np.clip((uvc[:, 0] * 2 * len(m)).astype(int), 0, len(m) - 1)]
        f = s['f'][(grow[s['f']].max(1) > .05)]; use = np.unique(f); r = -np.ones(len(grow), int); r[use] = np.arange(len(use))
        head[key] = {'points': len(use), 'pos': put(np.round(s['v'][use] * 18000), 'int16'), 'child': put(np.round((s['v'] + c)[use] * 18000), 'int16'), 'grow': put(np.round(grow[use] * 255), 'uint8'), 'index': put(r[f], 'uint16'), 'face': put(np.round(np.clip(fd[use].transpose(1, 0, 2) * 6000, -127, 127)), 'int8')}
    print('scalp', len(use), len(f), s['v'][use].min(0), s['v'][use].max(0))
    os.makedirs(REPO + '/assets', exist_ok=True); j = json.dumps(head, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4)
    open(REPO + '/assets/players.bin', 'wb').write(len(j).to_bytes(4, 'little') + j + b''.join(blob)); print('size', sum(map(len, blob)))
    np.savez(OUT + '/low.npz', **{f'{l}_{p}_{k}': x for (l, p), t in low.items() for k, x in zip(('v', 'f', 'uv'), t)})


if __name__ == '__main__': main()
