// Downloading map areas: one at a time, four tiles at once, with progress and Cancel.
// A download never hangs: each tile gives up after 20 seconds and is tried three times.
// Tiles already on the device are skipped, so a stopped download can be finished later.

import { canUseInternet } from '../settings.svelte'
import { LAYERS } from './layers'
import { fetchWithTimeout, refreshOfmAssets } from './mapsource'
import { layerKeys, type AreaShape } from './plan'
import {
  deleteTiles,
  getAreas,
  putArea,
  putTiles,
  removeArea,
  storedKeys,
  type AreaLayer,
  type OfflineArea,
} from './store'

export const offline = $state({
  loaded: false,
  areas: [] as OfflineArea[],
  /** The download running now, if any. */
  job: null as null | {
    areaId: string
    name: string
    total: number
    done: number
    failed: number
    bytes: number
    phase: 'preparing' | 'downloading' | 'saving'
  },
  /** Space the browser lets this app use, and how much is used (bytes), when known. */
  quota: 0,
  usage: 0,
})

export async function loadAreas(): Promise<void> {
  offline.areas = (await getAreas()).sort((a, b) => b.createdAt - a.createdAt)
  offline.loaded = true
  await refreshStorage()
}

export async function refreshStorage(): Promise<void> {
  try {
    const e = await navigator.storage?.estimate?.()
    offline.quota = e?.quota ?? 0
    offline.usage = e?.usage ?? 0
  } catch {
    /* unknown */
  }
}

let abort: AbortController | null = null

export function cancelDownload(): void {
  abort?.abort()
}

const PARALLEL = 4 // OpenFreeMap's rule for apps: at most 4 requests at once
const TRIES = 3
const SAVE_EVERY = 40

export function newArea(name: string, shape: AreaShape, layers: AreaLayer[], trackName?: string): OfflineArea {
  const now = Date.now()
  return {
    id: crypto.randomUUID(),
    name,
    createdAt: now,
    updatedAt: now,
    kind: shape.kind,
    box: shape.box,
    line: shape.line,
    halfWidthM: shape.halfWidthM,
    trackName,
    layers,
    tilesTotal: 0,
    tilesStored: 0,
    bytes: 0,
    complete: false,
  }
}

/** Download (or finish downloading) an area. Resolves when done, failed or cancelled. */
export async function downloadArea(area: OfflineArea): Promise<'done' | 'partial' | 'cancelled'> {
  if (offline.job) throw new Error('Another download is running. Wait for it or cancel it.')
  if (!canUseInternet()) throw new Error('The app is offline. Turn on "Online" on the map first.')
  abort = new AbortController()
  const signal = abort.signal
  offline.job = { areaId: area.id, name: area.name, total: 0, done: 0, failed: 0, bytes: 0, phase: 'preparing' }
  const job = offline.job
  try {
    if (area.layers.some((l) => l.id === 'ofm')) await refreshOfmAssets()

    // Every tile the area needs, minus the ones already on the device.
    const all: string[] = []
    for (const l of area.layers) all.push(...layerKeys(area, l))
    area.tilesTotal = all.length
    const have = await storedKeys(all)
    const todo = all.filter((k) => !have.has(k))
    job.total = all.length
    job.done = have.size
    await putArea($state.snapshot(area) as OfflineArea)
    await loadAreas()

    job.phase = 'downloading'
    let next = 0
    let pending: [string, ArrayBuffer][] = []
    const flush = async () => {
      const rows = pending
      pending = []
      await putTiles(rows)
    }

    async function worker() {
      while (next < todo.length && !signal.aborted) {
        const key = todo[next++]
        const [layer, z, x, y] = key.split('/')
        const url = LAYERS[layer as keyof typeof LAYERS].url(+z, +x, +y)
        let data: ArrayBuffer | null = null
        for (let attempt = 1; attempt <= TRIES && !signal.aborted; attempt++) {
          try {
            const res = await fetchWithTimeout(url, signal)
            // No data there (outside the map's coverage): keep an empty marker.
            if (res.status === 404) data = new ArrayBuffer(0)
            else if (res.ok) data = await res.arrayBuffer()
            else throw new Error(String(res.status))
            break
          } catch {
            if (signal.aborted) break
            await new Promise((r) => setTimeout(r, 1000 * attempt))
          }
        }
        if (data) {
          pending.push([key, data])
          job.done++
          job.bytes += data.byteLength
          if (pending.length >= SAVE_EVERY) await flush()
        } else if (!signal.aborted) job.failed++
      }
    }
    await Promise.all(Array.from({ length: PARALLEL }, worker))
    job.phase = 'saving'
    await flush()

    area.tilesStored = job.done
    area.bytes += job.bytes
    area.complete = job.done >= job.total
    area.updatedAt = Date.now()
    await putArea($state.snapshot(area) as OfflineArea)
    return signal.aborted ? 'cancelled' : area.complete ? 'done' : 'partial'
  } finally {
    offline.job = null
    abort = null
    await loadAreas()
  }
}

/** Delete an area and every tile no other area uses. */
export async function deleteArea(id: string): Promise<void> {
  const areas = await getAreas()
  const gone = areas.find((a) => a.id === id)
  if (!gone) return
  const keep = new Set<string>()
  for (const a of areas) if (a.id !== id) for (const l of a.layers) for (const k of layerKeys(a, l)) keep.add(k)
  const drop: string[] = []
  for (const l of gone.layers) for (const k of layerKeys(gone, l)) if (!keep.has(k)) drop.push(k)
  for (let i = 0; i < drop.length; i += 2000) await deleteTiles(drop.slice(i, i + 2000))
  await removeArea(id)
  await loadAreas()
}

export async function renameArea(a: OfflineArea, name: string): Promise<void> {
  await putArea({ ...($state.snapshot(a) as OfflineArea), name, updatedAt: Date.now() })
  await loadAreas()
}
