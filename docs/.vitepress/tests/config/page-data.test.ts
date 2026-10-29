import { describe, expect, it } from 'vitest'

import { CLOSING_KEY }                      from '../../lib/config/openings.ts'
import { pageData, withPageData }           from '../../lib/config/page-data.ts'
import { sectionOpenings }                  from '../../lib/config/reading.ts'
import { FOCUSES }                          from '../../lib/shared/drawing/paint.ts'
import { CLONE_KEY, FRONT_KEY, type Front } from '../../lib/shared/site/content-schemas.ts'
import { pagesDir }                         from '../../lib/shared/site/paths.ts'
import { SECTIONS }                         from '../../lib/shared/site/registries.ts'
import { cloned, plates }                   from '../common/front/front.ts'
import { SIDEBAR }                          from '../common/site/sidebar.ts'

/**
 * The opening paragraph of every page a section lists, under the file each is
 * built from.
 */
const OPENINGS  = await sectionOpenings(SIDEBAR, pagesDir(import.meta.url))
/**
 * The transform the configuration hands VitePress, built once from the site's
 * own pages.
 */
const TRANSFORM = await pageData(import.meta.url, SIDEBAR, plates)

const page = (relativePath: string, frontmatter: Record<string, unknown> = {}) =>
  ({ frontmatter, relativePath })

/**
 * What the configuration adds to the page built from `file`, which carries
 * `frontmatter` and takes `description` where one is given.
 */
const added = (file: string, frontmatter: Record<string, unknown> = {}, description?: string) =>
  withPageData(page(file, frontmatter), import.meta.url, plates, cloned, {}, description)

describe('what the configuration adds to a page', () => {
  it('lays the front page out as the home page, which is the one page with a layout', () => {
    expect(added('index.md')?.frontmatter?.layout).toBe('home')
  })

  it('keeps what the front page already carried, so the hero adds rather than replaces', () => {
    const kept = added('index.md', { title: 'Kept' })
    expect(kept?.frontmatter?.title).toBe('Kept')
  })

  // CLOSES derives from the error sources, so each one is checked rather than a sample of one.
  it.each(FOCUSES)('closes studies/%s on the rail of the other sources', focus => {
    expect(added(`studies/${focus}.md`)?.frontmatter?.[CLOSING_KEY]).toBe('sources')
  })

  // A page carries no framework option of its own, so it reads as plain Markdown on GitHub.
  it.each([
    'data/stations.md', 'background/network.md', 'data/records.md', 'reproduce/clone.md'
  ])('adds nothing to %s, which is what most pages take', path => {
    expect(added(path)).toBeUndefined()
  })

  it('gives a page its own description beside the drawing it closes on', () => {
    expect(added(`studies/${FOCUSES[0]}.md`, {}, 'Its opening words.'))
      .toMatchObject({ description: 'Its opening words.', frontmatter: { [CLOSING_KEY]: 'sources' } })
  })

  it('gives the Data overview the commands its figure of a fresh clone shows', () => {
    expect(added('data/index.md')?.frontmatter?.[CLONE_KEY]).toBe(cloned)
  })

  it('never gives one page both a layout and a closing drawing', () => {
    expect(added('index.md')?.frontmatter?.[CLOSING_KEY]).toBeUndefined()
  })

  it('hands VitePress a transform giving the front page each section’s plate', () => {
    const front = TRANSFORM(page('index.md'))?.frontmatter?.[FRONT_KEY]
    expect(front).toMatchObject({ plates } satisfies Partial<Front>)
  })

  it.each([
    { described: undefined,                           file: 'index.md'            },
    { described: `${SECTIONS[1].asks}?`,              file: 'data/index.md'    },
    { described: OPENINGS.get('data/stations.md'), file: 'data/stations.md' }
  ])('hands VitePress a transform describing $file by its section, where it sits in one',
    ({ described, file }) => {
      expect(TRANSFORM(page(file))?.description).toBe(described)
    })
})
