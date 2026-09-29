import type { DefaultTheme } from 'vitepress'

import { frontPage, setupBlock } from '../../lib/config/front-page.ts'
import { buildSidebar }          from '../../lib/config/navigation.ts'
import { pagesDir }              from '../../lib/shared/site/paths.ts'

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
 * The setup page's first code block, rendered once as the configuration
 * renders it.
 */
export const setup = await setupBlock(pagesDir(import.meta.url))

export async function built(): Promise<Site> {
  return {
    frontmatter : frontPage(import.meta.url, setup),
    sidebar     : await buildSidebar(pagesDir(import.meta.url))
  }
}
