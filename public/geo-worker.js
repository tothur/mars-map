// Turns latitude/longitude tiles, pictures or heights, into Web Mercator tiles.
// Column x is shared: a mercator tile at zoom z spans exactly the width of a source tile at level z - 1.
// Only rows differ, so each output row is a blend of two source rows.
const S = 512, cache = new Map(), closeups = new Map(), live = new Map();

// The server fails on about one tile in 75, every time, and without the header that lets a page see why: it looks like a lost connection.
// So one more try, then null: the tile is mended like a damaged one. But if nothing at all gets through, it is the connection, and that is an error.
let lost = 0, room = 72;
async function pull(url) {
  for (let turn = 0; ; turn++) {
    try { const r = await fetch(url); lost = 0; return r; } catch (e) {
      if (++lost > 8 || navigator.onLine === false) throw e;
      if (turn) return null;
      await new Promise(r => setTimeout(r, 400));
    }
  }
}

function load(base, level, row, col, read, join, store = cache, end = '') {
  const url = `${base}${level}/${row}/${col}${end}`, cache = store;
  let p = cache.get(url);
  if (p) cache.delete(url);
  else if (read === heightGrid.read) p = heightTile(base, level, row, col);
  else if (base.includes('/CTX1/')) p = ctxTile(base, level, row, col);
  else p = fetch(url).then(async r => {
    if (r.status === 404) return null;                       // nothing there
    if (!r.ok) throw new Error('HTTP ' + r.status);
    try { return await read(r); } catch (e) {
      if (!join) throw e;
      // A few tiles are stored damaged on the server: rebuild those from the four finer ones.
      const four = await Promise.all([0, 1, 2, 3].map(i => fetch(`${base}${level + 1}/${2 * row + (i >> 1)}/${2 * col + (i & 1)}`).then(q => { if (!q.ok) throw new Error('damaged tile'); return read(q); })));
      return join(four);
    }
  });
  cache.set(url, p);
  p.catch(() => cache.delete(url));
  if (cache.size > (store === closeups ? 160 : room)) cache.delete(cache.keys().next().value);
  return p;
}

const picture = {
  async read(r) {
    const b = await createImageBitmap(await r.blob());
    const g = new OffscreenCanvas(S, S).getContext('2d', { willReadFrequently: true });
    g.drawImage(b, 0, 0, S, S); b.close();
    return g.getImageData(0, 0, S, S).data;
  },
  join(four) {
    const o = new Uint8ClampedArray(S * S * 4);
    for (let y = 0, k = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const h = S / 2, t = four[(y >= h) * 2 + (x >= h)], i = ((y % h) * 2 * S + (x % h) * 2) * 4;
      for (let c = 0; c < 4; c++, k++) o[k] = (t[i + c] + t[i + c + 4] + t[i + c + S * 4] + t[i + c + S * 4 + 4]) / 4;
    }
    return o;
  },
  // The quarter of a coarser tile that this one covers, drawn finer
  part(p, row, col) {
    const o = new Uint8ClampedArray(S * S * 4), at = i => { const v = Math.min(S - 1.001, Math.max(0, i / 2 - .25)); return [Math.floor(v), v % 1]; };
    for (let y = 0, k = 0; y < S; y++) {
      const [v, f] = at(y + (row & 1) * S), a = v * S, b = a + S;
      for (let x = 0; x < S; x++) { const [u, g] = at(x + (col & 1) * S); for (let c = 0; c < 4; c++, k++) o[k] = (p[(a + u) * 4 + c] * (1 - g) + p[(a + u + 1) * 4 + c] * g) * (1 - f) + (p[(b + u) * 4 + c] * (1 - g) + p[(b + u + 1) * 4 + c] * g) * f; }
    }
    return o;
  }
};

// ---- CTX: the server's store is damaged here too. At levels 5, 8 and 9 up to a third of the tiles are cut off, and more show another
// place. So those down to level 10 are compared with the CTX the app ships (1.3 km a pixel). Sound ones match it almost everywhere.
const greys = new Map(), WIDE = 16384, SIDE = 2048;
function grey(x, y) {
  const name = `${x}_${y}`;
  let p = greys.get(name);
  if (p) greys.delete(name);
  else p = fetch(`tiles/ctx/6/${name}.webp`).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.blob(); }).then(b => createImageBitmap(b)).then(b => {
    const g = new OffscreenCanvas(SIDE, 256).getContext('2d', { willReadFrequently: true }), o = new Uint8Array(SIDE * SIDE);
    for (let t = 0, k = 0; t < SIDE; t += 256) { g.drawImage(b, 0, -t); const d = g.getImageData(0, 0, SIDE, 256).data; for (let i = 0; i < d.length; i += 4) o[k++] = d[i]; }
    b.close(); return o;
  });
  greys.set(name, p); p.catch(() => greys.delete(name));
  if (greys.size > 4) greys.delete(greys.keys().next().value);
  return p;
}
async function fits(p, level, row, col) {
  const size = 180 / 2 ** level, spots = [], need = new Map();
  for (let j = 0; j < 16; j++) for (let i = 0; i < 16; i++) {
    const lat = 90 - (row + (j + .5) / 16) * size; if (Math.abs(lat) > 84.9) continue;
    const X = (col + (i + .5) / 16) * size / 360 * WIDE - .5, Y = (.5 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI / 2) * WIDE - .5, x = Math.floor(X), y = Math.floor(Y), f = X - x, g = Y - y;
    let sum = 0; for (let v = 1; v < 32; v += 3) for (let u = 1; u < 32; u += 3) sum += p[((j * 32 + v) * S + i * 32 + u) * 4];
    const four = [[x, y, (1 - f) * (1 - g)], [x + 1, y, f * (1 - g)], [x, y + 1, (1 - f) * g], [x + 1, y + 1, f * g]].map(([a, b, w]) => {
      a = (a + WIDE) % WIDE; const sx = a >> 11, sy = b >> 11, key = sx * 8 + sy; if (!need.has(key)) need.set(key, grey(sx, sy)); return [key, (b & 2047) * SIDE + (a & 2047), w];
    });
    spots.push([(j >> 1) * 8 + (i >> 1), sum / 121, four]);
  }
  const got = new Map(); try { for (const [k, v] of need) got.set(k, await v); } catch { return true; }
  const a = new Float64Array(64), b = new Float64Array(64), n = new Uint8Array(64);
  for (const [k, v, four] of spots) { a[k] += v; n[k]++; for (const [key, i, w] of four) b[k] += got.get(key)[i] * w; }
  const off = []; let N = 0, sa = 0, sb = 0, aa = 0, bb = 0, ab = 0;
  for (let k = 0; k < 64; k++) if (n[k]) { const u = a[k] / n[k], v = b[k] / n[k]; off.push(Math.abs(u - v)); N++; sa += u; sb += v; aa += u * u; bb += v * v; ab += u * v; }
  if (!N) return true;
  const alike = (N * ab - sa * sb) / Math.sqrt(Math.max(1e-9, (N * aa - sa * sa) * (N * bb - sb * sb)));
  return !(off.sort((x, y) => x - y)[N >> 1] > 6 && alike < .8);
}
// Levels 10 to 12 show other places here and there too. Each is compared with its quarter of the level above, both averaged to 64 by 64
// spots: a sound tile is nearly the same picture.
function matches(p, up, row, col) {
  let a = 0, b = 0, aa = 0, bb = 0, ab = 0; const N = 4096, X = (col & 1) * 256, Y = (row & 1) * 256;
  for (let j = 0; j < 64; j++) for (let i = 0; i < 64; i++) {
    let u = 0, v = 0;
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) u += p[((j * 8 + y) * S + i * 8 + x) * 4];
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) v += up[((Y + j * 4 + y) * S + X + i * 4 + x) * 4];
    u /= 64; v /= 16; a += u; b += v; aa += u * u; bb += v * v; ab += u * v;
  }
  a /= N; b /= N; const sa = Math.sqrt(Math.max(0, aa / N - a * a)), sb = Math.sqrt(Math.max(0, bb / N - b * b)), alike = (ab / N - a * b) / (sa * sb + 1e-6);
  return alike > .5 || (Math.abs(a - b) < 3 && Math.max(sa, sb) < 3);      // bland ground has too little to compare, and a slip does not show there
}
async function ctxTile(base, level, row, col) {
  const sound = async (l, r, c) => {
    const q = await pull(`${base}${l}/${r}/${c}`);
    if (q?.status === 404) return null;
    if (q?.ok) { let p; try { p = await picture.read(q); } catch { } if (p && (l > 10 || await fits(p, l, r, c))) return p; }
    if (l > 9) return null;
    const four = await Promise.all([0, 1, 2, 3].map(i => sound(l + 1, 2 * r + (i >> 1), 2 * c + (i & 1))));
    return four.every(Boolean) ? picture.join(four) : null;
  };
  const above = () => load(base, level - 1, row >> 1, col >> 1, picture.read, picture.join);
  const [p, over] = await Promise.all([sound(level, row, col), level > 9 ? above().catch(() => null) : null]);
  if (level < 6 || (p && (!over || matches(p, over, row, col)))) return p;
  const up = over || await above();                          // softer, but the right place
  return up && picture.part(up, row, col);
}

