import type { PageData } from 'vitepress'

import { SPLASH }      from '../shared/site/constants.ts'
import { sectionPage } from '../shared/site/routes.ts'

/**
 * What the page opening on a splash takes beside its own frontmatter.
 */
const SPLASHED    = { aside: false, outline: false, pageClass: SPLASH } as const
/**
 * The page opening on a splash, the Reproduce overview, which opens on its
 * walkthrough.
 */
const SPLASH_PAGE = sectionPage('reproduce', 'index')

/**
 * Gives the page opening on a splash no On This Page column and no On This
 * Page list in the bar a narrow window shows, through the `aside` and
 * `outline` keys VitePress reads, and the class the layout's rules for a
 * splash read, which hide the sidebar until the reader brings it over,
 * through `pageClass`, leaving every other page as written.
 *
 * Args:
 *   page: The page VitePress is about to render.
 */
export function withSplash(
  page: Pick<PageData, 'frontmatter' | 'relativePath'>
): Partial<PageData> | undefined {
  return page.relativePath === SPLASH_PAGE
    ? { frontmatter: { ...page.frontmatter, ...SPLASHED } }
    : undefined
}
