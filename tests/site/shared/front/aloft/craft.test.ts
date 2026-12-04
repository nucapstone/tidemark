import { describe, expect, it } from 'vitest'

import { BEAM }      from '../../../../../docs/.vitepress/lib/shared/drawing/schemas.ts'
import { satellite } from '../../../../../docs/.vitepress/lib/shared/front/aloft/craft.ts'
import * as markup   from '../../../common/harness/markup.ts'

/**
 * The scenes' beam opening onto a level 60 pixels beneath the craft.
 */
const BEAMED = { down: 60, spec: BEAM }

describe('the craft the ruler flies', () => {
  it('draws the scenes’ craft at its scale about the point it stands at', () => {
    const held = markup.elementsIn(satellite([120, -20], 0.5, BEAMED))
    expect([markup.attributeOf(held[0]!.node, 'transform'), markup.partsOf(held, 'tr-craft').length])
      .toStrictEqual(['translate(120 -20) scale(0.5)', 1])
  })

  it('opens its two half swaths onto the level beneath it, either side of the gap at nadir', () => {
    const held   = markup.elementsIn(satellite([0, 0], 0.5, BEAMED))
    const prints = markup.partsOf(held, 'tr-footprint')
      .map(part => markup.numbersOf(markup.attributeOf(part, 'd')))
    expect([markup.partsOf(held, 'tr-cycle-wash').length, markup.partsOf(held, 'tr-cycle-edge').length])
      .toStrictEqual([2, 2])
    expect(prints.map(print => [print[0]! < 0, new Set(print.filter((_, index) => index % 2 === 1))]))
      .toStrictEqual([[true, new Set([120])], [false, new Set([120])]])
  })
})
