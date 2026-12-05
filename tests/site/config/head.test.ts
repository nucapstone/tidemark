import type { HeadConfig, PageData, SiteData } from 'vitepress'
import { notFoundPageData }                    from 'vitepress/dist/client/shared.js'
import { describe, expect, it, vi }            from 'vitest'

import { Previews, fontPreloads, siteHead } from '../../../docs/.vitepress/lib/config/head.ts'
import { PALETTE }                          from '../../../docs/.vitepress/lib/shared/identity/palette.ts'
import { type Card, Cards, TOUCH_ICON }     from '../../../docs/.vitepress/lib/shared/preview/cards.ts'
import { CARD, RENDITIONS }                 from '../../../docs/.vitepress/lib/shared/preview/renditions.ts'
import { SITE_TITLE }                       from '../../../docs/.vitepress/lib/shared/site/constants.ts'
import { SECTIONS }                         from '../../../docs/.vitepress/lib/shared/site/registries.ts'
import { KIT }                              from '../common/preview/preview.ts'

const { description, homepage } = KIT.facts
const OPENING                   = 'The catalog’s opening words.'
/**
 * Each kind of page as VitePress hands it to the head's transform, after the
 * configuration's page data, where a page outside every section carries no
 * description of its own and the page met at a missing address is the one
 * VitePress builds.
 */
const PAGES = {
  front    : { description: '', relativePath: 'index.md', title: SITE_TITLE },
  missing  : notFoundPageData,
  overview : { description: `${SECTIONS[1].asks}?`, relativePath: 'data/index.md', title: SECTIONS[1].label },
  page     : {
    description  : OPENING,
    relativePath : 'data/stations.md',
    title        : 'Inside the Station Catalog'
  }
} as const
const SITE = { description, lang: 'en-US', title: SITE_TITLE } as SiteData
/**
 * The site as the structured data of every page but the front page names it.
 */
const WEBSITE = { '@type': 'WebSite', name: SITE_TITLE, url: homepage }

type Page = (typeof PAGES)[keyof typeof PAGES]

/**
 * The address of the canonical link in a page's head, where it carries one.
 */
const canonicalOf = (page: Page): string | undefined => headOf(page)
  .find(([tag, attributes]) => tag === 'link' && attributes['rel'] === 'canonical')?.[1]['href']

/**
 * What `previews` writes into a page's head, handed the description VitePress
 * writes into the page's meta description, the page's own or else the site's.
 */
const headOf = (page: Page, previews = previewed()): HeadConfig[] => previews.head({
  description : page.description || description,
  pageData    : page as PageData,
  siteData    : SITE
})

/**
 * Every block of structured data in a page's head, each parsed back.
 */
const linkedOf = (page: Page): unknown[] => headOf(page)
  .filter(([tag, attributes]) => tag === 'script' && attributes['type'] === 'application/ld+json')
  .map(([, , content]) => JSON.parse(String(content)))

/**
 * The previews of the site's pages, whose cards are drawn from the
 * repository's kit and kept nowhere a test reads.
 */
const previewed = (): Previews => new Previews(new Cards('', KIT))

/**
 * The tags in a page's head, as the value each names.
 */
const tagsOf = (page: Page): Record<string, string> => Object.fromEntries(headOf(page)
  .filter(([tag]) => tag === 'meta')
  .map(([, attributes]) =>
    [String(attributes['property'] ?? attributes['name']), String(attributes['content'])]))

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
    { card: 'data/index.png',    page: PAGES.overview },
    { card: 'data/stations.png', page: PAGES.page     },
    { card: 'index.png',            page: PAGES.missing  }
  ])('name $page.relativePath by its own title and the card $card, the site’s name beside them',
    ({ card, page }) => {
      const image = new URL(card, homepage).href
      expect(tagsOf(page)).toMatchObject({
        'og:image'        : image,
        'og:image:height' : String(CARD.height),
        'og:image:type'   : 'image/png',
        'og:image:width'  : String(CARD.width),
        'og:locale'       : 'en_US',
        'og:site_name'    : SITE_TITLE,
        'og:title'        : page.title,
        'twitter:card'    : 'summary_large_image',
        'twitter:image'   : image
      })
    })

  it.each([
    { described: description,                  page: PAGES.front    },
    { described: `${SECTIONS[1].asks}?`,       page: PAGES.overview },
    { described: OPENING,                      page: PAGES.page     },
    { described: notFoundPageData.description, page: PAGES.missing  }
  ])('describe $page.relativePath by the words its meta description holds', ({ described, page }) => {
    expect(tagsOf(page)['og:description']).toBe(described)
  })

  it.each([
    { page: PAGES.front,    type: 'website' },
    { page: PAGES.overview, type: 'article' },
    { page: PAGES.page,     type: 'article' },
    { page: PAGES.missing,  type: 'website' }
  ])('type $page.relativePath as a $type', ({ page, type }) => {
    expect(tagsOf(page)['og:type']).toBe(type)
  })

  it('describe the card in the same alternative text to every reader of a card', () => {
    const tags = tagsOf(PAGES.page)
    expect(tags['og:image:alt']).toBe(tags['twitter:image:alt'])
    expect(tags['og:image:alt']).toContain(`section 2 of ${SECTIONS.length}`)
  })
})

