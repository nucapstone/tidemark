import type { DefaultTheme } from 'vitepress'

import type { SectionSlug } from './registries.ts'
import { requireString }    from './require-string.ts'

/**
 * A section's group as the sidebar keys it, under the route every link in it
 * is written relative to.
 */
type Grouped = Extract<DefaultTheme.SidebarMulti[string], { base: string }>

/**
 * The entry every section's sidebar leads with, which links the section's own
 * overview.
 */
export const OVERVIEW = { link: '/', text: 'Overview' } as const satisfies DefaultTheme.SidebarItem

/**
 * The page a section opens on, which is the first its sidebar lists after the
 * overview, as the link a reader follows to it and the page's own title.
 *
 * Args:
 *   sidebar : The sidebar the configuration builds from each page's heading.
 *   section : The section whose opening page is wanted.
 */
export function openerOf(
  sidebar : DefaultTheme.SidebarMulti,
  section : SectionSlug
): { link: string, title: string } {
  const { base, items } = sidebar[sectionRoute(section)] as Grouped
  const opener          = items[0]?.items?.find(item => item.link !== OVERVIEW.link)
  const named           = `the ${section} sidebar lists no page after its overview`
  return { link: `${base}${requireString(opener?.link, named)}`, title: requireString(opener?.text, named) }
}

export const pageRoute = (section: SectionSlug, page: string): string =>
  `${sectionRoute(section)}${page}`

export const sectionPage = (section: SectionSlug, page: string): string =>
  `${section}/${page}.md`

export const sectionRoute = (section: SectionSlug): string => `/${section}/`
