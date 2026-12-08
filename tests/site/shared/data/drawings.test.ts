import { describe, expect, it } from 'vitest'

import { HOLDINGS }       from '../../../../docs/.vitepress/lib/shared/data/holdings.ts'
import { CHAINS }         from '../../../../docs/.vitepress/lib/shared/data/clone.ts'
import { INSIDE, SCENES } from '../../../../docs/.vitepress/lib/shared/data/drawings.ts'

describe('the drawings of a fresh clone', () => {
  it('draws what is inside every kind of data the clone keeps, and nothing besides', () => {
    expect(Object.keys(INSIDE).toSorted()).toStrictEqual(HOLDINGS.map(holding => holding.key).toSorted())
  })

  it('draws the instrument of every side of the comparison, and nothing besides', () => {
    expect(Object.keys(SCENES).toSorted()).toStrictEqual(CHAINS.map(chain => chain.side).toSorted())
  })
})
