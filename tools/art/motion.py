"""Real movement: recordings of people from the CMU motion capture library, fitted to our players' bones.
Reads BVH files (folder in MOCAP), writes assets/motion.bin. The game picks and blends pieces of it in src/render/motion.js."""
import json, os, sys
import numpy as np
from concurrent.futures import ProcessPoolExecutor
from scipy.ndimage import gaussian_filter1d, median_filter
from scipy.spatial.transform import Rotation as Rot
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bvh

SRC = os.environ.get('MOCAP', os.path.expanduser('~/dl/cmu/bvh'))
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../assets/motion.bin')
FPS = 30
BONES = ['hips', 'spine', 'chest', 'neck', 'head', 'clavL', 'armL', 'foreL', 'handL', 'clavR', 'armR', 'foreR', 'handR', 'legL', 'shinL', 'footL', 'legR', 'shinR', 'footR']
PARENT = [-1, 0, 1, 2, 3, 2, 5, 6, 7, 2, 9, 10, 11, 0, 13, 14, 0, 16, 17]
FROM = ['Hips', 'Spine', 'Spine1', 'Neck1', 'Head', 'LeftShoulder', 'LeftArm', 'LeftForeArm', 'LeftHand', 'RightShoulder', 'RightArm', 'RightForeArm', 'RightHand', 'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'RightUpLeg', 'RightLeg', 'RightFoot']
LEG, ANKLE, HALF, DROP = .8285, .0905, .0905, .0385  # filled in from the player model by dims() below


def dims():
    """Leg sizes of the grown-up player, from the model file."""
    global THIGH, SHIN, LEG, ANKLE, HALF, DROP
    b = open(os.path.join(os.path.dirname(OUT), 'players.bin'), 'rb').read(); n = int.from_bytes(b[:4], 'little'); h = json.loads(b[4:4 + n]); a = h['adult']; p = lambda k: np.array(a[k][1:4])
    THIGH, SHIN = np.linalg.norm(p('legL') - p('shinL')), np.linalg.norm(p('shinL') - p('footL')); LEG = THIGH + SHIN; ANKLE = p('footL')[1] + h['lift']; HALF = p('legL')[0]; DROP = p('hips')[1] - p('legL')[1]


def z(a): c, s = np.cos(a), np.sin(a); return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1.]])
def x(a): c, s = np.cos(a), np.sin(a); return np.array([[1, 0, 0], [0, c, -s], [0, s, c.item() if hasattr(c, 'item') else c]])
def yaw(a): c, s = np.cos(a), np.sin(a); o = np.zeros((len(a), 3, 3)); o[:, 0, 0] = c; o[:, 0, 2] = s; o[:, 1, 1] = 1; o[:, 2, 0] = -s; o[:, 2, 2] = c; return o


