import { describe, expect, it } from 'vitest'

import { snapped } from '../../../lib/shared/citing/snap.ts'

/**
 * Where a pennant's corner stood on the pages the site lays out, a line's
 * baseline set at a part of a pixel by the math, the drawings, and the tables
 * above it, beside a corner already on a pixel.
 */
const CORNERS = [
  { left: 643.078, top: 522.97 },
  { left: 352.391, top: 5190.734 },
  { left: 336, top: 3902.375 },
  { left: 18.5, top: 40.25 }
]

/**
 * Each corner beside each pixel ratio a pennant lands whole at.
 */
const PLACED = CORNERS.flatMap(corner => [1, 2].map(ratio => [corner, ratio] as const))

/**
 * How far `at` stands from the nearest whole number.
 */
const off = (at: number): number => Math.abs(at - Math.round(at))

/**
 * A distance of nothing, to the precision a sum of CSS pixels holds.
 */
const LANDED = expect.closeTo(0, 9)

describe('the move that lands a pennant on whole device pixels', () => {
  it.each(PLACED)(
    'lands the corner %o on a device pixel at a pixel ratio of %i',
    (corner, ratio) => {
      const [x, y] = snapped(corner, ratio)
      expect([(corner.left + x) * ratio, (corner.top + y) * ratio].map(off)).toStrictEqual([LANDED, LANDED])
    }
  )

  it.each(PLACED)(
    'moves the corner %o by at most half a device pixel at a pixel ratio of %i',
    (corner, ratio) => {
      expect(snapped(corner, ratio).filter(move => !(Math.abs(move) <= 0.5 / ratio))).toStrictEqual([])
    }
  )

  it.each([1, 2])(
    'moves a top halfway between two device pixels up the page at a pixel ratio of %i',
    ratio => {
      expect(snapped({ left: 18, top: 40 + 0.5 / ratio }, ratio)).toStrictEqual([0, -0.5 / ratio])
    }
  )

  it('moves a corner already on a device pixel nowhere', () => {
    expect(snapped({ left: 336, top: 345 }, 1)).toStrictEqual([0, 0])
  })

  it('moves a corner it has already moved nowhere further', () => {
    const corner = { left: 643.078, top: 522.97 }
    const [x, y] = snapped(corner, 2)
    expect(snapped({ left: corner.left + x, top: corner.top + y }, 2)).toStrictEqual([LANDED, LANDED])
  })
})
