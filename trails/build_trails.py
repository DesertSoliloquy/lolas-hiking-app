#!/usr/bin/env python3
"""Turn one USGS National Transportation Dataset state GeoPackage into trail files.

Usage: python3 build_trails.py TRAN_Colorado_State_GPKG.gpkg CO out/

Writes, for the state:
  out/CO.geojsonl        one line per trail, for tippecanoe (the map layer)
  out/CO-index.json      every trail's id, name, uses, length and box (for search)
  out/cells/*.json       full-detail trail lines, grouped by half-degree square,
                         so a phone can download one trail without a server script

It uses only Python's standard library (no GDAL). The data is public domain
(USGS National Map). NAD83 coordinates are used as WGS84: they differ by
about a metre in the US, which is below GPS accuracy.
"""
import json
import math
import os
import re
import sqlite3
import struct
import sys
from collections import defaultdict

# Bit flags for allowed uses. The app reads the same values (app/src/lib/trails/uses.ts).
USES = [
    ('hikerpedestrian', 1),   # hiking
    ('bicycle', 2),           # bicycles
    ('packsaddle', 4),        # horses and pack animals
    ('motorcycle', 8),        # motorcycles
    ('ohvisorunder50inches', 16),  # ATVs and small off-road vehicles
    ('ohvover50inches', 16),
    ('crosscountryski', 32),  # skis and snowshoes
    ('snowshoe', 32),
    ('ebike', 64),
]
USE_LETTERS = [(1, 'h'), (2, 'b'), (4, 'r'), (8, 'm'), (16, 'o'), (32, 's'), (64, 'e')]
JOIN_METRES = 25        # segments with the same name whose ends are this close join into one trail
CELLS_PER_DEG = 2       # download squares are half a degree on a side
DECIMALS = 5            # about 1 metre


def parse_gpkg_geometry(blob):
    """Return a list of lines, each a list of (lon, lat), from a GeoPackage geometry."""
    if blob is None or blob[:2] != b'GP':
        return []
    flags = blob[3]
    envelope = (flags >> 1) & 7
    env_len = {0: 0, 1: 32, 2: 48, 3: 48, 4: 64}.get(envelope, 0)
    return parse_wkb(blob, 8 + env_len)[0]


def parse_wkb(b, off):
    order = '<' if b[off] == 1 else '>'
    gtype = struct.unpack_from(order + 'I', b, off + 1)[0]
    off += 5
    has_z = has_m = False
    if gtype & 0x80000000:
        has_z = True
    if gtype & 0x40000000:
        has_m = True
    gtype &= 0x0FFFFFFF
    if gtype >= 3000:
        has_z = has_m = True
    elif gtype >= 2000:
        has_m = True
    elif gtype >= 1000:
        has_z = True
    base = gtype % 1000
    dims = 2 + has_z + has_m
    if base == 2:  # LineString
        n = struct.unpack_from(order + 'I', b, off)[0]
        off += 4
        pts = []
        fmt = order + 'd' * dims
        step = 8 * dims
        for _ in range(n):
            v = struct.unpack_from(fmt, b, off)
            pts.append((v[0], v[1]))
            off += step
        return [pts], off
    if base == 5:  # MultiLineString
        n = struct.unpack_from(order + 'I', b, off)[0]
        off += 4
        lines = []
        for _ in range(n):
            sub, off = parse_wkb(b, off)
            lines.extend(sub)
        return lines, off
    raise ValueError('unexpected geometry type %d' % gtype)


def metres(a, b):
    lat = math.radians((a[1] + b[1]) / 2)
    dx = (b[0] - a[0]) * 111320 * math.cos(lat)
    dy = (b[1] - a[1]) * 110540
    return math.hypot(dx, dy)


def line_length(pts):
    return sum(metres(pts[i - 1], pts[i]) for i in range(1, len(pts)))


class Union:
    def __init__(self, n):
        self.p = list(range(n))

    def find(self, x):
        while self.p[x] != x:
            self.p[x] = self.p[self.p[x]]
            x = self.p[x]
        return x

    def join(self, a, b):
        a, b = self.find(a), self.find(b)
        if a != b:
            self.p[b] = a


def clean_name(s):
    return re.sub(r'\s+', ' ', (s or '').strip())