// ---- Color from zoom 6 on: CTX has the detail, Viking the color. Both are averaged over cells, and how they differ there, blended from
// cell to cell, turns CTX's grey into Viking's color and brightness. The cells are 20 km wide: smaller ones would paint Viking's sunlit
// and shaded slopes over CTX, where the sun stood elsewhere. Near the poles that would mix ice and ground, so Viking stays as it is
// there until zoom 9, and then the cells are 2.6 km.
const WIDE_CELLS = { from: 5, cell: 32 }, FINE_CELLS = { from: 7, cell: 16 }, FROM = WIDE_CELLS.from, tones = new Map(), USUAL = [1.22, .92, .86];
function tone(cells, viking, ctx, row, col) {
  const { from, cell } = cells, wide = cells === WIDE_CELLS, name = `${from}/${row}/${col}`, across = S / cell;
  let p = tones.get(name);
  if (p) tones.delete(name);
  else p = Promise.all([load(viking, from, row, col, picture.read, picture.join), load(ctx, from, row, col, picture.read, picture.join)]).then(([v, g]) => {
    const o = new Float32Array(across * across * 3);
    if (!v || !g) throw new Error('no color');
    for (let j = 0, k = 0; j < across; j++) for (let i = 0; i < across; i++, k += 3) {
      const t = [0, 0, 0]; let l = 0, all = 1e-6;
      for (let y = 0; y < cell; y++) for (let x = 0; x < cell; x++) {
        const q = ((j * cell + y) * S + i * cell + x) * 4, m = (v[q] + v[q + 1] + v[q + 2]) / 3;
        if (g[q + 3] < 255) continue;                                              // CTX has gaps
        const w = wide ? Math.min(1, Math.max(.02, (m - 15) / 45)) * Math.min(1, Math.max(.02, (190 - m) / 50)) : 1;   // slopes in glare or shadow say little about the ground's color
        l += g[q] * w; all += w; for (let c = 0; c < 3; c++) t[c] += v[q + c] * w;
      }
      const mean = (t[0] + t[1] + t[2]) / 3 / all, light = Math.min(1.7, Math.max(.45, (mean / Math.max(8, l / all)) ** (wide ? .85 : .6)));   // small cells gently: the sun again
      const sure = Math.min(1, Math.max(0, (mean - 15) / 55));                     // Viking's deep shadow has no true color: take the usual one there
      for (let c = 0; c < 3; c++) o[k + c] = light * (t[c] / all / Math.max(1, mean) * sure + USUAL[c] * (1 - sure));
    }
    return o;
  });
  tones.set(name, p); p.catch(() => tones.delete(name));
  if (tones.size > 64) tones.delete(tones.keys().next().value);
  return p;
}
// Colors the grey pixels `o`, each row as much as `share` says
async function apply(cells, o, share, level, x, at, viking, ctx) {
  const { from, cell } = cells, across = S / cell, bits = Math.log2(across), rest = across - 1;
  const k = across / S / 2 ** (level - from), cols = across * 2 ** (from + 1), rows = across * 2 ** from, left = (x * S + .5) * k - .5;
  const x0 = Math.floor(left), y0 = Math.max(0, Math.floor((at[0] + .5) * k - .5)), w = Math.floor(left + (S - 1) * k) + 2 - x0, h = Math.min(rows - 1, Math.floor((at[S - 1] + .5) * k - .5) + 1) - y0 + 1;
  const near = new Float32Array(w * h * 3), need = new Map(), out = new Float32Array(S * S * 3);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const c = (x0 + i + cols) % cols, r = y0 + j, name = (r >> bits) + '/' + (c >> bits); if (!need.has(name)) need.set(name, tone(cells, viking, ctx, r >> bits, c >> bits)); }
  const got = new Map(await Promise.all([...need].map(async ([n, p]) => [n, await p])));
  for (let j = 0, q = 0; j < h; j++) for (let i = 0; i < w; i++) { const c = (x0 + i + cols) % cols, r = y0 + j, t = got.get((r >> bits) + '/' + (c >> bits)), m = ((r & rest) * across + (c & rest)) * 3; near[q++] = t[m]; near[q++] = t[m + 1]; near[q++] = t[m + 2]; }
  for (let r = 0; r < S; r++) {
    if (!share[r]) continue;
    const Y = Math.min(h - 1, Math.max(0, (at[r] + .5) * k - .5 - y0)), v = Math.min(h - 2, Math.floor(Y)), f = h > 1 ? Y - v : 0, a0 = Math.max(0, v) * w * 3, b0 = h > 1 ? a0 + w * 3 : a0;
    for (let c = 0; c < S; c++) {
      const X = left + c * k - x0, u = Math.floor(X), g = X - u, a = a0 + u * 3, b = b0 + u * 3, q = r * S + c, l = o[q * 4] * share[r];
      for (let n = 0; n < 3; n++) out[q * 3 + n] = l * ((near[a + n] * (1 - g) + near[a + n + 3] * g) * (1 - f) + (near[b + n] * (1 - g) + near[b + n + 3] * g) * f);
    }
  }
  return out;
}
async function colorize({ data: o }, level, x, at, viking, ctx, draw) {
  const rows = S * 2 ** level, ice = Float32Array.from(at, v => Math.min(1, Math.max(0, (Math.abs(90 - (v + .5) / rows * 180) - 76) / 2))), wide = ice.map(v => 1 - v), late = level < FINE_CELLS.from + 1;
  const [a, b, plain] = await Promise.all([
    wide.some(Boolean) && apply(WIDE_CELLS, o, wide, level, x, at, viking, ctx),
    !late && ice.some(Boolean) && apply(FINE_CELLS, o, ice, level, x, at, viking, ctx),
    late && ice.some(Boolean) && draw(viking)
  ]);
  for (let r = 0, k = 0, q = 0; r < S; r++) for (let c = 0; c < S; c++, q += 4) {
    for (let n = 0; n < 3; n++, k++) o[q + n] = (a ? a[k] : 0) + (b ? b[k] : 0) + (plain ? plain.data[q + n] * ice[r] : 0);
    if (plain && ice[r] === 1) o[q + 3] = 255;
  }
}

