import type { DefaultTheme, PageData } from 'vitepress'

import type { Plates }          from '../shared/front/plate/schemas.ts'
import type { Cloned, Readers } from '../shared/site/content-schemas.ts'
import { docsDir }              from '../shared/site/paths.ts'
import { clonedOf, withClone }  from './clone.ts'
import { withFrontPage }        from './front-page.ts'
import { readersOf, withKit }   from './kit.ts'
import { withClosing }          from './openings.ts'
import { buildPlates }          from './plates.ts'
import { sectionDescriptions }  from './reading.ts'

export type Page = Pick<PageData, 'filePath' | 'frontmatter' | 'params' | 'relativePath'>

/**
 * Everything the configuration adds to one page as VitePress renders it, so a
 * page carries no framework option of its own. The front page takes a layout,
 * the Data overview takes what its figure of a fresh clone reads, the catalog
 * of the kit takes the modules reading each piece, and the rest may take a
 * closing drawing, no page taking two of them. A page given a description
 * takes it in place of the site's, which VitePress then writes into the page's
 * head.
 *
 * Args:
 *   page        : The page VitePress is about to render.
 *   metaUrl     : Where the configuration sits, from which the front page reads
 *     the repository.
 *   plates      : Each section's plate, which the front page shows.
 *   cloned      : The commands the figure of a fresh clone shows.
 *   readers     : The modules reading each piece of the kit.
 *   description : The page's own description, where it takes one.
 */
export function withPageData(
  page         : Page,
  metaUrl      : string,
  plates       : Plates,
  cloned       : Cloned,
  readers      : Readers,
  description? : string
): Partial<PageData> | undefined {
  const added = withFrontPage(page, metaUrl, plates) ?? withClone(page, cloned) ?? withKit(page, readers) ?? withClosing(page)
  return description === undefined ? added : { ...added, description }
}

/**
 * What the configuration adds to any one page, with each section's plate,
 * which the front page shows, read once, the commands the figure of a fresh
 * clone shows rendered once, as the site renders a code block, and the modules
 * reading each piece of the kit and the description of every page in a section
 * each read once.
 *
 * Args:
 *   metaUrl : Where the configuration sits.
 *   srcDir  : The folder the site's pages sit in.
 *   sidebar : The sidebar the configuration builds from each page's heading.
 */
export async function pageData(
  metaUrl : string,
  srcDir  : string,
  sidebar : DefaultTheme.SidebarMulti
): Promise<(page: Page) => Partial<PageData> | undefined> {
  const plates       = await buildPlates(sidebar, srcDir)
  const cloned       = await clonedOf(metaUrl, srcDir)
  const readers      = await readersOf(docsDir(metaUrl))
  const descriptions = await sectionDescriptions(sidebar, srcDir)
  return page => withPageData(page, metaUrl, plates, cloned, readers, descriptions.get(page.relativePath))
}
