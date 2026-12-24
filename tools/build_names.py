#!/usr/bin/env python3
"""IAU/USGS nomenclature shapefile -> compact JSON.  build_names.py <shapefile stem> <out.json>"""
import sys, json, re, unicodedata, collections, shapefile
GROUP = {'region': 'Terra Planitia Planum Vastitas Palus Chaos', 'crater': 'Crater',
         'valley': 'Vallis Chasma Fossa Labyrinthus', 'mountain': 'Mons Tholus Patera', 'albedo': 'Albedo'}
KIND = {t: g for g, ts in GROUP.items() for t in ts.split()}
rows, seen, done = [], collections.Counter(), set()
for r in shapefile.Reader(sys.argv[1], encoding='utf-8').records():
    r = r.as_dict()
    where = (r['name'], r['center_lon'], r['center_lat'])
    if where in done: continue  # the source file lists Bohar twice
    done.add(where)
    slug = re.sub(r'[^a-z0-9]+', '-', unicodedata.normalize('NFKD', r['name']).encode('ascii', 'ignore').decode().lower()).strip('-')
    seen[slug] += 1
    if seen[slug] > 1: slug += '-%d' % seen[slug]
    t = r['type'].split(',')[0].split()[0]
    lon = (r['center_lon'] + 180) % 360 - 180
    rows.append(dict(id=slug, name=r['name'], kind=KIND.get(t, 'other'), type=t, km=round(r['diameter'], 1),
                     lon=round(lon, 4), lat=round(r['center_lat'], 4),
                     box=[round(r[k], 2) for k in ('min_lon', 'min_lat', 'max_lon', 'max_lat')],
                     origin=r['origin'].strip(), year=str(r['approvaldt'])[:4], quad=r['quad_name'], ref=r['link'].rsplit('/', 1)[-1]))
rows.sort(key=lambda r: -r['km'])
open(sys.argv[2], 'w').write('[\n' + ',\n'.join(json.dumps(r, ensure_ascii=False, separators=(',', ':')) for r in rows) + '\n]\n')
print(len(rows), collections.Counter(r['kind'] for r in rows), [s for s, n in seen.items() if n > 1])
print({t: [r['name'] for r in rows if r['type'] == t][:3] for t in sorted({r['type'] for r in rows})})
print(sorted({c for r in rows for c in r['name'] if ord(c) > 126}))
for k in GROUP: v = [r['km'] for r in rows if r['kind'] == k]; print(k, v[0], v[len(v)//2], v[-3:], [r['name'] for r in rows if r['kind']==k][:8])
print('zero diameter', [r['name'] for r in rows if r['km'] <= 0][:20], 'polar', sum(abs(r['lat']) > 85 for r in rows), 'wrap', sum(r['box'][2]<r['box'][0] for r in rows))
