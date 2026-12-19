import { describe, expect, it } from 'vitest'
import { buildGraph, routeAlongTrails, type LonLat } from '../src/lib/route/trailgraph'

// Two trails forming an L, plus a separate trail far away.
const east: LonLat[] = [[-105.0, 40.0], [-104.99, 40.0], [-104.98, 40.0]]
const north: LonLat[] = [[-104.98, 40.0], [-104.98, 40.01], [-104.98, 40.02]]
const island: LonLat[] = [[-104.9, 40.1], [-104.89, 40.1]]

describe('route along trails', () => {
  const g = buildGraph([east, north, island])
  it('turns the corner where two trails meet', () => {
    const p = routeAlongTrails(g, [-104.999, 40.0003], [-104.9803, 40.015])!
    expect(p).not.toBeNull()
    expect(p.some(([x, y]) => x === -104.98 && y === 40.0)).toBe(true)
    expect(p[0][1]).toBeCloseTo(40.0, 5) // snapped onto the trail
  })
  it('refuses points far from any trail', () => {
    expect(routeAlongTrails(g, [-105.2, 40.3], [-104.98, 40.015])).toBeNull()
  })
  it('refuses trails that do not connect', () => {
    expect(routeAlongTrails(g, [-104.999, 40.0], [-104.895, 40.1])).toBeNull()
  })
  it('stays on one piece when both points are on it', () => {
    expect(routeAlongTrails(g, [-104.996, 40.0], [-104.992, 40.0])!.length).toBe(2)
  })
})
