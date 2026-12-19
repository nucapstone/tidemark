import { describe, expect, it } from 'vitest'

import { withPageData }             from '../../../docs/.vitepress/lib/config/page-data.ts'
import { sectionOpenings }          from '../../../docs/.vitepress/lib/config/reading.ts'
import { FOCUSES }                  from '../../../docs/.vitepress/lib/shared/drawing/paint.ts'
import * as content                 from '../../../docs/.vitepress/lib/shared/site/content-schemas.ts'
import { pagesDir }                 from '../../../docs/.vitepress/lib/shared/site/paths.ts'
import { SECTIONS }                 from '../../../docs/.vitepress/lib/shared/site/registries.ts'
import { cloned, credited, plates } from '../common/front/front.ts'
import { transform }                from '../common/site/added.ts'
import { SIDEBAR }                  from '../common/site/sidebar.ts'

const { CLONE_KEY, CLOSING_KEY, CREDITS_KEY, FRONT_KEY, KIT_KEY, WALKTHROUGH_KEY } = content

/**
 * What each drawing a page may place reads, as the configuration hands it over.
 */
const READS = { clone: cloned, credits: credited, kit: { switch: [] } }

/**
 * The opening paragraph of every page a section lists, under the file each is
 * built from.
 */
const OPENINGS = await sectionOpenings(SIDEBAR, pagesDir(import.meta.url))

const page = (relativePath: string, frontmatter: Record<string, unknown> = {}) =>
  ({ filePath: relativePath, frontmatter, relativePath })

/**
 * What the configuration adds to the page built from `file`, which carries
 * `frontmatter` and takes `description` where one is given.
 */
const added = (file: string, frontmatter: Record<string, unknown> = {}, description?: string) =>
  withPageData(page(file, frontmatter), import.meta.url, plates, READS, description)

describe('what the configuration adds to a page', () => {
  it('lays the front page out as the home page, which is the one page with a layout', () => {
    expect(added('index.md')?.frontmatter?.layout).toBe('home')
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

  it.each([
    { file: 'data/index.md',   read: { [CLONE_KEY]: cloned, [CREDITS_KEY]: credited } },
    { file: 'identity/kit.md', read: { [KIT_KEY]: READS.kit }                          }
  ])('gives $file what each drawing it places reads, keeping what the page itself set', ({ file, read }) => {
    expect(added(file, { title: 'Kept' })?.frontmatter).toStrictEqual({ ...read, title: 'Kept' })
  })

  it('opens the Reproduce overview on a splash with no On This Page, keeping its own keys', () => {
    expect(added('reproduce/index.md', { title: 'Kept' })?.frontmatter)
      .toStrictEqual({ aside: false, outline: false, pageClass: 'tm-splash', title: 'Kept' })
  })

  it('gives the talk page the full column beside the sidebar, with no On This Page, keeping its own keys', () => {
    expect(added('background/talk.md', { title: 'Kept' })?.frontmatter)
      .toStrictEqual({ aside: false, outline: false, title: 'Kept' })
  })

  it('opens the Reproduce overview on a splash on top of what the drawing it places reads', () => {
    const walkthrough = { steps: [] }
    const reads       = { ...READS, walkthrough }
    expect(withPageData(page('reproduce/index.md', { title: 'Kept' }), import.meta.url, plates, reads)?.frontmatter)
      .toStrictEqual({ aside: false, outline: false, pageClass: 'tm-splash', title: 'Kept', walkthrough })
  })

  it('never gives one page both a layout and a closing drawing', () => {
    expect(added('index.md')?.frontmatter?.[CLOSING_KEY]).toBeUndefined()
  })
})

describe('the transform the configuration hands VitePress', () => {
  it('hands VitePress a transform giving the front page each section’s plate', () => {
    const front = transform(page('index.md'))?.frontmatter?.[FRONT_KEY]
    expect(front).toMatchObject({ plates } satisfies Partial<content.Front>)
  })

  it.each([
    { described: undefined,                           file: 'index.md'            },
    { described: `${SECTIONS[1].asks}?`,              file: 'data/index.md'    },
    { described: OPENINGS.get('data/stations.md'), file: 'data/stations.md' }
  ])('hands VitePress a transform describing $file by its section, where it sits in one',
    ({ described, file }) => {
      expect(transform(page(file))?.description).toBe(described)
    })
  it('gives the Reproduce overview’s replay the tars the Data overview’s clone unpacks, in its order', () => {
    const tars = transform(page('data/index.md'))?.frontmatter?.[CLONE_KEY]?.tars
    expect(tars?.length).toBeGreaterThan(0)
    expect(transform(page('reproduce/index.md'))?.frontmatter?.[WALKTHROUGH_KEY]?.tars).toStrictEqual(tars)
  })
})
