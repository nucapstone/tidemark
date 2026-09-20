import path from 'node:path'

import type { DefaultTheme } from 'vitepress'

import { contentPages }           from '../shared/content-page.ts'
import { SECTIONS, type Section } from '../shared/registries.ts'
import { sectionRoute }           from '../shared/routes.ts'

const OVERVIEW_LABEL = 'Overview'

export function buildNav(sections: readonly Section[] = SECTIONS): DefaultTheme.NavItem[] {
  return sections.map(({ label, slug }) =>
    ({ activeMatch: `^${sectionRoute(slug)}`, link: sectionRoute(slug), text: label }))
}

export function buildSidebar(
  srcDir   : string,
  sections : readonly Section[] = SECTIONS
): DefaultTheme.SidebarMulti {
  return Object.fromEntries(sections.map(({ label, slug }) => [sectionRoute(slug), {
    base  : sectionRoute(slug),
    items : [{
      items : [
        { link: '/', text: OVERVIEW_LABEL },
        ...contentPages(path.join(srcDir, slug)).map(page => ({ link: page.slug, text: page.title }))
      ],
      text  : label
    }]
  }]))
}
