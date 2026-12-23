"""Step 3: join skin, kit, boots and eyes into game meshes with one shared texture layout.
Writes work/mesh.npz: high-detail source parts plus two detail levels."""
import os, sys
import numpy as np
import bpy, bmesh
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from scipy import ndimage as nd
from scipy.spatial import cKDTree
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import mh, shape as S
from garments import add, arrays, fresh, OUT

# Texture layout: x, y, w, h from the top left. Keep in step with src/render/atlas.js.
UV = {
    'head': (0, 0, .5, .5), 'front': (.5, 0, .25, .36), 'back': (.75, 0, .25, .36), 'sleeveL': (.5, .36, .25, .14), 'sleeveR': (.75, .36, .25, .14),
    'shorts': (0, .5, .5, .22), 'sock': (0, .72, .2, .28), 'boot': (.2, .72, .3, .28), 'hand': (.5, .5, .22, .22), 'arm': (.72, .5, .14, .22), 'knee': (.86, .5, .14, .22),
    'eye': (.5, .72, .14, .14), 'hair': (.64, .72, .36, .28),
}
PARTS = ['head', 'arms', 'knees', 'shirt', 'shorts', 'socks', 'boots', 'eyes']
LIFT = .014  # room for the studs
NB = S.NB
A, KA = S.body(S.ADULT, 1.785)
JA = S.bones(A / KA, KA)


def rect(name, u, v, pad=.006):
    x, y, w, h = UV[name]; u = np.clip(u, 0, 1); v = np.clip(v, 0, 1)
    return np.stack([x + pad + u * (w - 2 * pad), y + pad + v * (h - 2 * pad)], -1)


def tri(q): return np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]])


def compact(v, f, uv):
    """uv is per corner. Split vertices along texture seams later; here just drop unused ones."""
    use = np.unique(f); m = -np.ones(f.max() + 1, int); m[use] = np.arange(len(use)); return use, m[f], uv


def islands():
    """MakeHuman texture islands, by joining faces that share texture corners."""
    q = S.QUV; p = np.arange(q.max() + 1)
    def find(a):
        while p[a] != a: p[a] = p[p[a]]; a = p[a]
        return a
    for f in q:
        r = find(f[0])
        for c in f[1:]: p[find(c)] = r
    return np.array([find(f[0]) for f in q])


ISL = islands()
CEN = A[S.QUADS].mean(1)
BODYF = (S.QUADS < NB).all(1)
def island_at(pt): return ISL[np.where(BODYF)[0][np.argmin(((CEN[BODYF] - pt) ** 2).sum(1))]]


def head_warp(t, c, k=.62):
    """Give the face more of the texture than the back of the skull. Monotone, fixed ends."""
    s = .2; g = lambda x: x + k * s * np.tanh((x - c) / s) * 1.6
    return (g(t) - g(0)) / (g(1) - g(0))


