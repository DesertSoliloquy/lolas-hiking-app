// The maps that can be shown and downloaded for use with no signal.
// Each one is a set of square tiles fetched from a free public server.

export type LayerId = 'ofm' | 'dem' | 'usgs-topo' | 'usgs-imagery'

export interface LayerDef {
  id: LayerId
  name: string
  /** One line for the download screen. */
  blurb: string
  kind: 'vector' | 'raster' | 'dem'
  /** Most detailed zoom level the server has. */
  maxZoom: number
  /** Detail choices offered when downloading (zoom levels), most detailed last. */
  detailChoices: { zoom: number; label: string }[]
  defaultDetail: number
  /** Online address of one tile. */
  url: (z: number, x: number, y: number) => string
  /** Average bytes per tile by zoom, measured on Colorado and New Mexico tiles. */
  avgBytes: (z: number) => number
  /** Most tiles and bytes one download may fetch (the server's rules, or ours to be polite). */
  maxTiles: number
  maxBytes: number
  attribution: string
}

// OpenFreeMap's tile address includes a weekly version; it is read from the server
// whenever the app is online and kept for offline use (see mapsource.ts).
let ofmTemplate = 'https://tiles.openfreemap.org/planet/20261214_190122_pt/{z}/{x}/{y}.pbf'
export function setOfmTemplate(t: string) {
  ofmTemplate = t
}

const fill = (t: string, z: number, x: number, y: number) =>
  t.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y))

const USGS = 'https://basemap.nationalmap.gov/arcgis/rest/services'

export const LAYERS: Record<LayerId, LayerDef> = {
  ofm: {
    id: 'ofm',
    name: 'Street and trail map (OpenFreeMap)',
    blurb: 'Roads, trails, rivers, place names. Worldwide. Small.',
    kind: 'vector',
    maxZoom: 14,
    // Vector tiles stay sharp when zoomed in past 14, so one choice is enough.
    detailChoices: [{ zoom: 14, label: 'Full detail' }],
    defaultDetail: 14,
    url: (z, x, y) => fill(ofmTemplate, z, x, y),
    // Measured 2026-12-18 in Colorado and New Mexico. Zoomed-out tiles are big (up to 790 KB);
    // at zoom 14 mountains are ~3-8 KB a tile but towns up to 140 KB, so a middle figure is used.
    avgBytes: (z) => [85e3, 200e3, 790e3, 450e3, 370e3, 400e3, 200e3, 200e3, 110e3, 95e3, 50e3, 30e3, 25e3, 20e3, 25e3][z] ?? 25e3,
    // OpenFreeMap's rule for apps: at most 3,000 tiles and 50 MB per download.
    maxTiles: 3000,
    maxBytes: 50_000_000,
    attribution:
      '<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener">© OpenMapTiles</a> Data from <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>',
  },
  dem: {
    id: 'dem',
    name: 'Hillshading and contour lines',
    blurb: 'Ground heights, drawn as shading and contours. Worldwide.',
    kind: 'dem',
    maxZoom: 12,
    // Zoom 12 is also what waypoint heights are read from, so always download it.
    detailChoices: [{ zoom: 12, label: 'Full detail' }],
    defaultDetail: 12,
    url: (z, x, y) => `https://elevation-tiles-prod.s3.amazonaws.com/terrarium/${z}/${x}/${y}.png`,
    // Measured 2026-12-18: ~70-105 KB to zoom 10, ~95-140 KB at 11-12.
    avgBytes: (z) => (z <= 10 ? 90_000 : 135_000),
    maxTiles: 20_000,
    maxBytes: 2_000_000_000,
    attribution:
      '<a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md" target="_blank" rel="noopener">Terrain: Mapzen and others</a>',
  },
  'usgs-topo': {
    id: 'usgs-topo',
    name: 'USGS Topo',
    blurb: 'The classic topographic map look. United States only.',
    kind: 'raster',
    maxZoom: 16,
    detailChoices: [
      { zoom: 14, label: 'Overview' },
      { zoom: 15, label: 'Normal' },
      { zoom: 16, label: 'Full detail' },
    ],
    defaultDetail: 16,
    url: (z, x, y) => `${USGS}/USGSTopo/MapServer/tile/${z}/${y}/${x}`,
    // Measured 2026-12-19: ~20-33 KB to zoom 13, ~11-30 KB at 14-15, ~7-15 KB at 16.
    avgBytes: (z) => (z <= 13 ? 28_000 : z <= 15 ? 22_000 : 13_000),
    maxTiles: 40_000,
    maxBytes: 2_000_000_000,
    attribution: '<a href="https://www.usgs.gov/programs/national-geospatial-program/national-map" target="_blank" rel="noopener">USGS The National Map</a>',
  },
  'usgs-imagery': {
    id: 'usgs-imagery',
    name: 'USGS Imagery (aerial photos)',
    blurb: 'Aerial photos (USDA NAIP), sharp to about 2 m per pixel. United States only. Largest.',
    kind: 'raster',
    // The server's saved tiles stop at zoom 16 (about 2 m per pixel); closer in, the map enlarges them.
    maxZoom: 16,
    detailChoices: [
      { zoom: 14, label: 'Overview' },
      { zoom: 15, label: 'Normal' },
      { zoom: 16, label: 'Full detail' },
    ],
    defaultDetail: 16,
    url: (z, x, y) => `${USGS}/USGSImageryOnly/MapServer/tile/${z}/${y}/${x}`,
    // Measured 2026-12-19: mountains ~21-29 KB, towns ~25-36 KB, desert ~12-16 KB a tile.
    avgBytes: (z) => (z <= 8 ? 15_000 : 28_000),
    maxTiles: 40_000,
    maxBytes: 2_000_000_000,
    attribution: '<a href="https://www.usgs.gov/programs/national-geospatial-program/national-map" target="_blank" rel="noopener">USGS The National Map, USDA NAIP</a>',
  },
}

export const LAYER_ORDER: LayerId[] = ['ofm', 'dem', 'usgs-topo', 'usgs-imagery']

/** The maps that can be shown under your waypoints and tracks. */
export type BaseMap = 'ofm' | 'usgs-topo' | 'usgs-imagery'
export const BASE_MAPS: { id: BaseMap; label: string }[] = [
  { id: 'ofm', label: 'Map' },
  { id: 'usgs-topo', label: 'Topo' },
  { id: 'usgs-imagery', label: 'Photo' },
]
