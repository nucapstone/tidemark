import type { HeadConfig, PageData, SiteData } from 'vitepress'
import { describe, expect, it, vi }            from 'vitest'

import { Previews, fontPreloads, siteHead } from '../../lib/config/head.ts'
import { PALETTE }                          from '../../lib/shared/palette.ts'
import { Cards, TOUCH_ICON }                from '../../lib/shared/preview/cards.ts'
import { PREVIEW }                          from '../../lib/shared/preview/schemas.ts'
import { SITE_TITLE }                       from '../../lib/shared/site/constants.ts'
import { SECTIONS }                         from '../../lib/shared/site/registries.ts'
import { KIT }                              from '../common/preview.ts'

const { description, homepage } = KIT.facts
const OPENINGS                  = new Map([['sources/stations.md', 'The catalog’s opening words.']])
const SITE                      = { lang: 'en-US', title: SITE_TITLE } as SiteData
const PAGES                     = {
  front    : { relativePath: 'index.md', title: SITE_TITLE },
  missing  : { isNotFound: true, relativePath: '404.md', title: '404' },
  overview : { relativePath: 'sources/index.md', title: 'Sources' },
  page     : { relativePath: 'sources/stations.md', title: 'Inside the Station Catalog' }
} as const

type Page = (typeof PAGES)[keyof typeof PAGES]

/**
 * The previews of the site's pages, whose cards are drawn from the
 * repository's kit and kept nowhere a test reads.
 */
const previewed = (): Previews => new Previews(OPENINGS, new Cards('', KIT))

/**
 * The tags `previews` writes into a page's head, as the value each names.
 */
const tagsOf = (page: Page, previews = previewed()): Record<string, string> =>
  Object.fromEntries(previews.head({ pageData: page as PageData, siteData: SITE })
    .map(([, attributes]: HeadConfig) =>
      [String(attributes!['property'] ?? attributes!['name']), String(attributes!['content'])]))

describe('siteHead', () => {
  it.each(['/', '/tidemark/'])('resolves the favicon beneath the base %s', base => {
    expect(siteHead(base)).toContainEqual(
      ['link', { href: `${base}favicon.svg`, rel: 'icon', type: 'image/svg+xml' }]
    )
  })

  it.each(['/', '/tidemark/'])('links the touch icon beneath the base %s', base => {
    expect(siteHead(base)).toContainEqual(['link', { href: `${base}${TOUCH_ICON}`, rel: 'apple-touch-icon' }])
  })

  it('takes the theme color from the palette rather than restating the hex', () => {
    expect(siteHead('/')).toContainEqual(['meta', { content: PALETTE.toronto, name: 'theme-color' }])
  })
})

describe('fontPreloads', () => {
  it('preloads the latin body and display faces and no other asset', () => {
    const literata = '/tidemark/assets/literata-latin-opsz-normal.BHZsWIlc.woff2'
    const young    = '/tidemark/assets/young-serif-latin-400-normal.DIMmNPI9.woff2'
    expect(fontPreloads([
      '/tidemark/assets/literata-greek-opsz-normal.C0ffee12.woff2',
      '/tidemark/assets/literata-latin-opsz-italic.C0ffee34.woff2',
      '/tidemark/assets/style.bZekQRCD.css', literata, young
    ])).toStrictEqual([literata, young].map(href =>
      ['link', { as: 'font', crossorigin: '', href, rel: 'preload', type: 'font/woff2' }]))
  })
})

describe('the preview tags in a page’s head', () => {
  it.each([
    { card: 'index.png',            page: PAGES.front    },
    { card: 'sources/index.png',    page: PAGES.overview },
    { card: 'sources/stations.png', page: PAGES.page     },
    { card: 'index.png',            page: PAGES.missing  }
  ])('name $page.relativePath by its own title and the card $card, the site’s name beside them',
    ({ card, page }) => {
      const image = new URL(card, homepage).href
      expect(tagsOf(page)).toMatchObject({
        'og:image'        : image,
        'og:image:height' : String(PREVIEW.height),
        'og:image:type'   : 'image/png',
        'og:image:width'  : String(PREVIEW.width),
        'og:locale'       : 'en_US',
        'og:site_name'    : SITE_TITLE,
        'og:title'        : page.title,
        'og:type'         : 'website',
        'twitter:card'    : 'summary_large_image',
        'twitter:image'   : image
      })
    })

  it.each([
    { described: description,                         page: PAGES.front    },
    { described: `${SECTIONS[1].asks}?`,              page: PAGES.overview },
    { described: OPENINGS.get('sources/stations.md'), page: PAGES.page     },
    { described: description,                         page: PAGES.missing  }
  ])('describe $page.relativePath by the words it takes', ({ described, page }) => {
    expect(tagsOf(page)['og:description']).toBe(described)
  })

  it.each([
    { address: homepage,                                   page: PAGES.front    },
    { address: new URL('sources/', homepage).href,         page: PAGES.overview },
    { address: new URL('sources/stations', homepage).href, page: PAGES.page     }
  ])('give $page.relativePath its clean address under the homepage', ({ address, page }) => {
    expect(tagsOf(page)['og:url']).toBe(address)
  })

  it('give the page met at a missing address no address of its own', () => {
    expect(tagsOf(PAGES.missing)).not.toHaveProperty('og:url')
  })

  it('describe the card in the same alternative text to every reader of a card', () => {
    const tags = tagsOf(PAGES.page)
    expect(tags['og:image:alt']).toBe(tags['twitter:image:alt'])
    expect(tags['og:image:alt']).toContain('section 2 of 6')
  })
})

describe('writing the cards the pages named', () => {
  it('hands the cards each card once, however many pages name it', async () => {
    const previews = previewed()
    const write    = vi.spyOn(Cards.prototype, 'write').mockResolvedValue()
    vi.spyOn(Cards.prototype, 'wrote').mockReturnValue(true)
    for (const page of Object.values(PAGES)) previews.head({ pageData: page as PageData, siteData: SITE })
    await previews.write('dist')
    expect([...write.mock.calls[0]![1].keys()].toSorted())
      .toStrictEqual(['index.png', 'sources/index.png', 'sources/stations.png'])
  })

  it('stops the build where a page names a card the build did not write', async () => {
    const previews = previewed()
    vi.spyOn(Cards.prototype, 'write').mockResolvedValue()
    previews.head({ pageData: PAGES.page as PageData, siteData: SITE })
    await expect(previews.write('dist')).rejects.toThrow('sources/stations.md')
  })
})
