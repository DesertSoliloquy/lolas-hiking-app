// Which waypoint or track is open in its editor, and the unsaved copy being edited.

import { data } from '../data/store.svelte'
import type { Track, Waypoint } from '../data/types'

export const editors = $state({
  waypoint: null as Waypoint | null,
  waypointIsNew: false,
  track: null as Track | null,
})

export function openWaypoint(id: string) {
  const w = data.waypoints.find((x) => x.id === id)
  if (!w) return
  editors.waypoint = structuredClone($state.snapshot(w)) as Waypoint
  editors.waypointIsNew = false
}

export function openNewWaypoint(draft: Waypoint) {
  editors.waypoint = draft
  editors.waypointIsNew = true
}

export function openTrack(id: string) {
  const t = data.tracks.find((x) => x.id === id)
  if (!t) return
  editors.track = structuredClone($state.snapshot(t)) as Track
}