def skin_parts():
    q, uvq = S.QUADS, S.UVS[S.QUV]
    nose = A[:NB][np.argmax(A[:NB, 2] * (A[:NB, 1] > 1.6))]
    head = ISL == island_at(nose); neck = JA['neck'][1]
    side = lambda s: JA['arm' + s][1]
    out = {}
    # head and neck, face upright in its tile
    f = np.where(head & BODYF)[0]; u = uvq[f]; lo, hi = u.reshape(-1, 2).min(0), u.reshape(-1, 2).max(0)
    print('head island', lo, hi, len(f), 'nose uv')
    a = (u[..., 1] - lo[1]) / (hi[1] - lo[1]); b = (u[..., 0] - lo[0]) / (hi[0] - lo[0])
    nu = uvq[np.where(BODYF)[0][np.argmin(((CEN[BODYF] - nose) ** 2).sum(1))]].mean(0)
    ca, cb = (nu[1] - lo[1]) / (hi[1] - lo[1]), (nu[0] - lo[0]) / (hi[0] - lo[0]); print('nose at', ca, cb)
    global HEADMAP; HEADMAP = (lo, hi, ca, cb)
    out['head'] = (q[f], rect('head', head_warp(1 - a, 1 - ca), head_warp(b, cb)), u)
    # The rest of the neck and the arms, legs come off the body island and the hand islands.
    arms, auv, asrc, knees, kuv, ksrc = [], [], [], [], [], []
    for s, sg in (('L', 1), ('R', -1)):
        sh, d = JA['arm' + s][1], JA['arm' + s][2]; L = np.linalg.norm(d); un = d / L
        t = (CEN - sh) @ un / L; out_ = (CEN[:, 0] * sg > .2) & (CEN[:, 1] > .95)
        wr = JA['hand' + s][1]; hand_isl = island_at(wr + JA['hand' + s][2])
        h = np.where(BODYF & (ISL == hand_isl))[0]; ar = np.where(BODYF & out_ & (t > .5) & (ISL != hand_isl))[0]
        for ff, nm in ((h, 'hand'), (ar, 'arm')):
            u = uvq[ff].copy(); lo, hi = u.reshape(-1, 2).min(0), u.reshape(-1, 2).max(0); w = (u - lo) / (hi - lo)
            if s == 'R': w[..., 0] = 1 - w[..., 0]
            arms.append(q[ff]); auv.append(rect(nm, w[..., 0], 1 - w[..., 1])); asrc.append(u)
        k = JA['shin' + s][1][1]; kn = np.where(BODYF & (CEN[:, 0] * sg > 0) & (CEN[:, 1] < k + .165) & (CEN[:, 1] > k - .1))[0]
        u = uvq[kn].copy(); lo, hi = u.reshape(-1, 2).min(0), u.reshape(-1, 2).max(0); w = (u - lo) / (hi - lo)
        if s == 'R': w[..., 0] = 1 - w[..., 0]
        knees.append(q[kn]); kuv.append(rect('knee', w[..., 0], 1 - w[..., 1])); ksrc.append(u)
    # the bit of chest and shoulders seen inside the collar: plain skin from the upper arm
    c = np.where(BODYF & ~head & (CEN[:, 1] > neck[1] - .085) & (np.hypot(CEN[:, 0], CEN[:, 2] - neck[2]) < .115))[0]; print('collar skin', len(c))
    arms.append(q[c]); auv.append(rect('arm', .5 + CEN[c][:, None, 0] * 0 + (A[q[c]][..., 0]) * .8, .5 + (A[q[c]][..., 1] - neck[1]) * .8)); asrc.append(uvq[c])
    out['arms'] = tuple(np.concatenate(x) for x in (arms, auv, asrc)); out['knees'] = tuple(np.concatenate(x) for x in (knees, kuv, ksrc))
    return out


def hem(v, f, n=14):
    """Even out open edges, so hems look sewn."""
    e = np.sort(np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]), 1); u, c = np.unique(e, axis=0, return_counts=True); b = u[c == 1]
    v = v.copy(); ids = np.unique(b)
    for _ in range(n):
        s = np.zeros_like(v); k = np.zeros(len(v)); np.add.at(s, b[:, 0], v[b[:, 1]]); np.add.at(s, b[:, 1], v[b[:, 0]]); np.add.at(k, b.ravel(), 1)
        v[ids] = .5 * v[ids] + .5 * s[ids] / k[ids][:, None]
    return v


def ease(v, f):
    """Loose knit hangs straight from the chest instead of tracing it."""
    from scipy.sparse import coo_matrix
    e = np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]); e = np.concatenate([e, e[:, ::-1]]); M = coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (len(v), len(v))).tocsr(); M.data[:] = 1; d = np.asarray(M.sum(1)).ravel()
    n = normals(v, f); w = np.clip((v[:, 1] - 1.0) / .1, 0, 1) * np.clip((1.47 - v[:, 1]) / .07, 0, 1) * np.clip((.215 - abs(v[:, 0])) / .05, 0, 1) * np.clip((v[:, 2] - .0) / .05, 0, 1); s = v.copy()
    for _ in range(130): s = s + (M @ s / d[:, None] - s) * (.6 * w)[:, None]
    s[:, 2] = np.maximum(s[:, 2], v[:, 2] - .002) * w + s[:, 2] * (1 - w)
    for _ in range(25): s = s + (M @ s / d[:, None] - s) * (.6 * w)[:, None]
    fold = v - v.copy()
    for k in range(3): fold[:, k] = v[:, k]
    for _ in range(6): fold = fold + (M @ fold / d[:, None] - fold) * .5
    return s + (v - fold) * (.7 * w)[:, None] # small folds stay


