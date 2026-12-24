"""Measures faces from the cut-out player photos: shape (slider values for faces.py), and the colours of skin, hair,
beard and lips. Only numbers are kept; no part of a photo goes into a 3D player.

  python3 measure.py out.json [team ...]     needs mediapipe, onnxruntime, face_landmarker.task and parse.onnx in $MODELS
"""
import json, os, sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import mh, shape as S, faces as F
MODELS = os.environ.get('MODELS', os.path.expanduser('~/w/models')); REPO = Path(F.REPO)
MARK = np.load(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'landmarks.npz'))  # which point of the average head each landmark sits on
EX = 'expression/units/caucasian/'
MOODS = {'smile': [EX + 'mouth-corner-puller'], 'open': [EX + 'mouth-open'], 'part': [EX + 'mouth-part-later'], 'grin': [EX + 'mouth-retraction'], 'up': [EX + 'mouth-upward-retraction'], 'down': [EX + 'mouth-depression'], 'pout': [EX + 'mouth-protusion'], 'press': [EX + 'mouth-compression'],
         'squintL': [EX + 'eye-left-slit'], 'squintR': [EX + 'eye-right-slit'], 'wideL': [EX + 'eye-left-opened-up'], 'wideR': [EX + 'eye-right-opened-up'], 'shutL': [EX + 'eye-left-closure'], 'shutR': [EX + 'eye-right-closure'], 'frown': [EX + 'eyebrows-left-down', EX + 'eyebrows-right-down'], 'raise': [EX + 'eyebrows-left-up', EX + 'eyebrows-right-up'], 'worry': [EX + 'eyebrows-left-inner-up', EX + 'eyebrows-right-inner-up']}
OVAL = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109]
at = lambda V: np.einsum('ij,ijk->ik', MARK['b'], V[MARK['f']])
B = F.basis(); NAMES = [n for n in B if n not in ('earOut', 'earBig', 'neckWide', 'age', 'forehead')]  # those can't be read from landmarks
X0 = at(F.A); DW = np.stack([at(B[n]) for n in NAMES]); DE = np.stack([at(mh.morph(np.zeros_like(S.RAW), {k: 1 for k in t})) * F.KA for t in MOODS.values()])
SD = np.array([.55 if n in F.RACES else .22 if n in ('headTall', 'headWide', 'foreheadTall') else .3 if n.startswith(('eye', 'brow')) else .38 for n in NAMES] + [.45] * len(MOODS)); D = np.concatenate([DW, DE]); C = X0.mean(0)
WT = np.ones(478); WT[OVAL] = 1.6; WT[468:] = 0


def rot(r):
    a = np.linalg.norm(r) + 1e-12; k = r / a; K = np.array([[0, -k[2], k[1]], [k[2], 0, -k[0]], [-k[1], k[0], 0]]); return np.eye(3) + np.sin(a) * K + (1 - np.cos(a)) * K @ K


