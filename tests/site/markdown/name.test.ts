import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { NAME_MARK, nameMark, titleMark } from '../../../docs/.vitepress/lib/markdown/name.ts'
import { SITE_TITLE }                     from '../../../docs/.vitepress/lib/shared/site/constants.ts'
import { pageTitle }                      from '../../../docs/.vitepress/lib/shared/site/content-page.ts'
import { pagesDir }                       from '../../../docs/.vitepress/lib/shared/site/paths.ts'
import * as markup                        from '../common/harness/markup.ts'
import { renderer }                       from '../common/site/renderer.ts'

const md     = await renderer(nameMark)
const titled = await renderer(titleMark)
const PAGES  = pagesDir(import.meta.url)
const SOURCE = path.join(PAGES, 'background', 'index.md')
const TITLE  = pageTitle(path.join(PAGES, 'background', 'talk.md'), titled)

const linked = (words: string, source?: string): string =>
  titled.render(words, source ? { path: source } : {})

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

describe('a link asking for the linked page’s own heading', () => {
  it.each(['talk.md', 'talk.md#watching-the-talk'])('words the link to %s with that heading', href => {
    const page = linked(`[the *talk*](${href} "titled") stays`, SOURCE)
    expect(page).toContain(`>${TITLE}</a> stays`)
    expect(page).not.toContain('title="titled"')
    expect(page).not.toContain('<em>')
  })

  it('keeps the written words of a link that does not ask', () => {
    expect(linked('[the talk](talk.md "Listen")', SOURCE)).toContain('title="Listen">the talk</a>')
  })

  it('keeps the written words where the renderer reads the source directly', () => {
    expect(linked('[the talk](talk.md "titled")')).toContain('>the talk</a>')
  })

  it('names the file it cannot read a heading from', () => {
    expect(() => linked('[gone](missing.md "titled")', SOURCE)).toThrow('missing.md')
  })
})
