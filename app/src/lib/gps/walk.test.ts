import { describe, expect, it } from 'vitest'
import { turnWords } from './walk.svelte'

describe('turnWords', () => {
  it('says which way to turn, the short way round', () => {
    expect(turnWords(90, 95)).toBe('Straight ahead')
    expect(turnWords(350, 30)).toBe('Turn right 40°')
    expect(turnWords(30, 350)).toBe('Turn left 40°')
    expect(turnWords(0, 270)).toBe('Turn left 90°')
    expect(turnWords(10, 190)).toBe('Behind you: turn around')
  })
})