// ---- Heights: the same colors and lighting as shade() in tools/bake_tiles.py
const G = 513;                                              // samples along a height tile, spread evenly over it
let tint;                                                    // linear red, green, blue for every 10 m from -8200 m
function setRamp(ramp) {
  tint = new Float32Array(2952 * 3);
  const rgb = ramp.map(([, c]) => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16) / 255));
  for (let i = 0, k = 0; i < 2952; i++) {
    const m = i * 10 - 8200;
    while (k < ramp.length - 2 && m > ramp[k + 1][0]) k++;
    const f = Math.min(1, (m - ramp[k][0]) / (ramp[k + 1][0] - ramp[k][0]));
    for (let c = 0; c < 3; c++) tint[i * 3 + c] = (rgb[k][c] + (rgb[k + 1][c] - rgb[k][c]) * f) ** 2.2;
  }
}
const gamma = Uint8ClampedArray.from({ length: 4097 }, (_, i) => (i / 4096) ** (1 / 2.2) * 255 + .5);
const LIGHTS = [[315, 42, .62], [270, 35, .16], [0, 35, .16], [45, 40, .06]].map(([a, h, w]) => {
  a *= Math.PI / 180; h *= Math.PI / 180;
  return [Math.sin(h), 5 * Math.cos(h) * Math.sin(a), 5 * Math.cos(h) * Math.cos(a), w / Math.sin(h)];   // slopes exaggerated 5 times
});

const heightGrid = {
  async read(r) {
    if (!self.Lerc) importScripts('vendor/lerc.min.js');
    const t = Lerc.decode(await r.arrayBuffer()), p = t.pixels[0];
    if (t.width !== G || t.height !== G) throw new Error('unexpected height tile');
    for (let i = 0; i < p.length; i++) if (!(p[i] > -20000)) p[i] = i % G > 1 ? 2 * p[i - 1] - p[i - 2] : i >= G ? p[i - G] : 0;   // the column at 180 degrees is empty
    return p;
  },
  // The quarter of a coarser tile that this one covers, drawn finer
  part(p, row, col) {
    const o = new Float32Array(G * G), at = i => { const v = Math.min(G - 1.001, Math.max(0, i / 2 - .25)); return [Math.floor(v), v % 1]; };
    for (let y = 0, k = 0; y < G; y++) {
      const [v, f] = at(y + (row & 1) * G), a = v * G, b = a + G;
      for (let x = 0; x < G; x++, k++) { const [u, g] = at(x + (col & 1) * G); o[k] = (p[a + u] * (1 - g) + p[a + u + 1] * g) * (1 - f) + (p[b + u] * (1 - g) + p[b + u + 1] * g) * f; }
    }
    return o;
  },
  join(four) {
    const o = new Float32Array(G * G);
    for (let y = 0, k = 0; y < G; y++) for (let x = 0; x < G; x++, k++) {
      let sum = 0;
      for (const v of [2 * y, 2 * y + 1]) for (const u of [2 * x, 2 * x + 1]) sum += four[(v >= G) * 2 + (u >= G)][v % G * G + u % G];
      o[k] = sum / 4;
    }
    return o;
  }
};

// The server's store is damaged: some tiles hold another place's heights, some do not open at all. So every tile is compared
// with the heights the app ships (10 km a pixel). Good ones differ by 30 m or so, up to 140 m on the coarser levels; wrong ones by 200 m to kilometres.
const R = 2048; let known, mended = new Set();
const guide = () => known ||= fetch('tiles/dem/3/0_0.webp').then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.blob(); })
  .then(b => createImageBitmap(b, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' })).then(b => {
    const g = new OffscreenCanvas(R, 256).getContext('2d', { willReadFrequently: true }), o = new Int16Array(R * R);
    for (let y = 0; y < R; y += 256) { g.drawImage(b, 0, -y); const d = g.getImageData(0, 0, R, 256).data; for (let i = 0, k = y * R; i < d.length; i += 4) o[k++] = d[i] * 256 + d[i + 1] - 10000; }
    b.close(); return o;
  }).catch(e => { known = null; throw e; });
