"""Step 1: bodies. Adult footballer and a ten-year-old with the same vertices, relaxed hands, bones."""
import numpy as np
import mh

BM, BA = mh.pack('base.pack')
RAW = BA['positions'].reshape(-1, 3).astype(float)
QUADS = BA['faceVerts'].reshape(-1, 4).astype(int)
QUV = BA['faceUVs'].reshape(-1, 4).astype(int)
UVS = BA['uvs'].reshape(-1, 2).astype(float)
BN = [b['name'] for b in BM['bones']]
NB = 13380  # body vertices; the rest are helpers for joints and clothes

W = np.zeros((len(RAW), len(BN)))
for i in range(len(RAW)):
    a, b = BA['wOff'][i], BA['wOff'][i + 1]
    W[i, BA['wBone'][a:b]] = BA['wVal'][a:b]


def macro(age, muscle, weight, height, prop, race):
    """MakeHuman's main sliders for a male body. Each argument is {level: share}."""
    t = {}
    def add(k, w):
        if abs(w) > 1e-4: t[k] = t.get(k, 0) + w
    for a, wa in age.items():
        for r, wr in race.items(): add(f'macrodetails/{r}-male-{a}', wa * wr)
        for m, wm in muscle.items():
            for g, wg in weight.items():
                w = wa * wm * wg; k = f'male-{a}-{m}muscle-{g}weight'
                add('macrodetails/universal-' + k, w)
                for h, wh in height.items(): add(f'macrodetails/height/{k}-{h}height', w * wh)
                for p, wp in prop.items(): add(f'macrodetails/proportions/{k}-{p}proportions', w * wp)
    return {k: v for k, v in t.items() if k in KNOWN}


import json, os
KNOWN = set(json.load(open(os.path.join(mh.ROOT, 'web/index.json')))['targets'])
E3 = {'caucasian': 1 / 3, 'african': 1 / 3, 'asian': 1 / 3}
ADULT = macro({'young': 1}, {'max': .25, 'average': .75}, {'average': .8, 'min': .2}, {}, {'ideal': .7}, E3)
CHILD = macro({'child': .82, 'young': .18}, {'average': .8, 'max': .2}, {'average': .55, 'max': .45}, {}, {'ideal': .3}, {'caucasian': .8, 'asian': .1, 'african': .1})


def joint(v, name): return v[BM['joints'][name]].mean(0)
def head(v, b): return joint(v, next(x['head'] for x in BM['bones'] if x['name'] == b))
def tail(v, b): return joint(v, next(x['tail'] for x in BM['bones'] if x['name'] == b))


def rot(axis, a):
    x, y, z = axis / np.linalg.norm(axis); c, s = np.cos(a), np.sin(a); C = 1 - c
    return np.array([[c + x*x*C, x*y*C - z*s, x*z*C + y*s], [y*x*C + z*s, c + y*y*C, y*z*C - x*s], [z*x*C - y*s, z*y*C + x*s, c + z*z*C]])


PAR = {b['name']: b['parent'] for b in BM['bones']}


def relax_hands(v):
    """Curl the fingers a little, so hands hang like hands and not like stars."""
    M = {n: np.eye(4) for n in BN}
    order = [n for n in BN]
    done = {}
    def get(n):
        if n in done: return done[n]
        m = get(PAR[n]) if PAR[n] else np.eye(4)
        if n.startswith('finger'):
            s = n[-1]; f, seg = int(n[6]), int(n[8])
            wr, k2, k5 = head(v, 'wrist.' + s), head(v, 'finger2-1.' + s), head(v, 'finger5-1.' + s)
            across = k5 - k2; palm = np.cross(k2 - wr, across); palm /= np.linalg.norm(palm)
            if s == 'R': palm = -palm
            d = tail(v, n) - head(v, n)
            if f == 1: ang, ax = (.45, .2, .2)[seg - 1], across * (1 if s == 'L' else -1) if seg == 1 else np.cross(d, palm)
            else: ang, ax = ((.16, .3, .22), (.24, .4, .28), (.32, .46, .3), (.38, .5, .32))[f - 2][seg - 1], np.cross(d, palm)
            p = head(v, n); R = rot(ax, ang * CURL)
            L = np.eye(4); L[:3, :3] = R; L[:3, 3] = p - R @ p
            m = m @ L
        done[n] = m; return m
    A = np.stack([get(n) for n in BN])
    h = np.concatenate([v, np.ones((len(v), 1))], 1)
    keep = W.sum(1) > .5
    out = v.copy()
    out[keep] = np.einsum('vb,bij,vj->vi', W, A, h)[keep, :3]
    return out


