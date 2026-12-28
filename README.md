# Mars map

A full-screen map of Mars, as a globe or flat, with three layers, every IAU place name and the spacecraft landing sites.

    node serve.mjs        # then open http://localhost:8080

There is no build step and nothing to install. `public/` is the whole site: put it on any static host.

## Install it as an app

Open https://tothur.github.io/mars-map/ (deployed from `main` by `.github/workflows/pages.yml`), or serve it yourself over HTTPS or `localhost`, then:

- iPhone and iPad: Safari, Share, Add to Home Screen
- Android and desktop Chrome or Edge: Install app in the menu

It opens full screen with its own icon. After the first visit the whole globe works offline at overview zoom; closer views work offline where you have already looked. Live CTX and Color close-ups need a connection.

## iPhone Duo

The layout follows the space it gets, so it fits both screens and Split View. Folded, an open card replaces the other controls so the place stays in view. Open on its side it is a spread: search, card and readout on the left page, controls on the right, none on the fold. Safari reports folding only as a resize; when it settles, a globe shown whole is fitted to the new screen and a chosen place is moved clear of its card (`settle()` in `app.js`). Page sizes come from published measurements: 382 x 580 folded, 951 x 537 open in Safari, 867 x 594 open from the Home Screen, 669 x 825 upright.

## Layers

| Layer | Source | Shipped in `tiles/` | Live when zoomed in |
|---|---|---|---|
| Elevation | MGS MOLA, 463 m heights, shaded and colored here; close up, the USGS blend of MOLA with Mars Express HRSC stereo | to 650 m per pixel | to 200 m, Esri |
| Color | Viking MDIM 2.1 colorized mosaic, saturation raised slightly in `app.js` | to 1.3 km | Viking's color on CTX's 5 m detail; plain Viking near the poles until zoom 9, Esri |
| CTX | Murray Lab global mosaic V01 | to 1.3 km | to 5 m, Esri |

The 200 m blend is truly sharper over the 44% of Mars that HRSC stereo covers; elsewhere it is MOLA on a finer grid. Its heights are shaded in the browser with the same colors as the shipped map. The elevation readout and 3D terrain use the same grid when zoomed in, and the shipped MOLA heights otherwise.

Close up in and around Jezero crater, CTX turns into HiRISE at up to 30 cm per pixel, from NASA Trek (`CLOSEUPS` in `sources.js`). Two mosaics are merged: the USGS 25 cm one made for the Perseverance landing on top, and around it JPL's wider one (76.8 to 77.7° E, 17.6 to 18.7° N: Jezero, Midway, northeast Syrtis), shown only where `data/hirise.png` says it is real HiRISE (55% of that box) and not CTX or HRSC filler. The two disagree by about 30 m where they meet. The map zooms further in there than elsewhere, and cards of places inside have a HiRISE button.

In Jezero the Color layer turns into HiRISE too, in color close to natural. It does so three zoom levels sooner than CTX (`tint.from`), because Viking is blurry by then. HiRISE photographs only the middle fifth of each picture in color, so `tools/bake_hirise_color.py` lines up 97 pictures from USGS's public store (`astrogeo-ard` on Amazon S3), evens out their tints and bakes the ratio of blue-green to red light into `tiles/jezero` at 5 m per pixel; the app lays it over the sharp grey mosaics (`tint` in `sources.js`). HiRISE has no separate blue filter, so blue is estimated from the other two. The color covers all the sharp ground in the box (77.2 to 77.6° E, 18.3 to 18.7° N), 94% of it. On 17% of that ground no color picture was available, so its tint is a smooth average of what surrounds it; hiding known strips the same way puts the error at about 1 step in 255, and under 5 for 95% of pixels.

Gale crater has the same around Curiosity's landing site, its route and the foot of Mount Sharp (137.1 to 137.7° E, 4.2 to 4.9° S), at 60 cm per pixel: Trek's Curiosity mosaic, shown on the half of it that `data/hirise-gale.png` marks as real HiRISE. Its color comes from 125 pictures, lined up slope by slope. There 32% of the ground had no color picture. Tint follows brightness in Gale (dark sand is bluer, bright dust redder), so the estimate uses that too; the same test puts it within about 1 step in 255, and under 3 for 95% of pixels.

