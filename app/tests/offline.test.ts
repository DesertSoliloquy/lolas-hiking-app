import { describe, expect, it } from 'vitest'
import { boxTileCount, boxTiles, corridorTiles, latToY, lonToX, pointsBox } from '../src/lib/offline/tilemath'
import { estimate, formatBytes, layerKeys } from '../src/lib/offline/plan'

describe('tile maths', () => {
  it('finds the right tile for Boulder, Colorado', () => {
    // Zoom 12 tile over Boulder: x 850, y 1550.
    expect(lonToX(-105.27, 12)).toBe(850)
    expect(latToY(40.015, 12)).toBe(1550)
  })
  it('counts the tiles in a box the same way it lists them', () => {
    const b: [number, number, number, number] = [-105.7, 39.9, -105.3, 40.1]
    for (const z of [8, 12, 14]) expect([...boxTiles(b, z)].length).toBe(boxTileCount(b, z))
  })
  it('a box is one tile at zoom 0', () => {
    expect(boxTileCount([-120, 30, -100, 45], 0)).toBe(1)
  })
  it('a strip along a line covers the line and grows with width', () => {
    const line = [{ lat: 40, lon: -105.6 }, { lat: 40.2, lon: -105.4 }]
    const narrow = corridorTiles(line, 250, 14)
    const wide = corridorTiles(line, 2000, 14)
    expect(narrow.size).toBeGreaterThan(5)
    expect(wide.size).toBeGreaterThan(narrow.size)
    expect(narrow.has(`14/${lonToX(-105.5, 14)}/${latToY(40.1, 14)}`)).toBe(true)
  })
  it('pointsBox adds a margin', () => {
    const b = pointsBox([{ lat: 40, lon: -105 }], 1000)
    expect(b[2] - b[0]).toBeGreaterThan(0.02)
    expect(b[3] - b[1]).toBeCloseTo(0.018, 2)
  })
})

describe('download plan', () => {
  const shape = { kind: 'box' as const, box: [-105.7, 39.9, -105.5, 40.05] as [number, number, number, number] }
  it('lists keys for every zoom from 0', () => {
    const keys = layerKeys(shape, { id: 'ofm', maxZoom: 14 })
    expect(keys[0]).toBe('ofm/0/0/0')
    expect(keys.length).toBe(estimate(shape, [{ id: 'ofm', maxZoom: 14 }])[0].tiles)
  })
  it('flags a download over the OpenFreeMap limit', () => {
    const big = { kind: 'box' as const, box: [-109, 37, -102, 41] as [number, number, number, number] } // all of Colorado
    expect(estimate(big, [{ id: 'ofm', maxZoom: 14 }])[0].tooBig).toBe(true)
    expect(estimate(shape, [{ id: 'ofm', maxZoom: 14 }])[0].tooBig).toBe(false)
  })
  it('formats sizes', () => {
    expect(formatBytes(4_500_000)).toBe('4.5 MB')
    expect(formatBytes(45_000_000)).toBe('45 MB')
    expect(formatBytes(2_300_000_000)).toBe('2.3 GB')
  })
})
