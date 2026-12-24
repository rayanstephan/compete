"""Step 5: skin tiles from MakeHuman's CC0 skins, moved to our layout, and one map of cloth folds and soft
shadow shared by every player. Writes assets/skin-*.jpg, assets/eyes-*.jpg, assets/relief.png."""
import os, sys
import numpy as np
from PIL import Image, ImageFilter
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from scipy import ndimage as nd
from concurrent.futures import ProcessPoolExecutor
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import mh, assemble as G
from garments import OUT
from finish import REPO
Z, LOW = (dict(np.load(f'{OUT}/{n}.npz')) for n in ('source', 'low'))  # read whole, as workers share them


def raster(uv, N, x0=0, y0=0, w=1, h=1):
    """For each texel of a window of the layout: which triangle covers it, and where inside it. uv from the top left."""
    W, H = int(N * w), int(N * h); T = -np.ones((H, W), int); B = np.zeros((H, W, 3), np.float32); p = (uv - [x0, y0]) * N - .5
    for i, t in enumerate(p):
        lo = np.maximum(np.floor(t.min(0)).astype(int), 0); hi = np.minimum(np.ceil(t.max(0)).astype(int), [W - 1, H - 1])
        if (hi < lo).any(): continue
        d = (t[1, 0] - t[0, 0]) * (t[2, 1] - t[0, 1]) - (t[2, 0] - t[0, 0]) * (t[1, 1] - t[0, 1])
        if abs(d) < 1e-9: continue
        X, Y = np.meshgrid(np.arange(lo[0], hi[0] + 1), np.arange(lo[1], hi[1] + 1)); a = ((X - t[0, 0]) * (t[2, 1] - t[0, 1]) - (t[2, 0] - t[0, 0]) * (Y - t[0, 1])) / d; b = ((t[1, 0] - t[0, 0]) * (Y - t[0, 1]) - (X - t[0, 0]) * (t[1, 1] - t[0, 1])) / d
        m = (a >= -.02) & (b >= -.02) & (a + b <= 1.02); T[Y[m], X[m]] = i; B[Y[m], X[m]] = np.stack([1 - a - b, a, b], -1)[m]
    return T, B


def bleed(img, mask):
    i = nd.distance_transform_edt(~mask, return_distances=False, return_indices=True); return img[tuple(i)]


def sample(tex, u, v):
    H, W = tex.shape[:2]; c = [np.clip((1 - v) * H - .5, 0, H - 1), np.clip(u * W - .5, 0, W - 1)]
    return np.stack([nd.map_coordinates(tex[..., k].astype(np.float32), c, order=1) for k in range(3)], -1)


