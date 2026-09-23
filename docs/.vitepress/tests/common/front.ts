import type { DefaultTheme } from 'vitepress'

import { frontPage }    from '../../lib/config/front-page.ts'
import { buildSidebar } from '../../lib/config/navigation.ts'
import { pagesDir }     from '../../lib/shared/paths.ts'

/**
 * What `useData` hands a component on the front page, meaning the page's
 * frontmatter and the theme's sidebar, each built by the configuration's own
 * functions from the site's own pages.
 */
export interface Site {
  frontmatter : Record<string, unknown>
  sidebar     : DefaultTheme.SidebarMulti
}

export async function built(): Promise<Site> {
  return { frontmatter: frontPage(import.meta.url), sidebar: await buildSidebar(pagesDir(import.meta.url)) }
}
