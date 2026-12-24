"""Makes the two goal sounds: data/sounds/boom.mp3 (the explosion, made in code) and eruption.mp3 (many crowds at once).
Usage: boom.py <folder with the recordings named in data/sounds/CREDITS.md>. Needs numpy, scipy and ffmpeg."""
import subprocess, sys
from pathlib import Path
import numpy as np
from scipy.signal import butter, fftconvolve, sosfilt

OUT = Path(__file__).resolve().parents[2] / 'data/sounds'; SR = 44100; rng = np.random.default_rng(11)

def band(x, lo, hi, order=2): return sosfilt(butter(order, [lo, hi], 'band', fs=SR, output='sos'), x, axis=0)
def low(x, f, order=2): return sosfilt(butter(order, f, 'low', fs=SR, output='sos'), x, axis=0)
def load(f): return np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', str(f), '-f', 'f32le', '-ac', '2', '-ar', str(SR), '-'], capture_output=True, check=True).stdout, np.float32).reshape(-1, 2).astype(np.float64)
def save(name, x, kbps): subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-', '-map_metadata', '-1', '-c:a', 'libmp3lame', '-b:a', f'{kbps}k', str(OUT / f'{name}.mp3')], input=x.astype(np.float32).tobytes(), check=True); print(name, round(len(x) / SR, 2), 's')
def fade(x, a, b): x = x.copy(); i, j = int(a * SR), int(b * SR); x[:i] *= np.linspace(0, 1, i)[:, None]; x[-j:] *= np.linspace(1, 0, j)[:, None] ** 2; return x
def bowl(x, wet, t):
    """The echo of a big stand, different in each ear."""
    n = int(t * 1.4 * SR); out = []
    for c in (0, 1): h = low(rng.normal(size=n) * np.exp(-6.9 * np.arange(n) / SR / t), 2600); h[:int(.03 * SR)] = 0; h /= np.sqrt((h ** 2).sum()); out.append(np.pad(x[:, c], (0, n - 1)) + wet * fftconvolve(x[:, c], h))
    return np.stack(out, 1)

def boom():
    n = int(2.2 * SR); t = np.arange(n) / SR; noise = lambda: rng.normal(size=(n, 2)); env = lambda d: np.exp(-t / d)[:, None]
    crack = band(noise(), 900, 9000) * env(.028) * .5
    thump = np.sin(2 * np.pi * (38 * t + 9.5 * (1 - np.exp(-t / .075))))[:, None] * env(.34) * 1.5
    body = np.tanh(band(noise(), 60, 420) * env(.22) * 9) * .75 # small speakers cannot play the thump, so the weight is here too
    roll = band(noise(), 45, 240) * (np.exp(-t / .75) * (1 - np.exp(-t / .12)) * (1 + .35 * np.interp(t, np.arange(0, 2.4, .08), rng.normal(size=30))))[:, None] * 2.2
    bits = np.zeros((n, 2)) # sparks falling
    for _ in range(170): s = int((.12 + rng.gamma(2, .28)) * SR); k = int(rng.uniform(.002, .012) * SR); p = rng.random(); m = min(k, max(0, n - s)); bits[s:s + m] += (rng.normal(size=k) * np.exp(-np.arange(k) / k * 4))[:m, None] * [1 - p, p] * rng.uniform(.05, .3)
    x = bowl(np.tanh(crack + thump + body) + roll * .6 + band(bits, 1800, 11000), .5, 1.6)[:int(3.4 * SR)]; x = fade(x, .001, 1.6); save('boom', x / np.abs(x).max() * .92, 96)

def eruption(src):
    """Four real goal roars, each used twice at slightly different speeds and places, so that a stand becomes a full stadium."""
    n = int(9.5 * SR); y = np.zeros((n, 2)); real = lambda k: load(src / f'{k}-hq.mp3')
    def start(x, near): # when the roar really begins, close to a time in seconds
        a = int(max(0, near - .6) * SR); e = np.sqrt(np.convolve((x[a:a + int(1.6 * SR)] ** 2).sum(1), np.ones(900) / 900, 'same')); return a + int(np.argmax(e > .6 * e.max()))
    for k, near, gain in ((528799, 3.6, 1.1), (237679, .7, 1), (196461, 4.2, .6), (654085, .95, .7)):
        x = real(k); x = x[max(0, start(x, near) - int(.1 * SR)):]
        for r, flip, late in ((1, False, 0), (rng.uniform(.9, .94), True, .05), (rng.uniform(1.05, 1.09), False, .11)):
            z = np.stack([np.interp(np.arange(0, len(x) - 1, r), np.arange(len(x)), x[:, c]) for c in ((1, 0) if flip else (0, 1))], 1)[:n - int(late * SR)]; s = int(late * SR); y[s:s + len(z)] += fade(z / np.sqrt((z[:4 * SR] ** 2).mean()), .05, min(4, len(z) / SR / 2)) * gain
    y = band(y, 90, 10000); t = np.arange(n) / SR; e = np.sqrt(fftconvolve((y ** 2).mean(1), np.ones(SR) / SR, 'same').clip(1e-9)); y = y / (e ** .6)[:, None] * np.interp(t, [0, .35, 4, 9.5], [.6, 1, .85, .25])[:, None] # holds the roar up, then lets it settle
    y = fade(bowl(y, .35, 1.8)[:n], .03, 4); e = np.sqrt((y[SR:3 * SR] ** 2).mean()); save('eruption', np.tanh(y / e * .3) * .95, 80)

if __name__ == '__main__': boom(); eruption(Path(sys.argv[1]))
