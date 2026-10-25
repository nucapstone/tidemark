import { describe, expect, it } from 'vitest'

import { JOINS }   from '../../../lib/shared/data/holdings.ts'
import { JOINED }  from '../../../lib/shared/tables/drawings.ts'
import * as markup from '../../common/harness/markup.ts'

describe('the mark of each join', () => {
  it('draws one mark for every column the tables join on, and none besides', () => {
    expect(Object.keys(JOINED).toSorted()).toStrictEqual(JOINS.toSorted())
  })

  it.each(Object.entries(JOINED))('draws %s hidden from a screen reader', (_, drawn) => {
    const [root] = markup.elementsIn(drawn)
    expect(markup.attributeOf(root!.node, 'aria-hidden')).toBe('true')
  })
})
