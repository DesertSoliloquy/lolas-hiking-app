import { describe, expect, it } from 'vitest'
import { fmtPosition, toUtm } from '../src/lib/geo/format'

describe('coordinates', () => {
  it('decimal, minutes, seconds', () => {
    expect(fmtPosition(40.0036, -105.2997, 'dd')).toBe('40.00360° N, 105.29970° W')
    expect(fmtPosition(40.5, -105.25, 'dm')).toBe('40° 30.000′ N, 105° 15.000′ W')
    expect(fmtPosition(40.5, -105.25, 'dms')).toBe('40° 30′ 0.0″ N, 105° 15′ 0.0″ W')
    expect(fmtPosition(-33.99999999, 18, 'dms')).toBe('34° 0′ 0.0″ S, 18° 0′ 0.0″ E')
  })
  it('UTM matches known points', () => {
    // Denver Capitol: zone 13S, 501,294 E 4,398,812 N (checked with PROJ)
    const u = toUtm(39.7392, -104.9849)!
    expect(u.zone).toBe(13)
    expect(u.band).toBe('S')
    expect(Math.abs(u.easting - 501294)).toBeLessThan(5)
    expect(Math.abs(u.northing - 4398812)).toBeLessThan(5)
    // Sydney (southern hemisphere)
    const s = toUtm(-33.8688, 151.2093)!
    expect(s.zone).toBe(56)
    expect(Math.abs(s.easting - 334369)).toBeLessThan(5)
    expect(Math.abs(s.northing - 6250948)).toBeLessThan(5)
  })
})
