import type { DefaultTheme } from 'vitepress'

import { clonedOf }     from '../../../../docs/.vitepress/lib/config/clone.ts'
import { creditedOf }   from '../../../../docs/.vitepress/lib/config/credits.ts'
import { frontPage }    from '../../../../docs/.vitepress/lib/config/front-page.ts'
import { buildSidebar } from '../../../../docs/.vitepress/lib/config/navigation.ts'
import { buildPlates }  from '../../../../docs/.vitepress/lib/config/plates.ts'
import { withPlaced }   from '../../../../docs/.vitepress/lib/config/placements.ts'
import { Unpacking }    from '../../../../docs/.vitepress/lib/shared/data/unpack.ts'
import { pagesDir }     from '../../../../docs/.vitepress/lib/shared/site/paths.ts'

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
 * The tars the figure of a fresh clone and the replay's seed unpack, at the
 * pace each plays them.
 */
export const unpacking = new Unpacking(cloned.tars)
/**
 * What the Credits of the Data overview read, rendered once as the
 * configuration renders it.
 */
export const credited = await creditedOf(pagesDir(import.meta.url))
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
 * carries the commands its figure of a fresh clone shows and what its Credits
 * read.
 */
export const overview = withPlaced({ frontmatter: {}, relativePath: 'data/index.md' }, { clone: cloned, credits: credited })!.frontmatter!

export function built(): Site {
  return { frontmatter: frontPage(import.meta.url, plates), sidebar }
}
