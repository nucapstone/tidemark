import { describe, expect, it } from 'vitest'

import { Aloft }   from '../../../../../docs/.vitepress/lib/shared/front/aloft/aloft.ts'
import { Cycle }   from '../../../../../docs/.vitepress/lib/shared/front/cycle/cycle.ts'
import { NETWORK } from '../../../common/front/cycle.ts'
import * as markup from '../../../common/harness/markup.ts'

describe('the craft on the ruler', () => {
  const cycle = new Cycle(NETWORK, NETWORK.widest.day)

  it('flies under the way the pass flying flies', () => {
    const [held] = markup.elementsIn(new Aloft().head(100, cycle, 46))
    expect(markup.attributeOf(held!.node, 'class')).toBe(`tm-cycle-${cycle.flying.way}`)
  })
})