Around both, single HiRISE photos carry on, at 25 or 50 cm per pixel: 81 near Jezero (76.7 to 78.0° E, 17.3 to 19.2° N) and 86 in Gale (136.9 to 138.1° E, 3.9 to 5.7° S), which takes sharp ground from about 1,900 to 4,900 km² and from 730 to 4,400 km². There are gaps where HiRISE has no photo that fits. No ready-made mosaic exists, so from zoom 14 on `geo-worker.js` reads the blocks it needs straight out of USGS's files (`photos` in `sources.js`). `data/photos-<site>.json` says how to bend each photo to fit (they sit up to 200 m off as published; afterwards they land about 2.5 m from the mosaics, 6 m at worst in 54 test spots) and how bright the ground is, and `data/photos-<site>.png` which photo shows where. Farther out, and in gaps of up to 3 km between photos, the Color layer lays the same color over CTX, moved to where the photos are; past the outer edge CTX slides back to its own place over 1.6 km before the color fades into Viking's. The photos also fill narrow strips of CTX inside Trek's mosaics that earlier passed for HiRISE.

The color of the wider area comes from 197 photos in Gale and 270 near Jezero, at 10 m per pixel, evened out around the color already there, which stays as it was. About 60% of the wider area has no color photo, so its tint is estimated the same way; hiding known strips puts the typical error at 1 to 2 steps in 255, and under 7 for 95% of pixels. `tools/hirise_photos` makes all of it.

Oxia Planum, where Rosalind Franklin is to land (334.4 to 336.9° E, 17.3 to 19.0° N), is made of single photos only: 137 of them cover 6,700 km², the whole landing area with hardly a gap. With no mosaic to fit, they are lined up with CTX itself. They land within 2 m of it in four test spots. The color comes from 214 photos; 70% of the ground has no color photo, and hidden strips are guessed back to within 1 step in 255, under 4 for 95% of pixels.

Opportunity's whole route, Endeavour crater and the ground to its south (354.2 to 355.1° E, 1.8 to 2.9° S) are done the same way: 30 photos cover 1,450 km². In four test spots they land within 3 m of CTX on open ground and 17 m on Endeavour's steep rim. The color comes from 88 photos and is guessed on 64% of the ground, typically to within 1 step in 255, under 5 for 95% of pixels. CTX is almost black on Endeavour's floor; the photos are shown brighter there than CTX (`floor` in `tools/hirise_photos/common.py`).

Spirit's whole route, the Columbia Hills and the ground around them in Gusev crater (175.2 to 176.1° E, 13.9 to 15.5° S) are done the same way: 44 photos cover 2,220 km², with gaps between them away from the route. In four test spots they land within 4 m of CTX. The color comes from 109 photos and is guessed on 69% of the ground, typically to within 1.3 steps in 255, under 6 for 95% of pixels. The darkest ground is shown a little brighter than in CTX here too.

Zhurong's whole route and the ground around it in Utopia Planitia (109.6 to 110.5° E, 24.4 to 25.6° N) are done the same way: 27 photos cover 1,380 km², with gaps between them away from the route. In four test spots they land within 4 m of CTX. The color comes from 41 photos and is guessed on 73% of the ground; the plain is so even that the guess is typically within 0.3 steps in 255, about 1 for 95% of pixels.

InSight's surroundings in Elysium Planitia (134.9 to 136.4° E, 3.9 to 5.0° N) were photographed almost without a break to choose its landing site: 55 photos cover 3,390 km². In six of eight test spots they land within 3 m of CTX; in the other two the sun stands on opposite sides, so they were only compared by eye. The color comes from 105 photos and is guessed on 74% of the ground, typically within 0.2 steps in 255 and 0.8 for 95% of pixels.

