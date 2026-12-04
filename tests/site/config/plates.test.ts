import { describe, expect, it } from 'vitest'

import { buildPlates }                 from '../../../docs/.vitepress/lib/config/plates.ts'
import { READING, SOUNDED, SOUNDINGS } from '../../../docs/.vitepress/lib/shared/front/plate/schemas.ts'
import { pagesDir }                    from '../../../docs/.vitepress/lib/shared/site/paths.ts'
import * as routes                     from '../../../docs/.vitepress/lib/shared/site/routes.ts'
import { plates as BUILT, sidebar }    from '../common/front/front.ts'

const PAGES = pagesDir(import.meta.url)

describe('the soundings', () => {
  it('stand the sections a new reader takes first on the staff, in the order the site registers them', () => {
    expect(SOUNDINGS.map(section => section.slug)).toStrictEqual([...SOUNDED])
  })
})

describe('every section’s plate', () => {
  it.each(SOUNDED)('opens %s on the page its rung opens on, above every other page but the overview', slug => {
    const { opener, others } = BUILT[slug]
    expect([opener, ...others].map(({ link, title }) => ({ link, title })))
      .toStrictEqual([routes.openerOf(sidebar, slug), ...routes.pagesOf(sidebar, slug).slice(1)])
  })

  it.each(SOUNDED)('names a whole number of minutes, one or more, for each page %s lists', slug => {
    const minutes = [BUILT[slug].opener, ...BUILT[slug].others].map(page => page.minutes)
    expect(minutes.map(Number.isInteger)).toStrictEqual(minutes.map(() => true))
    expect(Math.min(...minutes)).toBeGreaterThanOrEqual(1)
  })

  it('takes a minute to read for every rate of a page’s words, so a slower rate reads longer', async () => {
    const slower = await buildPlates(sidebar, PAGES, { rate: READING.rate / 2 })
    expect(slower.methods.opener.minutes).toBeGreaterThan(BUILT.methods.opener.minutes)
  })
})
