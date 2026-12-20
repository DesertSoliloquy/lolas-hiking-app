// The US trails layer: one PMTiles file of every trail line, read in small pieces
// as the map moves. Added only while "US trails" is turned on, so the app makes
// no trail requests at all otherwise.

import * as maplibregl from 'maplibre-gl'
import type { FilterSpecification, Map as MLMap } from 'maplibre-gl'
import { Protocol } from 'pmtiles'
import { TRAILS_ATTRIBUTION, TRAILS_BASE_URL } from '../config'

let protocolAdded = false
const USE_LETTERS = ['h', 'b', 'r', 'm', 'o', 's', 'e']
const SOURCE = 'lha-trails'
export const TRAIL_LAYER = { line: 'lha-trails', casing: 'lha-trails-casing', pick: 'lha-trails-pick', label: 'lha-trails-label' }
/** Our own overlays go above the trails, so waypoints and tracks stay on top. */
const BELOW = 'lha-tracks-casing'

/**
 * Add or remove the trails layer. 'online' reads the PMTiles file from the server;
 * 'device' draws trails of the states kept on this device (see setDeviceTrails).
 */
export function showTrailsLayer(map: MLMap, on: boolean, mode: 'online' | 'device' = 'online'): void {
  if (!on) {
    for (const id of Object.values(TRAIL_LAYER)) if (map.getLayer(id)) map.removeLayer(id)
    if (map.getSource(SOURCE)) map.removeSource(SOURCE)
    return
  }
  if (map.getSource(SOURCE)) return
  if (mode === 'online') {
    if (!protocolAdded) {
      maplibregl.addProtocol('pmtiles', new Protocol().tile)
      protocolAdded = true
    }
    map.addSource(SOURCE, {
      type: 'vector',
      url: `pmtiles://${TRAILS_BASE_URL}trails.pmtiles`,
      attribution: TRAILS_ATTRIBUTION,
    })
  } else {
    map.addSource(SOURCE, { type: 'geojson', data: { type: 'FeatureCollection', features: [] }, attribution: TRAILS_ATTRIBUTION })
  }
  // A GeoJSON source has no layers inside it, so 'source-layer' is left out then.
  const sl = mode === 'online' ? { 'source-layer': 'trails' } : {}
  const before = map.getLayer(BELOW) ? BELOW : undefined
  map.addLayer(
    {
      id: TRAIL_LAYER.casing,
      type: 'line',
      source: SOURCE,
      ...sl,
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': '#ffffff', 'line-opacity': 0.6, 'line-width': ['interpolate', ['linear'], ['zoom'], 8, 2, 15, 5] },
    },
    before,
  )
  map.addLayer(
    {
      id: TRAIL_LAYER.line,
      type: 'line',
      source: SOURCE,
      ...sl,
      layout: { 'line-join': 'round' },
      paint: {
        'line-color': '#8a4b0f',
        'line-width': ['interpolate', ['linear'], ['zoom'], 8, 1, 15, 2.5],
        'line-dasharray': [3, 1.5],
      },
    },
    before,
  )
  map.addLayer(
    {
      id: TRAIL_LAYER.pick,
      type: 'line',
      source: SOURCE,
      ...sl,
      filter: ['==', ['get', 'id'], ''],
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': '#ff7a00', 'line-opacity': 0.85, 'line-width': ['interpolate', ['linear'], ['zoom'], 8, 4, 15, 8] },
    },
    TRAIL_LAYER.line,
  )
  map.addLayer(
    {
      id: TRAIL_LAYER.label,
      type: 'symbol',
      source: SOURCE,
      ...sl,
      minzoom: 12,
      layout: {
        'symbol-placement': 'line',
        'text-field': ['get', 'name'],
        'text-font': ['Noto Sans Italic'],
        'text-size': 11,
      },
      paint: { 'text-color': '#5a2f05', 'text-halo-color': '#ffffff', 'text-halo-width': 1.5 },
    },
    before,
  )
}

/** Show only trails allowing one use ('' = all), or only one trail (id). */
export function filterTrails(map: MLMap, use: string, soloId: string | null, pickedId: string | null): void {
  if (!map.getSource(SOURCE)) return
  const parts: FilterSpecification[] = []
  // About half of USGS trails have no uses recorded; those always stay visible.
  if (use) parts.push(['any', ['==', ['get', use], 1], ['all', ...USE_LETTERS.map((l) => ['!', ['has', l]])]] as unknown as FilterSpecification)
  if (soloId) parts.push(['==', ['get', 'id'], soloId])
  const filter: FilterSpecification | null = parts.length ? (['all', ...parts] as FilterSpecification) : null
  for (const id of [TRAIL_LAYER.casing, TRAIL_LAYER.line, TRAIL_LAYER.label]) map.setFilter(id, filter)
  map.setFilter(TRAIL_LAYER.pick, ['==', ['get', 'id'], pickedId ?? soloId ?? ''])
}

/** Device mode: the trail lines to draw (only those near the view are passed in). */
export function setDeviceTrails(map: MLMap, fc: GeoJSON.FeatureCollection): void {
  const src = map.getSource(SOURCE) as maplibregl.GeoJSONSource | undefined
  if (src && 'setData' in src) src.setData(fc)
}