The four older landers have smaller patches of their own, made the same way, each around its landing site and with gaps between the photos: Viking 1 (7 photos, 389 km², color guessed on 77%), Viking 2 (11 photos, 443 km², 74%), Pathfinder (3 photos, 243 km², 80%) and Phoenix (14 photos, 876 km², 71%). At Viking 1, Viking 2 and Pathfinder they land within 3 m of CTX in six test spots. CTX shows little at Phoenix, so there one of two spots could only be compared by eye. Photos with winter frost are left out at Viking 2 and Phoenix, and one Pathfinder photo because its file is damaged. Phoenix's photos are stored on a polar map, and the app turns them while drawing. The guessed color is typically within 0.4 to 0.8 steps in 255, and within 1.3 to 3.5 for 95% of pixels.

Beagle 2 and Schiaparelli have longer strips, because their landing areas were photographed almost completely. Around Beagle 2 in Isidis Planitia (90.0 to 91.0° E, 11.2 to 11.9° N) 19 photos cover 1,040 km²; in three test spots they land within 4 m of CTX. Around Schiaparelli in Meridiani Planum (353.1 to 354.3° E, 1.4 to 2.5° S) 30 photos cover 2,010 km² and join Opportunity's area without a visible seam. CTX shows little on that plain, so the photos are fitted to it at half its resolution: they land within 11 m of it in five test spots, and 30 m off on the rim of a deep crater, which shifts with the viewing angle. The color comes from 29 and 51 photos and is guessed on 73% and 77% of the ground, typically within 0.5 steps in 255 and 2.3 for 95% of pixels.

Some of that server's 200 m height tiles are damaged: they hold another place's heights or do not open, most of them around 100 to 180° E near the equator. `geo-worker.js` therefore compares every height tile with the shipped MOLA heights and, where one is wrong, uses the level above (400 m). Around Gale, `tiles/heights/` has 28 tiles rebuilt at full detail from USGS's original by `tools/bake_heights.py` (listed as `MENDED` in `sources.js`).

CTX is damaged there too: many tiles at levels 5, 8 and 9 are cut off or show another place. Those down to level 10 are compared with the shipped CTX and put together from finer tiles where they are wrong. Levels 10 to 12 have such tiles too, dozens of them near Schiaparelli and Beagle 2: each is compared with the level above, which stands in where they disagree (`matches` in `geo-worker.js`).

From zoom 6 on, the Color layer is CTX tinted with Viking: both are averaged over cells of 20 km, and the difference turns CTX's grey into Viking's color (`colorize` in `geo-worker.js`). So shapes are real to about 5 m, but color is not finer than those cells. With smaller cells Viking's sunlit and shaded slopes would show as blue and red smears, because the sun stood elsewhere for CTX; for the same reason glare and deep shadow count for little. Beyond 76 to 78° latitude, where wide cells would mix ice with ground, plain Viking stays until zoom 9 and the cells are 2.6 km after that. Where CTX has a gap, Viking shows.

The 3D terrain and the height readout use the same 200 m heights when zoomed in. Until the server answers, or without it, the terrain starts from the shipped 2.6 km heights.

Live tiles come from `astro.arcgis.com`. If that cannot be reached the map keeps working on the shipped tiles and the layer buttons show the lower resolution.

## Landing sites

17 spacecraft that reached the surface and one still to come, in `public/data/landings.json`. Green pins landed and worked; red, hollow pins were lost or fell silent at once. The dashed blue ring is where ESA's Rosalind Franklin rover is to land in 2030, the middle of its landing area in Oxia Planum (18.20° N, 335.45° E); the area itself, an ellipse of about 120 by 19 km, is not drawn, because its tilt depends on the day of launch. Every other pin marks where the spacecraft came down, not where a rover is now. Mars 2, Mars 3, Mars 6, Mars Polar Lander and Deep Space 2 were never confirmed in images, so their positions are approximate. Positions follow the ODE (Washington University), NASA GISS Mars24, NSSDC and mission publications. Seven pins were moved to where the lander shows in the HiRISE photos: InSight by 170 m, Viking 1 by 200 m, Viking 2 by 250 m, Pathfinder by 420 m, Phoenix by 50 m, Beagle 2 by 160 m (checked against NASA's labeled picture) and Schiaparelli by 175 m, onto its dark crash mark.

