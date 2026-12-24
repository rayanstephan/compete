"""One commentator: how a line is spoken. Kokoro reads it, then lift() raises and widens the melody the way a caller does."""
import hashlib, json, os, re, warnings
from pathlib import Path
warnings.filterwarnings('ignore')
import numpy as np, onnxruntime as ort, pyworld as pw
from scipy.signal import butter, sosfilt
from kokoro_onnx import Kokoro
from misaki import en

HERE = Path(__file__).parent
MODEL = Path(os.environ.get('KOKORO', HERE / 'model'))
CACHE = Path(os.environ.get('VOICE_CACHE', HERE / 'cache'))
SR, VOICE, TOP = 24000, 'bm_george', 370
# The voice is always VOICE. Its melody (how high, how wide, how urgent) is borrowed from livelier voices, in these parts.
LIVELY, WILD = {'am_santa': .4, 'am_eric': .4, 'bm_george': .2}, {'am_santa': .5, 'bf_isabella': .5}
STYLES = {
    'calm': dict(speed=1.1, mood={'am_eric': .5, 'bm_george': .5}, semis=1),
    'mid': dict(speed=1.2, mood=LIVELY, semis=1.5, spread=1.1, warp=1.01, press=1),
    'up': dict(speed=1.2, mood=WILD, semis=3, spread=1.15, warp=1.03, press=2, arc=1.5, drive=1.2),
    'goal': dict(speed=.9, mood=WILD, semis=5, spread=1.05, hold=1.6, warp=1.05, press=3, arc=3, drive=1.4),
}
SCRIPT, NAMES = (json.loads((HERE / f).read_text()) for f in ('script.json', 'names.json'))

# --- sound symbols
_g2p = None
def sentence(text):
    global _g2p
    _g2p = _g2p or en.G2P(trf=False, british=True, fallback=None)
    for w, p in SCRIPT['say'].items(): text = re.sub(rf"\b{w}(?=\b)(?!')", f'[{w}](/{p}/)', text).replace(f"{w}'s", f'[{w}s](/{p}z/)')
    try: out = _g2p(text)[0]
    except TypeError: out = '❓'
    if '❓' not in out: return out
    raise KeyError(f'No sound for a word in: {text}. Add it to "say" in script.json.')

LEAGUE = {'la-liga': 'es', 'ligue-1': 'fr-fr', 'serie-a': 'it'}
FIRST = {
    'es': 'josé juan carlos luis javier pablo sergio álvaro diego jorge miguel fernando iñigo unai iker mikel jon ander aitor gonzalo rodrigo santiago nicolás matías facundo martín lautaro julián cristian raúl antonio manuel iván rubén óscar hugo adrián víctor jesús',
    'pt-br': 'joão rúben rúben nuno diogo gonçalo tiago rafael matheus lucas gabriel thiago vitor bruno felipe wesley éderson pedro rodrigo',
    'fr-fr': 'jean pierre antoine lucas théo hugo mathieu kylian ousmane adrien benjamin florian valentin romain jordan alexandre maxence loïc clément rémy françois guillaume moussa ibrahima mamadou',
    'it': 'andrea alessandro lorenzo federico matteo francesco gianluca gianluigi giovanni marco nicolò riccardo davide simone filippo tommaso luca giacomo pietro',
    'de': 'jonas niklas lukas felix maximilian leon kai florian nico jan', 'en-gb': 'jack james harry ben tom luke callum charlie joe josh lewis ryan sean will jacob dan ethan tyler kyle conor alex sam adam mohammed abdullah ali saad salem',
}
def language(p, league):
    """A guess from spelling, first name and league. names.json has the last word."""
    s, last = p['name'].lower(), p['shirt'].lower()
    for chars, l in (('ąęłńśźż', 'pl'), ('ćđ', 'hr'), ('ığş', 'tr'), ('ãõ', 'pt-br'), ('ñ', 'es'), ('åø', 'nb'), ('äöü', 'de'), ('èêëïùç', 'fr-fr')):
        if any(c in last for c in chars): return l
    if re.search(r'^(al|el|abu|bin|ben)[ -]', last): return 'en-gb'
    if re.search(r'(ez|ín|án|ón)$', last): return 'es'
    if re.search(r'(inho|inha|nho)$', last): return 'pt-br'
    if re.search(r'(ski|sky|czyk)$', last): return 'pl'
    if re.search(r'(eau|oux|ault|ier|ère)$', last): return 'fr-fr'
    f = s.split()[0]; home = LEAGUE.get(league, 'en-gb')
    hits = [l for l, names in FIRST.items() if f in names.split()]
    return home if home in hits or not hits else hits[0]

