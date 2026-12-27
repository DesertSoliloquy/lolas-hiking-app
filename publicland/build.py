#!/usr/bin/env python3
"""
Builds the public-land layer from USGS PAD-US (Protected Areas Database of the United States),
which is public domain. For each state: download the state file from ScienceBase, keep the
public land (who owns and manages it, and designations such as wilderness), and make a
PMTiles map file. All states together also make one file for the online map.

  python3 build.py OUT_DIR NM CO ...      (or ALL)

Needs gdal-bin (ogr2ogr) and tippecanoe. Runs on GitHub Actions (.github/workflows/publicland.yml).
"""
import json, os, subprocess, sys, urllib.request, zipfile, glob, shutil

ITEM = 'https://www.sciencebase.gov/catalog/item/6759abcfd34edfeb8710a004?format=json'
STATES = ('AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM '
          'NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY').split()

# Fields kept (PAD-US 4 names), shortened for the map file.
FIELDS = {
    'Unit_Nm': 'name', 'Mang_Name': 'mgr', 'Mang_Type': 'mtype', 'Des_Tp': 'des', 'Category': 'cat',
    'Pub_Access': 'access', 'GAP_Sts': 'gap', 'Own_Type': 'otype', 'GIS_Acres': 'acres',
}


def get(url, path):
    # ScienceBase sometimes answers 524 (its server took too long) at first: wait and try again.
    import time
    for attempt in range(6):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': 'lolas-hiking-app build'})
            with urllib.request.urlopen(req, timeout=900) as r, open(path, 'wb') as f:
                shutil.copyfileobj(r, f, 1 << 20)
            return
        except Exception as e:
            print(f'   try {attempt + 1}: {e}')
            time.sleep(60)
    raise RuntimeError('download kept failing')


def state_files():
    req = urllib.request.Request(ITEM, headers={'User-Agent': 'lolas-hiking-app build'})
    item = json.load(urllib.request.urlopen(req, timeout=120))
    files = item.get('files', [])
    # Some items keep the files in child items.
    nm = next((f for f in files if '_NM_' in f['name']), None)
    if nm: print('   file record keys:', {k: (str(v)[:90]) for k, v in nm.items() if k in ('url', 'downloadUri', 'size', 'contentType')})
    return {f['name']: f'https://www.sciencebase.gov/catalog/file/get/{item["id"]}?name={f["name"]}' for f in files}


def pick_layer(gdb):
    out = subprocess.run(['ogrinfo', '-ro', '-q', gdb], capture_output=True, text=True).stdout
    layers = [l.split(':', 1)[1].strip().split(' ')[0] for l in out.splitlines() if ':' in l and l.strip()[0].isdigit()]
    print('   layers:', layers)
    for want in ('Comb', 'Fee'):
        for l in layers:
            if want.lower() in l.lower() and 'marine' not in l.lower():
                return l
    return layers[0]


def fields_of(gdb, layer):
    out = subprocess.run(['ogrinfo', '-ro', '-so', gdb, layer], capture_output=True, text=True).stdout
    return [l.split(':')[0].strip() for l in out.splitlines() if l and not l.startswith(' ') is False and ':' in l]


def build_state(st, names, work, out):
    zname = next((n for n in names if f'_{st}_' in n or n.endswith(f'_{st}.zip') or f'State_{st}' in n), None)
    if not zname:
        print(f'{st}: no file found'); return None
    z = os.path.join(work, zname)
    print(f'{st}: downloading {zname}'); get(names[zname], z)
    print(f'   {os.path.getsize(z) / 1e6:.0f} MB')
    if os.path.getsize(z) < 100_000:
        print('   not a zip; starts with:', open(z, 'rb').read(300))
        return None
    d = os.path.join(work, st); os.makedirs(d, exist_ok=True)
    zipfile.ZipFile(z).extractall(d); os.remove(z)
    gdbs = glob.glob(os.path.join(d, '**', '*.gdb'), recursive=True)
    if not gdbs:
        print('   no .gdb inside:', os.listdir(d)); return None
    gdb = gdbs[0]
    layer = pick_layer(gdb)
    have = set(fields_of(gdb, layer))
    print('   layer', layer, '| fields:', sorted(have)[:40])
    cols = ', '.join(f'"{k}" AS {v}' for k, v in FIELDS.items() if k in have)
    where = " WHERE \"Category\" <> 'Easement'" if 'Category' in have else ''
    gj = os.path.join(work, f'{st}.geojsons')
    subprocess.run(['ogr2ogr', '-f', 'GeoJSONSeq', gj, gdb, '-t_srs', 'EPSG:4326', '-makevalid',
                    '-dialect', 'OGRSQL', '-sql', f'SELECT {cols} FROM "{layer}"{where}',
                    '-lco', 'COORDINATE_PRECISION=6'], check=True)
    shutil.rmtree(d)
    print(f'   features: {sum(1 for _ in open(gj))}, geojson {os.path.getsize(gj) / 1e6:.0f} MB')
    pm = os.path.join(out, 'states', f'{st}.pmtiles')
    os.makedirs(os.path.dirname(pm), exist_ok=True)
    tippe(gj, pm)
    print(f'   {st}.pmtiles {os.path.getsize(pm) / 1e6:.1f} MB')
    return gj


def tippe(src, dst, more=()):
    subprocess.run(['tippecanoe', '-q', '-f', '-o', dst, '-l', 'land', '-Z4', '-z12',
                    '--simplification=4', '--detect-shared-borders', '--coalesce-densest-as-needed',
                    '--extend-zooms-if-still-dropping', '--no-tile-size-limit', *more,
                    *(src if isinstance(src, list) else [src])], check=True)


def main():
    out = sys.argv[1]
    want = STATES if sys.argv[2:] == ['ALL'] else [s.upper() for s in sys.argv[2:]]
    work = os.path.join(out, '_work'); os.makedirs(work, exist_ok=True)
    names = state_files()
    print('ScienceBase files:', len(names)); [print('  ', n) for n in list(names)[:8]]
    done, gjs, sizes = [], [], {}
    for st in want:
        try:
            gj = build_state(st, names, work, out)
        except Exception as e:
            print(f'{st}: FAILED {e}'); gj = None
        if gj:
            done.append(st); gjs.append(gj); sizes[st] = os.path.getsize(os.path.join(out, 'states', f'{st}.pmtiles'))
    if not gjs:
        sys.exit('Nothing built.')
    print('Building the all-states file')
    tippe(gjs, os.path.join(out, 'publicland.pmtiles'), ('--drop-densest-as-needed',))
    json.dump({'format': 1, 'source': 'USGS PAD-US 4.1', 'states': [{'code': s, 'bytes': sizes[s]} for s in done]},
              open(os.path.join(out, 'publicland.json'), 'w'), indent=1)
    shutil.rmtree(work)
    print('done:', ' '.join(done), '| all-states file', f"{os.path.getsize(os.path.join(out, 'publicland.pmtiles')) / 1e6:.0f} MB")


if __name__ == '__main__':
    main()
