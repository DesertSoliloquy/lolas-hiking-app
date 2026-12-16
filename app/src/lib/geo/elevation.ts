// Ground elevation at a point, read from the same free terrain tiles the map uses.
// Used when a waypoint is placed by hand (there is no GPS height then).

import { DEM_TILE_URL } from '../config'

const Z = 12 // about 30 m per pixel in the US: plenty for a waypoint
const cache = new Map<string, Promise<ImageData | null>>()

function tileFor(lat: number, lon: number, z: number) {
  const n = 2 ** z
  const x = ((lon + 180) / 360) * n
  const latR = (lat * Math.PI) / 180
  const y = ((1 - Math.log(Math.tan(latR) + 1 / Math.cos(latR)) / Math.PI) / 2) * n
  return { tx: Math.floor(x), ty: Math.floor(y), px: (x % 1) * 256, py: (y % 1) * 256 }
}

async function loadTile(z: number, x: number, y: number): Promise<ImageData | null> {
  const url = DEM_TILE_URL.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y))
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(10_000) })
    if (!res.ok) return null
    const bmp = await createImageBitmap(await res.blob())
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
  if (!cache.has(key)) cache.set(key, loadTile(Z, tx, ty))
  const img = await cache.get(key)!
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
