import type { PageData } from 'vitepress'

import type { Opening } from '../shared/content-schemas.ts'
import { SOURCES }      from './sources.ts'

/**
 * Which page closes on which drawing, read from the error sources themselves.
 * A drawing either closes a page or sits in a section, which
 * `lib/config/placements.ts` decides.
 */
export const CLOSES: Readonly<Record<string, Opening>> = Object.fromEntries(
  SOURCES.map(source => [source.file, 'sources'])
)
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
