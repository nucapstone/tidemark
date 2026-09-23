import type { PageData } from 'vitepress'

import { withFrontPage } from './front-page.ts'
import { withClosing }   from './openings.ts'

/**
 * Everything the configuration adds to one page as VitePress renders it, so a
 * page carries no framework option of its own. The front page takes a layout
 * and the rest may take a closing drawing, and no page takes both.
 *
 * Args:
 *   page    : The page VitePress is about to render.
 *   metaUrl : Where the configuration sits, from which the front page reads
 *     the repository.
 */
export function withPageData(
  page    : Pick<PageData, 'frontmatter' | 'relativePath'>,
  metaUrl : string
): Partial<PageData> | undefined {
  return withFrontPage(page, metaUrl) ?? withClosing(page)
}
