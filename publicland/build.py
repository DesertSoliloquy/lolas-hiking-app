#!/usr/bin/env python3
"""
Builds the public-land layer from USGS PAD-US 4.1 (Protected Areas Database of the United States,
public domain): who owns and manages the land, and designations such as wilderness.

The data is read from a public GeoParquet copy of PAD-US 4.1's Combined layer (source.coop,
cboettig/padus), because USGS's ScienceBase download server times out on GitHub's machines.
For each state it makes states/XX.pmtiles (to keep on a phone), and all states together make
publicland.pmtiles (for the online map).

  python3 build.py OUT_DIR NM CO ...      (or ALL)

Needs: pip install duckdb, and tippecanoe. Runs on GitHub Actions (.github/workflows/publicland.yml).
"""
import json, os, subprocess, sys, shutil, urllib.request
import duckdb

PARQUET = 'https://s3-west.nrp-nautilus.io/public-padus/padus-4-1/combined.parquet'
LOOKUP = 'https://s3-west.nrp-nautilus.io/public-padus/padus-4-1/lookup/'
STATES = ('AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM '
          'NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY').split()

# Kept: land owned by someone (Fee) and designations (wilderness, wilderness study areas,
# national conservation areas...). Proclamation boundaries are kept only for tribal land:
# a national forest's proclaimed boundary also takes in private land inside it.
WHERE = ("(FeatClass = 'Fee' OR FeatClass = 'Designation' OR (FeatClass = 'Proclamation' AND Mang_Type = 'TRIB'))"
         " AND Category <> 'Easement'")
COLS = {'Unit_Nm': 'name', 'Mang_Name': 'mgr', 'Mang_Type': 'mtype', 'Own_Type': 'otype', 'Des_Tp': 'des',
        'FeatClass': 'cls', 'Pub_Access': 'access', 'GAP_Sts': 'gap', 'GIS_Acres': 'acres'}


