import { describe, expect, it } from 'vitest'

import { GLOSSARY }                                      from '../../../../docs/.vitepress/lib/glossary/entries.ts'
import { ADDS, ADDS_FIRST, HOLDINGS, JOINS, PUBLISHERS } from '../../../../docs/.vitepress/lib/shared/data/holdings.ts'
import { PAGES }                                         from '../../common/site/pages.ts'

/**
 * Every table the project keeps, in the order the pages explaining the data
 * set them out.
 */
const TABLES = HOLDINGS.flatMap(holding => holding.tables)

describe('the data the project keeps', () => {
  it('sets the gauge’s side out ahead of the satellite’s', () => {
    expect(HOLDINGS.map(holding => holding.side)).toStrictEqual(HOLDINGS.map(holding => holding.side).toSorted())
  })

  it('sets the two kinds the sum adds ahead of the rest, each beside the length it supplies', () => {
    expect(ADDS_FIRST.slice(0, 3).map(holding => ADDS[holding.key])).toStrictEqual(['d', 'h', undefined])
  })

  it.each(HOLDINGS.map(holding => [holding.key, holding.page] as const))('explains %s on %s, a page the site builds', (_, page) => {
    expect(PAGES).toContain(page)
  })
})

describe('the columns the tables join on', () => {
  it.each(JOINS)('finds %s in at least two tables, which it joins', join => {
    const carrying = TABLES.filter(table => table.columns.some(column => column.name === join))
    expect(carrying.length).toBeGreaterThan(1)
  })
})

describe('the services the data is built from', () => {
  it.each(PUBLISHERS.map(publisher => publisher.key))('spells %s as the glossary does', key => {
    expect(GLOSSARY).toHaveProperty([key])
  })
})
