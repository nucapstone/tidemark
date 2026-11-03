import { describe, expect, it } from 'vitest'

import { SETTLES }              from '../../../../lib/shared/front/aloft/aloft.ts'
import { PLAYHEADS, playheads } from '../../../../lib/shared/front/aloft/playheads.ts'
import { Cycle }                from '../../../../lib/shared/front/cycle/cycle.ts'
import * as schemas             from '../../../../lib/shared/front/cycle/schemas.ts'
import { NETWORK }              from '../../../common/front/cycle.ts'
import * as markup              from '../../../common/harness/markup.ts'

const WIDEST                 = NETWORK.widest
const { unrolled: UNROLLED } = PLAYHEADS
const { flights, length }    = NETWORK
const [FIRST, SECOND, THIRD] = flights as [typeof WIDEST, typeof WIDEST, typeof WIDEST]
/**
 * When a take's light begins to ease out, after its pass flies, how long it
 * eases out over at the least, and when the light of the pass after rises,
 * before that pass flies, each in days.
 */
const TIMED = { begins: 0.5, fade: 1.6, rises: 1 }

describe('the craft on the ruler', () => {
  const cycle = new Cycle(NETWORK, WIDEST.day)

  it('flies under the way the pass flying flies', () => {
    const [held] = markup.elementsIn(UNROLLED.head(100, cycle, 46))
    expect(markup.attributeOf(held!.node, 'class')).toBe(`tm-cycle-${cycle.flying.way}`)
  })
})

describe('the marks a take gathers', () => {
  it('gathers marks under the swaths’ paint, and draws nothing where it lays none', () => {
    const [paint] = markup.elementsIn(UNROLLED.painted(['<g/>']))
    expect([markup.attributeOf(paint!.node, 'class'), UNROLLED.painted([])])
      .toStrictEqual(['tm-cycle-swath', ''])
  })

  it.each([
    ['at its full light, with no opacity of its own', 1, undefined],
    ['at a share of its light', 0.25, '0.25']
  ])('gathers a pass’s marks under its way and its number %s', (_, share, opacity) => {
    const [pass] = markup.elementsIn(UNROLLED.passed(WIDEST, share, []))
    expect(['class', 'data-pass', 'opacity'].map(named => markup.attributeOf(pass!.node, named)))
      .toStrictEqual([`tm-cycle-${WIDEST.way}`, String(WIDEST.number), opacity])
  })
})

describe('the takes as each medium draws them', () => {
  it.each([
    ['stands at its full at its full', 1, 0.3, 1],
    ['runs on evenly above the least', 0.65, 0.3, 0.5],
    ['reaches none at the least', 0.3, 0.3, 0],
    ['stands at none under the least', 0.1, 0.3, 0],
    ['stands as its easing gives it with no least', 0.4, 0, 0.4]
  ])('a pass’s light %s', (_, share, least, faded) => {
    expect(UNROLLED.faded(share, least)).toBeCloseTo(faded, 9)
  })

  it('builds every take with the least of its light it reaches none at', () => {
    const takes = playheads({ least: 0.3 })
    expect([takes.feathered.feathering.least, takes.unrolled.unrolling.least, takes.water.unrolling.least])
      .toStrictEqual([0.3, 0.3, 0.3])
  })
})

describe('the rings beneath a take', () => {
  it('staggers the cycle’s close over the cycle’s own ring settings, which the bar leaves whole', () => {
    const { rings } = schemas.headed(UNROLLED)
    expect([rings.stagger, schemas.SETTLING.rings.stagger, rings.leave])
      .toStrictEqual([SETTLES.rings.stagger, 0, schemas.SETTLING.rings.leave])
  })
})

describe('the timing every take shares', () => {
  it('counts the days to the pass after, reading the cycle as a loop', () => {
    const last  = flights.at(-1)!
    const apart = [SECOND.day - FIRST.day, length - last.day + FIRST.day]
    expect([UNROLLED.apart(NETWORK, FIRST), UNROLLED.apart(NETWORK, last)])
      .toStrictEqual(apart.map(days => expect.closeTo(days, 9)))
  })

  it.each([
    ['eases out over its fade where the pass after rises sooner', FIRST, TIMED.fade],
    ['lingers until half a fade after the pass after rises, through a stretch where none flies', SECOND,
      THIRD.day - SECOND.day - TIMED.rises - TIMED.begins + TIMED.fade / 2]
  ])('%s', (_, flight, span) => {
    expect(UNROLLED.easing(NETWORK, flight, TIMED)).toBeCloseTo(span, 9)
  })

  it('reads a pass early in the lap after as one still to fly, where the cycle reads it as long flown',
    () => {
      const late = length - 0.4
      expect(UNROLLED.flown(new Cycle(NETWORK, late), FIRST, 3)).toBeCloseTo(late - length - FIRST.day, 9)
      expect(new Cycle(NETWORK, late).flown(FIRST, 3)).toBeGreaterThan(3)
    })

  it('reads a pass within the lap as the cycle does', () => {
    expect(UNROLLED.flown(new Cycle(NETWORK, WIDEST.day + 1), WIDEST, 3)).toBe(1)
  })
})
