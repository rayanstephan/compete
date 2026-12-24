"""Face shapes for real players. The game keeps one average head and a set of named sliders; each player is a short
list of slider values in data/faces.json, measured from the landmarks of a free photo (see measure.py).

  python3 faces.py basis     writes assets/faces.bin: how each slider moves the points of the game's heads
"""
import json, os, sys
import numpy as np
from scipy.spatial import cKDTree
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import mh, shape as S
REPO = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../..'))
A, KA = S.body(S.ADULT, 1.785); NB = S.NB
LR = lambda k: [k.replace('@', 'l'), k.replace('@', 'r')] if '@' in k else [k]

# name: (targets at +1, targets at -1), each {MakeHuman target: weight}. @ stands for left and right.
def pair(k, a='incr', b='decr', w=1.0): return ({f'{k}-{a}': w}, {f'{k}-{b}': w})
SLIDERS = {
    'headWide': pair('head/head-scale-horiz'), 'headTall': pair('head/head-scale-vert'), 'fat': pair('head/head-fat'),
    'square': ({'head/head-square': 1}, {'head/head-invertedtriangular': 1}), 'round': ({'head/head-round': 1}, {'head/head-rectangular': 1}), 'diamond': ({'head/head-diamond': 1}, {'head/head-triangular': 1}),
    'foreheadTall': pair('forehead/forehead-scale-vert'), 'temple': pair('forehead/forehead-temple'), 'forehead': pair('forehead/forehead-nubian'),
    'cheekBones': pair('cheek/@-cheek-bones'), 'cheekFull': pair('cheek/@-cheek-volume'), 'cheekInner': pair('cheek/@-cheek-inner'),
    'chinWide': pair('chin/chin-width'), 'chinTall': pair('chin/chin-height'), 'chinOut': pair('chin/chin-prominent'), 'jawDrop': pair('chin/chin-jaw-drop'), 'jawBones': pair('chin/chin-bones'), 'underbite': pair('chin/chin-prognathism'),
    'browUp': pair('eyebrows/eyebrows-trans', 'up', 'down'), 'browTilt': pair('eyebrows/eyebrows-angle', 'up', 'down'),
    'eyeBig': pair('eyes/@-eye-scale'), 'eyeApart': pair('eyes/@-eye-trans', 'out', 'in'), 'eyeOpenIn': pair('eyes/@-eye-height1'), 'eyeOpen': pair('eyes/@-eye-height2'), 'eyeOpenOut': pair('eyes/@-eye-height3'),
    'eyeInUp': pair('eyes/@-eye-corner1', 'up', 'down'), 'eyeOutUp': pair('eyes/@-eye-corner2', 'up', 'down'), 'eyeBag': pair('eyes/@-eye-bag'),
    'noseWide': pair('nose/nose-scale-horiz'), 'noseTall': pair('nose/nose-scale-vert'), 'noseOut': pair('nose/nose-scale-depth'), 'noseUp': pair('nose/nose-trans', 'up', 'down'), 'nostrils': pair('nose/nose-flaring'),
    'bridgeTop': pair('nose/nose-width1'), 'bridge': pair('nose/nose-width2'), 'noseTipWide': pair('nose/nose-point-width'), 'noseTipUp': pair('nose/nose-point', 'up', 'down'), 'noseHump': pair('nose/nose-hump'), 'noseBaseUp': pair('nose/nose-base', 'up', 'down'),
    'mouthWide': pair('mouth/mouth-scale-horiz'), 'mouthUp': pair('mouth/mouth-trans', 'up', 'down'), 'mouthOut': pair('mouth/mouth-scale-depth'), 'mouthCorners': pair('mouth/mouth-angles', 'up', 'down'),
    'lipTop': pair('mouth/mouth-upperlip-height'), 'lipLow': pair('mouth/mouth-lowerlip-height'), 'lipTopFull': pair('mouth/mouth-upperlip-volume'), 'lipLowFull': pair('mouth/mouth-lowerlip-volume'), 'cupid': pair('mouth/mouth-cupidsbow'),
    'earOut': pair('ears/@-ear-wing'), 'earBig': pair('ears/@-ear-scale'), 'neckWide': pair('neck/neck-scale-horiz'), 'age': pair('head/head-age'),
}
SCALE = 3000  # steps per metre; one byte reaches 4 cm
RACES = ['african', 'caucasian', 'asian']


def delta(t):
    w = {}
    for k, v in t.items():
        for q in LR(k): w[q] = v
    for k in w: assert k in S.KNOWN, k
    return mh.morph(np.zeros_like(S.RAW), w)


hw = S.W19[:, S.ORDER.index('head')]
FADE = np.clip((A[:, 1] - 1.50) / .1, 0, 1)[:, None] * (hw[:, None] > .02)


def basis():
    """name -> movement in metres of every MakeHuman vertex for +1. One straight line per slider: half of (+1) - (-1)."""
    out = {}
    for n, (p, m) in SLIDERS.items(): out[n] = (delta(p) - delta(m)) / 2 * KA * FADE
    j = S.BM['joints'][next(x['head'] for x in S.BM['bones'] if x['name'] == 'head')]
    for r in RACES:
        d = mh.morph(np.zeros_like(S.RAW), {f'macrodetails/{x}-male-young': (x == r) - 1 / 3 for x in S.E3}); out[r] = (d - d[j].mean(0)) * KA * FADE
    return out


def tri(q): return np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]])


