"""Step 2: shirt and shorts. Cut from the body's own shape, let out, then dropped onto the body as real
cloth so the folds are the ones gravity makes. Boots grow from the feet. Run once per garment: garments.py shirt, garments.py shorts."""
import os, sys
import numpy as np
import bpy, bmesh
from mathutils import Vector
from mathutils.bvhtree import BVHTree
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import shape as S

OUT = os.environ.get('ART_WORK', os.path.expanduser('~/w/art')); os.makedirs(OUT, exist_ok=True)


def fresh():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.gravity = (0, -9.81, 0)


def add(name, v, f):
    m = bpy.data.meshes.new(name); m.from_pydata([tuple(x) for x in v], [], [tuple(int(i) for i in q) for q in f]); m.update()
    o = bpy.data.objects.new(name, m); bpy.context.collection.objects.link(o); return o


def arrays(o, deps=None):
    e = o.evaluated_get(deps or bpy.context.evaluated_depsgraph_get()); m = e.to_mesh()
    v = np.empty(len(m.vertices) * 3); m.vertices.foreach_get('co', v)
    m.calc_loop_triangles(); f = np.empty(len(m.loop_triangles) * 3, int); m.loop_triangles.foreach_get('vertices', f)
    e.to_mesh_clear(); return v.reshape(-1, 3), f.reshape(-1, 3)


