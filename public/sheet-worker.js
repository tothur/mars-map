// Shipped tiles: 8 x 8 tiles of 256 px to a sheet, cut on demand. Decoding a sheet takes tens of milliseconds, so it happens here.
const sheets = new Map();
let room = 5;
function sheet(path) {
  let p = sheets.get(path);
  if (p) sheets.delete(path);
  else p = fetch(path).then(r => { if (!r.ok) throw new Error(`${path}: ${r.status}`); return r.blob(); })
    .then(b => createImageBitmap(b, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }));
  sheets.set(path, p);
  p.catch(() => sheets.delete(path));
  // A decoded sheet is 16 MB. Small devices get a short list, and dropped ones are freed once nobody can still be cutting from them.
  if (sheets.size > room) { const [k, old] = sheets.entries().next().value; sheets.delete(k); setTimeout(() => old.then(b => b.close(), () => { }), 4000); }
  return p;
}
// Heights drawn finer: they are split over two channels, so they have to be put together before they can be blended.
let bench;
function enlarge(s, x, y, size, T) {
  const N = size + 2; bench ||= new OffscreenCanvas(130, 130).getContext('2d', { willReadFrequently: true });
  const x0 = Math.min(Math.max(0, x - 1), s.width - N), y0 = Math.min(Math.max(0, y - 1), s.height - N);
  bench.drawImage(s, x0, y0, N, N, 0, 0, N, N);
  const d = bench.getImageData(0, 0, N, N).data, h = Float32Array.from({ length: N * N }, (_, i) => d[i * 4] * 256 + d[i * 4 + 1]), out = new ImageData(T, T), o = out.data;
  const at = (i, from) => { const v = Math.min(N - 1.001, Math.max(0, from + (i + .5) * size / T - .5)); return [Math.floor(v), v % 1]; };
  for (let r = 0, k = 0; r < T; r++) {
    const [v, f] = at(r, y - y0);
    for (let c = 0; c < T; c++, k += 4) {
      const [u, g] = at(c, x - x0), i = v * N + u, m = Math.round((h[i] * (1 - g) + h[i + 1] * g) * (1 - f) + (h[i + N] * (1 - g) + h[i + N + 1] * g) * f);
      o[k] = m >> 8; o[k + 1] = m & 255; o[k + 3] = 255;
    }
  }
  return createImageBitmap(out);
}
const live = new Set();
let probe;
onmessage = async ({ data }) => {
  if (data.room) return void (room = data.room);
  if (data.cancel) return void live.delete(data.cancel);
  const { id, path, x, y, size, part } = data; live.add(id);
  try {
    const s = await sheet(path);
    if (!live.has(id)) return;
    if (part) { const bitmap = await enlarge(s, x, y, size, part); return postMessage({ id, bitmap }, [bitmap]); }
    if (size) { const bitmap = await createImageBitmap(s, x, y, size, size); return postMessage({ id, bitmap }, [bitmap]); }
    // No size: the four pixels from here on, for the height under a point
    probe ||= new OffscreenCanvas(2, 2).getContext('2d', { willReadFrequently: true });
    const px = Math.min(x, s.width - 2), py = Math.min(y, s.height - 2);
    probe.drawImage(s, px, py, 2, 2, 0, 0, 2, 2);
    postMessage({ id, pixels: probe.getImageData(0, 0, 2, 2).data });
  } catch (e) { postMessage({ id, error: String(e?.message || e) }); }
  finally { live.delete(id); }
};
