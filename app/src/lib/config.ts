// Every outside address the app uses lives in this one file.
import { Capacitor } from '@capacitor/core'
import type { StyleSpecification } from 'maplibre-gl'
// To switch map providers later, change these lines only.

export const APP_NAME = "Lola's Hiking App"
export const APP_VERSION = '0.7.10 (steadier tab switching)'

// OpenFreeMap: free, no key, no guarantee. https://openfreemap.org/tos/
export const MAP_STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty'

// Free global elevation tiles (Terrain Tiles on AWS, terrarium encoding).
// https://registry.opendata.aws/terrain-tiles
export const DEM_TILE_URL =
  'https://elevation-tiles-prod.s3.amazonaws.com/terrarium/{z}/{x}/{y}.png'
export const DEM_MAX_ZOOM = 13
export const DEM_ATTRIBUTION =
  '<a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md" target="_blank" rel="noopener">Terrain: Mapzen and others</a>'

// US trails: built from USGS data by .github/workflows/trails.yml (release trails-data).
// The website reads the trails folder beside it (your host, or the GitHub preview).
// The phone apps read them from your host; trails/.htaccess there allows that.
export const TRAILS_BASE_URL = Capacitor.isNativePlatform()
  ? 'https://wherethefuckarewe.com/trails/'
  : new URL('trails/', document.baseURI).href
// Public land (who manages it, wilderness): built from USGS PAD-US by .github/workflows/publicland.yml.
export const LAND_BASE_URL = Capacitor.isNativePlatform()
  ? 'https://wherethefuckarewe.com/publicland/'
  : new URL('publicland/', document.baseURI).href
export const LAND_ATTRIBUTION =
  '<a href="https://www.usgs.gov/programs/gap-analysis-project/science/protected-areas" target="_blank" rel="noopener">Public land: USGS PAD-US</a>'
export const TRAILS_ATTRIBUTION =
  '<a href="https://www.usgs.gov/national-digital-trails" target="_blank" rel="noopener">Trails: USGS</a>'

// Where the map opens the first time (western United States).
// After that it opens wherever you last left it. The app never asks for location here.
export const DEFAULT_CENTER: [number, number] = [-111.0, 37.5]
export const DEFAULT_ZOOM = 5

/**
 * The map while the phone app is OFFLINE: no base map from the internet, only a plain
 * background, your own waypoints and tracks, and label fonts that ship inside the app.
 * Downloaded map areas are drawn on top of it (see offline/mapsource.ts).
 */
export function offlineStyle(): StyleSpecification {
  return {
    version: 8,
    glyphs: new URL('fonts/', document.baseURI).href + '{fontstack}/{range}.pbf',
    sources: {},
    layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#ece8dc' } }],
  }
}
