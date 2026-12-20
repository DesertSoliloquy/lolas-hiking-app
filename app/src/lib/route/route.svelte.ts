// Planning a route: tap the map to add stops; with "Follow trails" on, the line between
// two stops runs along the US trail lines where they connect, otherwise straight.
// The finished route is saved as a track (category "Planned routes") that you can
// follow in the field, export, or sync to the phone.

import { blankCategory, blankTrack, data, saveCategory, saveTrack } from '../data/store.svelte'
import type { TrackPoint } from '../data/types'
import { fillElevations } from '../geo/elevation'
import { pathLength } from '../geo/geo'
import { canUseInternet } from '../settings.svelte'
import { trailLinesInBox } from '../trails/trails.svelte'
import { kept } from '../trails/keep.svelte'
import { ui } from '../ui/state.svelte'
import { buildGraph, routeAlongTrails, type LonLat } from './trailgraph'

export const route = $state({
  active: false,
  /** Where each stop is (after snapping onto a trail). */
  stops: [] as LonLat[],
  /** legs[i] runs from stops[i] to stops[i+1]. */
  legs: [] as LonLat[][],
  followTrails: true,
  busy: false,
  /** A short note about the last tap, e.g. "No trail here: straight line." */
  note: '',
})

export function startRoute(): void {
  route.active = true
  route.stops = []
  route.legs = []
  route.note = 'Tap the map to add the start.'
  ui.mapMode = 'route'
}

export function endRoute(): void {
  route.active = false
  route.stops = []
  route.legs = []
  route.note = ''
  if (ui.mapMode === 'route') ui.mapMode = 'browse'
}

/** The whole route as one line. */
export function routeLine(): LonLat[] {
  if (!route.legs.length) return route.stops.slice(0, 1)
  const out: LonLat[] = [route.legs[0][0]]
  for (const leg of route.legs) out.push(...leg.slice(1))
  return out
}

export function routeLength(): number {
  return pathLength(routeLine().map(([lon, lat]) => ({ lat, lon })))
}

async function trailLeg(a: LonLat, b: LonLat): Promise<LonLat[] | null> {
  const pad = 0.03 // about 3 km around the two stops, so a trail can loop out and back in
  const box: [number, number, number, number] = [
    Math.min(a[0], b[0]) - pad,
    Math.min(a[1], b[1]) - pad,
    Math.max(a[0], b[0]) + pad,
    Math.max(a[1], b[1]) + pad,
  ]
  const lines = await trailLinesInBox(box)
  return routeAlongTrails(buildGraph(lines), a, b)
}

export async function addStop(lon: number, lat: number): Promise<void> {
  if (route.busy) return
  const p: LonLat = [lon, lat]
  if (!route.stops.length) {
    route.stops = [p]
    route.note = 'Now tap the next point.'
    return
  }
  const last = route.stops[route.stops.length - 1]
  let leg: LonLat[] | null = null
  if (route.followTrails) {
    if (!canUseInternet() && !kept.states.length) {
      route.note = 'Following trails needs trail data: turn on "Online", or keep a state on this device (Tracks > US trails). Straight line used.'
    } else {
      route.busy = true
      route.note = 'Finding the way along the trails…'
      try {
        leg = await trailLeg(last, p)
        route.note = leg ? '' : 'No connected trail between those points: straight line used.'
      } catch {
        route.note = 'The trail data could not be reached: straight line used.'
      } finally {
        route.busy = false
      }
    }
  } else route.note = ''
  if (!leg) leg = [last, p]
  // When the route snapped onto a trail, the previous stop moves onto it too.
  if (leg[0][0] !== last[0] || leg[0][1] !== last[1]) leg.unshift(last)
  route.legs = [...route.legs, leg]
  route.stops = [...route.stops, leg[leg.length - 1]]
}

export function undoStop(): void {
  if (route.legs.length) route.legs = route.legs.slice(0, -1)
  route.stops = route.stops.slice(0, -1)
  route.note = ''
}

const CATEGORY = 'Planned routes'

/** Save the route as a track. Heights come from terrain tiles when they can be reached. */
export async function saveRoute(name: string): Promise<string> {
  const pts: TrackPoint[] = routeLine().map(([lon, lat]) => ({ lat, lon, ele: null, time: null, accuracy: null }))
  if (pts.length < 2) throw new Error('Add at least two points.')
  route.busy = true
  try {
    try {
      await fillElevations(pts)
    } catch {
      // No heights here (offline with nothing downloaded): the route is saved without them.
    }
    let cat = data.categories.find((c) => c.name === CATEGORY)
    if (!cat) cat = await saveCategory(blankCategory(CATEGORY, 'purple'))
    const t = await saveTrack(blankTrack({ name: name.trim() || 'Planned route', categoryId: cat.id, color: 'purple', startCaption: 'Planned route' }), pts)
    endRoute()
    return t.id
  } finally {
    route.busy = false
  }
}
