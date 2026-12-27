// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { parseGeoJSON, parseKML, toGeoJSON, toKML, type ExportBundle } from '../src/lib/formats/formats'
import type { Track, TrackPoint } from '../src/lib/data/types'
import { perimeter, polygonArea, trackStats } from '../src/lib/geo/geo'
import { fmtArea } from '../src/lib/geo/format'

const pt = (lat: number, lon: number): TrackPoint => ({ lat, lon, ele: null, time: null, accuracy: null })
// About 1 km on a side near the equator.
const d = 1000 / 111195
const square = [pt(0, 0), pt(0, d), pt(d, d), pt(d, 0)]

describe('areas', () => {
  it('size and distance around', () => {
    expect(Math.abs(polygonArea(square) - 1e6) / 1e6).toBeLessThan(0.01)
    expect(Math.abs(perimeter(square) - 4000)).toBeLessThan(20)
    // 40 acres (a quarter-quarter section) at 36° N
    const lat = 36.3, side = 402.336
    const dl = side / 111195, dn = side / (111195 * Math.cos((lat * Math.PI) / 180))
    const qq = [pt(lat, -106.6), pt(lat, -106.6 + dn), pt(lat + dl, -106.6 + dn), pt(lat + dl, -106.6)]
    expect(fmtArea(polygonArea(qq), 'imperial')).toMatch(/^40\.\d acres$|^39\.\d acres$/)
  })
  it('KML and GeoJSON round trip', () => {
    const t = { id: 'a', name: 'HES 45', color: 'purple', categoryId: null, startCaption: '', endCaption: '', area: true, stats: { ...trackStats(square), areaM2: polygonArea(square) } } as unknown as Track
    const b: ExportBundle = { title: 'Areas', waypoints: [], tracks: [{ track: t, points: square }], categories: [] } as unknown as ExportBundle
    const k = parseKML(toKML(b))
    expect(k.tracks).toHaveLength(1)
    expect(k.tracks[0].area).toBe(true)
    expect(k.tracks[0].points).toHaveLength(4) // closing point not doubled
    const g = parseGeoJSON(toGeoJSON(b))
    expect(g.tracks[0].area).toBe(true)
    expect(g.tracks[0].points).toHaveLength(4)
    expect(JSON.parse(toGeoJSON(b)).features[0].geometry.type).toBe('Polygon')
  })
  it('wilderness-style MultiPolygon with a hole', () => {
    const gj = JSON.stringify({ type: 'Feature', properties: { name: 'W' }, geometry: { type: 'MultiPolygon', coordinates: [
      [[[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]], [[0.2, 0.2], [0.3, 0.2], [0.3, 0.3], [0.2, 0.2]]],
      [[[2, 2], [3, 2], [3, 3], [2, 2]]],
    ] } })
    const r = parseGeoJSON(gj)
    expect(r.tracks[0].area).toBe(true)
    expect(r.tracks[0].points.filter((p) => p.seg).length).toBe(1) // two parts, hole left out
    expect(r.tracks[0].points).toHaveLength(7)
  })
})
