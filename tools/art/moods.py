"""What faces do in a match: breathe through the mouth, shut the eyes for a blink, strain, and shout for joy.

  python3 moods.py     writes assets/moods.bin: how far each point of the game's heads moves for each of them

`lip` is a point of the upper lip where the lips meet: the teeth hang there.

Needs assets/players.bin; run it again when finish.py has changed that. src/render/body.js mixes them while a player moves.
"""
import json, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import mh, shape as S, faces as F
E = 'expression/units/caucasian/'
two = lambda k, w: {E + k.replace('@', s): w for s in ('left', 'right')}
MOODS = {  # in the order of the uniform `mood` in body.js
    'breath': {E + 'mouth-open': .5, E + 'mouth-parling': .35, **two('nose-@-dilatation', .4)},
    'blink': two('eye-@-closure', 1.0),
    'strain': {**two('eyebrows-@-down', .9), **two('eye-@-slit', .55), E + 'mouth-retraction': .45, E + 'mouth-upward-retraction': .3, E + 'nose-compression': .4, **two('nose-@-elevation', .3)},
    'joy': {E + 'mouth-corner-puller': .9, E + 'mouth-open': .75, E + 'mouth-upward-retraction': .4, **two('eye-@-slit', .3), **two('eyebrows-@-inner-up', .55), **two('eyebrows-@-up', .25)},
}
SCALE = 4000  # steps per metre; one byte reaches 3.2 cm


def inside(pos, tri, box):
    """Which points are in the mouth: those with another part of the face right in front of them."""
    P = pos[tri]; lo, hi = P.min(1), P.max(1); hid = []
    for q in box:
        x, y, z = pos[q] + [0, 0, .0008]; m = (lo[:, 0] <= x) & (hi[:, 0] >= x) & (lo[:, 1] <= y) & (hi[:, 1] >= y) & (hi[:, 2] > z); a, b, c = P[m][:, 0], P[m][:, 1], P[m][:, 2]
        d = (b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (c[:, 0] - a[:, 0]) * (b[:, 1] - a[:, 1]); d = np.where(abs(d) < 1e-12, 1e9, d)
        u = ((x - a[:, 0]) * (c[:, 1] - a[:, 1]) - (c[:, 0] - a[:, 0]) * (y - a[:, 1])) / d; v = ((b[:, 0] - a[:, 0]) * (y - a[:, 1]) - (x - a[:, 0]) * (b[:, 1] - a[:, 1])) / d
        if ((u > 1e-6) & (v > 1e-6) & (u + v < 1) & (a[:, 2] + u * (b[:, 2] - a[:, 2]) + v * (c[:, 2] - a[:, 2]) > z)).any(): hid.append(q)
    return np.array(hid)


def lips(pos, tri, box, d, D):
    """Where the lips touch, the nearest skin can belong to the other lip. Choose, among the skin close by, what moves with a point's neighbours."""
    Q = S.QUADS[(S.QUADS < S.NB).all(1)]; Q = Q[abs(F.A[Q] - [0, 1.6, .15]).max((1, 2)) < .05]; V = np.unique(Q); near = {}
    for p in box: r = np.linalg.norm(F.A[V] - pos[p], axis=1); near[p] = (V[r < r.min() + .0035], r[r < r.min() + .0035] - r.min())
    ring = {p: np.setdiff1d(np.unique(tri[(tri == p).any(1)]), [p]) for p in box}; changed = 0
    for _ in range(12):
        for p in box:
            want = np.median(d[:, ring[p]], axis=1); c, far = near[p]; alt = D[:, c]
            if np.linalg.norm(d[:, p] - want) < .006: continue
            e = np.linalg.norm(alt - want[:, None], axis=(0, 2)) + far; k = e.argmin()
            if e[k] < np.linalg.norm(d[:, p] - want) - .002: d[:, p] = alt[:, k]; changed += 1
    return changed


def main():
    for t in MOODS.values():
        for k in t: assert k in S.KNOWN, k
    D = {n: mh.morph(np.zeros_like(S.RAW), t) * F.KA * F.FADE for n, t in MOODS.items()}
    b = open(F.REPO + '/assets/players.bin', 'rb').read(); n = int.from_bytes(b[:4], 'little'); H = json.loads(b[4:4 + n]); at = 4 + n
    T = {'int16': np.int16, 'uint16': np.uint16}; get = lambda x: np.frombuffer(b, T[x[0]], x[2], at + x[1])
    blob, head = [], {'names': list(MOODS), 'scale': SCALE, 'levels': []}
    def put(a, t): a = np.ascontiguousarray(a.astype(t)); off = sum(map(len, blob)); s = a.tobytes(); blob.append(s + b'\0' * (-len(s) % 4)); return [t, off, int(a.size)]
    for L in H['levels']:
        pos = get(L['pos']).reshape(-1, 3) / 18000; pt = get(L['point']); ix = get(L['index']); keep = np.zeros(len(pos), bool); a, c = L['partOf']['head']; keep[pt[ix[a * 3:(a + c) * 3]]] = True
        use = np.where(keep & (pos[:, 1] > 1.44))[0]; e, f, w = F.carriers(pos[use]); full = np.zeros((len(MOODS), len(pos), 3)); full[:, use] = np.stack([np.einsum('ij,ijk->ik', w, D[k][f]) for k in MOODS])  # the eyeballs stay where they are
        t = pt[ix[a * 3:(a + c) * 3]].reshape(-1, 3); p = pos[use]; box = use[(abs(p[:, 0]) < .034) & (abs(p[:, 1] - 1.6) < .02) & (p[:, 2] > .125)]
        n = lips(pos, t, box, full, np.stack(list(D.values()))); mouth = inside(pos, t, box[abs(pos[box, 1] - 1.6) < .005]); d = full[:, use]; still = mouth[(abs(pos[mouth, 0]) < .012) & (full[0][mouth, 1] > -.003)]; lip = int(still[pos[still, 2].argmax()]); print('upper lip', pos[lip]); print('lips: moved', n, 'to the right side;', len(mouth), 'points inside')
        q = np.clip(np.round(d * SCALE), -127, 127); hit = abs(q).max((0, 2)) >= 1; head['levels'].append({'points': len(pos), 'ids': put(use[hit], 'uint16'), 'move': put(q[:, hit], 'int8'), 'lip': lip}); print(hit.sum(), 'points, off by', e.max(), 'largest', abs(d).max((1, 2)))
    j = json.dumps(head, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4); open(F.REPO + '/assets/moods.bin', 'wb').write(len(j).to_bytes(4, 'little') + j + b''.join(blob)); print('bytes', len(j) + sum(map(len, blob)))


if __name__ == '__main__': main()
