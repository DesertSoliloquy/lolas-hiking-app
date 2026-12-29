// Where waypoints, tracks and categories are kept.
// On the website: IndexedDB, inside this browser only. Nothing is sent anywhere.
// (The phone apps will put the same records in SQLite in milestone 5.)

import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import { perimeter, polygonArea, trackStats } from '../geo/geo'
import {
  newId,
  type Category,
  type ColorId,
  type Track,
  type TrackPoint,
  type Waypoint,
} from './types'

interface LhaDB extends DBSchema {
  categories: { key: string; value: Category }
  waypoints: { key: string; value: Waypoint }
  tracks: { key: string; value: Track }
  trackPoints: { key: string; value: { trackId: string; points: TrackPoint[] } }
}

let dbPromise: Promise<IDBPDatabase<LhaDB>> | null = null
function db() {
  dbPromise ??= openDB<LhaDB>('lolas-hiking-app', 1, {
    upgrade(d) {
      d.createObjectStore('categories', { keyPath: 'id' })
      d.createObjectStore('waypoints', { keyPath: 'id' })
      d.createObjectStore('tracks', { keyPath: 'id' })
      d.createObjectStore('trackPoints', { keyPath: 'trackId' })
    },
  })
  return dbPromise
}

/** Live lists for the screens. Deleted records (sync markers) are left out. */
export const data = $state({
  loaded: false,
  categories: [] as Category[],
  waypoints: [] as Waypoint[],
  tracks: [] as Track[],
  /** Bumped whenever track points change, so the map knows to redraw lines. */
  pointsVersion: 0,
})

const live = <T extends { deletedAt: number | null }>(rows: T[]) => rows.filter((r) => r.deletedAt == null)
const byName = <T extends { name: string }>(a: T, b: T) => a.name.localeCompare(b.name, undefined, { numeric: true })

export async function loadAll(): Promise<void> {
  const d = await db()
  const [c, w, t] = await Promise.all([d.getAll('categories'), d.getAll('waypoints'), d.getAll('tracks')])
  data.categories = live(c).sort(byName)
  data.waypoints = live(w).sort(byName)
  data.tracks = live(t).sort((a, b) => (b.startedAt ?? b.createdAt) - (a.startedAt ?? a.createdAt))
  data.loaded = true
}

function stamp<T extends { updatedAt: number }>(r: T): T {
  return { ...r, updatedAt: Date.now() }
}

// ---------- Categories ----------

export function blankCategory(name = 'New category', color: ColorId = 'blue'): Category {
  const now = Date.now()
  return { id: newId(), createdAt: now, updatedAt: now, deletedAt: null, name, color, notes: '' }
}

export async function saveCategory(c: Category): Promise<Category> {
  const row = stamp($state.snapshot(c) as Category)
  await (await db()).put('categories', row)
  await loadAll()
  return row
}

/**
 * Delete a category. With `withContents` its waypoints and tracks are deleted too;
 * otherwise they are kept and become uncategorised.
 */
export async function deleteCategory(id: string, withContents: boolean): Promise<void> {
  const d = await db()
  const now = Date.now()
  for (const w of data.waypoints.filter((x) => x.categoryId === id)) {
    if (withContents) await deleteWaypoint(w.id, false)
    else await d.put('waypoints', { ...$state.snapshot(w), categoryId: null, updatedAt: now } as Waypoint)
  }
  for (const t of data.tracks.filter((x) => x.categoryId === id)) {
    if (withContents) await deleteTrack(t.id, false)
    else await d.put('tracks', { ...$state.snapshot(t), categoryId: null, updatedAt: now } as Track)
  }
  const c = await d.get('categories', id)
  if (c) await d.put('categories', { ...c, name: '', notes: '', deletedAt: now, updatedAt: now })
  await loadAll()
}

// ---------- Waypoints ----------

export function blankWaypoint(lat: number, lon: number, extra: Partial<Waypoint> = {}): Waypoint {
  const now = Date.now()
  return {
    id: newId(),
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    categoryId: null,
    name: '',
    notes: '',
    color: 'red',
    lat,
    lon,
    ele: null,
    eleSource: 'none',
    accuracy: null,
    readings: 0,
    time: now,
    ...extra,
  }
}

export async function saveWaypoint(w: Waypoint): Promise<Waypoint> {
  const row = stamp($state.snapshot(w) as Waypoint)
  if (!row.name.trim()) row.name = `Waypoint ${data.waypoints.length + 1}`
  await (await db()).put('waypoints', row)
  await loadAll()
  return row
}

