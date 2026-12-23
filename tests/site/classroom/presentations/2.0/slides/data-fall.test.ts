import { describe, expect, it } from 'vitest'

import {
  carriedPath,
  falling,
  inked,
  swell
} from '../../../../../../docs/classroom/presentations/2.0/slides/data-fall.ts'

describe('the fall of slide 6’s globe', () => {
  it('starts from the globe drawn in under its closed mesh, the map unseen', () => {
    const { carried, globe, land, map, scale, tracks } = falling(21, 60, 0)

    expect([carried, globe, land, map, tracks]).toEqual([0, 1, 1, 0, 1])
    expect(scale).toBeCloseTo(1.12)
  })

  it('ends at the map’s size with the globe gone and the coast on the map', () => {
    const { carried, globe, land, map, scale, tracks } = falling(21, 60, 1)

    expect([carried, globe, land, map, tracks]).toEqual([1, expect.closeTo(0), 0, expect.closeTo(1), 0])
    expect(scale).toBeCloseTo(60)
  })

  it('carries each point of the coast the same share of the way from the globe to the map', () => {
    const lines = [
      [
        { globe: [0, 0], map: [10, 20] },
        { globe: [4, 4], map: [8, 8] }
      ]
    ] as const

    const path = carriedPath(
      lines,
      ([x, y]) => [2 * x, 2 * y],
      point => point,
      0.5
    )

    expect(path).toBe('M5.0,10.0L8.0,8.0')
  })
})

/**
 * A point of the coast standing at (`x`, `y`) on the globe and the map alike.
 */
const at = (x: number, y: number) => ({ globe: [x, y] as [number, number], map: [x, y] as [number, number] })

describe('the frame Maine’s coast is inked in', () => {
  it.each([
    { out: at(471, 400), side: 'west' },
    { out: at(900, 92), side: 'north' },
    { out: at(900, 811), side: 'south' }
  ])('breaks a line where it leaves $side of the frame', ({ out }) => {
    const line = [at(600, 400), at(700, 400), out, at(800, 400), at(900, 400), out, at(950, 400)]

    expect(inked([line])).toEqual([
      [at(600, 400), at(700, 400)],
      [at(800, 400), at(900, 400)]
    ])
  })
})

describe('the swell of the Kennebec’s gauges', () => {
  it('grows them by three fifths and back over 0.7 s', () => {
    expect([-1, 0, 0.35, 0.7, 2].map(seconds => swell(seconds))).toEqual([1, 1, 1.6, 1, 1])
  })
})
