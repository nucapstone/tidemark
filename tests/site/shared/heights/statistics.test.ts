import { describe, expect, it } from 'vitest'

import { median, spread } from '../../../../docs/.vitepress/lib/shared/heights/statistics.ts'

describe('the median and the spread a reduction reads', () => {
  it('takes the median, the mean of the middle two where the count is even', () => {
    expect(median([3, 1, 2])).toBe(2)
    expect(median([4, 1, 3, 2])).toBe(2.5)
  })

  it('reads the spread as the median absolute deviation scaled to a standard deviation', () => {
    expect(spread([1, 2, 3, 4, 100])).toBeCloseTo(1.482_602, 5)
  })
})
