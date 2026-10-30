import { describe, expect, it } from 'vitest'

import { RISING }          from '../../../../lib/shared/front/aloft/lit.ts'
import { PLAYHEADS }       from '../../../../lib/shared/front/aloft/playheads.ts'
import { Cycle }           from '../../../../lib/shared/front/cycle/cycle.ts'
import * as schemas        from '../../../../lib/shared/front/cycle/schemas.ts'
import { LAYOUT, NETWORK } from '../../../common/front/cycle.ts'
import * as markup         from '../../../common/harness/markup.ts'

const { fan }        = schemas.SETTLING
const { fade, rise } = RISING
const WIDEST         = NETWORK.widest
const { hatch: LIT } = PLAYHEADS
/**
 * The pass before the widest, which gives way to it as its lines set off.
 */
const BEFORE         = NETWORK.flights[NETWORK.flights.indexOf(WIDEST) - 1]!

/**
 * How lit `flight`'s half swaths stand `off` days after the widest pass flies
 * on lap `lap`, rounded past the drift of adding a day and taking it away.
 */
const at = (off: number, lap = 1, flight = WIDEST): number =>
  Number(LIT.lit(new Cycle(NETWORK, WIDEST.day + off, lap), flight, schemas.SETTLING).toFixed(6))

/**
 * Every pass's group the take lights at `time` days into the cycle, each
 * holding its dashed track and one mark of the take's own.
 */
const lighted = (time: number): markup.Held[] => markup.elementsIn(LIT.lighted({
  cycle   : new Cycle(NETWORK, time),
  layout  : LAYOUT,
  network : NETWORK,
  spec    : schemas.SETTLING
}, () => ['<path class="drawn"/>']).join(''))

describe('how a pass’s half swaths stand lit', () => {
  it.each([
    ['as its lines set off', -fan.lead, 0],
    ['halfway through rising', rise / 2 - fan.lead, 0.5],
    ['while its rings land', fan.spread / 2, 1],
    ['halfway through fading once its last ring lands', fan.spread + fade / 2, 0.5],
    ['unlit once fading takes it below its least', fan.spread + fade * 0.9, 0],
    ['once faded', fan.spread + fade, 0]
  ])('stands %s at its share', (_, off, share) => {
    expect(at(off)).toBe(share)
  })

  it('gives way to the next pass over the same rise as that pass’s lines set off', () => {
    expect(at(rise / 2 - fan.lead, 1, BEFORE)).toBe(0.5)
  })

  it('gives way across the lap’s end, the cycle’s last pass to the next lap’s first', () => {
    const [first, last] = [NETWORK.flights[0]!, NETWORK.flights.at(-1)!]
    const time          = NETWORK.length + first.day - fan.lead + rise / 2
    const cycle         = new Cycle(NETWORK, time % NETWORK.length, 2)
    expect(Number(LIT.lit(cycle, last, schemas.SETTLING).toFixed(6))).toBe(0.5)
  })

  it('stands unlit on the opening lap, whose rings the page drew settled', () => {
    expect(at(0, 0)).toBe(0)
  })
})

describe('each pass a take lights', () => {
  it('lays the pass’s dashed track beneath the marks the take draws over it', () => {
    const [group, ...inside] = lighted(WIDEST.day)
    const children           = inside.filter(({ above }) => above.at(-1) === group!.node)
    expect(children.map(({ node }) => markup.attributeOf(node, 'class'))).toStrictEqual(['tr-track', 'drawn'])
  })

  it('lights only the pass flying at the pass’s day', () => {
    expect(lighted(WIDEST.day).filter(({ above }) => above.length === 0)
      .map(({ node }) => markup.attributeOf(node, 'data-pass'))).toStrictEqual([String(WIDEST.number)])
  })
})
