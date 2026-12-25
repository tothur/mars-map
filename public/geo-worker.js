// Turns latitude/longitude tiles, pictures or heights, into Web Mercator tiles.
// Column x is shared: a mercator tile at zoom z spans exactly the width of a source tile at level z - 1.
// Only rows differ, so each output row is a blend of two source rows.
const S = 512, cache = new Map(), closeups = new Map(), live = new Map();

function load(base, level, row, col, read, join, store = cache, end = '') {
  const url = `${base}${level}/${row}/${col}${end}`, cache = store;
  let p = cache.get(url);
  if (p) cache.delete(url);
  else if (read === heightGrid.read) p = heightTile(base, level, row, col);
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
  if (cache.size > (store === closeups ? 160 : 48)) cache.delete(cache.keys().next().value);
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
  }
};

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
    const q = await fetch(base + name);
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

async function relief(id, z, x, y, base) {
  const n = 2 ** z, level = z - 1, down = 2 ** level, rows = G * down, at = new Float64Array(S), ground = new Float64Array(S);
  for (let r = 0; r < S; r++) {
    const lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * (y + (r + .5) / S) / n)));
    at[r] = Math.min(rows - 1.001, Math.max(0, (.5 - lat / Math.PI) * rows - .5));
    ground[r] = 2 * Math.PI * 3396190 / (S * n) * Math.cos(lat);                                            // metres per output pixel
  }
  const first = Math.floor(at[0] / G), last = Math.floor((at[S - 1] + 1) / G);
  const src = await Promise.all(Array.from({ length: last - first + 1 }, (_, i) => load(base, level, first + i, x, heightGrid.read, heightGrid.join)));
  if (!live.has(id)) return null;
  if (src.some(s => !s)) throw new Error('no heights');
  const e = new Float32Array(S * S);
  for (let r = 0, k = 0; r < S; r++) {
    const v = Math.floor(at[r]), f = at[r] - v, a = src[Math.floor(v / G) - first], b = src[Math.floor((v + 1) / G) - first];
    const i = v % G * G, j = (v + 1) % G * G;
    for (let c = 0; c < S; c++, k++) {
      const u = (c + .5) * G / S - .5, w = Math.floor(u), g = u - w;
      e[k] = (a[i + w] * (1 - g) + a[i + w + 1] * g) * (1 - f) + (b[j + w] * (1 - g) + b[j + w + 1] * g) * f;
    }
  }
  const out = new ImageData(S, S), o = out.data;
  for (let r = 0, k = 0; r < S; r++) {
    const up = r ? S : 0, dn = r < S - 1 ? S : 0, ky = 1 / ((up + dn) / S * ground[r]);
    for (let c = 0; c < S; c++, k++) {
      const l = c ? 1 : 0, t = c < S - 1 ? 1 : 0;
      const dx = (e[k + t] - e[k - l]) / ((l + t) * ground[r]), dy = (e[k - up] - e[k + dn]) * ky, len = Math.sqrt(1 + 25 * (dx * dx + dy * dy));
      let s = 0;
      for (const [h, ax, ay, w] of LIGHTS) s += w * Math.min(1, Math.max(0, (h - ax * dx - ay * dy) / len));
      s = Math.min(1.75, Math.max(.12, s));
      const m = Math.min(2951, Math.max(0, Math.round((e[k] + 8200) / 10))) * 3, lift = 1 - (s - 1) * .62;
      for (let q = 0; q < 3; q++) { const v = tint[m + q]; o[k * 4 + q] = gamma[(s < 1 ? v * s : 1 - (1 - v) * lift) * 4096 | 0]; }
      o[k * 4 + 3] = 255;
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
  const T = Math.min(level, t.depth), k = 2 ** (T - level), left = (x * C + .5) * k - .5, tops = at.map(v => (v + .5) * k - .5);
  const x0 = Math.floor(left / C), y0 = Math.floor(tops[0] / C), w = Math.floor((left + (C - 1) * k + 1) / C) - x0 + 1, h = Math.floor((tops[C - 1] + 1) / C) - y0 + 1;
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
async function closeup(id, z, x, y, { mosaics, mask: m, tint }) {
  const n = 2 ** z, level = z - 1, rows = C * 2 ** level, at = new Float64Array(C), out = new ImageData(C, C), o = out.data;
  const north = r => Math.atan(Math.sinh(Math.PI * (1 - 2 * (y + r) / n)));
  for (let r = 0; r < C; r++) at[r] = Math.min(rows - 1.001, Math.max(0, (.5 - north((r + .5) / C) / Math.PI) * rows - .5));
  const first = Math.floor(at[0] / C), last = Math.floor((at[C - 1] + 1) / C);
  const west = x / n * 360 - 180, east = west + 360 / n, top = north(0) * 180 / Math.PI, foot = north(1) * 180 / Math.PI;
  let gaps = C * C, failed = 0;
  for (const { url, gain, offset, masked, bounds: [w, s, e, t] } of mosaics) {
    if (!gaps || east <= w || west >= e || top <= s || foot >= t) continue;
    // Rows beyond the mosaic do not exist, and asking for one would fail the whole tile
    const inside = row => 90 - row * 180 / 2 ** level > s && 90 - (row + 1) * 180 / 2 ** level < t;
    let src, soft;
    try { if (masked) { if (!masks.has(m.url)) masks.set(m.url, readMask(m.url).catch(e => { masks.delete(m.url); throw e; })); soft = await masks.get(m.url); } src = await Promise.all(Array.from({ length: last - first + 1 }, (_, i) => inside(first + i) && load(url, level, first + i, x, small, null, closeups, '.png'))); } catch { failed++; continue; }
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
  if (data.ramp) { mended = new Set(data.mended); return setRamp(data.ramp); }
  if (data.cancel) return void live.delete(data.cancel);
  const { id, z, x, y, base, heights, close, points } = data; live.set(id, 1);
  try {
    if (points) return postMessage({ id, line: await along(points, base, z) });
    if (close) { const bitmap = await turn(() => live.has(id) ? closeup(id, z, x, y, close) : null); if (bitmap) postMessage({ id, bitmap }, [bitmap]); return; }
    if (heights) { const bitmap = await relief(id, z, x, y, base); if (bitmap) postMessage({ id, bitmap }, [bitmap]); return; }
    const n = 2 ** z, level = z - 1, rows = S * 2 ** level, at = new Float64Array(S);
    for (let r = 0; r < S; r++) {
      const lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * (y + (r + .5) / S) / n)));
      at[r] = Math.min(rows - 1, Math.max(0, (.5 - lat / Math.PI) * rows - .5));
    }
    const first = Math.floor(at[0] / S), last = Math.min(2 ** level - 1, Math.floor((at[S - 1] + 1) / S));
    const src = await Promise.all(Array.from({ length: last - first + 1 }, (_, i) => load(base, level, first + i, x, picture.read, picture.join)));
    if (!live.has(id)) return;
    if (!src.some(Boolean)) throw new Error('no imagery');
    const out = new ImageData(S, S), o = out.data;
    for (let r = 0; r < S; r++) {
      const v = Math.floor(at[r]), f = at[r] - v, w = Math.min(v + 1, rows - 1);
      const a = src[Math.floor(v / S) - first], b = src[Math.floor(w / S) - first] || a;
      if (!a) continue;
      let i = v % S * S * 4, j = (b === a && Math.floor(w / S) !== Math.floor(v / S) ? v : w) % S * S * 4, k = r * S * 4;
      for (const end = k + S * 4; k < end; k++, i++, j++) o[k] = a[i] + (b[j] - a[i]) * f;
    }
    const bitmap = await createImageBitmap(out);
    postMessage({ id, bitmap }, [bitmap]);
  } catch (e) { postMessage({ id, error: String(e?.message || e) }); }
  finally { live.delete(id); }
};