def shirt():
    z = np.load(OUT + '/shirt.npz'); v = z['v'] * (1.785 / 1.8); f = z['f']; v = hem(v, f); v = ease(v, f)
    ys = np.linspace(v[:, 1].min(), v[:, 1].max(), 40); core = abs(v[:, 0]) < .23
    wid = np.array([np.percentile(abs(v[core & (abs(v[:, 1] - y) < .03)][:, 0]), 97) for y in ys]); wid = nd.gaussian_filter1d(np.minimum(wid, .225), 3)
    c = v[f].mean(1); uv = np.zeros((len(f), 3, 2)); lo, hi = v[:, 1].min(), v[:, 1].max(); kind = np.zeros(len(f), int)
    for s, sg in (('L', 1), ('R', -1)):
        sh, d = JA['arm' + s][1], JA['arm' + s][2]; L = np.linalg.norm(d); un = d / L
        t = (c - sh) @ un; m = (t > .012) & (c[:, 0] * sg > .15); kind[m] = 1 if sg > 0 else 2
        P = v[f[m]] - sh; tt = P @ un; R = P - tt[..., None] * un; up = np.array([-un[1] * sg * -1, 0, 0])
        e1 = np.cross(un, [0, 0, 1.]); e1 /= np.linalg.norm(e1); e1 *= np.sign(e1[1]); an = np.arctan2(R[..., 2], R @ e1) # 0 on top of the shoulder
        mid = np.arctan2(np.sin(an).mean(1), np.cos(an).mean(1))[:, None]; an = mid + np.arctan2(np.sin(an - mid), np.cos(an - mid))
        uv[m] = rect('sleeve' + s, .5 + an / (2 * np.pi) * .94, tt / (L * .78))
    for nm, sel in (('front', 1), ('back', -1)):
        m = kind == 0; zc = np.interp(v[:, 1], ys, nd.gaussian_filter1d([np.ptp(v[core & (abs(v[:, 1] - y) < .03)][:, 2]) / 2 + v[core & (abs(v[:, 1] - y) < .03)][:, 2].min() for y in ys], 4)); zz = v[:, 2] - zc
        th = np.arctan2(v[:, 0] / np.interp(v[:, 1], ys, wid), zz / .13); m = m & ((np.cos(th[f]).mean(1) > 0) == (sel > 0))
        t = th[f[m]] if sel > 0 else np.arctan2(np.sin(np.pi - th[f[m]]), np.cos(np.pi - th[f[m]]))
        uu = .5 + t / np.pi * .92 if sel > 0 else .5 + t / np.pi * .92
        if sel < 0: uu = 1 - uu; uu = 1 - uu
        uv[m] = rect(nm, uu, (hi - v[f[m]][..., 1]) / (hi - lo))
    return v, f, uv


def shorts():
    z = np.load(OUT + '/shorts.npz'); v = z['v'] * (1.785 / 1.8); f = z['f']; f = f[v[f].mean(1)[:, 1] < .955]; use = np.unique(f); r = -np.ones(len(v), int); r[use] = np.arange(len(use)); v = v[use]; f = r[f]; v = hem(v, f)
    q = np.clip((v[:, 1] - .84) / .08, 0, 1); c0 = np.array([0, 0, .01]); v[:, [0, 2]] = c0[[0, 2]] + (v[:, [0, 2]] - c0[[0, 2]]) * (1 - .1 * q)[:, None] # tucked under the shirt
    lo, hi = v[:, 1].min(), v[:, 1].max(); uv = np.zeros((len(f), 3, 2)); c = v[f].mean(1)
    for sg, x0 in ((1, .5), (-1, 0)):
        m = c[:, 0] * sg > 0; P = v[f[m]]; ax = JA['legL' if sg > 0 else 'legR'][1]; d = JA['legL' if sg > 0 else 'legR'][2]; t = (P[..., 1] - ax[1]) / d[1]
        ctr = ax + np.clip(t, 0, 1)[..., None] * d; an = np.arctan2((P[..., 0] - ctr[..., 0]) * sg, P[..., 2] - ctr[..., 2]) # 0 front, +90 outside
        an = np.where(an < -np.pi / 2, an + 2 * np.pi, an) # seam on the inner thigh
        mid = an.mean(1, keepdims=True); an = np.where(an - mid > np.pi, an - 2 * np.pi, np.where(an - mid < -np.pi, an + 2 * np.pi, an))
        uv[m] = rect('shorts', x0 + .5 * np.clip((an + np.pi / 2) / (2 * np.pi), .01, .99), (hi - P[..., 1]) / (hi - lo))
    return v, f, uv


