import { describe, expect, it } from 'vitest'

import { PLACED_MODULE, routesOf }   from '../../../docs/.vitepress/lib/config/sandbox.ts'
import * as cabinet                  from '../../../docs/.vitepress/lib/shared/sandbox/cabinet.ts'
import { FRONT_PAGE }                from '../../../docs/.vitepress/lib/shared/site/constants.ts'
import { FRONT_KEY }                 from '../../../docs/.vitepress/lib/shared/site/content-schemas.ts'
import { built, listed }             from '../common/sandbox/built.ts'
import { placed, served, transform } from '../common/site/added.ts'
import { SIDEBAR }                   from '../common/site/sidebar.ts'

/**
 * The sandbox's own page as the transform reads it.
 */
const INDEX = transform({ filePath: cabinet.SANDBOX_PAGE, frontmatter: {}, relativePath: cabinet.SANDBOX_PAGE })

describe('the pages the sandbox builds for each visual it lists', () => {
  it('names one page for each visual the sandbox lists, by the visual its cabinet lifts there', () => {
    expect(routesOf(built.visuals).map(route => route.params[cabinet.LIFTED]))
      .toStrictEqual(listed.map(visual => visual.key))
  })

  it.each(listed)('titles the page lifting $key by the visual, carrying what the sandbox page carries', visual => {
    const lifted = transform({
      filePath     : cabinet.SANDBOX_ROUTE,
      frontmatter  : {},
      params       : { [cabinet.LIFTED]: visual.key },
      relativePath : cabinet.liftedOn(visual)
    })
    expect([lifted?.title, lifted?.description, lifted?.frontmatter])
      .toStrictEqual([cabinet.nameOf(visual, cabinet.titlesOf(SIDEBAR)), INDEX?.description, INDEX?.frontmatter])
  })

  it('serves what the configuration adds to each page holding a visual the sandbox lists as one module, under that page', () => {
    const held   = JSON.parse(String(placed.load(placed.resolveId(PLACED_MODULE)!))) as Record<string, Record<string, unknown>>
    const front  = transform({ filePath: FRONT_PAGE, frontmatter: {}, relativePath: FRONT_PAGE })?.frontmatter?.[FRONT_KEY]
    expect([Object.keys(held).toSorted(), held[FRONT_PAGE]![FRONT_KEY]])
      .toStrictEqual([[...new Set(listed.map(visual => visual.page))].toSorted(), front])
  })

  it('serves the dev server each card and the replay the cabinet reads, under the dev server alone', () => {
    expect([served.name, served.apply]).toStrictEqual(['tidemark-serving', 'serve'])
  })
})
