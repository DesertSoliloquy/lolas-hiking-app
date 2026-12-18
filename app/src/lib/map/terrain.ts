// Hillshading and contour lines, drawn on the device from free elevation tiles.
// Nothing here needs a server of our own.

import * as maplibregl from 'maplibre-gl'
import type { Map as MLMap } from 'maplibre-gl'
import mlcontour from 'maplibre-contour'
import { DEM_ATTRIBUTION, DEM_MAX_ZOOM, DEM_TILE_URL } from '../config'
import { canUseInternet, type Units } from '../settings.svelte'
import { loadTile } from '../offline/mapsource'

const FEET_PER_METRE = 3.28084

const DEM_SOURCE = 'lha-dem'
const CONTOUR_SOURCE = 'lha-contours'
const HILLSHADE_LAYER = 'lha-hillshade'
const CONTOUR_LINE_LAYER = 'lha-contour-lines'
const CONTOUR_LABEL_LAYER = 'lha-contour-labels'

// Contour spacing by zoom level: [minor line, major (labelled) line].
const THRESHOLDS: Record<Units, Record<number, [number, number]>> = {
  imperial: {
    // feet
    10: [500, 2500],
    11: [200, 1000],
    12: [100, 500],
    13: [80, 400],
    14: [40, 200],
    15: [20, 100],
  },
  metric: {
    // metres
    10: [200, 1000],
    11: [100, 500],
    12: [50, 250],
    13: [20, 100],
    14: [10, 50],
    15: [10, 50],
  },
}

// One elevation source, shared by hillshade and contours, created once.
let demSource: InstanceType<typeof mlcontour.DemSource> | null = null

function getDemSource() {
  if (!demSource) {
    if (canUseInternet()) {
      demSource = new mlcontour.DemSource({
        url: DEM_TILE_URL,
        encoding: 'terrarium',
        maxzoom: DEM_MAX_ZOOM,
        worker: true, // contour maths runs off the main thread, so panning stays smooth
        cacheSize: 100,
        timeoutMs: 10_000,
      })
    } else {
      // Phone app offline: ground heights come only from downloaded map areas.
      // (Switching Online on or off reloads the app, so this choice is made once.)
      demSource = new mlcontour.DemSource({
        url: 'lha://dem/{z}/{x}/{y}',
        encoding: 'terrarium',
        maxzoom: 12,
        sparse: true, // past the edge of a downloaded area, leave contours out instead of failing
        worker: false,
        cacheSize: 100,
        timeoutMs: 10_000,
      })
      ;(demSource.manager as unknown as { getTile: unknown }).getTile = async (url: string, ac: AbortController) => {
        const m = /(\d+)\/(\d+)\/(\d+)$/.exec(url)
        const data = m ? await loadTile('dem', +m[1], +m[2], +m[3], ac.signal) : null
        if (!data) throw Object.assign(new Error('No ground heights downloaded here'), { status: 404 })
        return { data: new Blob([data], { type: 'image/png' }) }
      }
    }
    demSource.setupMaplibre(maplibregl)
  }
  return demSource
}

/** The first label layer of the base map: our layers go just under it. */
function firstSymbolLayerId(map: MLMap): string | undefined {
  return map.getStyle().layers.find((l) => l.type === 'symbol')?.id
}

/** Add hillshade and contours. Call once the base map style has loaded. */
export function addTerrain(map: MLMap, units: Units): void {
  const dem = getDemSource()
  const below = firstSymbolLayerId(map)

  if (!map.getSource(DEM_SOURCE)) {
    map.addSource(DEM_SOURCE, {
      type: 'raster-dem',
      encoding: 'terrarium',
      tiles: [dem.sharedDemProtocolUrl],
      maxzoom: canUseInternet() ? DEM_MAX_ZOOM : 12,
      tileSize: 256,
      attribution: DEM_ATTRIBUTION,
    })
  }

  if (!map.getLayer(HILLSHADE_LAYER)) {
    map.addLayer(
      {
        id: HILLSHADE_LAYER,
        type: 'hillshade',
        source: DEM_SOURCE,
        paint: {
          'hillshade-exaggeration': 0.35,
          'hillshade-shadow-color': 'rgba(60, 50, 40, 0.55)',
          'hillshade-highlight-color': 'rgba(255, 255, 255, 0.25)',
        },
      },
      below,
    )
  }

  setContourUnits(map, units)
}

/** (Re)build the contour layers in feet or metres. */
export function setContourUnits(map: MLMap, units: Units): void {
  const dem = getDemSource()
  const below = firstSymbolLayerId(map)
  const wasVisible =
    !map.getLayer(CONTOUR_LINE_LAYER) ||
    map.getLayoutProperty(CONTOUR_LINE_LAYER, 'visibility') !== 'none'

  for (const id of [CONTOUR_LABEL_LAYER, CONTOUR_LINE_LAYER]) {
    if (map.getLayer(id)) map.removeLayer(id)
  }
  if (map.getSource(CONTOUR_SOURCE)) map.removeSource(CONTOUR_SOURCE)

  map.addSource(CONTOUR_SOURCE, {
    type: 'vector',
    tiles: [
      dem.contourProtocolUrl({
        multiplier: units === 'imperial' ? FEET_PER_METRE : 1,
        thresholds: THRESHOLDS[units],
        contourLayer: 'contours',
        elevationKey: 'ele',
        levelKey: 'level',
      }),
    ],
    maxzoom: 15,
  })

  const visibility = wasVisible ? 'visible' : 'none'
  const unitMark = units === 'imperial' ? ' ft' : ' m'

  map.addLayer(
    {
      id: CONTOUR_LINE_LAYER,
      type: 'line',
      source: CONTOUR_SOURCE,
      'source-layer': 'contours',
      minzoom: 10,
      layout: { visibility },
      paint: {
        'line-color': 'rgba(120, 85, 50, 0.55)',
        // level 1 = major line (thicker), level 0 = minor line
        'line-width': ['match', ['get', 'level'], 1, 1.1, 0.5],
      },
    },
    below,
  )
  map.addLayer(
    {
      id: CONTOUR_LABEL_LAYER,
      type: 'symbol',
      source: CONTOUR_SOURCE,
      'source-layer': 'contours',
      minzoom: 11,
      filter: ['>', ['get', 'level'], 0],
      layout: {
        visibility,
        'symbol-placement': 'line',
        'text-size': 10,
        'text-field': ['concat', ['number-format', ['get', 'ele'], {}], unitMark],
        'text-font': ['Noto Sans Regular'],
      },
      paint: {
        'text-color': 'rgba(100, 70, 40, 0.9)',
        'text-halo-color': 'rgba(255, 255, 255, 0.8)',
        'text-halo-width': 1,
      },
    },
    below,
  )
}

export function setContoursVisible(map: MLMap, visible: boolean): void {
  for (const id of [CONTOUR_LINE_LAYER, CONTOUR_LABEL_LAYER]) {
    if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', visible ? 'visible' : 'none')
  }
}

export function setHillshadeVisible(map: MLMap, visible: boolean): void {
  if (map.getLayer(HILLSHADE_LAYER)) {
    map.setLayoutProperty(HILLSHADE_LAYER, 'visibility', visible ? 'visible' : 'none')
  }
}
