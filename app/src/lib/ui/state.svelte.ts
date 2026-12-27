// What the screens are showing right now. Not saved anywhere.

export type Tab = 'map' | 'waypoints' | 'tracks' | 'maps' | 'sync' | 'settings' | 'about'
export type MapMode = 'browse' | 'add' | 'measure' | 'route' | 'area'

export const ui = $state({
  tab: 'map' as Tab,
  mapMode: 'browse' as MapMode,
  /** Waypoint open in the editor (id), or 'new' with a draft. */
  editingWaypoint: null as string | null,
  /** Track open in the track editor. */
  editingTrack: null as string | null,
  /** Up to two waypoint ids picked for measuring. */
  measure: [] as string[],
  /** A track shown alone on the map (others hidden), or null for all. */
  soloTrack: null as string | null,
  /** Ask the map to fly here: [west, south, east, north] or a point. */
  flyTo: null as null | { bbox?: [number, number, number, number]; center?: [number, number]; zoom?: number; seq: number },
  toast: '' as string,
  /** A US trail shown alone on the map, or null for all. */
  soloTrail: null as string | null,
  /** Which half of the Tracks tab is showing. */
  tracksView: 'mine' as 'mine' | 'us',
  /** The US trail open in the trail panel (highlighted on the map). */
  openTrail: null as string | null,
  /** Choosing an area to download for offline use (shown over the map), or null. */
  /** Centre of the map view [lon, lat], kept up to date by the map. */
  mapCenter: null as null | [number, number],
  /** A typed position marked on the map ("Go to coordinates"), [lon, lat]. */
  goToMark: null as null | [number, number],
  /** Corners tapped so far while drawing an area. */
  areaDraft: [] as { lat: number; lon: number }[],
  areaPick: null as null | { kind: 'box' } | { kind: 'track'; trackId: string; halfWidthM: number },
})

let flySeq = 0
export function flyToBBox(bbox: [number, number, number, number]) {
  ui.flyTo = { bbox, seq: ++flySeq }
  ui.tab = 'map'
}
export function flyToPoint(lon: number, lat: number, zoom = 15) {
  ui.flyTo = { center: [lon, lat], zoom, seq: ++flySeq }
  ui.tab = 'map'
}

let toastTimer: ReturnType<typeof setTimeout> | undefined
export function toast(msg: string, ms = 3500) {
  ui.toast = msg
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => (ui.toast = ''), ms)
}
