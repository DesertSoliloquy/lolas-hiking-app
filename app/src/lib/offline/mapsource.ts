// How the map gets its tiles. Every base-map tile goes through "lha://layer/z/x/y":
// a downloaded tile is used first (no internet needed); otherwise, only when the app may
// use the internet, it is fetched from the server. The map style and its symbols are
// saved on the device when an area is downloaded, so the map draws with no signal.

import * as maplibregl from 'maplibre-gl'
import type { StyleSpecification } from 'maplibre-gl'
import { MAP_STYLE_URL, offlineStyle } from '../config'
import { canUseInternet } from '../settings.svelte'
import { LAYERS, setOfmTemplate, type BaseMap, type LayerId } from './layers'
import { getAsset, getTile, hasAnyTile, putAsset } from './store'

const EMPTY = new ArrayBuffer(0)

/** fetch that gives up after `ms` (older iPhones lack AbortSignal.any, so done by hand). */
export async function fetchWithTimeout(url: string, signal?: AbortSignal, ms = 20_000): Promise<Response> {
  const ac = new AbortController()
  const timer = setTimeout(() => ac.abort(new Error('timed out')), ms)
  const onAbort = () => ac.abort(signal?.reason)
  signal?.addEventListener('abort', onAbort)
  try {
    return await fetch(url, { signal: ac.signal })
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', onAbort)
  }
}

/** One tile: from the device if downloaded, else from the internet if allowed. */
export async function loadTile(layer: LayerId, z: number, x: number, y: number, signal?: AbortSignal): Promise<ArrayBuffer | null> {
  const saved = await getTile(`${layer}/${z}/${x}/${y}`)
  if (saved) return saved.byteLength ? saved : null
  if (!canUseInternet()) return null
  const res = await fetchWithTimeout(LAYERS[layer].url(z, x, y), signal)
  if (res.status === 404) return null
  if (!res.ok) throw new Error(`Map tile: ${res.status}`)
  return res.arrayBuffer()
}

/**
 * No tile at this zoom on the device: cut the matching corner out of a saved tile up to
 * 6 levels further out and enlarge it, so the map stays drawn (blurrier) when you zoom in
 * past the detail you downloaded.
 */
async function enlargeFromParent(layer: LayerId, z: number, x: number, y: number): Promise<ArrayBuffer | null> {
  for (let d = 1; d <= 6 && z - d >= 0; d++) {
    const px = x >> d, py = y >> d
    const saved = await getTile(`${layer}/${z - d}/${px}/${py}`)
    if (!saved?.byteLength) continue
    try {
      const img = await createImageBitmap(new Blob([saved]))
      const n = 2 ** d
      const size = img.width / n
      const sx = (x - px * n) * size, sy = (y - py * n) * size
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 256
      const ctx = canvas.getContext('2d')!
      ctx.drawImage(img, sx, sy, size, size, 0, 0, 256, 256)
      img.close()
      const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.9))
      return blob ? await blob.arrayBuffer() : null
    } catch {
      return null
    }
  }
  return null
}

