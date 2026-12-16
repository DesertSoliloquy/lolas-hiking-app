// Distance, bearing, simplification and statistics. Plain maths, no internet.

import type { TrackPoint, TrackStats } from '../data/types'

const R = 6371008.8 // mean Earth radius in metres
const rad = (d: number) => (d * Math.PI) / 180
const deg = (r: number) => (r * 180) / Math.PI

/** Great-circle distance in metres (haversine). */
export function distance(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const dLat = rad(lat2 - lat1)
  const dLon = rad(lon2 - lon1)
  const a =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)))
}

/** Initial compass bearing from point 1 to point 2, degrees 0-360 (0 = true north). */
export function bearing(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const y = Math.sin(rad(lon2 - lon1)) * Math.cos(rad(lat2))
  const x =
    Math.cos(rad(lat1)) * Math.sin(rad(lat2)) -
    Math.sin(rad(lat1)) * Math.cos(rad(lat2)) * Math.cos(rad(lon2 - lon1))
  return (deg(Math.atan2(y, x)) + 360) % 360
}

const COMPASS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW']
export function compassPoint(b: number): string {
  return COMPASS[Math.round(((b % 360) + 360) % 360 / 22.5) % 16]
}

/** Sum of point-to-point distances, in metres. */
export function pathLength(points: { lat: number; lon: number }[]): number {
  let d = 0
  for (let i = 1; i < points.length; i++) {
    d += distance(points[i - 1].lat, points[i - 1].lon, points[i].lat, points[i].lon)
  }
  return d
}

/**
 * Elevation gain and loss. Small ups and downs under `threshold` metres are ignored,
 * so GPS noise does not inflate the climb.
 */
export function gainLoss(eles: (number | null)[], threshold = 3): { gain: number; loss: number } {
  let gain = 0
  let loss = 0
  let ref: number | null = null
  for (const e of eles) {
    if (e == null || !Number.isFinite(e)) continue
    if (ref == null) {
      ref = e
      continue
    }
    const diff = e - ref
    if (diff >= threshold) {
      gain += diff
      ref = e
    } else if (diff <= -threshold) {
      loss -= diff
      ref = e
    }
  }
  return { gain, loss }
}

export function trackStats(points: TrackPoint[]): TrackStats {
  let minEle: number | null = null
  let maxEle: number | null = null
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity
  for (const p of points) {
    if (p.ele != null) {
      minEle = minEle == null ? p.ele : Math.min(minEle, p.ele)
      maxEle = maxEle == null ? p.ele : Math.max(maxEle, p.ele)
    }
    w = Math.min(w, p.lon); e = Math.max(e, p.lon)
    s = Math.min(s, p.lat); n = Math.max(n, p.lat)
  }
  const { gain, loss } = gainLoss(points.map((p) => p.ele))
  const times = points.map((p) => p.time).filter((t): t is number => t != null)
  return {
    distance: pathLength(points),
    gain,
    loss,
    minEle,
    maxEle,
    duration: times.length >= 2 ? times[times.length - 1] - times[0] : null,
    pointCount: points.length,
    bbox: points.length ? [w, s, e, n] : null,
  }
}

/**
 * Douglas-Peucker line simplification. `tolerance` is in metres.
 * Returns the indexes of the points to keep (always the first and last).
 * Iterative, so a 100,000-point track cannot overflow the stack.
 */
export function simplifyIndexes(points: { lat: number; lon: number }[], tolerance: number): number[] {
  const n = points.length
  if (n <= 2) return points.map((_, i) => i)
  // Project to local metres (equirectangular around the middle latitude): fine at trail scale.
  const lat0 = rad(points[Math.floor(n / 2)].lat)
  const kx = R * Math.cos(lat0) * (Math.PI / 180)
  const ky = R * (Math.PI / 180)
  const xs = new Float64Array(n)
  const ys = new Float64Array(n)
  for (let i = 0; i < n; i++) {
    xs[i] = points[i].lon * kx
    ys[i] = points[i].lat * ky
  }
  const keep = new Uint8Array(n)
  keep[0] = 1
  keep[n - 1] = 1
  const tol2 = tolerance * tolerance
  const stack: [number, number][] = [[0, n - 1]]
  while (stack.length) {
    const [a, b] = stack.pop()!
    let maxD = -1
    let idx = -1
    const dx = xs[b] - xs[a]
    const dy = ys[b] - ys[a]
    const len2 = dx * dx + dy * dy
    for (let i = a + 1; i < b; i++) {
      let px = xs[i] - xs[a]
      let py = ys[i] - ys[a]
      if (len2 > 0) {
        const t = Math.max(0, Math.min(1, (px * dx + py * dy) / len2))
        px -= t * dx
        py -= t * dy
      }
      const d2 = px * px + py * py
      if (d2 > maxD) {
        maxD = d2
        idx = i
      }
    }
    if (idx >= 0 && maxD > tol2) {
      keep[idx] = 1
      stack.push([a, idx], [idx, b])
    }
  }
  const out: number[] = []
  for (let i = 0; i < n; i++) if (keep[i]) out.push(i)
  return out
}

/** Simplify to at most `maxPoints`, raising the tolerance until it fits. */
export function simplifyToLimit<T extends { lat: number; lon: number }>(points: T[], maxPoints: number, startTolerance = 2): T[] {
  if (points.length <= maxPoints) return points
  let tol = startTolerance
  let idx = simplifyIndexes(points, tol)
  while (idx.length > maxPoints && tol < 5000) {
    tol *= 2
    idx = simplifyIndexes(points, tol)
  }
  return idx.map((i) => points[i])
}

export interface Reading {
  lat: number
  lon: number
  ele: number | null
  accuracy: number | null
}

/**
 * Average several GPS readings into one position. Readings with smaller error circles
 * count more (weight = 1 / accuracy squared). Returns the remaining error estimate too.
 */
export type AverageResult = Omit<Reading, 'accuracy'> & { accuracy: number; count: number; spread: number }

export function averageReadings(readings: Reading[]): AverageResult {
  if (!readings.length) throw new Error('No readings to average')
  let wsum = 0, lat = 0, lon = 0, ewsum = 0, ele = 0
  for (const r of readings) {
    const acc = r.accuracy && r.accuracy > 0 ? r.accuracy : 10
    const w = 1 / (acc * acc)
    wsum += w
    lat += r.lat * w
    lon += r.lon * w
    if (r.ele != null) {
      ele += r.ele * w
      ewsum += w
    }
  }
  lat /= wsum
  lon /= wsum
  // Spread = average distance of readings from the mean (what the eye sees as scatter).
  const spread = readings.reduce((s, r) => s + distance(lat, lon, r.lat, r.lon), 0) / readings.length
  // Weighted standard error; GPS errors drift slowly, so never claim better than spread / 2.
  const stdErr = Math.sqrt(1 / wsum)
  return {
    lat,
    lon,
    ele: ewsum ? ele / ewsum : null,
    accuracy: Math.max(stdErr, spread / 2),
    count: readings.length,
    spread,
  }
}

/** Direction of travel from the most recent points (up to 5), or null if not moving. */
export function headingFromRecent(points: { lat: number; lon: number }[], minMetres = 5): number | null {
  const recent = points.slice(-5)
  if (recent.length < 2) return null
  const a = recent[0]
  const b = recent[recent.length - 1]
  if (distance(a.lat, a.lon, b.lat, b.lon) < minMetres) return null
  return bearing(a.lat, a.lon, b.lat, b.lon)
}
