// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'

import { NUMBERS, flownOn } from '../../../../../../docs/classroom/presentations/2.0/slides/data-passes.ts'
import type { Plated } from '../../../../../../docs/classroom/presentations/stage/site.ts'
import * as schedule from '../../../../../../docs/.vitepress/lib/shared/schedule/schedule.ts'

describe('the track slide 6’s craft flies', () => {
  it('takes its share in longitude and latitude before the plate projects it', () => {
    const plate = { degrees: ([x, y]: [number, number]) => [x, y ** 2] } as unknown as Plated
    const { track } = schedule.PASSES.get(NUMBERS[0]!)!
    const [[west, south], [east, north]] = [track[0]!, track.at(-1)!]

    const [x, y] = flownOn(plate, NUMBERS[0]!)(0.5)

    expect(x).toBeCloseTo((west + east) / 2)
    expect(y).toBeCloseTo(((south + north) / 2) ** 2)
  })
})
