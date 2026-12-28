# Single HiRISE photos around Jezero and Gale, and at Oxia Planum, Meridiani Planum, Gusev, Utopia Planitia, Elysium Planitia, and the Viking, Pathfinder, Phoenix, Beagle 2 and Schiaparelli landing sites

Makes `public/data/photos-*`, `public/data/hirise*.png` and `public/tiles/{jezero,gale,oxia,meridiani,gusev,utopia,elysium,pathfinder,viking1,viking2,phoenix,beagle2,schiaparelli}`. Run in an empty cache folder with 10 GB free, about 20 minutes a site.
`old_<site>` has to be a copy of `public/tiles/<site>/13` as `../bake_hirise_color.py` makes it, and `old_hirise.png` / `old_hirise-gale.png` the masks as `../hirise_mask.py` makes them.

Once: `find.py`. Then for each site, with `jezero`, `gale`, `oxia`, `meridiani`, `gusev`, `utopia`, `elysium`, `pathfinder`, `viking1`, `viking2`, `phoenix`, `beagle2` or `schiaparelli`:
`fetch.py`, `base.py`, `ref.py`, `strips.py`, `filler.py`, `reg.py`, `cover.py`, `pick.py`, `listing.py`, `tint.py`, `hold.py` (a check only), `tiles.py`.

`tiles.py` prints the box, the first tile of the mask and `fine` for `CLOSEUPS` in `public/sources.js`. `sources.js` also needs `shift` (as in `common.py`, but x first): how far CTX lies from the sharp mosaic.

A site without a ready-made mosaic (`ready=None` in `common.py`, like `oxia`, `meridiani`, `gusev`, `utopia`, `elysium` and the landers' sites) needs no `old_` files and skips `strips.py` and `filler.py`: its photos are fitted to CTX.
A new site takes an entry in `BOXES` and `SITES`, and photos of other latitudes a wider range of codes in `find.py`.

North of 65 degrees (`phoenix`) the photos, and their outlines, are in polar stereographic metres. The list then holds each node's place in the photo itself (`turned`) and `geo-worker.js` turns the photo while drawing.
`season` in `SITES` leaves out photos with frost, `skip` photos whose file is damaged.
`bin` fits a site's photos to CTX at coarser pixels, for ground as bland as Schiaparelli's. `base.py` compares each CTX tile with the level above and skips those that show another place.
