"""Reads the CC0 MakeHuman data in the npm package `ara3d-data` and shapes bodies from it."""
import gzip, json, os
import numpy as np

ROOT = os.environ.get('MH_ASSETS', os.path.expanduser('~/dl/ara3d-data/package/assets'))
_T = {'Float32Array': np.float32, 'Uint32Array': np.uint32, 'Uint16Array': np.uint16, 'Int16Array': np.int16, 'Uint8Array': np.uint8}


def pack(path):
    b = gzip.open(os.path.join(ROOT, path)).read()
    n = int.from_bytes(b[4:8], 'little')
    head, body = json.loads(b[8:8 + n]), b[8 + n:]
    return head['meta'], {a['name']: np.frombuffer(body, _T[a['type']], a['length'], a['offset']) for a in head['arrays']}


_targets = {}


def target(name):
    """name like 'head/head-round' -> (vertex indices, deltas in decimetres)."""
    if name not in _targets:
        f = json.load(open(os.path.join(ROOT, 'web/index.json')))['targets'][name]
        meta, a = pack(f if f.startswith('web/') else 'web/targets/' + os.path.basename(f))
        for k, (s, n, scale) in meta['targets'].items():
            d = [np.cumsum((a[c + 'lo'][s:s + n].astype(np.int64) | a[c + 'hi'][s:s + n].astype(np.int64) << 8)).astype(np.int64) for c in 'xyz']
            d = [((v & 65535) ^ 32768) - 32768 for v in d]
            _targets[k] = (np.cumsum(a['idx'][s:s + n].astype(int)), np.stack(d, 1) * scale)
    return _targets[name]


def morph(v, weights):
    v = v.copy()
    for k, w in weights.items():
        i, d = target(k)
        v[i] += d * w
    return v