def socks():
    V, F, T = [], [], []; n = 0
    vn = normals(A[:NB], tri(S.QUADS[BODYF]))
    for s, sg in (('L', 1), ('R', -1)):
        k, an = JA['shin' + s][1], JA['foot' + s][1]; top = k[1] - .055
        m = BODYF & (CEN[:, 0] * sg > 0) & (CEN[:, 1] < top) & (CEN[:, 1] > .055) ; f = tri(S.QUADS[m]); use = np.unique(f); r = -np.ones(NB, int); r[use] = np.arange(len(use))
        v = A[use] + vn[use] * .0045; f = r[f]; v = hem(v, f)
        # shin pad
        t = np.clip((v[:, 1] - an[1]) / (k[1] - an[1]), 0, 1); v[:, 2] += .006 * np.exp(-((t - .5) / .26) ** 2) * np.clip(vn[use][:, 2], 0, 1)
        P = v[f]; ctr = an + ((P[..., 1] - an[1]) / (k[1] - an[1]))[..., None] * (k - an); a = np.arctan2((P[..., 0] - ctr[..., 0]) * sg, P[..., 2] - ctr[..., 2])
        mid = np.arctan2(np.sin(a).mean(1), np.cos(a).mean(1))[:, None]; a = mid + np.arctan2(np.sin(a - mid), np.cos(a - mid))
        T.append(rect('sock', .5 + a / (2 * np.pi) * .94, (v[:, 1].max() - P[..., 1]) / (v[:, 1].max() - .05))); V.append(v); F.append(f + n); n += len(v)
    return np.concatenate(V), np.concatenate(F), np.concatenate(T)


def boots():
    V, F, T = [], [], []; n = 0
    for s, sg in (('L', 1), ('R', -1)):
        fresh(); an = JA['foot' + s][1]; m = BODYF & (CEN[:, 0] * sg > 0) & (CEN[:, 1] < .125); o = add('b', A[:NB], S.QUADS[m]); bm = bmesh.new(); bm.from_mesh(o.data)
        bmesh.ops.delete(bm, geom=[x for x in bm.verts if not x.link_faces], context='VERTS'); bmesh.ops.holes_fill(bm, edges=bm.edges, sides=400); bm.to_mesh(o.data); bm.free()
        md = o.modifiers.new('d', 'DISPLACE'); md.strength = .011; md.mid_level = 0; r = o.modifiers.new('r', 'REMESH'); r.mode = 'VOXEL'; r.voxel_size = .006; sm = o.modifiers.new('s', 'SMOOTH'); sm.iterations = 14; sm.factor = .5
        dc = o.modifiers.new('c', 'DECIMATE'); dc.ratio = .3; v, f = arrays(o)
        yaw = JA['foot' + s][2][1]; c = v.copy(); toe = c[:, 2].max(); heel = c[:, 2].min()
        # sole: flat, a little raised at the toe; neat rounded toe
        t = np.clip((c[:, 2] - heel) / (toe - heel), 0, 1); floor = .001 + .010 * np.clip((t - .72) / .28, 0, 1) ** 2; v[:, 1] = np.maximum(v[:, 1], floor)
        v[:, 1] -= .012 * np.clip((t - .55) / .3, 0, 1) * np.clip((v[:, 1] - .02) / .04, 0, 1) # lower toe box
        keep = v[f].mean(1)[:, 1] < .112; f = f[keep]; use = np.unique(f); r_ = -np.ones(len(v), int); r_[use] = np.arange(len(use)); v = v[use]; f = r_[f]; v = hem(v, f, 20)
        P = v[f]; cx = an[0] + (P[..., 2] - an[2]) * np.tan(yaw); a = np.arctan2((P[..., 0] - cx) * sg, P[..., 1] - .03); mid = np.arctan2(np.sin(a).mean(1), np.cos(a).mean(1))[:, None]; a = mid + np.arctan2(np.sin(a - mid), np.cos(a - mid))
        T.append(rect('boot', (toe - P[..., 2]) / (toe - heel), .5 + a / (2 * np.pi) * .94)); V.append(v); F.append(f + n); n += len(v)
        # studs
        for x, z in ((-.024, .15), (.026, .15), (-.03, .1), (.03, .1), (-.02, -.03), (.02, -.03)):
            c0 = np.array([an[0] + x + z * np.tan(yaw), 0, an[2] + z]); g = np.linspace(0, 2 * np.pi, 6)[:-1]; ring = lambda y, r: c0 + np.stack([np.cos(g) * r, 0 * g + y, np.sin(g) * r], 1)
            sv = np.concatenate([ring(.006, .0085), ring(-LIFT + .001, .0055), [c0 + [0, -LIFT + .001, 0]]]); sf = [];
            for i in range(5): j = (i + 1) % 5; sf += [[i, 5 + i, j], [j, 5 + i, 5 + j], [5 + i, 10, 5 + j]]
            sf = np.array(sf)[:, ::-1]; V.append(sv); F.append(sf + n); T.append(np.broadcast_to(rect('boot', np.array(.6), np.array(.01)), (len(sf), 3, 2)).copy()); n += len(sv)
    return np.concatenate(V), np.concatenate(F), np.concatenate(T)


