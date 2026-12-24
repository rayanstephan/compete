"""One commentator: how a line is spoken, and a check that it came out right.
The voice is invented: Qwen3-TTS made commentator.flac from a description, and every line is spoken in that voice."""
import hashlib, json, os, re, warnings
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
warnings.filterwarnings('ignore')
import numpy as np, torch
from scipy.signal import butter, resample_poly, sosfilt
from kokoro_onnx.tokenizer import Tokenizer
if not hasattr(torch.jit, 'script'): torch.jit.script = lambda f, *a, **k: f  # gone from new versions, but a part of misaki still asks for it
from misaki import en

HERE = Path(__file__).parent
CACHE = Path(os.environ.get('VOICE_CACHE', HERE / 'cache'))
SR = 24000
MODEL, WORDS, SOUNDS = 'Qwen/Qwen3-TTS-12Hz-1.7B-Base', 'small.en', 'facebook/wav2vec2-lv-60-espeak-cv-ft'
SAMPLE, SAMPLE_WORDS = HERE / 'commentator.flac', "Here comes Peter. He's past one... he's past two! Peter shoots... GOOOOOOOAAAAAL! Oh, Peter! What a finish! That is absolutely sensational! Listen to this place, it has gone wild!"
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
_t = None
def tokenizer():
    global _t
    _t = _t or Tokenizer(); return _t
def spell(text, lang):
    p = re.sub(r'\([a-z-]+\)', '', tokenizer().phonemize(text, lang))  # drops its marks for a change of language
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
def team_said(t): return NAMES['spoken'].get(t['id']) or re.sub(r' +', ' ', re.sub(r'\b(FC|SC|CF)\b', '', t['name'])).strip()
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

PLAIN = {'ᵊ': 'uh', 'ɑː': 'ar', 'ɔː': 'aw', 'ɜː': 'er', 'ɛː': 'air', 'iː': 'ee', 'uː': 'oo', 'ɪə': 'eer', 'ʃʧ': 'shch', 'A': 'ay', 'I': 'igh', 'W': 'ow', 'Y': 'oy', 'Q': 'oh', 'ɑ': 'ah', 'ɒ': 'o', 'ɔ': 'aw', 'ə': 'uh', 'ɛ': 'e', 'ɜ': 'er', 'ɡ': 'g', 'ɪ': 'i', 'i': 'ee', 'u': 'oo', 'ŋ': 'ng', 'ɹ': 'r', 'ʃ': 'sh', 'ʊ': 'oo', 'ʌ': 'u', 'ʒ': 'zh', 'ʤ': 'j', 'ʧ': 'ch', 'j': 'y', 'θ': 'th', 'ð': 'th', 'x': 'k', 'ː': ''}
def plain(p):
    """Sound symbols written as an English reader would spell them: 'əmbˈapA' gives 'Embapay'. For names the voice reads wrongly."""
    ends = lambda w: re.sub('ə$', 'a', re.sub('^ə(?=[mn])', 'ɛ', re.sub('[ˈˌ]', '', w)))
    return ' '.join(re.sub('|'.join(sorted(PLAIN, key=len, reverse=True)), lambda m: PLAIN[m[0]], ends(w)).capitalize() for w in p.split())

# --- sound
_m = None
def spread(job, *lists):
    """Many short sounds go through a model faster side by side, one core each, than one batch on all cores."""
    n = torch.get_num_threads(); torch.set_num_threads(1)
    try:
        with ThreadPoolExecutor(n) as ex: return list(ex.map(job, *lists))
    finally: torch.set_num_threads(n)
