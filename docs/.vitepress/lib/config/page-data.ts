import type { DefaultTheme, PageData } from 'vitepress'

import type { Plates }          from '../shared/front/plate/schemas.ts'
import type { Cloned }          from '../shared/site/content-schemas.ts'
import { pagesDir }             from '../shared/site/paths.ts'
import { SECTIONS }             from '../shared/site/registries.ts'
import { fileOf, sectionRoute } from '../shared/site/routes.ts'
import { clonedOf, withClone }  from './clone.ts'
import { withFrontPage }        from './front-page.ts'
import { withClosing }          from './openings.ts'
import { sectionOpenings }      from './reading.ts'

type Page = Pick<PageData, 'frontmatter' | 'relativePath'>

/**
 * Reads the description of every page in a section, under the file each page is
 * built from, meaning the section's question on its overview and the page's
 * opening paragraph on every other page.
 *
 * Args:
 *   sidebar : The sidebar the configuration builds from each page's heading.
 *   srcDir  : The folder the site's pages sit in.
 */
async function sectionDescriptions(
  sidebar : DefaultTheme.SidebarMulti,
  srcDir  : string
): Promise<ReadonlyMap<string, string>> {
  const questions = SECTIONS.map(({ asks, slug }): [string, string] =>
    [fileOf(sectionRoute(slug)), `${asks}?`])
  return new Map([...questions, ...await sectionOpenings(sidebar, srcDir)])
}

/**
 * Everything the configuration adds to one page as VitePress renders it, so a
 * page carries no framework option of its own. The front page takes a layout,
 * the Data overview takes what its figure of a fresh clone reads, and
 * the rest may take a closing drawing, no page taking two of them. A page given
 * a description takes it in place of the site's, which VitePress then writes
 * into the page's head.
 *
 * Args:
 *   page        : The page VitePress is about to render.
 *   metaUrl     : Where the configuration sits, from which the front page reads
 *     the repository.
 *   plates      : Each section's plate, which the front page shows.
 *   cloned      : The commands the figure of a fresh clone shows.
 *   description : The page's own description, where it takes one.
 */
export function withPageData(
  page         : Page,
  metaUrl      : string,
  plates       : Plates,
  cloned       : Cloned,
  description? : string
): Partial<PageData> | undefined {
  const added = withFrontPage(page, metaUrl, plates) ?? withClone(page, cloned) ?? withClosing(page)
  return description === undefined ? added : { ...added, description }
}

/**
 * The transform the configuration hands VitePress, with the commands the
 * figure of a fresh clone shows rendered once, as the site renders a code
 * block, and the description of every page in a section read once.
 *
 * Args:
 *   metaUrl : Where the configuration sits.
 *   sidebar : The sidebar the configuration builds from each page's heading.
 *   plates  : Each section's plate, which the front page shows.
 */
export async function pageData(
  metaUrl : string,
  sidebar : DefaultTheme.SidebarMulti,
  plates  : Plates
): Promise<(page: Page) => Partial<PageData> | undefined> {
  const srcDir       = pagesDir(metaUrl)
  const cloned       = await clonedOf(metaUrl, srcDir)
  const descriptions = await sectionDescriptions(sidebar, srcDir)
  return page => withPageData(page, metaUrl, plates, cloned, descriptions.get(page.relativePath))
}
