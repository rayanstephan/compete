"""Hair and beards for real players. Writes assets/hair.bin (shapes that ride on the head), assets/hair-*.webp (red: strands, green: where
there is hair) and assets/face-map.png (where beards and scalp hair grow on the skin). Hair shapes: MakeHuman and its community packs, CC0."""
import json, os, sys
import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage as nd
from scipy.spatial import cKDTree
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import mh, shape as S, faces as F, assemble as G
A, NB = F.A, F.NB; TEX = mh.ROOT + '/textures/'; OUT = F.REPO + '/assets/'
HAIRS = {'spiky': 'short01', 'wavy': 'short02', 'fringe': 'short03', 'slick': 'short04', 'quiff': 'culturalibre_hair_02', 'tied': 'ponytail01'}
ramp = lambda a, b, v: np.clip((v - a) / (b - a), 0, 1) ** 2 * (3 - 2 * np.clip((v - a) / (b - a), 0, 1))


def high(p):
    """0 at the bottom of the hair, 1 on the crown; the line sinks a little towards the back, as barbers cut it."""
    return np.clip((p[..., 1] - 1.632 + .16 * np.clip(-p[..., 2] - .0, -.02, .09)) / .12, 0, 1)


def head_map(N=512):
    """Picture of where on the skin each texel of the head tile lies, in 3D."""
    q, uv, _ = G.skin_parts()['head']; f = F.tri(q); t = np.concatenate([uv[:, [0, 1, 2]], uv[:, [0, 2, 3]]]) * 2; P = np.zeros((N, N, 3)); M = np.zeros((N, N), bool); p = t * N - .5
    for i, c in enumerate(p):
        lo = np.maximum(np.floor(c.min(0)).astype(int), 0); hi = np.minimum(np.ceil(c.max(0)).astype(int), N - 1)
        if (hi < lo).any(): continue
        d = (c[1, 0] - c[0, 0]) * (c[2, 1] - c[0, 1]) - (c[2, 0] - c[0, 0]) * (c[1, 1] - c[0, 1])
        if abs(d) < 1e-9: continue
        X, Y = np.meshgrid(np.arange(lo[0], hi[0] + 1), np.arange(lo[1], hi[1] + 1)); a = ((X - c[0, 0]) * (c[2, 1] - c[0, 1]) - (c[2, 0] - c[0, 0]) * (Y - c[0, 1])) / d; b = ((c[1, 0] - c[0, 0]) * (Y - c[0, 1]) - (X - c[0, 0]) * (c[1, 1] - c[0, 1])) / d
        m = (a >= -.02) & (b >= -.02) & (a + b <= 1.02); P[Y[m], X[m]] = np.stack([1 - a - b, a, b], -1)[m] @ A[f[i]]; M[Y[m], X[m]] = True
    i = nd.distance_transform_edt(~M, return_distances=False, return_indices=True); return P[tuple(i)], M


L = np.load(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'landmarks.npz')); LM = np.einsum('ij,ijk->ik', L['b'], A[L['f']])


