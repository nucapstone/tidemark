import type { DefaultTheme, HeadConfig, TransformContext } from 'vitepress'

import { preloaded }                        from '../shared/identity/faces.ts'
import { PALETTE }                          from '../shared/identity/palette.ts'
import { type Card, Cards, TOUCH_ICON }     from '../shared/preview/cards.ts'
import { type Named, named }                from '../shared/preview/naming.ts'
import { PREVIEW, RENDITIONS, renditionAt } from '../shared/preview/schemas.ts'
import { LIFTED, cardOn }                   from '../shared/sandbox/cabinet.ts'
import type { Provenance }                  from '../shared/sandbox/schemas.ts'
import { FRONT_PAGE }                       from '../shared/site/constants.ts'
import { cardsOf }                          from '../shared/visual-cards/frame/shown.ts'

/**
 * A page other than the front page as schema.org's `Article`, under its title,
 * its description, its card, and its address, as a part of the site.
 */
interface Article {
  '@type'     : 'Article'
  description : string
  headline    : string
  image       : string
  isPartOf    : WebSite
  url         : string
}

/**
 * The structured data a page served at its own address carries in its head, the
 * site itself on the front page and an article of the site on every other page.
 */
type Linked = { '@context': typeof SCHEMA } & (Article | WebSite & { description: string })

/**
 * What the head's transform reads of the page VitePress is rendering, where the
 * description is the one VitePress writes into the page's meta description, the
 * page's own or else the site's.
 */
type Rendered = Pick<TransformContext, 'description' | 'pageData' | 'siteData'>

/**
 * The site as schema.org's `WebSite`, under its name and the address its front
 * page is served at.
 */
interface WebSite {
  '@type' : 'WebSite'
  name    : string
  url     : string
}

const PRELOADED = preloaded()
/**
 * The vocabulary every page's structured data is written in.
 */
const SCHEMA = 'https://schema.org'

/**
 * A meta tag for each entry of `contents`, naming the entry's key under
 * `attribute` beside its content.
 */
function metaTags(attribute: 'name' | 'property', contents: Readonly<Record<string, string>>): HeadConfig[] {
  return Object.entries(contents).map(([key, content]): HeadConfig => ['meta', { content, [attribute]: key }])
}

/**
 * Every page's preview card and the tags that describe the page to a link
 * preview and a search engine, which names a page's card and writes its tags
 * into the page's head as the site renders the page, then writes every card the
 * pages named into the built site once they are all rendered.
 */
export class Previews {
  readonly #cards   : Cards
  readonly #named   = new Map<string, Named>()
  readonly #visuals : ReadonlyMap<string, Card>

  constructor(cards: Cards, visuals: ReadonlyMap<string, Card> = new Map()) {
    this.#cards   = cards
    this.#visuals = visuals
  }

  /**
   * The previews whose cards are drawn from the kit the repository holds, each
   * page the sandbox builds for one visual it lists naming that visual's own
   * card.
   *
   * Args:
   *   metaUrl : Where the configuration sits.
   *   built   : Where the build stands, and every visual it places.
   *   sidebar : The sidebar the configuration builds, which names each page.
   */
  static under(metaUrl: string, built: Provenance, sidebar: DefaultTheme.SidebarMulti): Previews {
    return new Previews(Cards.under(metaUrl), cardsOf(built, sidebar))
  }

