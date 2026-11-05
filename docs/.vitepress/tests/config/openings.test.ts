import { describe, expect, it } from 'vitest'

import * as openings             from '../../lib/config/openings.ts'
import { PLACED }                from '../../lib/config/placements.ts'
import { CLOSING_KEY, OPENINGS } from '../../lib/shared/site/content-schemas.ts'
import { PAGES }                 from '../common/site/pages.ts'

const closes = Object.entries(openings.CLOSES)

const closing = (relativePath: string, frontmatter = {}): ReturnType<typeof openings.withClosing> =>
  openings.withClosing({ frontmatter, relativePath })

describe('what a page closes on', () => {
  it.each(closes)('%s is a page the site builds', page => {
    expect(PAGES).toContain(page)
  })

  it.each(closes)('%s closes on %s, a drawing the theme draws', (_, named) => {
    expect(OPENINGS).toContain(named)
  })

  it('marks a page that closes on one', () => {
    expect(closing('studies/height.md')?.frontmatter?.[CLOSING_KEY]).toBe('sources')
  })

  it('leaves every other page unmarked, since most pages close on their own last words', () => {
    expect(closing('data/stations.md')).toBeUndefined()
  })

  it('keeps whatever frontmatter the page already carried', () => {
    expect(closing('studies/height.md', { title: 'Kept' })?.frontmatter)
      .toMatchObject({ title: 'Kept' })
  })

  // A drawing above a page's own first heading is what the section placement exists to replace.
  it('closes a page on a drawing or places one in its sections, never both', () => {
    expect(closes.filter(([page]) => page in PLACED)).toStrictEqual([])
  })
})
