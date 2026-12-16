// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { pathLength, simplifyToLimit, splitSegments, trackStats } from '../src/lib/geo/geo'
import { parseGPX, toGPX } from '../src/lib/formats/formats'
import { chainPieces } from '../src/lib/trails/trails.svelte'
import type { TrackPoint } from '../src/lib/data/types'

const pt = (lat: number, lon: number, ele: number | null = null, seg = false): TrackPoint => ({ lat, lon, ele, time: null, accuracy: null, ...(seg ? { seg } : {}) })

describe('tracks in pieces', () => {
  const pts = [pt(40, -105, 100), pt(40.001, -105, 110), pt(40.01, -105, 500, true), pt(40.011, -105, 510)]

  it('splits at gaps and does not count the gap as distance or climb', () => {
    expect(splitSegments(pts).map((p) => p.length)).toEqual([2, 2])
    expect(pathLength(pts)).toBeCloseTo(2 * 111.2, 0)
    const s = trackStats(pts)
    expect(s.gain).toBe(20)
  })

  it('keeps the gap when simplifying', () => {
    const many = Array.from({ length: 400 }, (_, i) => pt(40 + i * 0.0001, -105 + Math.sin(i) * 0.00001, null, i === 200))
    const out = simplifyToLimit(many, 50)
    expect(out.length).toBeLessThanOrEqual(52)
    expect(out.filter((p) => p.seg).length).toBe(1)
  })

  it('writes and reads GPX trkseg pieces', () => {
    const track = { id: 't', name: 'Gap', color: 'blue', categoryId: null, startCaption: '', endCaption: '', stats: trackStats(pts) } as never
    const gpx = toGPX({ title: 'T', waypoints: [], tracks: [{ track, points: pts }], categories: [] } as never)
    expect(gpx.match(/<trkseg>/g)?.length).toBe(2)
    const back = parseGPX(gpx)
    expect(back.tracks.length).toBe(1)
    expect(back.tracks[0].points.filter((p) => p.seg).length).toBe(1)
  })
})

describe('chaining trail pieces', () => {
  it('orders and flips pieces so their ends meet', () => {
    const out = chainPieces([
      [[2, 0], [3, 0]],
      [[0, 0], [1, 0]],
      [[2, 0], [1, 0]], // backwards
    ])
    expect(out.flat()).toEqual([[0, 0], [1, 0], [1, 0], [2, 0], [2, 0], [3, 0]])
  })
})
