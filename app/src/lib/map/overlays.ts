// Our own things drawn on top of the base map: waypoints, tracks, the measuring line,
// the current (or simulated) position with its error circle, and the track being recorded.

import type { GeoJSONSource, Map as MLMap } from 'maplibre-gl'
import type { FeatureCollection, Feature, Polygon } from 'geojson'
import { splitSegments } from '../geo/geo'
import { colorHex, type Track, type TrackPoint, type Waypoint } from '../data/types'

const EMPTY: FeatureCollection = { type: 'FeatureCollection', features: [] }

export const LAYER = {
  waypoints: 'lha-waypoints',
  waypointLabels: 'lha-waypoint-labels',
  trackLabels: 'lha-track-labels',
  tracks: 'lha-tracks',
  trackCasing: 'lha-tracks-casing',
  areaFill: 'lha-area-fill-own',
  measure: 'lha-measure',
  accuracy: 'lha-accuracy',
  accuracyEdge: 'lha-accuracy-edge',
  position: 'lha-position',
  heading: 'lha-heading',
  recording: 'lha-recording',
} as const

function src(map: MLMap, id: string): GeoJSONSource | undefined {
  return map.getSource(id) as GeoJSONSource | undefined
}

/** Create all overlay sources and layers once, on top of everything else. */
export function addOverlays(map: MLMap): void {
  for (const id of ['lha-waypoints', 'lha-tracks', 'lha-measure', 'lha-accuracy', 'lha-position', 'lha-recording', 'lha-target']) {
    if (!map.getSource(id)) map.addSource(id, { type: 'geojson', data: EMPTY, tolerance: 0.5 })
  }
  if (map.getLayer(LAYER.tracks)) return

  // Your own areas: a light wash of their colour inside the outline.
  map.addLayer({
    id: LAYER.areaFill,
    type: 'fill',
    source: 'lha-tracks',
    filter: ['==', ['get', 'area'], true],
    paint: { 'fill-color': ['get', 'color'], 'fill-opacity': 0.15 },
  })
  map.addLayer({
    id: LAYER.trackCasing,
    type: 'line',
    source: 'lha-tracks',
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: { 'line-color': '#ffffff', 'line-width': ['interpolate', ['linear'], ['zoom'], 6, 3, 14, 7], 'line-opacity': 0.8 },
  })
  map.addLayer({
    id: LAYER.tracks,
    type: 'line',
    source: 'lha-tracks',
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: { 'line-color': ['get', 'color'], 'line-width': ['interpolate', ['linear'], ['zoom'], 6, 1.5, 14, 4] },
  })
  // Track names along the line, once zoomed in far enough to read them.
  map.addLayer({
    id: LAYER.trackLabels,
    type: 'symbol',
    source: 'lha-tracks',
    minzoom: 12,
    layout: {
      'symbol-placement': 'line',
      'text-field': ['get', 'name'],
      'text-font': ['Noto Sans Bold'],
      'text-size': 12,
      'symbol-spacing': 400,
    },
    paint: { 'text-color': ['get', 'color'], 'text-halo-color': '#ffffff', 'text-halo-width': 2 },
  })
  map.addLayer({
    id: LAYER.recording,
    type: 'line',
    source: 'lha-recording',
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: { 'line-color': '#d62828', 'line-width': 4, 'line-dasharray': [2, 1] },
  })
  map.addLayer({
    id: LAYER.measure,
    type: 'line',
    source: 'lha-measure',
    paint: { 'line-color': '#111111', 'line-width': 2, 'line-dasharray': [3, 2] },
  })
  map.addLayer({
    id: LAYER.waypoints,
    type: 'circle',
    source: 'lha-waypoints',
    paint: {
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 4, 4, 14, 8],
      'circle-color': ['get', 'color'],
      'circle-stroke-color': ['case', ['get', 'picked'], '#111111', '#ffffff'],
      'circle-stroke-width': ['case', ['get', 'picked'], 3, 2],
    },
  })
  map.addLayer({
    id: LAYER.waypointLabels,
    type: 'symbol',
    source: 'lha-waypoints',
    minzoom: 11,
    layout: {
      'text-field': ['get', 'name'],
      'text-font': ['Noto Sans Bold'],
      'text-size': 12,
      'text-offset': [0, 1.1],
      'text-anchor': 'top',
      'text-optional': true,
    },
    paint: { 'text-color': '#1f2a22', 'text-halo-color': '#ffffff', 'text-halo-width': 1.5 },
  })
  // "Walk here": from your position to the chosen waypoint.
  map.addLayer({
    id: 'lha-target-casing',
    type: 'line',
    source: 'lha-target',
    paint: { 'line-color': '#ffffff', 'line-width': 7, 'line-opacity': 0.85 },
  })
  map.addLayer({
    id: 'lha-target',
    type: 'line',
    source: 'lha-target',
    paint: { 'line-color': '#e8590c', 'line-width': 4, 'line-dasharray': [2, 1] },
  })
  map.addLayer({
    id: LAYER.accuracy,
    type: 'fill',
    source: 'lha-accuracy',
    paint: { 'fill-color': '#2f6fd6', 'fill-opacity': 0.15 },
  })
  map.addLayer({
    id: LAYER.accuracyEdge,
    type: 'line',
    source: 'lha-accuracy',
    paint: { 'line-color': '#2f6fd6', 'line-width': 1, 'line-opacity': 0.6 },
  })
  map.addLayer({
    id: LAYER.position,
    type: 'circle',
    source: 'lha-position',
    paint: { 'circle-radius': 7, 'circle-color': '#2f6fd6', 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 3 },
  })
  if (!map.hasImage('lha-heading-arrow')) map.addImage('lha-heading-arrow', headingArrow(), { pixelRatio: 2 })
  map.addLayer({
    id: LAYER.heading,
    type: 'symbol',
    source: 'lha-position',
    filter: ['has', 'heading'],
    layout: {
      'icon-image': 'lha-heading-arrow',
      'icon-rotate': ['get', 'heading'],
      'icon-rotation-alignment': 'map',
      'icon-allow-overlap': true,
      'icon-ignore-placement': true,
    },
  })
}