def clip(job):
    name, t0, t1, kind = job
    n, off, R, P, dt = bvh.load(f'{SRC}/{name}.bvh'); i = n.index; R, P = R[1:], P[1:]
    leg = np.linalg.norm(off[i('LeftLeg')]) + np.linalg.norm(off[i('LeftFoot')]); k = LEG / leg; P = P * k
    W = np.empty((len(R), 19, 3, 3))
    for b, s in enumerate(FROM):
        nm = BONES[b]; A = np.eye(3); g = 1 if nm.endswith('L') else -1
        if nm[:3] in ('arm', 'for', 'han'): A = z(g * np.pi / 2)
        elif nm[:3] in ('leg', 'shi'): d = off[i(('Left' if g > 0 else 'Right') + ('Leg' if nm[:3] == 'leg' else 'Foot'))]; A = z(np.arctan2(d[0], -d[1]))
        W[:, b] = R[:, i(s)] @ A
    # which way he faces: hips and chest together, without the twist of each step
    f = R[:, i('Hips')][:, :, 2] + R[:, i('Spine1')][:, :, 2]; a = np.unwrap(np.arctan2(f[:, 0], f[:, 2])); sm = .22 * FPS; a = gaussian_filter1d(a, sm, mode='nearest')
    root = P[:, i('Hips')].copy(); xz = np.stack([gaussian_filter1d(root[:, c], .16 * FPS, mode='nearest') for c in (0, 2)], 1)
    # smoothing flattens the ends of a run: carry the speed on instead
    for c, q in ((0, 0), (2, 1)):
        ext = 15; r = root[:, c]; w = min(8, len(r) - 1); lo = r[0] - (r[w] - r[0]) / w * np.arange(ext, 0, -1); hi = r[-1] + (r[-1] - r[-1 - w]) / w * np.arange(1, ext + 1); xz[:, q] = gaussian_filter1d(np.concatenate([lo, r, hi]), .16 * FPS)[ext:-ext]
    # some recordings open with the arms held straight out for the cameras: start after that
    hl, hr, sl_, sr = (P[:, i(n_)] for n_ in ('LeftHand', 'RightHand', 'LeftArm', 'RightArm')); tp = (np.abs(hl[:, 1] - sl_[:, 1]) < .2) & (np.abs(hr[:, 1] - sr[:, 1]) < .2) & (np.linalg.norm(hl - hr, axis=1) > 1.2); tp[4 * FPS:] = False
    if tp.any() and kind != 'kick': t0 = max(t0, (np.nonzero(tp)[0].max() + 1) / FPS + .6)
    if kind in ACTS: j = int(t0 * FPS); e_ = min(len(a) - 1, int(t1 * FPS)); d_ = xz[e_] - xz[j]; a[:] = np.arctan2(d_[0], d_[1]) if np.linalg.norm(d_) > 1 else a[j]; xz[:] = xz[j]  # a tumble or a jump is kept whole, as seen from where it starts
    U = yaw(-a); W = np.einsum('tij,tbjk->tbik', U, W)
    # feet: flat when they stand
    foot = {s: P[:, i(s + 'Foot')] for s in ('Left', 'Right')}; toe = {s: P[:, i(s + 'ToeBase')] for s in ('Left', 'Right')}; con = np.zeros((len(R), 2), bool)
    for c, (s, b) in enumerate((('Left', 15), ('Right', 18))):
        lowT, lowA = np.percentile(toe[s][:, 1], 8), np.percentile(foot[s][:, 1], 8); vt = np.linalg.norm(np.gradient(toe[s], 1 / FPS, axis=0), axis=1); va = np.linalg.norm(np.gradient(foot[s], 1 / FPS, axis=0), axis=1)
        down = (toe[s][:, 1] < lowT + .045) & (np.minimum(vt, va) < .95) | (foot[s][:, 1] < lowA + .035) & (va < .8); con[:, c] = median_filter(down.astype(np.uint8), 3) > 0
        flat = down & (foot[s][:, 1] < lowA + .03) & (toe[s][:, 1] < lowT + .03) & (va < .6)
        fw = W[:, b][:, :, 2]; pit = np.arcsin(np.clip(-fw[:, 1], -1, 1)); m = np.median(pit[flat]) if flat.sum() > 3 else np.nan
        lat = np.median(np.arcsin(np.clip(W[flat, b][:, 1, 0], -1, 1))) if flat.sum() > 3 else 0
        yield_ = m, lat; foot[s + 'cal'] = yield_
    low = (P[:, :, 1] - min(np.percentile(toe['Left'][:, 1], 8), np.percentile(toe['Right'][:, 1], 8))).min(1)  # the lowest joint above the floor
    return name, kind, W, a, xz, root, foot, con, (t0, t1), low


