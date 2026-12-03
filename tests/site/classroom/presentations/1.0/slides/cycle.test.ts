import { describe, expect, it } from 'vitest'

import * as cycle from '../../../../../../docs/classroom/presentations/1.0/slides/cycle.ts'

describe('slide 5’s warped clock', () => {
  it('runs from the cycle’s first day to its last without going back', () => {
    const days = Array.from({ length: 101 }, (_, k) => cycle.CLOCK.days(k / 100))
    expect([days[0], days.at(-1)]).toStrictEqual([0, cycle.NETWORK.length])
    expect(days.slice(1).filter((day, k) => !(day >= days[k]!))).toStrictEqual([])
  })
})
