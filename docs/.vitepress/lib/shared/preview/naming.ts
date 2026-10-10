import type { PageData } from 'vitepress'

import { PALETTE, SERIES } from '../palette.ts'
import { FRONT_PAGE }      from '../site/constants.ts'
import { SECTIONS }        from '../site/registries.ts'
import { requireString }   from '../site/require-string.ts'
import { addressOf }       from '../site/routes.ts'
import { Previewed }       from './preview.ts'

/**
 * The card a page names, as its path under the built site, beside what the
 * card shows, the address the page is served at beneath the site's base, and,
 * on a section's overview, the question the section answers.
 */
export interface Named {
  card      : string
  preview   : Previewed
  address  ?: string
  question ?: string
}

/**
 * The card beside the page built from `relativePath`, under the page's own
 * name.
 */
const cardOf = (relativePath: string): string => relativePath.replace(/\.md$/u, '.png')
/**
 * The card the front page names, which the not-found page names as well.
 */
export const FRONT_CARD = cardOf(FRONT_PAGE)

/**
 * Names the card the page VitePress is rendering takes, the section card beside
 * a page in a section, counting the section's place in the order the site
 * registers the sections and coloring it with the palette's series at that
 * place, and the front page's base card otherwise. The not-found page is
 * served at every missing address, so it names no address of its own.
 */
export function named(page: Pick<PageData, 'isNotFound' | 'relativePath' | 'title'>): Named {
  const { isNotFound, relativePath, title } = page
  if (isNotFound) return { card: FRONT_CARD, preview: new Previewed(title) }
  const address = addressOf(relativePath)
  const section = SECTIONS.find(({ slug }) => relativePath.startsWith(`${slug}/`))
  if (!section) return { address, card: FRONT_CARD, preview: new Previewed(title) }
  const place = SECTIONS.indexOf(section) + 1
  const hue   = requireString(PALETTE[SERIES[place - 1]!], `the palette's series has no color at ${place}`)

  return {
    address,
    card    : cardOf(relativePath),
    preview : new Previewed(title, { hue, label: section.label, place, total: SECTIONS.length }),
    ...relativePath === `${section.slug}/${FRONT_PAGE}` ? { question: `${section.asks}?` } : {}
  }
}
