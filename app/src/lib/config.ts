// Every outside address the app uses lives in this one file.
// To switch map providers later, change these lines only.

export const APP_NAME = "Lola's Hiking App"
export const APP_VERSION = '0.2.0 (milestone 2)'

// OpenFreeMap: free, no key, no guarantee. https://openfreemap.org/tos/
export const MAP_STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty'

// Free global elevation tiles (Terrain Tiles on AWS, terrarium encoding).
// https://registry.opendata.aws/terrain-tiles
export const DEM_TILE_URL =
  'https://elevation-tiles-prod.s3.amazonaws.com/terrarium/{z}/{x}/{y}.png'
export const DEM_MAX_ZOOM = 13
export const DEM_ATTRIBUTION =
  '<a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md" target="_blank" rel="noopener">Terrain: Mapzen and others</a>'

// Where the map opens the first time (western United States).
// After that it opens wherever you last left it. The app never asks for location here.
export const DEFAULT_CENTER: [number, number] = [-111.0, 37.5]
export const DEFAULT_ZOOM = 5
