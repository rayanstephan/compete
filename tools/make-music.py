"""Writes the menu music, "Seven Up Front", an original piece for ComPete, to audio/menu.mp3.
Every sound is made here from sine waves, saws and noise: no samples, no recordings.
  python3 tools/make-music.py      (needs numpy, scipy and ffmpeg)
32 bars at 120 beats a minute. Notes that ring past the end wrap round to the start, so it loops cleanly;
the file has PAD seconds of extra music at each end, and src/audio/music.js loops between them."""
import subprocess, sys
from pathlib import Path
import numpy as np
from scipy.signal import butter, sosfilt, fftconvolve

SR, BPM, BARS, PAD = 44100, 120, 32, 0.25
BEAT = 60 / BPM; N = int(BARS * 4 * BEAT * SR); rng = np.random.default_rng(7)
hz = lambda m: 440 * 2 ** ((m - 69) / 12)
T = lambda s: np.arange(int(s * SR)) / SR
def filt(x, f, kind='low', order=2): return sosfilt(butter(order, np.array(f) / (SR / 2), kind, output='sos'), x)
def saw(f, t, ph=0.0):
    out = np.zeros_like(t)
    for k in range(1, min(28, int(15000 / np.max(f))) + 1): out += np.sin(2 * np.pi * k * (np.cumsum(np.broadcast_to(f, t.shape)) / SR + ph)) / k
    return out * 0.6
def env(t, a, d, s, r, hold):
    e = np.where(t < a, t / a, np.where(t < a + d, 1 - (1 - s) * (t - a) / d, s))
    return e * np.clip((hold + r - t) / r, 0, 1)

class Bus:
    def __init__(self): self.x = np.zeros((2, N))
    def add(self, sig, beat, gain=1.0, pan=0.0):
        i = np.arange(len(sig)) + int(round(beat * BEAT * SR)); i %= N
        a = (pan + 1) * np.pi / 4
        np.add.at(self.x[0], i, sig * gain * np.cos(a)); np.add.at(self.x[1], i, sig * gain * np.sin(a))

# --- drums
def kick(): t = T(.34); return np.sin(2 * np.pi * (48 * t + 95 * (1 - np.exp(-t * 32)) / 32)) * np.exp(-t * 9) + filt(rng.normal(size=len(t)), 3500) * np.exp(-t * 320) * .25
def clap():
    t = T(.3); n = filt(rng.normal(size=len(t)), [900, 5200], 'band'); e = np.exp(-t * 17) * .55
    for d in (0, .011, .021, .031): e += np.where(t >= d, np.exp(-(t - d) * 190), 0)
    return n * e
def stomp(): t = T(.4); return np.sin(2 * np.pi * (62 * t + 40 * (1 - np.exp(-t * 22)) / 22)) * np.exp(-t * 8) + filt(rng.normal(size=len(t)), 500) * np.exp(-t * 28) * 1.4
def surdo(f): t = T(.6); return np.sin(2 * np.pi * (f * t + 16 * (1 - np.exp(-t * 20)) / 20)) * np.exp(-t * 6)
def shaker(l): t = T(l); return filt(rng.normal(size=len(t)), 6200, 'high') * np.minimum(1, t / .012) * np.exp(-t * 38)
def tamb(): t = T(.09); return (np.sin(2 * np.pi * 1180 * t) * .5 + filt(rng.normal(size=len(t)), [1500, 6000], 'band')) * np.exp(-t * 65)
def bell(f): t = T(.35); return (np.sin(2 * np.pi * f * t) + .5 * np.sin(2 * np.pi * f * 2.42 * t) + .25 * np.sin(2 * np.pi * f * 3.9 * t)) * np.exp(-t * 15)
def rise(beats): t = T(beats * BEAT); return filt(rng.normal(size=len(t)), 2500, 'high') * (t / t[-1]) ** 2.5
def crash(): t = T(2.4); return filt(rng.normal(size=len(t)), 4000, 'high') * np.exp(-t * 2.4)

