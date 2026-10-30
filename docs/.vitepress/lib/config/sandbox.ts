import type { DefaultTheme, PageData } from 'vitepress'

import { LIFTED, SANDBOX_PAGE, nameOf, titlesOf } from '../shared/sandbox/cabinet.ts'
import { type Visual, readingData }               from '../shared/sandbox/schemas.ts'
import { virtualModules }                         from './virtual.ts'

type Page = Pick<PageData, 'filePath' | 'frontmatter' | 'params' | 'relativePath'>

/**
 * The module holding what the configuration adds to the frontmatter of each
 * page holding a visual the sandbox lists, under that page, which the
 * cabinet imports so each visual draws on the glass as it does on its own
 * page, whichever of the sandbox's pages it stands on.
 */
export const PLACED_MODULE = 'virtual:tidemark-placed.json'

/**
 * A page holding a visual the cabinet draws, as the configuration reads it,
 * built from the file of its own name.
 */
const own = (relativePath: string): Page => ({ filePath: relativePath, frontmatter: {}, relativePath })

/**
 * Everything the configuration adds to one page, where a page lifting one
 * visual is the sandbox's page at that visual's own address, so it takes what
 * the sandbox's page takes under the visual's name.
 *
 * Args:
 *   page    : The page VitePress is about to render.
 *   adding  : What the configuration adds to any one page.
 *   visuals : Every visual the site places.
 *   sidebar : The sidebar the configuration builds, which names each page.
 */
export function withLifted(
  page    : Page,
  adding  : (page: Page) => Partial<PageData> | undefined,
  visuals : readonly Visual[],
  sidebar : DefaultTheme.SidebarMulti
): Partial<PageData> | undefined {
  const lifted = readingData(visuals).find(visual => visual.key === page.params?.[LIFTED])
  return lifted
    ? { ...adding({ ...page, relativePath: SANDBOX_PAGE }), title: nameOf(lifted, titlesOf(sidebar)) }
    : adding(page)
}

/**
 * What the configuration adds to the frontmatter of each page holding a
 * visual the sandbox lists, under that page.
 *
 * Args:
 *   adding  : What the configuration adds to any one page.
 *   visuals : Every visual the site places.
 */
export const placedOf = (
  adding  : (page: Page) => Partial<PageData> | undefined,
  visuals : readonly Visual[]
): Record<string, Record<string, unknown>> => Object.fromEntries([...new Set(readingData(visuals).map(visual => visual.page))]
  .map(relativePath => [relativePath, adding(own(relativePath))?.frontmatter ?? {}]))

/**
 * Serves `placed`, the frontmatter of each page holding a visual the sandbox
 * lists, as the JSON module `PLACED_MODULE` names, which the build bundles
 * once beside the cabinet.
 */
export const placedModule = (placed: Readonly<Record<string, Readonly<Record<string, unknown>>>>) =>
  virtualModules({ [PLACED_MODULE]: () => JSON.stringify(placed) }, 'tidemark-placed')

/**
 * Names each page the sandbox builds for one visual it lists, by the visual
 * its cabinet lifts there, for the file each of those pages is built from.
 *
 * Args:
 *   visuals: Every visual the site places.
 */
export const routesOf = (visuals: readonly Visual[]): { params: Record<string, string> }[] =>
  readingData(visuals).map(visual => ({ params: { [LIFTED]: visual.key } }))
