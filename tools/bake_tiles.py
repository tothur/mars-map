#!/usr/bin/env python3
"""Bake the global base pyramids that ship with the app.

  bake_tiles.py elevation <MOLA_DEM_463m.tif> <out dir>   shaded colour relief, z0-6
  bake_tiles.py dem       <MOLA_DEM_463m.tif> <out dir>   raw heights, z0-5
  bake_tiles.py color     <MDIM21_Clr_232m.tif> <out dir>  Viking colour, z0-6
  bake_tiles.py ctx       <ctx.npy> <out dir>             CTX from fetch_ctx.py, z0-6

Add a zoom (e.g. 7) as a fourth argument to bake just that one level, without holding
the whole planet in memory.

Sources are simple-cylindrical, -180..180 E, uncompressed GeoTIFFs from USGS Astrogeology.
Output is Web Mercator. Every zoom is stored as "sheets" of up to 8 x 8 tiles
(2048 px), <zoom>/<sheet x>_<sheet y>.webp, which keeps the file count under 100 a layer.
Heights are packed losslessly as metres = R * 256 + G - 10000.
"""
import sys, os, math
from multiprocessing import Pool
import numpy as np, tifffile
from PIL import Image

KM = 3396190.0
RAMP = [(-8200, '1b1f5e'), (-6000, '24479b'), (-4500, '2f7bb5'), (-3000, '5fb0b3'), (-1500, 'a9cfa6'),
        (0, 'ecdfa9'), (1500, 'e6b566'), (3000, 'd3804a'), (5000, 'b1503a'), (8000, '8a3440'),
        (12000, 'a77a86'), (16000, 'd9c6cb'), (21300, 'ffffff')]
kind, src, out = sys.argv[1:4]
ONE = len(sys.argv) > 4
Z = int(sys.argv[4]) if ONE else 5 if kind == 'dem' else 6
N = 256 << Z
B = 256 if ONE else 512  # rows per work unit: keeps a worker under ~1 GB
if kind == 'ctx':
    raw = np.load(src, 'r')[None]
else:
    pg = tifffile.TiffFile(src).pages[0]
if kind == 'color':
    raw = np.memmap(src, np.uint8, 'r', pg.dataoffsets[0], (3,) + pg.shape[-2:])
elif kind != 'ctx':
    raw = np.memmap(src, '<i2', 'r', pg.dataoffsets[0], pg.shape)[None]
H, W = raw.shape[-2:]


def sample(y0, y1):
    """Bilinear sample of a pre-averaged source for mercator rows y0..y1 -> (bands, rows, N) float32."""
    step = max(1, int(W / N * 0.75 + 0.5))
    ys = np.arange(y0, y1) + .5
    lat = np.degrees(np.arctan(np.sinh(math.pi * (1 - 2 * ys / N))))
    sy = np.clip((90 - lat) / 180 * H / step - .5, 0, H // step - 1.001)
    sx = (np.arange(N) + .5) / N * W / step - .5
    a, b = int(sy.min()), int(sy.max()) + 2
    res = []
    for band in raw:
        c = band[a * step:b * step, :W // step * step].astype(np.float32)
        c = c.reshape(b - a, step, W // step, step).mean((1, 3))
        x0 = np.floor(sx).astype(int); fx = (sx - x0).astype(np.float32); w = c.shape[1]
        i = np.floor(sy).astype(int); fy = (sy - i).astype(np.float32)[:, None]; i -= a
        c = c[:, x0 % w] * (1 - fx) + c[:, (x0 + 1) % w] * fx
        res.append(c[i] * (1 - fy) + c[np.minimum(i + 1, len(c) - 1)] * fy)
    return np.stack(res), np.radians(lat)


def band(k):
    y0, y1 = k * B, min(N, (k + 1) * B)
    if kind == 'color':
        return np.moveaxis(sample(y0, y1)[0], 0, 2).round().astype(np.uint8)
    if kind == 'ctx':
        return sample(y0, y1)[0][0].round().astype(np.uint8)
    if kind == 'dem':
        v = (sample(y0, y1)[0][0] + 10000).round().astype(np.uint16)
        return v
    p0, p1 = max(0, y0 - 1), min(N, y1 + 1)
    e, lat = sample(p0, p1); e = e[0]
    e = np.pad(e, ((p0 == y0, p1 == y1), (0, 0)), 'edge'); lat = lat[y0 - p0:][:y1 - y0]
    px = 2 * math.pi * KM / N * np.cos(lat)[:, None]
    dx = (np.roll(e, -1, 1) - np.roll(e, 1, 1))[1:-1] / (2 * px)
    dy = (e[:-2] - e[2:]) / (2 * px)
    sh = 0
    for az, alt, wt in ((315, 42, .62), (270, 35, .16), (0, 35, .16), (45, 40, .06)):
        a, h = math.radians(az), math.radians(alt); q = 5.0
        lit = (math.sin(h) - q * math.cos(h) * (dx * math.sin(a) + dy * math.cos(a))) / np.sqrt(1 + q * q * (dx * dx + dy * dy))
        sh = sh + wt * np.clip(lit, 0, 1) / math.sin(h)
    e = e[1:-1]; ks = [r[0] for r in RAMP]
    sh = np.clip(sh, .12, 1.75)[..., None]
    rgb = np.stack([np.interp(e, ks, [int(r[1][c:c + 2], 16) / 255 for r in RAMP]) for c in (0, 2, 4)], 2) ** 2.2
    lit = np.where(sh < 1, rgb * sh, 1 - (1 - rgb) * (1 - (sh - 1) * .62))
    return (np.clip(lit, 0, 1) ** (1 / 2.2) * 255).round().astype(np.uint8)


def save(job):
    a, path = job
    os.makedirs(os.path.dirname(path), exist_ok=True)
    if kind == 'dem':
        a = np.stack([a >> 8, a & 255, np.zeros_like(a)], 2).astype(np.uint8)
        Image.fromarray(a).save(path, lossless=True, quality=60, method=4, exact=True)
    else:
        Image.fromarray(a).save(path, quality=78 if ONE else 84, method=4)


def sheet_row(j):
    rows = np.concatenate([band(k) for k in range(j * 2048 // B, (j + 1) * 2048 // B)])
    for x in range(0, N, 2048): save((rows[:, x:x + 2048], f'{out}/{Z}/{x // 2048}_{j}.webp'))


if __name__ == '__main__':
    if ONE:
        with Pool(3) as p: list(p.imap_unordered(sheet_row, range(N // 2048)))
        sys.exit()
    with Pool(3) as p:
        world = None
        for k, rows in enumerate(p.imap(band, range(N // B))):
            if world is None: world = np.empty((N,) + rows.shape[1:], rows.dtype)
            world[k * B:(k + 1) * B] = rows
        for z in range(Z, -1, -1):
            n = len(world); s = min(2048, n)
            jobs = ((world[y:y + s, x:x + s], f'{out}/{z}/{x // s}_{y // s}.webp') for y in range(0, n, s) for x in range(0, n, s))
            list(p.imap_unordered(save, jobs))
            if z:
                t = np.uint32 if world.dtype == np.uint16 else np.uint16
                world = ((world[::2, ::2].astype(t) + world[1::2, ::2] + world[::2, 1::2] + world[1::2, 1::2] + 2) // 4).astype(world.dtype)
