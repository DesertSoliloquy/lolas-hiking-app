// The records the app stores. The phone, the browser and (later) the sync server
// all use these same shapes. Times are milliseconds since 1970 (Date.now()).

export const WAYPOINT_COLORS = [
  { id: 'red', label: 'Red', hex: '#d64545' },
  { id: 'orange', label: 'Orange', hex: '#e8862a' },
  { id: 'yellow', label: 'Yellow', hex: '#e2c32b' },
  { id: 'green', label: 'Green', hex: '#3a9a4a' },
  { id: 'teal', label: 'Teal', hex: '#2a9d99' },
  { id: 'blue', label: 'Blue', hex: '#2f6fd6' },
  { id: 'purple', label: 'Purple', hex: '#8a4fd1' },
  { id: 'pink', label: 'Pink', hex: '#d65a9e' },
  { id: 'brown', label: 'Brown', hex: '#8a5a33' },
  { id: 'black', label: 'Black', hex: '#222222' },
  { id: 'white', label: 'White', hex: '#f5f5f5' },
] as const

export type ColorId = (typeof WAYPOINT_COLORS)[number]['id']

export function colorHex(id: string): string {
  return WAYPOINT_COLORS.find((c) => c.id === id)?.hex ?? WAYPOINT_COLORS[0].hex
}

/** Shared bookkeeping on every record. deletedAt set = a deletion marker for sync. */
export interface Stamped {
  id: string
  createdAt: number
  updatedAt: number
  deletedAt: number | null
}

export interface Category extends Stamped {
  name: string
  color: ColorId
  notes: string
}

export type ElevationSource = 'gps' | 'terrain' | 'file' | 'manual' | 'none'

export interface Waypoint extends Stamped {
  categoryId: string | null
  name: string
  notes: string
  color: ColorId
  lat: number
  lon: number
  ele: number | null // metres
  eleSource: ElevationSource
  accuracy: number | null // metres (GPS error radius), null when unknown
  readings: number // how many GPS readings were averaged; 0 = placed by hand or imported
  time: number | null // when it was recorded, if known
}

export interface TrackPoint {
  lat: number
  lon: number
  ele: number | null
  time: number | null
  accuracy: number | null
  /** True on the first point of a new piece: there is a gap before it (GPX trkseg). */
  seg?: boolean
}

export interface TrackStats {
  distance: number // metres, point to point
  gain: number // metres climbed
  loss: number // metres descended
  minEle: number | null
  maxEle: number | null
  duration: number | null // milliseconds, when times exist
  pointCount: number
  bbox: [number, number, number, number] | null // west, south, east, north
  /** For an area: its size in square metres (distance is then the distance around it). */
  areaM2?: number
}

export interface Track extends Stamped {
  categoryId: string | null
  name: string
  startCaption: string
  endCaption: string
  color: ColorId
  startedAt: number | null
  endedAt: number | null
  stats: TrackStats
  /** When the points last changed (ms). Sync sends the points only when this changes. */
  pointsAt?: number
  /** Set on a trail downloaded from the US trails layer (its id there). */
  trailId?: string
  /** An area (polygon), not a path: the points go around it and it closes by itself.
   *  Several rings (pieces) are several parts of one area. */
  area?: boolean
}

export function newId(): string {
  return crypto.randomUUID()
}