let registered = false
export function registerMapProtocols(): void {
  if (registered) return
  registered = true
  maplibregl.addProtocol('lha', async (params, abort) => {
    const m = /^lha:\/\/([\w-]+)\/(\d+)\/(\d+)\/(\d+)/.exec(params.url)
    if (!m) throw new Error(`Bad tile address ${params.url}`)
    const layer = m[1] as LayerId
    const z = +m[2], x = +m[3], y = +m[4]
    const data = await loadTile(layer, z, x, y, abort.signal)
    if (data) return { data }
    // A picture map downloaded with less detail: enlarge the saved tile from further out.
    if (LAYERS[layer]?.kind === 'raster') {
      const up = await enlargeFromParent(layer, z, x, y)
      if (up) return { data: up }
    }
    // No tile here: an empty vector tile draws nothing; a picture tile must fail quietly.
    if (LAYERS[layer]?.kind === 'vector') return { data: EMPTY }
    throw new Error('No map tile here')
  })
  // Saved files (map symbols). lhaasset://sprite@2x.png -> asset "sprite@2x.png"
  maplibregl.addProtocol('lhaasset', async (params) => {
    const key = params.url.replace(/^lhaasset:\/\//, '')
    const a = await getAsset(key)
    if (!a) throw new Error(`Not saved: ${key}`)
    const data = typeof a.data === 'string' ? (params.type === 'json' ? JSON.parse(a.data) : a.data) : a.data
    return { data }
  })
}

const SPRITE_FILES = ['.json', '.png', '@2x.json', '@2x.png']

/**
 * Fetch the OpenFreeMap style, its tile address and symbols, and keep them for offline use.
 * Called when online (map start, and before every download).
 */
export async function refreshOfmAssets(): Promise<void> {
  const style = (await (await fetchWithTimeout(MAP_STYLE_URL)).json()) as StyleSpecification
  const src = style.sources.openmaptiles as { url?: string }
  if (src?.url) {
    const tj = await (await fetchWithTimeout(src.url)).json()
    if (Array.isArray(tj.tiles) && tj.tiles[0]) {
      setOfmTemplate(tj.tiles[0])
      await putAsset('ofm-template', tj.tiles[0], 'text')
    }
  }
  await putAsset('ofm-style', JSON.stringify(style), 'json')
  const old = await getAsset('sprite-url')
  if (typeof style.sprite === 'string' && old?.data !== style.sprite) {
    for (const suffix of SPRITE_FILES) {
      const r = await fetchWithTimeout(style.sprite + suffix)
      if (!r.ok) continue
      const isJson = suffix.endsWith('.json')
      await putAsset(`sprite${suffix}`, isJson ? await r.text() : await r.arrayBuffer(), isJson ? 'json' : 'png')
    }
    await putAsset('sprite-url', style.sprite, 'text')
  }
}

const localGlyphs = () => new URL('fonts/', document.baseURI).href + '{fontstack}/{range}.pbf'

/** The map style for a base map, online or off. */
export async function buildStyle(base: BaseMap): Promise<StyleSpecification> {
  const online = canUseInternet()
  if (online) {
    try {
      await refreshOfmAssets()
    } catch {
      // Server unreachable: fall back to what is saved.
    }
  } else {
    const t = await getAsset('ofm-template')
    if (t && typeof t.data === 'string') setOfmTemplate(t.data)
  }

  if (base !== 'ofm') {
    const def = LAYERS[base]
    const s = offlineStyle()
    s.sources.base = {
      type: 'raster',
      tiles: [`lha://${base}/{z}/{x}/{y}`],
      tileSize: 256,
      maxzoom: def.maxZoom,
      attribution: def.attribution,
    }
    s.layers.push({ id: 'base', type: 'raster', source: 'base' })
    return s
  }

  const saved = await getAsset('ofm-style')
  if (!saved || typeof saved.data !== 'string') {
    // Never been online with this app: plain background (or the live style on the website).
    return online ? ((await (await fetch(MAP_STYLE_URL)).json()) as StyleSpecification) : offlineStyle()
  }
  const style = JSON.parse(saved.data) as StyleSpecification
  style.sources.openmaptiles = {
    type: 'vector',
    tiles: ['lha://ofm/{z}/{x}/{y}'],
    maxzoom: 14,
    attribution: LAYERS.ofm.attribution,
  }
  if (!online) {
    // The shaded-relief picture for far-out views is not downloaded: drop it.
    style.layers = style.layers.filter((l) => !('source' in l) || l.source !== 'ne2_shaded')
    delete style.sources.ne2_shaded
  }
  // Symbols and label fonts from the device (saved, or shipped with the app), online or off.
  if (await getAsset('sprite.json')) style.sprite = 'lhaasset://sprite'
  else if (!online) delete style.sprite
  style.glyphs = localGlyphs()
  return style
}

/** Can hillshading and contours be drawn offline (some ground-height tiles saved)? */
export function hasOfflineDem(): Promise<boolean> {
  return hasAnyTile('dem')
}
