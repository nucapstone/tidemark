import type { DefaultTheme } from 'vitepress'

import { RENDITIONS, type Rendition } from '../preview/renditions.ts'
import { FRONT_PAGE }                 from './constants.ts'
import { SECTIONS, type SectionSlug } from './registries.ts'
import { requireString }              from './require-string.ts'

/**
 * A section's group as the sidebar keys it, under the route every link in it
 * is written relative to.
 */
type Grouped = Extract<DefaultTheme.SidebarMulti[string], { base: string }>

/**
 * A page a section lists, as the link a reader follows to it and the page's own
 * title.
 */
export interface Listed {
  link  : string
  title : string
}

/**
 * The entry every section's sidebar leads with, which links the section's own
 * overview.
 */
export const OVERVIEW = { link: '/', text: 'Overview' } as const satisfies DefaultTheme.SidebarItem

/**
 * The address a page is served at beneath the site's base, from the file it is
 * built from, where an index takes its folder's address and every other page
 * drops its extension, as the site serves clean addresses.
 */
export const addressOf = (relativePath: string): string =>
  relativePath.replace(/(^|\/)index\.md$/u, '$1').replace(/\.md$/u, '')

/**
 * The card beside the page built from `relativePath`, under the page's own
 * name, in the form `rendition` names, the card itself unless another is
 * named.
 */
export const cardOf = (relativePath: string, { extension }: Rendition = RENDITIONS.card): string =>
  relativePath.replace(/\.md$/u, extension)

/**
 * The file a page is built from, relative to the pages folder, from the route
 * a link to it writes, where a folder's route reaches its index.
 */
export const fileOf = (route: string): string => `${route.replace(/\/$/u, '/index').slice(1)}.md`

/**
 * The page a section opens on, which is the first its sidebar lists after the
 * overview, or the overview itself in a section holding no other page.
 *
 * Args:
 *   sidebar : The sidebar the configuration builds from each page's heading.
 *   section : The section whose opening page is wanted.
 */
export function openerOf(sidebar: DefaultTheme.SidebarMulti, section: SectionSlug): Listed {
  const [opener] = pagesOf(sidebar, section)
  if (!opener) throw new Error(`the ${section} sidebar lists no page`)
  return opener
}

export const pageRoute = (section: SectionSlug, page: string): string =>
  `${sectionRoute(section)}${page}`

/**
 * Every page a section's sidebar lists after its overview, in the order it
 * lists them, or the overview alone where it lists no other page.
 *
 * Args:
 *   sidebar : The sidebar the configuration builds from each page's heading.
 *   section : The section whose pages are wanted.
 */
export function pagesOf(sidebar: DefaultTheme.SidebarMulti, section: SectionSlug): Listed[] {
  const { base, items } = sidebar[sectionRoute(section)] as Grouped
  const named           = `the ${section} sidebar lists a page with no link or no title`
  const listed          = (items[0]?.items ?? []).map(item => {
    const link = requireString(item.link, named)
    return { link: link === OVERVIEW.link ? base : `${base}${link}`, title: requireString(item.text, named) }
  })
  const pages = listed.filter(({ link }) => link !== base)
  return pages.length > 0 ? pages : listed
}

/**
 * Every page the site builds in the order its bar and its sidebars list them,
 * the front page first, then each section's overview ahead of its pages.
 *
 * Args:
 *   sidebar: The sidebar the configuration builds from each page's heading.
 */
export const readingOrder = (sidebar: DefaultTheme.SidebarMulti): string[] => [...new Set([
  FRONT_PAGE,
  ...SECTIONS.flatMap(({ slug }) => [fileOf(sectionRoute(slug))].concat(pagesOf(sidebar, slug).map(page => fileOf(page.link))))
])]

export const sectionPage = (section: SectionSlug, page: string): string =>
  `${section}/${page}.md`

export const sectionRoute = (section: SectionSlug): string => `/${section}/`
