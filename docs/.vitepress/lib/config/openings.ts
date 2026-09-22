import type { PageData } from 'vitepress'

import { FOCUSES }     from '../shared/paint.ts'
import { sectionPage } from '../shared/routes.ts'

/** The drawings a page may carry, each drawn by the theme rather than written into the page. */
export const OPENINGS = ['two-ways', 'identity', 'coast', 'graph', 'sources'] as const

export type Opening = (typeof OPENINGS)[number]

/**
 * Which page closes on which drawing. A page carries none of this itself, so it
 * still reads as plain Markdown on GitHub's file view. Nothing draws above a
 * page's own first heading, in that a drawing either closes the page or sits
 * inside the section that needs it, which `lib/config/placements.ts` decides.
 *
 * The pages are read from the error sources themselves, so a fifth source
 * reaches the site with its rail rather than without one.
 */
export const CLOSES: Readonly<Record<string, Opening>> = Object.fromEntries(
  FOCUSES.map(focus => [sectionPage('related-work', focus), 'sources'])
)

/** The frontmatter key the theme reads to decide what a page closes on. */
export const CLOSING_KEY = 'closing'

/**
 * Marks a page with the drawing it closes on, which the theme draws under the
 * page's own last words.
 *
 * Args:
 *   page : The page VitePress is about to render.
 */
export function withClosing(
  page: Pick<PageData, 'frontmatter' | 'relativePath'>
): Partial<PageData> | undefined {
  const closing = CLOSES[page.relativePath]
  return closing ? { frontmatter: { ...page.frontmatter, [CLOSING_KEY]: closing } } : undefined
}
