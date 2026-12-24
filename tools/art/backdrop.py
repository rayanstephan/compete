"""The stadium behind the player on the menu screens: a picture of our own stand (tools/dev/match.html), thrown out of
focus the way a long lens does it. Usage: backdrop.py picture.png"""
import os, sys
import numpy as np
from PIL import Image
from scipy.signal import fftconvolve
a = np.asarray(Image.open(sys.argv[1]).convert('RGB').resize((1536, 864))).astype(np.float32) / 255; a = a ** 2.2; a *= 1 + 7 * np.clip(a.min(2, keepdims=True) - .72, 0, 1) # lamps bloom
r = 9; y, x = np.mgrid[-r:r + 1, -r:r + 1]; k = np.clip(r + .5 - np.hypot(x, y), 0, 1); k /= k.sum(); p = np.pad(a, ((r, r), (r, r), (0, 0)), 'edge')
b = np.stack([fftconvolve(p[..., i], k, 'valid') for i in range(3)], -1); b = np.clip(b, 0, 1) ** (1 / 2.2)
Image.fromarray((b * 255).astype(np.uint8)).save(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../assets/backdrop.jpg'), quality=84)
