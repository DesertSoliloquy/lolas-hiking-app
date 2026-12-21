#!/usr/bin/env python3
"""Download USGS trail data for some states and build everything the app needs.

Usage: python3 build_all.py OUT_DIR CO NM ...

One state at a time: download its GeoPackage (200 MB to 1 GB), build its trail
files, then delete the download, so the disk never holds more than one state.
At the end, tippecanoe turns all states into one map layer, trails.pmtiles, and the
lists and squares are gzip-compressed (XX-index.json.gz, cells/*.json.gz).
Use ALL instead of state codes for every state and DC.
Runs on GitHub Actions (see .github/workflows/trails.yml); needs tippecanoe.
"""
import datetime
import gzip
import json
import os
import shutil
import subprocess
import sys
import urllib.request
import zipfile

from build_trails import main as build_state

STAGED = 'https://prd-tnm.s3.amazonaws.com/StagedProducts/Tran/GPKG/TRAN_%s_State_GPKG.zip'
STATES = {
    'AL': 'Alabama', 'AK': 'Alaska', 'AZ': 'Arizona', 'AR': 'Arkansas', 'CA': 'California',
    'CO': 'Colorado', 'CT': 'Connecticut', 'DE': 'Delaware', 'DC': 'District of Columbia',
    'FL': 'Florida', 'GA': 'Georgia', 'HI': 'Hawaii', 'ID': 'Idaho', 'IL': 'Illinois',
    'IN': 'Indiana', 'IA': 'Iowa', 'KS': 'Kansas', 'KY': 'Kentucky', 'LA': 'Louisiana',
    'ME': 'Maine', 'MD': 'Maryland', 'MA': 'Massachusetts', 'MI': 'Michigan', 'MN': 'Minnesota',
    'MS': 'Mississippi', 'MO': 'Missouri', 'MT': 'Montana', 'NE': 'Nebraska', 'NV': 'Nevada',
    'NH': 'New Hampshire', 'NJ': 'New Jersey', 'NM': 'New Mexico', 'NY': 'New York',
    'NC': 'North Carolina', 'ND': 'North Dakota', 'OH': 'Ohio', 'OK': 'Oklahoma', 'OR': 'Oregon',
    'PA': 'Pennsylvania', 'RI': 'Rhode Island', 'SC': 'South Carolina', 'SD': 'South Dakota',
    'TN': 'Tennessee', 'TX': 'Texas', 'UT': 'Utah', 'VT': 'Vermont', 'VA': 'Virginia',
    'WA': 'Washington', 'WV': 'West Virginia', 'WI': 'Wisconsin', 'WY': 'Wyoming',
}


def run(out, codes):
    os.makedirs(out, exist_ok=True)
    work = os.path.join(out, '..', 'work')
    os.makedirs(work, exist_ok=True)
    states = []
    for code in codes:
        code = code.upper()
        name = STATES[code]
        url = STAGED % name.replace(' ', '_')
        zpath = os.path.join(work, code + '.zip')
        print('Downloading', url, flush=True)
        urllib.request.urlretrieve(url, zpath)
        with zipfile.ZipFile(zpath) as z:
            gpkg = [n for n in z.namelist() if n.endswith('.gpkg')][0]
            z.extract(gpkg, work)
        os.remove(zpath)
        build_state(os.path.join(work, gpkg), code, out)
        os.remove(os.path.join(work, gpkg))
        with open(os.path.join(out, code + '-index.json')) as f:
            count = len(json.load(f)['trails'])
        states.append({'code': code, 'name': name, 'trails': count})

    layers = [os.path.join(out, s['code'] + '.geojsonl') for s in states]
    subprocess.run(['tippecanoe', '-q', '-o', os.path.join(out, 'trails.pmtiles'), '-l', 'trails',
                    '-Z7', '-z14', '--drop-densest-as-needed', '--extend-zooms-if-still-dropping',
                    '--force'] + layers, check=True)
    for p in layers:
        os.remove(p)
    # Download size of each state for the phone app ("keep on this device"): its list plus
    # every square holding its trails, gzip-compressed the way the app stores them.
    for st in states:
        with open(os.path.join(out, st['code'] + '-index.json'), 'rb') as f:
            raw = f.read()
        keys = {t['c'] for t in json.loads(raw)['trails']}
        total = len(gzip.compress(raw, 6))
        for k in keys:
            with open(os.path.join(out, 'cells', k + '.json'), 'rb') as f:
                total += len(gzip.compress(f.read(), 6))
        st['bytes'] = total
        st['squares'] = len(keys)
    with open(os.path.join(out, 'states.json'), 'w') as f:
        json.dump({'built': datetime.date.today().isoformat(),
                   'source': 'USGS National Transportation Dataset (public domain)',
                   'format': 2,  # 2: lists and squares are stored as .json.gz
                   'states': states}, f, indent=1)
    # Store the lists and squares compressed (about a fifth of the size), so all states fit
    # on GitHub Pages. The app unpacks them itself; states.json stays plain.
    for folder in (out, os.path.join(out, 'cells')):
        for name in os.listdir(folder):
            if name.endswith('.json') and name != 'states.json':
                path = os.path.join(folder, name)
                with open(path, 'rb') as f:
                    raw = f.read()
                with open(path + '.gz', 'wb') as f:
                    f.write(gzip.compress(raw, 6, mtime=0))
                os.remove(path)
    shutil.copy(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'htaccess'), os.path.join(out, '.htaccess'))
    print('Done:', ', '.join(s['code'] for s in states))


if __name__ == '__main__':
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    codes = sys.argv[2:]
    if [c.upper() for c in codes] == ['ALL']:
        codes = sorted(STATES)
    run(sys.argv[1], codes)
