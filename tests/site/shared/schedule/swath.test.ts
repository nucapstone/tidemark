import { describe, expect, it } from 'vitest'

import { OPENING, OUTER, errorAt, leadAt } from '../../../../docs/.vitepress/lib/shared/schedule/swath.ts'

describe('the known shape at its opening sizes', () => {
  it.each([
    ['the left edge', -OUTER, -0.7],
    ['the right edge', OUTER, -0.05],
    ['half way out on the right', OUTER / 2, -0.0625]
  ])('adds its settings at %s', (_, km, error) => {
    expect(errorAt(km, OPENING)).toBeCloseTo(error, 6)
  })

  it.each([
    ['the tilt at the outer edge', OUTER, 'tilt'],
    ['the right half 10 km to the right', 10, 'right'],
    ['the left half 10 km to the left', -10, 'left']
  ])('makes the most of the error with %s', (_, km, key) => {
    expect(leadAt(km, OPENING)!.key).toBe(key)
  })

  it('leaves out each setting switched off, and has no lead with none on', () => {
    const off = { curve: false, left: false, right: false, tilt: false }
    expect([errorAt(OUTER, OPENING, { ...off, tilt: true }), errorAt(OUTER, OPENING, off), leadAt(OUTER, OPENING, off)]).toStrictEqual([0.7, 0, undefined])
  })
})
