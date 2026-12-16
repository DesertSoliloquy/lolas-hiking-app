import { describe, expect, it } from 'vitest'
import { averageReadings, bearing, distance, gainLoss, headingFromRecent, simplifyIndexes, simplifyToLimit, trackStats } from '../src/lib/geo/geo'

describe('geo', () => {
  it('distance: 1 degree of latitude is about 111.2 km', () => {
    expect(distance(0, 0, 1, 0)).toBeGreaterThan(111100)
    expect(distance(0, 0, 1, 0)).toBeLessThan(111300)
  })
  it('distance: Denver to Boulder about 39 km', () => {
    const d = distance(39.7392, -104.9903, 40.015, -105.2705)
    expect(d).toBeGreaterThan(37000)
    expect(d).toBeLessThan(41000)
  })
  it('bearing: due east and due north', () => {
    expect(bearing(0, 0, 0, 1)).toBeCloseTo(90, 5)
    expect(bearing(0, 0, 1, 0)).toBeCloseTo(0, 5)
    expect(bearing(1, 0, 0, 0)).toBeCloseTo(180, 5)
  })
  it('gain and loss ignore small noise', () => {
    expect(gainLoss([100, 101, 100, 101, 100])).toEqual({ gain: 0, loss: 0 })
    expect(gainLoss([100, 110, 105, 120, 90])).toEqual({ gain: 25, loss: 35 })
  })
  it('track stats sum point to point', () => {
    const pts = [
      { lat: 0, lon: 0, ele: 100, time: 0, accuracy: null },
      { lat: 0, lon: 0.01, ele: 150, time: 60000, accuracy: null },
      { lat: 0, lon: 0, ele: 100, time: 120000, accuracy: null },
    ]
    const s = trackStats(pts)
    expect(s.distance).toBeCloseTo(2 * distance(0, 0, 0, 0.01), 3)
    expect(s.gain).toBe(50)
    expect(s.loss).toBe(50)
    expect(s.duration).toBe(120000)
    expect(s.bbox).toEqual([0, 0, 0.01, 0])
  })
  it('simplify keeps ends and drops a straight line middle', () => {
    const line = Array.from({ length: 100 }, (_, i) => ({ lat: 0, lon: i * 0.0001 }))
    expect(simplifyIndexes(line, 1)).toEqual([0, 99])
  })
  it('simplify keeps a corner', () => {
    const pts = [{ lat: 0, lon: 0 }, { lat: 0, lon: 0.001 }, { lat: 0.001, lon: 0.001 }]
    expect(simplifyIndexes(pts, 1)).toEqual([0, 1, 2])
  })
  it('simplifyToLimit handles 100,000 points fast', () => {
    const pts = Array.from({ length: 100000 }, (_, i) => ({ lat: Math.sin(i / 500) * 0.01, lon: i * 0.00001 }))
    const t0 = performance.now()
    const out = simplifyToLimit(pts, 5000)
    expect(out.length).toBeLessThanOrEqual(5000)
    expect(out[0]).toBe(pts[0])
    expect(out[out.length - 1]).toBe(pts[pts.length - 1])
    expect(performance.now() - t0).toBeLessThan(3000)
  })
  it('averaging weights better readings more', () => {
    const a = averageReadings([
      { lat: 0, lon: 0, ele: 100, accuracy: 5 },
      { lat: 0.0001, lon: 0, ele: 110, accuracy: 50 },
    ])
    expect(a.lat).toBeLessThan(0.00001)
    expect(a.count).toBe(2)
    expect(a.ele).toBeLessThan(101)
  })
  it('heading from recent points', () => {
    expect(headingFromRecent([{ lat: 0, lon: 0 }, { lat: 0, lon: 0.001 }])).toBeCloseTo(90, 3)
    expect(headingFromRecent([{ lat: 0, lon: 0 }, { lat: 0, lon: 0.00001 }])).toBeNull()
  })
})