CURL = -1.2


def bones(v, k):
    """Our bone names -> [parent, position, where it points]. Positions in metres."""
    H = lambda n: head(v, n) * k
    T = lambda n: tail(v, n) * k
    mid = lambda a, b: (a + b) / 2
    hipc = mid(H('upperleg01.L'), H('upperleg01.R'))
    up = np.array([0, 1., 0]); dn = -up
    o = {
        'hips': [None, hipc + [0, .04, 0], None], 'spine': ['hips', H('spine04'), None], 'chest': ['spine', H('spine02'), None],
        'neck': ['chest', H('neck01'), None], 'head': ['neck', H('head'), None],
    }
    for s in 'LR':
        t = '.' + s
        sh, el, wr = H('upperarm01' + t), H('lowerarm01' + t), H('wrist' + t)
        kn = mid(H('finger3-1' + t), H('finger4-1' + t))
        hp, ke, an, toe = H('upperleg01' + t), H('lowerleg01' + t), H('foot' + t), T('foot' + t)
        o['clav' + s] = ['chest', H('clavicle' + t), None]
        o['arm' + s] = ['clav' + s, sh, el - sh]; o['fore' + s] = ['arm' + s, el, wr - el]; o['hand' + s] = ['fore' + s, wr, kn - wr]
        o['leg' + s] = ['hips', hp, ke - hp]; o['shin' + s] = ['leg' + s, ke, an - ke]
        d = toe - an; o['foot' + s] = ['shin' + s, an, ('yaw', np.arctan2(d[0], d[2]))]
    return o


def ours(n):
    """MakeHuman bone -> ours."""
    b = n.split('.')[0]; s = n[-1] if '.' in n else ''
    if b.startswith(('finger', 'metacarpal', 'wrist')): return 'hand' + s
    if b.startswith('lowerarm'): return 'fore' + s
    if b.startswith('upperarm'): return 'arm' + s
    if b.startswith('shoulder'): return 'arm' + s
    if b.startswith('clavicle'): return 'clav' + s
    if b.startswith('breast'): return 'chest'
    if b.startswith('upperleg'): return 'leg' + s
    if b.startswith('lowerleg'): return 'shin' + s
    if b.startswith(('foot', 'toe')): return 'foot' + s
    if b in ('root', 'spine05') or b.startswith('pelvis'): return 'hips'
    if b in ('spine04', 'spine03'): return 'spine'
    if b in ('spine02', 'spine01'): return 'chest'
    if b.startswith('neck'): return 'neck'
    return 'head'


ORDER = ['hips', 'spine', 'chest', 'neck', 'head', 'clavL', 'armL', 'foreL', 'handL', 'clavR', 'armR', 'foreR', 'handR', 'legL', 'shinL', 'footL', 'legR', 'shinR', 'footR']
W19 = np.zeros((len(RAW), 19))
for j, n in enumerate(BN): W19[:, ORDER.index(ours(n))] += W[:, j]


def body(targets, height):
    v = relax_hands(mh.morph(RAW, targets))
    b = v[:NB]; floor = b[:, 1].min(); k = height / (b[:, 1].max() - floor)
    v = v - [0, floor, 0]
    return v * k, k


if __name__ == '__main__':
    for nm, t, h in (('adult', ADULT, 1.8), ('child', CHILD, 1.6)):
        v, k = body(t, h); B = bones(v / k, k); print(nm, 'scale', k)
        for n, x in B.items(): print('  ', n, x[1].round(3), None if x[2] is None else (x[2] if isinstance(x[2], tuple) else (x[2] / np.linalg.norm(x[2])).round(2)))
        print('  shoulder width', np.ptp(v[:NB][(v[:NB, 1] > h * .75) & (abs(v[:NB, 0]) < .3)][:, 0]))
    print(len(QUADS), QUADS.max(), BN[:8]); print(np.unique(BA['regions'], return_counts=True))
