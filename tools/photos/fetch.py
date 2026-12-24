"""Downloads player pictures from Wikimedia Commons, slowly and one at a time.
  python3 tools/photos/fetch.py list.json originals
list.json is { team: { "Player name": { file } } }. Run it again to carry on where it stopped. It writes only inside the folder you name."""
import hashlib, json, re, sys, time, unicodedata, urllib.error, urllib.parse, urllib.request
from pathlib import Path

AGENT = 'ComPeteSoccerGame/1.0 (https://github.com/rayanstephan/compete)'  # Wikimedia asks downloaders to say who to contact
FIRST = ['inter-miami', 'arsenal', 'manchester-united', 'juventus', 'manchester-city', 'paris-saint-germain']
BASE = 'https://upload.wikimedia.org/wikipedia/commons/'
def slug(s):  # same as crop.py
    s = s.lower()
    for a, b in dict(ø='o', ı='i', ł='l', đ='d', æ='ae', ß='ss').items(): s = s.replace(a, b)
    return re.sub(r'[^a-z0-9]+', '-', re.sub('[\u0300-\u036f]', '', unicodedata.normalize('NFD', s))).strip('-')

refused = 0
def get(url):  # the picture, or None when there is no such file; stops the program after 10 refusals in a row
    global refused
    while True:
        wait = 0
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': AGENT}), timeout=60) as r: data = r.read()
            refused = 0; return data
        except urllib.error.HTTPError as e:
            if e.code not in (429, 503): return None
            after = e.headers.get('Retry-After') or ''; wait = int(after) if after.isdigit() else 0; why = e.code
        except OSError as e: why = e
        refused += 1
        if refused >= 10: sys.exit(f'Stopped: refused 10 times in a row ({why}).')
        wait = max(wait, 20 * refused); print(f'{why}: waiting {wait} s', flush=True); time.sleep(wait)

todo, out = json.loads(Path(sys.argv[1]).read_text(encoding='utf-8')), Path(sys.argv[2]); out.mkdir(parents=True, exist_ok=True)
jobs = [(f'{t}~{slug(n)}', p['file'].replace(' ', '_')) for t in sorted(todo, key=lambda t: FIRST.index(t) if t in FIRST else 99) for n, p in todo[t].items()]
done = missing = 0
for key, file in jobs:
    kind = file.rsplit('.', 1)[-1].lower().replace('jpeg', 'jpg')
    if kind not in ('jpg', 'png', 'webp'): missing += 1; print('skipped', key, file, flush=True); continue
    path = out / f'{key}.{kind}'
    if path.exists(): done += 1; continue
    h = hashlib.md5(file.encode()).hexdigest(); q = urllib.parse.quote(file); d = f'{h[0]}/{h[:2]}/{q}'
    data = get(f'{BASE}thumb/{d}/500px-{q}') or get(BASE + d)  # small originals have no 500-pixel version
    if data: part = path.with_suffix('.part'); part.write_bytes(data); part.replace(path); done += 1
    else: missing += 1; print('missing', key, file, flush=True)
    if (done + missing) % 50 == 0: print(f'{done} saved, {missing} missing, {len(jobs)} in all', flush=True)
    time.sleep(1)
print(f'Finished: {done} saved, {missing} missing, {len(jobs)} in all')
