// Where Curiosity and Perseverance have driven, from the files behind NASA's own mission maps. Hands over the copy at hand
// first, then asks NASA for the last stop (1 KB), and reads the whole path (about 2 MB a rover) only if that has changed.
const NASA = 'https://mars.nasa.gov/mmgis-maps/', SOL = 88775.244e3, STORE = 'rovers-1';
const ROVERS = [
  { id: 'perseverance', dir: 'M20', zero: Date.UTC(2021, 1, 18, 4, 36) },          // zero: midnight at the landing site on sol 0
  { id: 'curiosity', dir: 'MSL', zero: Date.UTC(2012, 7, 5, 13, 53) }
];
const METRE = Math.PI / 180 * 3396190, KEEP = .4;                 // metres in a degree; points closer than this to the line are dropped
const round = v => Math.round(v * 1e6) / 1e6;
const stampOf = p => `${p.sol}/${p.RMC}`;

function thin(line) {                                            // Douglas-Peucker
  const k = Math.cos(line[0][1] * Math.PI / 180), p = line.map(([x, y]) => [x * k * METRE, y * METRE]), keep = new Set([0, p.length - 1]), todo = [[0, p.length - 1]];
  while (todo.length) {
    const [a, b] = todo.pop(), dx = p[b][0] - p[a][0], dy = p[b][1] - p[a][1], l = dx * dx + dy * dy; let far = KEEP, at = 0;
    for (let i = a + 1; i < b; i++) {
      const t = l ? Math.min(1, Math.max(0, ((p[i][0] - p[a][0]) * dx + (p[i][1] - p[a][1]) * dy) / l)) : 0;
      const d = Math.hypot(p[i][0] - p[a][0] - t * dx, p[i][1] - p[a][1] - t * dy);
      if (d > far) { far = d; at = i; }
    }
    if (at) { keep.add(at); todo.push([a, at], [at, b]); }
  }
  return line.filter((_, i) => keep.has(i));
}

function digest({ id, zero }, traverse, waypoints) {
  // Some stretches start again from an earlier stop, so join only those that truly follow each other.
  const path = [];
  for (const { geometry: g } of traverse.features) for (const c of g.type === 'LineString' ? [g.coordinates] : g.coordinates) {
    const line = c.map(([x, y]) => [x, y]), end = path.at(-1)?.at(-1);
    if (end && Math.hypot(end[0] - line[0][0], end[1] - line[0][1]) * METRE < 1) path.at(-1).push(...line); else path.push(line);
  }
  const all = waypoints.features.map(f => f.properties), last = all.at(-1), sols = new Map(all.map(p => [p.sol, p]));
  return {
    id, stamp: stampOf(last), sol: last.sol, date: new Date(zero + (last.sol + .5) * SOL).toISOString().slice(0, 10),
    km: all.findLast(p => p.dist_km > 0)?.dist_km,                // 0 in some rows, and far too high in one, so neither the last nor the highest
    lon: round(last.lon), lat: round(last.lat), ele: Math.round(last.elev_geoid),
    path: path.map(l => thin(l).map(c => c.map(round))).filter(l => l.length > 1),
    stops: [...sols.values()].map(p => [round(p.lon), round(p.lat), p.sol])
  };
}

const get = async (url, options) => { const r = await fetch(url, options); if (!r.ok) throw new Error(`${r.status} ${url}`); return r.json(); };
const nasa = (dir, name) => get(`${NASA}${dir}/Layers/json/${dir}_${name}.json`, { cache: 'no-cache', signal: AbortSignal.timeout(60000) });
async function latest(rover, had) {
  const now = await nasa(rover.dir, 'waypoints_current');
  if (had && stampOf(now.features.at(-1).properties) === had.stamp) return had;
  const fresh = digest(rover, ...await Promise.all([nasa(rover.dir, 'traverse'), nasa(rover.dir, 'waypoints')]));
  // A file caught half written must not replace a good path.
  if (![fresh.lon, fresh.lat, fresh.km, fresh.sol].every(Number.isFinite) || !fresh.path.length || had && (fresh.sol < had.sol || fresh.stops.length < had.stops.length * .9 || fresh.km < had.km * .95)) throw new Error(`${rover.id}: incomplete`);
  return fresh;
}

if (typeof importScripts === 'function') onmessage = async ({ data: { shipped } }) => {
  const store = await self.caches?.open(STORE).catch(() => null);
  const [a, b] = await Promise.all([get(shipped).catch(() => []), store?.match(shipped).then(r => r?.json()).catch(() => null)]);
  const had = ROVERS.map(({ id }) => { const [x, y] = [a, b || []].map(l => l.find(r => r.id === id)); return y && (!x || y.sol >= x.sol) ? y : x; });
  const rest = a.filter(r => !ROVERS.some(({ id }) => id === r.id)), send = list => postMessage({ rovers: [...list.filter(Boolean), ...rest] });   // rest: Zhurong, whose path is final
  if (had.some(Boolean) || rest.length) send(had);
  const got = await Promise.allSettled(ROVERS.map((r, i) => latest(r, had[i])));
  got.forEach(g => g.reason && console.warn('Rover path not updated:', g.reason.message));
  const now = got.map((g, i) => g.value || had[i]);
  if (now.some((r, i) => r !== had[i])) { send(now); await store?.put(shipped, new Response(JSON.stringify(now.filter(Boolean)))).catch(() => { }); }
  postMessage({ done: true, failed: got.some(g => g.reason) });
};
