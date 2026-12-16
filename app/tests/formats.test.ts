// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { parseCSV, parseGeoJSON, parseGPX, parseKML, parseKMZ, toCSV, toGeoJSON, toGPX, toKML, toKMZ, type ExportBundle } from '../src/lib/formats/formats'
import type { Category, Track, Waypoint } from '../src/lib/data/types'
import { trackStats } from '../src/lib/geo/geo'

const cat: Category = { id: 'c1', createdAt: 0, updatedAt: 0, deletedAt: null, name: 'Bear Creek hike', color: 'green', notes: '' }
const wpt: Waypoint = {
  id: 'w1', createdAt: 0, updatedAt: 0, deletedAt: null, categoryId: 'c1', name: 'Spring & "camp" <1>', notes: 'Water, cold',
  color: 'blue', lat: 39.123456, lon: -105.654321, ele: 2500.5, eleSource: 'gps', accuracy: 4, readings: 24, time: Date.UTC(2026, 5, 1, 12),
}
const pts = [
  { lat: 39.1, lon: -105.6, ele: 2400, time: Date.UTC(2026, 5, 1, 12), accuracy: null },
  { lat: 39.11, lon: -105.61, ele: 2450, time: Date.UTC(2026, 5, 1, 12, 30), accuracy: null },
  { lat: 39.12, lon: -105.62, ele: 2500, time: Date.UTC(2026, 5, 1, 13), accuracy: null },
]
const trk: Track = {
  id: 't1', createdAt: 0, updatedAt: 0, deletedAt: null, categoryId: 'c1', name: 'Up the creek', startCaption: 'Sunny', endCaption: 'Tired',
  color: 'orange', startedAt: pts[0].time, endedAt: pts[2].time, stats: trackStats(pts),
}
const bundle: ExportBundle = { title: 'Test', categories: [cat], waypoints: [wpt], tracks: [{ track: trk, points: pts }] }

describe('round trips', () => {
  it('GPX', () => {
    const r = parseGPX(toGPX(bundle))
    expect(r.waypoints).toHaveLength(1)
    expect(r.waypoints[0]).toMatchObject({ name: wpt.name, notes: 'Water, cold', lat: 39.123456, lon: -105.654321, ele: 2500.5, color: 'blue', category: 'Bear Creek hike', time: wpt.time })
    expect(r.tracks).toHaveLength(1)
    expect(r.tracks[0].points).toHaveLength(3)
    expect(r.tracks[0].points[2]).toMatchObject({ lat: 39.12, ele: 2500, time: pts[2].time })
    expect(r.tracks[0].category).toBe('Bear Creek hike')
  })
  it('KML and KMZ keep folders and colors', () => {
    for (const r of [parseKML(toKML(bundle)), parseKMZ(toKMZ(bundle))]) {
      expect(r.waypoints[0]).toMatchObject({ name: wpt.name, color: 'blue', category: 'Bear Creek hike', ele: 2500.5 })
      expect(r.tracks[0].points).toHaveLength(3)
      expect(r.tracks[0].color).toBe('orange')
    }
  })
  it('GeoJSON keeps times', () => {
    const r = parseGeoJSON(toGeoJSON(bundle))
    expect(r.waypoints[0]).toMatchObject({ name: wpt.name, color: 'blue', time: wpt.time })
    expect(r.tracks[0].points[1].time).toBe(pts[1].time)
  })
  it('CSV handles commas and quotes', () => {
    const r = parseCSV(toCSV(bundle))
    expect(r.waypoints[0]).toMatchObject({ name: wpt.name, notes: 'Water, cold', color: 'blue', category: 'Bear Creek hike' })
  })
})

describe('foreign files', () => {
  it('reads GPX routes and skips bad points', () => {
    const r = parseGPX(`<?xml version="1.0"?><gpx xmlns="http://www.topografix.com/GPX/1/0"><rte><name>R</name>
      <rtept lat="40" lon="-105"/><rtept lat="40.1" lon="-105.1"/><rtept lat="999" lon="0"/></rte></gpx>`)
    expect(r.tracks[0].points).toHaveLength(2)
    expect(r.warnings[0]).toMatch(/1 points/)
  })
  it('reads Google Earth gx:Track', () => {
    const r = parseKML(`<kml xmlns="http://www.opengis.net/kml/2.2" xmlns:gx="http://www.google.com/kml/ext/2.2"><Placemark><name>T</name>
      <gx:Track><when>2026-01-01T00:00:00Z</when><when>2026-01-01T00:01:00Z</when>
      <gx:coord>-105 40 1600</gx:coord><gx:coord>-105.01 40.01 1610</gx:coord></gx:Track></Placemark></kml>`)
    expect(r.tracks[0].points[1]).toMatchObject({ lat: 40.01, ele: 1610, time: Date.UTC(2026, 0, 1, 0, 1) })
  })
  it('rejects a CSV without coordinates', () => {
    expect(() => parseCSV('name,notes\nA,B')).toThrow(/latitude/)
  })
})
