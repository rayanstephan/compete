"""Saves the commentator's lines as several small sound files, lines-1.mp3 and so on, with lines.json saying where each line is.
The takes of a kind are spread over the files, so that one file that fails to load does not silence that kind."""
import json, subprocess
from pathlib import Path
import numpy as np
PARTS = 8

def save_lines(folder, clips, sr, kbps):  # clips: (kind, text, sound) in the order of the script; returns the seconds saved
    gap = np.zeros(int(.2 * sr), np.float32); reels = [[gap] for _ in range(PARTS)]; size = [len(gap)] * PARTS; held = [{} for _ in range(PARTS)]; out = {}
    for kind, text, x in clips:
        i = min(range(PARTS), key=lambda i: (held[i].get(kind, 0), size[i])); held[i][kind] = held[i].get(kind, 0) + 1
        out.setdefault(kind, []).append([round(size[i] / sr, 3), round(len(x) / sr, 3), text, i + 1]); reels[i] += [x, gap]; size[i] += len(x) + len(gap)
    for i, r in enumerate(reels):
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(sr), '-ac', '1', '-i', '-', '-map_metadata', '-1', '-c:a', 'libmp3lame', '-b:a', f'{kbps}k', str(Path(folder) / f'lines-{i + 1}.mp3')], input=np.concatenate(r).astype(np.float32).tobytes(), check=True)
    (Path(folder) / 'lines.json').write_text(json.dumps(out, ensure_ascii=False, separators=(',', ':')) + '\n'); return sum(size) / sr
