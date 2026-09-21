import { existsSync }           from 'node:fs'
import path                     from 'node:path'
import { describe, expect, it } from 'vitest'

import { CLOSES, CLOSING_KEY, OPENINGS, withClosing } from '../../lib/config/openings.ts'
import { PLACED }                                     from '../../lib/config/placements.ts'
import { pagesDir }                                   from '../../lib/shared/paths.ts'

const pages = pagesDir(import.meta.url)

const asked = (relativePath: string): unknown =>
  withClosing({ frontmatter: {}, relativePath })?.frontmatter?.[CLOSING_KEY]

describe('what a page closes on', () => {
  it.each(Object.keys(CLOSES))('%s is a page the site builds', page => {
    expect(existsSync(path.join(pages, page))).toBe(true)
  })

  it.each(Object.entries(CLOSES))('%s asks for the %s drawing, which the theme knows', (_, named) => {
    expect(OPENINGS).toContain(named)
  })

  it('marks a page that closes on one', () => {
    expect(asked('related-work/height.md')).toBe('sources')
  })

  it('leaves every other page unmarked, since most pages close on their own last words', () => {
    expect(withClosing({ frontmatter: {}, relativePath: 'sources/stations.md' })).toBeUndefined()
  })

  it('keeps whatever frontmatter the page already carried', () => {
    const marked = withClosing({ frontmatter: { title: 'Kept' }, relativePath: 'related-work/height.md' })
    expect(marked?.frontmatter).toMatchObject({ title: 'Kept' })
  })

  it('gives one page one closing, so no page carries two answers to the same question', () => {
    expect(new Set(Object.keys(CLOSES)).size).toBe(Object.keys(CLOSES).length)
  })

  // A drawing above a page's own first heading is what the section placement exists to replace.
  it('draws nothing above a page’s first heading, so every drawing closes a page or sits in a section', () => {
    expect(Object.keys(CLOSES).filter(page => page in PLACED)).toStrictEqual([])
  })
})
