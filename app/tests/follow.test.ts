import { describe, expect, it } from 'vitest'
import { placeOnLine } from '../src/lib/route/follow.svelte'
import { distance } from '../src/lib/geo/geo'

describe('place on a route', () => {
  const pts = [{ lat: 40, lon: -105 }, { lat: 40, lon: -104.99 }, { lat: 40.01, lon: -104.99 }]
  const cum = [0, distance(40, -105, 40, -104.99), distance(40, -105, 40, -104.99) + distance(40, -104.99, 40.01, -104.99)]
  it('on the line: 0 m off, half way along the first leg', () => {
    const r = placeOnLine(pts, cum, 40, -104.995)
    expect(r.offM).toBeLessThan(1)
    expect(r.alongM).toBeCloseTo(cum[1] / 2, -1)
  })
  it('100 m north of the first leg', () => {
    const r = placeOnLine(pts, cum, 40.0009, -104.997)
    expect(r.offM).toBeGreaterThan(90)
    expect(r.offM).toBeLessThan(110)
  })
})
