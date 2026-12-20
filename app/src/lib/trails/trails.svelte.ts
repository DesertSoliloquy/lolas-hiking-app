// US trails from the USGS National Transportation Dataset (public domain).
// Nothing here touches the internet unless the user has turned the trails layer on
// (Settings, or the US trails list) and then looks at, searches or downloads trails.

import { TRAILS_BASE_URL } from '../config'
import { blankCategory, blankTrack, data, saveCategory, saveTrack } from '../data/store.svelte'
import type { TrackPoint } from '../data/types'
import { terrainElevation } from '../geo/elevation'
import { canUseInternet } from '../settings.svelte'
import { readKept } from './keep.svelte'

/** Load every state's list that can be had (offline: only kept states); never fails. */
async function loadAvailableIndexes(states: TrailState[]): Promise<void> {
  await Promise.all(states.map((st) => loadIndex(st.code).catch(() => null)))
}

/** One trail in a state's list. Short keys keep the list file small. */
export interface TrailEntry {
  id: string
  n: string // name ('' when the trail has none)
  u: number // allowed uses, bit flags (see USES)
  mi: number // length in miles
  b: [number, number, number, number] // west, south, east, north
  c: string // which download file holds its line
  no?: string // trail number(s)
  by?: string // who maintains it
}

export interface TrailState {
  code: string
  name: string
  trails: number
}

/** The same bits and letters as trails/build_trails.py. */
export const USES = [
  { bit: 1, letter: 'h', label: 'Hiking' },
  { bit: 2, letter: 'b', label: 'Bicycles' },
  { bit: 4, letter: 'r', label: 'Horses' },
  { bit: 8, letter: 'm', label: 'Motorcycles' },
  { bit: 16, letter: 'o', label: 'Off-road vehicles' },
  { bit: 32, letter: 's', label: 'Skis and snowshoes' },
  { bit: 64, letter: 'e', label: 'E-bikes' },
] as const

export function usesText(u: number): string {
  const list = USES.filter((x) => u & x.bit).map((x) => x.label.toLowerCase())
  return list.length ? list.join(', ').replace(/^./, (c) => c.toUpperCase()) : 'Uses not recorded'
}

export function trailName(e: { n: string }): string {
  return e.n || 'Unnamed trail'
}

export const trails = $state({
  states: null as TrailState[] | null,
  built: '',
  error: '',
  loadingStates: false,
  /** State codes whose lists are loaded. */
  loaded: [] as string[],
})

const indexes = new Map<string, TrailEntry[]>()
const byId = new Map<string, TrailEntry>()
const cells = new Map<string, Promise<Record<string, [number, number][][]>>>()

async function getJSON<T>(path: string): Promise<T> {
  // States kept on this device are read from it (no internet needed). The list of states
  // comes from the server when online, so newly published states show up.
  if (path !== 'states.json' || !canUseInternet()) {
    const saved = await readKept<T>(path)
    if (saved !== undefined) return saved
  }
  if (!canUseInternet()) throw new Error('Not on this device. Turn on "Online" or keep this state on the device.')
  const res = await fetch(TRAILS_BASE_URL + path, { signal: AbortSignal.timeout(60_000) })
  if (!res.ok) throw new Error(res.status === 404 ? 'The trail data has not been published yet.' : `Server answered ${res.status}.`)
  return res.json() as Promise<T>
}

export async function loadStates(): Promise<TrailState[]> {
  if (trails.states) return trails.states
  trails.loadingStates = true
  trails.error = ''
  try {
    const s = await getJSON<{ built: string; states: TrailState[] }>('states.json')
    trails.states = s.states
    trails.built = s.built
    return s.states
  } catch (e) {
    trails.error = (e as Error).message.includes('fetch') ? 'No internet connection.' : (e as Error).message
    return []
  } finally {
    trails.loadingStates = false
  }
}

export function stateOf(id: string): string {
  return id.replace(/\d+$/, '')
}

async function loadIndex(code: string): Promise<TrailEntry[]> {
  const have = indexes.get(code)
  if (have) return have
  const idx = await getJSON<{ trails: TrailEntry[] }>(`${code}-index.json`)
  indexes.set(code, idx.trails)
  for (const t of idx.trails) byId.set(t.id, t)
  trails.loaded = [...trails.loaded, code]
  return idx.trails
}

/** Look up one trail (loads its state's list if needed). */
export async function getTrail(id: string): Promise<TrailEntry | null> {
  if (!byId.has(id)) {
    try {
      await loadIndex(stateOf(id))
    } catch {
      return null
    }
  }
  return byId.get(id) ?? null
}

/** Search trail names in every available state. Unnamed trails are left out. */
export async function searchTrails(query: string, useBit = 0, limit = 100): Promise<TrailEntry[]> {
  const states = await loadStates()
  await loadAvailableIndexes(states)
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return []
  const out: TrailEntry[] = []
  for (const list of indexes.values()) {
    for (const t of list) {
      if (!t.n || (useBit && t.u && !(t.u & useBit))) continue // uses not recorded: keep
      const hay = `${t.n} ${t.no ?? ''}`.toLowerCase()
      if (words.every((w) => hay.includes(w))) out.push(t)
    }
  }
  const q = words.join(' ')
  const rank = (t: TrailEntry) => (t.n.toLowerCase() === q ? 0 : t.n.toLowerCase().startsWith(q) ? 1 : 2)
  out.sort((a, b) => rank(a) - rank(b) || a.n.localeCompare(b.n) || b.mi - a.mi)
  return out.slice(0, limit)
}

