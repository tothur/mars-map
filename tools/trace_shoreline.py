#!/usr/bin/env python3
"""Traces the proposed northern ocean's shoreline for public/data/shoreline.json.  trace_shoreline.py <MOLA_DEM_463m.tif> <out.json>
Di Achille & Hynek (2010, doi:10.1038/ngeo891) found that the 17 deltas opening onto the northern lowlands sit near one level, -2540 +/- 177 m.
This draws that level on today's MOLA heights: everything below it that connects to the northern plains, so basins closed off from
them (Hellas, Argyre, most craters) stay out. Output: polygons of [outer ring, holes...], each ring the first point and then steps, in 1/1000 degree, lon lat."""
import sys, json
import numpy as np, tifffile, shapely
from contourpy import contour_generator, FillType
from scipy import ndimage as nd
LEVEL, STEP = -2540, 2                      # metres; pixels averaged, so about 0.9 km
ISLAND, CAP = 3000, 76                      # smallest island kept, km2; ground north of this counts as sea: today's polar cap is younger
FINE = .006                                 # degrees a simplified line may stray, about 350 m
src, out = sys.argv[1:]
page = tifffile.TiffFile(src).pages[0]; h, w = page.shape
raw = np.memmap(src, '<i2', 'r', page.dataoffsets[0], page.shape)
z = np.concatenate([raw[r:r + 1280].reshape(-1, STEP, w // STEP, STEP).mean((1, 3), dtype=np.float32) for r in range(0, h, 1280)]); d = 180 / z.shape[0]
n, k = nd.label(z < LEVEL)
same = {}                                   # areas that meet across 180 degrees
def root(a):
    while a in same: a = same[a]
    return a
for a, b in set(zip(n[:, 0].tolist(), n[:, -1].tolist())):
    if a and b and root(a) != root(b): same[root(a)] = root(b)
sea = np.isin(n, [i for i in range(1, k + 1) if root(i) == root(n[int((90 - 50) / d), int((180 - 30) / d)])])   # Acidalia Planitia
area = (np.cos(np.radians(90 - (np.arange(z.shape[0]) + .5) * d)) * (np.radians(d) * 3389.5) ** 2)[:, None]
print('sea %.1f%% of Mars, %.1f million km2, mean depth %.0f m' % ((sea * area).sum() / 1.4437e8 * 100, (sea * area).sum() / 1e6, ((LEVEL - z) * sea * area).sum() / (sea * area).sum()))
z = np.where((z < LEVEL) & ~sea, LEVEL + 1, z)
z[:int((90 - CAP) / d)] = LEVEL - 1000
z = np.concatenate([z[:, -1:], z, z[:, :1]], 1); z = np.concatenate([z[:1], z, z[-1:]])
lon, lat = -180 + (np.arange(z.shape[1]) - .5) * d, 90 - (np.arange(z.shape[0]) - .5) * d
pts, offs = contour_generator(lon, lat[::-1], z[::-1], fill_type=FillType.OuterOffset).filled(-1e5, LEVEL)
km2 = lambda r: abs(np.sum((r[1:, 0] - r[:-1, 0]) * (np.sin(np.radians(r[1:, 1])) + np.sin(np.radians(r[:-1, 1]))))) / 2 * np.pi / 180 * 3389.5 ** 2
frame, shapes = shapely.box(-180, -90, 180, 90), []
for p, o in zip(pts, offs):
    rings = [p[a:b] for a, b in zip(o[:-1], o[1:])]
    if km2(rings[0]) < ISLAND: continue
    g = shapely.Polygon(rings[0], [r for r in rings[1:] if km2(r) >= ISLAND])
    g = shapely.make_valid(shapely.make_valid(g).simplify(FINE))
    shapes += [q for q in shapely.get_parts(shapely.intersection(g, frame)) if q.geom_type == 'Polygon' and q.area > 1e-5]
def pack(r):
    a = np.round(np.array(r.coords) * 1000).astype(int); s = np.diff(a, axis=0); s = s[(s != 0).any(1)]
    return np.concatenate([a[:1], s]).ravel().tolist()
json.dump([[pack(q.exterior), *map(pack, q.interiors)] for q in shapes], open(out, 'w'), separators=(',', ':'))
print(len(shapes), 'areas', sum(len(q.interiors) for q in shapes), 'islands', sum(shapely.get_num_coordinates(q) for q in shapes), 'points')