BROW = [((107, 336), (55, 285)), ((66, 296), (65, 295)), ((105, 334), (52, 282)), ((63, 293), (53, 283)), ((70, 300), (46, 276))]  # upper and lower edge, his right and left
MAP = np.load(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'head-map.npy')).astype(float)
def spot(q): # how far down the head tile a point of the average face is
    r = MAP[60:140]; d = ((r - q) * [1, 1, .5]) ** 2; i = np.argmin(d.sum(-1)); return (60 + i // MAP.shape[1] + .5) / MAP.shape[0]


def fit(xy):
    """xy: landmarks in pixels, y down. Returns slider values, moods, turn of the head, miss in mm."""
    from scipy.optimize import least_squares
    y = xy[:, :2] * [1, -1]; w = np.zeros(len(D)); ipd = np.linalg.norm(y[33] - y[263]); s0 = ipd / np.linalg.norm(X0[33] - X0[263]); p = np.r_[0, 0, 0, s0, y.mean(0)]; DIST = 3.
    def cam(X, p): q = (X - C) @ rot(p[:3]).T; z = DIST / (DIST - q[:, 2]); return q[:, :2] * z[:, None] * p[3] + p[4:6], z
    for it in range(14):
        X = X0 + np.tensordot(w, D, 1); p = least_squares(lambda q: ((cam(X, q)[0] - y) * WT[:, None] / q[3]).ravel() * 1000, p, x_scale=[.1, .1, .1, s0 * .1, 10, 10], max_nfev=20).x
        q, z = cam(X, p); R = rot(p[:3]); side = np.exp(-np.maximum(0, abs(p[1]) - .12) * 6 * np.maximum(0, (X0[:, 0] - C[0]) * np.sign(p[1]) * 18))  # the side turned away is seen badly
        W = WT * side / .0016 / np.sqrt(9); J = (D @ R.T)[:, :, :2] * z[None, :, None]  # 9: neighbouring landmarks share their mistakes
        r = (y - p[4:6]) / p[3] - ((X0 - C) @ R.T)[:, :2] * z[:, None]
        AA = (J * W[None, :, None]).reshape(len(D), -1); w = np.linalg.solve(AA @ AA.T + np.diag(((1 + abs(p[1])) / SD) ** 2), AA @ (r * W[:, None]).ravel())
        lim = np.r_[np.full(len(DW), 1.25), np.full(len(DE), 1.3)]; w = np.clip(w, -lim, lim); w[len(DW):] = np.maximum(w[len(DW):], 0)
    # Brows are painted, not modelled: where on the skin do they run? Five points, from the nose outwards: height, and thickness, in the head tile.
    X = X0 + np.tensordot(w[:len(DW)], DW, 1); Xm = X0 + np.tensordot(w, D, 1); q, z = cam(Xm, p); R = rot(p[:3]); off = np.zeros((478, 3)); off[:, :2] = (y - q) / p[3] / z[:, None]; seen = Xm + off @ R - X; brow = []
    for a, b in BROW: # both sides, the one turned away counts less
        g = [1 / (1 + 6 * max(0, sg * p[1])) for sg in (1, -1)]; v = []
        for (i, k), c in zip(((a[0], b[0]), (a[1], b[1])), g): v.append(c * np.array([spot(X0[i] + seen[i]), spot(X0[k] + seen[k])]))
        v = sum(v) / sum(g); brow.append([round(float(v.mean()), 4), round(float(v[1] - v[0]), 4)])
    miss = np.linalg.norm(cam(X0 + np.tensordot(w, D, 1), p)[0] - y, axis=1) / p[3] * 1000
    return dict(zip(NAMES, w[:len(DW)].round(3))), dict(zip(MOODS, w[len(DW):].round(2))), p[:3], float(miss[WT > 0].mean()), brow


_m = {}
def models():
    if not _m:
        import mediapipe as mp, onnxruntime as ort
        from mediapipe.tasks import python as P
        from mediapipe.tasks.python import vision as V
        o = ort.SessionOptions(); o.intra_op_num_threads = 1; o.log_severity_level = 3
        _m.update(mp=mp, det=V.FaceLandmarker.create_from_options(V.FaceLandmarkerOptions(base_options=P.BaseOptions(model_asset_path=MODELS + '/face_landmarker.task'), num_faces=1, min_face_detection_confidence=.2, min_face_presence_confidence=.2)), seg=ort.InferenceSession(MODELS + '/parse.onnx', o, providers=['CPUExecutionProvider']))
    return _m


def lab(c):
    c = np.asarray(c, float) / 255; c = np.where(c > .04045, ((c + .055) / 1.055) ** 2.4, c / 12.92) @ np.array([[.4124, .2126, .0193], [.3576, .7152, .1192], [.1805, .0722, .9505]]) / [.9505, 1, 1.089]; f = np.where(c > .008856, np.cbrt(c), 7.787 * c + 16 / 116)
    return np.stack([116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])], -1)