/** The full-detail lines of one trail. */
export async function trailLines(t: TrailEntry): Promise<[number, number][][]> {
  if (!cells.has(t.c)) {
    const p = getJSON<Record<string, [number, number][][]>>(`cells/${t.c}.json`)
    cells.set(t.c, p)
    p.catch(() => cells.delete(t.c))
  }
  const cell = await cells.get(t.c)!
  return cell[t.id] ?? []
}

/** Put the pieces of a trail end to end, flipping pieces so their ends meet where possible. */
export function chainPieces(lines: [number, number][][]): [number, number][][] {
  const left = lines.filter((l) => l.length >= 2).map((l) => l.slice())
  if (!left.length) return []
  const d = (a: [number, number], b: [number, number]) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2
  // Start from the piece whose start is farthest west-south, a stable choice.
  left.sort((a, b) => a[0][0] - b[0][0] || a[0][1] - b[0][1])
  const out = [left.shift()!]
  while (left.length) {
    const end = out[out.length - 1].at(-1)!
    let best = 0
    let flip = false
    let bestD = Infinity
    left.forEach((l, i) => {
      const ds = d(end, l[0])
      const de = d(end, l.at(-1)!)
      if (ds < bestD) [bestD, best, flip] = [ds, i, false]
      if (de < bestD) [bestD, best, flip] = [de, i, true]
    })
    const next = left.splice(best, 1)[0]
    out.push(flip ? next.reverse() : next)
  }
  return out
}

const CATEGORY_NAME = 'Downloaded trails'

/** The track made from a trail, if it was downloaded already. */
export function downloadedTrack(id: string) {
  return data.tracks.find((t) => t.trailId === id) ?? null
}

/**
 * Save a trail on this device as a track (category "Downloaded trails"), so it works
 * with no signal and can be exported or deleted like any track. Heights come from the
 * terrain tiles, so it gets an elevation profile.
 */
export async function downloadTrail(t: TrailEntry, onProgress?: (msg: string) => void): Promise<string> {
  const existing = downloadedTrack(t.id)
  if (existing) return existing.id
  onProgress?.('Downloading the trail…')
  const pieces = chainPieces(await trailLines(t))
  if (!pieces.length) throw new Error('This trail has no line data.')
  const points: TrackPoint[] = []
  for (const piece of pieces) {
    piece.forEach(([lon, lat], i) => {
      // A gap of more than about 30 m between pieces is kept as a gap.
      const prev = points.at(-1)
      const gap = i === 0 && prev != null && (prev.lat - lat) ** 2 + (prev.lon - lon) ** 2 > 0.0003 ** 2
      if (i === 0 && prev && !gap) return // the same spot as the end of the last piece
      points.push({ lat, lon, ele: null, time: null, accuracy: null, ...(gap ? { seg: true } : {}) })
    })
  }
  onProgress?.('Adding elevations…')
  let misses = 0
  for (let i = 0; i < points.length && misses < 5; i++) {
    points[i].ele = await terrainElevation(points[i].lat, points[i].lon)
    misses = points[i].ele == null ? misses + 1 : 0 // stop trying if the terrain tiles can't be reached
  }
  let cat = data.categories.find((c) => c.name === CATEGORY_NAME)
  if (!cat) cat = await saveCategory(blankCategory(CATEGORY_NAME, 'brown'))
  const caption = [t.no ? `Trail ${t.no}` : '', t.by ?? ''].filter(Boolean).join(' · ')
  const saved = await saveTrack(
    blankTrack({ name: trailName(t), categoryId: cat.id, color: 'brown', startCaption: caption, endCaption: 'USGS trail data', trailId: t.id }),
    points,
  )
  return saved.id
}

/**
 * Every trail line that may pass through a box (for route planning). Uses the internet
 * the first time each state's list and each download square is needed.
 */
export async function trailLinesInBox(box: [number, number, number, number]): Promise<[number, number][][]> {
  const states = await loadStates()
  await loadAvailableIndexes(states)
  const hits: TrailEntry[] = []
  for (const list of indexes.values()) {
    for (const t of list) {
      if (t.b[0] <= box[2] && t.b[2] >= box[0] && t.b[1] <= box[3] && t.b[3] >= box[1]) hits.push(t)
    }
  }
  const out: [number, number][][] = []
  for (const t of hits) out.push(...(await trailLines(t).catch(() => [] as [number, number][][])))
  return out
}

/** Load every available state's list (offline: the kept ones). */
export async function ensureIndexes(): Promise<void> {
  await loadAvailableIndexes(await loadStates())
}

/** A trail's list entry, if its state's list is loaded. */
export function entryOf(id: string): TrailEntry | undefined {
  return byId.get(id)
}

/** One download square's trail lines (from the device when kept). */
export function cellLines(key: string): Promise<Record<string, [number, number][][]>> {
  if (!cells.has(key)) {
    const p = getJSON<Record<string, [number, number][][]>>(`cells/${key}.json`)
    cells.set(key, p)
    p.catch(() => cells.delete(key))
  }
  return cells.get(key)!
}