async function belongs(p, level, row, col) {
  const ref = await guide().catch(() => null), size = 180 / 2 ** level, off = [];
  if (!ref) return true;
  for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) {
    const lat = 90 - (row + (j + .5) / 8) * size; if (Math.abs(lat) > 84) continue;      // the shipped map ends at 85 degrees
    const X = (col + (i + .5) / 8) * size / 360 * R - .5, Y = (.5 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI / 2) * R - .5;
    const x = Math.floor(X), y = Math.floor(Y), f = X - x, g = Y - y, a = y * R, b = a + R, x0 = (x + R) % R, x1 = (x + 1) % R;
    let sum = 0; for (let v = 0; v < 64; v += 4) for (let u = 0; u < 64; u += 4) sum += p[(j * 64 + v) * G + i * 64 + u];
    off.push(Math.abs(sum / 256 - (ref[a + x0] * (1 - f) + ref[a + x1] * f) * (1 - g) - (ref[b + x0] * (1 - f) + ref[b + x1] * f) * g));
  }
  return !off.length || off.sort((a, b) => a - b)[off.length >> 1] < (level > 5 ? 150 : 400);
}
async function heightTile(base, level, row, col) {
  const get = async (l, r, c) => {
    const name = `${l}/${r}/${c}`;
    if (mended.has(name)) {                                   // rebuilt from the original by tools/bake_heights.py
      const q = await fetch(`tiles/heights/${name}.webp`);
      if (q.ok) {
        const b = await createImageBitmap(await q.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }), g = new OffscreenCanvas(G, G).getContext('2d', { willReadFrequently: true });
        g.drawImage(b, 0, 0); b.close();
        const d = g.getImageData(0, 0, G, G).data; return Float32Array.from({ length: G * G }, (_, i) => d[i * 4] * 256 + d[i * 4 + 1] - 10000);
      }
    }
    const q = await pull(base + name);
    if (!q) return undefined;
    if (q.status === 404) return null;
    if (!q.ok) throw new Error('HTTP ' + q.status);
    let p; try { p = await heightGrid.read(q); } catch { }
    return p && await belongs(p, l, r, c) ? p : undefined;
  };
  const p = await get(level, row, col);
  if (p !== undefined) return p;
  if (level < 7) {                                            // sharper: from the four finer tiles, if those are sound
    const four = await Promise.all([0, 1, 2, 3].map(i => get(level + 1, 2 * row + (i >> 1), 2 * col + (i & 1)).catch(() => null)));
    if (four.every(Boolean)) return heightGrid.join(four);
  }
  const up = level > 3 && await load(base, level - 1, row >> 1, col >> 1, heightGrid.read, heightGrid.join);
  if (!up) throw new Error('damaged tile');
  return heightGrid.part(up, row, col);
}

// One pixel more on every side, from the tiles beside this one, so that the light falls the same on both sides of an edge
async function relief(id, z, x, y, base) {
  const n = 2 ** z, level = z - 1, rows = G * 2 ** level, W = S + 2, at = new Float64Array(W), ground = new Float64Array(S);
  for (let r = 0; r < W; r++) {
    const lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * (y + (r - .5) / S) / n)));
    at[r] = Math.min(rows - 1.001, Math.max(0, (.5 - lat / Math.PI) * rows - .5));
    if (r && r <= S) ground[r - 1] = 2 * Math.PI * 3396190 / (S * n) * Math.cos(lat);                       // metres per output pixel
  }
  const first = Math.floor(at[0] / G), inner = Math.floor(at[1] / G), last = Math.floor((at[S] + 1) / G), end = Math.floor((at[W - 1] + 1) / G);
  const column = (col, must) => Promise.all(Array.from({ length: end - first + 1 }, (_, i) => {
    const p = load(base, level, first + i, (col + n) % n, heightGrid.read, heightGrid.join);
    return must && first + i >= inner && first + i <= last ? p : p.catch(() => null);
  }));
  const [west, src, east] = await Promise.all([column(x - 1), column(x, true), column(x + 1)]);
  if (!live.has(id)) return null;
  for (let i = inner; i <= last; i++) if (!src[i - first]) throw new Error('no heights');
  const e = new Float32Array(W * W);
  for (let r = 0, k = 0; r < W; r++) {
    const v = Math.floor(at[r]), f = at[r] - v, t = Math.floor(v / G) - first, d = Math.floor((v + 1) / G) - first, i = v % G * G, j = (v + 1) % G * G;
    for (let c = 0; c < W; c++, k++) {
      const u = (c - .5) * G / S - .5 + (c ? c > S ? -G : 0 : G), w = Math.min(G - 2, Math.max(0, Math.floor(u))), g = u - w, side = c ? c > S ? east : src : west, a = side[t], b = side[d];
      e[k] = a && b ? (a[i + w] * (1 - g) + a[i + w + 1] * g) * (1 - f) + (b[j + w] * (1 - g) + b[j + w + 1] * g) * f : NaN;
    }
  }
  // Nothing beside it: carry the slope on
  for (let i = 0; i < W; i++) for (const [k, d] of [[i * W, 1], [i * W + W - 1, -1], [i, W], [(W - 1) * W + i, -W]]) if (isNaN(e[k])) e[k] = 2 * e[k + d] - e[k + 2 * d];
  const out = new ImageData(S, S), o = out.data;
  for (let r = 0, q = 0; r < S; r++) {
    const per = 1 / (2 * ground[r]);
    for (let c = 0, k = (r + 1) * W + 1; c < S; c++, k++, q += 4) {
      const dx = (e[k + 1] - e[k - 1]) * per, dy = (e[k - W] - e[k + W]) * per, len = Math.sqrt(1 + 25 * (dx * dx + dy * dy));
      let s = 0;
      for (const [h, ax, ay, w] of LIGHTS) s += w * Math.min(1, Math.max(0, (h - ax * dx - ay * dy) / len));
      s = Math.min(1.75, Math.max(.12, s));
      const m = Math.min(2951, Math.max(0, Math.round((e[k] + 8200) / 10))) * 3, lift = 1 - (s - 1) * .62;
      for (let n = 0; n < 3; n++) { const v = tint[m + n]; o[q + n] = gamma[(s < 1 ? v * s : 1 - (1 - v) * lift) * 4096 | 0]; }
      o[q + 3] = 255;
    }
  }
  return createImageBitmap(out);
}