SKINS = {'light': 'young_caucasian_male', 'fair': 'young_caucasian_male2', 'tan': 'young_asian_male', 'dark': 'young_african_male'}
def skins():
    N = 1536; cache = {}
    for p in ('head', 'arms', 'knees'): cache[p] = raster(Z[f'{p}_uv'], N, 0, 0, 1, .72)
    for nm, f in SKINS.items():
        src = np.array(Image.open(f'{mh.ROOT}/textures/skin_{f}.jpg').convert('RGB')); img = np.zeros((int(N * .72), N, 3), np.float32); mask = np.zeros(img.shape[:2], bool)
        for p, (T, B) in cache.items():
            m = T >= 0; uv = np.einsum('ij,ijk->ik', B[m], Z[f'{p}_src'][T[m]]); img[m] = sample(src, uv[:, 0], uv[:, 1]); mask |= m
        img = bleed(img, mask); im = Image.fromarray(img.clip(0, 255).astype(np.uint8))
        limb = np.asarray(im.crop((N // 2, N // 2, N, int(N * .72)))).astype(float); calm = np.stack([nd.median_filter(limb[::4, ::4, k], 21) for k in range(3)], -1).repeat(4, 0).repeat(4, 1)[:limb.shape[0], :limb.shape[1]] # the photo's sore elbow
        rash = (limb[..., 0] - limb[..., 1]) - (calm[..., 0] - calm[..., 1]); w = nd.gaussian_filter(nd.maximum_filter(np.clip((rash - 14) / 10, 0, 1), 9), 5)[..., None]; w[:, :int(limb.shape[1] * .45)] = 0; im.paste(Image.fromarray(np.clip(limb * (1 - w) + calm * w, 0, 255).astype('uint8')), (N // 2, N // 2))
        im.crop((0, 0, N // 2, N // 2)).save(f'{REPO}/assets/skin-{nm}-head.jpg', quality=86); im.crop((N // 2, N // 2, N, int(N * .72))).resize((512, 225)).save(f'{REPO}/assets/skin-{nm}-limbs.jpg', quality=82)
        c = img[int(N * .28):int(N * .34), int(N * .16):int(N * .34)].reshape(-1, 3).mean(0); print(nm, 'cheek-ish average', c.round())
    for nm, f in (('brown', 'darkbrown'), ('light', 'brown'), ('blue', 'blue'), ('green', 'green')): e = Image.open(f'{mh.ROOT}/textures/eyes_{f}.png').convert('RGBA'); b = Image.new('RGBA', e.size, (214, 208, 204, 255)); b.alpha_composite(e); b = b.convert('RGB'); a_ = np.array(b, np.float32); dk = np.clip((150 - a_.mean(-1)) / 60, 0, 1)[..., None] * (a_.max(-1) > 26)[..., None]; b = Image.fromarray((a_ * (1 + dk * np.array([1.0, 1.5, 1.6] if nm == 'brown' else [.5] * 3)) + dk * (14 if nm == 'brown' else 4) * [1.2, .95, .75]).clip(0, 255).astype(np.uint8)); b.resize((256, 256), Image.LANCZOS).save(f'{REPO}/assets/eyes-{nm}.jpg', quality=88)


def relief_part(p):
    """Folds of the full cloth, seen from the light mesh, plus how much sky each point sees."""
    N = 1024; lo_v, lo_f, lo_uv = (LOW[f'0_{p}_{k}'] for k in ('v', 'f', 'uv')); hv, hf = Z[p + '_v'], Z[p + '_f']; r = lo_uv.reshape(-1, 2); x0, y0 = np.floor(r.min(0) * N) / N; x1, y1 = np.ceil(r.max(0) * N) / N
    if p == 'eyes': return None
    T, B = raster(lo_uv, N, x0, y0, x1 - x0, y1 - y0); ln, hn = G.normals(lo_v, lo_f), G.normals(hv, hf); b = BVHTree.FromPolygons([tuple(q) for q in hv], [tuple(int(i) for i in t) for t in hf])
    allb = BVHTree.FromPolygons([tuple(q) for q in ALLV], [tuple(int(i) for i in t) for t in ALLF])
    img = np.zeros((*T.shape, 4), np.float32); img[..., 2] = 1; img[..., 3] = 1; g = np.random.default_rng(1).normal(size=(400, 3)); g /= np.linalg.norm(g, axis=1, keepdims=True)
    for y, x in zip(*np.where(T >= 0)):
        t = T[y, x]; w = B[y, x]; P = w @ lo_v[lo_f[t]]; n = w @ ln[lo_f[t]]; n /= np.linalg.norm(n); a, q, c = lo_v[lo_f[t]]; ua, ub, uc = lo_uv[t] * [1, -1] # v up, as three.js wants
        d1, d2 = ub - ua, uc - ua; det = d1[0] * d2[1] - d2[0] * d1[1]
        if p in ('head', 'arms', 'knees'): m = n
        else:
            co, nn, i, _ = b.find_nearest(Vector(P)); h = hf[i]; A_, Q, C = hv[h]; e0, e1, e2 = Q - A_, C - A_, np.array(co) - A_; k = [e0 @ e0, e0 @ e1, e1 @ e1, e2 @ e0, e2 @ e1]; dn = max(k[0] * k[2] - k[1] ** 2, 1e-18); yy = (k[2] * k[3] - k[1] * k[4]) / dn; zz = (k[0] * k[4] - k[1] * k[3]) / dn; m = (1 - yy - zz) * hn[h[0]] + yy * hn[h[1]] + zz * hn[h[2]]; m /= np.linalg.norm(m)
            if m @ n < .15: m = n
        if abs(det) > 1e-12:
            tg = ((q - a) * d2[1] - (c - a) * d1[1]) / det; bt = ((c - a) * d1[0] - (q - a) * d2[0]) / det; tg = tg - n * (tg @ n); bt = bt - n * (bt @ n); tg /= np.linalg.norm(tg) + 1e-12; bt /= np.linalg.norm(bt) + 1e-12; img[y, x, :3] = (m @ tg, m @ bt, max(m @ n, .05))
        if (x + y) % 2 == 0:
            R = g[(x * 7 + y * 13) % 380:][:14]; s = 0; O = Vector(P + n * .006)
            for d in R:
                d = d if d @ n > 0 else -d; hit = allb.ray_cast(O, Vector(d + n * .3), .25); s += 1 if hit[0] is None else min(1, hit[3] / .25) ** .5
            img[y, x, 3] = s / 14
        else: img[y, x, 3] = -1
    mask = T >= 0; ao = img[..., 3]; good = mask & (ao >= 0); ao = bleed(ao, good); ao = nd.gaussian_filter(ao, 1.6); img = bleed(img, mask); img[..., 3] = ao
    return p, int(x0 * N), int(y0 * N), img


def init(): pass
def everything():
    V, F, n = [], [], 0
    for p in G.PARTS: V.append(Z[p + '_v']); F.append(Z[p + '_f'] + n); n += len(V[-1])
    return np.concatenate(V), np.concatenate(F)
ALLV, ALLF = everything()


def relief():
    N = 1024; out = np.zeros((N, N, 4), np.float32); out[..., 2] = 1; out[..., 3] = 1
    with ProcessPoolExecutor(4) as ex:
        for r in ex.map(relief_part, ['shirt', 'head', 'arms', 'shorts', 'boots', 'socks', 'knees']): p, x, y, im = r; im = im[:N - y, :N - x]; h, w = im.shape[:2]; out[y:y + h, x:x + w] = im; print(p, im.shape)
    # knit and pores
    rng = np.random.default_rng(2); X, Y = np.meshgrid(np.arange(N), np.arange(N))
    skin = np.array(Image.open(f'{REPO}/assets/skin-tan-head.jpg').convert('L').resize((512, 512)), np.float32); hp = skin - nd.gaussian_filter(skin, 3); hp = np.clip(hp, -12, 12); out[:512, :512, 0] -= np.gradient(hp, axis=1) * .012; out[:512, :512, 1] += np.gradient(hp, axis=0) * .012
    n = out[..., :3] / np.linalg.norm(out[..., :3], axis=-1, keepdims=True); png = np.zeros((N, N, 3), np.uint8); png[..., 0] = (n[..., 0] * .5 + .5) * 255; png[..., 1] = (n[..., 1] * .5 + .5) * 255; png[..., 2] = (n[..., 2] * .5 + .5) * 255
    Image.fromarray(png).save(f'{REPO}/assets/relief.png'); Image.fromarray((out[..., 3].clip(0, 1) * 255).astype(np.uint8)).resize((512, 512), Image.LANCZOS).save(f'{REPO}/assets/shade.jpg', quality=88)


def marks():
    """Where hair grows (read from the painted skin), where the collar is, and how shiny each part is."""
    N = 512; dark = np.array(Image.open(f'{REPO}/assets/skin-dark-head.jpg').convert('L').resize((N, N)), np.float32); g = nd.gaussian_filter(dark, 5)
    Y, X = np.mgrid[0:N, 0:N] / N; m = np.clip((44 - g) / 14, 0, 1); m[(Y > .28) & (abs(X - .5) < .19)] = 0; m[Y > .66] = 0; m = (m + m[:, ::-1]) / 2; m = nd.gaussian_filter(m, 3); np.save(OUT + '/hairmask.npy', m)
    a = np.zeros((N, N, 4), np.uint8); a[..., :3] = 255; a[..., 3] = (m * 255).astype(np.uint8); Image.fromarray(a).resize((256, 256), Image.LANCZOS).save(f'{REPO}/assets/hairline.png')
    # collar: near the shirt's top open edge
    v, f, uv = Z['shirt_v'], Z['shirt_f'], Z['shirt_uv']; e = np.sort(np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]), 1); u, c = np.unique(e, axis=0, return_counts=True); b = np.unique(u[c == 1]); b = b[(abs(v[b, 0]) < .12) & (v[b, 1] > 1.4)]
    from scipy.spatial import cKDTree
    d = cKDTree(v[b]).query(v)[0]; M = 1024; T, B = raster(uv, M, .5, 0, .5, .36); im = np.zeros(T.shape, np.float32); k = T >= 0; im[k] = np.clip((.017 - (B[k] * d[f[T[k]]]).sum(1)) / .002, 0, 1); im = bleed(im, k)
    a = np.zeros((*im.shape, 4), np.uint8); a[..., :3] = 255; a[..., 3] = (im * 255).astype(np.uint8); Image.fromarray(a).save(f'{REPO}/assets/collar.png')
    # red: open sky, green: roughness
    r = np.full((M, M), 215, np.uint8); box = lambda n, val: r.__setitem__((slice(int(G.UV[n][1] * M), int((G.UV[n][1] + G.UV[n][3]) * M)), slice(int(G.UV[n][0] * M), int((G.UV[n][0] + G.UV[n][2]) * M))), val)
    for n, val in (('head', 140), ('hand', 145), ('arm', 145), ('knee', 150), ('boot', 95), ('eye', 12), ('hair', 130), ('shorts', 200), ('sock', 230)): box(n, val)
    lips = np.hypot((X - .5) / .055, (Y - .76) / .045); h = r[:512, :512].astype(np.float32); h -= 45 * np.clip(1.3 - lips, 0, 1) + 22 * np.clip(1.2 - np.hypot((X - .5) / .09, (Y - .45) / .28), 0, 1); r[:512, :512] = h
    sh = np.array(Image.open(f'{REPO}/assets/shade.jpg').convert('L').resize((M, M))); Image.fromarray(np.stack([sh, r, np.zeros_like(r)], -1)).resize((512, 512), Image.LANCZOS).save(f'{REPO}/assets/shade.png'); os.remove(f'{REPO}/assets/shade.jpg'); neck()



def neck():
    """The back of the neck is in the head's tile and its front in the arm's: give both sides of that edge the same open sky."""
    p = f'{REPO}/assets/shade.png'; im = np.array(Image.open(p)).astype(np.float32); n = im.shape[0]; T, _ = raster(Z['head_uv'], n, 0, 0, .5, .5); m = T >= 0; v = np.mgrid[0:m.shape[0], 0:m.shape[1]][0] / m.shape[0]
    want = im[int(n * .59):int(n * .63), int(n * .77):int(n * .81)].mean((0, 1)); k = (1 - np.clip(nd.distance_transform_edt(m) / (n * .06), 0, 1)) * np.clip((v - .68) / .08, 0, 1); h = im[:m.shape[0], :m.shape[1]]; h += (want - h) * k[..., None]; Image.fromarray(im.clip(0, 255).astype(np.uint8)).save(p)


if __name__ == '__main__': {'skins': skins, 'relief': relief, 'marks': marks, 'neck': neck}[sys.argv[1]]()
