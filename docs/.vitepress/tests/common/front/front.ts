import type { DefaultTheme } from 'vitepress'

import { clonedOf, withClone } from '../../../lib/config/clone.ts'
import { frontPage }           from '../../../lib/config/front-page.ts'
import { buildSidebar }        from '../../../lib/config/navigation.ts'
import { buildPlates }         from '../../../lib/config/plates.ts'
import { pagesDir }            from '../../../lib/shared/site/paths.ts'

/**
 * What `useData` hands a component on the front page, meaning the page's
 * frontmatter and the theme's sidebar, each built by the configuration's own
 * functions from the site's own pages.
 */
export interface Site {
  frontmatter : Record<string, unknown>
  sidebar     : DefaultTheme.SidebarMulti
}

/**
 * The commands the figure of a fresh clone shows, rendered once as the
 * configuration renders them.
 */
export const cloned = await clonedOf(import.meta.url, pagesDir(import.meta.url))
/**
 * The sidebar the configuration builds from the site's own pages.
 */
export const sidebar = await buildSidebar(pagesDir(import.meta.url))
/**
 * Each section's plate, read once as the configuration reads them.
 */
export const plates = await buildPlates(sidebar, pagesDir(import.meta.url))
/**
 * The frontmatter the configuration gives the Data overview, which
 * carries the commands its figure of a fresh clone shows.
 */
export const overview = withClone({ frontmatter: {}, relativePath: 'data/index.md' }, cloned)!.frontmatter!

export function built(): Site {
  return { frontmatter: frontPage(import.meta.url, plates), sidebar }
}
