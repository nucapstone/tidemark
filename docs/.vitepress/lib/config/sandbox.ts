import type { PageData } from 'vitepress'

import { type Visual, readingData } from '../shared/sandbox/schemas.ts'
import { PLACED_KEY, SANDBOX }      from '../shared/site/content-schemas.ts'
import { PLACED }                   from './placements.ts'

type Page = Pick<PageData, 'frontmatter' | 'relativePath'>

/**
 * Everything the configuration adds to one page, where the page the
 * sandbox's cabinet stands on also carries what the configuration adds to
 * each page holding a visual the cabinet draws, under that page, so each
 * visual draws on the glass as it does on its own page.
 *
 * Args:
 *   page    : The page VitePress is about to render.
 *   adding  : What the configuration adds to any one page.
 *   visuals : Every visual the site places.
 */
export function withPlaced(
  page    : Page,
  adding  : (page: Page) => Partial<PageData> | undefined,
  visuals : readonly Visual[]
): Partial<PageData> | undefined {
  const added = adding(page)
  if (!PLACED[page.relativePath]?.some(placement => placement.draw === SANDBOX)) return added
  const placed = Object.fromEntries([...new Set(readingData(visuals).map(visual => visual.page))]
    .map(relativePath => [relativePath, adding({ frontmatter: {}, relativePath })?.frontmatter ?? {}]))
  return { ...added, frontmatter: { ...page.frontmatter, ...added?.frontmatter, [PLACED_KEY]: placed } }
}
