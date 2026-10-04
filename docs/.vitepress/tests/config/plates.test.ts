import { describe, expect, it } from 'vitest'

import { buildSidebar }              from '../../lib/config/navigation.ts'
import { buildPlates, plateModules } from '../../lib/config/plates.ts'
import { PLATES, READING }           from '../../lib/shared/front/plate/schemas.ts'
import { pagesDir }                  from '../../lib/shared/site/paths.ts'
import { SECTIONS }                  from '../../lib/shared/site/registries.ts'
import * as routes                   from '../../lib/shared/site/routes.ts'

const PAGES               = pagesDir(import.meta.url)
const SIDEBAR             = await buildSidebar(PAGES)
const BUILT               = await buildPlates(SIDEBAR, PAGES)
const { load, resolveId } = plateModules(BUILT)

/**
 * Each section beside its plate, as a case a table of tests runs over.
 */
const CASES = SECTIONS.map(({ slug }) => ({ plate: BUILT[slug], slug }))

describe('every section’s plate', () => {
  it.each(CASES)(
    'opens $slug on the page its rung opens on, above every other page but the overview',
    ({ plate, slug }) => {
      expect([plate.opener, ...plate.others].map(({ link, title }) => ({ link, title })))
        .toStrictEqual([routes.openerOf(SIDEBAR, slug), ...routes.pagesOf(SIDEBAR, slug).slice(1)])
    }
  )

  it.each(CASES)('names a whole number of minutes, one or more, for each page $slug lists', ({ plate }) => {
    const minutes = [plate.opener, ...plate.others].map(page => page.minutes)
    expect(minutes.map(Number.isInteger)).toStrictEqual(minutes.map(() => true))
    expect(Math.min(...minutes)).toBeGreaterThanOrEqual(1)
  })

  it.each(CASES)(
    'reads where $slug’s drawing stands on the page that holds it, lighting one block',
    ({ plate, slug }) => {
      expect(plate.held.page.link).toBe(routes.pageRoute(slug, PLATES[slug].page))
      expect(plate.held.blocks.filter(block => block.lit)).toHaveLength(1)
    }
  )

  it.each(CASES)('sets $slug’s first lines with no link and no citation mark', ({ plate }) => {
    expect(plate.lines).toMatch(/^<p>/u)
    expect(plate.lines).not.toMatch(/<a |footnote/u)
  })

  it('stops where a section’s sidebar lists no page where its plate’s drawing stands', async () => {
    const pruned = structuredClone(SIDEBAR)
    Object.assign(pruned['/methods/']!, { items: [] })
    await expect(buildPlates(pruned, PAGES)).rejects.toThrow('the methods sidebar lists no page named graph')
  })

  it('takes a minute to read for every rate of a page’s words, so a slower rate reads longer', async () => {
    const slower = await buildPlates(SIDEBAR, PAGES, { ...READING, rate: READING.rate / 2 })
    expect(slower.methods.opener.minutes).toBeGreaterThan(BUILT.methods.opener.minutes)
  })
})

describe('the plates’ modules', () => {
  it('serves one loader for each section, importing that section’s own module', () => {
    const index = load(resolveId('virtual:tidemark-plates')!)!
    expect([...index.matchAll(/"([\w-]+)": \(\) => import\("virtual:tidemark-plates\/([\w-]+)"\)/gu)]
      .map(([, slug, module]) => [slug, module])).toStrictEqual(SECTIONS.map(({ slug }) => [slug, slug]))
  })

  it.each(CASES)('serves $slug’s plate as a module of its own', ({ plate, slug }) => {
    const served = load(resolveId(`virtual:tidemark-plates/${slug}`)!)!
    expect(JSON.parse(served.replace('export default ', ''))).toStrictEqual(plate)
  })
})
