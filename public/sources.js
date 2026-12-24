// Where each layer's pixels come from.
// Every layer has a global pyramid shipped in tiles/, down to zoom `shipped` (6 is 1.3 km per pixel, 7 is 650 m).
// `live` adds deeper tiles from a public ArcGIS server once zoomed in. Those servers cut
// tiles in latitude and longitude, so geo-worker.js redraws them in the map's projection.
//   depth: the server's deepest useful level
//   heights: tiles hold metres (LERC), which geo-worker.js colors and shades like the shipped ones
const ESRI = 'https://astro.arcgis.com/arcgis/rest/services/OnMars/';
window.LAYERS = [
  { id: 'elevation', key: '1', name: 'Elevation', shipped: 7, note: 'HRSC, 200 m', baked: 'MOLA, 650 m', credit: 'Elevation: ESA HRSC / NASA MOLA / USGS / Esri', live: { url: ESRI + 'MDEM200M/ImageServer/tile/', depth: 7, heights: true } },
  { id: 'color', key: '2', name: 'Color', shipped: 6, note: 'Viking, 232 m', baked: 'Viking, 1.3 km', credit: 'Color: NASA Viking MDIM 2.1 / USGS / Esri', live: { url: ESRI + 'MDIM/MapServer/tile/', depth: 7 } },
  { id: 'ctx', key: '3', name: 'CTX', shipped: 6, note: 'MRO, 5 m', baked: 'MRO, 1.3 km', credit: 'CTX V01: NASA/JPL/MSSS/The Murray Lab / Esri', live: { url: ESRI + 'CTX1/MapServer/tile/', depth: 12 } }
];
window.INSTALLABLE = true; // registers sw.js for offline use
// Must match RAMP in tools/bake_tiles.py; live heights are colored with it too
window.RAMP = [[-8200, '#1b1f5e'], [-6000, '#24479b'], [-4500, '#2f7bb5'], [-3000, '#5fb0b3'], [-1500, '#a9cfa6'], [0, '#ecdfa9'],
  [1500, '#e6b566'], [3000, '#d3804a'], [5000, '#b1503a'], [8000, '#8a3440'], [12000, '#a77a86'], [16000, '#d9c6cb'], [21300, '#ffffff']];