def main(gpkg, state, out):
    os.makedirs(os.path.join(out, 'cells'), exist_ok=True)
    db = sqlite3.connect(gpkg)
    cols = ['SHAPE', 'name', 'trailnumber', 'primarytrailmaintainer', 'trailtype'] + sorted({c for c, _ in USES})
    rows = db.execute('SELECT %s FROM Trans_TrailSegment' % ', '.join(cols))

    segs = []  # (name, number, maintainer, uses, lines)
    for r in rows:
        lines = [l for l in parse_gpkg_geometry(r[0]) if len(l) >= 2]
        if not lines:
            continue
        rec = dict(zip(cols, r))
        uses = 0
        for c, bit in USES:
            if rec.get(c) == 'Y':
                uses |= bit
        segs.append((clean_name(rec['name']), clean_name(rec['trailnumber']), rec['primarytrailmaintainer'] or '', uses, lines))
    print('%s: %d segments' % (state, len(segs)))

    # Join segments that have the same name (or both no name) and touch end to end.
    uf = Union(len(segs))
    grid = defaultdict(list)  # (key, cell x, cell y) -> [(segment index, point)]
    cell = JOIN_METRES / 111000.0
    for i, (name, _, _, _, lines) in enumerate(segs):
        key = name.lower()
        for l in lines:
            for p in (l[0], l[-1]):
                gx, gy = int(p[0] // cell), int(p[1] // cell)
                for dx in (-1, 0, 1):
                    for dy in (-1, 0, 1):
                        for j, q in grid.get((key, gx + dx, gy + dy), ()):
                            if j != i and metres(p, q) <= JOIN_METRES:
                                uf.join(i, j)
                grid[(key, gx, gy)].append((i, p))
    del grid

    groups = defaultdict(list)
    for i in range(len(segs)):
        groups[uf.find(i)].append(i)

    index = []
    cells = defaultdict(dict)
    with open(os.path.join(out, state + '.geojsonl'), 'w') as gj:
        for n, members in enumerate(sorted(groups.values(), key=lambda m: m[0])):
            name = segs[members[0]][0]
            numbers = sorted({segs[i][1] for i in members if segs[i][1]})
            maint = sorted({segs[i][2] for i in members if segs[i][2]})
            uses = 0
            lines = []
            for i in members:
                uses |= segs[i][3]
                lines.extend(segs[i][4])
            lines = [[(round(x, DECIMALS), round(y, DECIMALS)) for x, y in l] for l in lines]
            xs = [p[0] for l in lines for p in l]
            ys = [p[1] for l in lines for p in l]
            bbox = [min(xs), min(ys), max(xs), max(ys)]
            miles = round(sum(line_length(l) for l in lines) / 1609.344, 2)
            tid = '%s%d' % (state, n + 1)
            cx = math.floor((bbox[0] + bbox[2]) / 2 * CELLS_PER_DEG)
            cy = math.floor((bbox[1] + bbox[3]) / 2 * CELLS_PER_DEG)
            ckey = '%d_%d' % (cx, cy)
            entry = {'id': tid, 'n': name, 'u': uses, 'mi': miles, 'b': bbox, 'c': ckey}
            if numbers:
                entry['no'] = ', '.join(numbers)[:60]
            if maint:
                entry['by'] = ', '.join(maint)[:80]
            index.append(entry)
            cells[ckey][tid] = lines
            props = {'id': tid, 'name': name}
            for bit, letter in USE_LETTERS:  # one 1/0 flag per use, so map filters stay simple
                if uses & bit:
                    props[letter] = 1
            gj.write(json.dumps({'type': 'Feature', 'properties': props,
                                 'geometry': {'type': 'MultiLineString', 'coordinates': lines}},
                                separators=(',', ':')) + '\n')

    with open(os.path.join(out, state + '-index.json'), 'w') as f:
        json.dump({'state': state, 'trails': index}, f, separators=(',', ':'))
    for ckey, trails in cells.items():
        path = os.path.join(out, 'cells', ckey + '.json')
        merged = {}
        if os.path.exists(path):  # a square on a state line holds trails of both states
            with open(path) as f:
                merged = json.load(f)
        merged.update(trails)
        with open(path, 'w') as f:
            json.dump(merged, f, separators=(',', ':'))
    named = sum(1 for e in index if e['n'])
    print('%s: %d trails (%d named), %d download squares' % (state, len(index), named, len(cells)))


if __name__ == '__main__':
    if len(sys.argv) != 4:
        sys.exit(__doc__)
    main(sys.argv[1], sys.argv[2].upper(), sys.argv[3])
