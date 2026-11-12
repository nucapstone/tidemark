import { describe, expect, it } from 'vitest'

import { SCROLLED_MARK, scrolledMark } from '../../lib/markdown/scrolled.ts'
import { renderer }                    from '../common/site/renderer.ts'

const md    = await renderer(scrolledMark)
const TABLE = '| **Gauge** | **Passes** |\n|---|---|\n| Portland | 162 |'

describe('setting a table in a block that scrolls', () => {
  it('opens the block before the table and closes it after', () => {
    const html = md.render(TABLE)

    expect(html.startsWith(`<div class="${SCROLLED_MARK}"><table`)).toBe(true)
    expect(html.trimEnd().endsWith('</table>\n</div>')).toBe(true)
  })

  it('sets each of two tables in a block of its own', () => {
    expect(md.render(`${TABLE}\n\nBetween them.\n\n${TABLE}`).split(`<div class="${SCROLLED_MARK}">`)).toHaveLength(3)
  })

  it('leaves a page with no table as written', () => {
    expect(md.render('No table here.')).toBe('<p>No table here.</p>\n')
  })

  it('wraps the opening tag a rule before it already writes', async () => {
    const tabbed = await renderer(md => {
      md.renderer.rules.table_open = () => '<table tabindex="0">\n'
      scrolledMark(md)
    })

    expect(tabbed.render(TABLE).startsWith(`<div class="${SCROLLED_MARK}"><table tabindex="0">`)).toBe(true)
  })
})
