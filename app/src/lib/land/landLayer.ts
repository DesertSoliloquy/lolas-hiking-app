// Public land on the map: a light wash of colour by who manages it, and outlines for
// designations such as wilderness. Online it reads one file for the whole country from the
// server; offline it reads the states kept on this device.

import type { ExpressionSpecification, Map as MLMap } from 'maplibre-gl'
import { LAND_ATTRIBUTION, LAND_BASE_URL } from '../config'
import { addDeviceFile, usePmtiles } from '../map/pmtilesProtocol'

const PREFIX = 'lha-land'
/** Below the trails and our own waypoints, tracks and areas. */
const BELOW = ['lha-trails-casing', 'lha-area-fill-own', 'lha-tracks-casing']

/** Fill colour by manager (federal agencies by name), then by kind of manager. */
export const LAND_COLOR: ExpressionSpecification = [
  'match', ['get', 'mgr'],
  'BLM', '#f2d46b',
  'USFS', '#8fcf86',
  'NPS', '#b79ae0',
  'FWS', '#7fcbcb',
  'USBR', '#e8b98a',
  ['DOD', 'USACE', 'ARMY', 'NAVY', 'USAF', 'USMC'], '#e39a9a',
  ['match', ['get', 'mtype'],
    'FED', '#c9c9c9',
    'STAT', '#8fb8ea',
    'LOC', '#bfe0a8',
    'DIST', '#bfe0a8',
    'TRIB', '#d6b07f',
    '#e2e2e2'],
]

const isDesignation: ExpressionSpecification = ['==', ['get', 'cls'], 'Designation']
/** Designations outlined on the map; the rest (roadless areas, recreation zones...) show only when tapped. */
const DRAWN = ['WA', 'WSA', 'SW', 'RNA', 'NCA', 'NM', 'NRA', 'NP', 'NWR', 'WSR', 'NT', 'ACEC']
const isDrawn: ExpressionSpecification = ['all', isDesignation, ['in', ['get', 'des'], ['literal', DRAWN]]]
const isWild: ExpressionSpecification = ['all', isDesignation, ['in', ['get', 'des'], ['literal', ['WA', 'WSA', 'SW', 'RNA']]]]

export const LAND_LAYERS = { fill: 'fill', line: 'line', des: 'des', desHit: 'des-hit', label: 'label' }

/** Ids of the layers that can be tapped for details. */
export function landTapLayers(map: MLMap): string[] {
  return map.getStyle().layers.filter((l) => l.id.startsWith(PREFIX) && (l.id.endsWith('-fill') || l.id.endsWith('-des-hit'))).map((l) => l.id)
}

export function removeLand(map: MLMap): void {
  for (const l of [...map.getStyle().layers].reverse()) if (l.id.startsWith(PREFIX)) map.removeLayer(l.id)
  for (const id of Object.keys(map.getStyle().sources)) if (id.startsWith(PREFIX)) map.removeSource(id)
}

/** Show public land: 'online' (whole country from the server) or the given device files. */
export function showLand(map: MLMap, mode: 'online' | 'device', files: { code: string; bytes: Uint8Array }[] = []): void {
  removeLand(map)
  if (mode === 'online') {
    usePmtiles()
    addSet(map, `${PREFIX}`, `pmtiles://${LAND_BASE_URL}publicland.pmtiles`)
  } else {
    for (const f of files) addSet(map, `${PREFIX}-${f.code}`, addDeviceFile(`land-${f.code}`, f.bytes))
  }
}

function addSet(map: MLMap, id: string, url: string) {
  map.addSource(id, { type: 'vector', url, attribution: LAND_ATTRIBUTION })
  const before = BELOW.find((b) => map.getLayer(b))
  const sl = { source: id, 'source-layer': 'land' }
  map.addLayer({
    id: `${id}-fill`, type: 'fill', ...sl,
    filter: ['!', isDesignation],
    paint: { 'fill-color': LAND_COLOR, 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 5, 0.4, 12, 0.22, 15, 0.14] },
  }, before)
  map.addLayer({
    id: `${id}-line`, type: 'line', ...sl,
    filter: ['!', isDesignation], minzoom: 8,
    paint: { 'line-color': LAND_COLOR, 'line-width': 1, 'line-opacity': 0.9 },
  }, before)
  // Invisible: lets a tap anywhere inside a wilderness (or other designation) find it.
  map.addLayer({ id: `${id}-des-hit`, type: 'fill', ...sl, filter: isDesignation, paint: { 'fill-opacity': 0 } }, before)
  map.addLayer({
    id: `${id}-des`, type: 'line', ...sl,
    filter: isDrawn,
    paint: {
      'line-color': ['case', isWild, '#1b5e20', '#6a3d9a'],
      'line-width': ['interpolate', ['linear'], ['zoom'], 6, ['case', isWild, 1.5, 1], 13, ['case', isWild, 3.5, 2]],
      'line-dasharray': ['case', ['==', ['get', 'des'], 'WSA'], ['literal', [3, 2]], ['literal', [1, 0]]] as unknown as ExpressionSpecification,
      'line-opacity': 0.85,
    },
  }, before)
  map.addLayer({
    id: `${id}-label`, type: 'symbol', ...sl,
    filter: isDrawn, minzoom: 10,
    layout: { 'symbol-placement': 'line', 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Italic'], 'text-size': 11, 'symbol-spacing': 500 },
    paint: { 'text-color': ['case', isWild, '#1b5e20', '#4a2a73'], 'text-halo-color': '#ffffff', 'text-halo-width': 1.5 },
  }, before)
}
