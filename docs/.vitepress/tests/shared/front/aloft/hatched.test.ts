import { type Point, distance } from '@tidemark/kit/drawing'
import { describe, expect, it } from 'vitest'

import { Ground }                  from '../../../../lib/shared/front/aloft/ground.ts'
import { HATCHING, Hatched }       from '../../../../lib/shared/front/aloft/hatched.ts'
import { Cycle }                   from '../../../../lib/shared/front/cycle/cycle.ts'
import * as schemas                from '../../../../lib/shared/front/cycle/schemas.ts'
import { LAYOUT, NETWORK, passOf } from '../../../common/front/cycle.ts'
import * as markup                 from '../../../common/harness/markup.ts'

const HATCHED = new Hatched()
const SPEC    = schemas.headed(HATCHED)
const WIDEST  = NETWORK.widest
const GROUND  = Ground.of(WIDEST, NETWORK.plate)

/**
 * Every element the hatching lays on the plate for the widest pass at `time`
 * days into the cycle.
 */
const hatched = (time: number): markup.Held[] => passOf(HATCHED.swaths({
  cycle   : new Cycle(NETWORK, time, 1, SPEC),
  layout  : LAYOUT,
  network : NETWORK,
  spec    : SPEC
}), WIDEST)

/**
 * Each tick of the hatching as the two points it runs between.
 */
const ticks = (held: readonly markup.Held[]): [Point, Point][] =>
  markup.attributeOf(markup.partOf(held, 'tm-cycle-hatching'), 'd')!.split('M').filter(Boolean)
    .map(tick => markup.numbersOf(tick)).map(([x1, y1, x2, y2]): [Point, Point] => [[x1!, y1!], [x2!, y2!]])

describe('the hatching along each half swath’s edges', () => {
  const held = hatched(WIDEST.day)

  it('ticks the inside of all four edges on every whole step along the track inside the plate', () => {
    const [enter, leave] = GROUND.shown(LAYOUT.shown)
    expect(ticks(held)).toHaveLength(2 * GROUND.rows(enter, leave, HATCHING.gap).length)
  })

  it('reaches each tick its share of the way across the half swath, leaving the middle open', () => {
    const shares = ticks(held).map(([from, to]) => distance(from, to) / GROUND.width)
    expect(shares.every(share => Math.abs(share - HATCHING.reach) < 0.01)).toBe(true)
  })

  it('draws the four edges whole and the dashed track in the gap between', () => {
    const rims = markup.attributeOf(markup.partOf(held, 'tm-cycle-rim'), 'd')!.split('M').filter(Boolean)
    const parts = ['tm-cycle-rim', 'tr-track'].map(part => markup.partsOf(held, part).length)
    expect([...parts, rims.length])
      .toStrictEqual([1, 1, 4])
  })

  it('draws nothing of a pass in the quiet stretch before its lines set off', () => {
    expect(hatched(WIDEST.day - 2)).toStrictEqual([])
  })

  it('leaves the fan to tie each pass to its pin, drawing nothing over the widget of its own', () => {
    expect(HATCHED.tied).toBeUndefined()
  })
})