def finish(c, cal):
    name, kind, W, a, xz, root, foot, con, (t0, t1), lowest = c; T = len(W)
    for s, b in (('Left', 15), ('Right', 18)): m, lat = cal[s]; W[:, b] = W[:, b] @ x(-m) @ z(-lat)
    # arms rest a little nearer the body than the recording suit allowed; shoulders move half as far
    chest = W[:, 2]
    for b in (5, 9): d = Rot.from_matrix(chest.transpose(0, 2, 1) @ W[:, b]).as_rotvec() * .5; W[:, b] = chest @ Rot.from_rotvec(d).as_matrix()
    # hip height, so the lower boot is on the grass whenever a foot is down
    hj = np.stack([W[:, 0] @ np.array([g * HALF, -DROP, 0]) for g in (1, -1)], 1); low = []
    for q, (l, s, f) in enumerate(((13, 14, 15), (16, 17, 18))):
        an = hj[:, q] + W[:, l] @ np.array([0, -THIGH, 0]) + W[:, s] @ np.array([0, -SHIN, 0]); sole = np.stack([an + W[:, f] @ np.array([0, -ANKLE, zz]) for zz in (.14, -.05)], 0)[..., 1].min(0); low.append(sole)
    low = np.stack(low, 1); up = root[:, 1] - np.where(con.any(1), root[:, 1], np.nan)  # recorded rise is kept in the air
    want = -np.where(con, low, np.inf).min(1); ok = con.any(1); idx = np.arange(T); rec = root[:, 1]; diff = np.interp(idx, idx[ok], (want - rec)[ok]) if ok.any() else np.full(T, -low.min() - rec.min()); hip = rec + gaussian_filter1d(diff, 1.2, mode='nearest')
    hip = np.maximum(hip, -low.min(1))
    if kind == 'roll': fix = np.median((hip - rec)[ok]) if ok.any() else 0; on = gaussian_filter1d((lowest + fix < .22).astype(float), 2.5, mode='nearest'); hip = hip * (1 - on) + on * (rec + fix + np.maximum(0, .1 - (lowest + fix)))  # on the ground it is the back or a hand that rests on the grass, not a boot
    U = yaw(-a); ox = np.stack([root[:, 0] - xz[:, 0], np.zeros(T), root[:, 2] - xz[:, 1]], 1); ox = np.einsum('tij,tj->ti', U, ox); ox[:, 1] = hip
    v = np.gradient(xz, axis=0) * FPS; v3 = np.einsum('tij,tj->ti', U, np.stack([v[:, 0], v[:, 0] * 0, v[:, 1]], 1)); w = np.gradient(a) * FPS
    L = W.copy()
    for b in range(1, 19): L[:, b] = W[:, PARENT[b]].transpose(0, 2, 1) @ W[:, b]
    # moments with a hand up by the face (ball games with the hands) are left out of running about
    hand = [np.zeros((T, 3)), np.zeros((T, 3))]
    for q_, (g, ar, fo) in enumerate(((1, 6, 7), (-1, 10, 11))): hand[q_] = W[:, 0] @ np.array([0, .1, 0]) + W[:, 1] @ np.array([0, .12, 0]) + W[:, 2] @ np.array([g * .18, .2, 0]) + W[:, ar] @ np.array([0, -.28, 0]) + W[:, fo] @ np.array([0, -.26, 0])
    up_ = np.maximum(hand[0][:, 1], hand[1][:, 1]) > .5; up_ = np.convolve(up_, np.ones(7), 'same') > 0
    q = Rot.from_matrix(L.reshape(-1, 3, 3)).as_quat().reshape(T, 19, 4); q *= np.where(q[..., 3:] < 0, -1, 1)
    i0, i1 = int((t0 or 0) * FPS), int(t1 * FPS) if t1 else T; sl = slice(max(i0, 1), min(i1, T - 1))
    return name, kind, q[sl], ox[sl], np.stack([v3[:, 0], v3[:, 2], w], 1)[sl], np.concatenate([con, up_[:, None]], 1)[sl]


