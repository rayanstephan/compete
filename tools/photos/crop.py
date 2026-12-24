"""Crops cut-out players to one shape with the eyes at one height, and writes the credits beside them.
  python3 tools/photos/crop.py list.json originals cutouts"""
import json, re, sys, unicodedata
from pathlib import Path
import cv2
import numpy as np
from PIL import Image, ImageDraw
from mtcnn_ort import MTCNN

W, H, EYE, FACE, MIN_FACE = 360, 480, .37, .40, 40   # size, eye height, face height as shares of H, smallest usable face in pixels
root = Path(__file__).resolve().parents[2]
def slug(s):
    s = s.lower()
    for a, b in dict(ø='o', ı='i', ł='l', đ='d', æ='ae', ß='ss').items(): s = s.replace(a, b)
    return re.sub(r'[^a-z0-9]+', '-', re.sub('[\u0300-\u036f]', '', unicodedata.normalize('NFD', s))).strip('-')
def ramp(n, a, b, w):  # 1 inside a..b, easing to 0 over w at the ends that need it
    x = np.arange(n); r = np.ones(n)
    if a is not None: r = np.minimum(r, np.clip((x - a) / w, 0, 1))
    if b is not None: r = np.minimum(r, np.clip((b - x) / w, 0, 1))
    return r * r * (3 - 2 * r)

todo, src, cuts = json.loads(Path(sys.argv[1]).read_text()), Path(sys.argv[2]), Path(sys.argv[3])
skip = set(json.loads((Path(__file__).parent / 'skip.json').read_text()))  # looked at by eye and left out: blurred, or someone else in the picture
find = MTCNN(); sheet, notes = [], []
for team, players in todo.items():
    credits_file = root / f'data/photos/{team}.json'; credits = json.loads(credits_file.read_text()) if credits_file.exists() else {}
    for name, p in players.items():
        key = f'{team}~{slug(name)}'; orig = next(iter(src.glob(key + '.*')), None); cut = cuts / f'{key}.png'
        if key in skip or not orig or not cut.exists(): continue
        rgb = np.array(Image.open(orig).convert('RGB')); im = Image.open(cut).convert('RGBA')
        faces = sorted((f for f in find.detect_faces(rgb) if f['confidence'] > .9), key=lambda f: -f['box'][3])
        alpha = np.array(im)[..., 3]; faces = [f for f in faces if (alpha[max(f['box'][1], 0):f['box'][1] + f['box'][3], max(f['box'][0], 0):f['box'][0] + f['box'][2]] > 128).mean() > .5]  # people the cut-out already removed don't count
        if not faces: notes.append(f'no face: {key}'); continue
        if len(faces) > 1 and faces[1]['box'][3] > .6 * faces[0]['box'][3]: notes.append(f'more than one person: {key}'); continue
        f = faces[0]; fh = f['box'][3]
        if fh < MIN_FACE: notes.append(f'too small: {key}'); continue
        k = f['keypoints']; ex = f['box'][0] + f['box'][2] / 2; ey = (k['left_eye'][1] + k['right_eye'][1]) / 2
        h = fh / FACE; room = (im.height - ey) / (1 - EYE)  # come closer when the picture stops at the shoulders
        if room < h: h = max(room, fh / .52)
        w = h * W / H; x0, y0 = ex - w / 2, ey - h * EYE; s = H / h
        out = np.array(im.transform((W, H), Image.AFFINE, (w / W, 0, x0, 0, h / H, y0), Image.BICUBIC if s > 1 else Image.BOX)) if s > 1 else np.array(im.resize((round(im.width * s), round(im.height * s)), Image.LANCZOS).transform((W, H), Image.AFFINE, (1, 0, x0 * s, 0, 1, y0 * s), Image.NEAREST))
        # Keep only the piece the face belongs to, so no scrap of someone else floats beside the player.
        _, parts = cv2.connectedComponents((out[..., 3] > 90).astype('uint8')); mine = parts[int(H * (EYE + .06)), W // 2]
        if mine: out[cv2.dilate((parts == mine).astype('uint8'), np.ones((9, 9))) == 0] = 0
        # Soften the places where the original picture ends, so no shoulder stops at a hard line.
        l, r, b = -x0 * s, (im.width - x0) * s, (im.height - y0) * s
        a = out[..., 3] * ramp(W, l if l > -2 else None, r if r < W + 2 else None, 46)[None, :] * ramp(H, None, b if b < H - 1 else None, 60)[:, None]
        if (a[: H // 2] > 128).mean() < .16: notes.append(f'cut-out lost the head: {key}'); continue
        out[..., 3] = a.astype('uint8'); out[a < 3] = 0; img = Image.fromarray(out)
        path = root / f'photos/{team}/{slug(name)}.webp'; path.parent.mkdir(parents=True, exist_ok=True); img.save(path, quality=74, method=6, alpha_quality=80)
        credits[name] = [path.name, p['by'], p['licence'], p['file']]; sheet.append((key, img))
    if credits:
        credits_file.parent.mkdir(parents=True, exist_ok=True)
        credits_file.write_text('{\n' + ',\n'.join(f'{json.dumps(n, ensure_ascii=False)}: {json.dumps(v, ensure_ascii=False)}' for n, v in sorted(credits.items())) + '\n}\n')
print(*notes, sep='\n'); print(len(sheet), 'photos')
for i in range(0, len(sheet), 72):
    part = sheet[i:i + 72]; g = Image.new('RGB', (12 * 130, 6 * 186), '#2a6a8a'); d = ImageDraw.Draw(g)
    for j, (key, img) in enumerate(part): t = img.resize((130, 173)); g.paste(t, (j % 12 * 130, j // 12 * 186), t); d.text((j % 12 * 130 + 2, j // 12 * 186 + 174), key.split('~')[1][:21], fill='white')
    g.save(f'photo-sheet-{i // 72}.jpg')
(root / 'data/photos/index.json').write_text(json.dumps(sorted(p.stem for p in (root / 'data/photos').glob('*.json') if p.stem != 'index')) + '\n')
