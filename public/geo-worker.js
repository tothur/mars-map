// Turns 512 px latitude/longitude tiles, pictures or heights, into Web Mercator tiles.
// Column x is shared: a mercator tile at zoom z spans exactly the width of a source tile at level z - 1.
// Only rows differ, so each output row is a blend of two source rows.
const S = 512, cache = new Map(), live = new Map();

function load(base, level, row, col, read, join) {
  const url = `${base}${level}/${row}/${col}`;
  let p = cache.get(url);
  if (p) cache.delete(url);
  else p = fetch(url).then(async r => {
    if (r.status === 404) return null;                       // nothing there
    if (!r.ok) throw new Error('HTTP ' + r.status);
    try { return await read(r); } catch {
      // A few tiles are stored damaged on the server: rebuild those from the four finer ones.
      const four = await Promise.all([0, 1, 2, 3].map(i => fetch(`${base}${level + 1}/${2 * row + (i >> 1)}/${2 * col + (i & 1)}`).then(q => { if (!q.ok) throw new Error('damaged tile'); return read(q); })));
      return join(four);
    }
  });
  cache.set(url, p);
  p.catch(() => cache.delete(url));
  if (cache.size > 48) cache.delete(cache.keys().next().value);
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

onmessage = async ({ data }) => {
  if (data.ramp) return setRamp(data.ramp);
  if (data.cancel) return void live.delete(data.cancel);
  const { id, z, x, y, base, heights } = data; live.set(id, 1);
  try {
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
