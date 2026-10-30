import { fixed }                from '@tidemark/kit/drawing'
import { describe, expect, it } from 'vitest'

import { SETTLING }      from '../../../lib/shared/front/cycle/schemas.ts'
import { SWEPT, spanOf } from '../../../lib/shared/reel/coverage.ts'
import { played }        from '../../../lib/shared/reel/filmed.ts'
import { REELING }       from '../../../lib/shared/reel/schemas.ts'
import { HALVES }        from '../../../lib/shared/schedule/schedule.ts'
import * as markup       from '../../common/harness/markup.ts'
import { framesOf }      from '../../common/reel/frames.ts'

const MOMENTS = played(REELING.delay)
const FRAMES  = framesOf('coverage')
const FLIGHTS = MOMENTS[0]!.network.flights

/**
 * The elements of the frame first drawn `time` days or more into the lap.
 */
function frameAt(time: number): markup.Held[] {
  return markup.elementsIn(FRAMES[MOMENTS.findIndex(moment => moment.time >= time)]!.marks.join(''))
}

/**
 * The box the half swaths of the `index`th pass are kept inside in `marks`,
 * or nothing where the frame lays none of them.
 */
function keptOf(marks: readonly markup.Held[], index: number): { foot: number, top: number } | undefined {
  const clip = marks.findIndex(({ node }) => markup.attributeOf(node, 'id') === `${SWEPT}-${index}`)
  if (clip < 0) return undefined
  const [y, height] = ['y', 'height'].map(name => Number(markup.attributeOf(marks[clip + 1]!.node, name)))
  return { foot: y! + height!, top: y! }
}

describe('each pass laying its half swaths', () => {
  const { lead, spread } = SETTLING.fan

  it.each([
    { end: 'foot', index: FLIGHTS.findIndex(flight => flight.north), way: 'northbound' },
    { end: 'top', index: FLIGHTS.findIndex(flight => !flight.north), way: 'southbound' }
  ] as const)('lays a $way pass’s from its $end, as it flies onto the coast', ({ end, index }) => {
    const kept = keptOf(frameAt(FLIGHTS[index]!.day - lead + (lead + spread) / 2), index)!
    const span = spanOf(HALVES.get(FLIGHTS[index]!.number)!)
    expect([kept[end], kept.foot - kept.top < span.foot - span.top])
      .toStrictEqual([expect.closeTo(span[end], 0), true])
  })

  it('lays none of a pass’s before it sets off', () => {
    const later = FLIGHTS.findIndex(flight => flight.day > 2)
    expect(keptOf(frameAt(0), later)).toBeUndefined()
  })

  it('counts each pass laid out of every pass the cycle flies', () => {
    const index = MOMENTS.findIndex(moment => moment.time >= FLIGHTS[2]!.day)
    expect(FRAMES[index]!.marks.join('')).toContain(`>3 / ${FLIGHTS.length} passes<`)
  })

  it('lifts every half swath off together as the cycle closes', () => {
    const closing = MOMENTS.at(-1)!
    const opacity = markup.elementsIn(FRAMES.at(-1)!.marks.join(''))
      .map(({ node }) => markup.attributeOf(node, 'opacity'))
    expect([closing.leave > 0.9, opacity.includes(fixed(1 - closing.leave, 3))]).toStrictEqual([true, true])
  })

  it('counts down to no pass laid as the cycle closes', () => {
    expect(FRAMES.at(-1)!.marks.join('')).toContain(`>0 / ${FLIGHTS.length} passes<`)
  })
})