def speak(texts, seed):
    """Says many short texts at once."""
    global _m
    if _m is None:
        import soundfile as sf
        from qwen_tts import Qwen3TTSModel
        m = Qwen3TTSModel.from_pretrained(MODEL, device_map='cpu', dtype=torch.bfloat16); x, sr = sf.read(SAMPLE, dtype='float32')
        prompt = m.create_voice_clone_prompt(ref_audio=(x, sr), ref_text=SAMPLE_WORDS); tok = m.model.speech_tokenizer; d = tok.model.decoder; skip = prompt[0].ref_code.shape[0] - 25
        def sound(c):
            """Codes to samples. Only the last two seconds of the sample come along as a run-up, and only one second of that goes through the slow last part, which looks back no further."""
            with torch.inference_mode():
                h = d.pre_transformer(inputs_embeds=d.pre_conv(d.quantizer.decode(c['audio_codes'][skip:].T[None])).transpose(1, 2)).last_hidden_state.permute(0, 2, 1)[..., 13:]
                for part in d.upsample:
                    for block in part: h = block(h)
                for block in d.decoder: h = block(h)
                return np.concatenate([np.zeros((skip + 25) * 1920, np.float32), h[0, 0, 12 * 1920:].clamp(-1, 1).float().numpy()])
        tok.decode = lambda codes: (spread(sound, codes), SR); _m = m, prompt
    m, prompt = _m; torch.manual_seed(seed)
    with torch.inference_mode(): w, _ = m.generate_voice_clone(text=texts, language=['English'] * len(texts), voice_clone_prompt=prompt * len(texts), max_new_tokens=longest(max(texts, key=len)))
    return [np.asarray(x, np.float32) for x in w]
def longest(text): return int(24 + 1.5 * len(text))  # in twelfths of a second. Anything that reaches this has run on
def polish(x):
    """Cuts the silence and evens the loudness. Never changes pitch or speed: that is what made the old voice sound odd."""
    x = sosfilt(butter(2, 90, 'high', fs=SR, output='sos'), x); e = np.sqrt(np.convolve(x ** 2, np.ones(480) / 480, 'same')); top = np.quantile(e, .95)
    on = np.where(e > .05 * top)[0]; x = x[max(0, on[0] - 960):on[-1] + 1200]; x = x / np.sqrt((x[np.abs(x) > .05 * np.abs(x).max()] ** 2).mean()) * .19
    x = np.where(np.abs(x) > .6, np.sign(x) * (.6 + .3 * np.tanh((np.abs(x) - .6) / .3)), x); k = min(600, len(x)); x[-k:] *= np.linspace(1, 0, k); x[:120] *= np.linspace(0, 1, 120)
    return x.astype(np.float32)

# --- the check. Nobody listens to thousands of clips, so speech recognition does: words for lines, sounds for names.
_w = _s = None
SAME = {'for': 'four', 'to': 'two', 'too': 'two', 'won': 'one'}  # sound alike
def norm(s): return [SAME.get(w, w) for w in re.sub('[^a-z ]', '', s.lower().replace('-', ' ').replace("'", '')).split()]
def distance(a, b):
    d = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        last, d[0] = d[0], i
        for j, y in enumerate(b, 1): last, d[j] = d[j], min(d[j] + 1, d[j - 1] + 1, last + (x != y))
    return d[-1]
def words_wrong(x, text):
    """The share of the words that speech recognition hears differently."""
    global _w
    if _w is None:
        from faster_whisper import WhisperModel
        _w = WhisperModel(WORDS, device='cpu', compute_type='int8', cpu_threads=4)
    heard = ''.join(s.text for s in _w.transcribe(resample_poly(x, 2, 3).astype(np.float32), language='en', beam_size=1, condition_on_previous_text=False)[0]); a, b = norm(text), norm(heard)
    return distance(''.join(a), ''.join(b)) / max(1, len(''.join(a))), heard.strip()
GROUPS = ['iɪyᵻɨeɛøjʏ', 'uʊowʉɯʌQ', 'aæɑɒɔɐäə ɜɚœ', 'td', 'pbβ', 'kɡɣgqc', 'fvʋ', 'szθðɕʑʂʐ', 'ʃʒ', 'mnŋɲ', 'lɫʎɭ', 'rɹɾʁʀɻ', 'hxχħç']
COARSE = {c: str(i) if i > 9 else 'ABCDEFGHIJ'[i] for i, g in enumerate(GROUPS) for c in g if c != ' '}
def coarse(p):
    for a, b in (('ʤ', 'dʒ'), ('ʧ', 'tʃ'), ('A', 'ei'), ('I', 'ai'), ('W', 'au'), ('Y', 'oi'), ('Q', 'ou')): p = p.replace(a, b)
    p = re.sub('[rɹ](?=ː?([^aeiouyɑɐɒɔəɛɜɪʊʌæøœɨʉᵻɚ]|$))', '', re.sub('[ˈˌ ]', '', p))  # a British voice drops these, and the listener writes them in
    p = [COARSE[c] for c in p if c in COARSE]; return [c for i, c in enumerate(p) if not i or c != p[i - 1]]