LIST = """02_01 07_01 08_01 16_11 16_12 16_13 16_14 16_21 16_22 16_23 16_25 16_27 16_28 16_29 16_30 16_31 16_32 16_33 16_34 16_47 16_58
09_01 09_03 09_06 09_09 09_11 35_17 35_20 35_21 35_24 35_26 16_35 16_36 16_37 16_38 16_39 16_40 16_41 16_42 16_43 16_44 16_45 16_46 16_48 16_49 16_50 16_51 16_52 16_53 16_54 16_55 16_56
78_06 78_07 78_08 78_09 78_10 78_12 127_06 127_07 127_08 127_09 127_10 127_11 127_12 127_13 127_14 127_15 127_16 104_37 104_48 38_03
104_06 104_08 104_09 104_10 104_53 104_54 104_55 104_56 104_57 16_08 16_57 127_03 127_04 127_05 127_17 127_18 127_19 127_20 127_21 127_22 128_02 128_03 128_04 128_05 128_06 128_07 128_08
78_24 78_25 78_26 78_27 78_28 78_29 78_30 78_31 78_32""".split()
MORE = '141_01 141_02 141_03 141_34 143_01 143_02 143_03 143_04 143_42 139_10 139_12 139_13 102_22 102_23 102_24 102_25 102_26 102_27 102_28'.split()  # more runs, starts, stops and defending steps
ACTS = ('roll', 'jump')  # whole movements played from start to end: a tumble after a foul, a jump for a header
JOBS = [(n, 0, 0, 'move') for n in LIST + MORE] + [('139_02', 0, 0, 'stand'), ('141_20', 0, 0, 'stand'), ('140_06', 1.5, 28, 'ready'), ('140_07', 1.5, 9.5, 'ready'), ('127_23', .25, 2.75, 'roll'), ('16_04', 1.0, 2.7, 'jump')] + [('69_34', 2, 14, 'move'), ('69_36', 2, 14, 'move'), ('69_38', 2, 12, 'move'), ('41_02', 3, 14, 'move'), ('40_10', 1, 12, 'stand')] + [(n, 0, 0, 'kick') for n in ('10_01', '10_02', '10_03', '10_05', '10_06', '11_01')]


def main():
    dims(); print('leg', THIGH, SHIN, ANKLE, HALF, DROP)
    with ProcessPoolExecutor(4) as e: C = list(e.map(clip, JOBS))
    subj = {}
    C = [c for c in C if c is not None]
    for c in C: subj.setdefault(c[0].split('_')[0], []).append(c[6])
    cal = {s: {f: tuple(np.nanmedian([[g[f + 'cal'][0], g[f + 'cal'][1]] for g in v], axis=0)) for f in ('Left', 'Right')} for s, v in subj.items()}
    print({s: [round(float(np.degrees(v[f][0]))) for f in v] for s, v in cal.items()})
    K = [finish(c, cal[c[0].split('_')[0]]) for c in C]; head = {'fps': FPS, 'bones': BONES, 'clips': []}; at = 0
    for name, kind, q, o, v, con in K:
        rec = {'name': name, 'kind': kind, 'at': at, 'n': len(q)}
        if kind == 'kick': # the frame when the foot meets the ball: its fastest moment
            fr = Rot.from_quat(q[:, [0, 13, 14, 16, 17]].reshape(-1, 4)).as_matrix().reshape(len(q), 5, 3, 3); best = None
            for g, a, b in ((1, 1, 2), (-1, 3, 4)):
                l = fr[:, 0] @ fr[:, a]; p = o + (fr[:, 0] @ np.array([g * HALF, -DROP, 0])) + l @ np.array([0, -THIGH, 0]) + l @ fr[:, b] @ np.array([0, -SHIN, 0]); s = np.linalg.norm(np.gradient(p, 1 / FPS, axis=0), axis=1); s[:12] = s[-12:] = 0; j = int(s.argmax()); best = max(best or (0,), (float(s[j]), j, 'L' if g > 0 else 'R'))
            rec['hit'], rec['foot'] = best[1], best[2]; print(name, 'kick at', best)
        head['clips'].append(rec); at += len(q)
    Q = np.concatenate([k[2] for k in K]); O = np.concatenate([k[3] for k in K]); V = np.concatenate([k[4] for k in K]); Cn = np.concatenate([k[5] for k in K]); head['frames'] = at
    blob = [np.round(Q[..., :3] * 32767).astype('<i2').tobytes(), np.round(np.concatenate([O, V], 1) * 2000).clip(-32767, 32767).astype('<i2').tobytes(), (Cn[:, 0] + 2 * Cn[:, 1] + 4 * Cn[:, 2]).astype(np.uint8).tobytes()]
    h = json.dumps(head, separators=(',', ':')).encode(); h += b' ' * (-(4 + len(h)) % 4); open(OUT, 'wb').write(len(h).to_bytes(4, 'little') + h + b''.join(blob)); print('frames', at, 'seconds', at / FPS, 'bytes', os.path.getsize(OUT), 'hip', O[:, 1].min(), O[:, 1].max(), 'con', Cn.mean(0))


if __name__ == '__main__': main()
