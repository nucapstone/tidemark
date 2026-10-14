import path from 'node:path'

import type { DefaultTheme } from 'vitepress'

import { contentPages }           from '../shared/site/content-page.ts'
import { FOCUSES }                from '../shared/drawing/paint.ts'
import { SECTIONS, type Section } from '../shared/site/registries.ts'
import { OVERVIEW, sectionRoute } from '../shared/site/routes.ts'
import { rendering }              from './rendering.ts'
import { ALL_SOURCES }            from './sources.ts'

type Named = Pick<Section, 'label' | 'slug'>

/**
 * The pages a section leads with, for a section whose reading order is a fact
 * of its own rather than the order its filenames happen to fall in.
 * `related-work` reads the four sources in the order the drawing numbers them,
 * behind the page that sets all four side by side, and `sources` reads the
 * catalog before the gauges it keeps.
 */
const LEADING: Partial<Record<Section['slug'], readonly string[]>> = {
  'related-work' : [ALL_SOURCES, ...FOCUSES],
  sources        : ['stations', 'coverage']
}

export function buildNav(sections: readonly Named[] = SECTIONS): DefaultTheme.NavItem[] {
  return sections.map(({ label, slug }) =>
    ({ activeMatch: `^${sectionRoute(slug)}`, link: sectionRoute(slug), text: label }))
}

/**
 * Builds one sidebar group per section from its pages' own first headings,
 * read through a renderer `rendering` releases after.
 *
 * Args:
 *   srcDir   : The folder the site's pages sit in.
 *   sections : The sections to build a group for.
 */
export function buildSidebar(
  srcDir   : string,
  sections : readonly Named[] = SECTIONS
): Promise<DefaultTheme.SidebarMulti> {
  return rendering(srcDir, md => Object.fromEntries(sections.map(({ label, slug }) => [sectionRoute(slug), {
    base  : sectionRoute(slug),
    items : [{
      text  : label,
      items : [
        OVERVIEW,
        ...contentPages(path.join(srcDir, slug), md, LEADING[slug])
          .map(page => ({ link: page.slug, text: page.title }))
      ]
    }]
  }])))
}
