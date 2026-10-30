import { describe, expect, it } from 'vitest'

import { pageData }      from '../../lib/config/page-data.ts'
import { routesOf }      from '../../lib/config/sandbox.ts'
import * as cabinet      from '../../lib/shared/sandbox/cabinet.ts'
import { PLACED_KEY }    from '../../lib/shared/site/content-schemas.ts'
import { pagesDir }      from '../../lib/shared/site/paths.ts'
import { built, listed } from '../common/sandbox/built.ts'
import { SIDEBAR }       from '../common/site/sidebar.ts'

/**
 * The transform the configuration hands VitePress, built once from the site's
 * own pages.
 */
const TRANSFORM = await pageData(import.meta.url, pagesDir(import.meta.url), SIDEBAR, built.visuals)
/**
 * The sandbox's own page as the transform reads it.
 */
const INDEX     = TRANSFORM({ filePath: cabinet.SANDBOX_PAGE, frontmatter: {}, relativePath: cabinet.SANDBOX_PAGE })

describe('the pages the sandbox builds for each visual it lists', () => {
  it('names one page for each visual the sandbox lists, by the visual its cabinet lifts there', () => {
    expect(routesOf(built.visuals).map(route => route.params[cabinet.LIFTED]))
      .toStrictEqual(listed.map(visual => visual.key))
  })

  it.each(listed)('titles the page lifting $key by the visual, carrying what the sandbox page carries', visual => {
    const lifted = TRANSFORM({
      filePath     : cabinet.SANDBOX_ROUTE,
      frontmatter  : {},
      params       : { [cabinet.LIFTED]: visual.key },
      relativePath : cabinet.liftedOn(visual)
    })
    expect([lifted?.title, lifted?.description, lifted?.frontmatter?.[PLACED_KEY]])
      .toStrictEqual([cabinet.nameOf(visual, cabinet.titlesOf(SIDEBAR)), INDEX?.description, INDEX?.frontmatter?.[PLACED_KEY]])
  })
})
