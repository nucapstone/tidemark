import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { titleMark } from '../../../docs/.vitepress/lib/markdown/titled.ts'
import { pageTitle } from '../../../docs/.vitepress/lib/shared/site/content-page.ts'
import { pagesDir }  from '../../../docs/.vitepress/lib/shared/site/paths.ts'
import { renderer }  from '../common/site/renderer.ts'

const md     = await renderer(titleMark)
const PAGES  = pagesDir(import.meta.url)
const SOURCE = path.join(PAGES, 'background', 'index.md')
const TITLE  = pageTitle(path.join(PAGES, 'background', 'talk.md'), md)

const linked = (words: string, source?: string): string =>
  md.render(words, source ? { path: source } : {})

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