export async function saveWaypoints(rows: Waypoint[]): Promise<void> {
  const d = await db()
  const tx = d.transaction('waypoints', 'readwrite')
  for (const r of rows) await tx.store.put($state.snapshot(r) as Waypoint)
  await tx.done
  await loadAll()
}

/** Deletion cannot be undone: the content is wiped and only a sync marker stays. */
export async function deleteWaypoint(id: string, reload = true): Promise<void> {
  const d = await db()
  const w = await d.get('waypoints', id)
  if (!w) return
  const now = Date.now()
  await d.put('waypoints', { ...w, name: '', notes: '', lat: 0, lon: 0, ele: null, accuracy: null, time: null, deletedAt: now, updatedAt: now })
  if (reload) await loadAll()
}

// ---------- Tracks ----------

export function blankTrack(extra: Partial<Track> = {}): Track {
  const now = Date.now()
  return {
    id: newId(),
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    categoryId: null,
    name: '',
    startCaption: '',
    endCaption: '',
    color: 'blue',
    startedAt: null,
    endedAt: null,
    stats: trackStats([]),
    ...extra,
  }
}

/** Save a track; when `points` is given, the points are replaced and the stats recalculated. */
export async function saveTrack(t: Track, points?: TrackPoint[]): Promise<Track> {
  const d = await db()
  const row = stamp($state.snapshot(t) as Track)
  // Plain copies: IndexedDB cannot store Svelte's reactive proxies.
  if (points) points = $state.snapshot(points) as TrackPoint[]
  if (points) {
    row.pointsAt = row.updatedAt
    row.stats = trackStats(points)
    if (row.area) {
      row.stats.areaM2 = polygonArea(points)
      row.stats.distance = perimeter(points)
    }
    const times = points.map((p) => p.time).filter((x): x is number => x != null)
    if (row.startedAt == null && times.length) row.startedAt = times[0]
    if (row.endedAt == null && times.length) row.endedAt = times[times.length - 1]
  }
  if (!row.name.trim()) {
    row.name = row.area
      ? `Area ${data.tracks.filter((x) => x.area).length + 1}`
      : row.startedAt ? `Track ${new Date(row.startedAt).toLocaleDateString()}` : `Track ${data.tracks.length + 1}`
  }
  const tx = d.transaction(['tracks', 'trackPoints'], 'readwrite')
  await tx.objectStore('tracks').put(row)
  if (points) {
    await tx.objectStore('trackPoints').put({ trackId: row.id, points })
    pointCache.delete(row.id)
  }
  await tx.done
  if (points) data.pointsVersion++
  await loadAll()
  return row
}

const pointCache = new Map<string, TrackPoint[]>()

export async function getTrackPoints(id: string): Promise<TrackPoint[]> {
  const hit = pointCache.get(id)
  if (hit) return hit
  const row = await (await db()).get('trackPoints', id)
  const pts = row?.points ?? []
  pointCache.set(id, pts)
  return pts
}

export async function deleteTrack(id: string, reload = true): Promise<void> {
  const d = await db()
  const t = await d.get('tracks', id)
  if (!t) return
  const now = Date.now()
  const tx = d.transaction(['tracks', 'trackPoints'], 'readwrite')
  await tx.objectStore('tracks').put({ ...t, name: '', startCaption: '', endCaption: '', startedAt: null, endedAt: null, stats: trackStats([]), trailId: undefined, deletedAt: now, updatedAt: now })
  await tx.objectStore('trackPoints').delete(id)
  await tx.done
  pointCache.delete(id)
  data.pointsVersion++
  if (reload) await loadAll()
}

/** Delete many tracks at once (one list refresh at the end). */
export async function deleteTracks(ids: string[], onProgress?: (done: number) => void): Promise<void> {
  let n = 0
  for (const id of ids) {
    await deleteTrack(id, false)
    onProgress?.(++n)
  }
  await loadAll()
}

/** Everything, for the full backup. Includes deletion markers so a restore keeps them. */
/**
 * Delete every waypoint, track and category kept on this device (also the sync markers).
 * Offline map areas and kept US trail states are not touched. Returns how many items were removed.
 */