Every card has a picture of the spacecraft or the spot where it came down. Most are NASA's; the credit is on the card. Zhurong's is from China National Space Administration footage released by China News Service under CC BY 4.0, cropped. The Mars 3 model, also shown for its twin Mars 2 and the similar Mars 6, was photographed by the Museum of Cosmonautics in Moscow (CC0). Rosalind Franklin's (ESA), Schiaparelli's (ESA/ATG medialab) and Beagle 2's (Beagle 2 project) belong to those credited and are not covered by an open license checked here; their uncropped versions are the `-full` files. Under "More about it" is what it did, its launch, size, power and instruments, and who made the picture. Texts and pictures' captions are in `landings.json`, the pictures (800 pixels wide, cut to fit) in `public/data/craft/`. Captions say whether a picture is a photo from Mars, a photo from before launch, a model or an artist's view. Tapping a picture opens its source page or the uncropped picture. The rovers' and the helicopter's path cards show the same pictures. Curiosity's and Perseverance's cards also link NASA's raw images. The facts were written from general knowledge of the missions and most numbers checked against Wikipedia.

## Rover paths

All 31 samples Perseverance has collected, at the 23 rocks they came from, are amber pins on its route (`public/data/samples.json`, photos in `public/data/samples/`). The facts are from NASA's [sample table](https://science.nasa.gov/mission/mars-2020-perseverance/mars-rock-samples/) of December 2026 and, for Singita, the mission blog. A pin is where the rover stood: samples 1 to 18 as given in the mission's initial reports, the later ones from its route on the day of drilling. The rock photos are the ones on NASA's page, or raw Navcam, Mastcam-Z and WATSON pictures; the sample photos look down the open tube (CacheCam), except Atsá, seen in the drill bit. All are NASA/JPL-Caltech, Mastcam-Z's also ASU/MSSS, cropped, and each links to its original. The list does not update by itself.

The routes of six explorers, with a dot and the sol for each stop close up. Curiosity's and Perseverance's come from the public files behind NASA's own location maps (`mars.nasa.gov/mmgis-maps`) and update by themselves: when the map opens, every hour while it stays open and on coming back to it, `public/rover-worker.js` asks NASA for each rover's last stop (1 KB) and reads the whole path only if the rover has moved. The newest copy is kept for next time. `public/data/rovers.json` is what shows before that, or if NASA cannot be reached; `node tools/build_rovers.mjs` refreshes it.

Lines are thinned to within 0.4 m. Distance driven is NASA's figure, and the date of the latest drive is worked out from its sol.

The other four are final and do not update:

