import { describe, expect, test } from 'vitest'

import * as tuning from '../../../../docs/.vitepress/lib/shared/tuning/transfers.ts'

describe('the transfers the tuning figure draws', () => {
  test('reads each transfer’s bests in the order of their radii', () => {
    for (const transfer of tuning.TRANSFERS) {
      const radii = tuning.bestsOf(transfer).map(one => one.radius_m)
      expect(radii).toStrictEqual(radii.toSorted((one, two) => one - two))
    }
  })

  test('sets the shared score axis around every best and its standard error and the best score', () => {
    expect(tuning.SCORES.low).toBeLessThanOrEqual(tuning.PICK.best)
    expect(tuning.BESTS.every(one => one.rms + one.error <= tuning.SCORES.high)).toBe(true)
  })

  test('places the pick within the margin, the best plus its standard error', () => {
    expect(tuning.PICK.rms).toBeGreaterThanOrEqual(tuning.PICK.best)
    expect(tuning.PICK.rms).toBeLessThanOrEqual(tuning.PICK.margin)
  })
})