JAW = [152, 148, 176, 149, 150, 136, 172, 58, 132, 93]
def beards(p):
    """How much beard grows at points of the skin: moustache, chin, cheeks and jaw. Measured along the face from its landmarks."""
    x, y, z = np.abs(p[..., 0]), p[..., 1], p[..., 2]; up, low = LM[0], LM[17]; nose, chin, corner = LM[2], LM[152], (LM[61] * [-1, 1, 1] + LM[291]) / 2; ear = LM[454]; mouth = LM[13]
    inside = ((x / (corner[0] + .002)) ** 2 + ((y - mouth[1]) / np.where(y > mouth[1], up[1] - mouth[1] + .003, mouth[1] - low[1] + .004)) ** 2) < 1
    lipline = np.interp(x, [0, corner[0] * .5, corner[0], corner[0] + .02], [up[1] + .002, up[1] + .002, corner[1] + .003, corner[1] - .012]); topline = np.interp(x, [0, .012, corner[0], corner[0] + .012], [nose[1] - .004, nose[1] - .005, corner[1] + .013, corner[1] - .002])
    front = ramp(.03, .06, z); m = ramp(-.0025, .002, y - lipline) * ramp(-.0025, .002, topline - y) * (1 - ramp(corner[0] + .002, corner[0] + .012, x)) * front
    c = (1 - ramp(.018, .03, x)) * ramp(-.002, .004, corner[1] - .004 - y) * front; side = np.exp(-((x - corner[0] - .004) / .006) ** 2) * ramp(-.012, .004, corner[1] + .008 - y); c = np.maximum(c, side * front * (y > chin[1] - .01))
    # cheeks: below a line from beside the ear to the corner of the mouth, above a line under the jaw
    e0 = np.array([.0745, 1.655]); line = np.interp(x, [corner[0], corner[0] + .012, .058, .066, e0[0]], [corner[1] - .004, corner[1] + .008, corner[1] + .026, 1.655, 1.675]); j = ramp(-.010, .014, line - y) * ramp(corner[0] - .004, corner[0] + .010, x)
    # the jawline, from the chin up to the ear: a beard stops a little under it, and in front of the ear
    jaw = np.concatenate([np.linspace(LM[i], LM[k], 12) for i, k in zip(JAW, JAW[1:])]) * 1.; jaw = np.where(jaw[:, :1] > 0, jaw, jaw * [-1, 1, 1]); Q = np.stack([x, y, z], -1); T = cKDTree(jaw * [1, .6, 1]); _, i = T.query(Q * [1, .6, 1]); i = np.clip(i, 0, len(jaw) - 1); drop = y - jaw[i, 1]
    under = ramp(-.022, .0, drop) * np.where(drop < 0, ramp(-.026, -.008, z - jaw[i, 2]), 1); back = ramp(jaw[-1, 2] - .002, jaw[-1, 2] + .014, z)
    j = np.maximum(j, ramp(.0, .006, chin[1] + .004 - y)) * back
    out = np.stack([m, c, j], -1) * under[..., None]; out[inside] = 0; return np.clip(out, 0, 1)