  /**
   * Names the card of the page VitePress is rendering and writes the Open Graph
   * and card tags into its head, where the page's title stands alone beside the
   * site's name and its description is the one VitePress writes into its meta
   * description. A page served at its own address also carries a canonical link
   * to that address and its structured data, typed as the site itself on the
   * front page and as an article of the site on every other page, whereas the
   * page met at a missing address carries neither. A page the sandbox builds
   * for one visual names that visual's own card.
   *
   * Args:
   *   context: The page as VitePress hands it to the head's transform.
   */
  head({ description, pageData, siteData }: Rendered): HeadConfig[] {
    const { homepage } = this.#cards.kit.facts
    const lifted       = this.#visuals.get(pageData.params?.[LIFTED] as string)
    const page         = lifted ? { ...named(pageData), preview: lifted } : named(pageData)
    const image        = new URL(page.card, homepage).href
    const alt          = page.preview.described(this.#cards.kit)
    const url          = page.address === undefined ? undefined : new URL(page.address, homepage).href
    const article      = url !== undefined && pageData.relativePath !== FRONT_PAGE
    this.#named.set(pageData.relativePath, page)

    const properties = {
      'og:description'  : description,
      'og:image'        : image,
      'og:image:alt'    : alt,
      'og:image:height' : String(PREVIEW.height),
      'og:image:type'   : RENDITIONS.card.type,
      'og:image:width'  : String(PREVIEW.width),
      'og:locale'       : siteData.lang.replace('-', '_'),
      'og:site_name'    : siteData.title,
      'og:title'        : pageData.title,
      'og:type'         : article ? 'article' : 'website',
      ...url === undefined ? {} : { 'og:url': url }
    }
    const names = {
      'twitter:card'      : 'summary_large_image',
      'twitter:image'     : image,
      'twitter:image:alt' : alt
    }
    const tags = [...metaTags('property', properties), ...metaTags('name', names)]
    if (url === undefined) return tags

    const site           = { '@type': 'WebSite', name: siteData.title } as const
    const linked: Linked = article
      ? {
          '@context'  : SCHEMA,
          '@type'     : 'Article',
          description : description,
          headline    : pageData.title,
          image       : image,
          isPartOf    : { ...site, url: homepage },
          url         : url
        }
      : { '@context': SCHEMA, ...site, description, url }

    return [
      ...tags,
      ['link', { href: url, rel: 'canonical' }],
      ['script', { type: 'application/ld+json' }, JSON.stringify(linked)]
    ]
  }

  /**
   * Draws the card of the visual whose card stands at `card` under the built
   * site, in the form its extension names, beside the stylesheet `built`
   * reads, through the same cache `write` keeps, reading the stylesheet only
   * where a visual's card stands there.
   *
   * Returns:
   *   The image beside the media type it is served as, or `undefined` where no
   *   visual's card stands there.
   */
  async drawnAt(card: string, built: () => Promise<string>): Promise<{ image: Buffer, type: string } | undefined> {
    const rendition = renditionAt(card)
    if (rendition === undefined) return undefined
    const shown = this.#visuals.entries().find(([key]) => cardOn({ key }, rendition) === card)?.[1]
    return shown && { image: (await this.#cards.drawn(shown, await built(), rendition)).image, type: rendition.type }
  }

  /**
   * Writes every card a page named into `outDir`, beside the touch icon and
   * the tray copy of each visual's card.
   *
   * Raises:
   *   Error: Where a page's head names a card the build did not write.
   */
  async write(outDir: string): Promise<void> {
    const pages = [...this.#named]
    const trays = [...this.#visuals].map(([key, shown]) => [cardOn({ key }, RENDITIONS.tray), shown] as const)
    await this.#cards.write(outDir, new Map([...pages.map(([, page]) => [page.card, page.preview] as const), ...trays]))
    const missing = pages.filter(([, page]) => !this.#cards.wrote(outDir, page.card)).map(([file]) => file)
    if (missing.length > 0) {
      throw new Error(`a page names a card the build did not write: ${missing.join(', ')}`)
    }
  }
}

export function fontPreloads(assets: readonly string[]): HeadConfig[] {
  return assets.filter(asset => PRELOADED.test(asset)).map(href =>
    ['link', { as: 'font', crossorigin: '', href, rel: 'preload', type: 'font/woff2' }])
}

export function siteHead(base: string): HeadConfig[] {
  return [
    ['link', { href: `${base}favicon.svg`, rel: 'icon', type: 'image/svg+xml' }],
    ['link', { href: `${base}${TOUCH_ICON}`, rel: 'apple-touch-icon' }],
    ['meta', { content: PALETTE.toronto, name: 'theme-color' }]
  ]
}