TO_BRITISH = [('tʃ', 'ʧ'), ('dʒ', 'ʤ'), ('tɕ', 'ʧ'), ('dʑ', 'ʤ'), ('tʂ', 'ʧ'), ('aɪ', 'I'), ('aʊ', 'W'), ('ɔɪ', 'Y'), ('əʊ', 'Q'), ('eɪ', 'A'), ('ɐ̃ʊ̃', 'W'), ('ɐ̃w̃', 'W'), ('ɛ̃', 'an'), ('ɑ̃', 'ɒn'), ('ɔ̃', 'ɒn'), ('œ̃', 'an'), ('ɐ̃', 'an'), ('õ', 'ɒn'), ('ĩ', 'in'), ('ũ', 'uːn'), ('ẽ', 'ɛn')]
ONE = dict(zip('ɾrʁʀeɔoyøœɯɨʎɲβðɣχçʋʏʂʐɟcɫɕʑʕθ', ['ɹ', 'ɹ', 'ɹ', 'ɹ', 'ɛ', 'ɒ', 'ɒ', 'uː', 'ɜː', 'ɜː', 'ɪ', 'ɪ', 'lj', 'nj', 'b', 'd', 'ɡ', 'h', 'h', 'v', 'ʊ', 'ʃ', 'ʒ', 'ɡ', 'k', 'l', 'ʃ', 'ʒ', '', 's']))
KEEP = set("bdfhijklmnpstvwzɑɒɔəɛɜɡɪŋɹʃʊʌʒʤʧˈˌːAIQWYaux θð")
def spell(text, lang):
    p = re.sub(r'\([a-z-]+\)', '', kokoro().tokenizer.phonemize(text, lang))  # drops its marks for a change of language
    for a, b in TO_BRITISH: p = p.replace(a, b)
    if lang != 'en-gb':
        p = p.replace('x', 'h'); p = ''.join(ONE.get(c, c) for c in p)
        p = re.sub(r'ɒ$', 'Q', re.sub(r'ɛ$', 'A', p)); p = re.sub(r'ˈi(?!ː)', 'ˈiː', p); p = re.sub(r'ˈu(?!ː)', 'ˈuː', p)
        p = re.sub(r'(?<=[^aeiouɑɒɔəɛɜɪʊʌ])ː', '', re.sub(r'ɪ$', 'i', p))
        p = re.sub(r'ɒˈ?[uʊ]ː?', lambda m: 'ˈuː' if 'ˈ' in m[0] else 'uː', p.replace('ɹɹ', 'ɹ'))
        for end, british in ('aɹ', 'ɑː'), ('ɛɹ', 'ɛː'), ('ɒɹ', 'ɔː'), ('iːɹ', 'ɪə'), ('uːɹ', 'ʊə'): p = re.sub(end + r'(?= |$)', british, p)  # British voices drop a last r
        if lang == 'es' and 'v' in text.lower() and 'b' not in text.lower(): p = p.replace('b', 'v')
    else: p = p.replace('r', 'ɹ').replace('ɐ', 'ə').replace('e', 'ɛ')
    return re.sub(r'([hlnmsdtkpbv])\1', r'\1', ''.join(c for c in p if c in KEEP)).strip()
def said(p):
    """The part of the name a commentator uses, with its normal capitals: 'F. DE JONG' gives 'de Jong'."""
    s = re.sub(r'^[A-Z]\. ', '', p['shirt']); n = len(s.split())
    tail = ' '.join(p['name'].split()[-n:])
    if tail.lower() == s.lower(): return tail
    for w in p['name'].split():
        if w.lower() == s.lower(): return w
    return s.title()
