import { describe, expect, it } from 'vitest'

import { markdownRules }     from '../../../../docs/.vitepress/lib/markdown/rules.ts'
import { PAGES, markdownOf } from './pages.ts'
import { renderer }          from './renderer.ts'
import { unfoldedWide }      from './wide.ts'

const site = await renderer(markdownRules)

/**
 * A table of `columns` columns and one row, written as the markup a page renders to.
 */
const table = (columns: number): string => {
  const cells = Array.from({ length: columns }, (_, at) => `Column ${at + 1}`)
  return `<table><thead><tr>${cells.map(cell => `<th>${cell}</th>`).join('')}</tr></thead></table>`
}

describe('a table wider than the text column', () => {
  it('fails where it stands in the page with five columns', () => {
    expect(unfoldedWide(`<div>${table(5)}</div>`)).toStrictEqual([
      'a table of 5 columns headed Column 1 | Column 2 | Column 3 | Column 4 | Column 5'
    ])
  })

  it.each([
    ['inside a fold', `<details><summary>Values</summary>${table(5)}</details>`],
    ['inside a widget', `<TidemarkFigure name="ridges">${table(9)}</TidemarkFigure>`],
    ['of four columns', table(4)]
  ])('passes %s', (_, html) => {
    expect(unfoldedWide(html)).toStrictEqual([])
  })

  it('counts a cell spanning columns for each column it spans', () => {
    expect(unfoldedWide('<table><tr><td colspan="3">a</td><td colspan="2">b</td></tr></table>')).toHaveLength(1)
  })
})

describe('every page the site ships', () => {
  it.for(PAGES)('%s sets no table of five columns or more outside a fold', page => {
    expect(unfoldedWide(site.render(markdownOf(page), { relativePath: page })), `${page} sets`).toStrictEqual([])
  })
})
