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
const live = new Set();
let probe;
onmessage = async ({ data }) => {
  if (data.room) return void (room = data.room);
  if (data.cancel) return void live.delete(data.cancel);
  const { id, path, x, y, size } = data; live.add(id);
  try {
    const s = await sheet(path);
    if (!live.has(id)) return;
    if (size) { const bitmap = await createImageBitmap(s, x, y, size, size); return postMessage({ id, bitmap }, [bitmap]); }
    // No size: the four pixels from here on, for the height under a point
    probe ||= new OffscreenCanvas(2, 2).getContext('2d', { willReadFrequently: true });
    const px = Math.min(x, s.width - 2), py = Math.min(y, s.height - 2);
    probe.drawImage(s, px, py, 2, 2, 0, 0, 2, 2);
    postMessage({ id, pixels: probe.getImageData(0, 0, 2, 2).data });
  } catch (e) { postMessage({ id, error: String(e?.message || e) }); }
  finally { live.delete(id); }
};