# --- notes
def bass(m, l): t = T(l + .06); f = hz(m); x = saw(f, t) + .8 * np.sin(2 * np.pi * f * t); return filt(x, 620) * env(t, .006, .12, .7, .05, l)
def stab(ms, l):
    t = T(l + .25); x = sum(saw(hz(m) * 2 ** (d / 1200), t, rng.random()) for m in ms for d in (-13, 0, 11))
    lo, hi = filt(x, 900), filt(x, 5200); s = np.exp(-t * 9); return (hi * s + lo * (1 - s)) * env(t, .005, .15, .55, .22, l)
def brass(m, l):
    t = T(l + .12); f = hz(m) * (1 + .004 * np.sin(2 * np.pi * 5.4 * t) * np.clip((t - .18) / .2, 0, 1)) * (1 - .02 * np.exp(-t * 45))
    x = saw(f, t) + .7 * saw(f * 1.004, t, .3) + .7 * saw(f * .996, t, .6); s = np.clip(t / .05, 0, 1) * (.55 + .45 * np.exp(-t * 5))
    return (filt(x, 1500) * (1 - s) + filt(x, 4600) * s) * env(t, .018, .14, .78, .1, l)
def chant(m, l): # a terrace full of voices singing "oh"
    t = T(l + .3); x = np.zeros_like(t)
    for _ in range(14):
        late = rng.uniform(0, .035); f = hz(m + rng.choice([0, 0, 0, -12, 12], p=[.3, .2, .2, .22, .08])) * 2 ** (rng.normal(0, 13) / 1200)
        x += saw(f * (1 + .006 * np.sin(2 * np.pi * rng.uniform(4.4, 6) * t + rng.random() * 6)), t, rng.random()) * env(np.maximum(t - late, 0), .07, .1, .85, .25, l)
    return filt(x, [380, 640], 'band', 1) * 1.5 + filt(x, [780, 1050], 'band', 1) * .8 + filt(x, [2300, 2900], 'band', 1) * .22

drums, low, music, wet = Bus(), Bus(), Bus(), Bus()
K, C, ST, SA, SB = kick(), clap(), stomp(), surdo(66), surdo(88)
CH = [(38, [62, 65, 69]), (34, [62, 65, 70]), (41, [60, 65, 69]), (36, [60, 64, 67])]  # Dm, Bb, F, C
LEAD = [[(0, .7, 74), (.75, .7, 77), (1.5, .9, 81), (2.5, .45, 79), (3, .9, 77)], [(0, .7, 77), (.75, .7, 74), (1.5, .9, 70), (2.5, .45, 72), (3, .9, 74)],
        [(0, .7, 72), (.75, .7, 77), (1.5, .9, 81), (2.5, .45, 84), (3, .9, 81)], [(0, .7, 79), (.75, .7, 76), (1.5, .9, 72), (2.5, .45, 74), (3, .9, 76)]]
OH = [[(0, .9, 69), (1, .4, 69), (1.5, .9, 72), (2.5, 1.3, 69)], [(0, .9, 65), (1, .4, 65), (1.5, .9, 70), (2.5, 1.3, 69)],
      [(0, .9, 69), (1, .4, 69), (1.5, .9, 72), (2.5, 1.3, 69)], [(0, .9, 67), (1, .4, 67), (1.5, .9, 64), (2.5, 1.3, 67)]]
