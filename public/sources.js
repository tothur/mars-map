// Where each layer's pixels come from.
// Every layer has a global pyramid shipped in tiles/, down to zoom `shipped` (6 is 1.3 km per pixel, 7 is 650 m).
// `live` adds deeper tiles from a public ArcGIS server once zoomed in. Those servers cut
// tiles in latitude and longitude, so geo-worker.js redraws them in the map's projection.
//   depth: the server's deepest useful level
//   detail: grey tiles from here in the colors of `url` (near the poles only beyond level 7)
//   heights: tiles hold metres (LERC), which geo-worker.js colors and shades like the shipped ones
const ESRI = 'https://astro.arcgis.com/arcgis/rest/services/OnMars/';
window.LAYERS = [
  { id: 'elevation', key: '1', name: 'Elevation', shipped: 7, note: 'HRSC, 200 m', baked: 'MOLA, 650 m', credit: 'Elevation: ESA HRSC / NASA MOLA / USGS / Esri', live: { url: ESRI + 'MDEM200M/ImageServer/tile/', depth: 7, heights: true } },
  { id: 'color', key: '2', name: 'Color', shipped: 6, note: 'Viking on CTX', baked: 'Viking, 1.3 km', credit: 'Color: NASA Viking MDIM 2.1 / USGS / Esri. Close up, Viking color (232 m) on CTX detail (5 m): NASA/JPL/MSSS/The Murray Lab', live: { url: ESRI + 'MDIM/MapServer/tile/', depth: 12, detail: ESRI + 'CTX1/MapServer/tile/' } },
  { id: 'ctx', key: '3', name: 'CTX', shipped: 6, note: 'MRO, 5 m', baked: 'MRO, 1.3 km', credit: 'CTX V01: NASA/JPL/MSSS/The Murray Lab / Esri', live: { url: ESRI + 'CTX1/MapServer/tile/', depth: 12 } }
];
// HiRISE imagery laid over CTX, and with `tint` over Color, close up. One entry per place.
//   from: zoom where it appears; depth: the mosaics' deepest level; closest: how far one may zoom in there
//   mosaics: the first wins wherever it has pixels, the next fills in around it
//     gain, offset: brightness matched to CTX, measured where they overlap
//   mask: where a `masked` mosaic is real HiRISE (tools/hirise_mask.py): 8 cells to a level 13 tile, from this column and row on
//   tint: natural color for the Color layer, baked by tools/bake_hirise_color.py from HiRISE's red and blue-green light.
//     Tiles hold blue-green / red as a logarithm from `low` to `high` (red channel), and where there is any (green channel).
//     It appears at a `from` of its own, sooner than over CTX, because Viking is blurry long before: tiles must reach level from - 1.
//     Raise `version` when they are baked anew, or devices keep the ones they saved
const TREK = 'https://trek.nasa.gov/tiles/Mars/EQ/', END = '/1.0.0/default/default028mm/', CELLS = 8 * 2 ** 14;
const HIRISE = 'HiRISE: NASA/JPL/University of Arizona/USGS';
// photos: single HiRISE pictures around the mosaics (tools/hirise_photos), streamed from USGS's public store from zoom 14 on.
//   list, map: where each lies and which one shows where. Until zoom 14 the Color layer colors CTX there, moved by `shift`
//   (level 13 pixels) to where the pictures are
// tint.fine: the tiles, first and last column and row, that also exist at the deepest level
const photos = (id, shift, bounds) => ({ list: `data/photos-${id}.json`, map: `data/photos-${id}.png`, ctx: ESRI + 'CTX1/MapServer/tile/', shift, bounds });
const BEAGLE2 = [90, 11.1621, 91.0107, 11.8652], SCHIAPARELLI = [-6.8994, -2.4609, -5.6689, -1.4062], PHOENIX = [-126.958, 67.8076, -124.3652, 68.5107], PATHFINDER = [-33.3545, 18.7646, -33.0029, 19.4238], VIKING1 = [-48.1641, 22.0166, -47.5928, 22.5879], VIKING2 = [133.9014, 47.2412, 134.5605, 48.1201];
const ELYSIUM = [134.9121, 3.9111, 136.4062, 4.9658], UTOPIA = [109.5996, 24.4336, 110.4785, 25.6201], GUSEV = [175.21, -15.5127, 176.1328, -13.8867], MERIDIANI = [-5.7568, -2.9004, -4.8779, -1.7578], OXIA = [-25.6201, 17.3584, -23.1592, 18.9844], JEZERO = [76.6846, 17.2705, 77.959, 19.1602], GALE = [136.8896, -5.6689, 138.0762, -3.9111];
window.CLOSEUPS = [
  {
    id: 'jezero', from: 12, depth: 17, closest: 18.5, bounds: JEZERO, note: 'MRO, to 25 cm', credit: HIRISE,
    mask: { url: 'data/hirise.png', cells: CELLS, x: 11682 * 8, y: 3224 * 8 },
    photos: photos('jezero', [7, -9], JEZERO),
    tint: { url: 'tiles/jezero/', version: 3, from: 9, depth: 13, fine: [11706, 3246, 11722, 3262], low: .45, high: .70, gain: 1.12, bounds: JEZERO, note: 'HiRISE, 25 cm' },
    mosaics: [
      { url: TREK + 'JEZ_hirise_soc_006_orthoMosaic_25cm_Eqc_latTs0_lon0_first_dd' + END, gain: 1, offset: 0, bounds: [77.2229, 18.3068, 77.584, 18.6693] },
      { url: TREK + 'NES_JEZ_MID_Visible_Mosaic_HiRISE_CTX_HRSC_GCS_MARS_07-10-2018' + END, gain: 1.3, offset: -57, masked: true, bounds: [76.7913, 17.5792, 77.7314, 18.6926] }
    ]
  },
  {
    id: 'gale', from: 12, depth: 17, closest: 18.5, bounds: GALE, note: 'MRO, to 25 cm', credit: HIRISE,
    mask: { url: 'data/hirise-gale.png', cells: CELLS, x: 14422 * 8, y: 4274 * 8 },
    photos: photos('gale', [-19, -5], GALE),
    tint: { url: 'tiles/gale/', version: 2, from: 9, depth: 13, fine: [14432, 4289, 14460, 4320], low: .30, high: .70, gain: 1, bounds: GALE, note: 'HiRISE, 25 cm' },
    mosaics: [{ url: TREK + 'curiosity_hirise_mosaic' + END, gain: .75, offset: 34, masked: true, depth: 16, bounds: [137.1225, -4.9255, 137.7298, -4.249] }]
  },
  {                                                              // where Rosalind Franklin is to land: single photos only, fitted to CTX
    id: 'oxia', from: 13, depth: 17, closest: 18.5, bounds: OXIA, note: 'MRO, to 25 cm', credit: HIRISE,
    mask: { url: 'data/hirise-oxia.png', cells: CELLS, x: 7026 * 8, y: 3232 * 8 },
    photos: photos('oxia', [0, 0], OXIA),
    tint: { url: 'tiles/oxia/', version: 1, from: 9, depth: 12, low: .50, high: .72, gain: 1, bounds: OXIA, note: 'HiRISE, 25 cm' },
    mosaics: []
  },
  {                                                              // Opportunity's route and Endeavour crater: single photos only, as above
    id: 'meridiani', from: 13, depth: 17, closest: 18.5, bounds: MERIDIANI, note: 'MRO, to 25 cm', credit: HIRISE,
    mask: { url: 'data/hirise-meridiani.png', cells: CELLS, x: 7930 * 8, y: 4176 * 8 },
    photos: photos('meridiani', [0, 0], MERIDIANI),
    tint: { url: 'tiles/meridiani/', version: 1, from: 9, depth: 12, low: .50, high: .72, gain: 1, bounds: MERIDIANI, note: 'HiRISE, 25 cm' },
    mosaics: []
  },
  {                                                              // Spirit's route, the Columbia Hills and the ground around: single photos only, as above
    id: 'gusev', from: 13, depth: 17, closest: 18.5, bounds: GUSEV, note: 'MRO, to 25 cm', credit: HIRISE,
    mask: { url: 'data/hirise-gusev.png', cells: CELLS, x: 16166 * 8, y: 4728 * 8 },
    photos: photos('gusev', [0, 0], GUSEV),
    tint: { url: 'tiles/gusev/', version: 1, from: 9, depth: 12, low: .38, high: .58, gain: 1, bounds: GUSEV, note: 'HiRISE, 25 cm' },
    mosaics: []
  },
  {                                                              // Zhurong's route and the ground around: single photos only, as above
    id: 'utopia', from: 13, depth: 17, closest: 18.5, bounds: UTOPIA, note: 'MRO, to 25 cm', credit: HIRISE,
    mask: { url: 'data/hirise-utopia.png', cells: CELLS, x: 13180 * 8, y: 2930 * 8 },
    photos: photos('utopia', [0, 0], UTOPIA),
    tint: { url: 'tiles/utopia/', version: 1, from: 9, depth: 12, low: .38, high: .58, gain: 1, bounds: UTOPIA, note: 'HiRISE, 25 cm' },
    mosaics: []
  },
  {                                                              // InSight and the plain around it: single photos only, as above
    id: 'elysium', from: 13, depth: 17, closest: 18.5, bounds: ELYSIUM, note: 'MRO, to 25 cm', credit: HIRISE,
    mask: { url: 'data/hirise-elysium.png', cells: CELLS, x: 14332 * 8, y: 3870 * 8 },
    photos: photos('elysium', [0, 0], ELYSIUM),
    tint: { url: 'tiles/elysium/', version: 1, from: 9, depth: 12, low: .36, high: .54, gain: 1, bounds: ELYSIUM, note: 'HiRISE, 25 cm' },
    mosaics: []
  },
  {                                                              // Pathfinder and Sojourner in Ares Vallis: single photos only, as above
    id: 'pathfinder', from: 13, depth: 17, closest: 18.5, bounds: PATHFINDER, note: 'MRO, to 25 cm', credit: HIRISE,
    mask: { url: 'data/hirise-pathfinder.png', cells: CELLS, x: 6674 * 8, y: 3212 * 8 },
    photos: photos('pathfinder', [0, 0], PATHFINDER),
    tint: { url: 'tiles/pathfinder/', version: 1, from: 9, depth: 12, low: .42, high: .63, gain: 1, bounds: PATHFINDER, note: 'HiRISE, 25 cm' },
    mosaics: []
  },
  {                                                              // Viking 1: single photos only, as above
    id: 'viking1', from: 13, depth: 17, closest: 18.5, bounds: VIKING1, note: 'MRO, to 25 cm', credit: HIRISE,
    mask: { url: 'data/hirise-viking1.png', cells: CELLS, x: 6000 * 8, y: 3068 * 8 },
    photos: photos('viking1', [0, 0], VIKING1),
    tint: { url: 'tiles/viking1/', version: 1, from: 9, depth: 12, low: .42, high: .63, gain: 1, bounds: VIKING1, note: 'HiRISE, 25 cm' },
    mosaics: []
  },
  {                                                              // Viking 2: single photos only, as above
    id: 'viking2', from: 13, depth: 17, closest: 18.5, bounds: VIKING2, note: 'MRO, to 25 cm', credit: HIRISE,
    mask: { url: 'data/hirise-viking2.png', cells: CELLS, x: 14286 * 8, y: 1906 * 8 },
    photos: photos('viking2', [0, 0], VIKING2),
    tint: { url: 'tiles/viking2/', version: 1, from: 9, depth: 12, low: .35, high: .53, gain: 1, bounds: VIKING2, note: 'HiRISE, 25 cm' },
    mosaics: []
  },
  {                                                              // Beagle 2 in Isidis Planitia: single photos only, as above
    id: 'beagle2', from: 13, depth: 17, closest: 18.5, bounds: BEAGLE2, note: 'MRO, to 25 cm', credit: HIRISE,
    mask: { url: 'data/hirise-beagle2.png', cells: CELLS, x: 12288 * 8, y: 3556 * 8 },
    photos: photos('beagle2', [0, 0], BEAGLE2),
    tint: { url: 'tiles/beagle2/', version: 1, from: 9, depth: 12, low: .40, high: .62, gain: 1, bounds: BEAGLE2, note: 'HiRISE, 25 cm' },
    mosaics: []
  },
  {                                                              // Schiaparelli, reaching a little into Opportunity's area: single photos only, as above
    id: 'schiaparelli', from: 13, depth: 17, closest: 18.5, bounds: SCHIAPARELLI, note: 'MRO, to 25 cm', credit: HIRISE,
    mask: { url: 'data/hirise-schiaparelli.png', cells: CELLS, x: 7878 * 8, y: 4160 * 8 },
    photos: photos('schiaparelli', [0, 0], SCHIAPARELLI),
    tint: { url: 'tiles/schiaparelli/', version: 1, from: 9, depth: 12, low: .50, high: .72, gain: 1, bounds: SCHIAPARELLI, note: 'HiRISE, 25 cm' },
    mosaics: []
  },
  {                                                              // Phoenix: as above, but photos from a polar map, turned by the app. The map shows ground this far north 2.7 times larger: one level less
    id: 'phoenix', from: 13, depth: 16, closest: 17.5, bounds: PHOENIX, note: 'MRO, to 25 cm', credit: HIRISE,
    mask: { url: 'data/hirise-phoenix.png', cells: CELLS, x: 2414 * 8, y: 978 * 8 },
    photos: photos('phoenix', [0, 0], PHOENIX),
    tint: { url: 'tiles/phoenix/', version: 1, from: 9, depth: 12, low: .36, high: .56, gain: 1, bounds: PHOENIX, note: 'HiRISE, 25 cm' },
    mosaics: []
  }
];
// Height tiles the live server stores damaged, rebuilt around Gale by tools/bake_heights.py. Elsewhere geo-worker.js notices and uses the level above.
window.MENDED = ['7/65/224', '7/65/225', '7/65/226', '7/66/223', '7/66/224', '7/66/225', '7/66/226', '7/66/227', '7/66/229', '7/67/223', '7/67/224', '7/67/225', '7/67/226', '7/67/227', '7/67/228', '7/67/229', '7/68/223', '7/68/224', '7/68/225', '7/68/226', '7/68/227', '7/68/228', '7/69/223', '7/69/224', '7/69/226', '7/69/228', '7/70/226', '7/70/229'];
window.INSTALLABLE = true; // registers sw.js for offline use
// Must match RAMP in tools/bake_tiles.py; live heights are colored with it too
window.RAMP = [[-8200, '#1b1f5e'], [-6000, '#24479b'], [-4500, '#2f7bb5'], [-3000, '#5fb0b3'], [-1500, '#a9cfa6'], [0, '#ecdfa9'],
  [1500, '#e6b566'], [3000, '#d3804a'], [5000, '#b1503a'], [8000, '#8a3440'], [12000, '#a77a86'], [16000, '#d9c6cb'], [21300, '#ffffff']];
