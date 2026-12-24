"""Records the commentary into data/voice/british. See README.md here. Usage: record.py [lines] [team-id ...]   (nothing = everything)"""
import json, os, subprocess, sys
from concurrent.futures import ProcessPoolExecutor
from multiprocessing import get_context
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).parent))
import voice as V

ROOT = Path(__file__).resolve().parents[2]; OUT = ROOT / 'data/voice/british'
GAP = int(.2 * V.SR)

class Reel:  # many clips in one sound file, with the place of each
    def __init__(self): self.parts, self.n = [np.zeros(GAP, np.float32)], GAP
    def add(self, x):
        at = [round(self.n / V.SR, 3), round(len(x) / V.SR, 3)]; self.parts += [x, np.zeros(GAP, np.float32)]; self.n += len(x) + GAP; return at
    def save(self, name, info):
        f = OUT / f'{name}.mp3'; f.parent.mkdir(parents=True, exist_ok=True)
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(V.SR), '-ac', '1', '-i', '-', '-map_metadata', '-1', '-c:a', 'libmp3lame', '-b:a', '32k', str(f)], input=np.concatenate(self.parts).tobytes(), check=True)
        f.with_suffix('.json').write_text(json.dumps(info, ensure_ascii=False, separators=(',', ':')) + '\n')

def line_clips():
    for kind, k in V.SCRIPT['lines'].items():
        for i, text in enumerate(k['say']):
            more = {'hold': [1.1, .7, 1.5, .5][i % 4], 'semis': [7, 6, 7.5, 6][i % 4]} if k['style'] == 'goal' else {}
            yield kind, text, (V.sentence(text), k['style'], more)
def team_clips(t):
    s = V.team_sound(t)
    for k, v in V.SCRIPT['team'].items(): yield k, v['say'].replace('{t}', t['name']), (V.sentence('X' + v['say'][3:]).replace(V.sentence('X'), s, 1), v['style'], {})
def name_clips(p, league):
    q = V.player_sound(p, league); return (q + '.', 'mid', {}), (q + '!', 'up', {})
def make(c): V.record(c[0], c[1], **c[2])

def lines():
    r, out = Reel(), {}
    for kind, text, c in line_clips(): out.setdefault(kind, []).append([*r.add(V.record(c[0], c[1], **c[2])), text])
    r.save('lines', out); return f'lines {r.n / V.SR:.0f}s'

def team(t, league):
    r = Reel(); say = {k: [*r.add(V.record(c[0], c[1], **c[2])), text] for k, text, c in team_clips(t)}
    names = {f"{p['n']}-{p['name']}": [x for c in name_clips(p, league) for x in r.add(V.record(c[0], c[1], **c[2]))] for p in t['squad']}
    r.save(f"teams/{t['id']}", {'team': say, 'names': names}); return f"{t['id']} {r.n / V.SR:.0f}s"

if __name__ == '__main__':
    want = sys.argv[1:]; teams = []
    for f in sorted((ROOT / 'data/leagues').glob('*.json')):
        l = json.loads(f.read_text()); teams += [(t, l['id']) for t in l['teams'] if not want or t['id'] in want]
    clips = [c for _, _, c in line_clips()] if not want or 'lines' in want else []
    for t, l in teams: clips += [c for _, _, c in team_clips(t)] + [c for p in t['squad'] for c in name_clips(p, l)]
    clips = list({repr(c): c for c in clips}.values()); print(len(clips), 'clips', flush=True)
    with ProcessPoolExecutor(int(os.environ.get('VOICE_JOBS', 4)), get_context('spawn')) as ex:  # a fresh process each, since the voice model cannot be shared
        for i, _ in enumerate(ex.map(make, clips, chunksize=8)):
            if i % 200 == 0: print(i, flush=True)
    if not want or 'lines' in want: print(lines(), flush=True)
    for t in teams: print(team(*t), flush=True)
