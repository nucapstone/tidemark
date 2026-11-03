import { fixed, trail }         from '@tidemark/kit/drawing'
import { describe, expect, it } from 'vitest'

import { PLAYHEADS } from '../../../../lib/shared/front/aloft/playheads.ts'
import { UNROLLING } from '../../../../lib/shared/front/aloft/unrolled.ts'
import { NAMES, NETWORK, lightingAt, swathsAt } from '../../../common/front/cycle.ts'
import * as markup   from '../../../common/harness/markup.ts'

const { water: WATER } = PLAYHEADS
const WIDEST           = NETWORK.widest
/**
 * Moments the widest pass's half swaths stand partway unrolled, wholly
 * unrolled at their full light, and easing out.
 */
const [PARTWAY, WHOLE, EASING] = [WIDEST.day, WIDEST.day + 1.8, WIDEST.day + 1.8 + UNROLLING.fade]

/**
 * Everything the take draws `time` days into the cycle.
 */
const drawn = (time: number): markup.Held[] => markup.elementsIn(swathsAt(WATER, time))

/**
 * The groups among `held` the take gathers the widest pass's marks under, its
 * light's first and its hairline's after.
 */
const passesIn = (held: readonly markup.Held[]): markup.Held[] =>
  held.filter(({ node }) => markup.attributeOf(node, 'data-pass') === String(WIDEST.number))

/**
 * The hairline along the widest pass's outer edges `time` days into the cycle.
 */
const rimAt = (time: number) => {
  const held         = drawn(time)
  const [, hairline] = passesIn(held)
  return markup.partOf(held.filter(({ above }) => above.includes(hairline!.node)), 'tm-cycle-rim')
}

describe('the water lit beneath the land', () => {
  it('lays the land over the light and its rims through a mask named for the drawing’s shore', () => {
    const held          = drawn(PARTWAY)
    const [mask, cover] = ['mask', 'use'].map(tag => held.find(({ node }) => node.tag === tag)!)
    const under         = held.find(({ node }) => markup.attributeOf(node, 'mask'))!
    const read          = [[mask!, 'id'], [cover!, 'href'], [under, 'mask']] as const
    expect(read.map(([part, named]) => markup.attributeOf(part.node, named)))
      .toStrictEqual([`${NAMES.shore}-sea`, `#${NAMES.shore}`, `url(#${NAMES.shore}-sea)`])
    const inside        = held.filter(({ above }) => above.includes(under.node))
    expect(['tm-cycle-light', 'tm-cycle-rim'].map(named => markup.partsOf(inside, named).length > 0))
      .toStrictEqual([true, true])
  })

  it('draws nothing on the opening lap, not even the mask', () => {
    expect(swathsAt(WATER, PARTWAY, 0)).toBe('')
  })
})

describe('the hairline along each outer edge', () => {
  it('runs along each half swath’s outer edge over the stretch laid', () => {
    const { from, ground, to } = WATER.laid(WIDEST, lightingAt(PARTWAY, WATER))!
    expect(markup.attributeOf(rimAt(PARTWAY), 'd'))
      .toBe(ground.rims(from, to).map(rim => trail(rim)).join(' '))
  })

  it('rises behind the front as the light does, and stands in the paint once the front has crossed', () => {
    expect([PARTWAY, WHOLE].map(time => markup.attributeOf(rimAt(time), 'stroke')))
      .toStrictEqual([`url(#${NAMES.shore}-front-${WIDEST.number})`, 'currentColor'])
  })

  it('eases out ahead of the light, at the square of its share', () => {
    const { share } = WATER.laid(WIDEST, lightingAt(EASING, WATER))!
    expect(passesIn(drawn(EASING)).map(({ node }) => markup.attributeOf(node, 'opacity')))
      .toStrictEqual([fixed(share, 3), fixed(share ** 2, 3)])
  })
})
