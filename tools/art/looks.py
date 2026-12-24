"""Turns measurements (measure.py) and what a person saw in the photo (by-hand.json) into data/faces/<league>.json.
  python3 looks.py measured.json
Each player is one line: { style, hair, skin, beard, ..., face }. Delete a line and that player gets a made-up look again."""
import json, sys, re
from pathlib import Path
import numpy as np
REPO = Path(__file__).resolve().parents[2]; HERE = Path(__file__).parent
ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'  # one letter per slider: A = -1.4 to _ = +1.4; the game reads the same
NAMES = json.loads((lambda b: b[4:4 + int.from_bytes(b[:4], 'little')])((REPO / 'assets/faces.bin').read_bytes()))['names']
SKINS = ['#e6ae98', '#d99f86', '#c98f72', '#b57f61', '#946b54', '#745343', '#62483c', '#4d382f']  # as it should look on the pitch, lightest to darkest
rgb = lambda h: np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)], float); hexa = lambda c: '#' + ''.join(f'{int(round(min(255, max(0, v)))):02x}' for v in c)
def tone(t): t = min(8, max(1, t)) - 1; i = min(6, int(t)); return rgb(SKINS[i]) * (1 - t + i) + rgb(SKINS[i + 1]) * (t - i)
# by-eye.json: one code per player, read off his photo: hair style, skin tone 1 to 8, hair colour, beard 0 to 7, and h for a black headband or H for a white one
STYLE = dict(b='bald', z='buzz', c='crop', f='fade', u='curls', a='afro', s='short', q='quiff', p='spiky', w='wavy', r='fringe', l='swept', t='tied', m='messy', g='ringlets', n='braids', d='locs', j='dreads', o='flow')
COLOUR = dict(k='#16110f', d='#2b1d16', b='#4a3222', l='#7a5838', y='#b8935c', g='#8a4a26', s='#c9c2b4')
BEARD = [[0, 0, 0, 0], [.18, .2, .12, 0], [.4, .45, .38, 0], [.45, .75, .05, 0], [.7, .8, .08, 1.5], [.65, .75, .62, 1.5], [.85, 1, .9, 4.5], [.75, .08, .04, 0]]


def eye(c, r, fit):
    t = int(c[1]); hair = rgb(COLOUR[c[2]]); m = r and r['hair']
    if m and c[2] not in 'k': m = np.array(m, float) * .8; hair = hair * .6 + m * .4 if np.abs(m - hair).max() < 70 else hair
    if r and r['skinL']: t = t * .8 + float(np.clip(np.polyval(fit, r['skinL']), t - 1.5, t + 1.5)) * .2
    o = {'style': STYLE[c[0]], 'hair': hexa(hair), 'tone': t, 'beard': BEARD[int(c[3])]}
    if c[2] in 'sy' and t > 4: o['brow'] = '#1a120e'
    if c[2] == 's' and t > 4: o['beardHair'] = '#1a120e'
    if c[4:]: o['band'] = {'h': '#17181c', 'H': '#ece3cf'}[c[4:]]
    return o


STRONGER = 1.35  # the fit is careful and lands short; likeness lives in what sets a face apart


LEAN = {'cheekFull': -.45, 'cheekInner': -.3, 'cheekBones': .35, 'jawBones': .3, 'fat': -.2, 'age': .3, 'neckWide': .5}  # what landmarks can't see: these are athletes


def code(shape, turn, trend):
    out = ''  # a turned head measures wider than it is: take off what turning adds to everyone
    sure = 1 - np.clip((abs(turn) - .25) * 1.1, 0, .5)  # and is measured less well
    for n in NAMES: a, b = trend[n]; v = (shape.get(n, 0) - a - b * abs(turn)) * STRONGER * sure + a * .4 + LEAN.get(n, 0); out += ABC[int(round(np.clip(v, -1.4, 1.4) / 1.4 * 31.5 + 31.5))]
    return out


