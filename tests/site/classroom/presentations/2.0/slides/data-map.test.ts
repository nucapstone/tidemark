import { describe, expect, it } from 'vitest'

import { craftShare } from '../../../../../../docs/classroom/presentations/2.0/slides/data-map.ts'

describe('the craft slide 6 flies over each pass', () => {
  it('keeps level with its swath until the last share of the track', () => {
    expect([0, 0.25, 0.75].map(flown => craftShare(0.25, flown))).toEqual([0, 0.25, 0.75])
  })

  it('closes on the end of the track from there without reaching it', () => {
    const shares = [1, 1.25, 2].map(flown => craftShare(0.25, flown))
    expect(shares).toEqual(shares.toSorted((a, b) => a - b))
    expect(shares[0]).toBeCloseTo(1 - 0.25 / Math.E)
    expect(shares.at(-1)).toBeLessThan(1)
  })
})
