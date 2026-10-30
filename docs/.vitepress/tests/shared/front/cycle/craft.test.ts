import { describe, expect, it } from 'vitest'

import { BEAM }      from '../../../../lib/shared/drawing/schemas.ts'
import { satellite } from '../../../../lib/shared/front/cycle/craft.ts'
import * as markup   from '../../../common/harness/markup.ts'

describe('the craft the ruler flies', () => {
  it('draws the scenes’ craft at its scale about the point it stands at', () => {
    const held = markup.elementsIn(satellite([120, -20], 0.5))
    expect([markup.attributeOf(held[0]!.node, 'transform'), markup.partsOf(held, 'tr-craft').length])
      .toStrictEqual(['translate(120 -20) scale(0.5)', 1])
  })

  it('draws no swath where it is given no beam', () => {
    expect(satellite([0, 0], 0.5)).not.toMatch(/tm-cycle-(wash|edge)|tr-footprint/u)
  })

  it('opens its two half swaths onto the level beneath it, either side of the gap at nadir', () => {
    const held   = markup.elementsIn(satellite([0, 0], 0.5, { down: 60, spec: BEAM }))
    const prints = markup.partsOf(held, 'tr-footprint')
      .map(part => markup.numbersOf(markup.attributeOf(part, 'd')))
    expect([markup.partsOf(held, 'tm-cycle-wash').length, markup.partsOf(held, 'tm-cycle-edge').length])
      .toStrictEqual([2, 2])
    expect(prints.map(print => [print[0]! < 0, new Set(print.filter((_, index) => index % 2 === 1))]))
      .toStrictEqual([[true, new Set([120])], [false, new Set([120])]])
  })
})