// Bare heights for the 3D terrain: 256 px, metres = red * 256 + green - 10000 like the shipped ones. Two tiles span one of the server's.
async function terrain(id, z, x, y, base) {
  const T = 256, n = 2 ** z, level = z - 2, rows = G * 2 ** level, at = new Float64Array(T);
  for (let r = 0; r < T; r++) at[r] = Math.min(rows - 1.001, Math.max(0, (.5 - Math.atan(Math.sinh(Math.PI * (1 - 2 * (y + (r + .5) / T) / n))) / Math.PI) * rows - .5));
  const first = Math.floor(at[0] / G), last = Math.floor((at[T - 1] + 1) / G);
  const src = await Promise.all(Array.from({ length: last - first + 1 }, (_, i) => load(base, level, first + i, x >> 1, heightGrid.read, heightGrid.join)));
  if (!live.has(id)) return null;
  if (src.some(s => !s)) throw new Error('no heights');
  const out = new ImageData(T, T), o = out.data;
  for (let r = 0, k = 0; r < T; r++) {
    const v = Math.floor(at[r]), f = at[r] - v, a = src[Math.floor(v / G) - first], b = src[Math.floor((v + 1) / G) - first], i = v % G * G, j = (v + 1) % G * G;
    for (let c = 0; c < T; c++, k += 4) {
      const u = Math.min(G - 1.001, ((x & 1) + (c + .5) / T) * G / 2 - .5), w = Math.floor(u), g = u - w;
      const m = Math.round((a[i + w] * (1 - g) + a[i + w + 1] * g) * (1 - f) + (b[j + w] * (1 - g) + b[j + w + 1] * g) * f) + 10000;
      o[k] = m >> 8; o[k + 1] = m & 255; o[k + 3] = 255;
    }
  }
  return createImageBitmap(out);
}