export async function wipeAllLocal(): Promise<number> {
  const n = data.waypoints.length + data.tracks.length + data.categories.length
  const d = await db()
  const tx = d.transaction(['categories', 'waypoints', 'tracks', 'trackPoints'], 'readwrite')
  await Promise.all([
    tx.objectStore('categories').clear(),
    tx.objectStore('waypoints').clear(),
    tx.objectStore('tracks').clear(),
    tx.objectStore('trackPoints').clear(),
    tx.done,
  ])
  await loadAll()
  data.pointsVersion++
  return n
}

export async function dumpAll() {
  const d = await db()
  const [categories, waypoints, tracks, trackPoints] = await Promise.all([
    d.getAll('categories'),
    d.getAll('waypoints'),
    d.getAll('tracks'),
    d.getAll('trackPoints'),
  ])
  return { categories, waypoints, tracks, trackPoints }
}

/** Restore a backup. Newer records win when the same item exists on both sides. */
export async function restoreAll(b: Awaited<ReturnType<typeof dumpAll>>): Promise<number> {
  const d = await db()
  let n = 0
  const tx = d.transaction(['categories', 'waypoints', 'tracks', 'trackPoints'], 'readwrite')
  for (const store of ['categories', 'waypoints', 'tracks'] as const) {
    const os = tx.objectStore(store)
    for (const r of b[store] ?? []) {
      const cur = await os.get(r.id)
      if (!cur || cur.updatedAt < r.updatedAt) {
        await os.put(r as never)
        n++
        if (store === 'tracks') {
          const pts = (b.trackPoints ?? []).find((p) => p.trackId === r.id)
          if (pts) await tx.objectStore('trackPoints').put(pts)
        }
      }
    }
  }
  await tx.done
  pointCache.clear()
  data.pointsVersion++
  await loadAll()
  return n
}

// ---------- Sync helpers (milestone 4) ----------

export type SyncKind = 'category' | 'waypoint' | 'track'
const STORE_OF = { category: 'categories', waypoint: 'waypoints', track: 'tracks' } as const

/** Every record changed after `after` (ms), deleted ones included, for sending to the server. */
export async function changedSince(after: number): Promise<{ kind: SyncKind; row: Category | Waypoint | Track }[]> {
  const d = await db()
  const out: { kind: SyncKind; row: Category | Waypoint | Track }[] = []
  for (const kind of ['category', 'waypoint', 'track'] as const) {
    for (const row of await d.getAll(STORE_OF[kind])) if (row.updatedAt > after) out.push({ kind, row })
  }
  return out
}

/** Take records from the server. The newer copy wins. Returns how many changed here. */
export async function applyRemote(rows: { kind: SyncKind; data: Category | Waypoint | Track }[]): Promise<number> {
  const d = await db()
  let n = 0
  const tx = d.transaction(['categories', 'waypoints', 'tracks', 'trackPoints'], 'readwrite')
  for (const { kind, data: r } of rows) {
    if (!STORE_OF[kind] || !r?.id) continue
    const os = tx.objectStore(STORE_OF[kind])
    const cur = (await os.get(r.id)) as { updatedAt: number; pointsAt?: number } | undefined
    if (cur && cur.updatedAt >= r.updatedAt) continue
    // Points arrive separately; keep the note of which points this device already has.
    const row = kind === 'track' ? { ...(r as Track), pointsAt: cur?.pointsAt } : r
    await os.put(row as never)
    if (kind === 'track' && r.deletedAt != null) {
      await tx.objectStore('trackPoints').delete(r.id)
      pointCache.delete(r.id)
    }
    n++
  }
  await tx.done
  if (n) {
    data.pointsVersion++
    await loadAll()
  }
  return n
}

export async function getTrackRow(id: string): Promise<Track | undefined> {
  return (await db()).get('tracks', id)
}

/** Store points that came from the server, without marking the track as changed here. */
/** Which tracks have their points on this device. */
export async function trackIdsWithPoints(): Promise<Set<string>> {
  return new Set((await (await db()).getAllKeys('trackPoints')) as string[])
}

export async function putRemotePoints(trackId: string, points: TrackPoint[], pointsAt: number): Promise<void> {
  const d = await db()
  const tx = d.transaction(['tracks', 'trackPoints'], 'readwrite')
  const t = await tx.objectStore('tracks').get(trackId)
  if (t && t.deletedAt == null) {
    await tx.objectStore('trackPoints').put({ trackId, points })
    await tx.objectStore('tracks').put({ ...t, pointsAt })
  }
  await tx.done
  pointCache.delete(trackId)
  data.pointsVersion++
  await loadAll()
}
