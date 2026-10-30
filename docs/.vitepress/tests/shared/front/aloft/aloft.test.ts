import { describe, expect, it } from 'vitest'

import { PLAYHEADS } from '../../../../lib/shared/front/aloft/playheads.ts'
import { Cycle }     from '../../../../lib/shared/front/cycle/cycle.ts'
import { NETWORK }   from '../../../common/front/cycle.ts'
import * as markup   from '../../../common/harness/markup.ts'

const WIDEST          = NETWORK.widest
const { swept: GRID } = PLAYHEADS

describe('the craft on the ruler', () => {
  const cycle = new Cycle(NETWORK, WIDEST.day)

  it('flies under the way the pass flying flies', () => {
    const [held] = markup.elementsIn(GRID.head(100, cycle, 46))
    expect(markup.attributeOf(held!.node, 'class')).toBe(`tm-cycle-${cycle.flying.way}`)
  })
})

describe('the marks a take gathers', () => {
  it('gathers marks under the take’s paint', () => {
    const [paint] = markup.elementsIn(GRID.painted(['<g/>']))
    expect(markup.attributeOf(paint!.node, 'class')).toBe('tm-cycle-grid')
  })

  it('gathers a pass’s marks under the way it flies and its number', () => {
    const [pass] = markup.elementsIn(GRID.passed(WIDEST, []))
    expect(['class', 'data-pass'].map(named => markup.attributeOf(pass!.node, named)))
      .toStrictEqual([`tm-cycle-${WIDEST.way}`, String(WIDEST.number)])
  })
})