// ---- HiRISE: 256 px tiles from one or more mosaics, the first on top
const C = 256;
async function small(r) {
  const b = await createImageBitmap(await r.blob());
  desk ||= new OffscreenCanvas(C, C).getContext('2d', { willReadFrequently: true });
  desk.clearRect(0, 0, C, C); desk.drawImage(b, 0, 0); b.close();
  return desk.getImageData(0, 0, C, C).data;
}
// A quarter of a tile, twice as large: for a mosaic that ends one level sooner than the pictures around it
function finer(t, row, col) {
  const o = new Uint8ClampedArray(C * C * 4), at = i => { const v = Math.min(C - 1.001, Math.max(0, i / 2 - .25)); return [Math.floor(v), v % 1]; };
  for (let y = 0, k = 0; y < C; y++) {
    const [v, f] = at(y + (row & 1) * C);
    for (let x = 0; x < C; x++) { const [u, g] = at(x + (col & 1) * C), a = (v * C + u) * 4, b = a + C * 4; for (let c = 0; c < 4; c++, k++) o[k] = (t[a + c] * (1 - g) + t[a + 4 + c] * g) * (1 - f) + (t[b + c] * (1 - g) + t[b + 4 + c] * g) * f; }
  }
  return o;
}
const masks = new Map();
let desk;
const readMask = url => fetch(url).then(async r => {
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const b = await createImageBitmap(await r.blob()), g = new OffscreenCanvas(b.width, b.height).getContext('2d');
  g.drawImage(b, 0, 0);
  return g.getImageData(0, 0, b.width, b.height);
});
// Colors a grey tile: red is the grey, green and blue follow from the baked blue-green to red ratio.
async function paint({ data: o }, x, at, level, t) {
  let T = Math.min(level, t.depth), k, left, tops, x0, y0, w, h;
  for (; ; T--) {
    k = 2 ** (T - level); left = (x * C + .5) * k - .5; tops = at.map(v => (v + .5) * k - .5);
    x0 = Math.floor(left / C); y0 = Math.floor(tops[0] / C); w = Math.floor((left + (C - 1) * k + 1) / C) - x0 + 1; h = Math.floor((tops[C - 1] + 1) / C) - y0 + 1;
    if (T < t.depth || !t.fine || (x0 >= t.fine[0] && y0 >= t.fine[1] && x0 + w - 1 <= t.fine[2] && y0 + h - 1 <= t.fine[3])) break;     // the deepest level covers only the middle
  }
  const src = await Promise.all(Array.from({ length: w * h }, (_, i) => load(t.url, T, y0 + Math.floor(i / w), x0 + i % w, small, null, closeups, '.webp?v=' + t.version)));
  // Plain numbers and typed arrays only: a closure per pixel here once cost a gigabyte of garbage on a tilted view.
  const low = Math.log(t.low) / 2.2, span = Math.log(t.high) / 2.2 - low;
  const cols = new Int32Array(C), across = new Float64Array(C);
  for (let c = 0; c < C; c++) { const X = left + c * k; cols[c] = Math.floor(X); across[c] = X - cols[c]; }
  for (let r = 0; r < C; r++) {
    const Y0 = Math.floor(tops[r]), fy = tops[r] - Y0, Y1 = Y0 + 1;
    const up = (Math.floor(Y0 / C) - y0) * w - x0, dn = (Math.floor(Y1 / C) - y0) * w - x0, ru = Y0 % C * C, rd = Y1 % C * C;
    for (let c = 0; c < C; c++) {
      const q = (r * C + c) * 4; if (!o[q + 3]) continue;
      const X0 = cols[c], X1 = X0 + 1, fx = across[c], t0 = Math.floor(X0 / C), t1 = Math.floor(X1 / C), i0 = X0 % C, i1 = X1 % C;
      const a = src[up + t0], b = src[up + t1], d = src[dn + t0], e = src[dn + t1], ia = (ru + i0) * 4, ib = (ru + i1) * 4, id = (rd + i0) * 4, ie = (rd + i1) * 4;
      const tone = ((a ? a[ia] : 0) * (1 - fx) + (b ? b[ib] : 0) * fx) * (1 - fy) + ((d ? d[id] : 0) * (1 - fx) + (e ? e[ie] : 0) * fx) * fy;
      const known = ((a ? a[ia + 1] : 0) * (1 - fx) + (b ? b[ib + 1] : 0) * fx) * (1 - fy) + ((d ? d[id + 1] : 0) * (1 - fx) + (e ? e[ie + 1] : 0) * fx) * fy;
      const ratio = low + tone / 255 * span, grey = o[q] * t.gain;
      o[q] = grey; o[q + 1] = grey * Math.exp(ratio); o[q + 2] = grey * Math.exp(ratio * 1.5); o[q + 3] *= known / 255;
    }
  }
}
// ---- Single HiRISE photos, straight from USGS's public store, around the ready-made mosaics.
// The files are cut into blocks of 512 px at several sizes, so only the blocks in view are fetched. tools/hirise_photos lists them:
// where each photo truly lies (nodes with a shift), how bright the ground is there in CTX, and which photo shows at which cell.
const STORE = 'https://astrogeo-ard.s3.us-west-2.amazonaws.com/mars/mro/hirise/uncontrolled/', B = 512, blocks = new Map(), lists = new Map(), photoSets = new Map();
const keepIn = (store, key, size, make) => {
  let p = store.get(key);
  if (p) store.delete(key); else p = make();
  store.set(key, p); p.catch?.(() => store.delete(key));
  if (store.size > size) store.delete(store.keys().next().value);
  return p;
};
const photoSet = u => keepIn(photoSets, u.list, 9, async () => {
  const [r, i] = await Promise.all([fetch(u.list), readMask(u.map)]); if (!r.ok) throw new Error('HTTP ' + r.status);
  return Object.assign(await r.json(), { map: i });
});
const bytes = (name, from, size) => fetch(`${STORE}${name}/${name}.tif`, { headers: { Range: `bytes=${from}-${from + size - 1}` } }).then(r => { if (r.status !== 206) throw new Error('HTTP ' + r.status); return r.arrayBuffer(); });
function block(photo, size, i) {
  return keepIn(blocks, `${photo.n}/${size}/${i}`, room >> 1, async () => {
    const [at, , count] = photo.sizes[size];
    const { from, long } = await keepIn(lists, photo.n + '/' + size, 60, async () => {
      const b = await bytes(photo.n, at, 12 * count), v = new DataView(b);
      return { from: Float64Array.from({ length: count }, (_, k) => Number(v.getBigUint64(k * 8, true))), long: new Uint32Array(b.slice(8 * count)) };
    });
    if (!long[i]) return null;                                // nothing but border
    const raw = await bytes(photo.n, from[i], long[i]);
    const o = new Uint16Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
    for (let r = 0, k = 0; r < B; r++) { k++; for (let c = 1; c < B; c++, k++) o[k] += o[k - 1]; }     // stored as differences
    // Ground too dark or metal too bright for the file is stored as nothing: small holes take the values at their ends
    for (let r = 0; r < B; r++) for (let k = r * B + 1, end = r * B + B; k < end; k++) if (!o[k] && o[k - 1]) {
      let e = k; while (e < end && !o[e]) e++;
      if (e < end && e - k <= 32) for (let i = k; i < e; i++) o[i] = o[k - 1] + (o[e] - o[k - 1]) * (i - k + 1) / (e - k + 1);
      k = e;
    }
    return o;
  });
}
async function photos(id, x, at, level, u) {
  const set = await photoSet(u), k = 2 ** (13 - level), { width: mw, height: mh, data: map } = set.map, cell = set.cell, step = set.step;
  const X = Float64Array.from({ length: C }, (_, c) => (x * C + c + .5) * k - set.x), Y = at.map(v => (v + .5) * k - set.y), found = new Set();
  const cu = X.map(v => v / cell - .5), cv = Y.map(v => v / cell - .5);
  const which = (r, c) => r < 0 || c < 0 || r >= mh || c >= mw ? 0 : map[(r * mw + c) * 4];
  for (let v = Math.floor(cv[0]); v <= cv[C - 1] + 1; v++) for (let c = Math.floor(cu[0]); c <= cu[C - 1] + 1; c++) found.add(which(v, c));
  found.delete(0); if (!found.size) return null;
  const sum = new Float32Array(C * C), share = new Float32Array(C * C); let lostOnes = 0;
  await Promise.all([...found].map(async no => {
    const p = set.photos[no - 1], { h, w, dy, dx, dark, light } = p, fine = p.turned ? k / p.k * Math.sin(Math.PI * (at[C >> 1] + .5) / (C * 2 ** level)) * 1.1 : k / p.k * 1.01, size = [16, 8, 4, 2, 1].find(q => q <= fine && p.sizes[q]) || 1, across = p.sizes[size][1], down = Math.ceil(p.sizes[size][2] / across);
    const near = (a, i, f, g) => (a[i] * (1 - g) + a[i + 1] * g) * (1 - f) + (a[i + w] * (1 - g) + a[i + w + 1] * g) * f;
    const spot = (r, c) => {                                  // node, and place in the photo at this size
      const gy = Math.min(h - 1.001, Math.max(0, Y[r] / step - p.y)), gx = Math.min(w - 1.001, Math.max(0, X[c] / step - p.x)), i = Math.floor(gy) * w + Math.floor(gx), f = gy % 1, g = gx % 1;
      if (p.turned) return [near(dx, i, f, g) / size - .5, near(dy, i, f, g) / size - .5, i, f, g];      // polar map: the nodes hold the place itself
      return [(X[c] + near(dx, i, f, g) / 20 - p.left) / p.k / size - .5, (Y[r] + near(dy, i, f, g) / 20 - p.top) / p.k / size - .5, i, f, g];
    };
    const ends = [[0, 0], [0, C - 1], [C - 1, 0], [C - 1, C - 1], [C >> 1, 0], [C >> 1, C - 1]].map(q => spot(...q)), lo = n => Math.floor((Math.min(...ends.map(e => e[n])) - 3) / B), hi = n => Math.floor((Math.max(...ends.map(e => e[n])) + 4) / B);
    const c0 = lo(0), r0 = lo(1), wide = hi(0) - c0 + 1;
    let got; try { got = await Promise.all(Array.from({ length: wide * (hi(1) - r0 + 1) }, (_, i) => { const r = r0 + Math.floor(i / wide), c = c0 + i % wide; return r < 0 || c < 0 || r >= down || c >= across ? null : block(p, size, r * across + c); })); } catch { lostOnes++; return; }
    if (!live.has(id)) return;
    const px = (u, v) => { const b = got[((v >> 9) - r0) * wide + (u >> 9) - c0]; return b ? b[(v & 511) * B + (u & 511)] : 0; };
    for (let r = 0, q = 0; r < C; r++) {
      const v0 = Math.floor(cv[r]), fv = cv[r] - v0;
      for (let c = 0; c < C; c++, q++) {
        const u0 = Math.floor(cu[c]), fu = cu[c] - u0;
        let part = 0; if (which(v0, u0) === no) part += (1 - fv) * (1 - fu); if (which(v0, u0 + 1) === no) part += (1 - fv) * fu; if (which(v0 + 1, u0) === no) part += fv * (1 - fu); if (which(v0 + 1, u0 + 1) === no) part += fv * fu;
        if (part < .004) continue;
        const [a, b, i, f, g] = spot(r, c), ua = Math.floor(a), vb = Math.floor(b), ga = a - ua, gb = b - vb;
        const p0 = px(ua, vb), p1 = px(ua + 1, vb), p2 = px(ua, vb + 1), p3 = px(ua + 1, vb + 1); if (!p0 || !p1 || !p2 || !p3) continue;
        const value = ((p0 * (1 - ga) + p1 * ga) * (1 - gb) + (p2 * (1 - ga) + p3 * ga) * gb + p.zero) / near(dark, i, f, g);     // against the ground around it
        sum[q] += part * near(light, i, f, g) * Math.max(.05, 1 + p.contrast * (value - 1)); share[q] += part;
      }
    }
  }));
  if (lostOnes === found.size) throw new Error('no photos');
  return { sum, share };
}
// CTX moved to where the sharp pictures are: the two disagree by up to 100 m. The green channel of the photo map says how much:
// all of it among the pictures, then less and less, so that the color can end without anything showing twice
async function groundTone(x, at, level, u) {
  const set = await photoSet(u), { width: mw, height: mh, data: map } = set.map, L = Math.min(12, level - 1), s = 2 ** (L + 1 - level), k = 2 ** (12 - L), n = 2 ** (L + 1);
  const cols = Float64Array.from({ length: C }, (_, c) => (x * C + c + .5) * s - .5), rows = at.map(v => (v + .5) * s - .5), sx = u.shift[0] / k, sy = u.shift[1] / k;
  const mu = cols.map(v => ((v + .5) * k - set.x) / set.cell - .5), mv = rows.map(v => ((v + .5) * k - set.y) / set.cell - .5);
  const c0 = Math.floor((cols[0] + Math.min(0, sx)) / S), r0 = Math.max(0, Math.floor((rows[0] + Math.min(0, sy)) / S)), wide = Math.floor((cols[C - 1] + Math.max(0, sx) + 1) / S) - c0 + 1, high = Math.floor((rows[C - 1] + Math.max(0, sy) + 1) / S) - r0 + 1;
  const src = await Promise.all(Array.from({ length: wide * high }, (_, i) => load(u.ctx, L, r0 + Math.floor(i / wide), (c0 + i % wide + n) % n, picture.read, picture.join)));
  const px = (c, r) => { const t = src[(Math.floor(r / S) - r0) * wide + Math.floor(c / S) - c0]; return t ? t[(r % S * S + c % S) * 4] : 0; };
  const much = (r, c) => map[(Math.min(mh - 1, Math.max(0, r)) * mw + Math.min(mw - 1, Math.max(0, c))) * 4 + 1] / 255;
  const sum = new Float32Array(C * C), share = new Float32Array(C * C);
  for (let r = 0, q = 0; r < C; r++) {
    const m = Math.floor(mv[r]), h = mv[r] - m;
    for (let c = 0; c < C; c++, q++) {
      const l = Math.floor(mu[c]), w = mu[c] - l, move = (much(m, l) * (1 - w) + much(m, l + 1) * w) * (1 - h) + (much(m + 1, l) * (1 - w) + much(m + 1, l + 1) * w) * h;
      const X = cols[c] + sx * move, Y = rows[r] + sy * move, a = Math.floor(X), v = Math.floor(Y), g = X - a, f = Y - v;
      const p0 = px(a, v), p1 = px(a + 1, v), p2 = px(a, v + 1), p3 = px(a + 1, v + 1); if (!p0 && !p1 && !p2 && !p3) continue;
      sum[q] = (p0 * (1 - g) + p1 * g) * (1 - f) + (p2 * (1 - g) + p3 * g) * f; share[q] = 1;
    }
  }
  return { sum, share };
}
async function closeup(id, z, x, y, { mosaics, mask: m, tint, photos: u }) {
  const n = 2 ** z, level = z - 1, rows = C * 2 ** level, at = new Float64Array(C), out = new ImageData(C, C), o = out.data;
  const north = r => Math.atan(Math.sinh(Math.PI * (1 - 2 * (y + r) / n)));
  for (let r = 0; r < C; r++) at[r] = Math.min(rows - 1.001, Math.max(0, (.5 - north((r + .5) / C) / Math.PI) * rows - .5));
  const first = Math.floor(at[0] / C), last = Math.floor((at[C - 1] + 1) / C);
  const west = x / n * 360 - 180, east = west + 360 / n, top = north(0) * 180 / Math.PI, foot = north(1) * 180 / Math.PI;
  let gaps = C * C, failed = 0;
  for (const { url, gain, offset, masked, depth = 99, bounds: [w, s, e, t] } of mosaics) {
    if (!gaps || east <= w || west >= e || top <= s || foot >= t) continue;
    // Rows beyond the mosaic do not exist, and asking for one would fail the whole tile
    const inside = row => 90 - row * 180 / 2 ** level > s && 90 - (row + 1) * 180 / 2 ** level < t;
    let src, soft;
    try { if (masked) { if (!masks.has(m.url)) masks.set(m.url, readMask(m.url).catch(e => { masks.delete(m.url); throw e; })); soft = await masks.get(m.url); } src = await Promise.all(Array.from({ length: last - first + 1 }, (_, i) => inside(first + i) && (level > depth ? load(url, level - 1, (first + i) >> 1, x >> 1, small, null, closeups, '.png').then(t => t && finer(t, first + i, x)) : load(url, level, first + i, x, small, null, closeups, '.png')))); } catch { failed++; continue; }
    if (!live.has(id)) return null;
    for (let r = 0; r < C; r++) {
      const v = Math.floor(at[r]), f = at[r] - v, a = src[Math.floor(v / C) - first], b = src[Math.floor((v + 1) / C) - first];
      if (!a || !b) continue;
      let i = v % C * C * 4, j = (v + 1) % C * C * 4, k = r * C * 4;
      const my = soft && (at[r] + .5) / rows * m.cells / 2 - m.y - .5, y0 = Math.floor(my), fy = my - y0;
      if (soft && (y0 < 0 || y0 > soft.height - 2)) continue;
      for (let c0 = 0; c0 < C; c0++, k += 4, i += 4, j += 4) {
        if (o[k + 3] || a[i + 3] < 255 || b[j + 3] < 255) continue;
        let see = 255;
        if (soft) {
          const mx = (x + (c0 + .5) / C) / n * m.cells - m.x - .5, x0 = Math.floor(mx), fx = mx - x0, q = (y0 * soft.width + x0) * 4, d = soft.data, u = soft.width * 4;
          if (x0 < 0 || x0 > soft.width - 2) continue;
          see = (d[q] * (1 - fx) + d[q + 4] * fx) * (1 - fy) + (d[q + u] * (1 - fx) + d[q + u + 4] * fx) * fy;
          if (see < 1) continue;
        }
        for (let c = 0; c < 3; c++) o[k + c] = (a[i + c] + (b[j + c] - a[i + c]) * f) * gain + offset;
        o[k + 3] = see; gaps--;
      }
    }
  }
  if (u && (level > 12 || tint) && east > u.bounds[0] && west < u.bounds[2] && top > u.bounds[1] && foot < u.bounds[3]) {
    // The photos go under what is there; under those, in color, CTX with the same tint
    for (const under of [level > 12 && photos, tint && groundTone]) {
      let open = false; for (let i = 3; i < o.length; i += 4) if (o[i] < 255) { open = true; break; }
      if (open && under) try {
        const more = await (under === photos ? photos(id, x, at, level, u) : groundTone(x, at, level, u));
        if (!live.has(id)) return null;
        if (more) for (let q = 0, i = 0; q < C * C; q++, i += 4) {
          const top = o[i + 3] / 255, w = Math.min(1, more.share[q]) * (1 - top); if (w < .004) continue;
          const v = more.sum[q] / more.share[q], a = top + w; o[i] = o[i + 1] = o[i + 2] = (o[i] * top + v * w) / a; o[i + 3] = Math.round(a * 255); gaps = 0;
        }
      } catch { failed++; }
    }
  }
  if (failed && gaps === C * C) throw new Error('no close-up');
  if (tint && gaps < C * C) await paint(out, x, at, level, tint);
  if (!live.has(id)) return null;
  return createImageBitmap(out);
}

