import type { DefaultTheme } from 'vitepress'
import { capitalize }        from 'vue'

import type { Rendition }                         from '../preview/renditions.ts'
import { FRONT_PAGE, SITE_TITLE }                 from '../site/constants.ts'
import { SECTIONS }                               from '../site/registries.ts'
import { addressOf, cardOf, fileOf, sectionPage } from '../site/routes.ts'
import type { Stamped, Visual }                   from './schemas.ts'

/**
 * One drawer of the sandbox's cabinet, holding the visuals that read data on
 * the pages of one part of the site, under the part's name.
 */
export interface Drawer {
  key     : string
  name    : string
  visuals : readonly Stamped[]
}

/**
 * The part of the site the front page stands in, ahead of every section.
 */
const FRONT = { label: 'The Front Page', slug: 'front' } as const
/**
 * The parameter naming the visual a page of the sandbox lifts, which the file
 * its pages are built from is named for, as VitePress names a dynamic route.
 */
export const LIFTED = 'visual'
/**
 * The page the sandbox's cabinet stands on, beside the file each page lifting
 * one visual is built from, which VitePress builds once for each visual the
 * sandbox lists.
 */
export const SANDBOX_PAGE  = sectionPage('reproduce', 'sandbox/index')
export const SANDBOX_ROUTE = sectionPage('reproduce', `sandbox/[${LIFTED}]`)

/**
 * The part of the site a page stands in, the front page's own or the section
 * whose folder holds it.
 */
const partOf = (page: string): string => page === FRONT_PAGE ? FRONT.slug : page.split('/')[0]!

/**
 * The preview card the page the sandbox builds for one visual names, as its
 * path under the built site in the form `rendition` names, the card itself
 * unless another is named, whose tray copy stands as the visual's picture in
 * its drawer's tray.
 */
export const cardOn = (visual: Pick<Visual, 'key'>, rendition?: Rendition): string =>
  cardOf(liftedOn(visual), rendition)

/**
 * Describes what a visual's card shows, for a reader who cannot see it.
 *
 * Args:
 *   name   : The name the visual goes by.
 *   part   : The part of the site it stands in.
 *   visual : The visual.
 */
export const describedAs = (name: string, part: string, visual: Stamped): string =>
  `${name}, a visual of ${SITE_TITLE}'s ${part} drawn from ${visual.data.join(' and ')}, beside the Earth `
    + 'at dawn over the Gulf of Maine under the satellite, struck with the commit, the data, and the release it is built from'

/**
 * The visuals the cabinet holds, one drawer for each part of the site holding
 * any, the front page first and each section in the order the bar lists them,
 * each drawer's visuals in the order a reader meets them.
 *
 * Args:
 *   visuals: The visuals that read data, in the order a reader meets them.
 */
export const drawersOf = (visuals: readonly Stamped[]): Drawer[] => [FRONT, ...SECTIONS]
  .map(({ label, slug }) => ({ key: slug, name: label, visuals: visuals.filter(each => partOf(each.page) === slug) }))
  .filter(drawer => drawer.visuals.length > 0)

/**
 * The address the sandbox serves a visual lifted onto its glass at, beneath
 * the site's base.
 */
export const liftedAt = (visual: Pick<Visual, 'key'>): string => `/${addressOf(liftedOn(visual))}`

/**
 * The page the sandbox builds for one visual it lists, as VitePress names it.
 */
export const liftedOn = (visual: Pick<Visual, 'key'>): string => SANDBOX_ROUTE.replace(`[${LIFTED}]`, visual.key)

/**
 * The name a visual goes by: the heading it stands under, or its page's title
 * where it stands under none, followed by its drawing's name where the drawing
 * is of what that heading names, as a table's plate is, so no two visuals share
 * one name.
 *
 * Args:
 *   visual : The visual.
 *   titles : Each page's title, as `titlesOf` reads them.
 */
export function nameOf(visual: Visual, titles: ReadonlyMap<string, string>): string {
  const named = visual.section ?? titles.get(visual.page) ?? visual.key
  return visual.of === undefined ? named : `${named}’s ${capitalize(visual.key)}`
}

/**
 * The name of the part of the site a visual stands in.
 */
export const partNameOf = (visual: Visual): string =>
  [FRONT, ...SECTIONS].find(({ slug }) => slug === partOf(visual.page))!.label

/**
 * Where a visual stands, as the part of the site and the page's title, the
 * part alone where the page's title is the part's own.
 *
 * Args:
 *   visual : The visual.
 *   titles : Each page's title, as `titlesOf` reads them.
 */
export function placeOf(visual: Visual, titles: ReadonlyMap<string, string>): string {
  const part  = partNameOf(visual)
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
