import { describe, expect, it } from 'vitest'

import { JOINS }        from '../../../lib/shared/holdings.ts'
import { JOINED, ROWS } from '../../../lib/shared/tables/drawings.ts'
import * as markup      from '../../common/markup.ts'
import { TABLES }       from '../../common/tables.ts'

describe('what a row of each table stands for', () => {
  it('draws one row for every table the project keeps, and none besides', () => {
    expect(Object.keys(ROWS).toSorted()).toStrictEqual(TABLES.map(table => table.schema).toSorted())
  })

  it.each(Object.entries(ROWS))('draws %s hidden from a screen reader, in the drawings’ own slots', (_, drawn) => {
    const [root] = markup.elementsIn(drawn)
    expect(markup.attributeOf(root!.node, 'aria-hidden')).toBe('true')
    expect(markup.classesOf(root!.node)).toContain('tr')
  })
})

describe('the mark of each join', () => {
  it('draws one mark for every column the tables join on, and none besides', () => {
    expect(Object.keys(JOINED).toSorted()).toStrictEqual(JOINS.toSorted())
  })
})
