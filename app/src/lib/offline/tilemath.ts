// Map tiles are squares numbered z/x/y: zoom level z splits the world into 2^z by 2^z squares.
// These helpers work out which squares cover an area, so a download knows what to fetch
// and the app can tell you its size before it starts.

export type Box = [west: number, south: number, east: number, north: number]

export interface TileId {
  z: number
  x: number
  y: number
}

const MAX_LAT = 85.0511287798

export function lonToX(lon: number, z: number): number {
  const n = 2 ** z
  return Math.min(n - 1, Math.max(0, Math.floor(((lon + 180) / 360) * n)))
}

export function latToY(lat: number, z: number): number {
  const n = 2 ** z
  const r = (Math.max(-MAX_LAT, Math.min(MAX_LAT, lat)) * Math.PI) / 180
  const y = Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n)
  return Math.min(n - 1, Math.max(0, y))
}

/** Number of tiles covering a box at one zoom level. */
export function boxTileCount(b: Box, z: number): number {
  const w = lonToX(b[0], z)
  const e = lonToX(b[2], z)
  const n = latToY(b[3], z)
  const s = latToY(b[1], z)
  return (e - w + 1) * (s - n + 1)
}

/** Every tile covering a box at one zoom level. */
export function* boxTiles(b: Box, z: number): Generator<TileId> {
  const w = lonToX(b[0], z)
  const e = lonToX(b[2], z)
  const n = latToY(b[3], z)
  const s = latToY(b[1], z)
  for (let x = w; x <= e; x++) for (let y = n; y <= s; y++) yield { z, x, y }
}

export const tileKey = (t: TileId) => `${t.z}/${t.x}/${t.y}`

const M_PER_DEG_LAT = 111_320

/**
 * The tiles within `halfWidthM` metres of a line (a strip along a track), at one zoom level.
 * The line is walked in short steps, and the tiles around each step are collected.
 */
export function corridorTiles(points: { lat: number; lon: number }[], halfWidthM: number, z: number): Set<string> {
  const out = new Set<string>()
  if (points.length === 0) return out
  // A step of a quarter tile, or a quarter of the strip width if that is smaller.
  const tileDeg = 360 / 2 ** z
  const add = (lat: number, lon: number) => {
    const dLat = halfWidthM / M_PER_DEG_LAT
    const dLon = halfWidthM / (M_PER_DEG_LAT * Math.max(0.05, Math.cos((lat * Math.PI) / 180)))
    for (const t of boxTiles([lon - dLon, lat - dLat, lon + dLon, lat + dLat], z)) out.add(tileKey(t))
  }
  add(points[0].lat, points[0].lon)
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]
    const b = points[i]
    const cos = Math.max(0.05, Math.cos((a.lat * Math.PI) / 180))
    const stepDeg = Math.min(tileDeg * cos / 4, (halfWidthM / M_PER_DEG_LAT) / 2)
    const lenDeg = Math.hypot(b.lat - a.lat, (b.lon - a.lon) * cos)
    const steps = Math.max(1, Math.ceil(lenDeg / Math.max(stepDeg, 1e-6)))
    for (let s = 1; s <= steps; s++) {
      const f = s / steps
      add(a.lat + (b.lat - a.lat) * f, a.lon + (b.lon - a.lon) * f)
    }
  }
  return out
}

/** The box around some points, widened by `marginM` metres. */
export function pointsBox(points: { lat: number; lon: number }[], marginM = 0): Box {
  let w = Infinity
  let s = Infinity
  let e = -Infinity
  let n = -Infinity
  for (const p of points) {
    if (p.lon < w) w = p.lon
    if (p.lon > e) e = p.lon
    if (p.lat < s) s = p.lat
    if (p.lat > n) n = p.lat
  }
  const dLat = marginM / M_PER_DEG_LAT
  const dLon = marginM / (M_PER_DEG_LAT * Math.max(0.05, Math.cos((((s + n) / 2) * Math.PI) / 180)))
  return [w - dLon, s - dLat, e + dLon, n + dLat]
}

/** Area of a box in square kilometres (good enough for showing to people). */
export function boxAreaKm2(b: Box): number {
  const h = (b[3] - b[1]) * 111.32
  const w = (b[2] - b[0]) * 111.32 * Math.cos((((b[1] + b[3]) / 2) * Math.PI) / 180)
  return Math.abs(h * w)
}
