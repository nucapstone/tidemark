import type { PageData } from 'vitepress'

import { SPLASH }      from '../shared/site/constants.ts'
import { sectionPage } from '../shared/site/routes.ts'

/**
 * What each wide page takes beside its own frontmatter: no On This Page column
 * and no On This Page list in the bar a narrow window shows, and for the
 * Reproduce overview the class the layout's rules for a splash read.
 */
const LAYOUT: Readonly<Record<string, Record<string, unknown>>> = {
  [sectionPage('background', 'talk')] : { aside: false, outline: false },
  [sectionPage('reproduce', 'index')] : { aside: false, outline: false, pageClass: SPLASH }
}

/**
 * Gives pages whose layout needs the full column beside the sidebar no On This
 * Page column and no On This Page list in the bar a narrow window shows,
 * through the `aside` and `outline` keys VitePress reads, and gives the page
 * opening on a splash the class its layout rules read, leaving every other
 * page as written.
 *
 * Args:
 *   page: The page VitePress is about to render.
 */
export function withSplash(
  page: Pick<PageData, 'frontmatter' | 'relativePath'>
): Partial<PageData> | undefined {
  const added = LAYOUT[page.relativePath]
  return added ? { frontmatter: { ...page.frontmatter, ...added } } : undefined
}
