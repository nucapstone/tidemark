import type { DefaultTheme, PageData } from 'vitepress'

import type { Plates }                     from '../shared/front/plate/schemas.ts'
import { withFrontPage }                   from './front-page.ts'
import { withClosing }                     from './openings.ts'
import { type Reads, readsOf, withPlaced } from './placements.ts'
import { buildPlates }                     from './plates.ts'
import { sectionDescriptions }             from './reading.ts'
import { withSplash }                      from './splash.ts'

export type Page = Pick<PageData, 'filePath' | 'frontmatter' | 'params' | 'relativePath'>

/**
 * Everything the configuration adds to one page as VitePress renders it, so a
 * page carries no framework option of its own. The front page takes a layout,
 * a page placing a drawing that reads the repository takes what each such
 * drawing reads, the page opening on a splash takes no On This Page and the
 * class its layout reads on top of those reads, and the rest may take a
 * closing drawing. A page given a description takes it in place of the
 * site's, which VitePress then writes into the page's head.
 *
 * Args:
 *   page        : The page VitePress is about to render.
 *   metaUrl     : Where the configuration sits, from which the front page reads
 *     the repository.
 *   plates      : Each section's plate, which the front page shows.
 *   reads       : What each drawing placed on a page reads, under its name.
 *   description : The page's own description, where it takes one.
 */
export function withPageData(
  page         : Page,
  metaUrl      : string,
  plates       : Plates,
  reads        : Reads,
  description? : string
): Partial<PageData> | undefined {
  const placed = withPlaced(page, reads)
  const added  = withFrontPage(page, metaUrl, plates) ?? withSplash({ ...page, ...placed }) ?? placed
              ?? withClosing(page)
  return description === undefined ? added : { ...added, description }
}

/**
 * What the configuration adds to any one page, with each section's plate,
 * which the front page shows, what each drawing placed on a page reads, and
 * the description of every page in a section each read once.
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
  const reads        = await readsOf(metaUrl, srcDir)
  const descriptions = await sectionDescriptions(sidebar, srcDir)
  return page => withPageData(page, metaUrl, plates, reads, descriptions.get(page.relativePath))
}