let busy = 0; const line = [];
async function turn(work) {
  if (busy >= 6) await new Promise(go => line.push(go)); else busy++;
  try { return await work(); } finally { const next = line.shift(); if (next) next(); else busy--; }
}

// Heights at points along a line, straight from the server's grid. One line crosses only a few of its tiles.
async function along(points, base, level) {
  const down = 2 ** level, cols = G * 2 * down, rows = G * down, tiles = new Map();
  const cells = points.map(([lng, lat]) => {
    const X = (((lng + 180) / 360 % 1 + 1) % 1) * cols - .5, Y = Math.min(rows - 1.001, Math.max(0, (.5 - lat / 180) * rows - .5)), x = Math.floor(X), y = Math.floor(Y);
    return [[x, y, (1 - X + x) * (1 - Y + y)], [x + 1, y, (X - x) * (1 - Y + y)], [x, y + 1, (1 - X + x) * (Y - y)], [x + 1, y + 1, (X - x) * (Y - y)]].map(([u, v, w]) => {
      u = (u + cols) % cols; const row = Math.floor(v / G), col = Math.floor(u / G), key = row + '/' + col;
      if (!tiles.has(key)) tiles.set(key, load(base, level, row, col, heightGrid.read, heightGrid.join));
      return [key, v % G * G + u % G, w];
    });
  });
  const got = new Map(await Promise.all([...tiles].map(async ([k, p]) => [k, await p])));
  return Float32Array.from(cells, c => c.reduce((s, [k, i, w]) => s + (got.get(k)?.[i] ?? NaN) * w, 0));
}

