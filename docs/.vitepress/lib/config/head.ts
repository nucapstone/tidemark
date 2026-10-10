import type { DefaultTheme, HeadConfig, TransformContext } from 'vitepress'

import { preloaded }         from '../shared/identity/faces.ts'
import { PALETTE }           from '../shared/palette.ts'
import { Cards, TOUCH_ICON } from '../shared/preview/cards.ts'
import { type Named, named } from '../shared/preview/naming.ts'
import { PREVIEW }           from '../shared/preview/schemas.ts'
import { pagesDir }          from '../shared/site/paths.ts'
import { sectionOpenings }   from './reading.ts'

const PRELOADED = preloaded()

/**
 * Every page's preview card, which names a page's card and writes its tags
 * into the page's head as the site renders the page, then writes every card
 * the pages named into the built site once they are all rendered.
 */
export class Previews {
  readonly #cards    : Cards
  readonly #named    = new Map<string, Named>()
  readonly #openings : ReadonlyMap<string, string>

  constructor(openings: ReadonlyMap<string, string>, cards: Cards) {
    this.#cards    = cards
    this.#openings = openings
  }

  /**
   * Reads the opening paragraph of every page a section lists, which that
   * page's description takes, beside the cards the repository's kit draws.
   *
   * Args:
   *   metaUrl : Where the configuration sits.
   *   sidebar : The sidebar the configuration builds from each page's heading.
   */
  static async read(metaUrl: string, sidebar: DefaultTheme.SidebarMulti): Promise<Previews> {
    return new Previews(await sectionOpenings(sidebar, pagesDir(metaUrl)), Cards.under(metaUrl))
  }

  /**
   * Names the card of the page VitePress is rendering and writes the Open
   * Graph and card tags into its head, where the page's title stands alone
   * beside the site's name, and its description is its section's question on a
   * section's overview, its opening paragraph on any other page in a section,
   * and the manifest's elsewhere.
   *
   * Args:
   *   context: The page as VitePress hands it to the head's transform.
   */
  head({ pageData, siteData }: Pick<TransformContext, 'pageData' | 'siteData'>): HeadConfig[] {
    const { description, homepage } = this.#cards.kit.facts
    const page                      = named(pageData)
    const image                     = new URL(page.card, homepage).href
    const alt                       = page.preview.described(this.#cards.kit)
    this.#named.set(pageData.relativePath, page)

    const properties = {
      'og:description'  : page.question ?? this.#openings.get(pageData.relativePath) ?? description,
      'og:image'        : image,
      'og:image:alt'    : alt,
      'og:image:height' : String(PREVIEW.height),
      'og:image:type'   : 'image/png',
      'og:image:width'  : String(PREVIEW.width),
      'og:locale'       : siteData.lang.replace('-', '_'),
      'og:site_name'    : siteData.title,
      'og:title'        : pageData.title,
      'og:type'         : 'website',
      ...page.address === undefined ? {} : { 'og:url': new URL(page.address, homepage).href }
    }
    const names = {
      'twitter:card'      : 'summary_large_image',
      'twitter:image'     : image,
      'twitter:image:alt' : alt
    }

    return [
      ...Object.entries(properties).map(([property, content]): HeadConfig => ['meta', { content, property }]),
      ...Object.entries(names).map(([name, content]): HeadConfig => ['meta', { content, name }])
    ]
  }

  /**
   * Writes every card a page named into `outDir`, beside the touch icon.
   *
   * Raises:
   *   Error: Where a page's head names a card the build did not write.
   */
  async write(outDir: string): Promise<void> {
    const pages = [...this.#named]
    await this.#cards.write(outDir, new Map(pages.map(([, page]) => [page.card, page.preview])))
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
