"""Records the commentary into data/voice/northern. See README.md here. Usage: record.py [lines] [team-id ...]   (nothing = everything)"""
import json, os, subprocess, sys
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).parent))
import voice as V
sys.path.append(str(Path(__file__).parents[1]))
from parts import save_lines

ROOT = Path(__file__).resolve().parents[3]; OUT = ROOT / 'data/voice/northern'
GAP = int(.2 * V.SR)

class Reel:  # many clips in one sound file, with the place of each
    def __init__(self): self.parts, self.n = [np.zeros(GAP, np.float32)], GAP
    def add(self, x):
        at = [round(self.n / V.SR, 3), round(len(x) / V.SR, 3)]; self.parts += [x, np.zeros(GAP, np.float32)]; self.n += len(x) + GAP; return at
    def save(self, name, info):
        f = OUT / f'{name}.mp3'; f.parent.mkdir(parents=True, exist_ok=True)
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(V.SR), '-ac', '1', '-i', '-', '-map_metadata', '-1', '-c:a', 'libmp3lame', '-b:a', '48k', str(f)], input=np.concatenate(self.parts).tobytes(), check=True)
        f.with_suffix('.json').write_text(json.dumps(info, ensure_ascii=False, separators=(',', ':')) + '\n')

def clip(text, sounds, kind, spoken=None, **more): return dict(text=text, sounds=sounds, kind=kind, spoken=spoken or text, **more)
def line_clips():
    for kind, k in V.SCRIPT['lines'].items():
        for text in k['say']: yield kind, text, clip(text, V.sentence(text), 'line', V.SCRIPT['shout'].get(text, text.replace('ComPete', 'Compete')), lively=k['style'] in ('up', 'goal'))
def team_clips(t):
    s, said = V.team_sound(t), V.team_said(t)
    for k, v in V.SCRIPT['team'].items():
        fill = lambda name: v['say'].replace('{t}', name)
        yield k, fill(t['name']), clip(f"{t['id']} {k}", V.sentence('X' + v['say'][3:]).replace(V.sentence('X'), s, 1), 'name' if k == 'name' else 'team', fill(said), other=fill(V.plain(s)))
def name_clips(p, league):
    s = V.player_sound(p, league); said = (V.NAMES['spoken'].get(p['name']) or V.said(p)).rstrip('.'); return [clip(f'{said}{end} {s}', s, 'name', said + end, other=V.plain(s) + end) for end in '.!']

def cut(c): return V.saved(c['text'])['x']
def lines(): return f'lines {save_lines(OUT, ((kind, text, cut(c)) for kind, text, c in line_clips()), V.SR, 48):.0f}s'

def team(t, league):
    r = Reel(); say = {k: [*r.add(cut(c)), text] for k, text, c in team_clips(t)}
    names = {f"{p['n']}-{p['name']}": [x for c in name_clips(p, league) for x in r.add(cut(c))] for p in t['squad']}
    r.save(f"teams/{t['id']}", {'team': say, 'names': names}); return f"{t['id']} {r.n / V.SR:.0f}s"

FIRST = ['al-nassr', 'real-madrid', 'barcelona', 'manchester-city', 'arsenal', 'manchester-united', 'paris-saint-germain', 'liverpool', 'inter-miami']  # the clubs played most
if __name__ == '__main__':
    want = sys.argv[1:]; teams = []
    for f in sorted((ROOT / 'data/leagues').glob('*.json')):
        l = json.loads(f.read_text()); teams += [(t, l['id']) for t in l['teams'] if not want or t['id'] in want]
    teams.sort(key=lambda t: FIRST.index(t[0]['id']) if t[0]['id'] in FIRST else len(FIRST))
    clips = [c for _, _, c in line_clips()] if not want or 'lines' in want else []
    for t, l in teams: clips += [c for _, _, c in team_clips(t)] + [c for p in t['squad'] for c in name_clips(p, l)]
    V.record(clips)
    doubt = [(c['text'], s['heard'], round(s['wrong'], 2)) for c in clips if (s := V.saved(c['text']))['wrong'] > V.GOOD[c['kind']]]
    print(len(doubt), 'of', len(clips), 'clips still sound doubtful:', *doubt[:60], sep='\n')
    if not want or 'lines' in want: print(lines(), flush=True)
    for t in teams: print(team(*t), flush=True)