def main():
    out = sys.argv[1]
    want = STATES if sys.argv[2:] == ['ALL'] else [s.upper() for s in sys.argv[2:]]
    work = os.path.join(out, '_work'); os.makedirs(os.path.join(out, 'states'), exist_ok=True); os.makedirs(work, exist_ok=True)
    pq = os.path.join(work, 'padus.parquet')
    print('Downloading PAD-US 4.1 (GeoParquet)'); urllib.request.urlretrieve(PARQUET, pq)
    print(f'   {os.path.getsize(pq) / 1e9:.2f} GB')
    con = duckdb.connect()
    con.execute('INSTALL spatial; LOAD spatial; INSTALL httpfs; LOAD httpfs;')
    cols = [r[0] for r in con.execute(f"DESCRIBE SELECT * FROM read_parquet('{pq}')").fetchall()]
    types = dict(con.execute(f"SELECT column_name, column_type FROM (DESCRIBE SELECT * FROM read_parquet('{pq}'))").fetchall())
    geomcol = 'SHAPE' if 'SHAPE' in cols else next(c for c in cols if 'geom' in c.lower())
    print('   geometry column', geomcol, types.get(geomcol))
    g = geomcol if 'GEOMETRY' in str(types.get(geomcol, '')).upper() else f'ST_GeomFromWKB("{geomcol}")'
    ext = con.execute(f"SELECT ST_XMin({g}), ST_YMin({g}) FROM read_parquet('{pq}') LIMIT 1").fetchone()
    print('   first corner', ext)
    if abs(ext[0]) > 360:  # projected (USA Albers): turn into longitude/latitude
        g = f"ST_Transform({g}, 'EPSG:5070', 'EPSG:4326', always_xy := true)"
    print('   values of FeatClass:', con.execute(f"SELECT FeatClass, count(*) FROM read_parquet('{pq}') GROUP BY 1").fetchall())
    sel = ', '.join(f'"{k}" AS {v}' for k, v in COLS.items() if k in cols)
    # Code -> words (for the tap-for-details panel), from PAD-US's own lookup tables.
    words = {}
    try:
        import re
        listing = urllib.request.urlopen('https://s3-west.nrp-nautilus.io/public-padus?list-type=2&prefix=padus-4-1/lookup/', timeout=60).read().decode()
        keys = re.findall(r'<Key>([^<]+)</Key>', listing)
        print('   lookup files:', keys)
    except Exception as e:
        keys = []
        print('   lookup listing failed:', e)
    def find(table):
        for k in keys:
            if k.lower().endswith('.parquet') and table.lower().replace('_', '') in k.lower().replace('_', ''):
                return 'https://s3-west.nrp-nautilus.io/public-padus/' + k
        return f'{LOOKUP}{table}.parquet'
    for table, field in (('Mang_Name', 'mgr'), ('Mang_Type', 'mtype'), ('Desig_Type', 'des'), ('Pub_Access', 'access'), ('Own_Type', 'otype')):
        try:
            rows = con.execute(f"SELECT * FROM read_parquet('{find(table)}')").fetchall()
            names_ = [d[0] for d in con.description]
            print(f'   lookup {table}: columns {names_}, e.g. {rows[:2]}')
            words[field] = {str(r[0]): str(r[1]) for r in rows if r and r[0] is not None and r[1] is not None}
        except Exception as e:
            print(f'   lookup {table}: not found ({str(e)[:80]})')
    for c in ('Mang_Name', 'Des_Tp', 'Pub_Access', 'Mang_Type'):
        print(f'   {c} in use:', con.execute(f"SELECT {c}, count(*) n FROM read_parquet('{pq}') WHERE {WHERE} GROUP BY 1 ORDER BY n DESC").fetchall())
    sizes, done, gjs = {}, [], []
    for st in want:
        gj = os.path.join(work, f'{st}.geojsons')
        n = 0
        cur = con.execute(f"SELECT {sel}, ST_AsGeoJSON(ST_MakeValid({g})) AS geo FROM read_parquet('{pq}') WHERE State_Nm = ? AND {WHERE}", [st])
        names = [d[0] for d in cur.description]
        with open(gj, 'w') as f:
            while rows := cur.fetchmany(2000):
                for r in rows:
                    p = dict(zip(names, r)); geo = p.pop('geo')
                    if not geo: continue
                    if p.get('acres') is not None: p['acres'] = round(float(p['acres']))
                    p = {k: v for k, v in p.items() if v not in (None, '')}
                    f.write('{"type":"Feature","properties":%s,"geometry":%s}\n' % (json.dumps(p), geo)); n += 1
        if not n:
            print(f'{st}: nothing'); continue
        pm = os.path.join(out, 'states', f'{st}.pmtiles')
        tippe([gj], pm)
        sizes[st] = os.path.getsize(pm); done.append(st); gjs.append(gj)
        print(f'{st}: {n} areas, geojson {os.path.getsize(gj) / 1e6:.0f} MB, {st}.pmtiles {sizes[st] / 1e6:.1f} MB', flush=True)
    print('Building the all-states file')
    tippe(gjs, os.path.join(out, 'publicland.pmtiles'))
    json.dump({'format': 1, 'source': 'USGS PAD-US 4.1', 'words': words, 'states': [{'code': s, 'bytes': sizes[s]} for s in done]},
              open(os.path.join(out, 'publicland.json'), 'w'), indent=1)
    shutil.rmtree(work)
    print('done:', ' '.join(done), f"| all-states file {os.path.getsize(os.path.join(out, 'publicland.pmtiles')) / 1e6:.0f} MB")


def tippe(srcs, dst):
    # Zoom 4 to 12 (closer in, zoom 12 is enlarged); small areas dropped far out, borders kept shared.
    subprocess.run(['tippecanoe', '-q', '-f', '-o', dst, '-l', 'land', '-Z4', '-z12',
                    '--detect-shared-borders', '--coalesce-densest-as-needed', '--drop-smallest-as-needed',
                    '--simplification=4', *srcs], check=True)


if __name__ == '__main__':
    main()