# skin 1, brows 6 7, mouth 10, lips 11 12, hair 13
def colours(rgb, alpha, xy):
    m = models(); t = np.asarray(Image.fromarray(rgb).resize((512, 512), Image.BILINEAR), np.float32) / 255; t = ((t - [.485, .456, .406]) / [.229, .224, .225]).transpose(2, 0, 1)[None].astype(np.float32); o = m['seg'].run(None, {m['seg'].get_inputs()[0].name: t})[0][0]
    L = np.asarray(Image.fromarray(o.argmax(0).astype(np.uint8)).resize(rgb.shape[1::-1], Image.NEAREST)); L = np.where(alpha > 200, L, 0); H, W = L.shape; Y, X = np.mgrid[:H, :W]; face = lab(rgb); out = {}
    med = lambda k: rgb[k].mean(0).round().astype(int).tolist() if k.sum() > 12 else None
    def patch(i, r): d = np.hypot(X - xy[i, 0], Y - xy[i, 1]) < r * u; return d
    u = np.linalg.norm(xy[10, :2] - xy[152, :2]); eyes = (xy[33, :2] + xy[263, :2]) / 2; up = xy[10, :2] - xy[152, :2]; up /= np.linalg.norm(up); rel = lambda px: ((px - eyes) @ up) / u  # heights above the eyes, in face lengths
    cheek = (patch(50, .07) | patch(280, .07) | patch(151, .06) | patch(4, .03)) & (L != 13); l = face[..., 0]; k = cheek & (l > np.percentile(l[cheek], 25)) & (l < np.percentile(l[cheek], 85)) if cheek.any() else cheek; out['skin'] = med(k); out['skinL'] = float(np.median(l[k])) if k.any() else None
    hair = (L == 13); hh = (np.stack([X, Y], -1) - eyes) @ up / u; side = np.array([up[1], -up[0]]); hx = (np.stack([X, Y], -1) - eyes) @ side / u; top = hair & (hh > .3); out['hair'] = med(top & (l < np.percentile(l[top], 80)) & (l > np.percentile(l[top], 20))) if top.sum() > 40 else None
    out['hairL'] = [float(np.percentile(l[top], q)) for q in (10, 50, 90)] if top.sum() > 40 else None
    out['hairArea'] = float(hair.sum() / u ** 2); out['hairTop'] = float(np.percentile(hh[hair], 99)) if hair.sum() > 40 else None; mid = top & (abs(hx) < .12); out['hairline'] = float(np.percentile(hh[mid], 2)) if mid.sum() > 20 else None; out['hairSide'] = [float(np.percentile(hx[hair], q)) for q in (1, 99)] if hair.sum() > 40 else None; low = hair & (hh < -.15); out['hairLow'] = float(low.sum() / u ** 2)
    c0 = out['skinL'] or 50
    def dark(i, r):
        d = patch(i, r) & (L != 13) & ~np.isin(L, (10, 11, 12)); return None if d.sum() < 8 else round(float((c0 - np.median(l[d])) / c0), 3)
    out['beard'] = {'lip': dark(164, .03), 'chin': dark(199, .045), 'under': dark(200, .035), 'soul': dark(18, .02), 'jawR': dark(172, .05), 'jawL': dark(397, .05), 'cheekR': dark(187, .04), 'cheekL': dark(411, .04), 'cornerR': dark(212, .035), 'cornerL': dark(432, .035)}
    b = np.isin(L, (6, 7)); out['brow'] = {'area': round(float(b.sum() / u ** 2), 4), 'dark': round(float((c0 - np.median(l[b])) / c0), 3) if b.any() else None}; lips = np.isin(L, (11, 12)); out['lips'] = med(lips)
    iris = [med((np.hypot(X - xy[i, 0], Y - xy[i, 1]) < .7 * np.linalg.norm(xy[i, :2] - xy[j, :2])) & (l > 8) & (l < 85)) for i, j in ((468, 469), (473, 474))]; out['iris'] = iris; return out


def one(a):
    team, name, path = a; m = models(); im = Image.open(path).convert('RGBA'); a_ = np.array(im)[..., 3]; bg = Image.new('RGBA', im.size, (120, 130, 140, 255)); bg.alpha_composite(im); rgb = np.array(bg.convert('RGB')); big = np.array(bg.convert('RGB').resize((im.width * 2, im.height * 2), Image.LANCZOS))
    r = m['det'].detect(m['mp'].Image(image_format=m['mp'].ImageFormat.SRGB, data=np.ascontiguousarray(big)))
    if not r.face_landmarks: return team, name, None
    xy = np.array([[p.x * im.width, p.y * im.height] for p in r.face_landmarks[0]]); w, e, turn, miss, brow = fit(xy); w = {k: float(v) for k, v in w.items()}
    return team, name, {'shape': w, 'mood': {k: float(v) for k, v in e.items() if v > .05}, 'turn': [round(float(x), 2) for x in turn], 'miss': round(miss, 2), 'browAt': brow, 'size': round(float(np.linalg.norm(xy[10] - xy[152]))), **colours(rgb, a_, xy)}


if __name__ == '__main__':
    out = Path(sys.argv[1]); only = sys.argv[2:]; done = json.loads(out.read_text()) if out.exists() else {}; jobs = []
    for t in json.loads((REPO / 'data/photos/index.json').read_text()):
        if only and t not in only: continue
        for n, v in json.loads((REPO / f'data/photos/{t}.json').read_text()).items():
            if n not in done.get(t, {}): jobs.append((t, n, str(REPO / f'photos/{t}/{v[0]}')))
    with ProcessPoolExecutor(4) as ex:
        for i, (t, n, r) in enumerate(ex.map(one, jobs, chunksize=4)):
            done.setdefault(t, {})[n] = r
            if i % 100 == 99: out.write_text(json.dumps(done, ensure_ascii=False)); print(i + 1, 'of', len(jobs), flush=True)
    out.write_text(json.dumps(done, ensure_ascii=False)); print(sum(len(v) for v in done.values()), 'measured')