describe('the address and the structured data in a page’s head', () => {
  it.each([
    { address: homepage,                                   page: PAGES.front    },
    { address: new URL('data/', homepage).href,         page: PAGES.overview },
    { address: new URL('data/stations', homepage).href, page: PAGES.page     },
    { address: undefined,                                  page: PAGES.missing  }
  ])('give $page.relativePath the address $address as its og:url and its canonical link alike',
    ({ address, page }) => {
      expect([tagsOf(page)['og:url'], canonicalOf(page)]).toStrictEqual([address, address])
    })

  it.each([
    { address: 'data/',         card: 'data/index.png',    page: PAGES.overview },
    { address: 'data/stations', card: 'data/stations.png', page: PAGES.page     }
  ])('describe $page.relativePath to a search engine as an article of the site',
    ({ address, card, page }) => {
      expect(linkedOf(page)).toStrictEqual([{
        '@context'  : 'https://schema.org',
        '@type'     : 'Article',
        description : page.description,
        headline    : page.title,
        image       : new URL(card, homepage).href,
        isPartOf    : WEBSITE,
        url         : new URL(address, homepage).href
      }])
    })

  it.each([
    { linked: [{ '@context': 'https://schema.org', ...WEBSITE, description }], page: PAGES.front   },
    { linked: [],                                                              page: PAGES.missing }
  ])('describe $page.relativePath to a search engine as the site itself, or not at all',
    ({ linked, page }) => {
      expect(linkedOf(page)).toStrictEqual(linked)
    })
})

describe('drawing the card at a visual’s address', () => {
  const ring  = {} as Card
  const shown = (): Previews => new Previews(new Cards('', KIT), new Map([['ring', ring]]))

  it.for([
    { card: 'reproduce/sandbox/ring.png',  rendition: RENDITIONS.card },
    { card: 'reproduce/sandbox/ring.webp', rendition: RENDITIONS.tray }
  ])('draws the visual’s card at $card in the form its extension names, through the cards the build writes',
    async ({ card, rendition }) => {
      const drawn  = vi.spyOn(Cards.prototype, 'drawn').mockResolvedValue({ image: Buffer.from('card'), key: 'held' })
      const served = await shown().drawnAt(card, () => Promise.resolve('sheet'))
      expect([served, drawn.mock.calls]).toStrictEqual([{ image: Buffer.from('card'), type: rendition.type }, [[ring, 'sheet', rendition]]])
    })

  it.for(['data/stations.png', 'reproduce/sandbox/ring.html', 'reproduce/sandbox/gone.webp'])(
    'draws nothing at %s, where no visual’s card stands, reading no stylesheet', async card => {
      const drawn = vi.spyOn(Cards.prototype, 'drawn')
      const sheet = vi.fn<() => Promise<string>>()
      expect([await shown().drawnAt(card, sheet), drawn.mock.calls.length, sheet.mock.calls.length])
        .toStrictEqual([undefined, 0, 0])
    })
})

describe('writing the cards the pages named', () => {
  it('hands the cards each card once, however many pages name it', async () => {
    const previews = previewed()
    const write    = vi.spyOn(Cards.prototype, 'write').mockResolvedValue()
    vi.spyOn(Cards.prototype, 'wrote').mockReturnValue(true)
    for (const page of Object.values(PAGES)) headOf(page, previews)
    await previews.write('dist')
    expect([...write.mock.calls[0]![1].keys()].toSorted())
      .toStrictEqual(['data/index.png', 'data/stations.png', 'index.png'])
  })

  it('hands the cards the tray copy of each visual’s card beside the card its page names', async () => {
    const ring     = {} as Card
    const previews = new Previews(new Cards('', KIT), new Map([['ring', ring]]))
    const write    = vi.spyOn(Cards.prototype, 'write').mockResolvedValue()
    vi.spyOn(Cards.prototype, 'wrote').mockReturnValue(true)
    headOf(PAGES.front, previews)
    await previews.write('dist')
    expect([...write.mock.calls[0]![1]]).toStrictEqual([['index.png', expect.anything()], ['reproduce/sandbox/ring.webp', ring]])
  })

  it('stops the build where a page names a card the build did not write', async () => {
    const previews = previewed()
    vi.spyOn(Cards.prototype, 'write').mockResolvedValue()
    headOf(PAGES.page, previews)
    await expect(previews.write('dist')).rejects.toThrow('data/stations.md')
  })
})
