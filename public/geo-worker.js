// Turns 512 px latitude/longitude tiles into Web Mercator tiles.
// Column x is shared: a mercator tile at zoom z spans exactly the width of a source tile at level z - 1.
// Only rows differ, so each output row is a blend of two source rows.
const S = 512, cache = new Map(), live = new Map();

function source(url) {
  let p = cache.get(url);
  if (p) cache.delete(url);
  else p = fetch(url).then(async r => {
    if (r.status === 404) return null;                       // no imagery there
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const b = await createImageBitmap(await r.blob());
    const g = new OffscreenCanvas(S, S).getContext('2d', { willReadFrequently: true });
    g.drawImage(b, 0, 0, S, S); b.close();
    return g.getImageData(0, 0, S, S).data;
  });
  cache.set(url, p);
  p.catch(() => cache.delete(url));
  if (cache.size > 48) cache.delete(cache.keys().next().value);
  return p;
}

onmessage = async ({ data }) => {
  if (data.cancel) return void live.delete(data.cancel);
  const { id, z, x, y, base } = data; live.set(id, 1);
  try {
    const n = 2 ** z, level = z - 1, rows = S * 2 ** level, at = new Float64Array(S);
    for (let r = 0; r < S; r++) {
      const lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * (y + (r + .5) / S) / n)));
      at[r] = Math.min(rows - 1, Math.max(0, (.5 - lat / Math.PI) * rows - .5));
    }
    const first = Math.floor(at[0] / S), last = Math.min(2 ** level - 1, Math.floor((at[S - 1] + 1) / S));
    const src = await Promise.all(Array.from({ length: last - first + 1 }, (_, i) => source(`${base}${level}/${first + i}/${x}`)));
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
  } catch (e) { postMessage({ id, error: e.message }); }
  finally { live.delete(id); }
};
