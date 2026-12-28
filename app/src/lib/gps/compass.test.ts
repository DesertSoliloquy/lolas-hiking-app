import { describe, expect, it } from 'vitest'
import { screenHeading } from './compass.svelte'

describe('iPhone heading with the screen turned', () => {
  it('adds the screen rotation and stays within 0 to 360', () => {
    expect(screenHeading(10, 0)).toBe(10)
    expect(screenHeading(300, 90)).toBe(30)
    expect(screenHeading(10, -90)).toBe(280)
    expect(screenHeading(10, 180)).toBe(190)
  })
})
