// @vitest-environment happy-dom
import { type DOMWrapper, type VueWrapper, mount } from '@vue/test-utils'
import { describe, expect }                        from 'vitest'

import { HOLDINGS, JOINS, TOLD, type Kept } from '../../../../lib/shared/holdings.ts'
import { ROWS }                             from '../../../../lib/shared/tables/drawings.ts'
import { joins }                            from '../../../../lib/shared/tables/tables.ts'
import { DataKey }                          from '../../../../theme/components/tables/keyed.ts'
import { pointing, test }                   from '../../../common/mounting.ts'
import { TABLES }                           from '../../../common/tables.ts'

/**
 * What a cell of the index reads out, the join it marks or nothing.
 */
const markOf = (cell: DOMWrapper<Element>): string | null => cell.element.querySelector('[role="img"]')?.getAttribute('aria-label') ?? null

/**
 * What each cell of the row for `table` reads out, the join it carries or
 * nothing.
 */
const marksOf = (table: Kept): (string | null)[] => JOINS.map(join => joins(table, join) ? `joins on ${join}` : null)

/**
 * Where each of the `count` rows set right after `element` leads.
 */
function rowsAfter(element: Element, count: number): string[] {
  const rows: string[] = []
  let next = element.nextElementSibling
  while (rows.length < count && next) {
    rows.push(next.getAttribute('href')!)
    next = next.nextElementSibling
  }
  return rows
}

/**
 * The key and its index on the page itself, where a press anywhere reaches the
 * window.
 */
const placed = (): VueWrapper => mount(DataKey, { attachTo: document.body })

describe('the key of the columns the tables join on', () => {
  test('sets a tile out for every join, naming it and what it holds where the tables join on it', () => {
    const key = placed()
    expect(key.findAll('.tm-key-tile').map(tile => [tile.attributes('data-entry'), tile.get('.tm-key-head').text(), tile.get('.tm-key-told').text()]))
      .toStrictEqual(JOINS.map(join => [join, join, TOLD.get(join)]))
  })

  test('heads the index with its two columns and the mark of each join', () => {
    const key = placed()
    expect(key.findAll('.tm-keyed-head').map(head => head.text())).toStrictEqual(['Table', 'One row is'])
    expect(key.findAll('.tm-keyed-head-mark').map(mark => mark.attributes('data-entry'))).toStrictEqual([...JOINS])
  })
})

describe('the index of every table', () => {
  test('sets each table out as a row leading to its section, named as its section is headed', () => {
    const key = placed()
    expect(key.findAll('.tm-keyed-row').map(row => [row.attributes('href'), row.get('.tm-keyed-title').text()]))
      .toStrictEqual(TABLES.map(table => [`#${table.anchor}`, table.heading.replaceAll('`', '')]))
  })

  test('counts each table’s columns and says what one of its rows is', () => {
    const key = placed()
    expect(key.findAll('.tm-keyed-row').map(row => [row.get('.tm-keyed-count').text(), row.get('.tm-keyed-row-is').text()]))
      .toStrictEqual(TABLES.map(table => [`${table.columns.length} columns`, table.row]))
  })

  test('gathers every table of a kind keeping several under that kind’s heading, counted', () => {
    const several = HOLDINGS.filter(holding => holding.tables.length > 1)
    expect(placed().findAll('.tm-keyed-group').map(group => group.text()))
      .toStrictEqual(several.map(holding => `${holding.heading}${holding.tables.length} tables`))
  })

  test('sets each kind’s heading directly above the tables it gathers', () => {
    const several = HOLDINGS.filter(holding => holding.tables.length > 1)
    expect(placed().findAll('.tm-keyed-group').map((group, at) => rowsAfter(group.element, several[at]!.tables.length)))
      .toStrictEqual(several.map(holding => holding.tables.map(table => `#${table.anchor}`)))
  })

  test('draws what one row of each table stands for beside its name', () => {
    const drawn = placed().findAll('.tm-keyed-row .tm-keyed-thumb').map(thumb => thumb.element.innerHTML)
    const fresh = TABLES.map(table => Object.assign(document.createElement('span'), { innerHTML: ROWS[table.schema]! }).innerHTML)
    expect(drawn).toStrictEqual(fresh)
  })

  test('marks each join a table carries, read out as the join it is, and leaves the rest blank', () => {
    const key = placed()
    expect(key.findAll('.tm-keyed-row').map(row => row.findAll('.tm-keyed-cell').map(markOf))).toStrictEqual(TABLES.map(marksOf))
  })

  test('breaks a file’s name only after a period or an underscore', () => {
    const named = placed().findAll('.tm-keyed-title code').map(code => code.html())
    expect(named).toContain('<code>ground_<wbr>tracks.<wbr>parquet</code>')
  })
})

describe('reaching a column', () => {
  test.each(JOINS)('lights %s down the index and dims every table not carrying it', async join => {
    const key = placed()
    await pointing(`.tm-key-tile[data-entry="${join}"]`)
    expect(key.findAll('.tm-keyed-row').map(row => row.classes('tm-keyed-dim')))
      .toStrictEqual(TABLES.map(table => !joins(table, join)))
    expect(key.findAll('.tm-keyed-cell-lit')).toHaveLength(TABLES.length + 1)
  })

  test('lights a column from the index’s own head as from its tile', async () => {
    const key = placed()
    await pointing(`.tm-keyed-head-mark[data-entry="${JOINS[1]}"]`)
    expect(key.get(`.tm-key-tile[data-entry="${JOINS[1]}"]`).classes()).toContain('tm-key-lit')
  })

  test('dims nothing until a reader reaches a column', () => {
    expect(placed().findAll('.tm-keyed-dim')).toStrictEqual([])
  })
})
