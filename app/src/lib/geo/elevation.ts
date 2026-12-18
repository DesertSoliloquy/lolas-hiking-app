// Ground elevation at a point, read from the same free terrain tiles the map uses.
// Used when a waypoint is placed by hand (there is no GPS height then).

import { canUseInternet } from '../settings.svelte'
import { loadTile as loadMapTile } from '../offline/mapsource'

const Z = 12 // about 30 m per pixel in the US: plenty for a waypoint
const cache = new Map<string, Promise<ImageData | null>>()
const CACHE_TILES = 48 // about 12 MB; points along a track reuse the same few tiles

function tileFor(lat: number, lon: number, z: number) {
  const n = 2 ** z
  const x = ((lon + 180) / 360) * n
  const latR = (lat * Math.PI) / 180
  const y = ((1 - Math.log(Math.tan(latR) + 1 / Math.cos(latR)) / Math.PI) / 2) * n
  return { tx: Math.floor(x), ty: Math.floor(y), px: (x % 1) * 256, py: (y % 1) * 256 }
}

async function loadTile(z: number, x: number, y: number): Promise<ImageData | null> {
  try {
    // A downloaded map area's heights if there are any, else the internet (when allowed).
    const buf = await loadMapTile('dem', z, x, y)
    if (!buf) return null
    const bmp = await createImageBitmap(new Blob([buf], { type: 'image/png' }))
    const canvas = new OffscreenCanvas(256, 256)
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(bmp, 0, 0)
    return ctx.getImageData(0, 0, 256, 256)
  } catch {
    return null
  }
}

/** Elevation in metres, or null if the tile cannot be fetched (no signal). */
export async function terrainElevation(lat: number, lon: number): Promise<number | null> {
  const { tx, ty, px, py } = tileFor(lat, lon, Z)
  const key = `${Z}/${tx}/${ty}`
  let p = cache.get(key)
  if (p) {
    cache.delete(key) // keep recently used tiles at the end
  } else {
    p = loadTile(Z, tx, ty)
    if (cache.size >= CACHE_TILES) cache.delete(cache.keys().next().value!)
  }
  cache.set(key, p)
  const img = await p
  if (!img) {
    cache.delete(key)
    return null
  }
  // Blend the four nearest pixels (bilinear), so heights change smoothly along a line.
  const at = (x: number, y: number) => {
    const i = (Math.max(0, Math.min(255, y)) * 256 + Math.max(0, Math.min(255, x))) * 4
    return img.data[i] * 256 + img.data[i + 1] + img.data[i + 2] / 256 - 32768 // terrarium encoding
  }
  const x0 = Math.floor(px - 0.5)
  const y0 = Math.floor(py - 0.5)
  const fx = px - 0.5 - x0
  const fy = py - 0.5 - y0
  const top = at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx
  const bottom = at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx
  return Math.round((top * (1 - fy) + bottom * fy) * 10) / 10
}

/** How many terrain tiles (about 100 KB each) it takes to give these points heights. */
export function tilesNeeded(points: { lat: number; lon: number; ele: number | null }[]): number {
  const keys = new Set<string>()
  for (const p of points) {
    if (p.ele != null) continue
    const { tx, ty } = tileFor(p.lat, p.lon, Z)
    keys.add(`${tx}/${ty}`)
  }
  return keys.size
}

/**
 * Give every point that has no height one from the terrain tiles (turns a 2D track into 3D).
 * Changes the points in place. Returns how many points got a height.
 * Stops with an error if the tiles cannot be reached.
 */
export async function fillElevations(
  points: { lat: number; lon: number; ele: number | null }[],
  onProgress?: (done: number, total: number) => void,
  signal?: AbortSignal,
): Promise<number> {
  const todo = points.filter((p) => p.ele == null)
  let misses = 0
  let filled = 0
  for (let i = 0; i < todo.length; i++) {
    if (signal?.aborted) throw new Error('Stopped.')
    const e = await terrainElevation(todo[i].lat, todo[i].lon)
    if (e == null) {
      if (++misses >= 5) throw new Error(
          canUseInternet()
            ? 'The terrain tiles could not be reached. Check your internet connection.'
            : 'No ground heights are downloaded here. Turn on "Online" on the map, or download this area with hillshading.',
        )
      continue
    }
    misses = 0
    todo[i].ele = e
    filled++
    if (i % 5000 === 0) {
      onProgress?.(i, todo.length)
      await new Promise((r) => setTimeout(r, 0)) // let the screen update
    }
  }
  onProgress?.(todo.length, todo.length)
  return filled
}
