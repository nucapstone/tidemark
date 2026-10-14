import { describe, expect, it } from 'vitest'

import { GLOSSARY }                    from '../../lib/glossary/entries.ts'
import { markdownRules }               from '../../lib/markdown/rules.ts'
import { HOLDINGS, JOINS, PUBLISHERS } from '../../lib/shared/holdings.ts'
import { joins }                       from '../../lib/shared/tables/tables.ts'
import { PAGES, markdownOf }           from '../common/pages.ts'
import { renderer }                    from '../common/renderer.ts'
import { TABLES }                      from '../common/tables.ts'

/**
 * The page every table's section sits on, relative to the pages folder.
 */
const TABLES_PAGE = 'reference/tables.md'

/**
 * The id the site gives each heading of the data tables page, under the
 * heading's words as the page renders them, its code marks left out.
 */
const IDS = new Map([...(await renderer(markdownRules)).render(markdownOf(TABLES_PAGE), { relativePath: TABLES_PAGE })
  .matchAll(/<h[23] id="(?<id>[^"]+)"[^>]*>(?<words>.*?) <a class="header-anchor"/gu)]
  .map(({ groups }) => [groups!.words!.replaceAll(/<\/?code>/gu, ''), groups!.id]))

describe('the data the project keeps', () => {
  it('sets the gauge’s side out ahead of the satellite’s', () => {
    expect(HOLDINGS.map(holding => holding.side)).toStrictEqual(HOLDINGS.map(holding => holding.side).toSorted())
  })

  it.each(HOLDINGS.map(holding => [holding.key, holding.page] as const))('explains %s on %s, a page the site builds', (_, page) => {
    expect(PAGES).toContain(page)
  })

  it.each(TABLES.map(table => [table.heading, table.anchor] as const))(
    'links the section headed %s by the id the site gives it, #%s',
    (heading, anchor) => {
      expect(IDS.get(heading.replaceAll('`', ''))).toBe(anchor)
    })
})

describe('the columns the tables join on', () => {
  it.each(JOINS)('finds %s in at least two tables, which it joins', join => {
    const carrying = TABLES.filter(table => joins(table, join))
    expect(carrying.length).toBeGreaterThan(1)
  })
})

describe('the services the data is built from', () => {
  it.each(PUBLISHERS.map(publisher => publisher.key))('spells %s as the glossary does', key => {
    expect(GLOSSARY).toHaveProperty([key])
  })
})
