"""Cuts the match sounds in data/sounds from the recordings listed in data/sounds/CREDITS.md.
Usage: sounds.py <folder with the recordings>. Freesound recordings are named by their number, such as 528799-hq.mp3."""
import os, subprocess, sys
from pathlib import Path
import numpy as np, onnxruntime as ort, pyworld as pw
from scipy.signal import butter, fftconvolve, sosfilt
from kokoro_onnx import Kokoro

OUT = Path(__file__).resolve().parents[2] / 'data/sounds'; SR = 24000; TOP = 370; KOKORO = Path(os.environ.get('KOKORO', Path(__file__).parent / 'model')); rng = np.random.default_rng(7)
WHO = [a + n for a, names in (('af_', 'alloy aoede bella heart jessica kore nicole nova river sarah sky'), ('am_', 'adam echo eric fenrir liam michael onyx puck'), ('bf_', 'alice emma isabella lily'), ('bm_', 'daniel fable george lewis')) for n in names.split()]

def band(x, lo, hi, order=2): return sosfilt(butter(order, [lo, hi], 'band', fs=SR, output='sos'), x, axis=0)
def low(x, f, order=2): return sosfilt(butter(order, f, 'low', fs=SR, output='sos'), x, axis=0)
def speed(x, r): return np.interp(np.arange(0, len(x) - 1, r), np.arange(len(x)), x)
def bowl(x, wet=.55, t=1.7):
    """The echo of a big concrete stand, different in each ear."""
    n = int(t * 1.6 * SR); e = np.exp(-6.9 * np.arange(n) / SR / t); e[:int(.02 * SR)] = 0; out = []
    for c in (0, 1):
        h = low(rng.normal(size=n) * e, 3200); h /= np.sqrt((h ** 2).sum()); w = fftconvolve(x[:, c], h); d = np.pad(x[:, c], (0, n - 1)); out.append(d * (1 - wet) + w * wet)
    return np.stack(out, 1)
