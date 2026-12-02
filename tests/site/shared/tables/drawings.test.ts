import { describe, expect, it } from 'vitest'

import { JOINS, TABLES } from '../../../../docs/.vitepress/lib/shared/data/holdings.ts'
import { JOINED, ROWS }  from '../../../../docs/.vitepress/lib/shared/tables/drawings.ts'
import * as markup       from '../../common/harness/markup.ts'

describe('the mark of each join', () => {
  it('draws one mark for every column the tables join on, and none besides', () => {
    expect(Object.keys(JOINED).toSorted()).toStrictEqual(JOINS.toSorted())
  })

  it.each(Object.entries(JOINED))('draws %s hidden from a screen reader', (_, drawn) => {
    const [root] = markup.elementsIn(drawn)
    expect(markup.attributeOf(root!.node, 'aria-hidden')).toBe('true')
  })

  it('sets the craft of a cycle at the middle of the loop drawn around it', () => {
    const held          = markup.elementsIn(JOINED.cycle_number!)
    const [craft]       = markup.partsOf(held, 'tr-joined-craft')
    const [loop]        = markup.partsOf(held, 'tr-joined-loop')
    const [x, y, w, h]  = markup.placed(craft!, 'x', 'y', 'width', 'height')
    const numbers       = markup.numbersOf(markup.attributeOf(loop!, 'd'))
    const [radius]      = numbers.slice(2)
    const ends          = [numbers.slice(0, 2), numbers.slice(-2)] as [number, number][]
    const middle        = [x! + w! / 2, y! + h! / 2] as const
    expect(ends.map(([ex, ey]) => Math.hypot(ex - middle[0], ey - middle[1])))
      .toStrictEqual([expect.closeTo(radius!, 2), expect.closeTo(radius!, 2)])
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
