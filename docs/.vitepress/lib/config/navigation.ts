import path from 'node:path'

import type { DefaultTheme, MarkdownRenderer } from 'vitepress'

import { contentPages, pageTitle } from '../shared/site/content-page.ts'
import { FOCUSES }                 from '../shared/drawing/paint.ts'
import { SECTIONS, type Section }  from '../shared/site/registries.ts'
import { OVERVIEW, sectionRoute }  from '../shared/site/routes.ts'
import { rendering }               from './rendering.ts'
import { ALL_SOURCES }             from './sources.ts'

type Named = Pick<Section, 'label' | 'slug'>

/**
 * The pages a section leads with, for a section whose reading order is a fact
 * of its own rather than the order its filenames happen to fall in.
 * `findings` opens on the summary that answers the question, then reads which
 * passes cover each gauge ahead of the offsets and the statistics, and the
 * jumps after the two they bear on, then the corrections tried and set aside,
 * `data` follows the data from the station catalog through each gauge's series
 * to the satellite passes, ahead of the records each service answers in,
 * `studies` reads the four sources in the order their table numbers them,
 * behind the page that sets all four side by side, and `reproduce` reads the
 * commands and the tasks between setting up a clone and changing it.
 */
const LEADING: Partial<Record<Section['slug'], readonly string[]>> = {
  data      : ['stations', 'series', 'swot', 'records'],
  findings  : ['summary', 'coverage', 'offsets', 'statistics', 'jumps', 'corrections'],
  reproduce : ['clone', 'commands', 'tasks', 'gates'],
  studies   : [ALL_SOURCES, ...FOCUSES]
}

export function buildNav(sections: readonly Named[] = SECTIONS): DefaultTheme.NavItem[] {
  return sections.map(({ label, slug }) =>
    ({ activeMatch: `^${sectionRoute(slug)}`, link: sectionRoute(slug), text: label }))
}

/**
 * The entries a section's sidebar group lists, its overview ahead of each page
 * titled by its own first heading, or the overview alone under its own heading
 * where the section holds no other page.
 */
function entriesOf(
  directory : string,
  md        : MarkdownRenderer,
  slug      : Section['slug']
): DefaultTheme.SidebarItem[] {
  const pages = contentPages(directory, md, LEADING[slug])
    .map(page => ({ link: page.slug, text: page.title }))
  return pages.length > 0
    ? [OVERVIEW, ...pages]
    : [{ ...OVERVIEW, text: pageTitle(path.join(directory, 'index.md'), md) }]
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
    items : [{ items: entriesOf(path.join(srcDir, slug), md, slug), text: label }]
  }])))
}
