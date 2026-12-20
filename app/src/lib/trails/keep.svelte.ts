// Keeping a state's US trail data on this device, so trail search, the trails on the map
// and "follow trails" in route planning work with no signal. Each file is stored
// gzip-compressed in IndexedDB; removing a state frees every file no other kept state needs.

import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import { gunzipSync, gzipSync, strFromU8, strToU8 } from 'fflate'
import { TRAILS_BASE_URL } from '../config'

export interface KeptState {
  code: string
  name: string
  trails: number
  /** Stored size (compressed). */
  bytes: number
  /** Which download squares it uses. */
  squares: string[]
  savedAt: number
  /** The trail data's build date when it was saved. */
  built: string
}

interface TrailsDB extends DBSchema {
  /** key: path as on the server, e.g. "CO-index.json" or "cells/-211_79.json" */
  files: { key: string; value: Uint8Array }
  states: { key: string; value: KeptState }
}

let dbp: Promise<IDBPDatabase<TrailsDB>> | null = null
function db() {
  dbp ??= openDB<TrailsDB>('lolas-trails', 1, {
    upgrade(d) {
      d.createObjectStore('files')
      d.createObjectStore('states', { keyPath: 'code' })
    },
  })
  return dbp
}

export const kept = $state({
  loaded: false,
  states: [] as KeptState[],
  /** The state being saved now, with progress. */
  job: null as null | { code: string; done: number; total: number; bytes: number },
})

export async function loadKept(): Promise<void> {
  kept.states = (await (await db()).getAll('states')).sort((a, b) => a.name.localeCompare(b.name))
  kept.loaded = true
}

const parsed = new Map<string, unknown>()

/** A saved file, parsed, or undefined if it is not on this device. */
export async function readKept<T>(path: string): Promise<T | undefined> {
  if (parsed.has(path)) return parsed.get(path) as T
  const gz = await (await db()).get('files', path)
  if (!gz) return undefined
  const v = JSON.parse(strFromU8(gunzipSync(gz))) as T
  if (!path.startsWith('cells/')) parsed.set(path, v) // lists are kept in memory; squares are big
  return v
}

async function fetchText(path: string, signal: AbortSignal): Promise<string> {
  let last: unknown
  for (let attempt = 1; attempt <= 3; attempt++) {
    const ac = new AbortController()
    const timer = setTimeout(() => ac.abort(), 60_000)
    const onAbort = () => ac.abort()
    signal.addEventListener('abort', onAbort)
    try {
      const res = await fetch(TRAILS_BASE_URL + path, { signal: ac.signal })
      if (!res.ok) throw new Error(`Server answered ${res.status} for ${path}`)
      return await res.text()
    } catch (e) {
      last = e
      if (signal.aborted) throw new Error('Cancelled.')
      await new Promise((r) => setTimeout(r, 1000 * attempt))
    } finally {
      clearTimeout(timer)
      signal.removeEventListener('abort', onAbort)
    }
  }
  throw last
}

let abort: AbortController | null = null
export function cancelKeep(): void {
  abort?.abort()
}

/** Download and keep one state's trail data. */
export async function keepState(info: { code: string; name: string; trails: number }): Promise<void> {
  if (kept.job) throw new Error('Another state is being saved. Wait for it or cancel it.')
  abort = new AbortController()
  const signal = abort.signal
  kept.job = { code: info.code, done: 0, total: 1, bytes: 0 }
  const job = kept.job
  try {
    const d = await db()
    const statesText = await fetchText('states.json', signal)
    const built = (JSON.parse(statesText) as { built?: string }).built ?? ''
    const indexText = await fetchText(`${info.code}-index.json`, signal)
    const squares = [...new Set((JSON.parse(indexText) as { trails: { c: string }[] }).trails.map((t) => t.c))]
    job.total = squares.length + 1
    const save = async (path: string, text: string) => {
      const gz = gzipSync(strToU8(text), { level: 6 })
      await d.put('files', gz, path)
      job.bytes += gz.byteLength
      return gz.byteLength
    }
    // The squares first, the list last: a state counts as kept only once all of it is here.
    let next = 0
    const worker = async () => {
      while (next < squares.length && !signal.aborted) {
        const path = `cells/${squares[next++]}.json`
        await save(path, await fetchText(path, signal))
        job.done++
      }
    }
    await Promise.all(Array.from({ length: 4 }, worker))
    if (signal.aborted) throw new Error('Cancelled.')
    await save(`${info.code}-index.json`, indexText)
    await save('states.json', statesText)
    job.done++
    parsed.clear()
    await d.put('states', { code: info.code, name: info.name, trails: info.trails, bytes: job.bytes, squares, savedAt: Date.now(), built })
  } catch (e) {
    // Leave nothing half-saved behind.
    await forget(info.code).catch(() => {})
    throw e
  } finally {
    kept.job = null
    abort = null
    await loadKept()
  }
}

/** Remove a state's trail data, keeping squares another kept state still needs. */
async function forget(code: string): Promise<void> {
  const d = await db()
  const all = await d.getAll('states')
  const keep = new Set<string>()
  for (const s of all) if (s.code !== code) for (const q of s.squares) keep.add(q)
  let squares = all.find((s) => s.code === code)?.squares
  if (!squares) {
    // Not finished saving: work out its squares from its list if that is here, else from the files.
    const idx = await readKept<{ trails: { c: string }[] }>(`${code}-index.json`).catch(() => undefined)
    squares = idx ? [...new Set(idx.trails.map((t) => t.c))] : []
    if (!idx) {
      const keys = (await d.getAllKeys('files')).map(String).filter((k) => k.startsWith('cells/'))
      squares = keys.map((k) => k.slice(6, -5)).filter((q) => !keep.has(q))
    }
  }
  const tx = d.transaction(['files', 'states'], 'readwrite')
  for (const q of squares) if (!keep.has(q)) tx.objectStore('files').delete(`cells/${q}.json`)
  tx.objectStore('files').delete(`${code}-index.json`)
  if (all.length <= 1) tx.objectStore('files').delete('states.json')
  tx.objectStore('states').delete(code)
  await tx.done
  parsed.clear()
}

export async function removeState(code: string): Promise<void> {
  await forget(code)
  await loadKept()
}

export const isKept = (code: string) => kept.states.some((s) => s.code === code)
