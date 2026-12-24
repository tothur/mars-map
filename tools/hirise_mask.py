#!/usr/bin/env python3
"""Finds where NASA Trek's wide mosaics hold real HiRISE, not CTX or HRSC filler.  hirise_mask.py jezero|gale <cache dir> <out.png>
Fetches its tiles at 5 or 2.5 m per pixel and measures sharpness in 160 m cells. Red: sharp part of the wide mosaic; green: any HiRISE."""
import sys, os, subprocess
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from PIL import Image
from scipy import ndimage as nd
TREK = 'https://trek.nasa.gov/tiles/Mars/EQ/%s/1.0.0/default/default028mm/%d/%d/%d.png'
# wide: the mosaic to look at; whole: one that is HiRISE throughout. x, y: first and last level 13 column and row, as `mask` in public/sources.js
SITES = {
  'jezero': dict(wide='NES_JEZ_MID_Visible_Mosaic_HiRISE_CTX_HRSC_GCS_MARS_07-10-2018', whole='JEZ_hirise_soc_006_orthoMosaic_25cm_Eqc_latTs0_lon0_first_dd', x=(11686, 11729), y=(3245, 3295), level=13, over=.62, smooth=7),
  'gale': dict(wide='curiosity_hirise_mosaic', whole=None, x=(14432, 14460), y=(4289, 4320), level=14, over=.54, smooth=5) }
site, cache, out = sys.argv[1:]; site = SITES[site]; LEVEL = site['level']; k = 2 ** (LEVEL - 13); CELL = 32 * k
X0, X1, Y0, Y1 = site['x'][0] * k, site['x'][1] * k + k - 1, site['y'][0] * k, site['y'][1] * k + k - 1; os.makedirs(cache, exist_ok=True)

def tile(name, x, y):
    f = f"{cache}/{name[:3]}{LEVEL if LEVEL > 13 else ''}_{x}_{y}.png"
    if not os.path.exists(f):
        r = subprocess.run(['curl', '-s', '-m', '30', '--retry', '2', '-o', f + '.part', '-w', '%{http_code}', TREK % (name, LEVEL, y, x)], capture_output=True, text=True)
        if r.stdout not in ('200', '404') or r.returncode: raise SystemExit(f'{name[:3]} {x} {y}: {r.stdout}')
        os.rename(f + '.part', f) if r.stdout == '200' else open(f, 'wb').close()
    return np.asarray(Image.open(f).convert('RGBA')) if os.path.getsize(f) else np.zeros((256, 256, 4), np.uint8)

def mosaic(name):
    at = [(x, y) for y in range(Y0, Y1 + 1) for x in range(X0, X1 + 1)]
    a = np.zeros(((Y1 - Y0 + 1) * 256, (X1 - X0 + 1) * 256, 2), np.uint8)
    with ThreadPoolExecutor(10) as pool:
        for (x, y), t in zip(at, pool.map(lambda p: tile(name, *p), at)): a[(y - Y0) * 256:(y - Y0 + 1) * 256, (x - X0) * 256:(x - X0 + 1) * 256] = t[..., ::3]
    return a[..., 0].astype(np.float32), a[..., 1] == 255

cells = lambda z: z.reshape(z.shape[0] // CELL, CELL, z.shape[1] // CELL, CELL).mean((1, 3))
grey, solid = mosaic(site['wide']); s3 = nd.uniform_filter(grey, 3)
sharp = np.sqrt(cells((grey - s3) ** 2) / (cells((s3 - nd.uniform_filter(grey, 9)) ** 2) + .3))   # finest detail against coarser detail
m = (nd.median_filter(sharp, site['smooth']) > site['over']) & (cells(solid.astype(np.float32)) > .99)
for keep in (lambda v: v, lambda v: ~v):                  # drop specks, then pinholes
    n, k = nd.label(keep(m)); size = nd.sum_labels(np.ones_like(n), n, np.arange(k + 1)); small = (size < 300)[n] & (n > 0)
    m = np.where(small, ~m, m)
m = nd.binary_erosion(m, iterations=1)
whole = cells(mosaic(site['whole'])[1].astype(np.float32)) > .99 if site['whole'] else np.zeros_like(m)
soft = np.clip(nd.gaussian_filter(m.astype(np.float32), 1) * 2 - 1, 0, 1)      # fades to nothing inside the edge
Image.fromarray(np.dstack([soft * 255, (m | whole) * 255, np.zeros_like(soft)]).astype(np.uint8)).save(out, optimize=True)
print(m.shape, 'wide %.0f%%, any %.0f%% of the box' % (m.mean() * 100, (m | whole).mean() * 100), os.path.getsize(out), 'bytes')
