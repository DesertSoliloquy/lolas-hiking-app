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
export function pathLength(points: { lat: number; lon: number; seg?: boolean }[]): number {
  let d = 0
  for (let i = 1; i < points.length; i++) {
    if (points[i].seg) continue // a gap between pieces is not walked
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

/** Split a track into its pieces (a new piece starts at each point marked seg). */
export function splitSegments<T extends { seg?: boolean }>(points: T[]): T[][] {
  const out: T[][] = []
  for (const p of points) {
    if (p.seg || !out.length) out.push([])
    out[out.length - 1].push(p)
  }
  return out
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
  // Climb is counted within each piece, never across a gap between pieces.
  let gain = 0
  let loss = 0
  for (const piece of splitSegments(points)) {
    const gl = gainLoss(piece.map((p) => p.ele))
    gain += gl.gain
    loss += gl.loss
  }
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
export function simplifyToLimit<T extends { lat: number; lon: number; seg?: boolean }>(points: T[], maxPoints: number, startTolerance = 2): T[] {
  if (points.length <= maxPoints) return points
  if (points.some((p, i) => i > 0 && p.seg)) {
    // Simplify each piece on its own (its first point, which marks the gap, is always kept).
    return splitSegments(points).flatMap((piece) =>
      simplifyToLimit(piece.map((p) => ({ ...p, seg: false })), Math.max(2, Math.floor((maxPoints * piece.length) / points.length)), startTolerance)
        .map((p, i) => (i === 0 ? { ...p, seg: piece[0].seg } : p)),
    )
  }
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

/** Size of an area in square metres (each piece is a ring; rings close by themselves). */
export function polygonArea(points: { lat: number; lon: number; seg?: boolean }[]): number {
  const R = 6371008.8
  let total = 0
  for (const ring of splitSegments(points)) {
    if (ring.length < 3) continue
    let sum = 0
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i]
      const b = ring[(i + 1) % ring.length]
      sum += ((b.lon - a.lon) * Math.PI) / 180 * (2 + Math.sin((a.lat * Math.PI) / 180) + Math.sin((b.lat * Math.PI) / 180))
    }
    total += Math.abs((sum * R * R) / 2)
  }
  return total
}

/** Distance around an area: each ring plus its closing side. */
export function perimeter(points: { lat: number; lon: number; seg?: boolean }[]): number {
  let d = 0
  for (const ring of splitSegments(points)) {
    if (ring.length < 2) continue
    for (let i = 1; i < ring.length; i++) d += distance(ring[i - 1].lat, ring[i - 1].lon, ring[i].lat, ring[i].lon)
    const f = ring[0], l = ring[ring.length - 1]
    if (f.lat !== l.lat || f.lon !== l.lon) d += distance(l.lat, l.lon, f.lat, f.lon)
  }
  return d
}