def carriers(points):
    """For points on or near the head: the three body vertices and shares they ride on."""
    q = S.QUADS[(S.QUADS < NB).all(1)]; q = q[A[q][..., 1].min(1) > 1.4]; F = tri(q); C = A[F]; n = 40; bc = np.random.default_rng(0).dirichlet([1, 1, 1], n); d, i = cKDTree(np.einsum('sj,fjk->fsk', bc, C).reshape(-1, 3)).query(points, k=6); f = i // n
    best = None
    for k in range(6): # exact nearest point within the likeliest triangles
        t = C[f[:, k]]; e0, e1, e2 = t[:, 1] - t[:, 0], t[:, 2] - t[:, 0], points - t[:, 0]; a, b, c, g, h = (e0 * e0).sum(1), (e0 * e1).sum(1), (e1 * e1).sum(1), (e2 * e0).sum(1), (e2 * e1).sum(1); den = np.maximum(a * c - b * b, 1e-18)
        w = np.stack([0 * a, (c * g - b * h) / den, (a * h - b * g) / den], 1); w[:, 0] = 1 - w[:, 1] - w[:, 2]; w = np.clip(w, 0, 1); w /= w.sum(1, keepdims=True); e = np.linalg.norm(np.einsum('ij,ijk->ik', w, t) - points, axis=1)
        if best is None: best = [e, F[f[:, k]], w]
        else: m = e < best[0]; best[0][m] = e[m]; best[1][m] = F[f[:, k]][m]; best[2][m] = w[m]
    return best


def eye_delta(d):
    """The eyeballs follow the lids: MakeHuman hangs them on helper points of the face."""
    m, a = mh.pack('proxies/eyes_low-poly.pack'); r = a['refs'].reshape(-1, 3).astype(int); w = a['weights'].reshape(-1, 3); o = a['offsets'].reshape(-1, 3)
    def at(b): k = np.array([abs(b[s[0]][i] - b[s[1]][i]) / s[2] for i, s in enumerate(m['scale'])]); return np.einsum('ij,ijk->ik', w, b[r]) + o * k
    return at(A), at(A + d) - at(A)


def write():
    b = open(REPO + '/assets/players.bin', 'rb').read(); n = int.from_bytes(b[:4], 'little'); H = json.loads(b[4:4 + n]); at = 4 + n
    T = {'int16': np.int16, 'uint16': np.uint16, 'int8': np.int8, 'uint8': np.uint8}; get = lambda x: np.frombuffer(b, T[x[0]], x[2], at + x[1])
    D = basis(); names = list(D); blob, head = [], {'names': names, 'scale': SCALE, 'levels': []}
    def put(a, t): a = np.ascontiguousarray(a.astype(t)); off = sum(map(len, blob)); s = a.tobytes(); blob.append(s + b'\0' * (-len(s) % 4)); return [t, off, int(a.size)]
    ev0 = eye_delta(np.zeros_like(A))[0]; eyes = [eye_delta(D[k])[1] for k in names]
    def moves(pos, is_eye):
        out = np.zeros((len(names), len(pos), 3)); e, f, w = carriers(pos[~is_eye])
        for k, nm in enumerate(names): out[k][~is_eye] = np.einsum('ij,ijk->ik', w, D[nm][f])
        if is_eye.any():
            _, j = cKDTree(ev0).query(pos[is_eye])
            for k in range(len(names)): out[k][is_eye] = eyes[k][j]
        return out, e.max()
    def pack(d): # each slider only lists the points it moves
        q = np.clip(np.round(d * SCALE), -127, 127); hit = np.abs(q).max(2) >= 1; hid = np.where(hit.any(0))[0]; hit = hit[:, hid]; q = q[:, hid]
        return {'ids': put(hid, 'uint16'), 'has': put(np.packbits(hit, axis=1, bitorder='little'), 'uint8'), 'count': put(hit.sum(1), 'uint16'), 'move': put(q[hit], 'int8')}, len(hid), np.abs(q).max()
    for L in H['levels']:
        pos = get(L['pos']).reshape(-1, 3) / 18000; ix = get(L['index']); pt = get(L['point']); e0 = L['partOf']['eyes']; eye = np.zeros(len(pos), bool); eye[pt[ix[e0[0] * 3:(e0[0] + e0[1]) * 3]]] = True
        keep = np.zeros(len(pos), bool)
        for p in ('head', 'arms'): a, c = L['partOf'][p]; keep[pt[ix[a * 3:(a + c) * 3]]] = True
        keep = (keep & (pos[:, 1] > 1.44) & (abs(pos[:, 0]) < .13)) | eye; use = np.where(keep)[0]; d, e = moves(pos[use], eye[use]); full = np.zeros((len(names), len(pos), 3)); full[:, use] = d; r, c, m = pack(full); head['levels'].append(r); print('level', c, 'points', 'off by', e, 'largest', m)
    pos = get(H['scalp']['pos']).reshape(-1, 3) / 18000; d, e = moves(pos, np.zeros(len(pos), bool)); q = np.clip(np.round(d * SCALE), -127, 127); head['scalp'] = put(q, 'int8'); print('scalp off by', e)
    j = json.dumps(head, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4); open(REPO + '/assets/faces.bin', 'wb').write(len(j).to_bytes(4, 'little') + j + b''.join(blob)); print('bytes', len(j) + sum(map(len, blob)))


if __name__ == '__main__' and sys.argv[1:] == ['basis']: write()
