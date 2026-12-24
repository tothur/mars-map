#!/usr/bin/env python3
"""Render the app icons from the shipped Color and Elevation tiles.  make_icon.py <public dir>"""
import sys, os
import numpy as np
from PIL import Image, ImageFilter
pub = sys.argv[1]; N = 2048; LON, LAT = np.radians(-72), np.radians(-4)
tex = [np.concatenate([np.concatenate([np.asarray(Image.open(f'{pub}/tiles/{l}/4/{x}_{y}.webp').convert('RGB')) for x in (0, 1)], 1) for y in (0, 1)]) / 255. for l in ('color', 'elevation')]

def draw(radius):
    g = (np.arange(N) + .5) / N * 2 - 1; X, Y = np.meshgrid(g, -g); r = np.hypot(X, Y) / radius
    x, y = X / radius, Y / radius; z = np.sqrt(np.clip(1 - r * r, 0, 1))
    lat = np.arcsin(np.clip(y * np.cos(LAT) + z * np.sin(LAT), -1, 1)); lon = LON + np.arctan2(x, z * np.cos(LAT) - y * np.sin(LAT))
    H = tex[0].shape[0]; u = ((lon / (2 * np.pi) + .5) % 1 * H).astype(int) % H
    v = np.clip((.5 - np.arcsinh(np.tan(np.clip(lat, -1.48, 1.48))) / (2 * np.pi)) * H, 0, H - 1).astype(int)
    col, ele = tex[0][v, u], tex[1][v, u]
    grey = col.mean(2, keepdims=True); base = np.clip(grey + (col - grey) * 1.9, 0, 1) * np.array([1.42, 1.02, .82])
    base = base * .78 + ele * np.array([.34, .2, .13])
    lit = np.clip(x * -.5 + y * .55 + z * .67, 0, 1)[..., None]
    ball = np.clip(base * (.05 + 1.22 * lit ** .85), 0, 1)
    ball += np.clip(r - .8, 0, 1)[..., None] ** 1.6 * lit * np.array([2.4, 4.1, 5.4])            # dusk-blue air along the lit limb
    d = np.clip(1 - np.hypot(X + .35, Y - .4) / 1.9, 0, 1)[..., None]
    sky = np.array([.035, .022, .045]) + d ** 2 * np.array([.26, .13, .12])
    side = np.clip((-x * .62 + y * .68) / np.maximum(r, .01) * .5 + .5, 0, 1)[..., None]
    sky = sky + np.exp(-np.clip(r - 1, 0, 9) * 13)[..., None] * side ** 2 * np.array([.4, .62, .82])
    a = np.clip((1 - r) * N * radius / 2 + .5, 0, 1)[..., None]
    return Image.fromarray((np.clip(sky * (1 - a) + ball * a, 0, 1) * 255).astype(np.uint8))

os.makedirs(f'{pub}/icons', exist_ok=True)
full, safe = draw(.80), draw(.66)                                                          # maskable: art stays inside the 80% circle
for im, name, s in ((full, 'apple-touch-icon', 180), (full, 'icon-192', 192), (full, 'icon-512', 512), (full, 'icon-1024', 1024), (safe, 'maskable-512', 512), (full, 'favicon-32', 32)):
    im.resize((s, s), Image.LANCZOS).filter(ImageFilter.UnsharpMask(.6, 60, 0)).save(f'{pub}/icons/{name}.png', optimize=True)