def proxy(name, base):
    m, a = mh.pack(f'proxies/{name}.pack'); r = a['refs'].reshape(-1, 3).astype(int); w = a['weights'].reshape(-1, 3); o = a['offsets'].reshape(-1, 3); sc = m['scale']
    k = np.array([abs(base[s[0]][i] - base[s[1]][i]) / s[2] for i, s in enumerate(sc)]); v = np.einsum('ij,ijk->ik', w, base[r]) + o * k
    return v, a['faceVerts'].reshape(-1, 4).astype(int), a['uvs'].reshape(-1, 2)[a['faceUVs'].reshape(-1, 4).astype(int)]


def normals(v, f):
    n = np.zeros_like(v); e = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    for i in range(3): np.add.at(n, f[:, i], e)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)


def source():
    """Every part at full detail: vertices, triangles, texture corners (new and MakeHuman's own)."""
    sk = skin_parts(); out = {}
    for p in ('head', 'arms', 'knees'):
        q, uv, src = sk[p]; f = tri(q); t = np.concatenate([uv[:, [0, 1, 2]], uv[:, [0, 2, 3]]]); s = np.concatenate([src[:, [0, 1, 2]], src[:, [0, 2, 3]]]); use = np.unique(f); r = -np.ones(NB, int); r[use] = np.arange(len(use))
        out[p] = dict(v=A[use], f=r[f], uv=t, src=s, ref=use)
    kv = out['knees']['v']; s_ = np.where(kv[:, 0] > 0, 1, -1); kx = np.where(s_ > 0, JA['shinL'][1][0], JA['shinR'][1][0]); hx = np.where(s_ > 0, JA['legL'][1][0], JA['legR'][1][0]); ky, hy = JA['shinL'][1][1], JA['legL'][1][1]; t = (kv[:, 1] - ky) / (hy - ky); ax = kx + (hx - kx) * t; az = JA['shinL'][1][2] + (JA['legL'][1][2] - JA['shinL'][1][2]) * t; q = 1 - .1 * np.clip((kv[:, 1] - ky - .1) / .06, 0, 1) # thinner under the shorts
    out['knees']['v'] = np.stack([ax + (kv[:, 0] - ax) * q, kv[:, 1], az + (kv[:, 2] - az) * q], 1)
    for p, fn in (('shirt', shirt), ('shorts', shorts), ('socks', socks), ('boots', boots)): v, f, uv = fn(); out[p] = dict(v=v, f=f, uv=uv)
    v, q, u = proxy('eyes_low-poly', A); f = tri(q); t = np.concatenate([u[:, [0, 1, 2]], u[:, [0, 2, 3]]])
    print('eye uv', t.reshape(-1, 2).min(0), t.reshape(-1, 2).max(0)); out['eyes'] = dict(v=v, f=f, uv=t, src=t.copy())
    return out


if __name__ == '__main__':
    P = source(); np.savez(OUT + '/source.npz', headmap=np.array([*HEADMAP[0], *HEADMAP[1], *HEADMAP[2:]]), **{f'{p}_{k}': x for p, d in P.items() for k, x in d.items()})
    for p, d in P.items(): print(p, d['v'].shape, d['f'].shape, d['uv'].reshape(-1, 2).min(0).round(3), d['uv'].reshape(-1, 2).max(0).round(3))