def player_sound(p, league):
    n, lang = NAMES['names'], language(p, league)
    if p['name'] in n or p['shirt'] in n: return n.get(p['name']) or n[p['shirt']]
    if lang in ('en-gb', 'it') and p['shirt'].isascii():  # many are in the English dictionary
        try: return sentence(said(p))
        except KeyError: pass
    return re.sub(r'^ˈal ?(?=.*ˈ)', 'ˌal ', spell(said(p), lang))
def team_sound(t):
    if t['id'] in NAMES['teams']: return NAMES['teams'][t['id']]
    return re.sub('[.,]', '', sentence_or_spell(re.sub(r'\b(FC|SC|CF)\b', '', t['name']).strip()))
def sentence_or_spell(text):
    try: return sentence(text)
    except KeyError: return spell(text, 'en-gb')

# --- sound
_k = None
def kokoro():
    global _k
    if _k is None:
        o = ort.SessionOptions(); o.intra_op_num_threads = int(os.environ.get('VOICE_THREADS', 1))
        _k = Kokoro.from_session(ort.InferenceSession(str(MODEL / 'kokoro-v1.0.onnx'), o, providers=['CPUExecutionProvider']), str(MODEL / 'voices-v1.0.bin'))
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
def polish(x, drive=1.0):
    x = sosfilt(butter(2, 90, 'high', fs=SR, output='sos'), x); r = np.sqrt((x[np.abs(x) > .02 * np.abs(x).max()] ** 2).mean()); x = x / r * .16
    env = np.sqrt(np.convolve(x ** 2, np.ones(480) / 480, 'same')) + 1e-4; x = x * np.minimum(1, .14 / env) ** (.35 * drive)
    x = np.tanh(x * 1.5 * drive) / 1.5; x = x / np.abs(x).max() * .85
    x = x[max(0, np.where(np.abs(x) > .003)[0][0] - 480):np.where(np.abs(x) > .012)[0][-1] + 720]  # a soft f or s at the start must survive
    k = min(480, len(x)); x[-k:] *= np.linspace(1, 0, k)
    return x.astype(np.float32)
def hush(x):
    """Fades the breath the voice leaves after a word, which otherwise sounds like an extra s."""
    e = np.sqrt(np.convolve(x ** 2, np.ones(720) / 720, 'same')); top = np.quantile(e, .9); last = np.where(e > .32 * top)[0][-1]
    g = np.ones(len(x)); g[last:] = np.minimum(1, e[last:] / (.32 * top)) ** 2 * np.exp(-np.arange(len(x) - last) / SR / .05); x = (x * g).astype(np.float32); return x[:last + int(.16 * SR)]
def feeling(mood):
    """VOICE with its melody taken from a mix of others. The first half of a voice is its sound, the second half how it speaks."""
    k = kokoro(); v = np.array(k.get_voice_style(VOICE)); v[..., 128:] = sum(w * k.get_voice_style(n)[..., 128:] for n, w in mood.items()); return v
def record(sounds, style, **more):
    """Sound symbols to samples. Kept in a cache, so a second run only records what changed."""
    o = {**STYLES[style], **more}; key = hashlib.sha1(json.dumps([sounds, VOICE, o, 1], sort_keys=True).encode()).hexdigest(); f = CACHE / f'{key}.npy'
    if f.exists(): return hush(np.load(f).astype(np.float32) / 32767)
    up = dict(o); speed = up.pop('speed'); drive, voice = up.pop('drive', 1.0), feeling(up.pop('mood'))
    x, _ = kokoro().create(sounds, voice, speed=speed, lang='en-gb', is_phonemes=True, trim=False); x = polish(lift(x, **up), drive)
    CACHE.mkdir(exist_ok=True, parents=True); t = f.with_suffix(f'.{os.getpid()}.tmp.npy'); np.save(t, (x * 32767).astype(np.int16)); t.rename(f); return hush(x)
