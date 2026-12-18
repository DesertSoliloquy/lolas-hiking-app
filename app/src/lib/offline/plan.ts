// Working out exactly which tiles an area needs, and roughly how big the download is.

import { LAYERS, type LayerId } from './layers'
import { boxTileCount, boxTiles, corridorTiles, tileKey, type Box } from './tilemath'
import type { AreaLayer } from './store'

export interface AreaShape {
  kind: 'box' | 'track'
  box: Box
  line?: { lat: number; lon: number }[]
  halfWidthM?: number
}

export interface LayerEstimate {
  id: LayerId
  tiles: number
  bytes: number
  /** Over the per-download limit for this map. */
  tooBig: boolean
}

/** The tile keys ("layer/z/x/y") of one map in an area. Stops early past `limit`. */
export function layerKeys(shape: AreaShape, layer: AreaLayer, limit = Infinity): string[] {
  const out: string[] = []
  for (let z = 0; z <= layer.maxZoom; z++) {
    if (shape.kind === 'track' && shape.line?.length) {
      for (const k of corridorTiles(shape.line, shape.halfWidthM ?? 1000, z)) {
        out.push(`${layer.id}/${k}`)
        if (out.length > limit) return out
      }
    } else {
      for (const t of boxTiles(shape.box, z)) {
        out.push(`${layer.id}/${tileKey(t)}`)
        if (out.length > limit) return out
      }
    }
  }
  return out
}

/** Tile count and approximate size of each chosen map. */
export function estimate(shape: AreaShape, layers: AreaLayer[]): LayerEstimate[] {
  return layers.map((l) => {
    const def = LAYERS[l.id]
    let tiles = 0
    let bytes = 0
    for (let z = 0; z <= l.maxZoom; z++) {
      let n: number
      if (shape.kind === 'track' && shape.line?.length) {
        n = corridorTiles(shape.line, shape.halfWidthM ?? 1000, z).size
      } else {
        n = boxTileCount(shape.box, z)
      }
      tiles += n
      bytes += n * def.avgBytes(z)
      if (tiles > def.maxTiles * 4) break // far too big already; stop counting
    }
    return { id: l.id, tiles, bytes, tooBig: tiles > def.maxTiles || bytes > def.maxBytes }
  })
}

export function formatBytes(b: number): string {
  if (b < 1e6) return `${Math.max(1, Math.round(b / 1e3))} KB`
  if (b < 1e9) return `${(b / 1e6).toFixed(b < 1e7 ? 1 : 0)} MB`
  return `${(b / 1e9).toFixed(1)} GB`
}
