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

import { fromUtm, parsePosition } from '../src/lib/geo/format'
describe('typed positions', () => {
  const near = (r: unknown, lat: number, lon: number, tol = 1e-5) => {
    expect(typeof r).toBe('object')
    const p = r as { lat: number; lon: number }
    expect(Math.abs(p.lat - lat)).toBeLessThan(tol)
    expect(Math.abs(p.lon - lon)).toBeLessThan(tol)
  }
  it('decimal', () => {
    near(parsePosition('40.0036, -105.2997'), 40.0036, -105.2997)
    near(parsePosition('40.0036 -105.2997'), 40.0036, -105.2997)
    near(parsePosition('N40.0036 W105.2997'), 40.0036, -105.2997)
    near(parsePosition('40.00360° N, 105.29970° W'), 40.0036, -105.2997)
    near(parsePosition('W105.2997 N40.0036'), 40.0036, -105.2997)
    near(parsePosition('-33.8688, 151.2093'), -33.8688, 151.2093)
  })
  it('minutes and seconds', () => {
    near(parsePosition('40° 0.216′ N, 105° 17.982′ W'), 40.0036, -105.2997)
    near(parsePosition('40 0.216 N 105 17.982 W'), 40.0036, -105.2997)
    near(parsePosition(`40°0'13.0"N 105°17'58.9"W`), 40.0036, -105.2997, 2e-5)
    near(parsePosition('40° 0′ 13.0″ N, 105° 17′ 58.9″ W'), 40.0036, -105.2997, 2e-5)
  })
  it('UTM both ways', () => {
    near(parsePosition('13T 474,419 E 4,428,200 N'), 40.0036, -105.2997, 2e-5)
    near(parsePosition('13T 474419 4428200'), 40.0036, -105.2997, 2e-5)
    const p = fromUtm(56, 334368.63, 6250948.35, true)
    near(p, -33.8688, 151.2093, 1e-6)
  })
  it('rejects nonsense', () => {
    expect(typeof parsePosition('hello')).toBe('string')
    expect(typeof parsePosition('95, 10')).toBe('string')
    expect(typeof parsePosition('40 75 N 105 0 W')).toBe('string')
    expect(typeof parsePosition('')).toBe('string')
  })
})
