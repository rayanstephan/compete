"""Reads a motion capture file (BVH) as world rotations and joint positions."""
import re
import numpy as np


def euler(order, deg):
    a = np.radians(deg); m = None
    for k, ax in enumerate(order):
        c, s = np.cos(a[:, k]), np.sin(a[:, k]); r = np.zeros((len(a), 3, 3)); i, j = {'X': (1, 2), 'Y': (2, 0), 'Z': (0, 1)}[ax]; o = 'XYZ'.index(ax)
        r[:, o, o] = 1; r[:, i, i] = c; r[:, j, j] = c; r[:, i, j] = -s; r[:, j, i] = s; m = r if m is None else m @ r
    return m


def load(path, step=4):
    """step: keep every n-th frame (the files run at 120 a second). Returns names, offsets, world rotations, positions."""
    t = open(path).read(); head, body = t.split('MOTION'); names, off, par, chan, stack, last = [], [], [], [], [], None; end = False
    for l in head.splitlines():
        w = l.split()
        if not w: continue
        if w[0] in ('ROOT', 'JOINT'): names.append(w[1]); par.append(stack[-1] if stack else -1); chan.append([]); off.append(None); last = len(names) - 1
        elif w[0] == 'End': end = True
        elif w[0] == '{': stack.append(None if end else last)
        elif w[0] == '}': end = end and stack[-1] is not None; stack.pop()
        elif w[0] == 'OFFSET' and stack[-1] is not None: off[stack[-1]] = [float(x) for x in w[1:]]
        elif w[0] == 'CHANNELS': chan[stack[-1]] = w[2:]
    rows = body.strip().splitlines(); dt = float(rows[1].split(':')[1]); step = max(1, round(step * (1 / 120) / dt)); D = np.array([r.split() for r in rows[2::step]], float); off = np.array(off); k = 0; R = []; P = []
    for i, c in enumerate(chan):
        d = D[:, k:k + len(c)]; k += len(c); pos = [j for j, x in enumerate(c) if 'position' in x]; rot = [j for j, x in enumerate(c) if 'rotation' in x]; r = euler([c[j][0] for j in rot], d[:, rot])
        if par[i] < 0: R.append(r); P.append(d[:, pos])
        else: R.append(R[par[i]] @ r); P.append(P[par[i]] + R[par[i]] @ off[i])
    return names, off, np.stack(R, 1), np.stack(P, 1), dt * step
