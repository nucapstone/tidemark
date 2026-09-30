import type { PageData } from 'vitepress'

import { pagesDir }                  from '../shared/site/paths.ts'
import { setupBlock, withFrontPage } from './front-page.ts'
import { withClosing }               from './openings.ts'

type Page = Pick<PageData, 'frontmatter' | 'relativePath'>

/**
 * Everything the configuration adds to one page as VitePress renders it, so a
 * page carries no framework option of its own. The front page takes a layout
 * and the rest may take a closing drawing, and no page takes both.
 *
 * Args:
 *   page    : The page VitePress is about to render.
 *   metaUrl : Where the configuration sits, from which the front page reads
 *     the repository.
 *   setup   : The setup page's first code block, which the front page shows.
 */
export function withPageData(page: Page, metaUrl: string, setup: string): Partial<PageData> | undefined {
  return withFrontPage(page, metaUrl, setup) ?? withClosing(page)
}

/**
 * The transform the configuration hands VitePress, with the setup page's first
 * code block rendered once, as the site renders it, for the front page to show.
 *
 * Args:
 *   metaUrl: Where the configuration sits.
 */
export async function pageData(metaUrl: string): Promise<(page: Page) => Partial<PageData> | undefined> {
  const setup = await setupBlock(pagesDir(metaUrl))
  return page => withPageData(page, metaUrl, setup)
}