def beard(m):
    """[moustache, chin, cheeks, length in mm] from how much darker each part is than the cheekbones."""
    b, L = m['beard'], m['skinL'] or 55; room = max(.25, (L - 14) / L); v = lambda *k: np.median([b[q] for q in k if b[q] is not None] or [0])
    f = lambda d, lo: float(np.clip((d / room - lo) / .55, 0, 1)); mo, ch, ja = f(v('lip'), .2), f(v('chin', 'under', 'soul'), .2), f(min(v('jawL', 'cornerL', 'cheekL'), v('jawR', 'cornerR', 'cheekR')), .16); q = max(ch, ja); return [round(x, 2) if x > .08 else 0 for x in (mo, ch, ja)] + [round(max(0, (q - .55) * 7), 1)]


def main():
    M = json.loads(Path(sys.argv[1]).read_text()); hand = json.loads((HERE / 'by-hand.json').read_text()); seen = json.loads((HERE / 'by-eye.json').read_text()); old = json.loads((REPO / 'data/looks.json').read_text())['players']; ok = [r for t in M.values() for r in t.values() if r]
    yaw = [abs(r['turn'][1]) for r in ok]; trend = {n: np.polyfit(yaw, [r['shape'].get(n, 0) for r in ok], 1)[::-1] for n in NAMES}
    # how light a cheek looks in photos of players whose tone a person judged
    def judged(t, n): h = hand.get(f'{t}/{n}') or hand.get(n) or {}; c = seen.get(t, {}).get(n); return h.get('tone') or (c and int(c[1]))
    X, Y = zip(*[(r['skinL'], judged(t, n)) for t, v in M.items() for n, r in v.items() if r and r['skinL'] and judged(t, n)]); fit = np.polyfit(X, Y, 1); print('tone from lightness', fit, 'off by', np.abs(np.polyval(fit, X) - Y).mean().round(2))
    for f in sorted((REPO / 'data/leagues').glob('*.json')):
        lines = []
        for t in json.loads(f.read_text())['teams']:
            rows = []
            for p in t['squad']:
                n = p['name']; r = (M.get(t['id']) or {}).get(n); h = hand.get(f"{t['id']}/{n}") or hand.get(n); c = seen.get(t['id'], {}).get(n)
                if c and not h: h = eye(c, r, fit)
                if not r and not h: continue
                o = {}
                if h: o.update({k: v for k, v in h.items() if k != 'tone'}); o['skin'] = hexa(tone(h['tone'])) if 'tone' in h else None
                if r:
                    if not o.get('skin'): o['skin'] = hexa(tone(np.polyval(fit, r['skinL'])))
                    o.setdefault('beard', beard(r)); o['face'] = code(r['shape'], r['turn'][1], trend) if r['miss'] < 4 else None
                    o['arch'] = [q[0] for q in r['browAt']]
                    if r['brow']['area']: o['brows'] = [round(float(np.clip(r['brow']['area'] / .032, .6, 1.6)), 2), round(float(np.clip((r['brow']['dark'] or .4) / .45, .5, 1.3)), 2)]
                    blue = [i[2] > i[0] * .95 for i in r['iris'] if i]; o.setdefault('eyes', '#5b7f95' if blue and all(blue) and r['skinL'] > 60 else '#3b2415')
                    if 'style' not in o and n in old: o['style'], o['hair'] = old[n][2], old[n][1]
                if 'style' not in o: continue  # nobody has looked at the hair yet
                rows.append(f'  {json.dumps(n, ensure_ascii=False)}: ' + json.dumps({k: v for k, v in o.items() if v is not None}, ensure_ascii=False, separators=(',', ':')))
            if rows: lines.append(f' "{t["id"]}": {{\n' + ',\n'.join(rows) + '\n }')
        (REPO / 'data/faces').mkdir(exist_ok=True); (REPO / f'data/faces/{f.stem}.json').write_text('{\n' + ',\n'.join(lines) + '\n}\n'); print(f.stem, sum(x.count('\n') - 1 for x in lines), 'players', (REPO / f'data/faces/{f.stem}.json').stat().st_size // 1024, 'KB')


if __name__ == '__main__': main()