onmessage = async ({ data }) => {
  if (data.ramp) { mended = new Set(data.mended); room = data.room || room; return setRamp(data.ramp); }
  if (data.cancel) return void live.delete(data.cancel);
  const { id, z, x, y, base, heights, close, points, ground, detail } = data; live.set(id, 1);
  try {
    if (points) return postMessage({ id, line: await along(points, base, z) });
    if (close) { const bitmap = await turn(() => live.has(id) ? closeup(id, z, x, y, close) : null); if (bitmap) postMessage({ id, bitmap }, [bitmap]); return; }
    if (ground) { const bitmap = await terrain(id, z, x, y, base); if (bitmap) postMessage({ id, bitmap }, [bitmap]); return; }
    if (heights) { const bitmap = await relief(id, z, x, y, base); if (bitmap) postMessage({ id, bitmap }, [bitmap]); return; }
    const n = 2 ** z, level = z - 1, rows = S * 2 ** level, at = new Float64Array(S), tinted = detail && level >= FROM, from = tinted ? detail : base;
    for (let r = 0; r < S; r++) {
      const lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * (y + (r + .5) / S) / n)));
      at[r] = Math.min(rows - 1, Math.max(0, (.5 - lat / Math.PI) * rows - .5));
    }
    const first = Math.floor(at[0] / S), last = Math.min(2 ** level - 1, Math.floor((at[S - 1] + 1) / S));
    const draw = async from => {
      const src = await Promise.all(Array.from({ length: last - first + 1 }, (_, i) => load(from, level, first + i, x, picture.read, picture.join)));
      if (!src.some(Boolean)) throw new Error('no imagery');
      const out = new ImageData(S, S), o = out.data;
      for (let r = 0; r < S; r++) {
        const v = Math.floor(at[r]), f = at[r] - v, w = Math.min(v + 1, rows - 1);
        const a = src[Math.floor(v / S) - first], b = src[Math.floor(w / S) - first] || a;
        if (!a) continue;
        let i = v % S * S * 4, j = (b === a && Math.floor(w / S) !== Math.floor(v / S) ? v : w) % S * S * 4, k = r * S * 4;
        for (const end = k + S * 4; k < end; k++, i++, j++) o[k] = a[i] + (b[j] - a[i]) * f;
      }
      return out;
    };
    const out = await draw(from); if (!live.has(id)) return;
    if (tinted) {
      await colorize(out, level, x, at, base, detail, draw); if (!live.has(id)) return;
      const o = out.data; let gap = false; for (let k = 3; k < o.length && !gap; k += 4) gap = o[k] < 255;
      if (gap) {                                               // CTX has gaps, Viking does not
        const v = (await draw(base).catch(() => null))?.data; if (!live.has(id)) return;
        if (v) for (let k = 0; k < o.length; k += 4) if (o[k + 3] < 255) for (let c = 0; c < 4; c++) o[k + c] = v[k + c];
      }
    }
    const bitmap = await createImageBitmap(out);
    postMessage({ id, bitmap }, [bitmap]);
  } catch (e) { postMessage({ id, error: String(e?.message || e) }); }
  finally { live.delete(id); }
};
