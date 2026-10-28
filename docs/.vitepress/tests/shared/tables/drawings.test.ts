import { describe, expect, it } from 'vitest'

import { JOINS, TABLES } from '../../../lib/shared/data/holdings.ts'
import { JOINED, ROWS }  from '../../../lib/shared/tables/drawings.ts'
import * as markup       from '../../common/harness/markup.ts'

describe('the mark of each join', () => {
  it('draws one mark for every column the tables join on, and none besides', () => {
    expect(Object.keys(JOINED).toSorted()).toStrictEqual(JOINS.toSorted())
  })

  it.each(Object.entries(JOINED))('draws %s hidden from a screen reader', (_, drawn) => {
    const [root] = markup.elementsIn(drawn)
    expect(markup.attributeOf(root!.node, 'aria-hidden')).toBe('true')
  })
})

describe('the drawing of one row of each table', () => {
  it('draws one row for every schema a table is checked against, and none besides', () => {
    expect(Object.keys(ROWS).toSorted()).toStrictEqual([...new Set(TABLES.map(table => table.schema))].toSorted())
  })

  it.each(Object.entries(ROWS))('draws a row of %s hidden from a screen reader', (_, drawn) => {
    const [root] = markup.elementsIn(drawn)
    expect(markup.attributeOf(root!.node, 'aria-hidden')).toBe('true')
  })
})
