# Single HiRISE photos around Jezero and Gale

Makes `public/data/photos-*`, `public/data/hirise*.png` and `public/tiles/{jezero,gale}`. Run in an empty cache folder with 10 GB free, about 20 minutes a site.
`old_<site>` has to be a copy of `public/tiles/<site>/13` as `../bake_hirise_color.py` makes it, and `old_hirise.png` / `old_hirise-gale.png` the masks as `../hirise_mask.py` makes them.

Once for both sites: `find.py`, `fetch.py 0 1`, `base.py jezero gale`. Then for each site, with `jezero` or `gale`:
`ref.py`, `strips.py`, `filler.py`, `reg.py`, `cover.py`, `pick.py`, `listing.py`, `tint.py`, `hold.py` (a check only), `tiles.py`.

`tiles.py` prints the box, the first tile of the mask and `fine` for `CLOSEUPS` in `public/sources.js`. `sources.js` also needs `shift` (`SH` in `ref.py`, x first): how far CTX lies from the sharp mosaic.
