import { fmt }                  from '@tidemark/kit/drawing'
import { describe, expect, it } from 'vitest'

import { SETTLES }               from '../../../../lib/shared/front/aloft/aloft.ts'
import { FEATHERING, Feathered } from '../../../../lib/shared/front/aloft/feathered.ts'
import { Ground }                from '../../../../lib/shared/front/aloft/ground.ts'
import { PLAYHEADS }             from '../../../../lib/shared/front/aloft/playheads.ts'
import * as schemas              from '../../../../lib/shared/front/cycle/schemas.ts'
import { NAMES, NETWORK, QUIET, lightingAt, swathsAt } from '../../../common/front/cycle.ts'
import * as markup               from '../../../common/harness/markup.ts'

const { feathered: FEATHERED } = PLAYHEADS
const { hold, recede, rise }   = FEATHERING
const WIDEST                   = NETWORK.widest
/**
 * A pass the next flies a day after, so its light recedes over the take's
 * own span.
 */
const PASS                     = NETWORK.flights[2]!

/**
 * How far that pass's light stands lit `after` days past its day.
 */
const glowing = (after: number): number => FEATHERED.glow(PASS, lightingAt(PASS.day + after, FEATHERED))

/**
 * Each stop of the gradient lighting the widest pass's swath at its day, as
 * its offset and its opacity.
 */
const stops = (): number[][] => {
  const held     = markup.elementsIn(swathsAt(FEATHERED, WIDEST.day))
  const gradient = markup.carrying(held, 'id', `${NAMES.shore}-${WIDEST.number}`)
  return held.filter(({ above }) => above.includes(gradient.node))
    .map(({ node }) => ['offset', 'stop-opacity'].map(named => markup.attributeOf(node, named)))
    .map(read => read.map(value => markup.numbersOf(value)[0]!))
}

describe('how a pass’s light brightens and recedes', () => {
  it.each([
    ['stands dark before its light rises', -rise - 0.01, 0],
    ['brightens fully as the craft reaches the pass’s pin', 0, 1],
    ['holds as the pass’s rings land', hold, 1],
    ['recedes once they have', hold + recede / 2, 0.5]
  ])('%s', (_, after, lit) => {
    expect(glowing(after)).toBeCloseTo(lit, 9)
  })

  it('draws no light once a pass’s glow reaches the take’s least', () => {
    const time = PASS.day + hold + recede * 0.8
    const glow = FEATHERED.glow(PASS, lightingAt(time, FEATHERED))
    const dim  = new Feathered({ ...FEATHERING, least: glow + 0.01 })
    expect([glow > 0, swathsAt(dim, time).includes(`data-pass="${PASS.number}"`)])
      .toStrictEqual([true, false])
  })

  it('lingers through the longest stretch where no pass flies, receding until the next pass rises', () => {
    const before = NETWORK.flights.findLast(flight => flight.day < QUIET)!
    const lit    = FEATHERED.glow(before, lightingAt(QUIET, FEATHERED))
    expect([lit > 0, lit < 1, glowing(hold + recede)]).toStrictEqual([true, true, 0])
  })

  it('settles each ring in gently as the light stands over it, drifting in less and wavering none', () => {
    const { rings } = schemas.headed(FEATHERED)
    expect([rings.drift < schemas.SETTLING.rings.drift, rings.waver, rings.stagger, rings.leave])
      .toStrictEqual([true, 0, SETTLES.rings.stagger, schemas.SETTLING.rings.leave])
  })
})

describe('the light across a half swath', () => {
  it.each([
    ['nothing at the inner edge', 0, 0],
    ['nothing at the outer edge', 1, 0]
  ])('stands at %s', (_, across, lit) => {
    expect(FEATHERED.lit(across)).toBe(lit)
  })

  it('stands fullest just past the inner edge, falling off toward the outer edge', () => {
    const lit = [FEATHERING.inner, 0.4, 0.7].map(across => FEATHERED.lit(across))
    expect(lit).toStrictEqual(lit.toSorted((one, other) => other - one))
  })

  it('stops the gradient dark at both outer edges and at both inner edges, across the gap at nadir', () => {
    const dark = stops().filter(([, opacity]) => opacity === 0).map(([offset]) => offset!)
    expect([dark.length, dark[0], dark[1]! < 50, dark[2]! > 50, dark[3]])
      .toStrictEqual([4, 0, true, true, 100])
  })

  it('runs the gradient across the track at the pass’s middle, from one outer edge to the other',
    () => {
      const ground         = Ground.of(WIDEST, NETWORK.plate)
      const [enter, leave] = ground.shown(lightingAt(WIDEST.day, FEATHERED).layout.shown)
      const [[, left], [, right]] = ground.across((enter + leave) / 2)
      const held           = markup.elementsIn(swathsAt(FEATHERED, WIDEST.day))
      const gradient       = markup.carrying(held, 'id', `${NAMES.shore}-${WIDEST.number}`)
      expect(['x1', 'y1', 'x2', 'y2'].map(named => markup.attributeOf(gradient.node, named)))
        .toStrictEqual([...left, ...right].map(at => fmt(at)))
    })
})

describe('the edges of the light', () => {
  it('fades the light toward every edge of the part of the plate shown, through a mask named for the shore',
    () => {
      const held  = markup.elementsIn(swathsAt(FEATHERED, WIDEST.day))
      const glow  = markup.partOf(held, 'tm-cycle-glow')
      const fills = held.filter(({ above }) => above.some(node => node.tag === 'mask'))
        .map(({ node }) => markup.attributeOf(node, 'fill'))
      expect([markup.attributeOf(glow, 'mask'), fills]).toStrictEqual([
        `url(#${NAMES.shore}-feather)`,
        [`url(#${NAMES.shore}-feather-down)`, `url(#${NAMES.shore}-feather-across)`]
      ])
    })

  it('draws nothing on the opening lap, not even the mask', () => {
    expect(swathsAt(FEATHERED, WIDEST.day, 0)).toBe('')
  })
})
