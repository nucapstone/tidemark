import { describe, expect, it } from 'vitest'

import { CRAFT }     from '../../../../lib/shared/front/aloft/aloft.ts'
import { PLAYHEADS } from '../../../../lib/shared/front/aloft/playheads.ts'
import { Cycle }     from '../../../../lib/shared/front/cycle/cycle.ts'
import { Ruler }     from '../../../../lib/shared/front/cycle/ruler.ts'
import * as schemas  from '../../../../lib/shared/front/cycle/schemas.ts'
import { NETWORK }   from '../../../common/front/cycle.ts'
import * as markup   from '../../../common/harness/markup.ts'

const WIDEST        = NETWORK.widest
const { hatch: LIT } = PLAYHEADS

describe('the craft on the ruler', () => {
  const ruler  = new Ruler(NETWORK, 640, schemas.headed(LIT).ruler)
  const cycle  = new Cycle(NETWORK, WIDEST.day)

  it('stands at the cycle’s day in the middle of its lane', () => {
    expect(LIT.stands(ruler, cycle)).toStrictEqual([ruler.x(cycle.time), CRAFT.lane / 2])
  })

  it('flies under the way the pass flying flies', () => {
    const [held] = markup.elementsIn(LIT.head(100, cycle, 46))
    expect(markup.attributeOf(held!.node, 'class')).toBe(`tm-cycle-${cycle.flying.way}`)
  })
})

describe('the marks a take gathers', () => {
  it('gathers marks under the take’s paint, and draws nothing where it lays none', () => {
    const [paint] = markup.elementsIn(LIT.painted(['<g/>']))
    expect([markup.attributeOf(paint!.node, 'class'), LIT.painted([])]).toStrictEqual(['tm-cycle-hatch', ''])
  })

  it('gathers a pass’s marks under the way it flies and its number, at its share of their light', () => {
    const [pass] = markup.elementsIn(LIT.passed(WIDEST, 0.25, []))
    expect(['class', 'data-pass', 'opacity'].map(named => markup.attributeOf(pass!.node, named)))
      .toStrictEqual([`tm-cycle-${WIDEST.way}`, String(WIDEST.number), '0.25'])
  })
})
