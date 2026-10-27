import type { DefaultTheme } from 'vitepress'

import { FRONT_PAGE }        from '../site/constants.ts'
import { SECTIONS }          from '../site/registries.ts'
import { addressOf, fileOf } from '../site/routes.ts'
import type { Visual }       from './schemas.ts'

/**
 * One drawer of the sandbox's cabinet, holding the visuals that read data on
 * the pages of one part of the site, under the part's name.
 */
export interface Drawer {
  key     : string
  name    : string
  visuals : readonly Visual[]
}

/**
 * The part of the site the front page stands in, ahead of every section.
 */
const FRONT = { label: 'The Front Page', slug: 'front' } as const

/**
 * The part of the site a page stands in, the front page's own or the section
 * whose folder holds it.
 */
const partOf = (page: string): string => page === FRONT_PAGE ? FRONT.slug : page.split('/')[0]!

/**
 * The visuals the cabinet holds, one drawer for each part of the site holding
 * any, the front page first and each section in the order the bar lists them,
 * each drawer's visuals in the order a reader meets them.
 *
 * Args:
 *   visuals: The visuals that read data, in the order a reader meets them.
 */
export const drawersOf = (visuals: readonly Visual[]): Drawer[] => [FRONT, ...SECTIONS]
  .map(({ label, slug }) => ({ key: slug, name: label, visuals: visuals.filter(each => partOf(each.page) === slug) }))
  .filter(drawer => drawer.visuals.length > 0)

/**
 * The name a visual goes by: the heading it stands under, or its page's title
 * where it stands under none.
 *
 * Args:
 *   visual : The visual.
 *   titles : Each page's title, as `titlesOf` reads them.
 */
export const nameOf = (visual: Visual, titles: ReadonlyMap<string, string>): string =>
  visual.section ?? titles.get(visual.page) ?? visual.key

/**
 * Where a visual stands, as the part of the site and the page's title, the
 * part alone where the page's title is the part's own.
 *
 * Args:
 *   visual : The visual.
 *   titles : Each page's title, as `titlesOf` reads them.
 */
export function placeOf(visual: Visual, titles: ReadonlyMap<string, string>): string {
  const part  = [FRONT, ...SECTIONS].find(({ slug }) => slug === partOf(visual.page))!.label
  const title = titles.get(visual.page) ?? part
  return title === part ? part : `${part} · ${title}`
}

/**
 * The address of the section a visual stands in on its own page, or of the
 * page where it stands under no heading.
 */
export const routeOf = (visual: Visual): string =>
  `/${addressOf(visual.page)}${visual.anchor === undefined ? '' : `#${visual.anchor}`}`

/**
 * Each page's title under the file it is built from, as the sidebar lists it,
 * a section's overview named as its section and the front page as the front
 * page.
 *
 * Args:
 *   sidebar: The sidebar the configuration builds.
 */
export function titlesOf(sidebar: DefaultTheme.SidebarMulti): Map<string, string> {
  const listed = Object.values(sidebar).flatMap(group => 'base' in group
    ? group.items.flatMap(({ items = [], text }) => items.map(page => page.link === '/'
      ? [fileOf(group.base), text]
      : [fileOf(`${group.base}${page.link}`), page.text]))
    : [])
  return new Map([[FRONT_PAGE, FRONT.label], ...listed as [string, string][]])
}