def smooth(o, n, f=.5):
    bm = bmesh.new(); bm.from_mesh(o.data)
    vs = [v for v in bm.verts if not v.is_boundary]
    for _ in range(n): bmesh.ops.smooth_vert(bm, verts=vs, factor=f, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    bm.to_mesh(o.data); bm.free()


def soften(o, n):
    bm = bmesh.new(); bm.from_mesh(o.data); vs = [v for v in bm.verts if abs(v.co.x) < .3 and v.co.y > .5]; keep = {v.index: v.co.copy() for v in vs}; ns = {v.index: v.normal.copy() for v in vs}
    for _ in range(n): bmesh.ops.smooth_vert(bm, verts=vs, factor=.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    for v in vs: # never thinner than the real body
        d = (keep[v.index] - v.co).dot(ns[v.index])
        if d > 0: v.co += ns[v.index] * d
    for _ in range(3): bmesh.ops.smooth_vert(bm, verts=vs, factor=.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    bm.to_mesh(o.data); bm.free()


def cut(bm, sel, co, no):
    """Cut the picked part by a plane and throw away what lies beyond it."""
    fs = [f for f in bm.faces if sel(f.calc_center_median())]
    geom = list({e for f in fs for e in f.edges} | {v for f in fs for v in f.verts}) + fs
    bmesh.ops.bisect_plane(bm, geom=geom, plane_co=co, plane_no=no, dist=1e-5)
    co, no = Vector(co), Vector(no)
    kill = [f for f in bm.faces if sel(f.calc_center_median()) and (f.calc_center_median() - co).dot(no) > 0]
    bmesh.ops.delete(bm, geom=kill, context='FACES')


def drape(o, body, frames, pin=None, thick=.004, bend=.4, stiff=18, air=1.0, shrink=0.0):
    m = body.modifiers.new('hit', 'COLLISION'); body.collision.thickness_outer = thick; body.collision.thickness_inner = .02; body.collision.cloth_friction = 12
    c = o.modifiers.new('cloth', 'CLOTH'); s = c.settings
    s.quality = 5; s.mass = .12; s.tension_stiffness = stiff; s.compression_stiffness = stiff; s.shear_stiffness = 6; s.bending_stiffness = bend; s.air_damping = air
    s.tension_damping = s.compression_damping = 12; s.shrink_min = shrink
    c.collision_settings.collision_quality = 2; c.collision_settings.distance_min = thick; c.collision_settings.use_self_collision = False
    if pin is not None:
        g = o.vertex_groups.new(name='pin')
        for i, w in enumerate(pin):
            if w > 0: g.add([i], float(w), 'REPLACE')
        s.vertex_group_mass = 'pin'; s.pin_stiffness = 2
    c.point_cache.frame_end = frames
    sc = bpy.context.scene; sc.frame_end = frames
    for f in range(1, frames + 1): sc.frame_set(f)
    v, t = arrays(o)
    return v, t


def make(v, k, h, which):
    fresh(); J = S.bones(v / k, k); nb = S.NB
    body = add('body', v[:nb], S.QUADS[(S.QUADS < nb).all(1)]); soften(body, 60)  # cloth bridges the dips between muscles
    crotch = v[:nb][(abs(v[:nb, 0]) < .004) & (v[:nb, 1] > h * .35) & (v[:nb, 1] < h * .6)][:, 1].min()
    neck = J['neck'][1]; res = {}
    def inflate(o, amt):
        m = o.data; m.update(); n = [x.normal.copy() for x in m.vertices]
        for x, q in zip(m.vertices, n): x.co += q * amt(x.co)
        m.update()
    if which == 'shirt':
        o = add('shirt', v[:nb], S.QUADS[(S.QUADS < nb).all(1)]); bm = bmesh.new(); bm.from_mesh(o.data)
        arm = lambda s: (lambda c: c.x * s > .2 * h / 1.8 and c.y > h * .52)
        for s, n in ((1, 'L'), (-1, 'R')):
            sh, d = J['arm' + n][1], J['arm' + n][2]; cut(bm, arm(s), sh + d * .74, d / np.linalg.norm(d))
        torso = lambda c: True
        cut(bm, torso, (0, crotch + .035 * h, 0), (0, -1, 0)); cut(bm, torso, neck + np.array([0, .0, .0]), (0, .93, .36))
        # drop loose bits (hands and so on)
        parts = {}; bm.verts.ensure_lookup_table(); seen = set()
        for x in bm.verts:
            if x in seen: continue
            st, comp = [x], []
            seen.add(x)
            while st:
                a = st.pop(); comp.append(a)
                for e in a.link_edges:
                    b = e.other_vert(a)
                    if b not in seen: seen.add(b); st.append(b)
            parts[len(parts)] = comp
        big = max(parts.values(), key=len); bmesh.ops.delete(bm, geom=[x for p in parts.values() if p is not big for x in p], context='VERTS')
        bm.to_mesh(o.data); bm.free()
        inflate(o, lambda c: .012); smooth(o, 26)
        ys = lambda c: min(1, max(0, (neck[1] - .06 - c.y) / .12))
        inflate(o, lambda c: .006 + .02 * ys(c)); smooth(o, 6)
        for x in o.data.vertices: # room in the sleeve
            for s, n in ((1, 'L'), (-1, 'R')):
                sh, d = J['arm' + n][1], J['arm' + n][2]; dl = np.linalg.norm(d); u = d / dl; p = np.array(x.co) - sh; t = p @ u
                if t > .02 and x.co.x * s > .2 * h / 1.8:
                    ax = sh + u * t; q = min(1, (t - .02) / .1); x.co = Vector(ax + (np.array(x.co) - ax) * (1 + .13 * q))
        bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.subdivide_edges(bm, edges=bm.edges, cuts=1, use_grid_fill=True, smooth=.6); bm.to_mesh(o.data); bm.free()
        for x in o.data.vertices: # lengthen the tail over the hips
            q = min(1, max(0, (crotch + .2 * h - x.co.y) / (.165 * h))); x.co.y -= .045 * h * q
            x.co.x *= 1 + .035 * q; x.co.z *= 1 + .05 * q
        co = np.array([x.co for x in o.data.vertices]); top = (co - neck) @ np.array([0, .93, .36])
        pin = np.clip((top + .022) / .02, 0, 1)
        v1, f1 = drape(o, body, 70, pin, thick=.005, bend=.25, stiff=14)
        res['shirt'] = (v1, f1); bpy.data.objects.remove(o)
    else:
        o = add('shorts', v[:nb], S.QUADS[(S.QUADS < nb).all(1)]); bm = bmesh.new(); bm.from_mesh(o.data)
        hipy = J['hips'][1][1]; knee = J['shinL'][1][1]
        cut(bm, lambda c: True, (0, hipy + .03 * h, 0), (0, 1, 0)); cut(bm, lambda c: True, (0, knee + .062 * h, 0), (0, -1, 0))
        bmesh.ops.delete(bm, geom=[x for x in bm.verts if abs(x.co.x) > .2 * h and x.co.y > knee], context='VERTS')
        bm.to_mesh(o.data); bm.free()
        inflate(o, lambda c: .010); smooth(o, 22); inflate(o, lambda c: .008); smooth(o, 4)
        for x in o.data.vertices:
            s = 'L' if x.co.x > 0 else 'R'; hp, d = J['leg' + s][1], J['leg' + s][2]; u = d / np.linalg.norm(d); p = np.array(x.co) - hp; t = p @ u
            q = min(1, max(0, (crotch + .02 - x.co.y) / .22)); ax = hp + u * t; c = ax + (np.array(x.co) - ax) * (1 + .3 * q)
            if (s == 'L') != (c[0] > 0): c[0] = 0.002 if s == 'L' else -.002
            x.co = Vector(c)
        bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.subdivide_edges(bm, edges=bm.edges, cuts=1, use_grid_fill=True, smooth=.6); bm.to_mesh(o.data); bm.free()
        co = np.array([x.co for x in o.data.vertices]); pin = np.clip((co[:, 1] - (hipy - .005 * h)) / .02, 0, 1)
        v1, f1 = drape(o, body, 50, pin, thick=.004, bend=.5, stiff=14)
        res['shorts'] = (v1, f1); bpy.data.objects.remove(o)
    return res


if __name__ == '__main__':
    v, k = S.body(S.ADULT, 1.8)
    for n, (a, b) in make(v, k, 1.8, sys.argv[1]).items():
        np.savez(f'{OUT}/{n}.npz', v=a, f=b); print(n, a.shape, b.shape, a.min(0), a.max(0))
