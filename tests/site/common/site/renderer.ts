import { type MarkdownRenderer, createMarkdownRenderer, disposeMdItInstance } from 'vitepress'

import { pagesDir } from '../../../../docs/.vitepress/lib/shared/site/paths.ts'

type Rule = (md: MarkdownRenderer) => void

/**
 * The renderer the site builds, over the pages folder the site reads, carrying
 * only the rules a test names. VitePress keeps one renderer per process and
 * hands it to every later caller, so the one an earlier call in the same file
 * left is released before this one is built.
 */
export function renderer(...rules: readonly Rule[]): Promise<MarkdownRenderer> {
  disposeMdItInstance()
  return createMarkdownRenderer(pagesDir(import.meta.url), {
    config: md => { for (const rule of rules) rule(md) }
  })
}