def sounds_wrong(xs, sounds):
    """For each clip, how far the sounds it makes are from the sounds it should make, as a share of them."""
    global _s
    if _s is None:
        from huggingface_hub import hf_hub_download
        from transformers import Wav2Vec2ForCTC
        _s = Wav2Vec2ForCTC.from_pretrained(SOUNDS).eval(), {v: k for k, v in json.load(open(hf_hub_download(SOUNDS, 'vocab.json'))).items()}
    m, vocab = _s
    def one(x, want):
        y = resample_poly(np.pad(x, 2400), 2, 3); y = (y - y.mean()) / (y.std() + 1e-7)
        with torch.inference_mode(): ids = m(torch.tensor(y, dtype=torch.float32)[None]).logits[0].argmax(-1).unique_consecutive().tolist()
        heard = ''.join(vocab[i] for i in ids if not vocab[i].startswith('<')); a, b = coarse(want), coarse(heard); return distance(a, b) / max(1, len(a)), heard
    return spread(one, xs, sounds)

# --- recording
def key(text): return hashlib.sha1(json.dumps([text, SAMPLE_WORDS, 1]).encode()).hexdigest()
def saved(text):
    f = CACHE / f'{key(text)}.npz'
    if not f.exists(): return None
    d = np.load(f); return dict(x=d['x'].astype(np.float32) / 32767, wrong=float(d['wrong']), heard=str(d['heard']), takes=int(d['takes']), lift=float(d['lift']))
def keep(text, c):
    CACHE.mkdir(exist_ok=True, parents=True); f = CACHE / f'{key(text)}.npz'; t = f.with_suffix('.tmp.npz'); np.savez(t, **{**c, 'x': (c['x'] * 32767).astype(np.int16)}); t.rename(f)
def pitch(x):
    import pyworld as pw
    f0, _ = pw.dio(x.astype(np.float64), SR, f0_floor=70, f0_ceil=700); return float(np.median(f0[f0 > 0])) if (f0 > 0).any() else 0.
GOOD = {'name': .26, 'team': .26, 'line': .06}
def judge(clip, x, ran_on, wrong, heard):
    """How wrong a take is, from 0 to 1 and over, and what was heard."""
    if clip['kind'] == 'line':
        w, h = words_wrong(x, clip['text'])
        if w <= wrong: wrong, heard = w, h
    most = 1.7 if clip['kind'] == 'name' else 1.5 + .12 * len(clip['text'])
    return wrong + max(0, len(x) / SR - most) + (1 if ran_on else 0), heard
def better(clip, new, old):
    """Of two good takes, an excited line gets the higher voice. Otherwise the more correct one wins."""
    good = GOOD[clip['kind']]
    if clip.get('lively') and new['wrong'] <= good and old['wrong'] <= good: return new['lift'] > old['lift']
    return new['wrong'] < old['wrong']
def record(clips, takes=4, batch=40, say=print):
    """Makes every clip not made yet, and makes the doubtful ones again. Everything is kept in a cache, so it can stop and go on at any time."""
    clips = list({c['text']: c for c in clips}.values())
    for take in range(takes):
        todo = []
        for c in clips:
            s = saved(c['text'])
            if (s['takes'] if s else 0) <= take and (not s or s['wrong'] > GOOD[c['kind']] or (c.get('lively') and take < 3)): todo.append(c)
        # Take by take, a name that comes out wrong is also tried as an English reader would spell it.
        said = lambda c: c['other'] if take % 2 and c.get('other') else c['spoken']
        todo = [c for i in range(0, len(todo), 400) for c in sorted(todo[i:i + 400], key=lambda c: len(said(c)))]  # the first clubs come first, and like lengths together
        say(f'take {take + 1}: {len(todo)} clips', flush=True)
        for i in range(0, len(todo), batch):
            part = todo[i:i + batch]; texts = [said(c) for c in part]; most = longest(max(texts, key=len)) / 12.5 - .2
            raws = speak(texts, 10000 * take + i); xs = [polish(x) for x in raws]
            for c, raw, x, first in zip(part, raws, xs, sounds_wrong(xs, [c['sounds'] for c in part])):
                old = saved(c['text']); wrong, heard = judge(c, x, len(raw) / SR >= most, *first); new = dict(x=x, wrong=wrong, heard=heard, lift=pitch(x) if c.get('lively') else 0.)
                keep(c['text'], {**(new if not old or better(c, new, old) else old), 'takes': take + 1})
            say(f'  {i + len(part)}', flush=True)