def main():
    P, M = head_map(); np.save(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'head-map.npy'), P[::2, ::2].astype(np.float16)); b = beards(P); hl = Image.open(OUT + 'hairline.png').convert('RGBA'); grow = np.asarray(hl.split()[3].resize((512, 512), Image.LANCZOS)).astype(float) / 255
    img = np.concatenate([b, high(P)[..., None]], -1); img = nd.gaussian_filter(img, (1.2, 1.2, 0)); Image.fromarray((np.concatenate([img[..., :3], np.zeros_like(img[..., :1]) + 1], -1) * 255).astype(np.uint8)).convert('RGB').save(OUT + 'face-map.png', optimize=True)
    rng = np.random.default_rng(3); hairs = np.zeros((512 * 2, 512 * 2)) # one tile of short hairs, for stubble; blue holds nothing
    from PIL import ImageDraw
    im = Image.new('L', (1024, 1024)); d = ImageDraw.Draw(im)
    for _ in range(26000): x, y = rng.uniform(0, 1024, 2); l = rng.uniform(5, 13); a = np.pi / 2 + rng.normal() * .42; d.line((x, y, x + np.cos(a) * l, y + np.sin(a) * l), fill=int(rng.uniform(90, 255)), width=2)
    st = np.asarray(im.resize((512, 512), Image.LANCZOS)); Image.fromarray(np.stack([(grow * 255).astype(np.uint8), (np.asarray(img[..., 3]) * 255).astype(np.uint8), st], -1)).save(OUT + 'scalp-map.webp', quality=80, method=6)
    b_ = open(OUT + 'players.bin', 'rb').read(); n = int.from_bytes(b_[:4], 'little'); H = json.loads(b_[4:4 + n]); o = H['scalp']['pos']; sp = np.frombuffer(b_, np.int16, o[2], 4 + n + o[1]).reshape(-1, 3) / 18000; o = H['scalp']['index']; si = np.frombuffer(b_, np.uint16, o[2], 4 + n + o[1]).reshape(-1, 3)
    blob, head = [], {'hairs': {}, 'beard': None}
    def put(a, t): a = np.ascontiguousarray(a.astype(t)); off = sum(map(len, blob)); s = a.tobytes(); blob.append(s + b'\0' * (-len(s) % 4)); return [t, off, int(a.size)]
    # points of the scalp triangles that hair can ride on
    bc = np.random.default_rng(0).dirichlet([1, 1, 1], 30); T = cKDTree(np.einsum('sj,fjk->fsk', bc, sp[si]).reshape(-1, 3))
    for name, src in HAIRS.items():
        v, q, uv = G.proxy('hair_' + src, A); q0 = np.arange(q.size).reshape(q.shape); f = F.tri(q); t = np.concatenate([uv[:, [0, 1, 2]], uv[:, [0, 2, 3]]]); flat = np.concatenate([f.reshape(-1, 1), np.round(t.reshape(-1, 2) * 16384).astype(int)], 1)
        u, first, inv = np.unique(flat, axis=0, return_index=True, return_inverse=True); vv = v[u[:, 0]]; ut = np.clip(t.reshape(-1, 2)[first], 0, 1); ix = inv.reshape(-1, 3); ix = ix[(ix[:, 0] != ix[:, 1]) & (ix[:, 1] != ix[:, 2]) & (ix[:, 0] != ix[:, 2])]
        if name == 'tied': d, _ = T.query(vv); ix = ix[d[ix].max(1) < .03]; keep = np.unique(ix); r = -np.ones(len(vv), int); r[keep] = np.arange(len(keep)); ix = r[ix]; vv, ut, u = vv[keep], ut[keep], u[keep]  # without the pony tail; the game adds a knot
        _, j = T.query(vv); tr, w = si[j // 30], bc[j % 30]; base = np.einsum('ij,ijk->ik', w, sp[tr]); vn = G.normals(v, f)[u[:, 0]]
        out = (vv - [0, 1.685, .0]); out /= np.linalg.norm(out, axis=1, keepdims=True); vn = np.where((vn * out).sum(1, keepdims=True) < 0, -vn, vn); nr = vn * .55 + out * .45; nr /= np.linalg.norm(nr, axis=1, keepdims=True)
        head['hairs'][name] = {'points': len(vv), 'on': put(tr, 'uint16'), 'share': put(np.round(w[:, :2] * 255), 'uint8'), 'off': put(np.round((vv - base) * 60000).clip(-32767, 32767), 'int16'), 'normal': put(np.round(nr * 127), 'int8'), 'uv': put(np.round(ut * 65535), 'uint16'), 'high': put(np.round(high(base) * 255), 'uint8'), 'index': put(ix, 'uint16')}
        p = TEX + f'hair_{src}_dye.png'; im = np.asarray(Image.open(p).convert('RGBA')).astype(float); a = im[..., 3] / 255; l = im[..., 0]; idx = nd.distance_transform_edt(a < .25, return_distances=False, return_indices=True); l = l[tuple(idx)]; solid = a > .6; l = (l - l[solid].mean()) / (l[solid].std() + 1e-6) * 40 + 140; Image.fromarray(np.stack([l.clip(0, 255), a * 255, 0 * l], -1).astype(np.uint8)).resize((1024, 1024), Image.LANCZOS).save(OUT + f'hair-{name}.webp', quality=78, method=6)
        print(name, len(vv), 'points', len(ix), 'triangles', os.path.getsize(OUT + f'hair-{name}.webp') // 1024, 'KB')
    # the part of the face a full beard grows on, for beards that stand off the skin
    q = S.QUADS[(S.QUADS < NB).all(1)]; q = q[(A[q][..., 1].min(1) > 1.5) & (A[q][..., 1].max(1) < 1.7)]; g = np.zeros((len(A), 3)); use = np.unique(q); g[use] = beards(A[use]); q = q[g[q].max((1, 2)) > .02]; f = F.tri(q); use = np.unique(f); r = -np.ones(len(A), int); r[use] = np.arange(len(use)); o = H['levels'][0]['pos']; near = np.frombuffer(b_, np.int16, o[2], 4 + n + o[1]).reshape(-1, 3) / 18000; hd = np.where((near[:, 1] > 1.48) & (np.abs(near[:, 0]) < .1))[0]; e, k = cKDTree(near[hd]).query(A[use], k=3); w = 1 / (e + 1e-4); w /= w.sum(1, keepdims=True); k = hd[k]
    head['beard'] = {'points': len(use), 'pos': put(np.round(A[use] * 18000), 'int16'), 'grow': put(np.round(g[use] * 255), 'uint8'), 'index': put(r[f], 'uint16'), 'on': put(k, 'uint16'), 'share': put(np.round(w[:, :2] * 255), 'uint8')}; print('beard', len(use), len(f))
    j = json.dumps(head, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4); open(OUT + 'hair.bin', 'wb').write(len(j).to_bytes(4, 'little') + j + b''.join(blob)); print('bytes', len(j) + sum(map(len, blob)))


if __name__ == '__main__': main()