/** A blue wedge pointing up, with the position dot in its middle: shows which way the phone faces. */
function headingArrow(): ImageData {
  const size = 128
  const c = document.createElement('canvas')
  c.width = c.height = size
  const g = c.getContext('2d')!
  const m = size / 2
  g.beginPath()
  g.moveTo(m, 6)
  g.lineTo(m + 24, m - 14)
  g.lineTo(m, m - 24)
  g.lineTo(m - 24, m - 14)
  g.closePath()
  g.fillStyle = '#2f6fd6'
  g.strokeStyle = '#ffffff'
  g.lineWidth = 4
  g.lineJoin = 'round'
  g.stroke()
  g.fill()
  return g.getImageData(0, 0, size, size)
}

export function setWaypoints(map: MLMap, waypoints: Waypoint[], picked: string[]): void {
  src(map, 'lha-waypoints')?.setData({
    type: 'FeatureCollection',
    features: waypoints.map((w) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [w.lon, w.lat] },
      properties: { id: w.id, name: w.name, color: colorHex(w.color), picked: picked.includes(w.id) },
    })),
  })
}

/** Tracks arrive already simplified for drawing (see MapView). */
export function setTracks(map: MLMap, tracks: { track: Track; points: { lat: number; lon: number; seg?: boolean }[] }[]): void {
  src(map, 'lha-tracks')?.setData({
    type: 'FeatureCollection',
    features: tracks.map(({ track, points }) => ({
      type: 'Feature',
      geometry: track.area
        ? {
            type: 'MultiPolygon',
            coordinates: splitSegments(points).filter((r) => r.length >= 3).map((r) => [[...r, r[0]].map((p) => [p.lon, p.lat])]),
          }
        : {
            type: 'MultiLineString',
            coordinates: splitSegments(points).map((piece) => piece.map((p) => [p.lon, p.lat])),
          },
      properties: { id: track.id, name: track.name, color: colorHex(track.color), area: !!track.area },
    })),
  })
}

export function setMeasure(map: MLMap, a: Waypoint | null, b: Waypoint | null): void {
  src(map, 'lha-measure')?.setData(
    a && b
      ? { type: 'Feature', geometry: { type: 'LineString', coordinates: [[a.lon, a.lat], [b.lon, b.lat]] }, properties: {} }
      : EMPTY,
  )
}

/** A circle of `radius` metres as a polygon (64 sides), for the GPS error circle. */
export function circlePolygon(lat: number, lon: number, radius: number): Feature<Polygon> {
  const coords: [number, number][] = []
  const dLat = radius / 111320
  const dLon = radius / (111320 * Math.cos((lat * Math.PI) / 180))
  for (let i = 0; i <= 64; i++) {
    const a = (i / 64) * 2 * Math.PI
    coords.push([lon + dLon * Math.cos(a), lat + dLat * Math.sin(a)])
  }
  return { type: 'Feature', geometry: { type: 'Polygon', coordinates: [coords] }, properties: {} }
}

export function setPosition(
  map: MLMap,
  pos: { lat: number; lon: number; accuracy: number | null } | null,
  heading: number | null = null,
): void {
  src(map, 'lha-position')?.setData(
    pos
      ? { type: 'Feature', geometry: { type: 'Point', coordinates: [pos.lon, pos.lat] }, properties: heading == null ? {} : { heading } }
      : EMPTY,
  )
  src(map, 'lha-accuracy')?.setData(pos && pos.accuracy ? circlePolygon(pos.lat, pos.lon, pos.accuracy) : EMPTY)
}

export function setTarget(map: MLMap, from: { lat: number; lon: number } | null, to: { lat: number; lon: number } | null): void {
  src(map, 'lha-target')?.setData(
    from && to
      ? { type: 'Feature', geometry: { type: 'LineString', coordinates: [[from.lon, from.lat], [to.lon, to.lat]] }, properties: {} }
      : EMPTY,
  )
}

export function setRecording(map: MLMap, points: TrackPoint[]): void {
  src(map, 'lha-recording')?.setData(
    points.length >= 2
      ? { type: 'Feature', geometry: { type: 'LineString', coordinates: points.map((p) => [p.lon, p.lat]) }, properties: {} }
      : EMPTY,
  )
}
