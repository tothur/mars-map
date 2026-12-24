// Layers for a host that may not load tiles from other sites: shipped pyramid only.
window.LAYERS = [
  { id: 'elevation', key: '1', name: 'Elevation', shipped: 6, note: 'MOLA, 1.3 km', credit: 'Elevation: NASA MGS MOLA / USGS' },
  { id: 'color', key: '2', name: 'Color', shipped: 6, note: 'Viking, 1.3 km', credit: 'Color: NASA Viking MDIM 2.1 / USGS / Esri' },
  { id: 'ctx', key: '3', name: 'CTX', shipped: 6, note: 'MRO, 1.3 km', credit: 'CTX V01: NASA/JPL/MSSS/The Murray Lab / Esri' }
];
// Must match RAMP in tools/bake_tiles.py
window.RAMP = [[-8200, '#1b1f5e'], [-6000, '#24479b'], [-4500, '#2f7bb5'], [-3000, '#5fb0b3'], [-1500, '#a9cfa6'], [0, '#ecdfa9'],
  [1500, '#e6b566'], [3000, '#d3804a'], [5000, '#b1503a'], [8000, '#8a3440'], [12000, '#a77a86'], [16000, '#d9c6cb'], [21300, '#ffffff']];
