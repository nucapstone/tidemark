import type { DefaultTheme, PageData } from 'vitepress'

import { LIFTED, SANDBOX_PAGE, nameOf, titlesOf } from '../shared/sandbox/cabinet.ts'
import { type Visual, readingData }               from '../shared/sandbox/schemas.ts'
import { PLACED_KEY, SANDBOX }                    from '../shared/site/content-schemas.ts'
import { PLACED }                                 from './placements.ts'

type Page = Pick<PageData, 'filePath' | 'frontmatter' | 'params' | 'relativePath'>

/**
 * A page holding a visual the cabinet draws, as the configuration reads it,
 * built from the file of its own name.
 */
const own = (relativePath: string): Page => ({ filePath: relativePath, frontmatter: {}, relativePath })

/**
 * Everything the configuration adds to one page, where the page the
 * sandbox's cabinet stands on also carries what the configuration adds to
 * each page holding a visual the cabinet draws, under that page, so each
 * visual draws on the glass as it does on its own page. A page lifting one
 * visual is the sandbox's page at that visual's own address, so it takes what
 * the sandbox's page takes under the visual's name.
 *
 * Args:
 *   page    : The page VitePress is about to render.
 *   adding  : What the configuration adds to any one page.
 *   visuals : Every visual the site places.
 *   sidebar : The sidebar the configuration builds, which names each page.
 */
export function withPlaced(
  page    : Page,
  adding  : (page: Page) => Partial<PageData> | undefined,
  visuals : readonly Visual[],
  sidebar : DefaultTheme.SidebarMulti
): Partial<PageData> | undefined {
  const listed = readingData(visuals)
  const lifted = listed.find(visual => visual.key === page.params?.[LIFTED])
  const added  = adding(lifted ? { ...page, relativePath: SANDBOX_PAGE } : page)
  if (!PLACED[page.filePath]?.some(placement => placement.draw === SANDBOX)) return added
  const placed = Object.fromEntries([...new Set(listed.map(visual => visual.page))]
    .map(relativePath => [relativePath, adding(own(relativePath))?.frontmatter ?? {}]))
  return {
    ...added,
    ...lifted && { title: nameOf(lifted, titlesOf(sidebar)) },
    frontmatter: { ...page.frontmatter, ...added?.frontmatter, [PLACED_KEY]: placed }
  }
}

/**
 * Names each page the sandbox builds for one visual it lists, by the visual
 * its cabinet lifts there, for the file each of those pages is built from.
 *
 * Args:
 *   visuals: Every visual the site places.
 */
export const routesOf = (visuals: readonly Visual[]): { params: Record<string, string> }[] =>
  readingData(visuals).map(visual => ({ params: { [LIFTED]: visual.key } }))
