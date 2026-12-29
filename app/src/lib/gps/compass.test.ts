import { describe, expect, it } from 'vitest'
import { screenHeading, smoothHeading } from './compass.svelte'

describe('smoothing a jumpy compass', () => {
  it('moves part of the way for small changes, the short way past north', () => {
    expect(smoothHeading(null, 100)).toBe(100)
    expect(smoothHeading(100, 110)).toBeCloseTo(102)
    expect(smoothHeading(355, 5)).toBeCloseTo(357)
    expect(smoothHeading(5, 355)).toBeCloseTo(3)
  })
  it('follows a real turn at once', () => {
    expect(smoothHeading(100, 200)).toBe(200)
  })
  it('keeps readings jumping 5 degrees either way within 2 degrees', () => {
    let h: number | null = null
    let low = 360, high = 0
    for (let i = 0; i < 200; i++) {
      h = smoothHeading(h, 100 + (i % 2 ? 5 : -5))
      if (i > 20) { low = Math.min(low, h); high = Math.max(high, h) }
    }
    expect(high - low).toBeLessThan(2)
  })
})

describe('iPhone heading with the screen turned', () => {
  it('adds the screen rotation and stays within 0 to 360', () => {
    expect(screenHeading(10, 0)).toBe(10)
    expect(screenHeading(300, 90)).toBe(30)
    expect(screenHeading(10, -90)).toBe(280)
    expect(screenHeading(10, 180)).toBe(190)
  })
})
