#!/usr/bin/env python3
"""Rebuilds single height tiles that the live server stores damaged, for public/tiles/heights/.

  bake_heights.py <out dir> <level/row/col> ...

Reads only the rows it needs of USGS's 200 m HRSC and MOLA blend, 11 GB, which the server's tiles were cut from.
A tile has 513 x 513 heights spread evenly over 180 / 2^level degrees, packed as metres = R * 256 + G - 10000.
"""
import sys, os, urllib.request
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from PIL import Image
URL = 'https://asc-pds-services.s3.us-west-2.amazonaws.com/mosaic/Mars/HRSC_MOLA_Blend/Mars_HRSC_MOLA_BlendDEM_Global_200mp_v2.tif'
W, H, START, STEP, G = 106694, 53347, 854272, 0.003374120830641, 513      # its size, first byte, degrees per pixel


def rows(a, b):
    """Rows a..b of the file, fetched 100 at a time."""
    def part(r):
        q = urllib.request.Request(URL, headers={'Range': f'bytes={START + r * W * 2}-{START + min(r + 100, b) * W * 2 - 1}'})
        return np.frombuffer(urllib.request.urlopen(q, timeout=100).read(), '<i2').reshape(-1, W)
    with ThreadPoolExecutor(8) as pool: return np.concatenate(list(pool.map(part, range(a, b, 100))))


def cut(level, row, col, get=rows):
    size = 180 / 2 ** level; at = (np.arange(G) + .5) / G * size
    y = (row * size + at) / STEP - .5; x = (col * size + at) / STEP - .5
    a, b = max(0, int(y[0])), min(H, int(y[-1]) + 2); src = get(a, b).astype(np.float32)
    y0 = np.clip(np.floor(y).astype(int), a, b - 2); x0 = np.floor(x).astype(int); fy = (y - y0)[:, None]; fx = x - x0
    p, q = src[y0 - a], src[y0 + 1 - a]; l, r = x0 % W, (x0 + 1) % W
    return (p[:, l] * (1 - fx) + p[:, r] * fx) * (1 - fy) + (q[:, l] * (1 - fx) + q[:, r] * fx) * fy


if __name__ == '__main__':
    for t in sys.argv[2:]:
        h = np.round(cut(*map(int, t.split('/'))) + 10000).astype(int); path = f'{sys.argv[1]}/{t}.webp'
        os.makedirs(os.path.dirname(path), exist_ok=True)
        Image.fromarray(np.dstack([h >> 8, h & 255, h * 0]).astype(np.uint8)).save(path, lossless=True, method=6)
        print(t, h.min() - 10000, h.max() - 10000, os.path.getsize(path))
