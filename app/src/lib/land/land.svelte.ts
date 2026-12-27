// Public land from USGS PAD-US: the list of states, keeping a state's file on this device
// for use with no signal, and the words for PAD-US's codes (shown when you tap the map).

import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import { LAND_BASE_URL } from '../config'
import { canUseInternet } from '../settings.svelte'
import { fetchWithTimeout } from '../offline/mapsource'

export type Words = Record<string, Record<string, string>>
export interface LandIndex {
  format: number
  source: string
  words: Words
  states: { code: string; bytes: number }[]
}
export interface KeptLand {
  code: string
  bytes: number
  savedAt: number
}

interface LandDB extends DBSchema {
  files: { key: string; value: Uint8Array }
  states: { key: string; value: KeptLand }
  meta: { key: string; value: unknown }
}

let dbp: Promise<IDBPDatabase<LandDB>> | null = null
function db() {
  dbp ??= openDB<LandDB>('lolas-land', 1, {
    upgrade(d) {
      d.createObjectStore('files')
      d.createObjectStore('states', { keyPath: 'code' })
      d.createObjectStore('meta')
    },
  })
  return dbp
}

export const land = $state({
  loaded: false,
  kept: [] as KeptLand[],
  /** The server's list (only fetched when online and asked for). */
  index: null as LandIndex | null,
  words: {} as Words,
  busy: '' as string,
  /** Bumped when kept files change, so the map redraws its sources. */
  gen: 0,
})

export async function loadKeptLand(): Promise<void> {
  const d = await db()
  land.kept = (await d.getAll('states')).sort((a, b) => a.code.localeCompare(b.code))
  const w = (await d.get('meta', 'words')) as Words | undefined
  if (w) land.words = w
  land.loaded = true
}

/** The list of states and their sizes, from the server. */
export async function loadLandIndex(): Promise<LandIndex> {
  if (land.index) return land.index
  if (!canUseInternet()) throw new Error('The app is offline. Turn on "Online" on the map first.')
  const r = await fetchWithTimeout(LAND_BASE_URL + 'publicland.json')
  if (!r.ok) throw new Error(`The public land list could not be read (${r.status}).`)
  const idx = (await r.json()) as LandIndex
  land.index = idx
  land.words = idx.words ?? {}
  return idx
}

export async function keepLandState(code: string): Promise<void> {
  const idx = await loadLandIndex()
  land.busy = `Downloading ${code}…`
  try {
    const r = await fetchWithTimeout(`${LAND_BASE_URL}states/${code}.pmtiles`, undefined, 300_000)
    if (!r.ok) throw new Error(`Download failed (${r.status}).`)
    const bytes = new Uint8Array(await r.arrayBuffer())
    const d = await db()
    const tx = d.transaction(['files', 'states', 'meta'], 'readwrite')
    await tx.objectStore('files').put(bytes, code)
    await tx.objectStore('states').put({ code, bytes: bytes.byteLength, savedAt: Date.now() })
    await tx.objectStore('meta').put($state.snapshot(idx.words ?? {}) as Words, 'words') // plain copy: IndexedDB can't store Svelte's proxies
    await tx.done
    await loadKeptLand()
    land.gen++
  } finally {
    land.busy = ''
  }
}

export async function removeLandState(code: string): Promise<void> {
  const d = await db()
  const tx = d.transaction(['files', 'states'], 'readwrite')
  await tx.objectStore('files').delete(code)
  await tx.objectStore('states').delete(code)
  await tx.done
  await loadKeptLand()
  land.gen++
}

export async function keptLandFile(code: string): Promise<Uint8Array | undefined> {
  return (await db()).get('files', code)
}

// ---------------------------------------------------------------- words

const MTYPE: Record<string, string> = {
  FED: 'Federal', STAT: 'State', LOC: 'Local government', TRIB: 'Tribal', DIST: 'Regional agency',
  JNT: 'Joint', NGO: 'Nonprofit', PVT: 'Private', UNK: 'Unknown', TERR: 'Territorial',
}
const ACCESS: Record<string, string> = {
  OA: 'Open to the public', RA: 'Restricted access (permit or season)', XA: 'Closed to the public', UK: 'Public access unknown',
}

/** PAD-US code to words, from the downloaded tables, else a short built-in list, else the code. */
export function word(field: 'mgr' | 'mtype' | 'des' | 'access' | 'otype', code: unknown): string {
  const c = code == null ? '' : String(code)
  if (!c) return ''
  if (field === 'access' && ACCESS[c]) return ACCESS[c]
  const w = land.words[field]?.[c]
  if (w) return w
  if (field === 'mtype' || field === 'otype') return MTYPE[c] ?? c
  if (field === 'access') return ACCESS[c] ?? c
  return c
}
