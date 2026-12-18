// Where downloaded map tiles are kept: IndexedDB on this device, separate from your
// waypoints and tracks. Deleting an area frees its tiles unless another area uses them.

import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type { Box } from './tilemath'
import type { LayerId } from './layers'

export interface AreaLayer {
  id: LayerId
  /** Most detailed zoom level downloaded. */
  maxZoom: number
}

export interface OfflineArea {
  id: string
  name: string
  createdAt: number
  updatedAt: number
  kind: 'box' | 'track'
  /** For 'box': the area. For 'track': the box around the strip (to show it on the map). */
  box: Box
  /** For 'track': the line the strip follows (a simplified copy) and half the strip width. */
  line?: { lat: number; lon: number }[]
  halfWidthM?: number
  trackName?: string
  layers: AreaLayer[]
  /** Tiles the area needs, and how many of them are stored. */
  tilesTotal: number
  tilesStored: number
  /** Bytes fetched for this area (tiles shared with another area count in both). */
  bytes: number
  complete: boolean
}

interface OfflineDB extends DBSchema {
  /** key: layer/z/x/y, value: the tile as it came from the server (empty = no data there). */
  tiles: { key: string; value: ArrayBuffer }
  areas: { key: string; value: OfflineArea }
  /** Map style, sprites and the like, kept for offline use. */
  assets: { key: string; value: { data: ArrayBuffer | string; type: string } }
}

let dbp: Promise<IDBPDatabase<OfflineDB>> | null = null
export function offlineDb() {
  dbp ??= openDB<OfflineDB>('lolas-offline-maps', 1, {
    upgrade(d) {
      d.createObjectStore('tiles')
      d.createObjectStore('areas', { keyPath: 'id' })
      d.createObjectStore('assets')
    },
  })
  return dbp
}

export async function getTile(key: string): Promise<ArrayBuffer | undefined> {
  return (await offlineDb()).get('tiles', key)
}

export async function putTiles(rows: [string, ArrayBuffer][]): Promise<void> {
  if (!rows.length) return
  const tx = (await offlineDb()).transaction('tiles', 'readwrite')
  for (const [k, v] of rows) tx.store.put(v, k)
  await tx.done
}

/** Which of these keys are already stored. */
export async function storedKeys(keys: string[]): Promise<Set<string>> {
  const out = new Set<string>()
  const tx = (await offlineDb()).transaction('tiles', 'readonly')
  await Promise.all(keys.map(async (k) => ((await tx.store.getKey(k)) !== undefined ? out.add(k) : 0)))
  await tx.done
  return out
}

export async function deleteTiles(keys: string[]): Promise<void> {
  const tx = (await offlineDb()).transaction('tiles', 'readwrite')
  for (const k of keys) tx.store.delete(k)
  await tx.done
}

export async function hasAnyTile(layer: LayerId): Promise<boolean> {
  const d = await offlineDb()
  const k = await d.getKey('tiles', IDBKeyRange.bound(`${layer}/`, `${layer}/\uffff`))
  return k !== undefined
}

export async function getAreas(): Promise<OfflineArea[]> {
  return (await offlineDb()).getAll('areas')
}

export async function putArea(a: OfflineArea): Promise<void> {
  await (await offlineDb()).put('areas', a)
}

export async function removeArea(id: string): Promise<void> {
  await (await offlineDb()).delete('areas', id)
}

export async function getAsset(key: string) {
  return (await offlineDb()).get('assets', key)
}

export async function putAsset(key: string, data: ArrayBuffer | string, type: string) {
  await (await offlineDb()).put('assets', { data, type }, key)
}
