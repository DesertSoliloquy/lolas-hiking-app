import { describe, expect, it } from 'vitest'
import { declination, norm } from '../src/lib/gps/compass.svelte'

describe('compass', () => {
  it('declination matches NOAA WMM2025 for Colorado and New Mexico', () => {
    const when = new Date('2026-12-21T00:00:00Z')
    // NOAA calculator, WMM2025: Denver about 7.5° E, Albuquerque about 7.8° E
    expect(declination(39.74, -104.99, when)).toBeGreaterThan(7.0)
    expect(declination(39.74, -104.99, when)).toBeLessThan(8.0)
    expect(declination(35.08, -106.65, when)).toBeGreaterThan(7.3)
    expect(declination(35.08, -106.65, when)).toBeLessThan(8.3)
    // East coast is west declination
    expect(declination(40.7, -74.0, when)).toBeLessThan(-11)
  })
  it('wraps headings into 0-360', () => {
    expect(norm(365)).toBe(5)
    expect(norm(-10)).toBe(350)
  })
})
