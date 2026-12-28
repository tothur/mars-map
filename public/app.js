{
  const $ = s => document.querySelector(s), root = document.documentElement;
  const R = 3396.19, SHEET = 8, DEM = 5;               // Mars radius km; sheet size in tiles; deepest shipped heights
  const FULL = 2 * Math.PI * R / 512;                             // km per pixel at zoom 0
  const quiet = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const rad = Math.PI / 180, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const plain = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

  const KINDS = [
    { id: 'landing', name: 'Landing sites', on: true, dot: '#8ff0bb' }, { id: 'rover', name: 'Rover paths', on: true, dot: '#8ff0bb' }, { id: 'sample', name: 'Rock samples', on: true, dot: '#ffc56e' },
    { id: 'region', name: 'Regions', on: true }, { id: 'crater', name: 'Craters', on: true }, { id: 'valley', name: 'Valleys', on: true, dot: '#a9d4f5' },
    { id: 'mountain', name: 'Mountains', on: false, dot: '#ffd98a' }, { id: 'albedo', name: 'Albedo areas', on: false, dot: '#ffc08a' }, { id: 'other', name: 'Other', on: false }
  ];
  const TYPES = { Terra: 'Highland region', Planitia: 'Plain', Planum: 'Plateau', Vastitas: 'Lowland region', Palus: 'Small plain', Chaos: 'Chaos terrain', Crater: 'Crater', Vallis: 'Valley', Chasma: 'Canyon', Fossa: 'Trough', Labyrinthus: 'Valley network', Mons: 'Mountain', Tholus: 'Domed mountain', Patera: 'Volcanic crater', Albedo: 'Albedo area', Catena: 'Crater chain', Cavus: 'Hollow', Collis: 'Hills', Dorsum: 'Ridge', Fluctus: 'Flow terrain', Labes: 'Landslide', Lingula: 'Plateau lobe', Macula: 'Dark spot', Mensa: 'Mesa', Rupes: 'Scarp', Scopulus: 'Irregular scarp', Serpens: 'Sinuous ridge', Sulcus: 'Furrows', Unda: 'Dunes' };
  const typeOf = n => n.agency ? `${n.type}, ${n.agency}` : TYPES[n.type] || n.type;
  const SITES = window.CLOSEUPS || [];                            // places with HiRISE
  const near = (lng, lat, channel = 1) => SITES.find(({ mask, real }) => {   // the one under a point
    if (!real) return false;
    const x = Math.floor((lng + 180) / 360 * mask.cells) - mask.x, y = Math.floor((90 - lat) / 360 * mask.cells) - mask.y;
    return x >= 0 && y >= 0 && x < real.width && y < real.height && real.data[(y * real.width + x) * 4 + channel] > 0;
  });
  const tinted = (lng, lat) => near(lng, lat, 2);
  // real: the mask's pixels, green where there is HiRISE, blue where it has color
  const covered = Promise.all(SITES.map(site => fetch(new URL(site.mask.url, document.baseURI)).then(r => { if (!r.ok) throw new Error(r.status); return r.blob(); }).then(createImageBitmap).then(b => {
    const g = Object.assign(document.createElement('canvas'), { width: b.width, height: b.height }).getContext('2d');
    g.drawImage(b, 0, 0); site.real = g.getImageData(0, 0, b.width, b.height);
  }).catch(e => console.warn('No HiRISE:', e.message))));
  const GROUND = LAYERS.find(l => l.id === 'elevation').live ? 9 : DEM;   // deepest heights for the 3D terrain: 200 m from the server
  const DEEP = 14;                                                // closest zoom, except where there is HiRISE
  const STARTERS = ['perseverance-rover', 'curiosity-rover', 'zhurong-rover', 'perseverance', 'curiosity', 'olympus-mons', 'valles-marineris', 'gale', 'jezero', 'hellas-planitia', 'syrtis-major-planum', 'noctis-labyrinthus', 'korolev'];

  // ---- What this viewer had open last time
  const KEY = 'mars-map';
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { }
  const keep = o => { Object.assign(saved, o); try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch { } };
  // If the page died while opening last time, the same view would only kill it again: start from the globe, without relief.
  const died = !!saved.opening;
  if (died) keep({ view: null, relief: false });
  // A link to an exact view: #place@lat,lon,12.5z and, where they apply, 30b (bearing), 60p (pitch), the layer, 40mix, flat, 3d, sea.
  // The place may be missing; `globe` stands for the whole globe, however large the screen. link() writes these.
  function aim() {
    let hash = location.hash.slice(1); try { hash = decodeURIComponent(hash); } catch { }
    const [id, at] = hash.split('@'); if (!at) return { id };
    const [lat, lon, ...rest] = at.split(','), v = { c: [+lon, clamp(+lat, -85, 85)], z: NaN, b: 0, p: 0, w: false, layer: null, blend: 0, flat: false, relief: false, sea: false };
    for (const t of rest) {
      const [, n, unit] = /^(-?[\d.]+)(z|b|p|mix)$/.exec(t) || [];
      if (unit === 'z') v.z = clamp(+n, -.5, 22); else if (unit === 'b') v.b = +n; else if (unit === 'p') v.p = clamp(+n, 0, 75); else if (unit === 'mix') v.blend = clamp(+n, 0, 100);
      else if (t === 'globe') v.w = true; else if (t === '3d') v.relief = true; else if (t === 'flat' || t === 'sea') v[t] = true; else if (LAYERS.some(l => l.id === t)) v.layer = t;
    }
    return lat && lon && [...v.c, v.b, v.p, v.blend].every(Number.isFinite) && (v.w || Number.isFinite(v.z)) ? { id, v } : { id };
  }
  // Opened from such a link, unless that is what killed the page
  const given = died && performance.getEntriesByType('navigation')[0]?.type === 'reload' ? null : aim().v;
  if (given) keep({ layer: given.layer || saved.layer, blend: given.blend, flat: given.flat, relief: given.relief, sea: given.sea });
  KINDS.forEach(k => { if (saved.kinds && k.id in saved.kinds) k.on = !!saved.kinds[k.id]; });
  let layer = LAYERS.some(l => l.id === saved.layer) ? saved.layer : 'elevation';
  let blend = clamp(+saved.blend || 0, 0, 100);

  // MapLibre copies a tile's picture to the graphics chip at once but never frees the original, so do that for it.
  const lend = bitmap => { setTimeout(() => bitmap.close(), 1000); return { data: bitmap }; };

  // ---- Shipped tiles: sheets of 2048 px, fetched and cut off the main thread by sheet-worker.js
  const SMALL = navigator.maxTouchPoints > 1 && Math.min(screen.width, screen.height) < 900;    // phones and tablets keep fewer decoded tiles
  let cutter, cuts = new Map(), cut = 0;
  const ask = (path, x, y, size, signal, part) => new Promise((yes, no) => {
    if (!cutter) {
      cutter = new Worker(new URL('sheet-worker.js?v=2', document.baseURI));
      cutter.onmessage = ({ data }) => { const c = cuts.get(data.id); cuts.delete(data.id); if (!c) data.bitmap?.close(); else if (data.error) c[1](new Error(data.error)); else c[0](data); };
      cutter.onerror = e => { for (const c of cuts.values()) c[1](new Error(e.message || 'sheet worker')); cuts.clear(); };
      cutter.postMessage({ room: SMALL ? 5 : 8 });
    }
    const id = ++cut; cuts.set(id, [yes, no]);
    signal?.addEventListener('abort', () => { if (cuts.delete(id)) { cutter.postMessage({ cancel: id }); no(new DOMException('Aborted', 'AbortError')); } });
    cutter.postMessage({ id, path: new URL(`tiles/${path}.webp`, document.baseURI).href, x, y, size, part });
  });
  // Pictures are cut to 512 px, a quarter as many tiles to draw as 256: a 512 px tile at zoom z has the pixels of sheet level z + 1.
  maplibregl.addProtocol('sheet', async ({ url }, abort) => {
    const [set, z, x, y] = url.slice(8).split('/').map((v, i) => i ? +v : v), size = set === 'dem' ? 256 : 512, n = SHEET * 256 / size;
    if (set === 'dem' && z > DEM) {
      // Without heights the ground is flat, so give the server half a second, then start from the shipped ones and swap later.
      if (!liveOff) {
        const sharper = ground(z, x, y, abort.signal), key = `${z}/${x}/${y}`; let late = false;
        sharper.then(bitmap => { if (late) { bitmap.close(); swap(key, { z, x, y }); } }, () => { });
        const bitmap = await Promise.race([sharper.catch(() => null), new Promise(r => setTimeout(r, 500))]);
        if (abort.signal.aborted) throw new DOMException('Aborted', 'AbortError');
        if (bitmap) { swapped.delete(key); return { data: bitmap }; }
        late = true;
      }
      const up = z - DEM, s = 256 >> up, X = x * s, Y = y * s, W = SHEET * 256;                // no server: the shipped heights, enlarged
      return lend((await ask(`dem/${DEM}/${Math.floor(X / W)}_${Math.floor(Y / W)}`, X % W, Y % W, s, abort.signal, 256)).bitmap);
    }
    const { bitmap } = await ask(`${set}/${size === 512 ? z + 1 : z}/${Math.floor(x / n)}_${Math.floor(y / n)}`, x % n * size, y % n * size, size, abort.signal);
    return lend(bitmap);
  });

  // ---- Live tiles: fetched and reprojected off the main thread
  let geo, jobs = new Map(), job = 0, good = 0, bad = 0, liveOff = false;
  function draw() {
    if (geo) return;
    geo = new Worker(new URL('geo-worker.js?v=7', document.baseURI));
    geo.onmessage = ({ data: { id, bitmap, line, error } }) => {
      const j = jobs.get(id); jobs.delete(id);
      if (line) j?.[0](line);
      else if (bitmap) { if (!j?.[2]) good++; j ? j[0](lend(bitmap)) : bitmap.close(); }
      else { if (!j?.[2] && ++bad >= 4 && !good) noLive(); j?.[1](new Error(error)); }
    };
    geo.onerror = () => noLive();
    geo.postMessage({ ramp: RAMP, mended: window.MENDED, room: SMALL ? 40 : 72 });
  }
  maplibregl.addProtocol('geo', ({ url }, abort) => new Promise((yes, no) => {
    const hirise = url.startsWith('geo://hirise');
    if (liveOff && !hirise) return no(new Error('live tiles off'));
    draw();
    const id = ++job, [layerId, z, x, y] = url.slice(6).split('/').map((v, i) => i ? +v : v);
    jobs.set(id, [yes, no, hirise]);
    abort.signal.addEventListener('abort', () => { if (jobs.delete(id)) { geo.postMessage({ cancel: id }); no(new DOMException('Aborted', 'AbortError')); } });
    if (hirise) { const { mosaics, mask, tint, photos } = OVERLAYS.get(layerId + '-live'); return geo.postMessage({ id, z, x, y, close: { mosaics, mask, photos, tint: layerId.startsWith('hirise-color') && tint } }); }
    const { url: base, heights, detail } = LAYERS.find(l => l.id === layerId).live;
    geo.postMessage({ id, z, x, y, base, heights, detail });
  }));
  const swapped = new Set(); let swaps = [], soon;
  function swap(key, tile) {                                        // once per tile, a few at a time: each swap redraws the ground
    if (swapped.has(key)) return; swapped.add(key); swaps.push(tile);
    soon ||= setTimeout(() => { soon = 0; const all = swaps; swaps = []; if (map?.getSource('dem')) map.refreshTiles('dem', all); }, 250);
  }
  const ground = (z, x, y, signal) => new Promise((yes, no) => {
    draw();
    const id = ++job; jobs.set(id, [({ data }) => yes(data), no, true]);
    signal.addEventListener('abort', () => { if (jobs.delete(id)) { geo.postMessage({ cancel: id }); no(new DOMException('Aborted', 'AbortError')); } });
    geo.postMessage({ id, z, x, y, base: LAYERS.find(l => l.id === 'elevation').live.url, ground: true });
  });
  // The servers cannot be reached (offline, or a page that may not load from other sites): stay on the shipped tiles and say so.
  function noLive() {
    if (liveOff) return; liveOff = true;
    for (const l of LAYERS) if (l.live) {
      if (map?.getLayer(l.id + '-live')) { map.removeLayer(l.id + '-live'); map.removeSource(l.id + '-live'); }
      l.note = l.baked; $(`#layer-${l.id} small`).textContent = l.note;
    }
    sharp = null; closeNote();
  }

  // ---- Heights under a point, bilinear, metres
  async function height(lng, lat, zoom) {
    const z = clamp(Math.round(zoom), 2, DEM), N = 256 << z;
    const X = ((lng + 180) / 360 % 1 + 1) % 1 * N - .5;
    const Y = clamp((1 - Math.asinh(Math.tan(clamp(lat, -85, 85) * rad)) / Math.PI) / 2 * N - .5, 0, N - 1);
    const x0 = clamp(Math.floor(X), 0, N - 1), y0 = Math.floor(Y), S = 256 * SHEET;
    const { pixels: d } = await ask(`dem/${z}/${Math.floor(x0 / S)}_${Math.floor(y0 / S)}`, x0 % S, y0 % S), h = i => d[i * 4] * 256 + d[i * 4 + 1] - 10000;
    const fx = clamp(X - x0, 0, 1), fy = clamp(Y - y0, 0, 1);
    return (h(0) * (1 - fx) + h(1) * fx) * (1 - fy) + (h(2) * (1 - fx) + h(3) * fx) * fy;
  }
  // The same from the live grid, at the level the Elevation layer shows there. `show` gets the shipped height first if that takes a while.
  async function exact(lng, lat, zoom, show) {
    const live = LAYERS.find(l => l.id === 'elevation').live, z = clamp(Math.round(zoom) - 1, 0, live?.depth ?? 0);
    if (liveOff || z < 5) return show(await height(lng, lat, zoom + 1));
    draw();
    let done = false;
    const sharper = new Promise((yes, no) => { const id = ++job; jobs.set(id, [yes, no, true]); setTimeout(() => { if (jobs.delete(id)) no(new Error('slow')); }, 15000); geo.postMessage({ id, z, base: live.url, points: [[lng, clamp(lat, -89.9, 89.9)]] }); })
      .then(([h]) => { if (!isFinite(h)) throw new Error('no height'); done = true; show(h); return true; }).catch(() => false);
    if (await Promise.race([sharper, new Promise(r => setTimeout(r, 150))])) return;
    const h = await height(lng, lat, zoom + 1); if (!done) show(h);
  }
  const metres = m => `${m < 0 ? '−' : ''}${Math.abs(Math.round(m / 10) * 10).toLocaleString('en')} m`;
  const place = (lng, lat) => `${Math.abs(lat).toFixed(2)}° ${lat < 0 ? 'S' : 'N'}, ${((lng % 360 + 360) % 360).toFixed(2)}° E`;

  // ---- Map style
  const ink = '#fffaf5', shade = '#1a0f0be0';
  const by = (...stops) => ['interpolate', ['linear'], ['zoom'], ...stops];
  const km = (...stops) => ['interpolate', ['linear'], ['get', 'km'], ...stops];
  const kind = (cases, other) => ['match', ['get', 'kind'], ...Object.entries(cases).flat(), other];
  let chosen = null;
  // One layer for every name, so the most important one wins wherever two would overlap.
  const beside = ['literal', ['left', [.8, 0], 'right', [-.8, 0], 'top', [0, .7], 'bottom', [0, -.7]]];
  const lettering = {
    'text-field': ['case', ['==', ['get', 'kind'], 'region'], ['upcase', ['get', 'name']], ['get', 'name']],
    'text-font': kind({ sample: ['literal', ['Mars Semibold']], landing: ['literal', ['Mars Semibold']], rover: ['literal', ['Mars Semibold']], region: ['literal', ['Mars Semibold']], mountain: ['literal', ['Mars Semibold']], valley: ['literal', ['Mars Medium Italic']], albedo: ['literal', ['Mars Medium Italic']] }, ['literal', ['Mars Medium']]),
    'text-size': by(
      1, kind({ region: km(300, 11, 4000, 14), valley: km(300, 12, 3000, 16) }, 12),
      4, kind({ region: km(300, 13, 4000, 20), valley: km(200, 13, 3000, 20), crater: km(20, 12, 400, 15) }, 13),
      8, kind({ region: km(100, 15, 4000, 28), valley: km(20, 14, 1500, 21), crater: km(5, 13, 150, 19), albedo: 18, mountain: 16 }, 14)),
    'text-letter-spacing': kind({ region: .2, albedo: .16, valley: .04 }, 0),
    'text-max-width': 8, 'text-line-height': 1.1, 'text-padding': 3,
    // Landing sites are a pin with the name beside it, on whichever side has room; every other name sits on its feature,
    // except that a crater with a lander in it may step aside for the lander's name.
    'icon-image': kind({ sample: ['get', 'pin'], landing: ['get', 'pin'], rover: ['get', 'pin'] }, ''), 'icon-allow-overlap': true, 'text-optional': true, 'text-justify': 'auto',
    'text-variable-anchor-offset': kind({ landing: beside, rover: beside, sample: beside }, ['case', ['get', 'aside'], ['literal', ['center', [0, 0], 'top', [0, 1.1], 'bottom', [0, -1.1]]], ['literal', ['center', [0, 0]]]])
  };
  const lettered = {
    'text-color': kind({ landing: ['match', ['get', 'pin'], 'lost', '#ffc2ae', 'planned', '#bfe2ff', '#b8f7d4'], rover: '#fff', sample: '#ffdca3', valley: '#cbe7ff', mountain: '#ffe2a8', albedo: '#ffdcb8', other: '#f4e6da' }, ink),
    'text-halo-color': kind({ landing: '#0b1f17f0', rover: '#0b1f17f0', sample: '#241603f0', valley: '#0e1a26e6' }, shade), 'text-halo-width': 1.4, 'text-halo-blur': .6
  };
  const onNow = () => ['all', ['in', ['get', 'kind'], ['literal', KINDS.filter(k => k.on).map(k => k.id)]], ['>=', ['zoom'], ['get', 'from']], ['!=', ['get', 'id'], chosen?.id || '']];
  const PATHS = ['path-edge', 'path', 'flight', 'stops', 'sols'], paths = () => KINDS.find(k => k.id === 'rover').on ? 'visible' : 'none';
  const rasters = LAYERS.map(l => l.id).reverse();                 // CTX at the bottom, elevation on top
  const over = { ctx: SITES.map(s => [`hirise-${s.id}-live`, s]), color: SITES.filter(s => s.tint).map(s => [`hirise-color-${s.id}-live`, { ...s, from: s.tint.from }]) };
  const OVERLAYS = new Map([...over.ctx, ...over.color]);
  const parts = id => [id, id + '-live', ...(over[id] || []).map(([i]) => i)];
  const style = {
    version: 8,
    projection: { type: saved.flat ? 'mercator' : 'globe' },
    sources: {
      ...Object.fromEntries(LAYERS.map(l => [l.id, { type: 'raster', tiles: [`sheet://${l.id}/{z}/{x}/{y}`], tileSize: 512, maxzoom: l.shipped - 1 }])),
      ...Object.fromEntries(LAYERS.filter(l => l.live).map(l => [l.id + '-live', { type: 'raster', tiles: [`geo://${l.id}/{z}/{x}/{y}`], tileSize: 512, minzoom: l.shipped, maxzoom: l.live.depth + 1 }])),
      ...Object.fromEntries([...OVERLAYS].map(([i, s]) => [i, { type: 'raster', tiles: [`geo://${i.slice(0, -5)}/{z}/{x}/{y}`], tileSize: 256, minzoom: s.from, maxzoom: s.depth + 1, bounds: i.startsWith('hirise-color') ? s.tint.bounds : s.bounds }])),
      dem: { type: 'raster-dem', tiles: ['sheet://dem/{z}/{x}/{y}'], tileSize: 256, maxzoom: GROUND, encoding: 'custom', redFactor: 256, greenFactor: 1, blueFactor: 0, baseShift: 10000 },
      names: { type: 'geojson', maxzoom: 12, data: { type: 'FeatureCollection', features: [] } },
      mark: { type: 'geojson', maxzoom: 12, data: { type: 'FeatureCollection', features: [] } },
      paths: { type: 'geojson', maxzoom: 18, data: { type: 'FeatureCollection', features: [] } },  // as deep as the map: relief leaves out lines from enlarged tiles
      stops: { type: 'geojson', maxzoom: 12, data: { type: 'FeatureCollection', features: [] } },
      measure: { type: 'geojson', maxzoom: 18, data: { type: 'FeatureCollection', features: [] } },
      spot: { type: 'geojson', maxzoom: 12, data: { type: 'FeatureCollection', features: [] } }
    },
    layers: [
      { id: 'ground', type: 'background', paint: { 'background-color': '#4a2a1e' } },
      ...rasters.flatMap(id => parts(id).filter(s => s === id || (OVERLAYS.has(s) || LAYERS.find(l => l.id === id).live)).map(s => ({
        id: s, type: 'raster', source: s, ...(s === id ? {} : { minzoom: OVERLAYS.has(s) ? OVERLAYS.get(s).from : LAYERS.find(l => l.id === id).shipped - .5 }), layout: { visibility: 'none' },
        paint: { 'raster-opacity': 0, 'raster-opacity-transition': { duration: quiet ? 0 : 450 }, 'raster-fade-duration': quiet ? 0 : 250, 'raster-contrast': { ctx: .22, color: .08 }[id] || 0, 'raster-saturation': s.startsWith('hirise-color') ? .1 : id === 'color' ? .3 : 0 }
      }))),
      { id: 'mark-glow', type: 'line', source: 'mark', paint: { 'line-color': '#0a1722', 'line-width': 5, 'line-opacity': .5, 'line-blur': 3 } },
      { id: 'mark', type: 'line', source: 'mark', paint: { 'line-color': '#a9d4f5', 'line-width': 1.8 } },
      { id: 'path-edge', type: 'line', source: 'paths', minzoom: 7, layout: { visibility: paths(), 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#0b1f17', 'line-width': by(7, 3, 16, 6.5), 'line-opacity': .6 } },
      { id: 'path', type: 'line', source: 'paths', minzoom: 7, filter: ['!', ['get', 'air']], layout: { visibility: paths(), 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#b8f7d4', 'line-width': by(7, 1.2, 16, 3) } },
      { id: 'flight', type: 'line', source: 'paths', minzoom: 7, filter: ['get', 'air'], layout: { visibility: paths(), 'line-join': 'round' }, paint: { 'line-color': '#ffdf9e', 'line-width': by(7, 1.2, 16, 2.6), 'line-dasharray': [3, 2] } },
      { id: 'measure-edge', type: 'line', source: 'measure', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#0a1722', 'line-width': 6, 'line-opacity': .6 } },
      { id: 'measure', type: 'line', source: 'measure', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#fff', 'line-width': 2.4 } },
      { id: 'stops', type: 'circle', source: 'stops', minzoom: 14, layout: { visibility: paths() }, paint: { 'circle-radius': by(14, 2, 17, 4.5), 'circle-color': '#0b1f17', 'circle-stroke-color': '#b8f7d4', 'circle-stroke-width': by(14, 1, 17, 2) } },
      { id: 'sols', type: 'symbol', source: 'stops', minzoom: 14, layout: { visibility: paths(), 'text-field': ['get', 'text'], 'text-font': ['Mars Medium'], 'text-size': 12, 'text-variable-anchor': ['left', 'right', 'top', 'bottom'], 'text-radial-offset': .7, 'text-justify': 'auto', 'text-padding': 14 }, paint: { 'text-color': '#b8f7d4', 'text-halo-color': '#0b1f17f0', 'text-halo-width': 1.4 } },
      { id: 'names', type: 'symbol', source: 'names', filter: onNow(), layout: { ...lettering, 'symbol-sort-key': ['get', 'rank'] }, paint: lettered },
      { id: 'chosen', type: 'symbol', source: 'names', filter: ['==', ['get', 'id'], ''], layout: { ...lettering, 'text-allow-overlap': true, 'text-optional': false }, paint: { ...lettered, 'text-color': '#fff', 'text-halo-width': 2 } },
      { id: 'measure-ends', type: 'circle', source: 'measure', filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-radius': 5, 'circle-color': '#0a1722', 'circle-stroke-color': '#fff', 'circle-stroke-width': 2.4 } },
      { id: 'spot', type: 'circle', source: 'spot', paint: { 'circle-radius': 6, 'circle-color': '#a9d4f5', 'circle-stroke-color': '#0a1722', 'circle-stroke-width': 2 } }
    ]
  };

  // ---- Dock
  const dock = $('#layers');
  dock.insertAdjacentHTML('beforeend', LAYERS.map(l => `<button type="button" role="radio" id="layer-${l.id}" data-id="${l.id}" title="Press ${l.key}"><img src="thumbs/${l.id}.webp" alt=""><b>${l.name}</b><small>${l.note}</small></button>`).join(''));
  $('#ramp').style.background = `linear-gradient(90deg,${RAMP.map(([m, c]) => `${c} ${((m + 8200) / 295).toFixed(1)}%`)})`;
  $('#blend').value = blend;
  $('#kinds').innerHTML = KINDS.map(k => `<label for="kind-${k.id}" class="${k.id}"${k.dot ? ` style="--dot:${k.dot}"` : ''}><input type="checkbox" role="switch" id="kind-${k.id}" ${k.on ? 'checked' : ''}>${k.name}<small></small></label>`).join('');

  let map, names = [], tours = [], crafts = [], more = matchMedia('(min-width:761px) and (min-height:701px)').matches, byId = new Map(), hideTimer;
  const show = (id, op) => parts(id).forEach(i => {
    if (!map.getLayer(i)) return;
    if (op) map.setLayoutProperty(i, 'visibility', 'visible');
    map.setPaintProperty(i, 'raster-opacity', OVERLAYS.has(i) && op ? by(OVERLAYS.get(i).from, 0, OVERLAYS.get(i).from + .7, op) : op);
  });
  function paintLayers() {
    const base = layer === 'ctx';
    dock.querySelectorAll('button').forEach((b, i) => {
      const on = b.dataset.id === layer;
      b.setAttribute('aria-checked', on); b.tabIndex = on ? 0 : -1;
      if (on) $('#puck').style.translate = i * 100 + '%';
    });
    $('#legend').hidden = layer !== 'elevation';
    $('#mix').classList.toggle('off', base); $('#blend').disabled = base;
    $('#blend').style.setProperty('--v', blend + '%');
    sharp = null; closeNote();
    if (!map) return;
    const want = { [layer]: base ? 1 : 1 - blend / 100 * .85 };
    if (base || blend) want.ctx = 1;
    // Keep what is underneath visible until the fade above it has finished.
    for (const id of rasters) if (want[id]) show(id, want[id]); else if (rasters.indexOf(id) > rasters.indexOf(layer)) show(id, 0);
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => { for (const id of rasters) if (!want[id]) { show(id, 0); parts(id).forEach(i => map.getLayer(i) && map.setLayoutProperty(i, 'visibility', 'none')); } }, 600);
  }
  // Says when the CTX or Color view has turned into HiRISE.
  let sharp = null;
  function closeNote() {
    const { lng, lat } = map?.getCenter() || {}, seen = (s, from) => s && map.getZoom() > from + .5 ? s : null, a = near(lng, lat), b = tinted(lng, lat), on = map && seen(a, near(lng, lat, 0) ? a?.from : 13), color = map && seen(b, b?.tint.from);
    const now = `${on?.id} ${color?.id}`; if (now === sharp) return; sharp = now;
    const l = LAYERS.find(l => l.id === 'ctx'), lit = (on && (layer === 'ctx' || blend > 0)) || (color && layer === 'color');
    $('#layer-color small').textContent = color ? color.tint.note : LAYERS.find(l => l.id === 'color').note;
    $('#layer-ctx b').textContent = on ? 'HiRISE' : l.name; $('#layer-ctx small').textContent = on ? on.note : l.note;
    for (const p of document.querySelectorAll('.credit')) p.textContent = LAYERS.find(l => l.id === layer).credit + (lit ? '. ' + (on || color).credit : '') + (saved.sea ? '. Shoreline: Di Achille & Hynek 2010' : '') + '. Names: IAU / USGS';
  }
  function pick(id, focus) { layer = id; keep({ layer }); paintLayers(); if (focus) $('#layer-' + id).focus(); }
  dock.addEventListener('click', e => { const b = e.target.closest('button'); if (b) pick(b.dataset.id); });
  dock.addEventListener('keydown', e => {
    const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!d) return;
    e.preventDefault(); pick(LAYERS[(LAYERS.findIndex(l => l.id === layer) + d + 3) % 3].id, true);
  });
  $('#blend').addEventListener('input', e => { blend = +e.target.value; keep({ blend }); paintLayers(); });
  const setKind = (id, on) => {
    KINDS.find(k => k.id === id).on = on; $('#kind-' + id).checked = on;
    keep({ kinds: Object.fromEntries(KINDS.map(k => [k.id, k.on])) });
    if (map?.getLayer('names')) { map.setFilter('names', onNow()); if (id === 'rover') PATHS.forEach(p => map.setLayoutProperty(p, 'visibility', paths())); }
  };
  $('#kinds').addEventListener('change', e => setKind(e.target.id.slice(5), e.target.checked));
  const panel = $('#settings'), opener = $('#settings-open'), menuOpen = () => panel.classList.contains('open');
  const openMenu = on => { panel.classList.toggle('open', on); opener.setAttribute('aria-expanded', on); };
  opener.addEventListener('click', () => openMenu(!menuOpen()));
  // On small screens an open card takes the place of other controls. A class, since Safari now and then misses the same rule with :has()
  new MutationObserver(() => document.documentElement.classList.toggle('carded', !$('#card').hidden)).observe($('#card'), { attributes: true, attributeFilter: ['hidden'] });
  panel.addEventListener('keydown', e => { if (e.key === 'Escape' && menuOpen()) { e.stopPropagation(); openMenu(false); opener.focus(); } });

  // ---- Stars
  const sky = $('#stars');
  function stars() {
    const dpr = Math.min(2, devicePixelRatio || 1), w = sky.width = innerWidth * dpr, h = sky.height = innerHeight * dpr, g = sky.getContext('2d');
    let s = 7; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647;
    for (let i = 0; i < w * h / dpr / dpr / 2600; i++) {
      const m = rnd() ** 7;
      g.globalAlpha = .18 + m * .8; g.fillStyle = ['#fff', '#dfeaff', '#ffe9d6'][i % 3];
      g.beginPath(); g.arc(rnd() * w, rnd() * h, (.45 + m * 1.1) * dpr, 0, 7); g.fill();
    }
  }
  stars(); addEventListener('resize', stars);

  // ---- Start
  const fail = m => { $('#status').textContent = m; };
  const fonts = ['600 24px "Mars Semibold"', '500 24px "Mars Medium"', 'italic 500 24px "Mars Medium Italic"'].map(f => document.fonts.load(f, 'Aaēž').catch(() => { }));
  const list = fetch(new URL('data/names.json', document.baseURI)).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); });

  const landings = fetch(new URL('data/landings.json', document.baseURI)).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }).catch(e => { console.warn('No landing sites:', e.message); return []; });

  // Where Perseverance took its samples, one entry per rock. Each has one or more samples, all found by their own names too.
  const rocks = fetch(new URL('data/samples.json', document.baseURI)).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }).catch(e => { console.warn('No samples:', e.message); return []; });

  const guides = fetch(new URL('data/tours.json', document.baseURI)).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }).catch(e => { console.warn('No tours:', e.message); return []; });

  Promise.all([list, landings, rocks, guides, covered, ...fonts]).then(([data, sites, drilled, trips]) => {
    tours = trips; for (const t of tours) t.key = plain(`${t.name} tour guided ${t.stops.map(s => s.name).join(' ')}`);
    names = [...sites, ...drilled, ...data]; crafts = sites;
    for (const n of names) {
      n.key = plain(n.name); byId.set(n.id, n);
      n.aside = n.kind === 'crater' && sites.some(s => dist({ lat: s.lat, lng: s.lon }, { lat: n.lat, lng: n.lon }) < n.km / 2);
      if (n.kind === 'landing') { n.from = 0; n.rank = -1e5 + (n.ok ? 0 : 1e4); n.also = plain(n.also); continue; }
      if (n.kind === 'sample') { n.from = 9.5; n.rank = -1.5e5 + n.samples[0].sol; n.also = plain('perseverance samples core rock ' + n.place + ' ' + n.samples.map(s => s.name).join(' ')); continue; }
      // First zoom at which a name may appear: when the feature is wide enough on screen to deserve one.
      const need = { region: 30, crater: 16, valley: 40, mountain: 26, albedo: 40, other: 40 }[n.kind];
      n.from = clamp(+Math.log2(need * FULL / (n.km || (n.kind === 'albedo' ? 900 : 60))).toFixed(2), 0, 8);
      n.rank = -(n.km || 60) * { region: 1.8, crater: 1.5, valley: 1.1, mountain: 2, albedo: .5, other: .5 }[n.kind];
    }
    count(); start();
  }).catch(e => { console.error(e); fail('The map data did not load. Check the connection and reload.'); });

  function count() {
    q.placeholder = `Search ${names.length.toLocaleString('en')} names`;
    KINDS.forEach(k => { $(`#kind-${k.id}`).parentElement.lastElementChild.textContent = (names.filter(n => n.kind === k.id).length || '').toLocaleString('en'); });
  }
  const label = () => map.getSource('names').setData({ type: 'FeatureCollection', features: names.map(n => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [n.lon, n.lat] }, properties: { id: n.id, name: n.name, kind: n.kind, km: n.km, from: n.from, rank: n.rank, pin: n.kind === 'rover' || n.kind === 'sample' ? n.kind : n.planned ? 'planned' : n.ok ? 'landed' : 'lost', aside: !!n.aside } })) });

  // ---- Rover paths: rover-worker.js brings the copy at hand, then a newer one from NASA if the rover has moved.
  // Asked when the map opens, every hour while it stays open, and on coming back to it.
  let asker, asked = 0, seen = '';
  function follow() {
    if (asker || document.hidden || Date.now() - asked < 35e5) return;
    asked = Date.now(); asker = new Worker(new URL('rover-worker.js', document.baseURI));
    const end = failed => { asker.terminate(); asker = null; if (failed) asked -= 30e5; };      // after a failure, again in ten minutes
    asker.onmessage = ({ data }) => { if (data.rovers) drive(data.rovers); if (data.done) end(data.failed); };
    asker.onerror = e => { console.warn('No rover paths:', e.message); end(true); };
    asker.postMessage({ shipped: new URL('data/rovers.json', document.baseURI).href });
  }
  setInterval(() => { if (asked) follow(); }, 6e5);
  document.addEventListener('visibilitychange', () => { if (asked) follow(); });
  const DONE = {                                                    // these no longer move
    opportunity: 'It drove for 14 years, until a dust storm in June 2018 cut its power.',
    spirit: 'It got stuck in soft sand in 2009 and fell silent in March 2010.',
    zhurong: 'It stopped here for the winter in May 2022 and never woke.',
    ingenuity: 'The first aircraft to fly on another planet. Its rotor blades were damaged on the 72nd flight, in January 2024.'
  };
  function drive(rovers) {
    const now = rovers.map(r => r.id + r.stamp).join(); if (now === seen) return;
    const first = !seen; seen = now;
    for (const r of rovers) tracks.set(r.id, r.stops);
    for (const r of rovers) {
      const done = r.stamp === 'final';
      const kind = r.flights ? 'helicopter' : 'rover', site = byId.get(r.id), id = `${r.id}-${kind}`, name = `${r.id[0].toUpperCase()}${r.id.slice(1)} ${kind}`, n = byId.get(id) || {}, xy = r.path.flat();
      const box = [0, 1].map(i => xy.reduce(([a, b], c) => [Math.min(a, c[i]), Math.max(b, c[i])], [Infinity, -Infinity]));
      Object.assign(n, { id, name, key: plain(name), kind: 'rover', type: r.flights ? 'Helicopter' : 'Rover', agency: r.id === 'zhurong' ? 'CNSA' : 'NASA', done, flights: r.flights, also: 'path traverse drive now', lon: r.lon, lat: r.lat, ele: r.ele, sol: r.sol, date: r.date, driven: r.km, from: Math.max(9, Math.log2(90 * FULL / dist({ lat: box[1][0], lng: box[0][0] }, { lat: box[1][1], lng: box[0][1] }))), rank: -2e5, bounds: [[box[0][0], box[1][0]], [box[0][1], box[1][1]]] });
      n.origin = done ? `${DONE[r.id] || ''} Route: ${r.id === 'zhurong' ? 'CNSA/GRAS' : 'NASA/JPL-Caltech'} via azmth.space, CC BY 4.0${r.flights ? '' : ', moved to fit this map'}.` : `Where the rover stood after its latest drive on NASA’s map. Its path starts at the landing site${site ? `, ${dist({ lat: site.lat, lng: site.lon }, { lat: n.lat, lng: n.lon }).toFixed(1)} km away in a straight line` : ''}.`;
      n.link = done ? 'https://azmth.space/mars/data' : `https://science.nasa.gov/mission/${r.id === 'curiosity' ? 'msl-curiosity' : 'mars-2020-perseverance'}/location-map/`;
      if (!byId.has(id)) { byId.set(id, n); names.unshift(n); }
    }
    const all = (type, list) => ({ type: 'FeatureCollection', features: list.map(([coordinates, properties = {}]) => ({ type: 'Feature', properties, geometry: { type, coordinates } })) });
    map.getSource('paths').setData(all('MultiLineString', rovers.map(r => [r.path, { air: !!r.flights }])));
    map.getSource('stops').setData(all('Point', rovers.flatMap(r => r.stops.slice(0, -1).map(([x, y, i]) => [[x, y], { text: `${r.flights ? 'Flight' : 'Sol'} ${i}` }]))));
    label(); count();
    if (chosen) { if (hits.hidden) choose(chosen); } else if (touring) { if (hits.hidden && !measuring) tell(); } else if (first && /-(rover|helicopter)(@|$)/.test(location.hash)) fromHash(saved.view?.n, true);
  }

  // Solid pin: it landed and worked. Hollow pin: it was lost. White: a rover, where it is now. Dashed ring: a landing still to come.
  // Amber: a rock that was sampled.
  function pin(ok, rover, planned, sample) {
    const g = Object.assign(document.createElement('canvas'), { width: 54, height: 54 }).getContext('2d'), dot = (r, c) => { g.fillStyle = c; g.beginPath(); g.arc(27, 27, r, 0, 7); g.fill(); };
    g.shadowColor = '#000c'; g.shadowBlur = 7; dot(18, '#0b1f17'); g.shadowBlur = 0;
    if (rover) { dot(16, '#fff'); dot(10, '#1f9d63'); return g.getImageData(0, 0, 54, 54); }
    if (planned) { dot(17, '#0b1a2a'); g.strokeStyle = '#a9d8ff'; g.lineWidth = 4.5; g.setLineDash([Math.PI * 14 / 4 * .62, Math.PI * 14 / 4 * .38]); g.beginPath(); g.arc(27, 27, 14, 0, 7); g.stroke(); dot(5.5, '#fff'); return g.getImageData(0, 0, 54, 54); }
    if (sample) { dot(14, '#ffc56e'); dot(8.5, '#241603'); dot(4.5, '#ffc56e'); return g.getImageData(0, 0, 54, 54); }
    dot(15, ok ? '#b8f7d4' : '#ffa88e'); dot(10, '#0b1f17'); if (ok) dot(6.5, '#fff');
    return g.getImageData(0, 0, 54, 54);
  }

  // Perspective makes the visible disc smaller than the sphere's own radius r: seen from distance d above the surface.
  const eye = () => innerHeight * 1.5, disc = r => eye() * Math.tan(Math.asin(r / (eye() + r)));
  function fitGlobe() {
    const e = edges(), k = Math.sin(Math.atan(Math.min((innerWidth - e.left - e.right) * .46, innerHeight * .425) / eye()));
    return Math.log2(eye() * k / (1 - k) * 2 * Math.PI / 512);
  }
  // ---- Room for the map: screen edges the system keeps for itself, then whatever the card and dock cover
  const strip = document.body.appendChild(Object.assign(document.createElement('div'), { style: 'position:fixed;visibility:hidden;pointer-events:none;padding:0 env(safe-area-inset-right) 0 env(safe-area-inset-left)' }));
  function edges() { const s = getComputedStyle(strip); return { left: parseFloat(s.paddingLeft) || 0, right: parseFloat(s.paddingRight) || 0, top: 0, bottom: 0 }; }
  function room() {
    const e = edges(), w = innerWidth, h = innerHeight;
    if (w > 1000 || $('#card').hidden) return { ...e, bottom: w > 1000 ? 60 : 0 };
    const c = $('#card').getBoundingClientRect(), low = h - $('#dock').getBoundingClientRect().top;
    return w > h ? { ...e, left: Math.max(c.right, w / 2), top: 62, bottom: low } : { ...e, top: c.bottom, bottom: low };
  }
  // Folding, unfolding and turning only resize the page, in two or three steps. Once it settles, a globe that was
  // shown whole is fitted to the new screen, and a place that was flown to is moved clear of the card again.
  let led = false, fit = fitGlobe(), settling;
  const whole = () => Math.abs(map.getZoom() - fit) < .3;
  function settle() {
    if (!map) return;
    if (map.isMoving()) { map.once('moveend', () => { clearTimeout(settling); settling = setTimeout(settle, 60); }); return; }
    const all = whole(); fit = fitGlobe();
    map.easeTo({ padding: led ? room() : edges(), ...(all ? { zoom: fit } : {}), duration: quiet ? 0 : 400 });
  }
  addEventListener('resize', () => { clearTimeout(settling); settling = setTimeout(settle, 180); });

  function start() {
    paintLayers();
    keep({ opening: true });
    addEventListener('pagehide', () => keep({ opening: false }));
    const v = given || saved.view;
    try {
      map = new maplibregl.Map({
        container: 'map', style, attributionControl: false, maxPitch: 75, minZoom: -.5, maxZoom: Math.max(DEEP, ...SITES.map(s => s.closest)), fadeDuration: quiet ? 0 : 250, maxTileCacheSize: 32,
        center: v ? v.c : [-88, 4], zoom: v && !v.w ? v.z : fit, bearing: v ? v.b : 0, pitch: v ? v.p : 0
      });
    } catch (e) { console.error(e); return fail('This map needs WebGL 2, which this browser has turned off.'); }
    window.mars = map;
    // Tilted, the view reaches far: draw what lies beyond the middle with coarser close-ups, one more level for each doubling
    // of the distance, and what lies before it no finer than the middle. Otherwise one view asks for two hundred tiles.
    map.once('style.load', () => { for (const i of OVERLAYS.keys()) { const s = map.getSource(i); if (s) s.calculateTileZoom = (zoom, flat, up, middle) => zoom - 2 * Math.max(0, Math.log2(Math.hypot(flat, up) / middle)); } });
    map.setPadding(edges());
    map.on('error', e => { if (!String(e.sourceId).endsWith('-live')) console.warn(e.error?.message || e); });
    map.on('load', () => {
      for (const ok of [true, false]) map.addImage(ok ? 'landed' : 'lost', pin(ok), { pixelRatio: 3 });
      map.addImage('rover', pin(true, true), { pixelRatio: 3 }); map.addImage('planned', pin(true, false, true), { pixelRatio: 3 }); map.addImage('sample', pin(true, false, false, true), { pixelRatio: 3 });
      label();
      paintLayers();
      if (saved.relief) setRelief(true);
      if (saved.sea) setSea(true);
      map.on('moveend', () => { if (saved.sea) seaNote(); });
      fromHash(performance.getEntriesByType('navigation')[0]?.type === 'reload' && saved.view?.n, true);
      map.once('idle', () => { fail(''); root.dataset.ready = ''; settled = true; readout(map.getCenter()); offline(); follow(); setTimeout(() => keep({ opening: false }), 4000); });
    });
    map.on('render', orb);
    map.on('move', () => { drawScale(); compass(); closeNote(); const { lng, lat } = map.getCenter(), s = near(lng, lat); if (s && map.getMaxZoom() < s.closest) map.setMaxZoom(s.closest); });
    const limit = () => { const { lng, lat } = map.getCenter(), most = near(lng, lat)?.closest || DEEP; if (map.getMaxZoom() > most && map.getZoom() <= most) map.setMaxZoom(most); };
    map.on('moveend', limit); limit();
    map.on('moveend', () => { const c = map.getCenter(); keep({ view: { c: [c.lng, c.lat], z: map.getZoom(), b: map.getBearing(), p: map.getPitch(), w: whole(), n: here() } }); moved(); if (!pointer) readout(map.getCenter()); });
    map.on('mousemove', e => { pointer = true; readout(e.lngLat); });
    const hit = p => {
      // MapLibre throws here while a tile lacks its raw data, which a filter change during loading can cause.
      try { const f = map.queryRenderedFeatures([[p.x - 6, p.y - 6], [p.x + 6, p.y + 6]], { layers: ['chosen', 'names'] })[0]; return f && byId.get(f.properties.id); } catch { return under(p); }
    };
    map.on('mousemove', e => { map.getCanvas().style.cursor = measuring ? 'crosshair' : hit(e.point) ? 'pointer' : ''; });
    map.on('click', e => { openMenu(false); if (measuring) return tap(e); const n = hit(e.point); if (n) choose(n); else if (chosen || !touring) choose(null); if (!matchMedia('(hover:hover)').matches) readout(e.lngLat); });
    calm(); boxes(); drawScale(); compass();
  }
  // MapLibre works out the place under every finger and pointer move, which in relief waits for the graphics chip each time.
  // Nothing here listens to touch moves, and once a frame while the map is still is enough for the pointer.
  function calm() {
    const { mapEvent, blockableMapEvent: pointers } = map.handlers?._handlersById || {};
    if (mapEvent?.touchmove) mapEvent.touchmove = () => { };
    if (!pointers?.mousemove) return;
    const over = pointers.mousemove; let last = null;
    pointers.mousemove = e => { if (!last) requestAnimationFrame(() => { const l = last; last = null; if (!map.isMoving()) over.call(pointers, l); }); last = e; };
  }

  // The name at a point worked out from the list alone: places the names nearby as the map does, the most important first
  // and none over another, with estimated label sizes. Failing that, a name whose center is right beside the point.
  function under(p) {
    const at = map.unproject(p), z = map.getZoom(), on = new Set(KINDS.filter(k => k.on).map(k => k.id)), placed = [];
    const near = names.filter(n => (n === chosen || (on.has(n.kind) && z >= n.from)) && dist(at, { lat: n.lat, lng: n.lon }) < 1500);     // never the far side of the globe
    let best = null, close = 20;
    for (const n of near.sort((a, b) => (b === chosen) - (a === chosen) || a.rank - b.rank)) {
      const { x, y } = map.project([n.lon, n.lat]), wide = n.kind === 'region' ? 12 : 7.5, lines = [''], d = Math.hypot(p.x - x, p.y - y), pin = ['landing', 'rover', 'sample'].includes(n.kind);
      if (d < close) { if (pin) return n; close = d; best = n; }
      for (const w of n.name.split(' ')) { const l = lines.length - 1; if (lines[l] && (lines[l] + w).length * wide > 120) lines.push(w); else lines[l] += (lines[l] && ' ') + w; }
      const w = Math.max(...lines.map(l => l.length)) * wide, h = lines.length * 8 + 2;
      const box = pin ? [x - 9, y - h, x + w + 12, y + h] : [x - w / 2, y - h, x + w / 2, y + h];
      if (!pin && placed.some(b => box[0] < b[2] && b[0] < box[2] && box[1] < b[3] && b[1] < box[3])) continue;
      if (p.x > box[0] - 6 && p.x < box[2] + 6 && p.y > box[1] - 6 && p.y < box[3] + 6) return n;
      placed.push(box);
    }
    return best;
  }

  // ---- Halo and shaded limb follow the globe
  function orb() {
    const z = map.getZoom(), px = 2 * disc(512 * 2 ** z / 2 / Math.PI / Math.max(.05, Math.cos(map.getCenter().lat * rad)));
    const f = saved.flat ? 0 : clamp(1 - map.getPitch() / 25, 0, 1) * clamp((5.2 - z) / 1.4, 0, 1);
    const m = map.getPadding(), at = `${(m.left - m.right) / 2}px ${(m.top - m.bottom) / 2}px`;
    for (const el of [$('#halo'), $('#limb')]) { el.style.opacity = f; if (f) { el.style.scale = px / 710; el.style.translate = at; } }
  }

  // ---- Readout, scale, compass
  let pointer = false, turn = 0, settled = false;                  // heights are megabytes: let the first picture load before them
  async function readout(p) {
    if (!isFinite(p.lng) || !isFinite(p.lat)) return;
    const t = ++turn;
    $('#pos').textContent = place(p.lng, p.lat);
    if (!settled) return;
    try { await exact(p.lng, p.lat, map.getZoom(), h => { if (t !== turn) return; $('#ele').textContent = metres(h); $('#ramp i').style.left = clamp((h + 8200) / 295, 0, 100) + '%'; }); } catch { if (t === turn) $('#ele').textContent = ''; }
  }
  function dist(a, b) { const s = Math.sin((b.lat - a.lat) * rad / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin((b.lng - a.lng) * rad / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(s)); }
  function drawScale() {
    // Worked out, not measured with unproject(): in relief that reads back from the graphics chip, twice a frame, and stalls it.
    const per = FULL * Math.cos(map.getCenter().lat * rad) / 2 ** map.getZoom();
    if (!(per > 0)) return;
    const most = per * 90, e = 10 ** Math.floor(Math.log10(most)), n = [5, 2, 1].find(k => k * e <= most) * e;
    $('#scale i').style.width = n / per + 'px';
    $('#scale span').textContent = n >= 1 ? `${n.toLocaleString('en')} km` : `${Math.round(n * 1000)} m`;
  }
  const compass = () => { $('#north svg').style.rotate = -map.getBearing() + 'deg'; $('#north').hidden = Math.abs(map.getBearing()) < .5 && map.getPitch() < .5; };

  // ---- Tools
  $('#in').onclick = () => map?.zoomIn(); $('#out').onclick = () => map?.zoomOut();
  $('#north').onclick = () => map?.easeTo({ bearing: 0, pitch: 0 });
  // MapLibre 5.24 pairs every picture tile with every terrain tile, allocating for each pair before it checks whether the two
  // even overlap. Close up that is ten thousand pairs a frame, enough garbage to crash an iPad. Hand it only those that do,
  // and keep the answers for as long as the terrain tiles stay the same.
  function thrift(tiles) {
    const pair = tiles?._getTerrainCoordsForRegularTile;
    if (!pair || !tiles._renderableTilesKeys || Object.hasOwn(tiles, '_getTerrainCoordsForRegularTile')) return;
    const known = new Map(); let list, sign;
    tiles._getTerrainCoordsForRegularTile = function (id) {
      const all = this._renderableTilesKeys, c = id.canonical;
      if (all !== list) { list = all; const now = all.join(); if (now !== sign) { sign = now; known.clear(); } }
      let found = known.get(id.key);
      if (found) return found;
      this._renderableTilesKeys = all.filter(k => { const t = this._tiles[k].tileID.canonical; return t.equals(c) || t.isChildOf(c) || c.isChildOf(t); });
      try { found = pair.call(this, id); } finally { this._renderableTilesKeys = all; }
      known.set(id.key, found);
      return found;
    };
  }
  // To choose tiles, MapLibre works out the box around each candidate anew for every source in every frame. It keeps them on the
  // globe but not close up, where they come to a megabyte a frame. They only change with the heights, so keep them until then.
  function boxes() {
    const flat = map.transform?._mercatorTransform || map.transform, kind = Object.getPrototypeOf(flat?.getCoveringTilesDetailsProvider?.() || {});
    const box = kind?.getTileBoundingVolume; if (!box || kind.prepareNextFrame?.length !== 0) return;
    let known = [], count = 0, last, high;
    const once = new Map(), forget = () => { known = []; count = 0; once.clear(); };
    map.on('data', e => { if (e.sourceId === 'dem') forget(); });
    map.on('terrain', forget);
    kind.getTileBoundingVolume = function (tile, wrap, elevation, options) {
      const terrain = options?.terrain || null, { x, y, z } = tile, n = 2 ** z, key = ((wrap + 4) * n + x) * n + y;
      if (terrain !== last) { last = terrain; forget(); }
      if (elevation !== high) { high = elevation; once.clear(); }
      let b = known[z]?.get(key) || once.get(z + '/' + key);
      if (b) return b;
      b = box.call(this, tile, wrap, elevation, options);
      // Without heights the box follows the height of the view's center instead, so it is good only until that changes.
      if (terrain ? b.min[2] !== Math.min(0, elevation) || b.max[2] !== Math.max(0, elevation) : !elevation) { if (++count > 6000) { forget(); count = 1; } (known[z] ||= new Map()).set(key, b); } else once.set(z + '/' + key, b);
      return b;
    };
  }
  function setRelief(on) {
    // MapLibre scales heights for Earth's circumference, so correct for Mars, then exaggerate 2.5 times.
    map.setTerrain(on ? { source: 'dem', exaggeration: 40075.017 / (2 * Math.PI * R) * 2.5 } : null);
    if (on) thrift(map.terrain?.tileManager);
    // Terrain is painted into textures that are reused while they stay the same. MapLibre holds 30, a large tilted view needs
    // some 50, and one too few means painting them all again in every frame. They are only made when a view needs them.
    const pool = map.painter?.renderToTexture?.pool; if (on && pool?._size === 30) pool._size = 56;
    $('#relief').setAttribute('aria-pressed', on); keep({ relief: on });
  }
  $('#relief').onclick = () => { if (!map) return; const on = !saved.relief; setRelief(on); map.easeTo({ pitch: on ? 60 : 0, zoom: on ? Math.max(map.getZoom(), 4.5) : map.getZoom(), duration: 1200 }); };
  $('#flat').setAttribute('aria-pressed', !!saved.flat);
  function setFlat(on) { keep({ flat: on }); map.setProjection({ type: on ? 'mercator' : 'globe' }); $('#flat').setAttribute('aria-pressed', on); }
  $('#flat').onclick = () => { if (map) setFlat(!saved.flat); };

  // ---- Proposed ancient ocean: rings from tools/trace_shoreline.py, loaded when first asked for
  const SHORE = 13;
  let sea;
  function loadSea() {
    return sea ||= fetch(new URL('data/shoreline.json', document.baseURI)).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }).then(areas => {
      const open = r => { let x = 0, y = 0; const p = []; for (let i = 0; i < r.length; i += 2) p.push([(x += r[i]) / 1000, (y += r[i + 1]) / 1000]); return p; };
      const polygons = areas.map(a => a.map(open)), lines = [];
      // The cut along 180 degrees and the pole close the shapes but are no shore.
      const cut = (a, b) => (Math.abs(a[0]) === 180 && a[0] === b[0]) || (a[1] === 90 && b[1] === 90);
      for (const r of polygons.flat()) {
        let run = [r[0]];
        for (let i = 1; i < r.length; i++) if (cut(r[i - 1], r[i])) { if (run.length > 1) lines.push(run); run = [r[i]]; } else run.push(r[i]);
        if (run.length > 1) lines.push(run);
      }
      const f = (type, coordinates) => ({ type: 'Feature', properties: {}, geometry: { type, coordinates } });
      // Simplifying a shape this intricate leaves false slivers at overview zooms, so it is drawn in full.
      map.addSource('sea', { type: 'geojson', maxzoom: 10, tolerance: 0, data: f('MultiPolygon', polygons) });
      map.addSource('shore', { type: 'geojson', maxzoom: 10, data: f('MultiLineString', lines) });
      // The trace is good to about 1 km, so it bows out before the view gets sharper than that.
      const until = v => by(SHORE - 1, v, SHORE, 0), add = l => map.addLayer({ maxzoom: SHORE, ...l }, 'mark-glow');
      add({ id: 'sea', type: 'fill', source: 'sea', paint: { 'fill-color': '#2b7fd6', 'fill-opacity': until(.3), 'fill-antialias': false } });
      add({ id: 'shore-glow', type: 'line', source: 'shore', paint: { 'line-color': '#06182a', 'line-width': 5, 'line-blur': 3, 'line-opacity': until(.55) } });
      add({ id: 'shore', type: 'line', source: 'shore', layout: { 'line-join': 'round' }, paint: { 'line-color': '#8fe3ff', 'line-width': by(2, 1.2, 8, 2.2), 'line-opacity': until(1) } });
    }).catch(e => { sea = null; throw e; });
  }
  const SEA_NOTE = $('#sea-note').textContent;
  function seaNote(text) { $('#sea-note').textContent = text || (saved.sea && map?.getZoom() > SHORE - .5 ? 'On, but too close here to show it. Zoom out.' : SEA_NOTE); }
  function setSea(on) {
    $('#sea').checked = on; keep({ sea: on }); sharp = null; closeNote(); seaNote();
    if (!on && !sea) return;
    loadSea().then(() => { for (const l of ['sea', 'shore-glow', 'shore']) map.setLayoutProperty(l, 'visibility', saved.sea ? 'visible' : 'none'); })
      .catch(e => { console.warn('No shoreline:', e.message); $('#sea').checked = false; keep({ sea: false }); sharp = null; closeNote(); seaNote('It did not load. Check the connection and try again.'); });
  }
  $('#sea').checked = !!saved.sea;
  $('#sea').onchange = e => { if (map?.getLayer('path-edge')) setSea(e.target.checked); else keep({ sea: e.target.checked }); };

  // ---- Outline of the chosen feature: a true circle for craters, the catalogued extent for the rest
  function outline(n) {
    if (!n.km) return [];
    if (n.kind === 'crater') {
      const a = n.km / 2 / R, la = n.lat * rad, ring = [];
      for (let i = 0; i <= 96; i++) {
        const t = i / 48 * Math.PI, y = Math.asin(Math.sin(la) * Math.cos(a) + Math.cos(la) * Math.sin(a) * Math.cos(t));
        ring.push([n.lon + Math.atan2(Math.sin(t) * Math.sin(a) * Math.cos(la), Math.cos(a) - Math.sin(la) * Math.sin(y)) / rad, y / rad]);
      }
      return ring;
    }
    let [w, s, e, t] = n.box; if (e < w) e += 360;
    if (e - w >= 359 || e === w) return [];
    const mid = (w + e) / 2, k = Math.round((n.lon - mid) / 360) * 360; w += k; e += k;
    const line = (a, b, f) => Array.from({ length: 33 }, (_, i) => f(a + (b - a) * i / 32));
    return [...line(w, e, x => [x, t]), ...line(t, s, y => [e, y]), ...line(e, w, x => [x, s]), ...line(s, t, y => [w, y])];
  }

  // ---- Card
  const card = $('#card');
  function choose(n, fly) {
    if (measuring && n) measure(false);
    chosen = n; card.hidden = !n;
    const ring = n ? outline(n) : [];
    map.getSource('mark')?.setData({ type: 'FeatureCollection', features: ring.length ? [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: ring } }] : [] });
    if (map.getLayer('chosen')) { map.setFilter('chosen', ['==', ['get', 'id'], n ? n.id : '']); map.setFilter('names', onNow()); }
    address();
    if (!n) { if (touring) return tell(); if (led) { led = false; map.easeTo({ padding: edges(), duration: quiet ? 0 : 500 }); } return; }
    if (!KINDS.find(k => k.id === n.kind).on) setKind(n.kind, true);
    if (n.kind === 'sample') { rock(n, 0); if (fly) visit(n, 16); return; }
    const size = n.km ? `<div><dt>${n.kind === 'crater' ? 'Diameter' : 'Extent'}</dt><dd>${n.km.toLocaleString('en')} km</dd></div>` : '';
    const facts = n.kind === 'rover'
      ? `<div><dt>${n.flights ? 'Flown' : 'Driven'}</dt><dd>${n.driven.toFixed(1)} km</dd></div><div><dt>${n.flights ? 'Last flight' : n.done ? 'Last recorded' : 'Latest drive'}</dt><dd>${new Date(n.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })}</dd></div><div><dt>Position</dt><dd>${place(n.lon, n.lat).replace(', ', '<i>, </i><br>')}</dd></div><div><dt>${n.flights ? 'Flights' : 'Sol'}</dt><dd>${(n.flights || n.sol).toLocaleString('en')}</dd></div>`
      : n.kind === 'landing'
      ? `<div><dt>${n.planned ? 'Landing' : n.ok || n.id === 'beagle-2' || n.id === 'mars-3' ? 'Landed' : 'Arrived'}</dt><dd>${esc(n.landed)}</dd></div><div><dt>Status</dt><dd>${esc(n.status)}</dd></div><div><dt>${n.planned ? 'Target' : n.exact ? 'Site' : 'Site, approximate'}</dt><dd>${place(n.lon, n.lat).replace(', ', '<i>, </i><br>')}</dd></div><div><dt>Elevation</dt><dd id="card-ele">…</dd></div>`
      : `${size}<div><dt>Center elevation</dt><dd id="card-ele">…</dd></div><div><dt>Center</dt><dd>${place(n.lon, n.lat).replace(', ', '<i>, </i><br>')}</dd></div><div><dt>Name approved</dt><dd>${esc(n.year)}</dd></div>`;
    const trip = tours.find(t => n.id === t.rover || n.id === t.rover + '-rover');
    // What flew there: from the landing site's entry, also on the card of the rover's or helicopter's path
    const craft = n.kind === 'landing' ? n : n.kind === 'rover' ? crafts.find(l => n.id.startsWith(l.id + '-') || (n.flights && l.id === 'perseverance')) : null;
    const shots = (craft?.photos || []).filter(p => n.kind === 'landing' || !p.of || p.of === (n.flights ? 'helicopter' : 'rover'));
    const raw = craft?.raw && !n.flights ? ` <a class="now" href="${esc(craft.raw)}" target="_blank" rel="noopener">Raw images</a>` : '';
    card.innerHTML = `<button class="x" type="button" aria-label="Close"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
      <p class="type">${esc(typeOf(n))}</p><h2>${esc(n.name)}</h2><div class="scroll">
      ${shots.length ? `<div class="photos craft${shots.length > 1 ? '' : ' one'}">${shots.map(p => `<a href="${esc(p.link)}" target="_blank" rel="noopener"><img src="data/craft/${esc(p.file)}" alt="${esc(p.text)}, full picture" width="640" height="360"${p.at ? ` style="object-position:${esc(p.at)}"` : ''}><span>${esc(p.text)}</span></a>`).join('')}</div>` : ''}
      <p class="origin">${esc(n.origin)}${byId.has(n.id + '-rover') ? ' <button type="button" class="now">See its path</button>' : ''}${trip ? ' <button type="button" class="now trip">Take the tour</button>' : ''}${raw}</p>
      <dl>${facts}</dl>
      ${n.about ? `<details class="more"${more ? ' open' : ''}><summary>More about ${n.planned ? 'the mission' : 'it'}</summary><p>${esc(n.about)}</p><dl>${n.facts.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl><p class="from">${shots.length > 1 ? 'Pictures' : 'Picture'}: ${[...new Set(shots.map(p => `<a href="${esc(p.link)}" target="_blank" rel="noopener">${esc(p.by)}</a>`))].join('; ')}</p></details>` : shots.length ? `<p class="from">Picture: ${esc(shots[0].by)}</p>` : ''}
      </div><footer><button type="button" class="go">Zoom to</button>${n.kind === 'rover' ? '<button type="button" class="all">Whole path</button>' : near(n.lon, n.lat) ? '<button type="button" class="near">HiRISE</button>' : ''}<a href="${n.link ? esc(n.link) : 'https://planetarynames.wr.usgs.gov/Feature/' + esc(n.ref)}" target="_blank" rel="noopener">${n.kind === 'rover' ? n.done ? 'Route data' : 'NASA map' : n.link ? 'Wikipedia' : 'IAU record'}</a></footer>`;
    card.querySelector('.x').onclick = () => choose(null);
    card.querySelector('.go').onclick = () => visit(n, n.kind === 'rover' && (near(n.lon, n.lat) ? 16 : DEEP));
    card.querySelector('.more')?.addEventListener('toggle', e => { more = e.target.open; });
    card.querySelector('.all')?.addEventListener('click', () => visit(n));
    card.querySelector('.trip')?.addEventListener('click', () => tour(trip, 0));
    card.querySelector('button.now:not(.trip)')?.addEventListener('click', () => choose(byId.get(n.id + '-rover'), true));
    card.querySelector('.near')?.addEventListener('click', () => { if (layer !== 'color' || !tinted(n.lon, n.lat)) pick('ctx'); visit(n, 16); });
    if (n.kind !== 'rover') exact(n.lon, n.lat, 8, h => { if (chosen === n) $('#card-ele').textContent = metres(h); }).catch(() => { if (chosen === n) $('#card-ele').textContent = 'Not available'; });
    if (fly) visit(n);
  }
  // A sampled rock: a tab for each sample, a photo of the rock and one of the sample, and what is known of it
  const dated = d => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  function rock(n, i) {
    const s = n.samples[i], many = n.samples.length > 1;
    const photo = (p, what, alt) => p ? `<a href="${esc(p.link)}" target="_blank" rel="noopener"><img src="data/samples/${esc(p.file)}" alt="${esc(alt)}" width="320" height="240"><span>${what}</span></a>` : '';
    card.innerHTML = `<button class="x" type="button" aria-label="Close"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
      <p class="type">${esc(n.type)}, ${esc(n.place)}</p><h2>${esc(n.name)}</h2>
      ${many ? `<div class="tabs" role="group" aria-label="Samples from this rock">${n.samples.map((t, j) => `<button type="button" aria-pressed="${j === i}">${esc(t.name)}</button>`).join('')}</div>` : ''}
      <div class="photos">${photo(s.rock, 'Rock', `${n.name}, full picture at NASA`)}${photo(s.photo, 'Sample', `${s.name}, full picture at NASA`)}</div>
      <p class="origin">${many || s.name === n.name ? '' : `<b>${esc(s.name)}.</b> `}${esc(s.text)}</p>
      <dl><div><dt>${esc(s.when)}</dt><dd>${dated(s.date)}<small>sol ${s.sol.toLocaleString('en')}</small></dd></div><div><dt>Material</dt><dd>${esc(s.material)}</dd></div><div><dt>${esc(s.sizeName || 'Core length')}</dt><dd>${esc(s.size)}</dd></div><div><dt>Tube is</dt><dd>${esc(s.where)}</dd></div></dl>
      <footer><button type="button" class="go">Zoom to</button><a href="${esc(s.link)}" target="_blank" rel="noopener">NASA page</a></footer>`;
    card.querySelector('.x').onclick = () => choose(null);
    card.querySelector('.go').onclick = () => visit(n, near(n.lon, n.lat) ? 17 : DEEP);
    card.querySelectorAll('.tabs button').forEach((b, j) => b.onclick = () => { rock(n, j); card.querySelectorAll('.tabs button')[j].focus({ preventScroll: true }); });
  }

  // ---- Measure: taps make a line, the card shows its length and the heights along it
  const legs = [], STEPS = 360, far = km => km < 1 ? `${Math.round(km * 1000)} m` : km < 100 ? `${km.toFixed(km < 10 ? 2 : 1)} km` : `${Math.round(km).toLocaleString('en')} km`;
  let measuring = false, sum = 0;
  function measure(on) {
    if (!map?.getSource('measure')) return;
    if (on) choose(null);
    measuring = on; legs.length = 0; $('#measure').setAttribute('aria-pressed', on);
    map.doubleClickZoom[on ? 'disable' : 'enable']();                // quick taps are two points, not a zoom
    if (on) openMenu(false);
    drawn();
    if (!on) { if (touring && !chosen) tell(); else card.hidden = !chosen; }
  }
  $('#measure').onclick = () => measure(!measuring);
  function tap(e) {
    if (map.transform.isPointOnMapSurface?.(e.point) === false) return;  // beside the globe
    const p = { lng: e.lngLat.lng, lat: clamp(e.lngLat.lat, -85, 85) };
    if (legs.length && dist(legs.at(-1), p) < 1e-3) return;          // the same spot again
    legs.push(p); drawn();
  }
  // Points along the line, evenly spaced on the shortest way over the globe: [lng, lat, km from the start]
  function course() {
    const total = legs.slice(1).reduce((s, b, i) => s + dist(legs[i], b), 0), out = [];
    const ball = p => [Math.cos(p.lat * rad) * Math.cos(p.lng * rad), Math.cos(p.lat * rad) * Math.sin(p.lng * rad), Math.sin(p.lat * rad)];
    let gone = 0;
    legs.forEach((b, i) => {
      if (!i) return void out.push([b.lng, b.lat, 0]);
      const a = legs[i - 1], d = dist(a, b), w = d / R, n = clamp(Math.ceil(STEPS * d / (total || 1)), 1, STEPS), A = ball(a), B = ball(b);
      for (let k = 1; k <= n; k++) {
        const f = k / n, p = w < 1e-6 ? 1 - f : Math.sin((1 - f) * w) / Math.sin(w), q = w < 1e-6 ? f : Math.sin(f * w) / Math.sin(w), [x, y, z] = A.map((v, c) => v * p + B[c] * q);
        let lng = Math.atan2(y, x) / rad; lng += Math.round((out.at(-1)[0] - lng) / 360) * 360;   // no jump at 180 degrees
        out.push([lng, Math.atan2(z, Math.hypot(x, y)) / rad, gone + d * f]);
      }
      gone += d;
    });
    return out;
  }
  // Heights along it, from the live 200 m grid at the level that suits the spacing, else from the shipped tiles.
  async function heights(line, step) {
    const grid = 180 * rad * R / 512;                                 // km between heights at level 0
    if (!liveOff) try {
      const { url: base, depth } = LAYERS.find(l => l.id === 'elevation').live, z = clamp(Math.ceil(Math.log2(grid / step)), 0, depth);
      draw();
      const h = await new Promise((yes, no) => { const id = ++job; jobs.set(id, [yes, no, true]); setTimeout(() => { if (jobs.delete(id)) no(new Error('slow')); }, 15000); geo.postMessage({ id, z, base, points: line.map(([x, y]) => [x, y]) }); });
      if (h.every(Number.isFinite)) return [h, grid / 2 ** z];
    } catch (e) { console.warn('Shipped heights instead:', e.message); }
    const z = clamp(Math.ceil(Math.log2(FULL * 2 / step)), 2, DEM);
    return [await Promise.all(line.map(([x, y]) => height(x, y, z))), FULL * 2 / 2 ** z];
  }
  function drawn() {
    const line = course(), km = line.at(-1)?.[2] || 0, t = ++sum, one = (type, coordinates) => ({ type: 'Feature', properties: {}, geometry: { type, coordinates } }), all = features => ({ type: 'FeatureCollection', features });
    map.getSource('measure').setData(all([...(line.length > 1 ? [one('LineString', line.map(([x, y]) => [x, y]))] : []), ...legs.map(p => one('Point', [p.lng, p.lat]))]));
    // Hidden outright when empty: the source is emptied in a worker, and now and then the last redraw came before it was done
    for (const l of ['measure-edge', 'measure', 'measure-ends', 'spot']) map.setLayoutProperty(l, 'visibility', legs.length ? 'visible' : 'none');
    map.getSource('spot').setData(all([]));
    if (!measuring) return;
    const ready = km > 0;
    card.hidden = false;
    card.innerHTML = `<button class="x" type="button" aria-label="Stop measuring"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
      <p class="type">Measure</p><h2>${ready ? far(km) : legs.length ? 'Tap the end' : 'Tap the start'}</h2>
      ${ready ? '<svg class="graph" viewBox="0 0 320 106" role="img" aria-label="Heights along the line"></svg><p class="probe">Reading heights…</p><dl></dl>' : `<p class="origin">${legs.length ? 'More taps after that continue the line.' : 'Then tap where the line should end.'}</p>`}
      <div class="edit"><button type="button" class="undo">Undo</button><button type="button" class="clear">Clear</button></div>`;
    card.querySelector('.edit').hidden = !legs.length;
    card.querySelector('.x').onclick = () => measure(false);
    card.querySelector('.undo').onclick = () => { legs.pop(); drawn(); };
    card.querySelector('.clear').onclick = () => { legs.length = 0; drawn(); };
    if (!ready) return;
    const probe = card.querySelector('.probe');
    heights(line, km / STEPS).then(([h, grid]) => { if (t === sum && measuring) graph(line, km, h, grid); }).catch(e => { console.warn('No profile:', e.message); if (t === sum) probe.textContent = 'Heights are not available.'; });
  }
  function graph(line, km, h, grid) {
    const svg = card.querySelector('.graph'), probe = card.querySelector('.probe'), top = 6, foot = 86, left = 46, wide = 320 - left - 2;
    const high = h.reduce((b, v, i) => v > h[b] ? i : b, 0), low = h.reduce((b, v, i) => v < h[b] ? i : b, 0), room = Math.max(h[high] - h[low], 20) * .06, a = h[low] - room, b = h[high] + room;
    const X = i => left + line[i][2] / km * wide, Y = v => foot - (v - a) / (b - a) * (foot - top);
    const e = 10 ** Math.floor(Math.log10((b - a) / 2)), step = [5, 2, 1].map(k => k * e).find(s => (b - a) / s >= 2) || e, marks = [];
    for (let v = Math.ceil(a / step) * step; v <= b; v += step) marks.push(v);
    const say = v => `${v < 0 ? '−' : ''}${Math.abs(Math.round(v)).toLocaleString('en')}`, shape = Array.from(h, (v, i) => `${X(i).toFixed(1)} ${Y(v).toFixed(1)}`).join('L');
    let gone = 0; const turns = legs.slice(1, -1).map((p, i) => left + (gone += dist(legs[i], p)) / km * wide);
    svg.innerHTML = marks.map(v => `<path class="grid" d="M${left} ${Y(v).toFixed(1)}H318"/><text x="${left - 5}" y="${(Y(v) + 4).toFixed(1)}" text-anchor="end">${say(v)}</text>`).join('')
      + turns.map(x => `<path class="turn" d="M${x.toFixed(1)} ${top}V${foot}"/>`).join('')
      + `<path class="fall" d="M${left} ${foot}L${shape}L318 ${foot}Z"/><path class="rise" d="M${shape}"/><text x="${left}" y="102">0</text><text x="318" y="102" text-anchor="end">${far(km)}</text><g class="now-at" visibility="hidden"><path class="at" d="M0 ${top}V${foot}"/><circle r="3.500"/></g>`;
    const taller = (foot - top) / ((b - a) / 1000) / (wide / km), rest = `In metres, every ${far(Math.max(grid, km / STEPS))}${taller >= 1.5 ? `, ${taller < 10 ? taller.toFixed(1) : Math.round(taller).toLocaleString('en')}× too tall` : ''}`;
    probe.textContent = rest;
    card.querySelector('dl').innerHTML = [['Start', h[0]], ['End', h[h.length - 1]], ['Highest', h[high]], ['Lowest', h[low]]].map(([k, v]) => `<div><dt>${k}</dt><dd>${metres(v)}</dd></div>`).join('');
    const at = svg.querySelector('.now-at'), spot = map.getSource('spot');
    const slide = ev => {
      const box = svg.getBoundingClientRect(), want = clamp(((ev.clientX - box.left) / box.width * 320 - left) / wide, 0, 1) * km;
      let i = 0; while (i < line.length - 1 && line[i + 1][2] <= want) i++;
      if (i < line.length - 1 && want - line[i][2] > line[i + 1][2] - want) i++;
      at.setAttribute('visibility', 'visible'); at.setAttribute('transform', `translate(${X(i)} 0)`); at.lastChild.setAttribute('cy', Y(h[i]));
      probe.textContent = `${metres(h[i])} at ${far(line[i][2])}`;
      spot.setData({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: line[i].slice(0, 2) } });
    };
    svg.onpointerdown = svg.onpointermove = slide;
    svg.onpointerleave = () => { at.setAttribute('visibility', 'hidden'); probe.textContent = rest; spot.setData({ type: 'FeatureCollection', features: [] }); };
  }
  function visit(n, close) {
    const pad = room(); led = true;
    const px = Math.min(innerWidth * .42, innerHeight * .42, (innerHeight - pad.top - pad.bottom) * .9), lat = clamp(n.lat, -84, 84);
    if (close) map.setMaxZoom(near(n.lon, n.lat)?.closest || DEEP);
    if (n.bounds && !close) {                                       // a rover's whole path, in the space nothing covers
      const [[w, s], [e, t]] = n.bounds, up = v => Math.asinh(Math.tan(v * rad)) / 2 / Math.PI, free = { ...pad, bottom: Math.max(pad.bottom, innerHeight - $('#dock').getBoundingClientRect().top) };
      if (innerWidth > 1000) { free.left = Math.max(free.left, card.getBoundingClientRect().right); free.right = innerWidth - panel.getBoundingClientRect().left; }
      else {
        const [tools, read] = ['#tools', '#read'].map(i => $(i).getBoundingClientRect());
        if (tools.width && innerHeight > 480) free.right = Math.max(free.right, innerWidth - tools.left);
        if (read.width && innerWidth <= 600) free.bottom = Math.max(free.bottom, innerHeight - read.top);
      }
      const fits = .84 * Math.min((innerWidth - free.left - free.right) / ((e - w) / 360), (innerHeight - free.top - free.bottom) / (up(t) - up(s))) / 512;
      return map.flyTo({ center: [(w + e) / 2, (s + t) / 2], zoom: clamp(Math.log2(fits), 6, DEEP), speed: 1.1, maxDuration: 4500, padding: free });
    }
    const zoom = close || clamp(Math.log2(px * FULL * Math.cos(lat * rad) / (n.km || (n.kind === 'landing' ? n.exact ? 40 : 300 : 900))), 1.6, 12.5);
    map.flyTo({ center: [n.lon, lat], zoom, speed: 1.1, maxDuration: 4500, padding: pad });
  }
  // ---- Links
  // What the card shows, as it is called in a link
  const here = () => chosen?.id || (touring ? `tour-${touring.t.id}/${touring.i}` : '');
  function address() {
    const [id, at] = location.hash.slice(1).split('@'); if (at && id === here()) return;     // still the view that was linked
    try { history.replaceState(null, '', here() ? '#' + here() : location.pathname + location.search); } catch { }
  }
  // The part of a link that says how the map looks now
  function view() {
    const c = map.getCenter().wrap(), z = map.getZoom(), d = z > 13 ? 6 : z > 8 ? 5 : 3, b = Math.round(map.getBearing()), p = Math.round(map.getPitch());
    return '@' + [+c.lat.toFixed(d), +c.lng.toFixed(d), whole() ? 'globe' : +z.toFixed(2) + 'z', b && b + 'b', p && p + 'p', layer, layer !== 'ctx' && blend && blend + 'mix', saved.flat && 'flat', saved.relief && '3d', saved.sea && 'sea'].filter((v, i) => i < 2 || v).join(',');
  }
  // The address keeps the link that was opened until the map is moved away from it.
  function moved() {
    const [id, at] = location.hash.split('@'); if (!at || !settled) return;
    const v = aim().v, c = map.getCenter();
    if (v && (v.w ? whole() : Math.abs(map.getZoom() - v.z) < .02) && dist({ lng: v.c[0], lat: v.c[1] }, c) < 6 * FULL / 2 ** map.getZoom()) return;
    try { history.replaceState(null, '', id.length > 1 ? id : location.pathname + location.search); } catch { }
  }
  function fromHash(before, opening) {
    const hash = location.hash, { id, v } = aim(), [, name, stop] = /^tour-([^/]+)(?:\/(\d+))?$/.exec(id) || [], t = tours.find(t => t.id === name), n = byId.get(id);
    // Reloading keeps the view that was left; following a link flies to its place.
    const look = opening && !given ? null : v, still = !!look || id === before;
    if (t) tour(t, clamp(+stop || 0, 0, t.stops.length), !still); else { leave(); if (n) choose(n, !still); else if (!opening) choose(null); }
    if (still && (t || n)) { led = true; if (opening) map.setPadding(room()); }
    if (!look) return;
    if (!opening) {
      if (look.layer && look.layer !== layer || look.blend !== blend) { blend = look.blend; $('#blend').value = blend; keep({ blend }); pick(look.layer || layer); }
      if (look.flat !== !!saved.flat) setFlat(look.flat);
      if (look.relief !== !!saved.relief) setRelief(look.relief);
      if (look.sea !== !!saved.sea) setSea(look.sea);
      map.setMaxZoom(near(...look.c)?.closest || DEEP);
      map.flyTo({ center: look.c, zoom: look.w ? fit : look.z, bearing: look.b, pitch: look.p, maxDuration: 4500, padding: led ? room() : edges() });
    }
    try { history.replaceState(null, '', hash); } catch { }
  }
  let hush;
  function say(text) { fail(text); clearTimeout(hush); hush = setTimeout(() => { if ($('#status').textContent === text) fail(''); }, 2500); }
  $('#share').onclick = async () => {
    if (!map || !settled) return;
    const url = `${location.origin}${location.pathname}#${here()}${view()}`;
    if (navigator.share && matchMedia('(pointer: coarse)').matches) {
      try { return await navigator.share({ title: 'Mars map', url }); } catch (e) { if (e.name === 'AbortError') return; }
    }
    try { await navigator.clipboard.writeText(url); say('Link to this view copied'); } catch { prompt('Link to this view', url); }
  };

  // ---- Guided tours, from data/tours.json: a card for each stop, and between stops the map follows the rover's own path.
  // Stop 0 is the whole path. A place tapped on the way opens its card; closing that one brings the tour's back.
  let touring = null; const tracks = new Map();                     // tracks: each rover's stops, [lng, lat, sol]
  function stopOf({ t, i }) {
    if (!i) return { name: t.name, text: t.text, whole: true };
    const s = t.stops[i - 1], n = s.now && byId.get(t.rover + '-rover');
    return n ? { ...s, lon: n.lon, lat: n.lat, sol: n.sol, date: n.date, km: n.driven, ele: n.ele } : s;
  }
  function tour(t, i, fly = true) {
    const was = touring?.t === t ? stopOf(touring) : null;
    if (measuring) measure(false);
    touring = { t, i };
    if (!was) for (const k of ['rover', 'sample']) if (!KINDS.find(o => o.id === k).on) setKind(k, true);
    if (!was && fly && layer === 'elevation') pick('color');
    choose(null);
    if (!fly) return;
    const s = stopOf(touring);
    if (s.whole) {
      const all = t.stops.map(s => [s.lon, s.lat]), ends = f => [0, 1].map(k => f(...all.map(p => p[k])));
      visit({ kind: 'rover', lon: s.lon, lat: all[0][1], bounds: byId.get(t.rover + '-rover')?.bounds || [ends(Math.min), ends(Math.max)] });
    } else if (!along(t, was, s)) visit({ kind: 'rover', lon: s.lon, lat: s.lat }, s.z);
  }
  const dot = p => { map.getSource('spot')?.setData({ type: 'FeatureCollection', features: p ? [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: p } }] : [] }); if (p) map.setLayoutProperty('spot', 'visibility', 'visible'); };
  function leave() { if (touring) { touring = null; dot(); } }
  const quit = () => { leave(); choose(null); };
  function tell() {
    const { t, i } = touring, s = stopOf(touring), last = t.stops.length, held = card.contains(document.activeElement), start = t.stops[0].ele, up = s.ele - start;
    dot(s.whole || s.now || s.pinned ? null : [s.lon, s.lat]);
    card.hidden = false;
    card.innerHTML = `<button class="x" type="button" aria-label="End the tour"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
      <p class="type">${i ? `${esc(t.name)}, ${i} of ${last}` : `Tour, ${last} stops`}</p><h2>${esc(s.name)}</h2>
      ${s.photo ? `<div class="photos one"><a href="${esc(s.photo.link)}" target="_blank" rel="noopener"><img src="data/tours/${esc(s.photo.file)}" alt="${esc(s.photo.text)}, full picture at NASA" width="640" height="360"><span>${esc(s.photo.text)}</span></a></div>` : ''}
      <p class="origin">${esc(s.text)}</p>
      ${s.whole ? '' : `<dl class="three"><div><dt>Sol ${s.sol.toLocaleString('en')}</dt><dd>${dated(s.date)}</dd></div><div><dt>Driven</dt><dd>${s.km.toFixed(1)} km</dd></div><div><dt>From landing</dt><dd>${up ? `${Math.abs(up).toLocaleString('en')} m ${up < 0 ? 'down' : 'up'}` : 'Start'}</dd></div></dl>`}
      <footer class="steps">${i ? '<button type="button" class="back">Back</button>' : ''}<button type="button" class="next">${!i ? 'Start' : i < last ? 'Next' : 'Finish'}</button></footer>`;
    card.querySelector('.x').onclick = quit;
    card.querySelector('.back')?.addEventListener('click', () => tour(t, i - 1));
    const next = card.querySelector('.next'); next.onclick = () => i < last ? tour(t, i + 1) : quit();
    if (held) next.focus({ preventScroll: true });
    if (i < last && t.stops[i].photo) new Image().src = 'data/tours/' + t.stops[i].photo.file;
  }
  // Flies from one stop to another the way the rover drove, higher up on long stretches. False if that way is not known, or the map is elsewhere.
  function along(t, a, b) {
    const c = map.getCenter(), all = tracks.get(t.rover);
    if (quiet || !all || !a?.sol && a?.sol !== 0 || dist({ lng: a.lon, lat: a.lat }, c) > 1 || map.getZoom() < 12) return false;
    const lo = Math.min(a.sol, b.sol), hi = Math.max(a.sol, b.sol), way = all.filter(p => p[2] > lo && p[2] < hi); if (a.sol > b.sol) way.reverse();
    const line = [[c.lng, c.lat], ...way, [b.lon, b.lat]], sum = [0];
    for (let i = 1; i < line.length; i++) sum.push(sum[i - 1] + dist({ lng: line[i - 1][0], lat: line[i - 1][1] }, { lng: line[i][0], lat: line[i][1] }));
    const total = sum.at(-1); if (total < .02) return false;
    const point = d => { let i = 1; while (i < line.length - 1 && sum[i] < d) i++; const f = clamp((d - sum[i - 1]) / (sum[i] - sum[i - 1] || 1), 0, 1); return [0, 1].map(k => line[i - 1][k] + (line[i][k] - line[i - 1][k]) * f); };
    const smooth = d => { const w = Math.min(d, total - d, total * .08), ps = Array.from({ length: 9 }, (_, i) => point(d + w * (i - 4) / 4)); return [0, 1].map(k => ps.reduce((s, p) => s + p[k], 0) / 9); };
    const duration = clamp(1800 + total * 900, 2500, 9000), from = map.getZoom(), most = near(b.lon, b.lat)?.closest || DEEP, to = Math.min(b.z, most);
    const cruise = Math.log2(400 * duration / 1000 * FULL * Math.cos(b.lat * rad) / total), dip = Math.max(0, Math.min(from, to) - cruise);
    led = true; map.stop();
    if (map.getMaxZoom() < most) map.setMaxZoom(most);
    let now = 0; const steer = () => ({ center: new maplibregl.LngLat(...smooth(now * total)), zoom: from + (to - from) * now - dip * Math.sin(Math.PI * now) ** 2 });
    map.transformCameraUpdate = steer;
    map.once('moveend', () => { if (map.transformCameraUpdate === steer) map.transformCameraUpdate = null; });
    map.easeTo({ center: [b.lon, b.lat], zoom: to, duration, padding: room(), easing: x => now = x * x * (3 - 2 * x) });
    return true;
  }
  addEventListener('hashchange', () => { if (map?.getLayer('path-edge')) fromHash(); });

  function offline() { if (window.INSTALLABLE && 'serviceWorker' in navigator && isSecureContext) navigator.serviceWorker.register('sw.js').catch(e => console.warn('Offline use is off:', e.message)); }

  // ---- Search
  const q = $('#q'), hits = $('#hits'), find = $('#find'); let found = [], at = 0, held = false;
  function search() {
    const t = plain(q.value.trim());
    found = !t ? [...tours, ...STARTERS.map(i => byId.get(i)).filter(Boolean)]
      : [...tours.filter(o => t.length > 2 && o.key.includes(t)).map(o => [o.key.startsWith(t) || 'tours'.startsWith(t) ? -1 : 5, o]), ...names.map(n => [n.key === t ? 0 : n.key.startsWith(t) ? 1 : n.key.includes(' ' + t) ? 2 : n.key.includes(t) ? 3 : n.also?.includes(t) ? 4 : 9, n]).filter(r => r[0] < 9)].sort((a, b) => a[0] - b[0] || a[1].rank - b[1].rank || 0).slice(0, 40).map(r => r[1]);
    at = 0;
    hits.innerHTML = found.length ? found.map((n, i) => `<li role="option" id="hit-${i}" data-i="${i}"><b>${esc(n.name)}</b><span>${n.stops ? `Tour, ${n.stops.length} stops` : esc(typeOf(n))}${n.km ? ', ' + (n.km < 10 ? n.km : Math.round(n.km).toLocaleString('en')) + ' km' : ''}</span></li>`).join('') : `<li class="none">No feature is called “${esc(q.value.trim())}”</li>`;
    hits.scrollTop = 0; mark(); openHits(true);
  }
  function mark() { hits.querySelectorAll('[role=option]').forEach((li, i) => { li.setAttribute('aria-selected', i === at); if (i === at) li.scrollIntoView({ block: 'nearest' }); }); if (found.length) q.setAttribute('aria-activedescendant', 'hit-' + at); else q.removeAttribute('aria-activedescendant'); }
  function openHits(on) { if (!on) held = false; hits.hidden = !on; find.classList.toggle('searching', on); q.setAttribute('aria-expanded', on); if (on) card.hidden = true; else { card.hidden = !chosen && !measuring && !touring; } }
  function take(n) { if (!n || !map) return; q.value = ''; q.blur(); openHits(false); if (n.stops) return tour(n, 0); leave(); choose(n, true); }
  q.addEventListener('focus', () => names.length && search());
  q.addEventListener('input', search);
  // A touch on the list takes the focus from the field before it counts as a click, so the list stays until something is picked or
  // the touch lands elsewhere. Closing on blur alone took it away from under the finger.
  q.addEventListener('blur', () => { if (!held) openHits(false); });
  addEventListener('pointerdown', e => { held = hits.contains(e.target); if (!hits.hidden && !find.contains(e.target)) { q.blur(); openHits(false); } }, true);
  q.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (found.length) at = (at + (e.key === 'ArrowDown' ? 1 : -1) + found.length) % found.length; mark(); }
    else if (e.key === 'Escape') { q.value = ''; held = false; q.blur(); }
  });
  find.addEventListener('submit', e => { e.preventDefault(); take(found[at]); });
  hits.addEventListener('pointerdown', e => e.preventDefault());
  hits.addEventListener('click', e => { const li = e.target.closest('[data-i]'); if (li) take(found[+li.dataset.i]); });

  addEventListener('keydown', e => {
    if (e.target.matches('input[type=search]') || e.metaKey || e.ctrlKey || e.altKey) return;
    const l = LAYERS.find(l => l.key === e.key);
    if (l) pick(l.id); else if (e.key === '/') { e.preventDefault(); q.focus(); } else if (e.key === 'm' && map) measure(!measuring); else if (e.key === 'Escape' && menuOpen()) openMenu(false); else if (e.key === 'Escape' && map) measuring ? measure(false) : touring && !chosen ? quit() : choose(null);
  });
}