def load(f):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(f), '-f', 'f32le', '-ac', '2', '-ar', str(SR), '-'], capture_output=True, check=True).stdout; return np.frombuffer(raw, np.float32).reshape(-1, 2).astype(np.float64)
def save(name, x, peak=None, loud=None, kbps=64):
    """loud is the level of the louder parts in dB, with stray peaks rounded off"""
    x = np.asarray(x)
    if peak: x = x / np.abs(x).max() * peak
    else: e = np.sqrt(fftconvolve((x ** 2).mean(1), np.ones(SR // 4) / (SR // 4), 'same').clip(0)); x = np.tanh(x / np.quantile(e, .85) * 10 ** (loud / 20) / .95) * .95
    OUT.mkdir(parents=True, exist_ok=True); ch = 1 if x.ndim == 1 else 2
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', str(ch), '-i', '-', '-map_metadata', '-1', '-c:a', 'libmp3lame', '-b:a', f'{kbps}k', str(OUT / f'{name}.mp3')], input=x.astype(np.float32).tobytes(), check=True); print(name, round(len(x) / SR, 2), 's', flush=True)
def fit(x, n): return np.pad(x, ((0, max(0, n - len(x))),) + ((0, 0),) * (x.ndim - 1))[:n]
def tail(x, s): k = int(s * SR); x = x.copy(); x[-k:] *= np.linspace(1, 0, k)[(...,) + (None,) * (x.ndim - 1)] ** 2; return x


def cut(x, a, s, fade_in=.03, out=1.5):
    y = x[int(a * SR):int((a + s) * SR)].copy(); k = int(fade_in * SR); y[:k] *= np.linspace(0, 1, k)[:, None]; return tail(y / np.sqrt((y ** 2).mean()), out)
def onset(x, near, level=.35):
    """When the sound really starts, close to a time in seconds."""
    a = int(max(0, near - .6) * SR); e = np.sqrt(np.convolve((x[a:a + int(1.6 * SR)] ** 2).sum(1), np.ones(480) / 480, 'same')); return (a + np.argmax(e > level * e.max())) / SR
_k = None
def kokoro():
    global _k
    if _k is None:
        o = ort.SessionOptions(); o.intra_op_num_threads = 4
        _k = Kokoro.from_session(ort.InferenceSession(str(KOKORO / 'kokoro-v1.0.onnx'), o, providers=['CPUExecutionProvider']), str(KOKORO / 'voices-v1.0.bin'))
    return _k
def lift(x, semis=0, spread=1.0, hold=0, warp=1.0, press=0.0, arc=0.0):
    """semis raises the pitch, spread widens the melody, hold stretches the longest vowel (seconds), warp and press make the voice brighter, arc adds a swell."""
    if not (semis or hold or spread != 1): return x
    x = np.asarray(x, np.float64); f0, t = pw.harvest(x, SR, f0_floor=60, f0_ceil=600, frame_period=5)
    if not (f0 > 0).any(): return x
    sp = pw.cheaptrick(x, f0, t, SR); ap = pw.d4c(x, f0, t, SR); v = f0 > 0; at = np.arange(len(f0), dtype=float)
    if hold:
        e = np.sqrt(sp.sum(1)) * v; runs = np.split(np.arange(len(v)), np.where(np.diff(v.astype(int)))[0] + 1)
        r = max((r for r in runs if v[r[0]]), key=lambda r: e[r].sum()); a, b = r[0] + len(r) // 4, r[0] + len(r) // 2
        at = np.concatenate([at[:a], np.linspace(a, b, b - a + int(hold * 200)), at[b:]])
    lo = np.clip(at.astype(int), 0, len(f0) - 1); hi = np.minimum(lo + 1, len(f0) - 1); w = (at - lo)[:, None]
    sp = np.exp((1 - w) * np.log(sp[lo]) + w * np.log(sp[hi])); ap = (1 - w) * ap[lo] + w * ap[hi]; f0 = f0[lo]; v = f0 > 0; n = len(f0)
    m = np.log(f0[v]).mean(); l = np.zeros(n); l[v] = m + (np.log(f0[v]) - m) * spread + semis * np.log(2) / 12
    drift = np.convolve(np.random.default_rng(3).normal(size=n + 40), np.hanning(41) / 20.5, 'valid')[:n] * .012
    f0 = np.where(v, np.exp(l + arc * np.log(2) / 12 * np.sin(np.pi * np.linspace(0, 1, n) ** .8) + drift), 0)
    f0 = np.where(f0 > TOP, TOP * (f0 / np.maximum(TOP, 1)) ** .35, f0)  # as high as a grown man shouts
    hz = np.arange(sp.shape[1]) * SR / 2 / (sp.shape[1] - 1)
    if warp != 1: sp = np.stack([np.interp(hz / warp, hz, s) for s in sp])
    if press: sp = sp * (10 ** (press * np.clip(np.log2(np.maximum(hz, 1) / 700), 0, 2.3) / 10))[None]
    return pw.synthesize(f0, sp.copy(order='C'), np.clip(ap, 0, 1).copy(order='C'), SR, 5)
def chant(claps):
    """Clapping in time: slow, slow, quick quick quick, and a shout made of layered voices."""
    shouts = []
    for w in WHO:
        x, _ = kokoro().create('hˈA!', w, speed=1.0, lang='en-gb', is_phonemes=True); x = lift(np.asarray(x), semis=6, hold=.12, press=2, arc=1); shouts.append(x / np.sqrt((x ** 2).mean()) * .1)
    beat = 60 / 112; y = np.zeros((int(beat * 16 * SR), 2))
    def crowd(clips, n, at, gain, spread, most):
        for _ in range(n):
            x = speed(clips[rng.integers(len(clips))][:int(most * SR)], rng.uniform(.88, 1.15)) * gain * rng.lognormal(0, .4); s = int((at + abs(rng.normal(.02, spread))) * SR); x = x[:max(0, len(y) - s)]; p = rng.random(); y[s:s + len(x)] += x[:, None] * [1 - p, p]
    for bar in (0, 8):
        for h in (0, 2, 4, 5, 6, 8, 9, 10, 11): crowd(claps, 130, (bar + h / 2) * beat, 1, .022, .05)
        crowd(shouts, 300, (bar + 6.5) * beat, 2.2, .03, .6)
    return tail(low(bowl(y, .5), 5000)[:len(y) + SR], .8)

if __name__ == '__main__':
    src = Path(sys.argv[1]); real = lambda n: load(src / f'{n}-hq.mp3')
    match, roar, saints, small, miss, miss2, big = (real(n) for n in (494353, 528799, 237679, 196461, 237683, 237684, 654085))

    # The murmur between moments: people close by over the hum of a full stand. Its end is blended into its start so that it loops.
    L, X = 24, 3; n, k = L * SR, X * SR; a, b = (cut(x, s, L + X, .001, .001) for x, s in ((match, 1), (roar, 17)))
    level = lambda x: x / np.sqrt(np.maximum(1e-4, fftconvolve((x ** 2).mean(1), np.ones(2 * SR) / 2 / SR, 'same')))[:, None] ** .8 # evens out the louder moments
    m = level(a) * .55 + level(b) * .6; w = np.linspace(0, np.pi / 2, k)[:, None]; m = np.concatenate([m[:k] * np.sin(w) + m[n:n + k] * np.cos(w), m[k:n]]); save('crowd', np.concatenate([m[-SR // 2:], m, m[:SR // 2]]), loud=-19)
    for i, (x, near) in enumerate(((roar, 3.6), (saints, .7), (small, 4.2)), 1): save(f'goal-{i}', cut(x, max(0, onset(x, near, .6) - .12), 8.5, .06, 3.5), loud=-10)
    save('ooh-1', cut(miss, 4.1, 3.8), loud=-13); save('ooh-2', cut(miss2, onset(miss2, 5.2, .5), 3.6), loud=-13)
    save('applause', cut(miss2, 9.6, 5, .25, 2.5), loud=-16); save('cheer', cut(big, .95, 7, .1, 3), loud=-14)

    hit = lambda x: (lambda y: y[max(0, np.argmax(np.abs(y) > .25 * np.abs(y).max()) - 60):][:int(.2 * SR)] / np.abs(y).max())(x[:, 0])
    ball = [hit(real(555042)), hit(real(261267)), hit(real(166110)[int(2.1 * SR):int(2.5 * SR)])]; t = np.arange(int(.2 * SR)) / SR; kicks = []
    for i, r in ((0, 1), (1, 1), (2, 1), (0, .86), (1, .9)): # real kicks, with a little weight added below
        f = rng.uniform(88, 104); y = band(fit(speed(ball[i], r), len(t)), 70, 9000); y = y / np.abs(y).max() * np.exp(-t / .07) + np.sin(2 * np.pi * (f * t + 1.9 * (1 - np.exp(-t / .016)))) * np.exp(-t / .042) * .45; kicks.append(np.concatenate([y / np.abs(y).max(), np.zeros(int(.05 * SR))]))
    save('kicks', np.concatenate(kicks), .85)
    pea = real(90743)[:, 0]; pea = pea[np.argmax(np.abs(pea) > .1):]
    def whistle(blows):
        y = np.concatenate([p for d in blows for p in (tail(pea[:int(d * SR)], .05), np.zeros(int(.13 * SR)))] + [np.zeros(int(.5 * SR))]); return tail(bowl(np.stack([y, y], 1), .22, .9)[:len(y) + SR // 2], .3)
    save('whistle-1', whistle([.42]), .6); save('whistle-2', whistle([.28, .8]), .6); save('whistle-3', whistle([.28, .28, 1.4]), .6)

    a, b = load(src / 'bright-cloth-swish.wav')[:, 0], load(src / 'fast-cloth-swish.wav')[:, 0]; save('net', tail(band(a / np.abs(a).max() + fit(b, len(a)) / np.abs(b).max() * .7, 500, 9000), .3), .7)
    p = load(src / 'metal-hammer-hit-1.wav')[:, 0]; q = fit(load(src / 'METLImpt_MetalHitSurface_OS_03.ogg')[:, 0], len(p)); t = np.arange(len(p)) / SR
    x = low(p / np.abs(p).max() * .5 + q / np.abs(q).max() * .4, 5000) + sum(g * np.sin(2 * np.pi * f * t) * np.exp(-t / d) for f, g, d in ((311, .8, .35), (842, .5, .28), (1630, .3, .2), (2675, .15, .12))); save('post', tail(bowl(np.stack([x, x], 1), .25, .8)[:int(1.6 * SR)], .5), .8)
    save('chant', chant([band(rng.normal(size=int(.05 * SR)), f, f * 3) * np.exp(-np.arange(int(.05 * SR)) / SR / .009) for f in (700, 900, 1100, 1400)]), loud=-18)
