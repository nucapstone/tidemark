import { type MarkdownRenderer, createMarkdownRenderer, disposeMdItInstance } from 'vitepress'
import { afterAll } from 'vitest'

import type { Piece } from '../../../../docs/.vitepress/lib/markdown/tokens.ts'
import { pagesDir } from '../../../../docs/.vitepress/lib/shared/site/paths.ts'

type Rule = (md: MarkdownRenderer) => void

/**
 * The index of the token opening the heading titled `title`, or -1.
 */
export const headed = (tokens: readonly Piece[], title: string): number =>
  tokens.findIndex((token, index) => token.type === 'heading_open' && tokens[index + 1]?.content === title)

/** A section titled `title`, holding one paragraph that names it. */
export const section = (title: string): string => `## ${title}\n\nwhat ${title} is about\n\n`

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
    config: md => {
      for (const rule of rules) rule(md)
    }
  })
}
