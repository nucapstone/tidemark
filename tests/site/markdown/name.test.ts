import { describe, expect, it } from 'vitest'

import { NAME_MARK, nameMark } from '../../../docs/.vitepress/lib/markdown/name.ts'
import { SITE_TITLE }          from '../../../docs/.vitepress/lib/shared/site/constants.ts'
import * as markup             from '../common/harness/markup.ts'
import { renderer }            from '../common/site/renderer.ts'

const md = await renderer(nameMark)

const painted = (source: string): markup.Held[] =>
  markup.marked(markup.elementsIn(md.render(source)), NAME_MARK)

describe('painting the project name', () => {
  it('wraps each mention a page makes in its own span', () => {
    expect(painted(`So ${SITE_TITLE} compares them, and ${SITE_TITLE} reports.`)).toHaveLength(2)
  })

  it('keeps the name itself as the words inside the span, and the sentence around it', () => {
    expect(md.render(`by ${SITE_TITLE}.`))
      .toBe(`<p>by <span class="${NAME_MARK}">${SITE_TITLE}</span>.</p>\n`)
  })

  it.each([`${SITE_TITLE}s`, `pre-${SITE_TITLE}`, `${SITE_TITLE}_run`, SITE_TITLE.toLowerCase()])(
    'reads %s as part of another word rather than as the name',
    content => expect(painted(content)).toHaveLength(0)
  )
})
