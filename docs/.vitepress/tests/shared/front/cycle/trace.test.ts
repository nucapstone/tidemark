import { readFileSync }         from 'node:fs'
import { TAU, percent }         from '@tidemark/kit/drawing'
import { pairs, sum }           from 'd3-array'
import { describe, expect, it } from 'vitest'

import { SETTLING } from '../../../../lib/shared/front/cycle/schemas.ts'
import { Trace }    from '../../../../lib/shared/front/cycle/trace.ts'

const SPEC                                      = SETTLING.trace
const { draw, inking, lead, ringed, trail, weight } = SPEC
const RADIUS                                    = 10
/**
 * A line from a pin to the right of and below a ring, up and across to it.
 */
const LINE  = new Trace([200, 300], [100, 50], RADIUS, SPEC)
const ROUND = TAU * RADIUS
/**
 * The length of the line's bow, which its head has run the moment it arrives.
 */
const BOW   = LINE.reach(0)
const WHOLE = BOW + ROUND

/**
 * The numbers a line's path carries `age` days from the ring's landing.
 */
const dashed = (age: number): { length: number, offset: number } => {
  const attributes = LINE.at(age, 0)
  return {
    length : Number(String(attributes['stroke-dasharray']).split(' ')[0]),
    offset : Number(attributes['stroke-dashoffset'])
  }
}

describe('the head of the line', () => {
  it.each([
    { age: -2 * lead, share: 0 },
    { age: -lead, share: 0 },
    { age: -lead / 2, share: 0.5 },
    { age: 0, share: 1 },
    { age: draw, share: 1 }
  ])('stands $share of the way to the ring at $age days from its landing', ({ age, share }) => {
    expect(LINE.run(age)).toBeCloseTo(share)
  })

  it.each([
    { age: -lead, reach: 0 },
    { age: -2 * lead, reach: 0 },
    { age: draw / 2, reach: BOW + ROUND / 2 },
    { age: draw, reach: WHOLE }
  ])('has run $reach along its path at $age days', ({ age, reach }) => {
    expect(LINE.reach(age)).toBeCloseTo(reach)
  })

  it('slows into the ring to the pace it draws the ring at, with no jump as it arrives', () => {
    const step = 0.001
    expect((LINE.reach(0) - LINE.reach(-step)) / step).toBeCloseTo(ROUND / draw, -1)
    expect(LINE.reach(0) - LINE.reach(-step)).toBeGreaterThan(0)
  })
})

describe('the weight of the line', () => {
  it.each([
    { age: -2 * lead, width: weight },
    { age: -lead, width: weight },
    { age: 0, width: ringed },
    { age: draw / 2, width: ringed },
    { age: draw, width: ringed }
  ])('stands $width wide at $age days from the landing', ({ age, width }) => {
    expect(LINE.width(age)).toBeCloseTo(width)
    expect(Number(LINE.at(age, 0)['stroke-width'])).toBeCloseTo(width)
  })

  it('slims on the way in, between the two weights', () => {
    expect(LINE.width(-lead / 2)).toBeLessThan(weight)
    expect(LINE.width(-lead / 2)).toBeGreaterThan(ringed)
  })

  it('arrives at the weight the plate gives its rings', () => {
    const rule = /@utility tr-pass-ring \{\s*@apply pen-accent stroke-(?<weight>[\d.]+);/u
      .exec(readFileSync(new URL('../../../../theme/tailwind/paint.css', import.meta.url), 'utf8'))
    expect(Number(rule?.groups?.weight)).toBe(ringed)
  })
})

describe('the ink of the line', () => {
  it.each([
    { age: -lead, ink: 0 },
    { age: lead * (inking - 1), ink: 0 },
    { age: 0, ink: 1 },
    { age: draw, ink: 1 }
  ])('stands $ink of the way to the ring’s ink at $age days', ({ age, ink }) => {
    expect(LINE.at(age, 0).style).toBe(`--tm-trace-ink: ${percent(ink)}`)
  })
})

describe('the tail of the line', () => {
  it('follows the head by its trail while the head runs', () => {
    const age = draw / 2
    expect(dashed(age).length).toBeCloseTo((LINE.reach(age) - Math.min(BOW, LINE.reach(age - trail))) / WHOLE, 3)
  })

  it.each([
    { age: -lead, offset: 0 },
    { age: -lead + trail, offset: 0 },
    { age: draw, offset: -BOW / WHOLE }
  ])('stands at $offset of the path at $age days', ({ age, offset }) => {
    expect(dashed(age).offset).toBeCloseTo(offset, 3)
  })

  it('leaves exactly the ring standing as the head closes it', () => {
    expect(dashed(draw).length).toBeCloseTo(ROUND / WHOLE, 3)
  })
})

describe('the dashes of the line', () => {
  it.each([
    { gap: 3, measure: 1, name: 'shares of itself' },
    { gap: 3 * WHOLE, measure: WHOLE, name: 'its own length' }
  ])('counts its dashes in $name', ({ gap, measure }) => {
    const age            = draw / 2
    const attributes     = LINE.at(age, 0, measure)
    const [length, rest] = String(attributes['stroke-dasharray']).split(' ').map(Number)
    expect(length).toBeCloseTo((LINE.reach(age) - Math.min(BOW, LINE.reach(age - trail))) * measure / WHOLE, 2)
    expect(rest).toBeCloseTo(gap, 0)
    expect(Number(attributes['stroke-dashoffset'])).toBeCloseTo(-Math.min(BOW, LINE.reach(age - trail)) * measure / WHOLE, 2)
  })
})

describe('the path of the line', () => {
  it.each([
    { center: [100, 50], from: [200, 300], name: 'up and across', near: 110 },
    { center: [100, 50], from: [20, 300], name: 'from the other side', near: 90 },
    { center: [400, 20], from: [10, 90], name: 'long and low', near: 390 }
  ] as const)('reads its bow as long as the path draws it, $name', ({ center, from, near }) => {
    const points = Array.from({ length: 20_001 }, (_, step) => {
      const t = step / 20_000
      return [from[0] + (near - from[0]) * (2 * t - t * t), from[1] + (center[1] - from[1]) * t * t] as const
    })
    const bow = sum(pairs(points, (one, other) => Math.hypot(other[0] - one[0], other[1] - one[1])))
    expect(new Trace(from, center, RADIUS, SPEC).reach(0)).toBeCloseTo(bow, 0)
  })

  it.each([
    { from: [200, 300], near: 110, side: 'right', sweep: 0 },
    { from: [20, 300], near: 90, side: 'left', sweep: 1 }
  ] as const)('enters a ring from the $side at its nearest side, around the circle and closed', ({ from, near, sweep }) => {
    expect(new Trace(from, [100, 50], RADIUS, SPEC).at(0, 0).d)
      .toBe(`M${from[0]} ${from[1]} Q${near} ${from[1]} ${near} 50 A10 10 0 1 ${sweep} ${200 - near} 50 A10 10 0 1 ${sweep} ${near} 50`)
  })

  it.each([
    { leave: 0, opacity: 1 },
    { leave: 0.25, opacity: 0.75 }
  ])('fades to $opacity as the close carries it $leave of the way off', ({ leave, opacity }) => {
    expect(Number(LINE.at(0, leave).opacity)).toBe(opacity)
  })
})
