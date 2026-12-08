import { type MarkdownRenderer, createMarkdownRenderer, disposeMdItInstance } from 'vitepress'
import { afterAll }                                                           from 'vitest'

import { pagesDir } from '../../../../docs/.vitepress/lib/shared/site/paths.ts'

type Rule = (md: MarkdownRenderer) => void

/**
 * The renderer the site builds, over the pages folder the site reads, carrying
 * only the rules a test names. VitePress keeps one renderer per process and
 * hands it to every later caller, so the one an earlier call left is released
 * before this one is built, and this one once the file ends.
 */
export function renderer(...rules: readonly Rule[]): Promise<MarkdownRenderer> {
  disposeMdItInstance()
  afterAll(disposeMdItInstance)
  return createMarkdownRenderer(pagesDir(import.meta.url), {
    config: md => { for (const rule of rules) rule(md) }
  })
}