for bar in range(BARS):
    b, sec, (root, ch) = bar * 4, bar // 8, CH[bar % 4]
    fill = bar % 8 == 7
    # Section 0: terrace stomp-stomp-clap. 1: brass tune. 2: samba break with the chant. 3: everything.
    if sec in (0, 2):
        for h in (0, 2): drums.add(ST, b + h, .75); drums.add(ST, b + h + .5, .7); drums.add(C, b + h + 1, .55); wet.add(C, b + h + 1, .3)
    if sec in (1, 3):
        for q in range(4): drums.add(K, b + q, .95)
        for q in (1, 3): drums.add(C, b + q, .5); wet.add(C, b + q, .16)
    if sec:
        for q, d, g in ((1, SA, .5), (3, SA, .62), (0, SB, .3), (2.75, SB, .32)): drums.add(d, b + q, g)
    for i in range(16):
        if sec or bar >= 4: drums.add(shaker(.09), b + i / 4 + (.012 if i % 2 else 0), .16 if i % 4 == 2 else .09, .35)
        if sec >= 2 and i in (0, 2, 3, 5, 7, 8, 10, 11, 13, 15): drums.add(tamb(), b + i / 4, .13 if i % 4 else .18, -.45)
    if sec >= 2:
        for q, f in ((0, 930), (.75, 930), (1.5, 1240), (2, 1240), (2.75, 930), (3.5, 1240)): drums.add(bell(f), b + q, .09, .55); wet.add(bell(f), b + q, .03)
    if fill:
        for i in range(8): drums.add(tamb() if i % 2 else C, b + 2 + i / 4, .22 + i * .03, (i % 3 - 1) * .4)
        wet.add(rise(4), b, .1)
    if bar % 8 == 0: drums.add(crash(), b, .14, .2); wet.add(crash(), b, .06)
    for q, l, o in ((0, .4, 0), (.75, .2, 0), (1.5, .4, 0), (2.25, .2, 12), (2.5, .4, 0), (3.25, .2, 7), (3.5, .35, 0)):
        if sec or bar >= 4: low.add(bass(root + o, l * BEAT), b + q, .34)
    for q, l in ((0, .3), (1.5, .3), (2.5, .5)) if sec != 2 else ((.5, .15), (1.5, .15), (2.5, .15), (3.5, .15)):
        s = stab(ch, l * BEAT); music.add(s, b + q, .13, -.2); wet.add(s, b + q, .05)
    if sec in (1, 3):
        for q, l, m in LEAD[bar % 4]:
            s = brass(m, l * BEAT); music.add(s, b + q, .34, .12); wet.add(s, b + q, .13)
            if sec == 3: music.add(brass(m - 12, l * BEAT), b + q, .17, -.35)
    if sec in (2, 3) or (sec == 0 and bar >= 4):
        for q, l, m in OH[bar % 4]: s = chant(m, l * BEAT); g = .12 if sec != 3 else .08; music.add(s, b + q, g, -.1); wet.add(s, b + q, g * .8)

# The kick ducks the tune a little, which is what makes it pump.
duck = np.ones(N); d = T(.28); shape = 1 - .42 * np.exp(-d * 13)
for bar in range(BARS):
    if bar // 8 in (1, 3):
        for q in range(4): i = int((bar * 4 + q) * BEAT * SR); duck[i:i + len(d)] = shape
t = T(1.9); ir = np.stack([filt(rng.normal(size=len(t)), [300, 6500], 'band') * np.exp(-t * 3.4) for _ in range(2)]); ir /= np.sqrt((ir ** 2).sum(1, keepdims=True))
def reverb(x):
    y = fftconvolve(x, ir, axes=1); y[:, :y.shape[1] - N] += y[:, N:]; return y[:, :N]
mix = drums.x + (low.x + music.x) * duck + reverb(wet.x) * 1.4
mix = np.concatenate([mix[:, -SR:], mix], 1); mix = sosfilt(butter(2, 32 / (SR / 2), 'high', output='sos'), mix, axis=1)[:, SR:]
mix /= np.sqrt((mix ** 2).mean()) / .17; mix = np.tanh(mix * 1.05); mix *= .89 / np.abs(mix).max()
p = int(PAD * SR); full = np.concatenate([mix[:, -p:], mix, mix[:, :p]], 1)
out = Path(sys.argv[1] if len(sys.argv) > 1 else Path(__file__).parent.parent / 'audio/menu.mp3'); out.parent.mkdir(exist_ok=True)
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-', '-b:a', '128k', str(out)], input=full.T.astype('<f4').tobytes(), check=True)
for s in range(4): q = mix[:, s * N // 4:(s + 1) * N // 4]; print('part', s, 'rms %.3f peak %.2f' % (np.sqrt((q ** 2).mean()), np.abs(q).max()))
print(out, out.stat().st_size // 1024, 'KB')
