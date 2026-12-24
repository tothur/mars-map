#!/usr/bin/env python3
"""Download the global CTX mosaic (Murray Lab V01, served by Esri) at 32768 x 16384.
  fetch_ctx.py <out.npy>     about 2,000 tiles, a few at a time; run again to fill any gaps"""
import sys, io, os, time, urllib.request
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from PIL import Image
L, T = 5, 512
URL = 'https://astro.arcgis.com/arcgis/rest/services/OnMars/CTX1/MapServer/tile/%d/%d/%d'
out = sys.argv[1]; H, W = T * 2 ** L, T * 2 ** (L + 1)
a = np.lib.format.open_memmap(out, 'r+' if os.path.exists(out) else 'w+', np.uint8, (H, W))
def tile(z, r, c): return Image.open(io.BytesIO(urllib.request.urlopen(URL % (z, r, c), timeout=30).read())).convert('L')
def get(rc):
    r, c = rc; v = a[r * T:r * T + T, c * T:c * T + T]
    if v[::7, ::7].any(): return 0
    for k in range(4):
        try: v[:] = np.asarray(tile(L, r, c)); return 0
        except Exception as e: err = e; time.sleep(1 + k)
    # A few tiles are damaged on the server: rebuild those from the next level down.
    n = 0
    for i in range(4):
        y, x = i // 2 * 256, i % 2 * 256
        try: v[y:y + 256, x:x + 256] = np.asarray(tile(L + 1, 2 * r + i // 2, 2 * c + i % 2).resize((256, 256), Image.BOX))
        except Exception as e: n += 1; print('missing', r, c, i, e)
    return n
with ThreadPoolExecutor(6) as p: print('missing', sum(p.map(get, [(r, c) for r in range(H // T) for c in range(W // T)])))
a.flush()
