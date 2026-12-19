import { describe, expect, test } from 'vitest'

import * as tuning from '../../../../docs/.vitepress/lib/shared/tuning/transfers.ts'

describe('the transfers the tuning figure draws', () => {
  test('reads each transfer’s bests in the order of their radii', () => {
    for (const transfer of tuning.TRANSFERS) {
      const radii = tuning.bestsOf(transfer).map(one => one.radius_m)
      expect(radii).toStrictEqual(radii.toSorted((one, two) => one - two))
    }
  })

  test('bounds the upper score ruler around the best setting and non-outlier misses', () => {
    expect(tuning.RULER.low).toBeLessThanOrEqual(tuning.PICK.best)
    expect(tuning.RULER.ceiling).toBeGreaterThan(tuning.PICK.margin)
    expect(tuning.PAST).toBe(tuning.STRANDS.filter(strand => strand.rms > tuning.RULER.ceiling).length)
  })

  test('places the pick within the margin, the best plus its standard error', () => {
    expect(tuning.PICK.rms).toBeGreaterThanOrEqual(tuning.PICK.best)
    expect(tuning.PICK.rms).toBeLessThanOrEqual(tuning.PICK.margin)
  })

  test('builds one strand per shipped transfer row plus the picked setting, with best and kept drawn last', () => {
    const distinct = new Set([...tuning.BESTS.map(one => one.setting), tuning.PICK.setting])
    expect(tuning.STRANDS).toHaveLength(distinct.size)
    expect(tuning.STRANDS.at(-1)?.role).toBe('kept')
    expect(tuning.STRANDS.at(-2)?.role).toBe('best')
    expect(tuning.CELLS * tuning.PICK_KM).toBe(tuning.PLAIN_LIMIT_KM)
  })
})
