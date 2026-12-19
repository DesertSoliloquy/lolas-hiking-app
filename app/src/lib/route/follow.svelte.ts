// Following a track or planned route in the field: where you are on it, how far is left,
// and a warning when you wander off it. Works with no signal (it only uses the GPS).

import { getTrackPoints, data } from '../data/store.svelte'
import { distance } from '../geo/geo'
import { gps } from '../gps/gps.svelte'

/** Farther than this from the line counts as off route. */
export const OFF_ROUTE_M = 60

export const follow = $state({
  trackId: null as string | null,
  name: '',
  /** Latest position on the route (null until a GPS reading arrives). */
  offM: null as number | null,
  doneM: 0,
  totalM: 0,
  /** The line has a start and an end you may be walking toward; this is the distance to the end. */
  leftM: 0,
  wasOff: false,
})

let line: { lat: number; lon: number }[] = []
let cum: Float64Array = new Float64Array(0)

export async function startFollowing(trackId: string): Promise<void> {
  const t = data.tracks.find((x) => x.id === trackId)
  const pts = await getTrackPoints(trackId)
  line = pts.map((p) => ({ lat: p.lat, lon: p.lon }))
  cum = new Float64Array(line.length)
  for (let i = 1; i < line.length; i++) {
    // A gap between pieces is not walked.
    cum[i] = cum[i - 1] + (pts[i].seg ? 0 : distance(line[i - 1].lat, line[i - 1].lon, line[i].lat, line[i].lon))
  }
  follow.trackId = trackId
  follow.name = t?.name ?? 'Track'
  follow.totalM = cum[cum.length - 1] ?? 0
  follow.offM = null
  follow.wasOff = false
  update()
}

export function stopFollowing(): void {
  follow.trackId = null
  line = []
  cum = new Float64Array(0)
}

/** Where a point is relative to a line: metres off it and metres along it. */
export function placeOnLine(
  pts: { lat: number; lon: number }[],
  cumDist: ArrayLike<number>,
  lat: number,
  lon: number,
): { offM: number; alongM: number } {
  let best = Infinity
  let along = 0
  const k = Math.cos((lat * Math.PI) / 180)
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]
    const b = pts[i]
    const dx = (b.lon - a.lon) * k
    const dy = b.lat - a.lat
    const len2 = dx * dx + dy * dy
    let t = len2 ? (((lon - a.lon) * k) * dx + (lat - a.lat) * dy) / len2 : 0
    t = Math.max(0, Math.min(1, t))
    const plat = a.lat + dy * t
    const plon = a.lon + (b.lon - a.lon) * t
    const d = distance(lat, lon, plat, plon)
    if (d < best) {
      best = d
      along = cumDist[i - 1] + (cumDist[i] - cumDist[i - 1]) * t
    }
  }
  if (pts.length === 1) best = distance(lat, lon, pts[0].lat, pts[0].lon)
  return { offM: best, alongM: along }
}

/** Call on every GPS reading. */
export function update(): void {
  const f = gps.fix
  if (!follow.trackId || !f || !line.length) return
  const r = placeOnLine(line, cum, f.lat, f.lon)
  follow.offM = r.offM
  follow.doneM = r.alongM
  follow.leftM = Math.max(0, follow.totalM - r.alongM)
  const off = r.offM > OFF_ROUTE_M
  if (off && !follow.wasOff) navigator.vibrate?.([300, 150, 300]) // phones: a buzz when you leave the route
  follow.wasOff = off
}