| | Route | Source |
|---|---|---|
| Opportunity | 45.2 km, 2004 to 2018 | NASA/JPL-Caltech/MER science team, via the Washington University Analyst's Notebook |
| Spirit | 7.7 km, 2004 to 2010 | the same |
| Zhurong | 1.9 km, 2021 to 2022 | labels of its navigation camera pictures, CNSA/GRAS, CC BY 4.0, [doi:10.6084/m9.figshare.29946872](https://doi.org/10.6084/m9.figshare.29946872) |
| Ingenuity | 17 km in 72 flights, 2021 to 2024, dashed | NASA/JPL-Caltech |

All four were compiled by [azmth.space](https://azmth.space/mars/data) (CC BY 4.0). Three did not line up with the CTX mosaic, by 170 m to 1.3 km, so they were moved, without turning or stretching them, until spots where the lander, the rover or its tracks show in HiRISE sat right; `tools/build_rovers.mjs` says how. Those spots come from [orrery](https://github.com/chipi/orrery). Distances are the agencies' odometer figures. Sojourner's 100 m or so beside Pathfinder are left out: too small to see here, and its records do not say which way was north.

## Guided tours

Two tours, Curiosity's climb (12 stops) and Perseverance's route (11), start from the empty search field, from the search word "tour" or from the rovers' cards. Between stops the map flies along the rover's own path, higher up on long stretches; with reduced motion switched on it jumps. A place tapped on the way opens its card, and closing that one brings the tour's back. The last stop is wherever the rover is now.

Stops, texts and photos are in `public/data/tours.json` and `public/data/tours/`. Positions, distances and heights come from NASA's rover waypoints, the facts from the captions of the photos, which are cropped and link to their originals. The photos are NASA/JPL-Caltech, those by Mastcam, MAHLI and Mastcam-Z also MSSS or ASU/MSSS. To add a tour, add an entry to the file; `sol` ties a stop to the rover's path.

## Links

The link button copies a link to exactly what the map shows, or opens the share sheet on phones and tablets. `#insight` alone flies to a place; `#insight@4.50057,135.62059,17.8z,25b,60p,ctx,3d` also gives the center (latitude, longitude), zoom, bearing, tilt, layer and 3D terrain. The place may be missing, `globe` in place of the zoom fits the whole globe to the screen, and `40mix`, `flat` and `sea` stand for the CTX blend, the flat map and the shoreline. `#tour-curiosity/9` opens a tour at a stop. A larger screen shows more around the same center. A line being measured and the name switches are not part of a link.

## Measuring

The ruler button, or `M`, measures: tap where a line starts and where it ends, and more taps continue it. The card shows its length along the surface, the heights along it and the highest and lowest points; slide along the profile to find a spot on the map. Lines take the shortest way over the globe. Heights come from the same live 200 m blend as the Elevation layer, coarser for long lines, or from the shipped heights (2.6 km) when the server cannot be reached.

## Names

2,054 features from the USGS Gazetteer of Planetary Nomenclature. Regions, craters and valleys are on; mountains, albedo areas and other landforms can be switched on in Settings, the gear at the top right.

- Regions: Terra, Planitia, Planum, Vastitas, Palus, Chaos
- Valleys: Vallis, Chasma, Fossa, Labyrinthus

A name appears once its feature is large enough on screen; by zoom 8 all may appear, and closer in none hides another. Seven features lie beyond 85° latitude, where the map projection ends, so their labels sit at that edge.

## Ancient ocean shoreline

The switch in Settings draws the shoreline proposed by Di Achille & Hynek (2010, [doi:10.1038/ngeo891](https://doi.org/10.1038/ngeo891)): 17 river deltas that open onto the northern lowlands sit near one level, -2540 m, give or take 177 m. It is off until asked for. `tools/trace_shoreline.py` traces that level on today's MOLA heights and keeps the part that connects to the northern plains, so Hellas and Argyre stay out. It is a new trace, not the authors' own drawing, and it assumes the ground has not moved since. Some of the canyons and channels it floods may be younger than the ocean. Ground north of 76° N counts as sea, since today's polar cap is younger. The trace is good to about 1 km, so it fades out at zoom 13. Whether there was an ocean, and at what level, is still debated.

## Keys

`1` `2` `3` layers, `/` search, `M` measures, arrow keys and `+` `-` move the map, `Esc` closes the card. A place's address, such as `#jezero`, can be bookmarked.

## Files

- `public/app.js` map, labels, search, card; `public/sources.js` layer sources; `public/geo-worker.js` redraws latitude/longitude tiles in Web Mercator; `public/rover-worker.js` fetches the rover paths; `public/glass.js` refraction (Chromium only, other browsers get a blur)
- `public/sw.js` offline support; `public/manifest.webmanifest` and `public/icons/` app name and icons
- `tools/` rebuilds the data and icons: `build_names.py`, `fetch_ctx.py`, `bake_tiles.py`, `make_icon.py`, `hirise_mask.py`, then `bake_hirise_color.py`, `hirise_photos/` (its own README), `trace_shoreline.py`, `bake_heights.py` (Python with numpy, scipy, pillow, rasterio, tifffile, imagecodecs, pyshp, contourpy, shapely)
- `hosted/sources.js` replaces `public/sources.js` where a page may not load from other sites

Sources for the bake, from `https://asc-pds-services.s3.us-west-2.amazonaws.com/mosaic/`: `Mars_MGS_MOLA_DEM_mosaic_global_463m.tif`, `Mars_Viking_MDIM21_ClrMosaic_global_232m.tif`. Names: `https://asc-planetarynames-data.s3.us-west-2.amazonaws.com/MARS_nomenclature_center_pts.zip`.

Credits: NASA, JPL, ESA, DLR, FU Berlin, MSSS, The Murray Lab (Caltech), Esri, USGS Astrogeology, IAU. MapLibre GL JS (BSD-3), Esri LERC (Apache 2.0), Instrument Sans (OFL).
