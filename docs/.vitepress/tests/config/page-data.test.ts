import { describe, expect, it } from 'vitest'

import { CLOSING_KEY }  from '../../lib/config/openings.ts'
import { withPageData } from '../../lib/config/page-data.ts'
import { FOCUSES }      from '../../lib/shared/paint.ts'

const page = (relativePath: string, frontmatter: Record<string, unknown> = {}) =>
  ({ frontmatter, relativePath })

describe('what the configuration adds to a page', () => {
  it('lays the front page out as the home page, which is the one page with a layout', () => {
    expect(withPageData(page('index.md'), import.meta.url)?.frontmatter?.layout).toBe('home')
  })

  it('keeps what the front page already carried, so the hero adds rather than replaces', () => {
    const kept = withPageData(page('index.md', { title: 'Kept' }), import.meta.url)
    expect(kept?.frontmatter?.title).toBe('Kept')
  })

  // CLOSES derives from the error sources, so each one is checked rather than a sample of one.
  it.each(FOCUSES)('closes related-work/%s on the rail of the other sources', focus => {
    expect(withPageData(page(`related-work/${focus}.md`), import.meta.url)?.frontmatter?.[CLOSING_KEY])
      .toBe('sources')
  })

  // A page carries no framework option of its own, so it reads as plain Markdown on GitHub.
  it.each([
    'sources/stations.md', 'background/network.md', 'reference/records.md', 'reproduce/clone.md'
  ])('adds nothing to %s, which is what most pages take', path => {
    expect(withPageData(page(path), import.meta.url)).toBeUndefined()
  })

  it('never gives one page both a layout and a closing drawing', () => {
    expect(withPageData(page('index.md'), import.meta.url)?.frontmatter?.[CLOSING_KEY]).toBeUndefined()
  })
})
